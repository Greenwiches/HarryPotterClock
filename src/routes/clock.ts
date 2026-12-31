import { Hono } from 'hono';
import {
  buildDevicePolicy,
  createOrUpdatePlace,
  createWifiAnchor,
  deletePlace,
  deleteWifiAnchor,
  getObservedWifiById,
  getPlaceById,
  ignoreObservedWifi,
  listMembers,
  listMemberStates,
  listObservedWifisForMember,
  listPlaces,
  listSlots,
  listWifiAnchors,
  listWifiAnchorsForMember,
  updateMember,
} from '../db/repository';
import { resolveDisplaySlot } from '../engine/inference';
import { recomputeFamilyStates } from '../engine/recompute';
import { isValidWgs84Coord, normalizeBssid, normalizeSsid, normalizeToMultiPolygon } from '../geo/geometry';
import { type AppEnv, requireAuth } from './middleware';

export const clockRoutes = new Hono<AppEnv>();

clockRoutes.use('*', requireAuth);

/**
 * 获取家庭时钟表盘快照 —— 严格在服务端执行 C/B 隐私脱敏：
 * C 模式（clock_only）下，普通成员绝对收不到他人的 lon/lat/accuracy/speed/Wi-Fi/精确地名！
 */
clockRoutes.get('/clock/state', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const db = c.env.DB;
  const nowMs = Date.now();

  const [slots, members, states] = await Promise.all([
    listSlots(db, family.id),
    listMembers(db, family.id),
    listMemberStates(db, family.id),
  ]);

  const stateMap = new Map(states.map((s) => [s.memberId, s]));

  const memberViews = members.map((m) => {
    const st = stateMap.get(m.id) ?? null;
    const display = resolveDisplaySlot(st, m, family, slots, nowMs);

    const effectiveVis =
      m.mapVisibilityOverride !== 'inherit' ? m.mapVisibilityOverride : family.visibilityMode;
    const canSeeMap =
      requester.role === 'admin' ||
      m.id === requester.id ||
      effectiveVis === 'family_map';

    const base = {
      id: m.id,
      name: m.name,
      role: m.role,
      avatarColor: m.avatarColor,
      isSelf: m.id === requester.id,
      slotCode: display.slotCode,
      lastKnownSlotCode: st?.lastKnownSlotCode ?? null,
      isStaleOffline: display.isStaleOffline,
      sharePaused: m.sharePaused,
      statusNote: canSeeMap ? display.statusNote : display.safeStatusNote,
      reportedAt: st?.reportedAt ?? null,
      batteryLevel: canSeeMap || m.id === requester.id ? st?.batteryLevel ?? m.batteryLevel : null,
      isCharging: canSeeMap || m.id === requester.id ? st?.isCharging ?? m.isCharging : null,
      canSeeMap,
    };

    if (!canSeeMap || !st) {
      // C 模式严格脱敏：直接不包含任何坐标、速度、Wi-Fi、定位来源或精确地名字段
      return base;
    }

    const r = st.reason ?? '';
    const positioningMethods: Array<'wifi' | 'location'> = [];
    if (r.startsWith('wifi_')) {
      positioningMethods.push('wifi');
      if (r.includes('+location')) positioningMethods.push('location');
    } else if (
      st.lonWgs84 != null &&
      st.latWgs84 != null &&
      !r.startsWith('share_paused') &&
      r !== 'stale_offline' &&
      r !== 'heartbeat_no_coord'
    ) {
      positioningMethods.push('location');
    }

    return {
      ...base,
      positioningMethods,
      placeId: st.placeId,
      placeName: st.placeName,
      lonWgs84: st.lonWgs84,
      latWgs84: st.latWgs84,
      accuracyM: st.accuracyM,
      speedMps: st.speedMps,
      signalSource: st.signalSource,
      reason: st.reason,
      confidence: st.confidence,
      wifiSsid: requester.role === 'admin' || m.id === requester.id ? st.wifiSsid : undefined,
      wifiBssid: requester.role === 'admin' || m.id === requester.id ? st.wifiBssid : undefined,
      trackingMode: m.trackingMode,
      runtimeMode: m.runtimeMode,
    };
  });

  const policy = await buildDevicePolicy(db, family, requester);

  return c.json({
    serverTime: nowMs,
    family: {
      id: family.id,
      familyCode: family.familyCode,
      name: family.name,
      hasAdminPassword: family.hasAdminPassword,
      visibilityMode: family.visibilityMode,
      defaultTrackingMode: family.defaultTrackingMode,
      heartbeatMinutes: family.heartbeatMinutes,
      minDisplacementM: family.minDisplacementM,
      travelSpeedMps: family.travelSpeedMps,
      travelDisplacementM: family.travelDisplacementM,
      outingDistanceKm: family.outingDistanceKm,
      awayTripDistanceKm: family.awayTripDistanceKm,
      staleOfflineMinutes: family.staleOfflineMinutes,
      autoLearnWifi: family.autoLearnWifi,
      homeCity: family.homeCity,
      hasAmapWebKey: Boolean(family.amapWebKey),
      configVersion: family.configVersion,
    },
    requester: {
      id: requester.id,
      name: requester.name,
      role: requester.role,
      sharePaused: requester.sharePaused,
      trackingMode: requester.trackingMode,
    },
    policy,
    slots,
    members: memberViews,
  });
});

