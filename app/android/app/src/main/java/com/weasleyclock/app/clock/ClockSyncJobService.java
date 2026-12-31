package com.weasleyclock.app.clock;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 系统级持久化 JobScheduler 任务（独立 :clock 进程）。
 * 当 App 被划掉或系统回收主界面进程后，由系统内核按低功耗窗口瞬间唤醒本服务，
 * 在 1–3 秒内完成 Wi-Fi/低功耗定位检查与上报，随后立刻 jobFinished 释放进程（零 WebView 唤醒）。
 */
public class ClockSyncJobService extends JobService {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public boolean onStartJob(JobParameters params) {
        final Context appCtx = getApplicationContext();
        final ClockConfigStore store = ClockConfigStore.getInstance(appCtx);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            ClockRuntimeController.cancelPeriodicSyncJob(appCtx);
            return false;
        }

        executor.execute(() -> {
            try {
                // 若前台服务刚刚（<12分钟）已上报过，跳过冗余唤醒省电
                long lastSentAt = store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L);
                String mode = store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a");
                String activeMode = store.getString(ClockConfigStore.KEY_ACTIVE_RUNTIME_MODE, "stopped");
                long sinceLastMs = System.currentTimeMillis() - lastSentAt;
                if ("mode_a".equals(mode) && "mode_a".equals(activeMode) && sinceLastMs < 12 * 60_000L) {
                    store.incrementSavedWakeups();
                    return;
                }
                ClockRuntimeController.performInstantRefresh(appCtx, "job_wakeup", true, false);
            } catch (Exception ignored) {
            } finally {
                jobFinished(params, false);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    @Override
    public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }
}
