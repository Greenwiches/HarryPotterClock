package com.weasleyclock.app.clock;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "WeasleyClock")
public class WeasleyClockPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void configureAndStart(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(ctx);

        String serverUrl = call.getString("serverUrl", "").trim();
        String deviceToken = call.getString("deviceToken", "").trim();
        String trackingMode = call.getString("trackingMode", "mode_a");
        int heartbeatMinutes = call.getInt("heartbeatMinutes", 25);
        int minDisplacementM = call.getInt("minDisplacementM", 150);
        boolean enabled = call.getBoolean("enabled", true);
        JSArray knownBssids = call.getArray("knownWifiBssids");
        JSArray knownSsids = call.getArray("knownWifiSsids");

        store.applyConfigBatch(
                serverUrl,
                deviceToken,
                trackingMode,
                heartbeatMinutes,
                minDisplacementM,
                enabled && !serverUrl.isEmpty() && !deviceToken.isEmpty(),
                knownBssids,
                knownSsids
        );

        ClockRuntimeController.startOrApplyMode(ctx, true);
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        ClockConfigStore.getInstance(ctx).putBoolean(ClockConfigStore.KEY_ENABLED, false);
        ClockRuntimeController.stopAll(ctx);
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void setTrackingMode(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        String mode = call.getString("mode", "mode_a");
        ClockRuntimeController.applyPolicyMode(ctx, "mode_b".equals(mode) ? "mode_b" : "mode_a");
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void setPowerProfile(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        String profile = ClockRuntimeController.normalizePowerProfile(call.getString("profile", "balanced"));
        ClockConfigStore.getInstance(ctx).putString(ClockConfigStore.KEY_POWER_PROFILE, profile);
        ClockRuntimeController.startOrApplyMode(ctx, true);
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void saveAppState(PluginCall call) {
        ClockConfigStore store = ClockConfigStore.getInstance(getContext().getApplicationContext());
        String sessionJson = call.getString("sessionJson");
        String mapSettingsJson = call.getString("mapSettingsJson");
        String savedLoginJson = call.getString("savedLoginJson");
        if (sessionJson != null) store.putString(ClockConfigStore.KEY_APP_SESSION_JSON, sessionJson);
        if (mapSettingsJson != null) store.putString(ClockConfigStore.KEY_MAP_SETTINGS_JSON, mapSettingsJson);
        if (savedLoginJson != null) store.putString(ClockConfigStore.KEY_SAVED_LOGIN_JSON, savedLoginJson);
        call.resolve(new JSObject().put("saved", true));
    }

    @PluginMethod
    public void loadAppState(PluginCall call) {
        ClockConfigStore store = ClockConfigStore.getInstance(getContext().getApplicationContext());
        JSObject out = new JSObject();
        out.put("sessionJson", store.getString(ClockConfigStore.KEY_APP_SESSION_JSON, ""));
        out.put("mapSettingsJson", store.getString(ClockConfigStore.KEY_MAP_SETTINGS_JSON, ""));
        out.put("savedLoginJson", store.getString(ClockConfigStore.KEY_SAVED_LOGIN_JSON, ""));
        call.resolve(out);
    }

    @PluginMethod
    @SuppressLint("MissingPermission")
    public void triggerReportNow(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        Double lon = call.getDouble("lonWgs84");
        Double lat = call.getDouble("latWgs84");
        Float acc = call.getFloat("accuracyM");

        executor.execute(() -> {
            Location loc = null;
            if (lon != null && lat != null) {
                loc = new Location("js_bridge");
                loc.setLongitude(lon);
                loc.setLatitude(lat);
                if (acc != null) loc.setAccuracy(acc);
                loc.setTime(System.currentTimeMillis());
            } else if (ClockRuntimeController.hasAnyLocationPermission(ctx)) {
                try {
                    LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
                    if (lm != null) {
                        loc = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                        if (loc == null) loc = lm.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
                        // 若本地缓存为空且为 Android 11+，主动拉取一次低功耗网络定位（8s 超时）
                        if (loc == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                                && lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                            final CancellationSignal cs = new CancellationSignal();
                            final java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                            final Location[] holder = new Location[1];
                            lm.getCurrentLocation(
                                    LocationManager.NETWORK_PROVIDER,
                                    cs,
                                    executor,
                                    got -> {
                                        holder[0] = got;
                                        latch.countDown();
                                    }
                            );
                            latch.await(8, java.util.concurrent.TimeUnit.SECONDS);
                            cs.cancel();
                            loc = holder[0];
                        }
                    }
                } catch (Exception ignored) {
                }
            }
            WifiSnapshotHelper.WifiSnapshot curWifi = WifiSnapshotHelper.readCurrentWifi(ctx);
            if (curWifi.connected && curWifi.bssid == null && curWifi.ssid == null
                    && ClockRuntimeController.hasForegroundLocationPermission(ctx)) {
                WifiSnapshotHelper.probeCurrentWifiBlocking(ctx, 2_000L);
            }
            ClockHttpReporter.ReportResult res = ClockHttpReporter.reportSample(ctx, loc, "manual_trigger", true);
            JSObject out = buildStatusObject(ctx);
            out.put("sent", res.sent);
            out.put("message", res.message);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void getEngineStatus(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        WifiSnapshotHelper.WifiSnapshot cur = WifiSnapshotHelper.readCurrentWifi(ctx);
        if (cur.connected && cur.bssid == null && cur.ssid == null
                && ClockRuntimeController.hasForegroundLocationPermission(ctx)) {
            WifiSnapshotHelper.probeCurrentWifiAsync(ctx);
        }
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void refreshCurrentWifi(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        executor.execute(() -> {
            WifiSnapshotHelper.probeCurrentWifiBlocking(ctx, 3_000L);
            call.resolve(buildStatusObject(ctx));
        });
    }

    @PluginMethod
    public void requestForegroundLocationPermission(PluginCall call) {
        try {
            if (getActivity() != null && !ClockRuntimeController.hasForegroundLocationPermission(getContext())) {
                getActivity().requestPermissions(
                        new String[]{
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                        },
                        9042
                );
            }
        } catch (Exception ignored) {
        }
        call.resolve(buildStatusObject(getContext().getApplicationContext()));
    }

    @PluginMethod
    public void requestBackgroundLocationPermission(PluginCall call) {
        Context ctx = getContext();
        try {
            if (getActivity() != null) {
                // Android 10+ 必须先有前台定位权限，才能继续申请后台「始终允许」定位
                if (!ClockRuntimeController.hasForegroundLocationPermission(ctx)) {
                    getActivity().requestPermissions(
                            new String[]{
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION
                            },
                            9042
                    );
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                        ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                                != PackageManager.PERMISSION_GRANTED) {
                    getActivity().requestPermissions(
                            new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION},
                            9043
                    );
                }
            }
        } catch (Exception ignored) {
        }
        call.resolve(buildStatusObject(ctx.getApplicationContext()));
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                if (getActivity() != null &&
                        ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                                != PackageManager.PERMISSION_GRANTED) {
                    getActivity().requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            9044
                    );
                }
            } catch (Exception ignored) {
            }
        }
        call.resolve(buildStatusObject(getContext().getApplicationContext()));
    }

    @PluginMethod
    @SuppressLint("BatteryLife")
    public void openBatteryOptimizationSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(ctx.getPackageName())) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            } else {
                Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            openAppSettings(call);
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.resolve(new JSObject().put("opened", false));
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        JSObject out = new JSObject();
        try {
            android.content.pm.PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            out.put("versionName", pi.versionName != null ? pi.versionName : "0.0.0");
            long vc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pi.getLongVersionCode()
                    : pi.versionCode;
            out.put("versionCode", vc);
        } catch (Exception e) {
            out.put("versionName", "0.0.0");
            out.put("versionCode", 0);
        }
        out.put("canRequestPackageInstalls", AppUpdater.canRequestPackageInstalls(ctx));
        call.resolve(out);
    }

    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        Context ctx = getContext().getApplicationContext();
        String primaryUrl = call.getString("downloadUrl", "").trim();
        String fallbackUrl = call.getString("fallbackUrl", "").trim();
        if (primaryUrl.isEmpty() && fallbackUrl.isEmpty()) {
            call.reject("缺少更新包下载地址");
            return;
        }
        executor.execute(() -> {
            AppUpdater.UpdateResult res = AppUpdater.downloadAndInstall(
                    ctx,
                    primaryUrl,
                    fallbackUrl,
                    (percent, downloaded, total) -> {
                        JSObject ev = new JSObject();
                        ev.put("percent", percent);
                        ev.put("downloaded", downloaded);
                        ev.put("total", total);
                        notifyListeners("updateProgress", ev);
                    }
            );
            JSObject out = new JSObject();
            out.put("ok", res.ok);
            out.put("needsInstallPermission", res.needsInstallPermission);
            out.put("message", res.message);
            call.resolve(out);
        });
    }

    private JSObject buildStatusObject(Context ctx) {
        ClockConfigStore store = ClockConfigStore.getInstance(ctx);
        WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(ctx);

        boolean fineGranted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean bgGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean notifGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        boolean ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());

        boolean isKnownAnchor = store.isKnownWifiAnchor(wifi);
        String powerProfile = ClockRuntimeController.normalizePowerProfile(
                store.getString(ClockConfigStore.KEY_POWER_PROFILE, "balanced")
        );
        int effectiveHeartbeat = ClockRuntimeController.computeEffectiveHeartbeatMinutes(ctx, store, isKnownAnchor);
        long wakeupCount = store.getLong(ClockConfigStore.KEY_WAKEUP_COUNT, 0L);
        long wifiFastHitCount = store.getLong(ClockConfigStore.KEY_WIFI_FAST_HIT_COUNT, 0L);
        long totalWakeupMs = store.getLong(ClockConfigStore.KEY_TOTAL_WAKEUP_MS, 0L);
        long avgWakeupMs = wakeupCount > 0 ? Math.round((double) totalWakeupMs / wakeupCount) : 0L;

        JSObject out = new JSObject();
        out.put("enabled", store.getBoolean(ClockConfigStore.KEY_ENABLED, false));
        out.put("trackingMode", store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a"));
        out.put("activeRuntimeMode", store.getString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "stopped"));
        out.put("powerProfile", powerProfile);
        out.put("effectiveHeartbeatMinutes", effectiveHeartbeat);
        out.put("savedWakeupsCount", store.getLong(ClockConfigStore.KEY_SAVED_WAKEUPS, 0L));
        out.put("wakeupCount", wakeupCount);
        out.put("wifiFastHitCount", wifiFastHitCount);
        out.put("avgWakeupMs", avgWakeupMs);
        out.put("locationServiceEnabled", ClockRuntimeController.isLocationServiceEnabled(ctx));
        out.put("jobScheduled", ClockRuntimeController.isJobScheduled(ctx));
        out.put("isPowerSaveMode", ClockRuntimeController.isPowerSaveOrLowBattery(ctx));
        out.put("heartbeatMinutes", store.getInt(ClockConfigStore.KEY_HEARTBEAT_MINUTES, 25));
        out.put("minDisplacementM", store.getInt(ClockConfigStore.KEY_MIN_DISPLACEMENT_M, 150));
        out.put("lastSentAt", store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L));
        out.put("lastSignalSource", store.getString(ClockConfigStore.KEY_LAST_SIGNAL_SOURCE, ""));
        out.put("lastError", store.getString(ClockConfigStore.KEY_LAST_ERROR, ""));
        out.put("pendingCount", store.countPendingReports());
        out.put("knownWifiCount", store.getKnownWifiBssids().size() + store.getKnownWifiSsids().size());
        out.put("currentWifiConnected", wifi.connected);
        out.put("currentWifiSsid", wifi.ssid != null ? wifi.ssid : "");
        out.put("currentWifiBssid", wifi.bssid != null ? wifi.bssid : "");
        out.put("fineLocationGranted", fineGranted);
        out.put("backgroundLocationGranted", bgGranted);
        out.put("notificationGranted", notifGranted);
        out.put("ignoringBatteryOptimizations", ignoringBattery);
        return out;
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