/** 本机修改自己的称呼或指针配色（解决管理者无法改名的问题） */
clockRoutes.patch('/clock/self-profile', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  let body: { name?: string; avatarColor?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }
  const cleanName = body.name?.trim();
  if (body.name !== undefined && !cleanName) {
    return c.json({ error: '称呼不能为空' }, 400);
  }
  const patch: { name?: string; avatarColor?: string } = {};
  if (cleanName) patch.name = cleanName.slice(0, 24);
  if (body.avatarColor && /^#[0-9a-fA-F]{6}$/.test(body.avatarColor.trim())) {
    patch.avatarColor = body.avatarColor.trim();
  }
  const updated = (await updateMember(c.env.DB, family.id, requester.id, patch)) ?? requester;
  return c.json({
    ok: true,
    member: {
      id: updated.id,
      name: updated.name,
      role: updated.role,
      avatarColor: updated.avatarColor,
    },
  });
});

/** 本机自助控制：暂停/恢复共享、本机切换 Mode A / Mode B / 跟随全局 */
clockRoutes.post('/clock/self-controls', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  let body: { sharePaused?: boolean; trackingMode?: 'inherit' | 'mode_a' | 'mode_b' };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  const patch: { sharePaused?: boolean; trackingMode?: 'inherit' | 'mode_a' | 'mode_b' } = {};
  if (typeof body.sharePaused === 'boolean') patch.sharePaused = body.sharePaused;
  if (body.trackingMode === 'inherit' || body.trackingMode === 'mode_a' || body.trackingMode === 'mode_b') {
    patch.trackingMode = body.trackingMode;
  }

  const updated = (await updateMember(c.env.DB, family.id, requester.id, patch)) ?? requester;
  const policy = await buildDevicePolicy(c.env.DB, family, updated);

  return c.json({
    ok: true,
    member: {
      id: updated.id,
      sharePaused: updated.sharePaused,
      trackingMode: updated.trackingMode,
    },
    policy,
  });
});

