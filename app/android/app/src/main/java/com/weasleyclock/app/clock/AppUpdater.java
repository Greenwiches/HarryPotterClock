package com.weasleyclock.app.clock;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 免代理流式 APK 自动更新下载与覆盖安装器（保持同签名覆盖升级不丢数据）。
 */
public final class AppUpdater {

    public interface ProgressCallback {
        void onProgress(int percent, long downloadedBytes, long totalBytes);
    }

    public static final class UpdateResult {
        public final boolean ok;
        public final boolean needsInstallPermission;
        public final String message;
        public final String apkPath;

        public UpdateResult(boolean ok, boolean needsInstallPermission, String message, String apkPath) {
            this.ok = ok;
            this.needsInstallPermission = needsInstallPermission;
            this.message = message;
            this.apkPath = apkPath;
        }
    }

    private static final int CONNECT_TIMEOUT_MS = 12_000;
    private static final int READ_TIMEOUT_MS = 45_000;

    private AppUpdater() {}

    public static boolean canRequestPackageInstalls(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return context.getPackageManager().canRequestPackageInstalls();
            } catch (Exception ignored) {
                return false;
            }
        }
        return true;
    }

    public static void openInstallPermissionSettings(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (Exception ignored) {
            }
        }
    }

    public static UpdateResult downloadAndInstall(
            Context context,
            String primaryUrl,
            String fallbackUrl,
            ProgressCallback progressCb
    ) {
        File dir = new File(context.getCacheDir(), "updates");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        File apkFile = new File(dir, "weasley-update.apk");
        File partFile = new File(dir, "weasley-update.apk.part");

        boolean downloaded = false;
        String lastErr = "";
        String[] candidates = (fallbackUrl != null && !fallbackUrl.trim().isEmpty())
                ? new String[]{primaryUrl, fallbackUrl}
                : new String[]{primaryUrl};

        for (String urlStr : candidates) {
            if (urlStr == null || urlStr.trim().isEmpty()) continue;
            try {
                downloadToFile(urlStr.trim(), partFile, progressCb);
                if (isValidApkZip(partFile)) {
                    if (apkFile.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        apkFile.delete();
                    }
                    if (!partFile.renameTo(apkFile)) {
                        throw new Exception("保存安装包失败");
                    }
                    downloaded = true;
                    break;
                } else {
                    lastErr = "安装包校验失败（非有效 APK）";
                    //noinspection ResultOfMethodCallIgnored
                    partFile.delete();
                }
            } catch (Exception e) {
                lastErr = e.getMessage() != null ? e.getMessage() : "下载失败";
                //noinspection ResultOfMethodCallIgnored
                partFile.delete();
            }
        }

        if (!downloaded) {
            return new UpdateResult(false, false, lastErr.isEmpty() ? "下载更新失败" : lastErr, null);
        }

        if (!canRequestPackageInstalls(context)) {
            openInstallPermissionSettings(context);
            return new UpdateResult(
                    true,
                    true,
                    "安装包已下载完成！请在系统设置允许「安装未知应用」后再次点击「立即更新」即可覆盖安装。",
                    apkFile.getAbsolutePath()
            );
        }

        try {
            launchInstaller(context, apkFile);
            return new UpdateResult(true, false, "正在拉起系统安装器覆盖升级…", apkFile.getAbsolutePath());
        } catch (Exception e) {
            return new UpdateResult(false, false, "拉起安装器失败：" + e.getMessage(), apkFile.getAbsolutePath());
        }
    }

    private static void downloadToFile(String urlStr, File dest, ProgressCallback cb) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", "WeasleyClock-Android/1.7.0");

            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc != null && !loc.isEmpty()) {
                    downloadToFile(loc, dest, cb);
                    return;
                }
            }
            if (code < 200 || code >= 300) {
                throw new Exception("HTTP " + code);
            }

            long total = conn.getContentLengthLong();
            long downloaded = 0L;
            int lastPercent = -1;

            try (InputStream is = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(dest)) {
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = is.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    downloaded += n;
                    if (cb != null && total > 0) {
                        int pct = (int) Math.min(100, (downloaded * 100L) / total);
                        if (pct != lastPercent) {
                            lastPercent = pct;
                            cb.onProgress(pct, downloaded, total);
                        }
                    }
                }
                fos.flush();
            }
            if (cb != null) cb.onProgress(100, downloaded, total > 0 ? total : downloaded);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static boolean isValidApkZip(File file) {
        if (!file.exists() || file.length() < 512_000L) return false;
        byte[] magic = new byte[4];
        try (FileInputStream fis = new FileInputStream(file)) {
            if (fis.read(magic) != 4) return false;
            return magic[0] == 0x50 && magic[1] == 0x4B && magic[2] == 0x03 && magic[3] == 0x04;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static void launchInstaller(Context context, File apkFile) {
        Uri uri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
    }
}
