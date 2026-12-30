-- 增量迁移：嵌套围栏与智能规则字段 + 默认补齐「宿舍 (dorm)」槽位
ALTER TABLE families ADD COLUMN outing_distance_km REAL NOT NULL DEFAULT 5;
ALTER TABLE families ADD COLUMN home_city TEXT;
ALTER TABLE families ADD COLUMN amap_web_key TEXT;

-- 为已存在的家庭幂等补齐「宿舍 (dorm)」槽位（排序紧跟在家之后）
INSERT OR IGNORE INTO clock_slots (id, family_id, code, label, color, icon, sort_order, is_system, created_at)
SELECT
  'slot_dorm_' || id,
  id,
  'dorm',
  '宿舍',
  '#2a6b63',
  'dorm',
  1,
  0,
  updated_at
FROM families;