/** 查看地点围栏（成员可见全家共享 + 自己的；管理员可见全部） */
clockRoutes.get('/places', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const all = await listPlaces(c.env.DB, family.id);

  // C 模式下普通成员只返回自己创建和共享但脱敏的列表；若要看完整坐标需管理员或 B 模式
  const visible =
    requester.role === 'admin'
      ? all
      : all.filter((p) => !p.ownerMemberId || p.ownerMemberId === requester.id);

  if (requester.role !== 'admin' && family.visibilityMode === 'clock_only') {
    return c.json({
      places: visible.map((p) => ({
        id: p.id,
        ownerMemberId: p.ownerMemberId,
        slotCode: p.slotCode,
        name: p.name,
        geometryType: p.geometryType,
        radiusM: p.radiusM,
        priority: p.priority,
        // C 模式下仅自己专属地点返回坐标，全家地点仅展示名称与槽位
        ...(p.ownerMemberId === requester.id
          ? {
              centerLonWgs84: p.centerLonWgs84,
              centerLatWgs84: p.centerLatWgs84,
              polygonWgs84: p.polygonWgs84,
            }
          : {}),
      })),
    });
  }

  return c.json({ places: visible });
});

/** 创建地点围栏（普通成员仅可创建本人专属围栏；管理员可创建全家共享或任意成员围栏） */
clockRoutes.post('/places', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  let body: {
    ownerMemberId?: string | null;
    scope?: 'self' | 'family';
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
    return c.json({ error: '请填写地点名称和对应时钟槽位' }, 400);
  }

  let ownerMemberId: string | null;
  if (requester.role === 'admin') {
    ownerMemberId = body.scope === 'family' ? null : body.ownerMemberId ?? null;
  } else {
    ownerMemberId = requester.id;
  }

  const normalizedPoly = body.polygonWgs84 ? normalizeToMultiPolygon(body.polygonWgs84) : null;
  const geometryType = normalizedPoly ? 'polygon' : 'circle';

  if (geometryType === 'circle' && !isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84)) {
    return c.json({ error: '圆形围栏必须提供合法的 WGS-84 经纬度' }, 400);
  }

  const place = await createOrUpdatePlace(c.env.DB, family.id, {
    ownerMemberId,
    slotCode: body.slotCode.trim(),
    name: body.name.trim(),
    geometryType,
    centerLonWgs84: isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84)
      ? body.centerLonWgs84
      : undefined,
    centerLatWgs84: isValidWgs84Coord(body.centerLonWgs84, body.centerLatWgs84)
      ? body.centerLatWgs84
      : undefined,
    radiusM: body.radiusM,
    polygonWgs84: normalizedPoly,
    priority: body.priority ?? (ownerMemberId ? 20 : 10),
  });

  // 支持建围栏时顺带绑定当前 Wi-Fi 成为室内锚点
  let boundWifi = false;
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
      boundWifi = true;
    }
  }

  // 立即重算相关成员当前状态，让表盘无需等待下次上报即刻响应新围栏
  const recomputedCount = await recomputeFamilyStates(
    c.env.DB,
    family.id,
    ownerMemberId ? [ownerMemberId] : undefined
  );

  return c.json({ place, boundWifi, recomputedCount }, 201);
});

clockRoutes.delete('/places/:id', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const placeId = c.req.param('id');
  const existing = await getPlaceById(c.env.DB, placeId);
  if (!existing || existing.familyId !== family.id) {
    return c.json({ error: '地点不存在' }, 404);
  }
  if (requester.role !== 'admin' && existing.ownerMemberId !== requester.id) {
    return c.json({ error: '无权删除他人或全家共享围栏' }, 403);
  }
  await deletePlace(c.env.DB, family.id, placeId);
  const recomputedCount = await recomputeFamilyStates(
    c.env.DB,
    family.id,
    existing.ownerMemberId ? [existing.ownerMemberId] : undefined
  );
  return c.json({ ok: true, recomputedCount });
});

