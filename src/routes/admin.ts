import { Hono } from 'hono';
import { generateInviteCode, hashPassword, normalizeFamilyCode, sha256Hex } from '../auth/crypto';
import {
  createInviteCode,
  createMember,
  createOrUpdatePlace,
  createWifiAnchor,
  deleteMember,
  deletePlace,
  deleteSlot,
  deleteWifiAnchor,
  getFamilyByCode,
  getMemberById,
  getPlaceById,
  ignoreObservedWifi,
  listFamilyLogs,
  listMembers,
  listObservedWifis,
  listPlaces,
  listSlots,
  listWifiAnchors,
  sanitizeFamilyForClient,
  updateFamilyCredentials,
  updateFamilySettings,
  updateMember,
  upsertSlot,
} from '../db/repository';
import { isValidWgs84Coord, normalizeBssid, normalizeSsid, normalizeToMultiPolygon } from '../geo/geometry';
import { recomputeFamilyStates } from '../engine/recompute';
import { type AppEnv, requireAdmin } from './middleware';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use('*', requireAdmin);

// ---------------- 家庭全局配置（含 C↔B 一键切换） ----------------
adminRoutes.get('/family', async (c) => {
  const family = c.get('family');
  return c.json({ family: sanitizeFamilyForClient(family) });
});

adminRoutes.patch('/family', async (c) => {
  const family = c.get('family');
  let body: Parameters<typeof updateFamilySettings>[2];
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  const updated = await updateFamilySettings(c.env.DB, family.id, body);
  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ family: updated ? sanitizeFamilyForClient(updated) : null, recomputedCount });
});

