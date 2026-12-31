import { generateId } from '../auth/crypto';
import {
  computeMultiPolygonBBox,
  computeMultiPolygonCenter,
  normalizeBssid,
  normalizeSsid,
} from '../geo/geometry';
import { DEFAULT_SLOTS } from '../types';
import type {
  BBoxWgs84,
  ClockSlotRecord,
  DevicePolicy,
  FamilyRecord,
  GeometryType,
  LocationLogRecord,
  MemberRecord,
  MemberRole,
  MemberStateRecord,
  MultiPolygonCoords,
  ObservedWifiRecord,
  PlaceRecord,
  TrackingModeSetting,
  VisibilityMode,
  VisibilityOverride,
  WifiAnchorRecord,
  WifiAnchorSource,
  WifiMatchMode,
} from '../types';

function mapFamily(row: Record<string, unknown>): FamilyRecord {
  const adminPasswordHash = row.admin_password_hash ? String(row.admin_password_hash) : null;
  return {
    id: String(row.id),
    familyCode: row.family_code ? String(row.family_code) : null,
    name: String(row.name),
    adminPasswordHash,
    hasAdminPassword: Boolean(adminPasswordHash),
    visibilityMode: (row.visibility_mode as VisibilityMode) ?? 'clock_only',
    defaultTrackingMode: (row.default_tracking_mode as 'mode_a' | 'mode_b') ?? 'mode_a',
    heartbeatMinutes: Number(row.heartbeat_minutes ?? 25),
    minDisplacementM: Number(row.min_displacement_m ?? 150),
    travelSpeedMps: Number(row.travel_speed_mps ?? 2.2),
    travelDisplacementM: Number(row.travel_displacement_m ?? 220),
    outingDistanceKm: Number(row.outing_distance_km ?? 5),
    awayTripDistanceKm: Number(row.away_trip_distance_km ?? 30),
    staleOfflineMinutes: Number(row.stale_offline_minutes ?? 180),
    autoLearnWifi: Boolean(Number(row.auto_learn_wifi ?? 1)),
    homeCity: row.home_city ? String(row.home_city) : null,
    amapWebKey: row.amap_web_key ? String(row.amap_web_key) : null,
    configVersion: Number(row.config_version ?? 1),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapSlot(row: Record<string, unknown>): ClockSlotRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    code: String(row.code),
    label: String(row.label),
    color: String(row.color),
    icon: String(row.icon ?? 'pin'),
    sortOrder: Number(row.sort_order ?? 0),
    isSystem: Boolean(Number(row.is_system ?? 0)),
    createdAt: Number(row.created_at),
  };
}

function mapMember(row: Record<string, unknown>): MemberRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    name: String(row.name),
    role: (row.role as MemberRole) ?? 'member',
    avatarColor: String(row.avatar_color ?? '#1a73e8'),
    tokenHash: row.token_hash ? String(row.token_hash) : null,
    trackingMode: (row.tracking_mode as TrackingModeSetting) ?? 'inherit',
    mapVisibilityOverride: (row.map_visibility_override as VisibilityOverride) ?? 'inherit',
    sharePaused: Boolean(Number(row.share_paused ?? 0)),
    deviceName: row.device_name ? String(row.device_name) : null,
    runtimeMode: row.runtime_mode ? String(row.runtime_mode) : null,
    batteryLevel: row.battery_level != null ? Number(row.battery_level) : null,
    isCharging: row.is_charging != null ? Boolean(Number(row.is_charging)) : null,
    lastConfigVersion: row.last_config_version != null ? Number(row.last_config_version) : null,
    lastSeenAt: row.last_seen_at != null ? Number(row.last_seen_at) : null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function safeJsonParse<T>(val: unknown): T | null {
  if (typeof val !== 'string' || !val) return null;
  try {
    return JSON.parse(val) as T;
  } catch {
    return null;
  }
}

function mapPlace(row: Record<string, unknown>): PlaceRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    ownerMemberId: row.owner_member_id ? String(row.owner_member_id) : null,
    slotCode: String(row.slot_code),
    name: String(row.name),
    geometryType: (row.geometry_type as GeometryType) ?? 'circle',
    centerLonWgs84: Number(row.center_lon_wgs84),
    centerLatWgs84: Number(row.center_lat_wgs84),
    radiusM: Number(row.radius_m ?? 150),
    polygonWgs84: safeJsonParse<MultiPolygonCoords>(row.polygon_json),
    bboxWgs84: safeJsonParse<BBoxWgs84>(row.bbox_json),
    priority: Number(row.priority ?? 10),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapWifiAnchor(row: Record<string, unknown>): WifiAnchorRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    placeId: String(row.place_id),
    bssid: row.bssid ? String(row.bssid) : null,
    ssid: row.ssid ? String(row.ssid) : null,
    matchMode: (row.match_mode as WifiMatchMode) ?? 'bssid',
    source: (row.source as WifiAnchorSource) ?? 'manual',
    confirmed: Boolean(Number(row.confirmed ?? 1)),
    note: row.note ? String(row.note) : null,
    createdAt: Number(row.created_at),
  };
}

