package com.weasleyclock.app.clock;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.TransportInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 极低功耗 Wi-Fi 状态读取工具（严禁调用 WifiManager.startScan()）。
 * 1. 通过 NetworkCallback(FLAG_INCLUDE_LOCATION_INFO) 获取真实 BSSID/SSID；
 * 2. 双写内存与跨进程 SQLite（ClockConfigStore），解决 :clock 与主 UI 进程缓存隔离；
 * 3. 提供短生命周期 probeCurrentWifiAsync / probeCurrentWifiBlocking，打开 App 或手动刷新时即时探测。
 */
public final class WifiSnapshotHelper {

    public static final class WifiSnapshot {
        public final boolean connected;
        public final String bssid;
        public final String ssid;

        public WifiSnapshot(boolean connected, String bssid, String ssid) {
            this.connected = connected;
            this.bssid = bssid;
            this.ssid = ssid;
        }
    }

    private static final long CACHE_TTL_MS = 15 * 60_000L;
    private static volatile String cachedBssid = null;
    private static volatile String cachedSsid = null;
    private static volatile long cachedAtMs = 0L;
    private static volatile boolean cachedConnected = false;

    private WifiSnapshotHelper() {}

    private static void persistCache(Context context, boolean connected, String bssid, String ssid, long tsMs) {
        cachedConnected = connected;
        if (connected) {
            if (bssid != null) cachedBssid = bssid;
            if (ssid != null) cachedSsid = ssid;
            if (bssid != null || ssid != null) {
                cachedAtMs = tsMs;
            }
        } else {
            cachedBssid = null;
            cachedSsid = null;
            cachedAtMs = 0L;
        }
        if (context == null) return;
        try {
            ClockConfigStore store = ClockConfigStore.getInstance(context.getApplicationContext());
            store.putBoolean(ClockConfigStore.KEY_CUR_WIFI_CONNECTED, connected);
            if (!connected) {
                store.putString(ClockConfigStore.KEY_CUR_WIFI_BSSID, "");
                store.putString(ClockConfigStore.KEY_CUR_WIFI_SSID, "");
                store.putLong(ClockConfigStore.KEY_CUR_WIFI_AT, 0L);
            } else if (bssid != null || ssid != null) {
                if (bssid != null) store.putString(ClockConfigStore.KEY_CUR_WIFI_BSSID, bssid);
                if (ssid != null) store.putString(ClockConfigStore.KEY_CUR_WIFI_SSID, ssid);
                store.putLong(ClockConfigStore.KEY_CUR_WIFI_AT, tsMs);
            }
        } catch (Exception ignored) {
        }
    }

