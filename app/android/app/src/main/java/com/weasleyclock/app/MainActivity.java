package com.weasleyclock.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.weasleyclock.app.clock.ClockConfigStore;
import com.weasleyclock.app.clock.ClockRuntimeController;
import com.weasleyclock.app.clock.WeasleyClockPlugin;
import com.weasleyclock.app.clock.WifiSnapshotHelper;

public class MainActivity extends BridgeActivity {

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
        // 从系统权限弹窗/设置页切回后，只要具备定位权限立即探测当前真实 Wi-Fi，并恢复后台守护引擎
        android.content.Context appCtx = getApplicationContext();
        if (ClockRuntimeController.hasForegroundLocationPermission(appCtx)) {
            WifiSnapshotHelper.probeCurrentWifiAsync(appCtx);
            ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
            if (store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
                ClockRuntimeController.startOrApplyMode(appCtx, true);
            }
        }
    }
}