/** 更新本家庭的家庭号 (familyCode) 与/或独立管理员密码（PBKDF2 哈希存库） */
adminRoutes.patch('/family-credentials', async (c) => {
  const family = c.get('family');
  let body: { familyCode?: string; newPassword?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  const patch: { familyCode?: string; adminPasswordHash?: string } = {};

  if (body.familyCode !== undefined) {
    const cleanCode = normalizeFamilyCode(body.familyCode);
    if (!cleanCode) {
      return c.json({ error: '家庭号须为 3-32 位小写字母、数字、下划线或短横线，且以字母或数字开头' }, 400);
    }
    if (cleanCode !== family.familyCode) {
      const taken = await getFamilyByCode(c.env.DB, cleanCode);
      if (taken && taken.id !== family.id) {
        return c.json({ error: `家庭号「${cleanCode}」已被其他家庭占用` }, 409);
      }
    }
    patch.familyCode = cleanCode;
  }

  if (body.newPassword !== undefined && body.newPassword.trim() !== '') {
    const pass = body.newPassword.trim();
    if (pass.length < 6) {
      return c.json({ error: '管理员密码至少需要 6 位字符' }, 400);
    }
    patch.adminPasswordHash = await hashPassword(pass);
  }

  if (patch.familyCode === undefined && patch.adminPasswordHash === undefined) {
    return c.json({ error: '请填写要修改的家庭号或新管理员密码' }, 400);
  }

  const updated = await updateFamilyCredentials(c.env.DB, family.id, patch);
  return c.json({ ok: true, family: updated ? sanitizeFamilyForClient(updated) : null });
});

// ---------------- 成员管理与设备绑定 ----------------
adminRoutes.get('/members', async (c) => {
  const family = c.get('family');
  const members = await listMembers(c.env.DB, family.id);
  return c.json({
    members: members.map((m) => ({
      ...m,
      tokenHash: undefined,
      hasBoundDevice: Boolean(m.tokenHash),
    })),
  });
});

adminRoutes.post('/members', async (c) => {
  const family = c.get('family');
  let body: { name?: string; role?: 'admin' | 'member'; avatarColor?: string; trackingMode?: 'inherit' | 'mode_a' | 'mode_b' };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  if (!body.name?.trim()) {
    return c.json({ error: '请填写成员姓名' }, 400);
  }
  const member = await createMember(c.env.DB, family.id, {
    name: body.name.trim(),
    role: body.role === 'admin' ? 'admin' : 'member',
    avatarColor: body.avatarColor,
    trackingMode: body.trackingMode,
  });
  return c.json({ member: { ...member, tokenHash: undefined, hasBoundDevice: false } }, 201);
});

adminRoutes.patch('/members/:id', async (c) => {
  const family = c.get('family');
  const memberId = c.req.param('id');
  let body: {
    name?: string;
    role?: 'admin' | 'member';
    avatarColor?: string;
    trackingMode?: 'inherit' | 'mode_a' | 'mode_b';
    mapVisibilityOverride?: 'inherit' | 'clock_only' | 'family_map';
    sharePaused?: boolean;
    unbindDevice?: boolean;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  if (body.role === 'member') {
    const members = await listMembers(c.env.DB, family.id);
    const adminCount = members.filter((m) => m.role === 'admin').length;
    const curTarget = members.find((m) => m.id === memberId);
    if (curTarget?.role === 'admin' && adminCount <= 1) {
      return c.json({ error: '至少需要保留一位管理员' }, 400);
    }
  }
  const patch: Parameters<typeof updateMember>[3] = {
    name: body.name,
    role: body.role,
    avatarColor: body.avatarColor,
    trackingMode: body.trackingMode,
    mapVisibilityOverride: body.mapVisibilityOverride,
    sharePaused: body.sharePaused,
  };
  if (body.unbindDevice) {
    patch.tokenHash = null;
    patch.deviceName = null;
  }
  const updated = await updateMember(c.env.DB, family.id, memberId, patch);
  if (!updated) return c.json({ error: '成员不存在' }, 404);
  return c.json({ member: { ...updated, tokenHash: undefined, hasBoundDevice: Boolean(updated.tokenHash) } });
});

adminRoutes.delete('/members/:id', async (c) => {
  const family = c.get('family');
  const requester = c.get('member');
  const memberId = c.req.param('id');
  if (memberId === requester.id) {
    return c.json({ error: '不能删除当前正在登录的管理员本人' }, 400);
  }
  const ok = await deleteMember(c.env.DB, family.id, memberId);
  if (!ok) return c.json({ error: '成员不存在' }, 404);
  return c.json({ ok: true });
});

adminRoutes.post('/members/:id/invite', async (c) => {
  const family = c.get('family');
  const memberId = c.req.param('id');
  const target = await getMemberById(c.env.DB, memberId);
  if (!target || target.familyId !== family.id) {
    return c.json({ error: '目标成员不存在' }, 404);
  }
  const code = generateInviteCode();
  const hash = await sha256Hex(code);
  const { expiresAt } = await createInviteCode(c.env.DB, family.id, memberId, hash, 60 * 24);
  return c.json({ inviteCode: code, expiresAt, memberId });
});

// ---------------- 表盘槽位管理 ----------------
adminRoutes.get('/slots', async (c) => {
  const family = c.get('family');
  return c.json({ slots: await listSlots(c.env.DB, family.id) });
});

adminRoutes.post('/slots', async (c) => {
  const family = c.get('family');
  let body: { id?: string; code?: string; label?: string; color?: string; icon?: string; sortOrder?: number };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  if (!body.code?.trim() || !body.label?.trim()) {
    return c.json({ error: '槽位代码和名称不能为空' }, 400);
  }
  const slot = await upsertSlot(c.env.DB, family.id, {
    id: body.id,
    code: body.code,
    label: body.label,
    color: body.color || '#1e5641',
    icon: body.icon,
    sortOrder: body.sortOrder,
  });
  await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ slot }, 201);
});

adminRoutes.delete('/slots/:id', async (c) => {
  const family = c.get('family');
  const ok = await deleteSlot(c.env.DB, family.id, c.req.param('id'));
  if (!ok) return c.json({ error: '内置系统槽位不可删除或槽位不存在' }, 400);
  await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ ok: true });
});

