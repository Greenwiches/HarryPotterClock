package com.weasleyclock.app.clock;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 监听系统定位总开关切换：当用户把定位从「关闭」拨到「开启」时，
 * 立即通过 :clock 进程瞬间触发一次低功耗定位 + Wi-Fi 双源刷新（10s 防抖）。
 */
public class LocationModeReceiver extends BroadcastReceiver {

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final long DEBOUNCE_MS = 10_000L;
    private static volatile long lastTriggerMs = 0L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!LocationManager.MODE_CHANGED_ACTION.equals(action)
                && !LocationManager.PROVIDERS_CHANGED_ACTION.equals(action)) {
            return;
        }
        final Context appCtx = context.getApplicationContext();
        final ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) return;

        final boolean enabledNow = ClockRuntimeController.isLocationServiceEnabled(appCtx);
        final boolean wasEnabled = store.getBoolean(ClockConfigStore.KEY_LAST_LOC_ENABLED, false);
        store.putBoolean(ClockConfigStore.KEY_LAST_LOC_ENABLED, enabledNow);

        // 仅在「关 -> 开」跃迁时触发一次瞬间刷新，避免 PROVIDERS_CHANGED 反复抖动耗电
        if (!enabledNow || wasEnabled) return;

        long now = System.currentTimeMillis();
        if (now - lastTriggerMs < DEBOUNCE_MS) return;
        lastTriggerMs = now;

        final PendingResult pending = goAsync();
        EXECUTOR.execute(() -> {
            try {
                // 等待系统网络定位提供商就绪 1.5s 再刷新
                try {
                    Thread.sleep(1_500L);
                } catch (InterruptedException ignored) {
                }
                ClockRuntimeController.performInstantRefresh(appCtx, "location_enabled", true, true);
            } finally {
                pending.finish();
            }
        });
    }
}
