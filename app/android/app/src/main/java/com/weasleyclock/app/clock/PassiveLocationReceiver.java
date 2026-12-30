package com.weasleyclock.app.clock;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class PassiveLocationReceiver extends BroadcastReceiver {

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        Location loc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(LocationManager.KEY_LOCATION_CHANGED, Location.class)
                : intent.getParcelableExtra(LocationManager.KEY_LOCATION_CHANGED);
        if (loc == null) return;

        final PendingResult pending = goAsync();
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            try {
                ClockHttpReporter.reportSample(appCtx, loc, "passive_pi", false);
            } finally {
                pending.finish();
            }
        });
    }
}