// ---------------- 地点围栏管理 + GeoJSON 批量导入 ----------------
adminRoutes.get('/places', async (c) => {
  const family = c.get('family');
  return c.json({ places: await listPlaces(c.env.DB, family.id) });
});

adminRoutes.post('/places', async (c) => {
  const family = c.get('family');
  let body: {
    id?: string;
    ownerMemberId?: string | null;
    slotCode?: string;
    name?: string;
    geometryType?: 'circle' | 'polygon';
    centerLonWgs84?: number;
    centerLatWgs84?: number;
    radiusM?: number;
    polygonWgs84?: unknown;
    priority?: number;
    bindWifi?: { bssid?: string | null; ssid?: string | null; matchMode?: 'bssid' | 'ssid' };
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  if (!body.name?.trim() || !body.slotCode?.trim()) {
    return c.json({ error: '请填写地点名称和槽位代码' }, 400);
  }
  const normalizedPoly = body.polygonWgs84 ? normalizeToMultiPolygon(body.polygonWgs84) : null;
  const geometryType = body.geometryType === 'polygon' && normalizedPoly ? 'polygon' : normalizedPoly ? 'polygon' : 'circle';
  if (geometryType === 'circle' && !isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84)) {
    return c.json({ error: '请提供合法的 WGS-84 经纬度' }, 400);
  }
  const place = await createOrUpdatePlace(c.env.DB, family.id, {
    id: body.id,
    ownerMemberId: body.ownerMemberId ?? null,
    slotCode: body.slotCode.trim(),
    name: body.name.trim(),
    geometryType,
    centerLonWgs84: isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84) ? body.centerLonWgs84 : undefined,
    centerLatWgs84: isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84) ? body.centerLatWgs84 : undefined,
    radiusM: body.radiusM,
    polygonWgs84: normalizedPoly,
    priority: body.priority ?? 10,
  });
  if (body.bindWifi) {
    const cleanBssid = normalizeBssid(body.bindWifi.bssid);
    const cleanSsid = normalizeSsid(body.bindWifi.ssid);
    const matchMode = body.bindWifi.matchMode === 'ssid' ? 'ssid' : cleanBssid ? 'bssid' : 'ssid';
    if ((matchMode === 'bssid' && cleanBssid) || (matchMode === 'ssid' && cleanSsid)) {
      await createWifiAnchor(c.env.DB, family.id, {
        placeId: place.id,
        bssid: cleanBssid,
        ssid: cleanSsid,
        matchMode,
        source: 'manual',
        note: `创建围栏「${place.name}」时自动绑定`,
      });
    }
  }
  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ place, recomputedCount }, body.id ? 200 : 201);
});

adminRoutes.delete('/places/:id', async (c) => {
  const family = c.get('family');
  const ok = await deletePlace(c.env.DB, family.id, c.req.param('id'));
  if (!ok) return c.json({ error: '地点不存在' }, 404);
  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ ok: true, recomputedCount });
});

