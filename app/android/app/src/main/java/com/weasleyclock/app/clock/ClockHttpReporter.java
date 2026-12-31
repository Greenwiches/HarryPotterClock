package com.weasleyclock.app.clock;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.location.Location;
import android.os.BatteryManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * 端侧静态去重 + 原生 HTTP 上报器 + 远端 policy 热切换。
 */
public final class ClockHttpReporter {

    private static final int CONNECT_TIMEOUT_MS = 8_000;
    private static final int READ_TIMEOUT_MS = 10_000;
    private static final long MIN_REPORT_COOLDOWN_MS = 120_000L; // 非强制且 Wi-Fi 未变时 2 分钟冷却

    private ClockHttpReporter() {}

    public static final class ReportResult {
        public final boolean sent;
        public final boolean skippedByDedup;
        public final String message;

        public ReportResult(boolean sent, boolean skippedByDedup, String message) {
            this.sent = sent;
            this.skippedByDedup = skippedByDedup;
            this.message = message;
        }
    }

    public static ReportResult reportSample(
            Context context,
            Location location,
            String signalSource,
            boolean force
    ) {
        ClockConfigStore store = ClockConfigStore.getInstance(context);
        if (!store.getBoolean(ClockConfigStore.KEY_ENABLED, false)) {
            return new ReportResult(false, true, "时钟后台守护未启用");
        }
        String serverUrl = store.getString(ClockConfigStore.KEY_SERVER_URL, "").trim();
        String token = store.getString(ClockConfigStore.KEY_DEVICE_TOKEN, "").trim();
        if (serverUrl.isEmpty() || token.isEmpty()) {
            return new ReportResult(false, true, "尚未绑定家庭时钟服务器");
        }

        long callStartMs = System.currentTimeMillis();
        WifiSnapshotHelper.WifiSnapshot wifi = WifiSnapshotHelper.readCurrentWifi(context);
        long now = callStartMs;
        long lastSentAt = store.getLong(ClockConfigStore.KEY_LAST_SENT_AT, 0L);
        String lastBssid = store.getString(ClockConfigStore.KEY_LAST_SENT_BSSID, "");
        String lastSsid = store.getString(ClockConfigStore.KEY_LAST_SENT_SSID, "");
        float lastAccuracy = (float) store.getDouble(ClockConfigStore.KEY_LAST_SENT_ACCURACY, 9999.0);
        int minDisplacementM = Math.max(50, store.getInt(ClockConfigStore.KEY_MIN_DISPLACEMENT_M, 150));

        // 端侧自适应静态去重：同时检查 BSSID 与 SSID（彻底修复 Android 12+ 脱敏仅拿到 SSID 时切 Wi-Fi 不更新的 Bug）
        boolean isKnownAnchor = store.isKnownWifiAnchor(wifi);
        String curBssid = wifi.bssid != null ? wifi.bssid : "";
        String curSsid = wifi.ssid != null ? wifi.ssid.trim().toLowerCase() : "";
        boolean bssidChanged = !curBssid.equals(lastBssid);
        boolean ssidChanged = !curSsid.equals(lastSsid);
        boolean wifiChanged = bssidChanged || ssidChanged;
        boolean accuracyImproved = location != null && location.hasAccuracy()
                && location.getAccuracy() <= 120f
                && (Double.isNaN(store.getDouble(ClockConfigStore.KEY_LAST_SENT_LAT, Double.NaN))
                || (lastAccuracy - location.getAccuracy()) > 300f);
        long heartbeatMs = ClockRuntimeController.computeEffectiveHeartbeatMinutes(context, store, isKnownAnchor) * 60_000L;

        if (!force && !wifiChanged && !accuracyImproved && (now - lastSentAt) < MIN_REPORT_COOLDOWN_MS) {
            store.incrementSavedWakeups();
            return new ReportResult(false, true, "冷却期内跳过重复唤醒");
        }

        if (!force && !accuracyImproved && (now - lastSentAt) < heartbeatMs) {
            if (isKnownAnchor && !wifiChanged) {
                store.incrementSavedWakeups();
                return new ReportResult(false, true, "已知 Wi-Fi 稳态，跳过唤醒");
            }
            if (!wifiChanged && location != null) {
                double lastLat = store.getDouble(ClockConfigStore.KEY_LAST_SENT_LAT, Double.NaN);
                double lastLon = store.getDouble(ClockConfigStore.KEY_LAST_SENT_LON, Double.NaN);
                if (!Double.isNaN(lastLat) && !Double.isNaN(lastLon)) {
                    if (haversineM(lastLat, lastLon, location.getLatitude(), location.getLongitude()) < minDisplacementM) {
                        store.incrementSavedWakeups();
                        return new ReportResult(false, true, "位移未超阈值，跳过唤醒");
                    }
                }
            } else if (!wifiChanged) {
                store.incrementSavedWakeups();
                return new ReportResult(false, true, "无新位置且未到心跳周期");
            }
        }

        JSONObject currentPayload = buildPayload(context, location, wifi, signalSource, store, now);
        List<ClockConfigStore.PendingReport> pending = store.peekPendingReports(10);

        JSONObject requestBody = new JSONObject();
        try {
            copyJson(currentPayload, requestBody);
            if (!pending.isEmpty()) {
                JSONArray batchArr = new JSONArray();
                for (ClockConfigStore.PendingReport item : pending) {
                    try {
                        batchArr.put(new JSONObject(item.payloadJson));
                    } catch (Exception ignored) {
                    }
                }
                if (batchArr.length() > 0) requestBody.put("batch", batchArr);
            }
        } catch (Exception e) {
            return new ReportResult(false, false, "构造上报数据失败");
        }

        String endpoint = serverUrl.replaceAll("/+$", "") + "/api/telemetry/report";
        HttpURLConnection conn = null;
        try {
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Authorization", "Bearer " + token);

            byte[] bytes = requestBody.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
                os.flush();
            }

            int code = conn.getResponseCode();
            String respText = readStream(code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream());
            if (code >= 200 && code < 300) {
                store.putLong(ClockConfigStore.KEY_LAST_SENT_AT, now);
                store.putString(ClockConfigStore.KEY_LAST_SENT_BSSID, curBssid);
                store.putString(ClockConfigStore.KEY_LAST_SENT_SSID, curSsid);
                store.putString(ClockConfigStore.KEY_LAST_SIGNAL_SOURCE, signalSource != null ? signalSource : "unknown");
                store.putString(ClockConfigStore.KEY_LAST_ERROR, "");
                if (location != null) {
                    store.putDouble(ClockConfigStore.KEY_LAST_SENT_LAT, location.getLatitude());
                    store.putDouble(ClockConfigStore.KEY_LAST_SENT_LON, location.getLongitude());
                    if (location.hasAccuracy()) {
                        store.putDouble(ClockConfigStore.KEY_LAST_SENT_ACCURACY, location.getAccuracy());
                    }
                }
                if (!pending.isEmpty()) {
                    List<Long> ackIds = new ArrayList<>();
                    for (ClockConfigStore.PendingReport pr : pending) ackIds.add(pr.id);
                    store.deletePendingReports(ackIds);
                }
                if (!respText.isEmpty()) applyPolicyFromResponse(context, store, respText);
                store.recordWakeupMetric(System.currentTimeMillis() - callStartMs, isKnownAnchor);
                return new ReportResult(true, false, isKnownAnchor ? "上报成功（Wi-Fi 锁定）" : "上报成功");
            } else {
                store.enqueuePendingReport(currentPayload);
                store.putString(ClockConfigStore.KEY_LAST_ERROR, "HTTP " + code);
                return new ReportResult(false, false, "服务器返回 HTTP " + code);
            }
        } catch (Exception e) {
            store.enqueuePendingReport(currentPayload);
            store.putString(ClockConfigStore.KEY_LAST_ERROR, e.getMessage() != null ? e.getMessage() : "网络错误");
            return new ReportResult(false, false, "网络异常，已加入断网补报队列");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void applyPolicyFromResponse(Context context, ClockConfigStore store, String respText) {
        try {
            JSONObject policy = new JSONObject(respText).optJSONObject("policy");
            if (policy == null) return;

            int newCfgVer = policy.optInt("configVersion", store.getInt(ClockConfigStore.KEY_CONFIG_VERSION, 1));
            int newHeartbeat = policy.optInt("heartbeatMinutes", store.getInt(ClockConfigStore.KEY_HEARTBEAT_MINUTES, 25));
            int newMinDisp = policy.optInt("minDisplacementM", store.getInt(ClockConfigStore.KEY_MIN_DISPLACEMENT_M, 150));
            String newMode = policy.optString("trackingMode", store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a"));
            JSONArray bssids = policy.optJSONArray("knownWifiBssids");
            JSONArray ssids = policy.optJSONArray("knownWifiSsids");

            String oldMode = store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a");
            store.putInt(ClockConfigStore.KEY_CONFIG_VERSION, newCfgVer);
            store.putInt(ClockConfigStore.KEY_HEARTBEAT_MINUTES, newHeartbeat);
            store.putInt(ClockConfigStore.KEY_MIN_DISPLACEMENT_M, newMinDisp);
            if (bssids != null) store.setKnownWifiBssids(bssids);
            if (ssids != null) store.setKnownWifiSsids(ssids);

            if (("mode_a".equals(newMode) || "mode_b".equals(newMode)) && !newMode.equals(oldMode)) {
                store.putString(ClockConfigStore.KEY_TRACKING_MODE, newMode);
                ClockRuntimeController.applyPolicyMode(context, newMode);
            }
        } catch (Exception ignored) {
        }
    }

    private static JSONObject buildPayload(
            Context context,
            Location location,
            WifiSnapshotHelper.WifiSnapshot wifi,
            String signalSource,
            ClockConfigStore store,
            long now
    ) {
        JSONObject obj = new JSONObject();
        try {
            if (location != null) {
                obj.put("lonWgs84", location.getLongitude());
                obj.put("latWgs84", location.getLatitude());
                if (location.hasAccuracy()) obj.put("accuracyM", location.getAccuracy());
                if (location.hasSpeed()) obj.put("speedMps", location.getSpeed());
            }
            if (wifi.bssid != null) obj.put("wifiBssid", wifi.bssid);
            if (wifi.ssid != null) obj.put("wifiSsid", wifi.ssid);
            obj.put("signalSource", signalSource != null ? signalSource : "unknown");
            obj.put("reportedAt", now);
            obj.put("runtimeMode", store.getString(ClockConfigStore.KEY_TRACKING_MODE, "mode_a"));
            obj.put("deviceName", Build.MANUFACTURER + " " + Build.MODEL);

            Intent batt = context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batt != null) {
                int level = batt.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batt.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) obj.put("batteryLevel", Math.round((level * 100f) / scale));
                int status = batt.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                obj.put("isCharging", status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL);
            }
        } catch (Exception ignored) {
        }
        return obj;
    }

    private static void copyJson(JSONObject from, JSONObject to) throws Exception {
        JSONArray names = from.names();
        if (names == null) return;
        for (int i = 0; i < names.length(); i++) {
            String key = names.getString(i);
            to.put(key, from.get(key));
        }
    }

    private static String readStream(InputStream is) {
        if (is == null) return "";
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static double haversineM(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371008.8;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    }
}
