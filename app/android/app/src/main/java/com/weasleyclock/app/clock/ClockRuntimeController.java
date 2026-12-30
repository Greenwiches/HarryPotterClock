package com.weasleyclock.app.clock;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;

import androidx.core.content.ContextCompat;

import java.util.Calendar;

/**
 * 纯原生统一调度器（零 WorkManager 依赖！）：
 * 修复 Mode A 双份监听/心跳 Bug：
 * - Mode A 前台服务运行时，卸载外部 PASSIVE PendingIntent，并将闹钟拉长为防杀兜底；
 * - Mode B 隐形模式或前台服务受限降级时，才启用外部 PASSIVE PendingIntent 与自适应窗口闹钟。
 */
public final class ClockRuntimeController {

    private static final int PASSIVE_PI_REQUEST_CODE = 8841;
    private static final int ALARM_PI_REQUEST_CODE = 8842;

    public static final long PASSIVE_MIN_TIME_MS = 180_000L; // 3 分钟节流
    public static final float PASSIVE_MIN_DIST_M = 120f;     // 120 米位移节流
    private static final long ALARM_WINDOW_MS = 12 * 60_000L; // 允许系统在 12 分钟窗内合并 Doze 唤醒

    private ClockRuntimeController() {}

    public static boolean hasForegroundLocationPermission(Context context) {
        boolean fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        return fine || coarse;
    }

    public static boolean hasAnyLocationPermission(Context context) {
        return hasForegroundLocationPermission(context);
    }

