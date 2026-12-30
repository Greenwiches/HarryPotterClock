package com.weasleyclock.app.clock;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 手机重启或覆盖安装 APK 后自动恢复被动监听与 AlarmManager 低功耗调度。
 * 严格遵守 Android 14+ 规范：不在开机广播里直接强拉 location 前台服务。
 */
public class BootCompletedReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }
        Context appCtx = context.getApplicationContext();
        if (ClockConfigStore.getInstance(appCtx).getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            ClockRuntimeController.startOrApplyMode(appCtx, false);
        }
    }
}
