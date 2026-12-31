package com.weasleyclock.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.weasleyclock.app.clock.ClockConfigStore;
import com.weasleyclock.app.clock.ClockRuntimeController;
import com.weasleyclock.app.clock.WeasleyClockPlugin;
import com.weasleyclock.app.clock.WifiSnapshotHelper;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {

    private static final ExecutorService RESUME_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final long APP_OPEN_REFRESH_MIN_GAP_MS = 15_000L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Capacitor 9 要求自定义插件必须在 super.onCreate() 之前注册
        registerPlugin(WeasleyClockPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        // 一打开 App 或切回前台：立即探测 Wi-Fi、确保守护引擎运转，并在距上次上报 >15s 时异步瞬间刷新一次位置
        final android.content.Context appCtx = getApplicationContext();
        final ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (ClockRuntimeController.hasForegroundLocationPermission(appCtx)) {
            WifiSnapshotHelper.probeCurrentWifiAsync(appCtx);
            if (store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
                ClockRuntimeController.startOrApplyMode(appCtx, true);
                long lastSentAt = store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L);
                if (System.currentTimeMillis() - lastSentAt > APP_OPEN_REFRESH_MIN_GAP_MS) {
                    RESUME_EXECUTOR.execute(() ->
                            ClockRuntimeController.performInstantRefresh(appCtx, "app_open", true, true)
                    );
                }
            }
        }
    }
}