    public static boolean isPowerSaveMode(Context context) {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isPowerSaveMode();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean isPowerSaveOrLowBattery(Context context) {
        if (isPowerSaveMode(context)) return true;
        try {
            Intent batt = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batt != null) {
                int status = batt.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL;
                int level = batt.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batt.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (!charging && level >= 0 && scale > 0) {
                    int pct = Math.round((level * 100f) / scale);
                    return pct < 20;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    public static boolean isScreenInteractive(Context context) {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isInteractive();
        } catch (Exception ignored) {
            return true;
        }
    }

    public static boolean isQuietNightWindow() {
        Calendar cal = Calendar.getInstance();
        int minutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        return minutes < (6 * 60 + 30); // 00:00 - 06:30
    }

    public static String normalizePowerProfile(String raw) {
        if ("ultra".equals(raw) || "responsive".equals(raw)) return raw;
        return "balanced";
    }

    /**
     * 自适应心跳间隔（分钟）：结合用户省电档位、已知 Wi-Fi 锚点稳态、低电量/省电模式与夜间熄屏退避。
     * 上限锁定 120 分钟，始终低于后端 180 分钟离线判定阈值。
     */
    public static int computeEffectiveHeartbeatMinutes(
            Context context,
            ClockConfigStore store,
            boolean isKnownWifiAnchor
    ) {
        int base = Math.max(15, store.getInt(ClockConfigStore.KEY_HEARTBEAT_MINUTES, 25));
        String profile = normalizePowerProfile(store.getString(ClockConfigStore.KEY_POWER_PROFILE, "balanced"));

        int effective;
        if ("ultra".equals(profile)) {
            effective = Math.max(35, Math.round(base * 1.8f));
        } else if ("responsive".equals(profile)) {
            effective = Math.max(12, Math.round(base * 0.6f));
        } else {
            effective = Math.max(20, base);
        }

        if (isKnownWifiAnchor) {
            int cap = "ultra".equals(profile) ? 90 : 65;
            effective = Math.min(cap, Math.round(effective * 1.5f));
        }

        if (isPowerSaveOrLowBattery(context) || (isQuietNightWindow() && !isScreenInteractive(context))) {
            int cap = "ultra".equals(profile) ? 120 : 95;
            effective = Math.min(cap, Math.round(effective * 1.5f));
        }
        return Math.max(12, Math.min(120, effective));
    }

    /** 零耗电复用系统已有定位缓存，满足新鲜度与精度要求直接返回。 */
    @SuppressWarnings("MissingPermission")
    public static Location pickFreshCachedLocation(Context context, long maxAgeMs, float maxAccuracyM) {
        if (!hasAnyLocationPermission(context)) return null;
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) return null;
            Location net = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            Location pas = lm.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
            Location best = pickNewer(net, pas);
            if (best == null) return null;
            long ageMs = System.currentTimeMillis() - best.getTime();
            if (ageMs < 0 || ageMs > maxAgeMs) return null;
            if (best.hasAccuracy() && best.getAccuracy() > maxAccuracyM) return null;
            return best;
        } catch (Exception ignored) {
            return null;
        }
    }

    public static Location pickNewer(Location a, Location b) {
        if (a == null) return b;
        if (b == null) return a;
        return a.getTime() >= b.getTime() ? a : b;
    }

    public static void startOrApplyMode(Context context, boolean allowForegroundStart) {
        Context appCtx = context.getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            stopAll(appCtx);
            return;
        }

        WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(appCtx);
        boolean isKnownAnchor = wifi.bssid != null && store.getKnownWifiBssids().contains(wifi.bssid);
        int effectiveHb = computeEffectiveHeartbeatMinutes(appCtx, store, isKnownAnchor);

        String mode = store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a");
        if ("mode_a".equals(mode) && allowForegroundStart && hasAnyLocationPermission(appCtx)) {
            Intent svc = new Intent(appCtx, ClockForegroundService.class);
            try {
                ContextCompat.startForegroundService(appCtx, svc);
                store.putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "mode_a");
                // 修复双份唤醒 Bug：前台服务自己维护 passiveListener 与 heartbeatTask，外部仅保留长周期防杀兜底闹钟
                unregisterPassivePendingIntent(appCtx);
                scheduleNextHeartbeatAlarm(appCtx, Math.max(60, Math.min(120, effectiveHb * 2)));
                return;
            } catch (Exception e) {
                store.putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "mode_b_fallback");
                store.putString(ClockConfigStore.KEY_LAST_ERROR, "后台启动前台服务受限，已降级为被动闹钟模式");
            }
        } else {
            stopForegroundService(appCtx);
            store.putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "mode_b");
        }

        // Mode B 或降级回退：启用外部被动监听 + 自适应窗口心跳闹钟
        registerPassivePendingIntent(appCtx);
        scheduleNextHeartbeatAlarm(appCtx, effectiveHb);
    }

    public static void applyPolicyMode(Context context, String mode) {
        Context appCtx = context.getApplicationContext();
        ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        store.putString(ClockConfigStore.KEY_TRACKING_MODE, "mode_b".equals(mode) ? "mode_b" : "mode_a");
        startOrApplyMode(appCtx, true);
    }

    public static void stopAll(Context context) {
        Context appCtx = context.getApplicationContext();
        stopForegroundService(appCtx);
        unregisterPassivePendingIntent(appCtx);
        cancelHeartbeatAlarm(appCtx);
        ClockConfigStore.getInstance(appCtx).putString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "stopped");
    }

    private static void stopForegroundService(Context context) {
        try {
            context.stopService(new Intent(context, ClockForegroundService.class));
        } catch (Exception ignored) {
        }
    }

    private static PendingIntent buildPassivePendingIntent(Context context) {
        Intent intent = new Intent(context, PassiveLocationReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        return PendingIntent.getBroadcast(context, PASSIVE_PI_REQUEST_CODE, intent, flags);
    }

    private static PendingIntent buildAlarmPendingIntent(Context context) {
        Intent intent = new Intent(context, ClockAlarmReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, ALARM_PI_REQUEST_CODE, intent, flags);
    }

    @SuppressWarnings("MissingPermission")
    public static void registerPassivePendingIntent(Context context) {
        if (!hasAnyLocationPermission(context)) return;
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                lm.requestLocationUpdates(
                        LocationManager.PASSIVE_PROVIDER,
                        PASSIVE_MIN_TIME_MS,
                        PASSIVE_MIN_DIST_M,
                        buildPassivePendingIntent(context)
                );
            }
        } catch (Exception ignored) {
        }
    }

    public static void unregisterPassivePendingIntent(Context context) {
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) lm.removeUpdates(buildPassivePendingIntent(context));
        } catch (Exception ignored) {
        }
    }

    /**
     * 非 responsive 档位优先使用 AlarmManager.setWindow 让 Android 合并 Doze 唤醒窗省电；
     * responsive 档位或异常回退使用 setAndAllowWhileIdle。
     */
    public static void scheduleNextHeartbeatAlarm(Context context, int heartbeatMinutes) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            ClockConfigStore store = ClockConfigStore.getInstance(context);
            String profile = normalizePowerProfile(store.getString(ClockConfigStore.KEY_POWER_PROFILE, "balanced"));
            long intervalMs = Math.max(12L, Math.min(180L, heartbeatMinutes)) * 60_000L;
            long triggerAt = SystemClock.elapsedRealtime() + intervalMs;
            PendingIntent pi = buildAlarmPendingIntent(context);

            if (!"responsive".equals(profile)) {
                try {
                    am.setWindow(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, ALARM_WINDOW_MS, pi);
                    return;
                } catch (Exception ignored) {
                }
            }
            am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
        } catch (Exception ignored) {
        }
    }

    public static void cancelHeartbeatAlarm(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(buildAlarmPendingIntent(context));
        } catch (Exception ignored) {
        }
    }
}
