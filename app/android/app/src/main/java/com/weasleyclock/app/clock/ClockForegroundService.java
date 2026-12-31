package com.weasleyclock.app.clock;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.weasleyclock.app.MainActivity;
import com.weasleyclock.app.R;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Mode A：极轻量静默前台守候服务（独立 :clock 进程）。
 * - 使用 FLAG_INCLUDE_LOCATION_INFO 注册 NetworkCallback，Android 12+ 后台也能准确读取真实 Wi-Fi BSSID/SSID；
 * - 连上已知 Wi-Fi 零定位秒判，连上未知新 Wi-Fi 自动抓一次低功耗网络定位 + BSSID 上报实现自动学习；
 * - 首启 6 秒内若久未上报自动首报一次；关闭/划掉 App 时覆写 onTaskRemoved 与 onDestroy 自动续保兜底。
 */
public class ClockForegroundService extends Service {

    private static final String CHANNEL_ID = "weasley_clock_guard";
    private static final int NOTIFICATION_ID = 9042;
    private static final long SINGLE_LOC_TIMEOUT_MS = 8_000L;
    private static final long WIFI_LOST_DEBOUNCE_MS = 35_000L;
    private static final long WIFI_CHANGE_DEBOUNCE_MS = 3_500L;
    private static final long WIFI_CHANGE_COOLDOWN_MS = 15_000L;
    private static final long FRESH_CACHE_MAX_AGE_MS = 5 * 60_000L;
    private static final long MIN_ACTIVE_NET_LOC_INTERVAL_MS = 10 * 60_000L;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler handler = new Handler(Looper.getMainLooper());

    private LocationManager locationManager;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback wifiCallback;
    private LocationModeReceiver locationModeReceiver;
    private boolean initialized = false;
    private volatile long lastWifiChangeTriggerMs = 0L;

    private final Runnable wifiChangedTask = () -> {
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) return;

        WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(appCtx);
        if (!wifi.connected) return;

