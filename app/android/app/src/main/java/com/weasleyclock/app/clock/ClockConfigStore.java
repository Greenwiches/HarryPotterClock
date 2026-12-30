package com.weasleyclock.app.clock;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 跨进程安全的 SQLite WAL 配置与断网补报队列存储。
 * 主进程（Capacitor 插件）与独立后台子进程（:clock）均可安全并发读写。
 */
public class ClockConfigStore extends SQLiteOpenHelper {

    private static final String DB_NAME = "weasley_clock_engine.db";
    private static final int DB_VERSION = 1;
    private static final int MAX_PENDING_REPORTS = 50;

    private static final String TABLE_CONFIG = "clock_kv";
    private static final String TABLE_PENDING = "pending_reports";

    public static final String KEY_SERVER_URL = "server_url";
    public static final String KEY_DEVICE_TOKEN = "device_token";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_TRACKING_MODE = "tracking_mode";
    public static final String KEY_ACTIVE_RUNTIME_MODE = "active_runtime_mode";
    public static final String KEY_HEARTBEAT_MINUTES = "heartbeat_minutes";
    public static final String KEY_MIN_DISPLACEMENT_M = "min_displacement_m";
    public static final String KEY_CONFIG_VERSION = "config_version";
    public static final String KEY_KNOWN_BSSIDS = "known_wifi_bssids_json";
    public static final String KEY_LAST_SENT_LAT = "last_sent_lat";
    public static final String KEY_LAST_SENT_LON = "last_sent_lon";
    public static final String KEY_LAST_SENT_BSSID = "last_sent_bssid";
    public static final String KEY_LAST_SENT_AT = "last_sent_at";
    public static final String KEY_LAST_SIGNAL_SOURCE = "last_signal_source";
    public static final String KEY_LAST_ERROR = "last_error";
    public static final String KEY_POWER_PROFILE = "power_profile";
    public static final String KEY_SAVED_WAKEUPS = "saved_wakeups_count";
    public static final String KEY_LAST_NET_LOC_AT = "last_net_loc_at";
    public static final String KEY_APP_SESSION_JSON = "app_session_json";
    public static final String KEY_MAP_SETTINGS_JSON = "map_settings_json";
    public static final String KEY_SAVED_LOGIN_JSON = "saved_login_json";
    public static final String KEY_CUR_WIFI_CONNECTED = "cur_wifi_connected";
    public static final String KEY_CUR_WIFI_BSSID = "cur_wifi_bssid";
    public static final String KEY_CUR_WIFI_SSID = "cur_wifi_ssid";
    public static final String KEY_CUR_WIFI_AT = "cur_wifi_at";

    public static final class PendingReport {
        public final long id;
        public final String payloadJson;

        public PendingReport(long id, String payloadJson) {
            this.id = id;
            this.payloadJson = payloadJson;
        }
    }

    private static volatile ClockConfigStore sInstance;

    public static ClockConfigStore getInstance(Context context) {
        if (sInstance == null) {
            synchronized (ClockConfigStore.class) {
                if (sInstance == null) {
                    sInstance = new ClockConfigStore(context.getApplicationContext());
                }
            }
        }
        return sInstance;
    }

