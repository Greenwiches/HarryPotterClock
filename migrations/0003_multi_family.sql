-- 增量迁移：多家庭注册隔离（family_code + 独立管理员密码 PBKDF2 哈希）
ALTER TABLE families ADD COLUMN family_code TEXT;
ALTER TABLE families ADD COLUMN admin_password_hash TEXT;

-- 为已存在的老家庭幂等回填默认家庭号，保证老用户无缝升级
UPDATE families
SET family_code = 'family1'
WHERE id = (SELECT id FROM families ORDER BY created_at ASC LIMIT 1)
  AND family_code IS NULL;

UPDATE families
SET family_code = lower(replace(id, 'fam_', 'f'))
WHERE family_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_families_code ON families(family_code);