    private static WifiSnapshot loadPersistedIfFresh(Context context) {
        long now = System.currentTimeMillis();
        if (cachedConnected && (now - cachedAtMs) <= CACHE_TTL_MS && (cachedBssid != null || cachedSsid != null)) {
            return new WifiSnapshot(true, cachedBssid, cachedSsid);
        }
        if (context == null) return null;
        try {
            ClockConfigStore store = ClockConfigStore.getInstance(context.getApplicationContext());
            boolean pConn = store.getBoolean(ClockConfigStore.KEY_CUR_WIFI_CONNECTED, false);
            long pAt = store.getLong(ClockConfigStore.KEY_CUR_WIFI_AT, 0L);
            String pBssid = cleanBssid(store.getString(ClockConfigStore.KEY_CUR_WIFI_BSSID, ""));
            String pSsid = cleanSsid(store.getString(ClockConfigStore.KEY_CUR_WIFI_SSID, ""));
            if (pConn && (now - pAt) <= CACHE_TTL_MS && (pBssid != null || pSsid != null)) {
                cachedConnected = true;
                cachedBssid = pBssid;
                cachedSsid = pSsid;
                cachedAtMs = pAt;
                return new WifiSnapshot(true, pBssid, pSsid);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    /** 由 NetworkCallback(FLAG_INCLUDE_LOCATION_INFO) 的 onCapabilitiesChanged 调用，双写内存与跨进程 SQLite */
    public static WifiSnapshot updateFromCapabilities(Context context, NetworkCapabilities caps) {
        if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            return new WifiSnapshot(false, null, null);
        }
        String bssid = null;
        String ssid = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            TransportInfo info = caps.getTransportInfo();
            if (info instanceof WifiInfo) {
                WifiInfo wi = (WifiInfo) info;
                bssid = cleanBssid(wi.getBSSID());
                ssid = cleanSsid(wi.getSSID());
            }
        }
        long now = System.currentTimeMillis();
        if (bssid != null || ssid != null) {
            persistCache(context, true, bssid, ssid, now);
        }
        WifiSnapshot persisted = loadPersistedIfFresh(context);
        if (bssid == null && persisted != null) bssid = persisted.bssid;
        if (ssid == null && persisted != null) ssid = persisted.ssid;
        return new WifiSnapshot(true, bssid, ssid);
    }

    public static void markDisconnected(Context context) {
        persistCache(context, false, null, null, 0L);
    }

    public static WifiSnapshot readCurrentWifi(Context context) {
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network active = cm.getActiveNetwork();
                if (active != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                    if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        String bssid = null;
                        String ssid = null;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            TransportInfo info = caps.getTransportInfo();
                            if (info instanceof WifiInfo) {
                                WifiInfo wi = (WifiInfo) info;
                                bssid = cleanBssid(wi.getBSSID());
                                ssid = cleanSsid(wi.getSSID());
                            }
                        }
                        if (bssid == null && ssid == null) {
                            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                            if (wm != null) {
                                @SuppressWarnings("deprecation")
                                WifiInfo legacy = wm.getConnectionInfo();
                                if (legacy != null) {
                                    bssid = cleanBssid(legacy.getBSSID());
                                    ssid = cleanSsid(legacy.getSSID());
                                }
                            }
                        }
                        if (bssid != null || ssid != null) {
                            persistCache(context, true, bssid, ssid, System.currentTimeMillis());
                        } else {
                            WifiSnapshot persisted = loadPersistedIfFresh(context);
                            if (persisted != null) {
                                bssid = persisted.bssid;
                                ssid = persisted.ssid;
                            }
                        }
                        return new WifiSnapshot(true, bssid, ssid);
                    }
                }
            }
        } catch (SecurityException ignored) {
        } catch (Exception ignored) {
        }
        return new WifiSnapshot(false, null, null);
    }

    /** 短生命周期异步探测当前 Wi-Fi（拿到真实 BSSID/SSID 即注销，或 3s 超时自动注销） */
    public static void probeCurrentWifiAsync(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        final ConnectivityManager cm = (ConnectivityManager) appCtx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;
        try {
            final Handler mainHandler = new Handler(Looper.getMainLooper());
            final AtomicBoolean done = new AtomicBoolean(false);
            final ConnectivityManager.NetworkCallback cb = createProbeCallback(appCtx, cm, done, null);
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .build();
            cm.registerNetworkCallback(req, cb);
            mainHandler.postDelayed(() -> {
                if (done.compareAndSet(false, true)) {
                    try {
                        cm.unregisterNetworkCallback(cb);
                    } catch (Exception ignored) {
                    }
                }
            }, 3_000L);
        } catch (Exception ignored) {
        }
    }

    /** 在后台线程短时阻塞探测真实 Wi-Fi，供 UI「刷新检测当前 Wi-Fi」按钮调用 */
    public static WifiSnapshot probeCurrentWifiBlocking(Context context, long timeoutMs) {
        if (context == null) return new WifiSnapshot(false, null, null);
        final Context appCtx = context.getApplicationContext();
        final ConnectivityManager cm = (ConnectivityManager) appCtx.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return readCurrentWifi(appCtx);

        final CountDownLatch latch = new CountDownLatch(1);
        final AtomicBoolean done = new AtomicBoolean(false);
        ConnectivityManager.NetworkCallback cb = null;
        try {
            cb = createProbeCallback(appCtx, cm, done, latch);
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .build();
            cm.registerNetworkCallback(req, cb);
            latch.await(Math.max(500L, Math.min(timeoutMs, 5_000L)), TimeUnit.MILLISECONDS);
        } catch (Exception ignored) {
        } finally {
            if (cb != null && done.compareAndSet(false, true)) {
                try {
                    cm.unregisterNetworkCallback(cb);
                } catch (Exception ignored) {
                }
            }
        }
        return readCurrentWifi(appCtx);
    }

    private static ConnectivityManager.NetworkCallback createProbeCallback(
            Context appCtx,
            ConnectivityManager cm,
            AtomicBoolean done,
            CountDownLatch latch
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return new ConnectivityManager.NetworkCallback(ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO) {
                @Override
                public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                    WifiSnapshot snap = updateFromCapabilities(appCtx, caps);
                    if (snap.bssid != null || snap.ssid != null) {
                        if (done.compareAndSet(false, true)) {
                            try {
                                cm.unregisterNetworkCallback(this);
                            } catch (Exception ignored) {
                            }
                            if (latch != null) latch.countDown();
                        }
                    }
                }
            };
        }
        return new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                WifiSnapshot snap = updateFromCapabilities(appCtx, caps);
                if (snap.bssid != null || snap.ssid != null) {
                    if (done.compareAndSet(false, true)) {
                        try {
                            cm.unregisterNetworkCallback(this);
                        } catch (Exception ignored) {
                        }
                        if (latch != null) latch.countDown();
                    }
                }
            }
        };
    }

    public static String cleanBssid(String raw) {
        if (raw == null) return null;
        String s = raw.trim().toLowerCase().replace('-', ':');
        if (s.isEmpty() || "02:00:00:00:00:00".equals(s) || "00:00:00:00:00:00".equals(s) || "ff:ff:ff:ff:ff:ff".equals(s)) {
            return null;
        }
        return s;
    }

    public static String cleanSsid(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            s = s.substring(1, s.length() - 1).trim();
        }
        if (s.isEmpty() || "<unknown ssid>".equalsIgnoreCase(s) || "unknown".equalsIgnoreCase(s) || "0x".equalsIgnoreCase(s)) {
            return null;
        }
        return s;
    }
}