/** 批量导入 MapSnapPLUS 导出的 GeoJSON（支持 Point 圆形 / Polygon / MultiPolygon） */
adminRoutes.post('/places/import-geojson', async (c) => {
  const family = c.get('family');
  let body: {
    geojson?: { type?: string; features?: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> };
    defaultSlotCode?: string;
    defaultRadiusM?: number;
    ownerMemberId?: string | null;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  const features = body.geojson?.features;
  if (!Array.isArray(features) || features.length === 0) {
    return c.json({ error: 'GeoJSON 中不包含任何要素' }, 400);
  }

  const created = [];
  for (const feat of features.slice(0, 100)) {
    const geom = feat.geometry;
    if (!geom) continue;
    const props = feat.properties ?? {};
    const name = String(props.name ?? props.title ?? '导入地点').trim();
    const slotCode = String(props.slotCode ?? body.defaultSlotCode ?? 'home').trim();

    if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
      const [lon, lat] = geom.coordinates as number[];
      if (!isValidWgs84Coord(lon, lat)) continue;
      created.push(
        await createOrUpdatePlace(c.env.DB, family.id, {
          ownerMemberId: body.ownerMemberId ?? null,
          slotCode,
          name,
          geometryType: 'circle',
          centerLonWgs84: lon,
          centerLatWgs84: lat,
          radiusM: typeof props.radiusM === 'number' ? props.radiusM : body.defaultRadiusM ?? 150,
        })
      );
    } else if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      const poly = normalizeToMultiPolygon(geom);
      if (!poly) continue;
      created.push(
        await createOrUpdatePlace(c.env.DB, family.id, {
          ownerMemberId: body.ownerMemberId ?? null,
          slotCode,
          name,
          geometryType: 'polygon',
          polygonWgs84: poly,
        })
      );
    }
  }

  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ importedCount: created.length, recomputedCount, places: created }, 201);
});

// ---------------- Wi-Fi 锚点与自动观察池 ----------------
adminRoutes.get('/wifi-anchors', async (c) => {
  const family = c.get('family');
  const [anchors, observed] = await Promise.all([
    listWifiAnchors(c.env.DB, family.id),
    listObservedWifis(c.env.DB, family.id),
  ]);
  return c.json({ anchors, observed });
});

adminRoutes.post('/wifi-anchors', async (c) => {
  const family = c.get('family');
  let body: {
    placeId?: string;
    bssid?: string | null;
    ssid?: string | null;
    matchMode?: 'bssid' | 'ssid';
    note?: string | null;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  if (!body.placeId) return c.json({ error: '请选择绑定的目标地点' }, 400);
  const targetPlace = await getPlaceById(c.env.DB, body.placeId);
  if (!targetPlace || targetPlace.familyId !== family.id) {
    return c.json({ error: '目标地点不存在' }, 404);
  }
  const matchMode = body.matchMode === 'ssid' ? 'ssid' : 'bssid';
  const cleanBssid = normalizeBssid(body.bssid);
  const cleanSsid = normalizeSsid(body.ssid);
  if (matchMode === 'bssid' && !cleanBssid) {
    return c.json({ error: 'BSSID 精确匹配模式必须提供合法 MAC 地址' }, 400);
  }
  if (matchMode === 'ssid' && !cleanSsid) {
    return c.json({ error: 'SSID 漫游匹配模式必须提供合法 Wi-Fi 名称' }, 400);
  }
  const anchor = await createWifiAnchor(c.env.DB, family.id, {
    placeId: body.placeId,
    bssid: cleanBssid,
    ssid: cleanSsid,
    matchMode,
    source: 'manual',
    note: body.note ?? null,
  });
  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ anchor, recomputedCount }, 201);
});

adminRoutes.delete('/wifi-anchors/:id', async (c) => {
  const family = c.get('family');
  const ok = await deleteWifiAnchor(c.env.DB, family.id, c.req.param('id'));
  if (!ok) return c.json({ error: 'Wi-Fi 锚点不存在' }, 404);
  const recomputedCount = await recomputeFamilyStates(c.env.DB, family.id);
  return c.json({ ok: true, recomputedCount });
});

adminRoutes.post('/observed-wifis/:id/ignore', async (c) => {
  const family = c.get('family');
  await ignoreObservedWifi(c.env.DB, family.id, c.req.param('id'));
  return c.json({ ok: true });
});

// ---------------- 历史采样与推理审计日志 ----------------
adminRoutes.get('/logs', async (c) => {
  const family = c.get('family');
  const memberId = c.req.query('memberId') || undefined;
  const limit = Number(c.req.query('limit') || '100');
  const logs = await listFamilyLogs(
    c.env.DB,
    family.id,
    memberId,
    Number.isFinite(limit) ? limit : 100
  );
  return c.json({ logs });
});