    private ClockConfigStore(Context context) {
        super(context, DB_NAME, null, DB_VERSION);
        setWriteAheadLoggingEnabled(true);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.enableWriteAheadLogging();
        try (Cursor c = db.rawQuery("PRAGMA busy_timeout = 3000", null)) {
            c.moveToFirst();
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE IF NOT EXISTS " + TABLE_CONFIG + " (k TEXT PRIMARY KEY, v TEXT)");
        db.execSQL(
                "CREATE TABLE IF NOT EXISTS " + TABLE_PENDING + " (" +
                        "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                        "payload_json TEXT NOT NULL, " +
                        "created_at INTEGER NOT NULL)"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {}

    public synchronized String getString(String key, String defaultVal) {
        try (Cursor c = getReadableDatabase().query(
                TABLE_CONFIG, new String[]{"v"}, "k = ?", new String[]{key}, null, null, null
        )) {
            if (c.moveToFirst()) {
                String val = c.getString(0);
                return val != null ? val : defaultVal;
            }
        } catch (Exception ignored) {
        }
        return defaultVal;
    }

    public synchronized void putString(String key, String value) {
        try {
            ContentValues cv = new ContentValues();
            cv.put("k", key);
            cv.put("v", value == null ? "" : value);
            getWritableDatabase().insertWithOnConflict(
                    TABLE_CONFIG, null, cv, SQLiteDatabase.CONFLICT_REPLACE
            );
        } catch (Exception ignored) {
        }
    }

    public boolean getBoolean(String key, boolean defaultVal) {
        String s = getString(key, defaultVal ? "1" : "0");
        return "1".equals(s) || "true".equalsIgnoreCase(s);
    }

    public void putBoolean(String key, boolean value) {
        putString(key, value ? "1" : "0");
    }

    public int getInt(String key, int defaultVal) {
        try {
            return Integer.parseInt(getString(key, String.valueOf(defaultVal)));
        } catch (Exception e) {
            return defaultVal;
        }
    }

    public void putInt(String key, int value) {
        putString(key, String.valueOf(value));
    }

    public long getLong(String key, long defaultVal) {
        try {
            return Long.parseLong(getString(key, String.valueOf(defaultVal)));
        } catch (Exception e) {
            return defaultVal;
        }
    }

    public void putLong(String key, long value) {
        putString(key, String.valueOf(value));
    }

    public double getDouble(String key, double defaultVal) {
        try {
            return Double.parseDouble(getString(key, String.valueOf(defaultVal)));
        } catch (Exception e) {
            return defaultVal;
        }
    }

    public void putDouble(String key, double value) {
        putString(key, String.valueOf(value));
    }

    public Set<String> getKnownWifiBssids() {
        Set<String> set = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(getString(KEY_KNOWN_BSSIDS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String b = arr.optString(i, "").trim().toLowerCase();
                if (!b.isEmpty()) set.add(b);
            }
        } catch (Exception ignored) {
        }
        return set;
    }

    public void setKnownWifiBssids(JSONArray arr) {
        putString(KEY_KNOWN_BSSIDS, arr == null ? "[]" : arr.toString());
    }

    public synchronized void enqueuePendingReport(JSONObject payload) {
        if (payload == null) return;
        try {
            SQLiteDatabase db = getWritableDatabase();
            ContentValues cv = new ContentValues();
            cv.put("payload_json", payload.toString());
            cv.put("created_at", System.currentTimeMillis());
            db.insert(TABLE_PENDING, null, cv);
            db.execSQL(
                    "DELETE FROM " + TABLE_PENDING +
                            " WHERE id NOT IN (SELECT id FROM " + TABLE_PENDING +
                            " ORDER BY id DESC LIMIT " + MAX_PENDING_REPORTS + ")"
            );
        } catch (Exception ignored) {
        }
    }

    public synchronized List<PendingReport> peekPendingReports(int limit) {
        List<PendingReport> out = new ArrayList<>();
        try (Cursor c = getReadableDatabase().query(
                TABLE_PENDING, new String[]{"id", "payload_json"}, null, null, null, null,
                "id ASC", String.valueOf(Math.max(1, limit))
        )) {
            while (c.moveToNext()) {
                out.add(new PendingReport(c.getLong(0), c.getString(1)));
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public synchronized void deletePendingReports(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return;
        try {
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                for (Long id : ids) {
                    db.delete(TABLE_PENDING, "id = ?", new String[]{String.valueOf(id)});
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
        } catch (Exception ignored) {
        }
    }

    public synchronized int countPendingReports() {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT COUNT(*) FROM " + TABLE_PENDING, null)) {
            if (c.moveToFirst()) return c.getInt(0);
        } catch (Exception ignored) {
        }
        return 0;
    }

    public synchronized long incrementSavedWakeups() {
        long next = getLong(KEY_SAVED_WAKEUPS, 0L) + 1L;
        putLong(KEY_SAVED_WAKEUPS, next);
        return next;
    }
}
