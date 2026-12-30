package com.weasleyclock.app.clock;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationManager;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 纯原生 :clock 进程低功耗心跳闹钟接收器（彻底替代 WorkManager，绝不唤醒 WebView 主进程）。
 * 深度省电策略：
 * - Mode A 前台服务健康运转时仅做防杀兜底，直接跳过重复网络上报；
 * - 全程仅读取零耗电系统定位缓存，绝不主动唤醒定位硬件。
 */
public class ClockAlarmReceiver extends BroadcastReceiver {

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    @SuppressWarnings("MissingPermission")
    public void onReceive(Context context, Intent intent) {
        final Context appCtx = context.getApplicationContext();
        final ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            ClockRuntimeController.cancelHeartbeatAlarm(appCtx);
            return;
        }

        final WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(appCtx);
        final boolean isKnownAnchor = wifi.bssid != null && store.getKnownWifiBssids().contains(wifi.bssid);
        final int effectiveHb = ClockRuntimeController.computeEffectiveHeartbeatMinutes(appCtx, store, isKnownAnchor);
        final String mode = store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a");
        final String activeMode = store.getString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "stopped");

        // Mode A 下闹钟仅作长周期防杀兜底
        int nextAlarmMin = ("mode_a".equals(mode) && "mode_a".equals(activeMode))
                ? Math.max(60, Math.min(120, effectiveHb * 2))
                : effectiveHb;
        ClockRuntimeController.scheduleNextHeartbeatAlarm(appCtx, nextAlarmMin);

        final PendingResult pending = goAsync();
        EXECUTOR.execute(() -> {
            try {
                long lastSentAt = store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L);
                long sinceLastMs = System.currentTimeMillis() - lastSentAt;
                // 若 Mode A 前台服务近期已正常上报，跳过本次冗余兜底请求
                if ("mode_a".equals(mode) && "mode_a".equals(activeMode)
                        && sinceLastMs < Math.round(effectiveHb * 1.4f) * 60_000L) {
                    store.incrementSavedWakeups();
                    return;
                }

                Location bestLoc = null;
                if (!isKnownAnchor && ClockRuntimeController.hasAnyLocationPermission(appCtx)) {
                    try {
                        LocationManager lm = (LocationManager) appCtx.getSystemService(Context.LOCATION_SERVICE);
                        if (lm != null) {
                            Location net = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                            Location pas = lm.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
                            bestLoc = ClockRuntimeController.pickNewer(net, pas);
                        }
                    } catch (Exception ignored) {
                    }
                }

                ClockHttpReporter.reportSample(
                        appCtx,
                        bestLoc,
                        isKnownAnchor ? "alarm_wifi_anchor" : "alarm_heartbeat",
                        false
                );
            } finally {
                pending.finish();
            }
        });
    }
}
