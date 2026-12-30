-- 哈利波特韦斯莱家庭魔法时钟 D1 数据库初始化脚本（WGS-84 EPSG:4326）
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- 全局可见模式：clock_only (C: 纯表盘) | family_map (B: 全家地图互看)
  visibility_mode TEXT NOT NULL DEFAULT 'clock_only' CHECK (visibility_mode IN ('clock_only', 'family_map')),
  -- 默认保活策略：mode_a (静默前台守候) | mode_b (纯被动/定时隐形)
  default_tracking_mode TEXT NOT NULL DEFAULT 'mode_a' CHECK (default_tracking_mode IN ('mode_a', 'mode_b')),
  heartbeat_minutes INTEGER NOT NULL DEFAULT 25,
  min_displacement_m INTEGER NOT NULL DEFAULT 150,
  travel_speed_mps REAL NOT NULL DEFAULT 2.2,
  travel_displacement_m REAL NOT NULL DEFAULT 220,
  away_trip_distance_km REAL NOT NULL DEFAULT 30,
  stale_offline_minutes INTEGER NOT NULL DEFAULT 180,
  auto_learn_wifi INTEGER NOT NULL DEFAULT 1,
  config_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clock_slots (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  color TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'pin',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (family_id, code),
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  avatar_color TEXT NOT NULL DEFAULT '#1a73e8',
  token_hash TEXT,
  -- 单成员保活策略覆盖：inherit | mode_a | mode_b
  tracking_mode TEXT NOT NULL DEFAULT 'inherit' CHECK (tracking_mode IN ('inherit', 'mode_a', 'mode_b')),
  -- 单成员地图可见性覆盖：inherit | clock_only | family_map
  map_visibility_override TEXT NOT NULL DEFAULT 'inherit' CHECK (map_visibility_override IN ('inherit', 'clock_only', 'family_map')),
  share_paused INTEGER NOT NULL DEFAULT 0,
  device_name TEXT,
  runtime_mode TEXT,
  battery_level INTEGER,
  is_charging INTEGER,
  last_config_version INTEGER,
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  -- NULL = 全家共享围栏；非空 = 成员专属围栏
  owner_member_id TEXT,
  slot_code TEXT NOT NULL,
  name TEXT NOT NULL,
  geometry_type TEXT NOT NULL CHECK (geometry_type IN ('circle', 'polygon')),
  center_lon_wgs84 REAL NOT NULL,
  center_lat_wgs84 REAL NOT NULL,
  radius_m REAL NOT NULL DEFAULT 150,
  -- GeoJSON MultiPolygon 坐标数组（WGS-84）
  polygon_json TEXT,
  -- 预计算 [minLon, minLat, maxLon, maxLat] 加速射线判定
  bbox_json TEXT,
  priority INTEGER NOT NULL DEFAULT 10,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_member_id) REFERENCES members(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS wifi_anchors (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  place_id TEXT NOT NULL,
  bssid TEXT,
  ssid TEXT,
  match_mode TEXT NOT NULL DEFAULT 'bssid' CHECK (match_mode IN ('bssid', 'ssid')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto_learned')),
  confirmed INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS observed_wifis (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  bssid TEXT NOT NULL,
  ssid TEXT,
  suggested_place_id TEXT,
  last_lon_wgs84 REAL,
  last_lat_wgs84 REAL,
  last_accuracy_m REAL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  same_place_hit_count INTEGER NOT NULL DEFAULT 0,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  ignored INTEGER NOT NULL DEFAULT 0,
  UNIQUE (family_id, bssid),
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (suggested_place_id) REFERENCES places(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS member_states (
  member_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  slot_code TEXT NOT NULL,
  last_known_slot_code TEXT,
  place_id TEXT,
  place_name TEXT,
  status_note TEXT,
  safe_status_note TEXT,
  lon_wgs84 REAL,
  lat_wgs84 REAL,
  accuracy_m REAL,
  speed_mps REAL,
  wifi_bssid TEXT,
  wifi_ssid TEXT,
  signal_source TEXT,
  confidence REAL NOT NULL DEFAULT 1,
  reason TEXT,
  battery_level INTEGER,
  is_charging INTEGER,
  reported_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS location_logs (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  lon_wgs84 REAL,
  lat_wgs84 REAL,
  accuracy_m REAL,
  speed_mps REAL,
  wifi_bssid TEXT,
  wifi_ssid TEXT,
  signal_source TEXT,
  inferred_slot_code TEXT NOT NULL,
  inferred_place_id TEXT,
  inferred_place_name TEXT,
  reason TEXT,
  battery_level INTEGER,
  is_charging INTEGER,
  reported_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invite_codes (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_places_family ON places(family_id);
CREATE INDEX IF NOT EXISTS idx_wifi_anchors_bssid ON wifi_anchors(family_id, bssid);
CREATE INDEX IF NOT EXISTS idx_wifi_anchors_ssid ON wifi_anchors(family_id, ssid);
CREATE INDEX IF NOT EXISTS idx_logs_member_time ON location_logs(member_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_observed_family_member ON observed_wifis(family_id, member_id);
CREATE INDEX IF NOT EXISTS idx_invite_codes_hash ON invite_codes(code_hash);
