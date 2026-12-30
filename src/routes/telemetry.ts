import { Hono } from 'hono';
import {
  buildDevicePolicy,
  createWifiAnchor,
  getMemberState,
  getObservedWifiByBssid,
  insertLocationLog,
  listPlaces,
  listRecentLogs,
  listSlots,
  listWifiAnchors,
  updateMember,
  upsertMemberState,
  upsertObservedWifi,
} from '../db/repository';
import { findNearestBasePlace, inferMemberState } from '../engine/inference';
import { isValidWgs84Coord, normalizeBssid, normalizeSsid } from '../geo/geometry';
import { lookupGeoContext } from '../geo/reverseGeo';
import type { TelemetryReportInput } from '../types';
import { type AppEnv, requireAuth } from './middleware';

export const telemetryRoutes = new Hono<AppEnv>();

telemetryRoutes.use('*', requireAuth);

/** 上报位置 / Wi-Fi 心跳（支持单条与 batch 离线补报），响应内携带最新 policy 供端侧热切换 */
telemetryRoutes.post('/report', async (c) => {
  const member = c.get('member');
  const family = c.get('family');
  const db = c.env.DB;

  let rawBody: TelemetryReportInput & { batch?: TelemetryReportInput[] };
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: '请求体 JSON 格式错误' }, 400);
  }

  // 合并离线补报批次 + 当前上报，按时间升序依次推理
  const items: TelemetryReportInput[] = [];
  if (Array.isArray(rawBody.batch)) {
    for (const item of rawBody.batch.slice(0, 20)) {
      if (item && typeof item === 'object') items.push(item);
    }
  }
  const hasTopLevelPayload =
    rawBody.lonWgs84 !== undefined ||
    rawBody.latWgs84 !== undefined ||
    rawBody.wifiBssid !== undefined ||
    rawBody.wifiSsid !== undefined ||
    rawBody.batteryLevel !== undefined ||
    rawBody.signalSource !== undefined ||
    !Array.isArray(rawBody.batch);
  if (hasTopLevelPayload) {
    items.push({
      lonWgs84: rawBody.lonWgs84,
      latWgs84: rawBody.latWgs84,
      accuracyM: rawBody.accuracyM,
      speedMps: rawBody.speedMps,
      wifiBssid: rawBody.wifiBssid,
      wifiSsid: rawBody.wifiSsid,
      signalSource: rawBody.signalSource,
      batteryLevel: rawBody.batteryLevel,
      isCharging: rawBody.isCharging,
      runtimeMode: rawBody.runtimeMode,
      deviceName: rawBody.deviceName,
      reportedAt: rawBody.reportedAt,
    });
  }

  const nowMs = Date.now();
  items.sort((a, b) => (a.reportedAt ?? nowMs) - (b.reportedAt ?? nowMs));

  const [slots, places, wifiAnchors] = await Promise.all([
    listSlots(db, family.id),
    listPlaces(db, family.id),
    listWifiAnchors(db, family.id),
  ]);

  let prevState = await getMemberState(db, member.id);
  let recentLogs = await listRecentLogs(db, member.id, 10);
  let latestInference = null;
  let promotedWifiCount = 0;

  for (const item of items) {
    // 坐标合法性校验：有经纬度但越界则丢弃该条
    if (
      (item.lonWgs84 != null || item.latWgs84 != null) &&
      !isValidWgs84Coord(item.lonWgs84, item.latWgs84)
    ) {
      continue;
    }

    const cleanBssid = normalizeBssid(item.wifiBssid);
    const cleanSsid = normalizeSsid(item.wifiSsid);
    const obsKey = cleanBssid ?? (cleanSsid ? `ssid:${cleanSsid.toLowerCase()}` : null);
    const existingObserved = obsKey
      ? await getObservedWifiByBssid(db, family.id, obsKey)
      : null;

    const reportedAt =
      typeof item.reportedAt === 'number' && Number.isFinite(item.reportedAt) && item.reportedAt > 0
        ? Math.min(item.reportedAt, nowMs + 5 * 60_000)
        : nowMs;

    let result = inferMemberState(
      { ...item, reportedAt },
      {
        family,
        member,
        slots,
        places,
        wifiAnchors,
        prevState,
        recentLogs,
        existingObservedWifi: existingObserved,
        nowMs,
      }
    );

    // 仅在未命中 Wi-Fi 锚点与围栏且坐标可用时，才异步查询免费逆地理 POI 与城市名（围栏内 0 外网开销）
    const outsideBase =
      !result.ignoredLowAccuracy &&
      !result.placeId &&
      isValidWgs84Coord(item.lonWgs84, item.latWgs84) &&
      (item.accuracyM == null || item.accuracyM <= 800);
    if (outsideBase && items.length === 1) {
      const geoContext = await lookupGeoContext(
        item.lonWgs84 as number,
        item.latWgs84 as number,
        family.amapWebKey
      );
      let baseCity = family.homeCity;
      if (!baseCity && geoContext?.city) {
        const nearest = findNearestBasePlace(
          item.lonWgs84 as number,
          item.latWgs84 as number,
          places.filter((p) => !p.ownerMemberId || p.ownerMemberId === member.id)
        );
        if (nearest) {
          const baseGeo = await lookupGeoContext(
            nearest.place.centerLonWgs84,
            nearest.place.centerLatWgs84,
            family.amapWebKey
          );
          baseCity = baseGeo?.city ?? null;
        }
      }
      if (geoContext) {
        result = inferMemberState(
          { ...item, reportedAt },
          {
            family,
            member,
            slots,
            places,
            wifiAnchors,
            prevState,
            recentLogs,
            existingObservedWifi: existingObserved,
            geoContext,
            baseCity,
            nowMs,
          }
        );
      }
    }

    const batteryLevel =
      typeof item.batteryLevel === 'number' && Number.isFinite(item.batteryLevel)
        ? Math.max(0, Math.min(100, Math.round(item.batteryLevel)))
        : prevState?.batteryLevel ?? null;
    const isCharging = typeof item.isCharging === 'boolean' ? item.isCharging : prevState?.isCharging ?? null;

    // 写入审计日志
    await insertLocationLog(db, {
      familyId: family.id,
      memberId: member.id,
      lonWgs84: isValidWgs84Coord(item.lonWgs84, item.latWgs84) ? (item.lonWgs84 as number) : null,
      latWgs84: isValidWgs84Coord(item.lonWgs84, item.latWgs84) ? (item.latWgs84 as number) : null,
      accuracyM: item.accuracyM ?? null,
      speedMps: item.speedMps ?? null,
      wifiBssid: cleanBssid,
      wifiSsid: cleanSsid,
      signalSource: item.signalSource ?? 'unknown',
      inferredSlotCode: result.slotCode,
      inferredPlaceId: result.placeId,
      inferredPlaceName: result.placeName,
      reason: result.reason,
      batteryLevel,
      isCharging,
      reportedAt,
    });

    // 更新最新状态快照（防止较旧的离线补报包倒退覆盖最新位置状态）
    const isOutOfOrderOld = prevState != null && reportedAt < prevState.reportedAt;
    if (!isOutOfOrderOld) {
      const nextState = {
        memberId: member.id,
        familyId: family.id,
        slotCode: result.slotCode,
        lastKnownSlotCode: result.lastKnownSlotCode,
        placeId: result.placeId,
        placeName: result.placeName,
        statusNote: result.statusNote,
        safeStatusNote: result.safeStatusNote,
        lonWgs84: result.lonWgs84,
        latWgs84: result.latWgs84,
        accuracyM: result.accuracyM,
        speedMps: result.speedMps,
        wifiBssid: result.wifiBssid,
        wifiSsid: result.wifiSsid,
        signalSource: result.ignoredLowAccuracy ? prevState?.signalSource ?? item.signalSource ?? null : item.signalSource ?? null,
        confidence: result.confidence,
        reason: result.reason,
        batteryLevel,
        isCharging,
        reportedAt,
      };
      await upsertMemberState(db, nextState);
      prevState = { ...nextState, updatedAt: nowMs };
      latestInference = result;
    }

    // 更新内存 recentLogs 供同批次后续条目估算位移速度
    recentLogs = [
      {
        id: 'mem_tmp',
        familyId: family.id,
        memberId: member.id,
        lonWgs84: result.lonWgs84,
        latWgs84: result.latWgs84,
        accuracyM: result.accuracyM,
        speedMps: result.speedMps,
        wifiBssid: result.wifiBssid,
        wifiSsid: result.wifiSsid,
        signalSource: item.signalSource ?? null,
        inferredSlotCode: result.slotCode,
        inferredPlaceId: result.placeId,
        inferredPlaceName: result.placeName,
        reason: result.reason,
        batteryLevel,
        isCharging,
        reportedAt,
        createdAt: nowMs,
      },
      ...recentLogs,
    ].slice(0, 10);

    // 处理 Wi-Fi 观察记录与自动学习晋升：
    // 只要上报携带了未命中已确认锚点的 Wi-Fi（BSSID 或仅 SSID，无论是否在围栏内、无论精度），一律记录到观察池供用户/管理员手动认领！
    if (result.wifiLearn?.shouldPromoteAnchor) {
      const created = await createWifiAnchor(db, family.id, {
        placeId: result.wifiLearn.placeId,
        bssid: result.wifiLearn.bssid,
        ssid: result.wifiLearn.ssid,
        matchMode: 'bssid',
        source: 'auto_learned',
        note: `围栏「${result.wifiLearn.placeName}」内稳定命中 ${result.wifiLearn.nextSamePlaceHitCount} 次自动学习`,
      });
      wifiAnchors.push(created);
      promotedWifiCount++;
    } else if (!member.sharePaused && obsKey && !existingObserved?.ignored) {
      const matchedConfirmedAnchor = wifiAnchors.some((a) => {
        if (!a.confirmed) return false;
        if (cleanBssid && a.matchMode === 'bssid' && normalizeBssid(a.bssid) === cleanBssid) {
          return true;
        }
        if (
          cleanSsid &&
          a.matchMode === 'ssid' &&
          normalizeSsid(a.ssid)?.toLowerCase() === cleanSsid.toLowerCase()
        ) {
          return true;
        }
        return false;
      });
      if (!matchedConfirmedAnchor) {
        await upsertObservedWifi(db, family.id, {
          memberId: member.id,
          bssid: obsKey,
          ssid: cleanSsid,
          suggestedPlaceId: result.wifiLearn?.placeId ?? result.placeId ?? null,
          lon: result.lonWgs84,
          lat: result.latWgs84,
          accuracyM: result.accuracyM,
          samePlaceHitCount: result.wifiLearn?.shouldRecordObserved
            ? result.wifiLearn.nextSamePlaceHitCount
            : (existingObserved?.samePlaceHitCount ?? 0),
          firstSeenAt: result.wifiLearn?.firstSeenAt ?? existingObserved?.firstSeenAt ?? reportedAt,
          lastSeenAt: reportedAt,
        });
      }
    }

    latestInference = latestInference ?? result;
  }

  // 刷新设备在线信息
  const lastItem = items[items.length - 1];
  const updatedMember =
    (await updateMember(db, family.id, member.id, {
      runtimeMode: lastItem?.runtimeMode ?? member.runtimeMode,
      deviceName: lastItem?.deviceName ?? member.deviceName,
      batteryLevel:
        typeof lastItem?.batteryLevel === 'number'
          ? Math.max(0, Math.min(100, Math.round(lastItem.batteryLevel)))
          : member.batteryLevel,
      isCharging: typeof lastItem?.isCharging === 'boolean' ? lastItem.isCharging : member.isCharging,
      lastConfigVersion: family.configVersion,
      lastSeenAt: nowMs,
    })) ?? member;

  const policy = await buildDevicePolicy(db, family, updatedMember);

  return c.json({
    ok: true,
    processed: items.length,
    promotedWifiCount,
    state: latestInference
      ? {
          slotCode: latestInference.slotCode,
          placeName: latestInference.placeName,
          statusNote: latestInference.statusNote,
          safeStatusNote: latestInference.safeStatusNote,
          reason: latestInference.reason,
          reportedAt: prevState?.reportedAt ?? nowMs,
        }
      : null,
    policy,
  });
});