        boolean isKnownAnchor = store.isKnownWifiAnchor(wifi);
        if (isKnownAnchor) {
            // 已绑定的 Wi-Fi 锚点：0 主动定位开销，顺手带上最新缓存坐标（双源）秒级锁定更新
            Location cached = ClockRuntimeController.pickFreshCachedLocation(appCtx, 10 * 60_000L, 400f);
            submitReport(cached, "wifi_connected", true);
        } else {
            // 未知新 Wi-Fi（如刚到宿舍/学校）：优先缓存定位，否则拉一次 8s 低功耗网络定位并强制上报，完成状态更新与自动发现
            Location fresh = ClockRuntimeController.pickFreshCachedLocation(appCtx, FRESH_CACHE_MAX_AGE_MS, 250f);
            if (fresh != null) {
                submitReport(fresh, "wifi_new_cached", true);
            } else {
                requestSingleLowPowerNetworkLocation("wifi_new_network", true);
            }
        }
    };

    private final Runnable wifiLostTask = () -> {
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        WifiSnapshotHelper.WifiSnapshot cur = WifiSnapshotHelper.readCurrentWifi(appCtx);
        if (cur.connected) {
            store.incrementSavedWakeups();
            return;
        }
        String profile = ClockRuntimeController.normalizePowerProfile(
                store.getString(ClockConfigStore.KEY_POWER_PROFILE, "balanced")
        );
        boolean suppressActive = "ultra".equals(profile)
                && (ClockRuntimeController.isPowerSaveOrLowBattery(appCtx)
                || !ClockRuntimeController.isScreenInteractive(appCtx));
        if (suppressActive) {
            Location cached = ClockRuntimeController.pickFreshCachedLocation(appCtx, 15 * 60_000L, 400f);
            store.incrementSavedWakeups();
            submitReport(cached, "wifi_lost_cached", true);
        } else {
            requestSingleLowPowerNetworkLocation("wifi_lost_network", true);
        }
    };

    private final Runnable initialSilentSyncTask = () -> {
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) return;
        long lastSentAt = store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L);
        if ((System.currentTimeMillis() - lastSentAt) > 2 * 60_000L) {
            WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(appCtx);
            boolean isKnownAnchor = store.isKnownWifiAnchor(wifi);
            if (isKnownAnchor) {
                Location cached = ClockRuntimeController.pickFreshCachedLocation(appCtx, 10 * 60_000L, 400f);
                submitReport(cached, "startup_wifi", false);
            } else {
                requestSingleLowPowerNetworkLocation("startup_auto", true);
            }
        }
    };

    private final LocationListener passiveListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            submitReport(location, "passive_fgs", false);
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) {}

        @Override
        public void onProviderEnabled(@NonNull String provider) {}

        @Override
        public void onProviderDisabled(@NonNull String provider) {}
    };

    private final Runnable heartbeatTask = new Runnable() {
        @Override
        public void run() {
            Context appCtx = getApplicationContext();
            ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
            if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)
                    || !"mode_a".equals(store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a"))) {
                stopSelf();
                return;
            }

            WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(appCtx);
            boolean isKnownAnchor = store.isKnownWifiAnchor(wifi);
            String profile = ClockRuntimeController.normalizePowerProfile(
                    store.getString(ClockConfigStore.KEY_POWER_PROFILE, "balanced")
            );
            boolean suppressActive = "ultra".equals(profile)
                    && (ClockRuntimeController.isPowerSaveOrLowBattery(appCtx)
                    || (!ClockRuntimeController.isScreenInteractive(appCtx)
                    && ClockRuntimeController.isQuietNightWindow()));

            if (isKnownAnchor) {
                Location cached = ClockRuntimeController.pickFreshCachedLocation(appCtx, 10 * 60_000L, 400f);
                submitReport(cached, "wifi_heartbeat", false);
            } else if (suppressActive) {
                Location cached = ClockRuntimeController.pickFreshCachedLocation(appCtx, 15 * 60_000L, 400f);
                store.incrementSavedWakeups();
                submitReport(cached, "heartbeat_ultra_cached", false);
            } else {
                requestSingleLowPowerNetworkLocation("heartbeat_network", false);
            }

            int nextMin = ClockRuntimeController.computeEffectiveHeartbeatMinutes(appCtx, store, isKnownAnchor);
            handler.postDelayed(this, nextMin * 60_000L);
        }
    };

    private void handleWifiConnectedOrChanged() {
        long now = System.currentTimeMillis();
        if (now - lastWifiChangeTriggerMs < WIFI_CHANGE_COOLDOWN_MS) return;
        lastWifiChangeTriggerMs = now;
        handler.removeCallbacks(wifiLostTask);
        handler.removeCallbacks(wifiChangedTask);
        handler.postDelayed(wifiChangedTask, WIFI_CHANGE_DEBOUNCE_MS);
    }

    private void submitReport(@Nullable Location loc, String source, boolean force) {
        if (executor.isShutdown()) return;
        try {
            executor.execute(() -> ClockHttpReporter.reportSample(
                    getApplicationContext(), loc, source, force
            ));
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildSilentNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceCompat.startForeground(
                        this,
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            ClockConfigStore.getInstance(this).putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "mode_b_fallback");
            ClockRuntimeController.registerPassivePendingIntent(this);
            stopSelf();
            return START_NOT_STICKY;
        }

        ClockConfigStore.getInstance(this).putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "mode_a");
        if (initialized) {
            // 幂等保护：避免每次配置同步重复卸载重装监听器浪费电量
            return START_STICKY;
        }
        initialized = true;
        ClockRuntimeController.unregisterPassivePendingIntent(this);
        attachPassiveListener();
        attachWifiCallback();
        attachLocationModeReceiver();

        // 首次启动 3 秒内若距上次上报 >2 分钟，立刻自动静默同步一次
        handler.removeCallbacks(initialSilentSyncTask);
        handler.postDelayed(initialSilentSyncTask, 3_000L);

        handler.removeCallbacks(heartbeatTask);
        int firstDelayMin = ClockRuntimeController.computeEffectiveHeartbeatMinutes(
                this, ClockConfigStore.getInstance(this), false
        );
        handler.postDelayed(heartbeatTask, firstDelayMin * 60_000L);
        return START_STICKY;
    }

    private void attachLocationModeReceiver() {
        if (locationModeReceiver != null) return;
        try {
            locationModeReceiver = new LocationModeReceiver();
            IntentFilter filter = new IntentFilter();
            filter.addAction(LocationManager.MODE_CHANGED_ACTION);
            filter.addAction(LocationManager.PROVIDERS_CHANGED_ACTION);
            androidx.core.content.ContextCompat.registerReceiver(
                    this,
                    locationModeReceiver,
                    filter,
                    androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED
            );
        } catch (Exception ignored) {
            locationModeReceiver = null;
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // 用户划掉 App 卡片后，确保持久化 JobScheduler、被动监听与兜底闹钟继续守护
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            int hb = ClockRuntimeController.computeEffectiveHeartbeatMinutes(appCtx, store, false);
            ClockRuntimeController.schedulePeriodicSyncJob(appCtx, Math.max(15, hb));
            ClockRuntimeController.registerPassivePendingIntent(appCtx);
            ClockRuntimeController.scheduleNextHeartbeatAlarm(appCtx, Math.max(20, hb));
        }
        super.onTaskRemoved(rootIntent);
    }

    @SuppressWarnings("MissingPermission")
    private void attachPassiveListener() {
        if (locationManager == null || !ClockRuntimeController.hasAnyLocationPermission(this)) return;
        try {
            locationManager.removeUpdates(passiveListener);
            locationManager.requestLocationUpdates(
                    LocationManager.PASSIVE_PROVIDER,
                    ClockRuntimeController.PASSIVE_MIN_TIME_MS,
                    ClockRuntimeController.PASSIVE_MIN_DIST_M,
                    passiveListener,
                    Looper.getMainLooper()
            );
        } catch (Exception ignored) {
        }
    }

    private ConnectivityManager.NetworkCallback createWifiCallback() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return new ConnectivityManager.NetworkCallback(ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO) {
                @Override
                public void onAvailable(@NonNull Network network) {
                    handleWifiConnectedOrChanged();
                }

                @Override
                public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                    WifiSnapshotHelper.WifiSnapshot snap = WifiSnapshotHelper.updateFromCapabilities(getApplicationContext(), caps);
                    String lastBssid = ClockConfigStore.getInstance(getApplicationContext())
                            .getString(ClockConfigStore.KEY_LAST_SENT_BSSID, "");
                    if (snap.bssid != null && !snap.bssid.equals(lastBssid)) {
                        handleWifiConnectedOrChanged();
                    }
                }

                @Override
                public void onLost(@NonNull Network network) {
                    WifiSnapshotHelper.markDisconnected(getApplicationContext());
                    handler.removeCallbacks(wifiLostTask);
                    handler.postDelayed(wifiLostTask, WIFI_LOST_DEBOUNCE_MS);
                }
            };
        }
        return new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                handleWifiConnectedOrChanged();
            }

            @Override
            public void onLost(@NonNull Network network) {
                WifiSnapshotHelper.markDisconnected(getApplicationContext());
                handler.removeCallbacks(wifiLostTask);
                handler.postDelayed(wifiLostTask, WIFI_LOST_DEBOUNCE_MS);
            }
        };
    }

    private void attachWifiCallback() {
        if (connectivityManager == null || wifiCallback != null) return;
        try {
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .build();
            wifiCallback = createWifiCallback();
            connectivityManager.registerNetworkCallback(req, wifiCallback);
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings({"MissingPermission", "deprecation"})
    private void requestSingleLowPowerNetworkLocation(String reason, boolean force) {
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (locationManager == null || !ClockRuntimeController.hasAnyLocationPermission(appCtx)) return;

        if (!force) {
            Location freshCache = ClockRuntimeController.pickFreshCachedLocation(appCtx, FRESH_CACHE_MAX_AGE_MS, 250f);
            if (freshCache != null) {
                store.incrementSavedWakeups();
                submitReport(freshCache, reason + "_cached", false);
                return;
            }
            long lastNetLocAt = store.getLong(ClockConfigStore.KEY_LAST_NET_LOC_AT, 0L);
            long now = System.currentTimeMillis();
            if ((now - lastNetLocAt) < MIN_ACTIVE_NET_LOC_INTERVAL_MS) {
                Location last = ClockRuntimeController.pickFreshCachedLocation(appCtx, 30 * 60_000L, 600f);
                store.incrementSavedWakeups();
                submitReport(last, "throttled_passive", false);
                return;
            }
        }

        try {
            if (!locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                Location last = locationManager.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
                submitReport(last, "last_known_passive", force);
                return;
            }
            store.putLong(ClockConfigStore.KEY_LAST_NET_LOC_AT, System.currentTimeMillis());

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                if (executor.isShutdown()) return;
                final CancellationSignal cs = new CancellationSignal();
                final Runnable cancelTask = () -> {
                    if (!cs.isCanceled()) cs.cancel();
                };
                handler.postDelayed(cancelTask, SINGLE_LOC_TIMEOUT_MS);
                locationManager.getCurrentLocation(
                        LocationManager.NETWORK_PROVIDER,
                        cs,
                        executor,
                        location -> {
                            handler.removeCallbacks(cancelTask);
                            ClockHttpReporter.reportSample(appCtx, location, reason, force);
                        }
                );
            } else {
                locationManager.requestSingleUpdate(
                        LocationManager.NETWORK_PROVIDER,
                        new LocationListener() {
                            @Override
                            public void onLocationChanged(@NonNull Location location) {
                                submitReport(location, reason, force);
                            }

                            @Override
                            public void onStatusChanged(String provider, int status, Bundle extras) {}

                            @Override
                            public void onProviderEnabled(@NonNull String provider) {}

                            @Override
                            public void onProviderDisabled(@NonNull String provider) {}
                        },
                        Looper.getMainLooper()
                );
            }
        } catch (Exception ignored) {
        }
    }

    private Notification buildSilentNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "韦斯莱魔法时钟守候",
                    NotificationManager.IMPORTANCE_MIN
            );
            ch.setShowBadge(false);
            ch.enableLights(false);
            ch.enableVibration(false);
            ch.setSound(null, null);
            ch.setDescription("仅在有位置或 Wi-Fi 变化时极低功耗同步状态");
            nm.createNotificationChannel(ch);
        }
        Intent launch = new Intent(this, MainActivity.class);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_clock)
                .setContentTitle("魔法时钟守候中")
                .setContentText("后台自动低功耗同步位置与 Wi-Fi")
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(contentIntent)
                .build();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (locationManager != null) {
            try {
                locationManager.removeUpdates(passiveListener);
            } catch (Exception ignored) {
            }
        }
        if (connectivityManager != null && wifiCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(wifiCallback);
            } catch (Exception ignored) {
            }
            wifiCallback = null;
        }
        if (locationModeReceiver != null) {
            try {
                unregisterReceiver(locationModeReceiver);
            } catch (Exception ignored) {
            }
            locationModeReceiver = null;
        }
        initialized = false;
        // 非用户解绑停用而被系统回收时，自动切回持久化 JobScheduler + 外部被动监听 + 15 分钟兜底闹钟续保
        Context appCtx = getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            ClockRuntimeController.schedulePeriodicSyncJob(appCtx, 15);
            ClockRuntimeController.registerPassivePendingIntent(appCtx);
            ClockRuntimeController.scheduleNextHeartbeatAlarm(appCtx, 15);
        }
        executor.shutdownNow();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