/** 成员/管理员通用：查看待认领 Wi-Fi 观察池、已绑定锚点与可绑地点 */
clockRoutes.get('/clock/wifi-discovery', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const isAdmin = requester.role === 'admin';
  const [observed, anchors, places] = await Promise.all([
    listObservedWifisForMember(c.env.DB, family.id, requester.id, isAdmin),
    listWifiAnchorsForMember(c.env.DB, family.id, requester.id, isAdmin),
    listPlaces(c.env.DB, family.id),
  ]);
  const bindablePlaces = isAdmin
    ? places
    : places.filter((p) => p.ownerMemberId === requester.id || !p.ownerMemberId);
  return c.json({
    observed,
    anchors,
    places: bindablePlaces.map((p) => ({
      id: p.id,
      name: p.name,
      slotCode: p.slotCode,
      ownerMemberId: p.ownerMemberId,
      canBind: isAdmin || p.ownerMemberId === requester.id,
    })),
  });
});

/** 成员/管理员通用：将观察池或手动输入的 Wi-Fi 绑定到地点并立即重算状态 */
clockRoutes.post('/clock/wifi-anchors', async (c) => {
  const requester = c.get('member');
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
  if (requester.role !== 'admin' && targetPlace.ownerMemberId !== requester.id) {
    return c.json({ error: '普通成员仅可将 Wi-Fi 绑定到自己的专属地点，请先新建个人地点' }, 403);
  }

  const rawBssid = body.bssid && !body.bssid.startsWith('ssid:') ? body.bssid : null;
  const cleanBssid = normalizeBssid(rawBssid);
  const cleanSsid = normalizeSsid(body.ssid);
  const matchMode = body.matchMode === 'ssid' ? 'ssid' : cleanBssid ? 'bssid' : 'ssid';
  if (matchMode === 'bssid' && !cleanBssid) {
    return c.json({ error: 'BSSID 精确匹配模式必须提供合法 MAC 地址' }, 400);
  }
  if (matchMode === 'ssid' && !cleanSsid) {
    return c.json({ error: 'SSID 名称匹配模式必须提供合法 Wi-Fi 名称' }, 400);
  }

  const anchor = await createWifiAnchor(c.env.DB, family.id, {
    placeId: body.placeId,
    bssid: cleanBssid,
    ssid: cleanSsid,
    matchMode,
    source: 'manual',
    note: body.note ?? `${requester.name} 手动认领绑定`,
  });
  const recomputedCount = await recomputeFamilyStates(
    c.env.DB,
    family.id,
    targetPlace.ownerMemberId ? [targetPlace.ownerMemberId] : undefined
  );
  return c.json({ anchor, recomputedCount }, 201);
});

/** 成员/管理员通用：删除 Wi-Fi 锚点 */
clockRoutes.delete('/clock/wifi-anchors/:id', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const anchorId = c.req.param('id');
  const anchors = await listWifiAnchors(c.env.DB, family.id);
  const target = anchors.find((a) => a.id === anchorId);
  if (!target) return c.json({ error: 'Wi-Fi 锚点不存在' }, 404);
  const targetPlace = await getPlaceById(c.env.DB, target.placeId);
  if (requester.role !== 'admin' && targetPlace?.ownerMemberId !== requester.id) {
    return c.json({ error: '无权删除他人或全家共享的 Wi-Fi 锚点' }, 403);
  }
  await deleteWifiAnchor(c.env.DB, family.id, anchorId);
  const recomputedCount = await recomputeFamilyStates(
    c.env.DB,
    family.id,
    targetPlace?.ownerMemberId ? [targetPlace.ownerMemberId] : undefined
  );
  return c.json({ ok: true, recomputedCount });
});

/** 成员/管理员通用：忽略待认领 Wi-Fi */
clockRoutes.post('/clock/observed-wifis/:id/ignore', async (c) => {
  const requester = c.get('member');
  const family = c.get('family');
  const id = c.req.param('id');
  const existing = await getObservedWifiById(c.env.DB, family.id, id);
  if (!existing) return c.json({ error: '记录不存在' }, 404);
  if (requester.role !== 'admin' && existing.memberId !== requester.id) {
    return c.json({ error: '无权忽略他人发现的 Wi-Fi 记录' }, 403);
  }
  await ignoreObservedWifi(c.env.DB, family.id, id);
  return c.json({ ok: true });
});