function mapObservedWifi(row: Record<string, unknown>): ObservedWifiRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    memberId: String(row.member_id),
    bssid: String(row.bssid),
    ssid: row.ssid ? String(row.ssid) : null,
    suggestedPlaceId: row.suggested_place_id ? String(row.suggested_place_id) : null,
    lastLonWgs84: row.last_lon_wgs84 != null ? Number(row.last_lon_wgs84) : null,
    lastLatWgs84: row.last_lat_wgs84 != null ? Number(row.last_lat_wgs84) : null,
    lastAccuracyM: row.last_accuracy_m != null ? Number(row.last_accuracy_m) : null,
    hitCount: Number(row.hit_count ?? 1),
    samePlaceHitCount: Number(row.same_place_hit_count ?? 0),
    firstSeenAt: Number(row.first_seen_at),
    lastSeenAt: Number(row.last_seen_at),
    ignored: Boolean(Number(row.ignored ?? 0)),
  };
}

function mapMemberState(row: Record<string, unknown>): MemberStateRecord {
  return {
    memberId: String(row.member_id),
    familyId: String(row.family_id),
    slotCode: String(row.slot_code),
    lastKnownSlotCode: row.last_known_slot_code ? String(row.last_known_slot_code) : null,
    placeId: row.place_id ? String(row.place_id) : null,
    placeName: row.place_name ? String(row.place_name) : null,
    statusNote: row.status_note ? String(row.status_note) : null,
    safeStatusNote: row.safe_status_note ? String(row.safe_status_note) : null,
    lonWgs84: row.lon_wgs84 != null ? Number(row.lon_wgs84) : null,
    latWgs84: row.lat_wgs84 != null ? Number(row.lat_wgs84) : null,
    accuracyM: row.accuracy_m != null ? Number(row.accuracy_m) : null,
    speedMps: row.speed_mps != null ? Number(row.speed_mps) : null,
    wifiBssid: row.wifi_bssid ? String(row.wifi_bssid) : null,
    wifiSsid: row.wifi_ssid ? String(row.wifi_ssid) : null,
    signalSource: row.signal_source ? String(row.signal_source) : null,
    confidence: Number(row.confidence ?? 1),
    reason: row.reason ? String(row.reason) : null,
    batteryLevel: row.battery_level != null ? Number(row.battery_level) : null,
    isCharging: row.is_charging != null ? Boolean(Number(row.is_charging)) : null,
    reportedAt: Number(row.reported_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapLog(row: Record<string, unknown>): LocationLogRecord {
  return {
    id: String(row.id),
    familyId: String(row.family_id),
    memberId: String(row.member_id),
    lonWgs84: row.lon_wgs84 != null ? Number(row.lon_wgs84) : null,
    latWgs84: row.lat_wgs84 != null ? Number(row.lat_wgs84) : null,
    accuracyM: row.accuracy_m != null ? Number(row.accuracy_m) : null,
    speedMps: row.speed_mps != null ? Number(row.speed_mps) : null,
    wifiBssid: row.wifi_bssid ? String(row.wifi_bssid) : null,
    wifiSsid: row.wifi_ssid ? String(row.wifi_ssid) : null,
    signalSource: row.signal_source ? String(row.signal_source) : null,
    inferredSlotCode: String(row.inferred_slot_code),
    inferredPlaceId: row.inferred_place_id ? String(row.inferred_place_id) : null,
    inferredPlaceName: row.inferred_place_name ? String(row.inferred_place_name) : null,
    reason: row.reason ? String(row.reason) : null,
    batteryLevel: row.battery_level != null ? Number(row.battery_level) : null,
    isCharging: row.is_charging != null ? Boolean(Number(row.is_charging)) : null,
    reportedAt: Number(row.reported_at),
    createdAt: Number(row.created_at),
  };
}

export async function countFamilies(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) as cnt FROM families').first<Record<string, unknown>>();
  return Number(row?.cnt ?? 0);
}

export async function getAnyFamily(db: D1Database): Promise<FamilyRecord | null> {
  const row = await db.prepare('SELECT * FROM families ORDER BY created_at ASC LIMIT 1').first<Record<string, unknown>>();
  return row ? mapFamily(row) : null;
}

export async function getFamilyById(db: D1Database, familyId: string): Promise<FamilyRecord | null> {
  const row = await db.prepare('SELECT * FROM families WHERE id = ?').bind(familyId).first<Record<string, unknown>>();
  return row ? mapFamily(row) : null;
}

export async function getFamilyByCode(db: D1Database, familyCode: string): Promise<FamilyRecord | null> {
  const row = await db
    .prepare('SELECT * FROM families WHERE lower(family_code) = lower(?) LIMIT 1')
    .bind(familyCode.trim())
    .first<Record<string, unknown>>();
  return row ? mapFamily(row) : null;
}

export function sanitizeFamilyForClient(family: FamilyRecord): Omit<FamilyRecord, 'adminPasswordHash'> {
  const { adminPasswordHash: _omit, ...rest } = family;
  return rest;
}

export async function createFamilyWithAdmin(
  db: D1Database,
  input: {
    familyCode: string;
    familyName: string;
    adminName: string;
    adminPasswordHash: string | null;
    adminTokenHash: string;
    avatarColor?: string;
  }
): Promise<{ family: FamilyRecord; admin: MemberRecord }> {
  const now = Date.now();
  const familyId = generateId('fam');
  const adminId = generateId('mem');

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO families (
          id, family_code, name, admin_password_hash, visibility_mode, default_tracking_mode, heartbeat_minutes, min_displacement_m,
          travel_speed_mps, travel_displacement_m, outing_distance_km, away_trip_distance_km, stale_offline_minutes,
          auto_learn_wifi, config_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'clock_only', 'mode_a', 25, 150, 2.2, 220, 5, 30, 180, 1, 1, ?, ?)`
      )
      .bind(
        familyId,
        input.familyCode.trim().toLowerCase(),
        input.familyName.trim() || '韦斯莱家',
        input.adminPasswordHash,
        now,
        now
      ),
    ...DEFAULT_SLOTS.map((s) =>
      db
        .prepare(
          `INSERT INTO clock_slots (id, family_id, code, label, color, icon, sort_order, is_system, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(generateId('slot'), familyId, s.code, s.label, s.color, s.icon, s.sortOrder, s.isSystem ? 1 : 0, now)
    ),
    db
      .prepare(
        `INSERT INTO members (
          id, family_id, name, role, avatar_color, token_hash, tracking_mode, map_visibility_override,
          share_paused, created_at, updated_at
        ) VALUES (?, ?, ?, 'admin', ?, ?, 'inherit', 'inherit', 0, ?, ?)`
      )
      .bind(adminId, familyId, input.adminName.trim() || '管理者', input.avatarColor ?? '#1e5641', input.adminTokenHash, now, now),
  ];

  await db.batch(stmts);
  const family = (await getFamilyById(db, familyId))!;
  const admin = (await getMemberById(db, adminId))!;
  return { family, admin };
}

export async function bootstrapFamilyAndAdmin(
  db: D1Database,
  input: {
    familyCode?: string;
    familyName: string;
    adminName: string;
    adminPasswordHash?: string | null;
    adminTokenHash: string;
    avatarColor?: string;
  }
): Promise<{ family: FamilyRecord; admin: MemberRecord }> {
  return createFamilyWithAdmin(db, {
    familyCode: input.familyCode || 'family1',
    familyName: input.familyName,
    adminName: input.adminName,
    adminPasswordHash: input.adminPasswordHash ?? null,
    adminTokenHash: input.adminTokenHash,
    avatarColor: input.avatarColor,
  });
}

export async function updateFamilyCredentials(
  db: D1Database,
  familyId: string,
  patch: { familyCode?: string; adminPasswordHash?: string }
): Promise<FamilyRecord | null> {
  const cur = await getFamilyById(db, familyId);
  if (!cur) return null;
  const now = Date.now();
  await db
    .prepare(
      `UPDATE families SET
        family_code = ?,
        admin_password_hash = ?,
        updated_at = ?
       WHERE id = ?`
    )
    .bind(
      patch.familyCode !== undefined ? patch.familyCode.trim().toLowerCase() : cur.familyCode,
      patch.adminPasswordHash !== undefined ? patch.adminPasswordHash : cur.adminPasswordHash,
      now,
      familyId
    )
    .run();
  return getFamilyById(db, familyId);
}

export async function bumpFamilyConfigVersion(db: D1Database, familyId: string): Promise<number> {
  const now = Date.now();
  await db
    .prepare('UPDATE families SET config_version = config_version + 1, updated_at = ? WHERE id = ?')
    .bind(now, familyId)
    .run();
  const fam = await getFamilyById(db, familyId);
  return fam?.configVersion ?? 1;
}

export async function updateFamilySettings(
  db: D1Database,
  familyId: string,
  patch: Partial<{
    name: string;
    visibilityMode: VisibilityMode;
    defaultTrackingMode: 'mode_a' | 'mode_b';
    heartbeatMinutes: number;
    minDisplacementM: number;
    travelSpeedMps: number;
    travelDisplacementM: number;
    outingDistanceKm: number;
    awayTripDistanceKm: number;
    staleOfflineMinutes: number;
    autoLearnWifi: boolean;
    homeCity: string | null;
    amapWebKey: string | null;
  }>
): Promise<FamilyRecord | null> {
  const cur = await getFamilyById(db, familyId);
  if (!cur) return null;
  const now = Date.now();
  const nextHomeCity = patch.homeCity === undefined ? cur.homeCity : (patch.homeCity?.trim() || null);
  const nextAmapKey = patch.amapWebKey === undefined ? cur.amapWebKey : (patch.amapWebKey?.trim() || null);
  await db
    .prepare(
      `UPDATE families SET
        name = ?,
        visibility_mode = ?,
        default_tracking_mode = ?,
        heartbeat_minutes = ?,
        min_displacement_m = ?,
        travel_speed_mps = ?,
        travel_displacement_m = ?,
        outing_distance_km = ?,
        away_trip_distance_km = ?,
        stale_offline_minutes = ?,
        auto_learn_wifi = ?,
        home_city = ?,
        amap_web_key = ?,
        config_version = config_version + 1,
        updated_at = ?
       WHERE id = ?`
    )
    .bind(
      patch.name?.trim() || cur.name,
      patch.visibilityMode ?? cur.visibilityMode,
      patch.defaultTrackingMode ?? cur.defaultTrackingMode,
      clampInt(patch.heartbeatMinutes, 5, 180, cur.heartbeatMinutes),
      clampInt(patch.minDisplacementM, 30, 2000, cur.minDisplacementM),
      clampFloat(patch.travelSpeedMps, 0.8, 15, cur.travelSpeedMps),
      clampInt(patch.travelDisplacementM, 50, 3000, cur.travelDisplacementM),
      clampFloat(patch.outingDistanceKm, 0.5, 50, cur.outingDistanceKm),
      clampFloat(patch.awayTripDistanceKm, 5, 500, cur.awayTripDistanceKm),
      clampInt(patch.staleOfflineMinutes, 15, 1440, cur.staleOfflineMinutes),
      patch.autoLearnWifi === undefined ? (cur.autoLearnWifi ? 1 : 0) : patch.autoLearnWifi ? 1 : 0,
      nextHomeCity,
      nextAmapKey,
      now,
      familyId
    )
    .run();
  return getFamilyById(db, familyId);
}

function clampInt(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampFloat(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export async function listSlots(db: D1Database, familyId: string): Promise<ClockSlotRecord[]> {
  const res = await db
    .prepare('SELECT * FROM clock_slots WHERE family_id = ? ORDER BY sort_order ASC, created_at ASC')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapSlot);
}

export async function upsertSlot(
  db: D1Database,
  familyId: string,
  input: { id?: string; code: string; label: string; color: string; icon?: string; sortOrder?: number }
): Promise<ClockSlotRecord> {
  const cleanCode = input.code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const now = Date.now();
  if (input.id) {
    await db
      .prepare('UPDATE clock_slots SET label = ?, color = ?, icon = ?, sort_order = ? WHERE id = ? AND family_id = ?')
      .bind(input.label.trim(), input.color, input.icon ?? 'pin', input.sortOrder ?? 0, input.id, familyId)
      .run();
    const row = await db.prepare('SELECT * FROM clock_slots WHERE id = ?').bind(input.id).first<Record<string, unknown>>();
    if (row) return mapSlot(row);
  }
  const id = generateId('slot');
  await db
    .prepare(
      `INSERT INTO clock_slots (id, family_id, code, label, color, icon, sort_order, is_system, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
       ON CONFLICT(family_id, code) DO UPDATE SET
         label = excluded.label,
         color = excluded.color,
         icon = excluded.icon`
    )
    .bind(id, familyId, cleanCode, input.label.trim(), input.color, input.icon ?? 'pin', input.sortOrder ?? 10, now)
    .run();
  const row = await db
    .prepare('SELECT * FROM clock_slots WHERE family_id = ? AND code = ?')
    .bind(familyId, cleanCode)
    .first<Record<string, unknown>>();
  return mapSlot(row!);
}

export async function deleteSlot(db: D1Database, familyId: string, slotId: string): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM clock_slots WHERE id = ? AND family_id = ? AND is_system = 0')
    .bind(slotId, familyId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function getMemberByTokenHash(db: D1Database, tokenHash: string): Promise<MemberRecord | null> {
  const row = await db.prepare('SELECT * FROM members WHERE token_hash = ? LIMIT 1').bind(tokenHash).first<Record<string, unknown>>();
  return row ? mapMember(row) : null;
}

export async function getMemberById(db: D1Database, memberId: string): Promise<MemberRecord | null> {
  const row = await db.prepare('SELECT * FROM members WHERE id = ?').bind(memberId).first<Record<string, unknown>>();
  return row ? mapMember(row) : null;
}

export async function getFirstAdmin(db: D1Database, familyId: string): Promise<MemberRecord | null> {
  const row = await db
    .prepare("SELECT * FROM members WHERE family_id = ? AND role = 'admin' ORDER BY created_at ASC LIMIT 1")
    .bind(familyId)
    .first<Record<string, unknown>>();
  return row ? mapMember(row) : null;
}

export async function listMembers(db: D1Database, familyId: string): Promise<MemberRecord[]> {
  const res = await db
    .prepare('SELECT * FROM members WHERE family_id = ? ORDER BY role DESC, created_at ASC')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapMember);
}

export async function createMember(
  db: D1Database,
  familyId: string,
  input: { name: string; role?: MemberRole; avatarColor?: string; trackingMode?: TrackingModeSetting }
): Promise<MemberRecord> {
  const id = generateId('mem');
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO members (
        id, family_id, name, role, avatar_color, tracking_mode, map_visibility_override,
        share_paused, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'inherit', 0, ?, ?)`
    )
    .bind(
      id,
      familyId,
      input.name.trim(),
      input.role ?? 'member',
      input.avatarColor ?? '#1a73e8',
      input.trackingMode ?? 'inherit',
      now,
      now
    )
    .run();
  return (await getMemberById(db, id))!;
}

export async function updateMember(
  db: D1Database,
  familyId: string,
  memberId: string,
  patch: Partial<{
    name: string;
    role: MemberRole;
    avatarColor: string;
    trackingMode: TrackingModeSetting;
    mapVisibilityOverride: VisibilityOverride;
    sharePaused: boolean;
    tokenHash: string | null;
    deviceName: string | null;
    runtimeMode: string | null;
    batteryLevel: number | null;
    isCharging: boolean | null;
    lastConfigVersion: number | null;
    lastSeenAt: number | null;
  }>
): Promise<MemberRecord | null> {
  const cur = await getMemberById(db, memberId);
  if (!cur || cur.familyId !== familyId) return null;
  const now = Date.now();
  await db
    .prepare(
      `UPDATE members SET
        name = ?, role = ?, avatar_color = ?, tracking_mode = ?, map_visibility_override = ?,
        share_paused = ?, token_hash = ?, device_name = ?, runtime_mode = ?, battery_level = ?,
        is_charging = ?, last_config_version = ?, last_seen_at = ?, updated_at = ?
       WHERE id = ? AND family_id = ?`
    )
    .bind(
      patch.name?.trim() || cur.name,
      patch.role ?? cur.role,
      patch.avatarColor ?? cur.avatarColor,
      patch.trackingMode ?? cur.trackingMode,
      patch.mapVisibilityOverride ?? cur.mapVisibilityOverride,
      patch.sharePaused === undefined ? (cur.sharePaused ? 1 : 0) : patch.sharePaused ? 1 : 0,
      patch.tokenHash === undefined ? cur.tokenHash : patch.tokenHash,
      patch.deviceName === undefined ? cur.deviceName : patch.deviceName,
      patch.runtimeMode === undefined ? cur.runtimeMode : patch.runtimeMode,
      patch.batteryLevel === undefined ? cur.batteryLevel : patch.batteryLevel,
      patch.isCharging === undefined ? (cur.isCharging == null ? null : cur.isCharging ? 1 : 0) : patch.isCharging == null ? null : patch.isCharging ? 1 : 0,
      patch.lastConfigVersion === undefined ? cur.lastConfigVersion : patch.lastConfigVersion,
      patch.lastSeenAt === undefined ? cur.lastSeenAt : patch.lastSeenAt,
      now,
      memberId,
      familyId
    )
    .run();
  return getMemberById(db, memberId);
}

export async function deleteMember(db: D1Database, familyId: string, memberId: string): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM members WHERE id = ? AND family_id = ?')
    .bind(memberId, familyId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function createInviteCode(
  db: D1Database,
  familyId: string,
  memberId: string,
  codeHash: string,
  ttlMinutes = 60 * 24
): Promise<{ id: string; expiresAt: number }> {
  const id = generateId('inv');
  const now = Date.now();
  const expiresAt = now + ttlMinutes * 60_000;
  await db
    .prepare(
      `INSERT INTO invite_codes (id, family_id, member_id, code_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(id, familyId, memberId, codeHash, expiresAt, now)
    .run();
  return { id, expiresAt };
}

export async function consumeInviteCode(
  db: D1Database,
  codeHash: string,
  deviceTokenHash: string,
  deviceName?: string | null
): Promise<{ member: MemberRecord; family: FamilyRecord } | null> {
  const now = Date.now();
  const row = await db
    .prepare('SELECT * FROM invite_codes WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? LIMIT 1')
    .bind(codeHash, now)
    .first<Record<string, unknown>>();
  if (!row) return null;

  const inviteId = String(row.id);
  const memberId = String(row.member_id);
  const familyId = String(row.family_id);

  await db.batch([
    db.prepare('UPDATE invite_codes SET used_at = ? WHERE id = ?').bind(now, inviteId),
    db
      .prepare('UPDATE members SET token_hash = ?, device_name = COALESCE(?, device_name), updated_at = ? WHERE id = ?')
      .bind(deviceTokenHash, deviceName ?? null, now, memberId),
  ]);

  const member = await getMemberById(db, memberId);
  const family = await getFamilyById(db, familyId);
  if (!member || !family) return null;
  return { member, family };
}

export async function listPlaces(db: D1Database, familyId: string): Promise<PlaceRecord[]> {
  const res = await db
    .prepare('SELECT * FROM places WHERE family_id = ? ORDER BY priority DESC, created_at ASC')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapPlace);
}

export async function getPlaceById(db: D1Database, placeId: string): Promise<PlaceRecord | null> {
  const row = await db.prepare('SELECT * FROM places WHERE id = ?').bind(placeId).first<Record<string, unknown>>();
  return row ? mapPlace(row) : null;
}

export async function createOrUpdatePlace(
  db: D1Database,
  familyId: string,
  input: {
    id?: string;
    ownerMemberId?: string | null;
    slotCode: string;
    name: string;
    geometryType: GeometryType;
    centerLonWgs84?: number;
    centerLatWgs84?: number;
    radiusM?: number;
    polygonWgs84?: MultiPolygonCoords | null;
    priority?: number;
  }
): Promise<PlaceRecord> {
  const now = Date.now();
  let centerLon = input.centerLonWgs84 ?? 0;
  let centerLat = input.centerLatWgs84 ?? 0;
  let radiusM = Math.max(20, Math.min(20000, Math.round(input.radiusM ?? 150)));
  let bboxJson: string | null = null;
  let polygonJson: string | null = null;

  if (input.geometryType === 'polygon' && input.polygonWgs84 && input.polygonWgs84.length > 0) {
    const bbox = computeMultiPolygonBBox(input.polygonWgs84);
    const center = computeMultiPolygonCenter(input.polygonWgs84);
    if (bbox) bboxJson = JSON.stringify(bbox);
    if (center) {
      if (input.centerLonWgs84 == null) centerLon = center.lon;
      if (input.centerLatWgs84 == null) centerLat = center.lat;
      // 多边形强制使用真实外接包络半径，避免被表单默认值污染
      radiusM = center.radiusM;
    }
    polygonJson = JSON.stringify(input.polygonWgs84);
  }

  if (input.id) {
    await db
      .prepare(
        `UPDATE places SET
          owner_member_id = ?, slot_code = ?, name = ?, geometry_type = ?,
          center_lon_wgs84 = ?, center_lat_wgs84 = ?, radius_m = ?,
          polygon_json = ?, bbox_json = ?, priority = ?, updated_at = ?
         WHERE id = ? AND family_id = ?`
      )
      .bind(
        input.ownerMemberId ?? null,
        input.slotCode,
        input.name.trim(),
        input.geometryType,
        centerLon,
        centerLat,
        radiusM,
        polygonJson,
        bboxJson,
        input.priority ?? 10,
        now,
        input.id,
        familyId
      )
      .run();
    await bumpFamilyConfigVersion(db, familyId);
    return (await getPlaceById(db, input.id))!;
  }

  const id = generateId('plc');
  await db
    .prepare(
      `INSERT INTO places (
        id, family_id, owner_member_id, slot_code, name, geometry_type,
        center_lon_wgs84, center_lat_wgs84, radius_m, polygon_json, bbox_json,
        priority, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      familyId,
      input.ownerMemberId ?? null,
      input.slotCode,
      input.name.trim(),
      input.geometryType,
      centerLon,
      centerLat,
      radiusM,
      polygonJson,
      bboxJson,
      input.priority ?? 10,
      now,
      now
    )
    .run();
  await bumpFamilyConfigVersion(db, familyId);
  return (await getPlaceById(db, id))!;
}

export async function deletePlace(db: D1Database, familyId: string, placeId: string): Promise<boolean> {
  const res = await db.prepare('DELETE FROM places WHERE id = ? AND family_id = ?').bind(placeId, familyId).run();
  if ((res.meta?.changes ?? 0) > 0) {
    await bumpFamilyConfigVersion(db, familyId);
    return true;
  }
  return false;
}

export async function listWifiAnchors(db: D1Database, familyId: string): Promise<WifiAnchorRecord[]> {
  const res = await db
    .prepare('SELECT * FROM wifi_anchors WHERE family_id = ? ORDER BY created_at DESC')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapWifiAnchor);
}

export async function createWifiAnchor(
  db: D1Database,
  familyId: string,
  input: {
    placeId: string;
    bssid?: string | null;
    ssid?: string | null;
    matchMode: WifiMatchMode;
    source?: WifiAnchorSource;
    note?: string | null;
  }
): Promise<WifiAnchorRecord> {
  const id = generateId('wf');
  const now = Date.now();
  const cleanBssid = normalizeBssid(input.bssid);
  const cleanSsid = normalizeSsid(input.ssid);
  await db
    .prepare(
      `INSERT INTO wifi_anchors (id, family_id, place_id, bssid, ssid, match_mode, source, confirmed, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .bind(id, familyId, input.placeId, cleanBssid, cleanSsid, input.matchMode, input.source ?? 'manual', input.note ?? null, now)
    .run();
  if (cleanBssid) {
    await db
      .prepare('DELETE FROM observed_wifis WHERE family_id = ? AND bssid = ?')
      .bind(familyId, cleanBssid)
      .run();
  }
  if (input.matchMode === 'ssid' && cleanSsid) {
    await db
      .prepare('DELETE FROM observed_wifis WHERE family_id = ? AND (bssid = ? OR lower(ssid) = lower(?))')
      .bind(familyId, `ssid:${cleanSsid.toLowerCase()}`, cleanSsid)
      .run();
  }
  await bumpFamilyConfigVersion(db, familyId);
  const row = await db.prepare('SELECT * FROM wifi_anchors WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return mapWifiAnchor(row!);
}

export async function deleteWifiAnchor(db: D1Database, familyId: string, anchorId: string): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM wifi_anchors WHERE id = ? AND family_id = ?')
    .bind(anchorId, familyId)
    .run();
  if ((res.meta?.changes ?? 0) > 0) {
    await bumpFamilyConfigVersion(db, familyId);
    return true;
  }
  return false;
}

export async function getObservedWifiByBssid(
  db: D1Database,
  familyId: string,
  bssid: string
): Promise<ObservedWifiRecord | null> {
  const row = await db
    .prepare('SELECT * FROM observed_wifis WHERE family_id = ? AND bssid = ?')
    .bind(familyId, bssid)
    .first<Record<string, unknown>>();
  return row ? mapObservedWifi(row) : null;
}

export async function getObservedWifiById(
  db: D1Database,
  familyId: string,
  id: string
): Promise<ObservedWifiRecord | null> {
  const row = await db
    .prepare('SELECT * FROM observed_wifis WHERE id = ? AND family_id = ? LIMIT 1')
    .bind(id, familyId)
    .first<Record<string, unknown>>();
  return row ? mapObservedWifi(row) : null;
}

export async function listObservedWifis(db: D1Database, familyId: string): Promise<ObservedWifiRecord[]> {
  const res = await db
    .prepare('SELECT * FROM observed_wifis WHERE family_id = ? AND ignored = 0 ORDER BY last_seen_at DESC LIMIT 100')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapObservedWifi);
}

/** 成员视角：管理员可见全家未认领 Wi-Fi，普通成员可见自己发现的记录 */
export async function listObservedWifisForMember(
  db: D1Database,
  familyId: string,
  memberId: string,
  isAdmin: boolean
): Promise<ObservedWifiRecord[]> {
  if (isAdmin) return listObservedWifis(db, familyId);
  const res = await db
    .prepare(
      `SELECT * FROM observed_wifis
       WHERE family_id = ? AND member_id = ? AND ignored = 0
       ORDER BY last_seen_at DESC LIMIT 100`
    )
    .bind(familyId, memberId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapObservedWifi);
}

/** 成员视角：管理员可见全部 Wi-Fi 锚点，普通成员仅可见自己专属或全家共享地点的锚点 */
export async function listWifiAnchorsForMember(
  db: D1Database,
  familyId: string,
  memberId: string,
  isAdmin: boolean
): Promise<WifiAnchorRecord[]> {
  if (isAdmin) return listWifiAnchors(db, familyId);
  const res = await db
    .prepare(
      `SELECT wa.* FROM wifi_anchors wa
       JOIN places p ON p.id = wa.place_id
       WHERE wa.family_id = ? AND (p.owner_member_id IS NULL OR p.owner_member_id = ?)
       ORDER BY wa.created_at DESC`
    )
    .bind(familyId, memberId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapWifiAnchor);
}

export async function upsertObservedWifi(
  db: D1Database,
  familyId: string,
  input: {
    memberId: string;
    bssid: string;
    ssid: string | null;
    suggestedPlaceId: string | null;
    lon: number | null;
    lat: number | null;
    accuracyM: number | null;
    samePlaceHitCount: number;
    firstSeenAt: number;
    lastSeenAt: number;
  }
): Promise<void> {
  const existing = await getObservedWifiByBssid(db, familyId, input.bssid);
  if (existing) {
    await db
      .prepare(
        `UPDATE observed_wifis SET
          member_id = ?, ssid = COALESCE(?, ssid), suggested_place_id = ?,
          last_lon_wgs84 = ?, last_lat_wgs84 = ?, last_accuracy_m = ?,
          hit_count = hit_count + 1, same_place_hit_count = ?,
          first_seen_at = ?, last_seen_at = ?
         WHERE id = ?`
      )
      .bind(
        input.memberId,
        input.ssid,
        input.suggestedPlaceId,
        input.lon,
        input.lat,
        input.accuracyM,
        input.samePlaceHitCount,
        input.firstSeenAt,
        input.lastSeenAt,
        existing.id
      )
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO observed_wifis (
          id, family_id, member_id, bssid, ssid, suggested_place_id,
          last_lon_wgs84, last_lat_wgs84, last_accuracy_m,
          hit_count, same_place_hit_count, first_seen_at, last_seen_at, ignored
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0)`
      )
      .bind(
        generateId('owf'),
        familyId,
        input.memberId,
        input.bssid,
        input.ssid,
        input.suggestedPlaceId,
        input.lon,
        input.lat,
        input.accuracyM,
        input.samePlaceHitCount,
        input.firstSeenAt,
        input.lastSeenAt
      )
      .run();
  }
}

export async function ignoreObservedWifi(db: D1Database, familyId: string, id: string): Promise<void> {
  await db
    .prepare('UPDATE observed_wifis SET ignored = 1 WHERE id = ? AND family_id = ?')
    .bind(id, familyId)
    .run();
}

export async function getMemberState(db: D1Database, memberId: string): Promise<MemberStateRecord | null> {
  const row = await db
    .prepare('SELECT * FROM member_states WHERE member_id = ?')
    .bind(memberId)
    .first<Record<string, unknown>>();
  return row ? mapMemberState(row) : null;
}

export async function listMemberStates(db: D1Database, familyId: string): Promise<MemberStateRecord[]> {
  const res = await db
    .prepare('SELECT * FROM member_states WHERE family_id = ?')
    .bind(familyId)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapMemberState);
}

export async function upsertMemberState(
  db: D1Database,
  state: Omit<MemberStateRecord, 'updatedAt'>
): Promise<void> {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO member_states (
        member_id, family_id, slot_code, last_known_slot_code, place_id, place_name,
        status_note, safe_status_note, lon_wgs84, lat_wgs84, accuracy_m, speed_mps,
        wifi_bssid, wifi_ssid, signal_source, confidence, reason,
        battery_level, is_charging, reported_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(member_id) DO UPDATE SET
        slot_code = excluded.slot_code,
        last_known_slot_code = excluded.last_known_slot_code,
        place_id = excluded.place_id,
        place_name = excluded.place_name,
        status_note = excluded.status_note,
        safe_status_note = excluded.safe_status_note,
        lon_wgs84 = excluded.lon_wgs84,
        lat_wgs84 = excluded.lat_wgs84,
        accuracy_m = excluded.accuracy_m,
        speed_mps = excluded.speed_mps,
        wifi_bssid = excluded.wifi_bssid,
        wifi_ssid = excluded.wifi_ssid,
        signal_source = excluded.signal_source,
        confidence = excluded.confidence,
        reason = excluded.reason,
        battery_level = excluded.battery_level,
        is_charging = excluded.is_charging,
        reported_at = excluded.reported_at,
        updated_at = excluded.updated_at`
    )
    .bind(
      state.memberId,
      state.familyId,
      state.slotCode,
      state.lastKnownSlotCode,
      state.placeId,
      state.placeName,
      state.statusNote,
      state.safeStatusNote,
      state.lonWgs84,
      state.latWgs84,
      state.accuracyM,
      state.speedMps,
      state.wifiBssid,
      state.wifiSsid,
      state.signalSource,
      state.confidence,
      state.reason,
      state.batteryLevel,
      state.isCharging == null ? null : state.isCharging ? 1 : 0,
      state.reportedAt,
      now
    )
    .run();
}

export async function insertLocationLog(
  db: D1Database,
  log: Omit<LocationLogRecord, 'id' | 'createdAt'>
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO location_logs (
        id, family_id, member_id, lon_wgs84, lat_wgs84, accuracy_m, speed_mps,
        wifi_bssid, wifi_ssid, signal_source, inferred_slot_code, inferred_place_id,
        inferred_place_name, reason, battery_level, is_charging, reported_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      generateId('log'),
      log.familyId,
      log.memberId,
      log.lonWgs84,
      log.latWgs84,
      log.accuracyM,
      log.speedMps,
      log.wifiBssid,
      log.wifiSsid,
      log.signalSource,
      log.inferredSlotCode,
      log.inferredPlaceId,
      log.inferredPlaceName,
      log.reason,
      log.batteryLevel,
      log.isCharging == null ? null : log.isCharging ? 1 : 0,
      log.reportedAt,
      Date.now()
    )
    .run();
}

export async function listRecentLogs(
  db: D1Database,
  memberId: string,
  limit = 10
): Promise<LocationLogRecord[]> {
  const res = await db
    .prepare('SELECT * FROM location_logs WHERE member_id = ? ORDER BY reported_at DESC LIMIT ?')
    .bind(memberId, limit)
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapLog);
}

export async function listFamilyLogs(
  db: D1Database,
  familyId: string,
  memberId?: string,
  limit = 100
): Promise<LocationLogRecord[]> {
  if (memberId) {
    const res = await db
      .prepare(
        'SELECT * FROM location_logs WHERE family_id = ? AND member_id = ? ORDER BY reported_at DESC LIMIT ?'
      )
      .bind(familyId, memberId, Math.min(300, Math.max(1, limit)))
      .all<Record<string, unknown>>();
    return (res.results ?? []).map(mapLog);
  }
  const res = await db
    .prepare('SELECT * FROM location_logs WHERE family_id = ? ORDER BY reported_at DESC LIMIT ?')
    .bind(familyId, Math.min(300, Math.max(1, limit)))
    .all<Record<string, unknown>>();
  return (res.results ?? []).map(mapLog);
}

export async function buildDevicePolicy(
  db: D1Database,
  family: FamilyRecord,
  member: MemberRecord
): Promise<DevicePolicy> {
  const anchors = await listWifiAnchors(db, family.id);
  const knownWifiBssids = Array.from(
    new Set(
      anchors
        .filter((a) => a.confirmed && a.matchMode === 'bssid' && a.bssid)
        .map((a) => a.bssid!.toLowerCase())
    )
  );
  const knownWifiSsids = Array.from(
    new Set(
      anchors
        .filter((a) => a.confirmed && a.matchMode === 'ssid' && a.ssid)
        .map((a) => a.ssid!.trim().toLowerCase())
    )
  );
  const trackingMode =
    member.trackingMode === 'inherit' ? family.defaultTrackingMode : member.trackingMode;

  return {
    configVersion: family.configVersion,
    trackingMode,
    heartbeatMinutes: family.heartbeatMinutes,
    minDisplacementM: family.minDisplacementM,
    sharePaused: member.sharePaused,
    visibilityMode: family.visibilityMode,
    knownWifiBssids,
    knownWifiSsids,
  };
}
