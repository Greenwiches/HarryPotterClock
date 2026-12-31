import {
  computePlaceAreaM2,
  distanceToMultiPolygonEdgeM,
  haversineDistanceM,
  isPointInBBoxExpanded,
  isValidWgs84Coord,
  normalizeBssid,
  normalizeCityName,
  normalizeSsid,
  pointInMultiPolygon,
} from '../geo/geometry';
import type { GeoContext } from '../geo/reverseGeo';
import type {
  ClockSlotRecord,
  FamilyRecord,
  LocationLogRecord,
  MemberRecord,
  MemberStateRecord,
  ObservedWifiRecord,
  PlaceRecord,
  TelemetryReportInput,
  WifiAnchorRecord,
} from '../types';

export const INVALID_ACCURACY_THRESHOLD_M = 1500;
export const AUTO_LEARN_MIN_HITS = 2;
export const AUTO_LEARN_MIN_SPAN_MS = 20 * 60 * 1000;
export const AUTO_LEARN_MAX_ACCURACY_M = 80;
export const HYSTERESIS_WINDOW_MS = 25 * 60 * 1000;
export const SSID_MAX_CHECK_DIST_M = 50_000;
export const TRANSIT_LOOKBACK_MS = 10 * 60 * 1000;
export const CAMPUS_LARGE_AREA_M2 = 100_000;

function isCoordInsidePlace(lon: number, lat: number, place: PlaceRecord): boolean {
  if (place.geometryType === 'polygon' && place.polygonWgs84 && place.polygonWgs84.length > 0) {
    return pointInMultiPolygon(lon, lat, place.polygonWgs84);
  }
  return haversineDistanceM(lon, lat, place.centerLonWgs84, place.centerLatWgs84) <= place.radiusM;
}

export interface InferenceContext {
  family: FamilyRecord;
  member: MemberRecord;
  slots: ClockSlotRecord[];
  places: PlaceRecord[];
  wifiAnchors: WifiAnchorRecord[];
  prevState: MemberStateRecord | null;
  recentLogs: LocationLogRecord[];
  existingObservedWifi: ObservedWifiRecord | null;
  geoContext?: GeoContext | null;
  baseCity?: string | null;
  nowMs: number;
}

export interface WifiLearnDecision {
  bssid: string;
  ssid: string | null;
  placeId: string;
  placeName: string;
  shouldRecordObserved: boolean;
  shouldPromoteAnchor: boolean;
  nextSamePlaceHitCount: number;
  firstSeenAt: number;
}

export interface InferenceResult {
  /** 是否属于极低精度脏点（仅刷心跳，不覆写位置） */
  ignoredLowAccuracy: boolean;
  slotCode: string;
  lastKnownSlotCode: string | null;
  placeId: string | null;
  placeName: string | null;
  statusNote: string;
  safeStatusNote: string;
  lonWgs84: number | null;
  latWgs84: number | null;
  accuracyM: number | null;
  speedMps: number | null;
  wifiBssid: string | null;
  wifiSsid: string | null;
  confidence: number;
  reason: string;
  wifiLearn: WifiLearnDecision | null;
}

function getSlotLabel(slots: ClockSlotRecord[], code: string): string {
  const hit = slots.find((s) => s.code === code);
  if (hit) return hit.label;
  switch (code) {
    case 'home':
      return '家';
    case 'dorm':
      return '宿舍';
    case 'school':
      return '学校';
    case 'work':
      return '工作';
    case 'transit':
      return '在路上';
    case 'outing':
      return '出去玩';
    case 'travel':
      return '远行';
    case 'offline':
      return '休眠';
    default:
      return code;
  }
}

export function buildSafeStatusNote(slotCode: string, slots: ClockSlotRecord[]): string {
  const label = getSlotLabel(slots, slotCode);
  switch (slotCode) {
    case 'transit':
      return '在路上';
    case 'outing':
      return '外出游玩';
    case 'travel':
      return '远行中';
    case 'offline':
      return '休眠中';
    default:
      return `在${label}`;
  }
}

/** 排序候选围栏：priority DESC -> 成员专属优先于共享 -> 面积更小优先 */
export function sortCandidatePlaces(places: PlaceRecord[], memberId: string): PlaceRecord[] {
  return places
    .filter((p) => !p.ownerMemberId || p.ownerMemberId === memberId)
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const aOwned = a.ownerMemberId === memberId ? 1 : 0;
      const bOwned = b.ownerMemberId === memberId ? 1 : 0;
      if (bOwned !== aOwned) return bOwned - aOwned;
      return computePlaceAreaM2(a) - computePlaceAreaM2(b);
    });
}

/**
 * 嵌套 AOI 最小面积优先匹配（Smallest-AOI-Wins）：
 * 宿舍 ⊂ 学校 -> 优先命中宿舍；实验室 ⊂ 学校 -> 优先命中实验室/工作；
 * 仅在学校内且不在宿舍/实验室 -> 命中学校。
 */
function matchPlaceByCoord(
  lon: number,
  lat: number,
  accuracyM: number | null,
  sortedPlaces: PlaceRecord[],
  memberId: string
): { place: PlaceRecord; exactHit: boolean; edgeDistM: number; areaM2: number } | null {
  const acc = accuracyM != null && Number.isFinite(accuracyM) && accuracyM >= 0 ? accuracyM : 30;
  const hits: Array<{ place: PlaceRecord; exactHit: boolean; edgeDistM: number; areaM2: number }> = [];

  for (const place of sortedPlaces) {
    const areaM2 = computePlaceAreaM2(place);
    if (place.geometryType === 'polygon' && place.polygonWgs84 && place.polygonWgs84.length > 0) {
      const tolM = Math.min(Math.max(25, acc * 0.75), 140);
      if (place.bboxWgs84 && !isPointInBBoxExpanded(lon, lat, place.bboxWgs84, tolM + 20)) {
        continue;
      }
      if (pointInMultiPolygon(lon, lat, place.polygonWgs84)) {
        hits.push({ place, exactHit: true, edgeDistM: 0, areaM2 });
        continue;
      }
      const edgeDist = distanceToMultiPolygonEdgeM(lon, lat, place.polygonWgs84);
      if (edgeDist <= tolM) {
        hits.push({ place, exactHit: false, edgeDistM: Math.round(edgeDist), areaM2 });
      }
    } else {
      const dist = haversineDistanceM(lon, lat, place.centerLonWgs84, place.centerLatWgs84);
      const tolM = Math.min(Math.max(20, acc * 0.55), 100);
      if (dist <= place.radiusM + tolM) {
        hits.push({
          place,
          exactHit: dist <= place.radiusM,
          edgeDistM: Math.round(Math.max(0, dist - place.radiusM)),
          areaM2,
        });
      }
    }
  }

  if (hits.length === 0) return null;

  hits.sort((a, b) => {
    // 1. 精确命中（在围栏内）优先于容差边缘命中
    if (a.exactHit !== b.exactHit) return a.exactHit ? -1 : 1;
    // 2. 成员专属围栏优先于全家共享
    const aOwned = a.place.ownerMemberId === memberId ? 1 : 0;
    const bOwned = b.place.ownerMemberId === memberId ? 1 : 0;
    if (aOwned !== bOwned) return bOwned - aOwned;
    // 3. 物理面积更小优先（确保宿舍/实验室严格胜过包裹它们的校园）
    if (Math.abs(a.areaM2 - b.areaM2) > 10) return a.areaM2 - b.areaM2;
    // 4. 显式 priority 更高优先
    return b.place.priority - a.place.priority;
  });

  return hits[0];
}

/** 找到成员最核心的常驻围栏（dorm / home / school / work），用于计算外出 5km 距离基准 */
export function findNearestBasePlace(
  lon: number,
  lat: number,
  sortedPlaces: PlaceRecord[]
): { place: PlaceRecord; distM: number } | null {
  const baseCodes = new Set(['dorm', 'home', 'school', 'work']);
  const bases = sortedPlaces.filter((p) => baseCodes.has(p.slotCode));
  if (bases.length === 0) return null;
  let best: { place: PlaceRecord; distM: number } | null = null;
  for (const p of bases) {
    const d = haversineDistanceM(lon, lat, p.centerLonWgs84, p.centerLatWgs84);
    if (!best || d < best.distM) best = { place: p, distM: d };
  }
  return best;
}

/**
 * 权威状态推理引擎（纯函数，易于完整单测验证）
 * 优先级：暂停共享 > Wi-Fi 锚点（关联围栏面积更小优先）> 嵌套 AOI 最小面积优先 >
 * 室内防抖 > 跨市远行 > 校外移动在路上 / 超外出阈值或停靠 POI 出去玩
 */
export function inferMemberState(
  input: TelemetryReportInput,
  ctx: InferenceContext
): InferenceResult {
  const {
    family,
    member,
    slots,
    places,
    wifiAnchors,
    prevState,
    recentLogs,
    existingObservedWifi,
    geoContext,
    baseCity,
    nowMs,
  } = ctx;
  const wifiBssid = normalizeBssid(input.wifiBssid);
  const wifiSsid = normalizeSsid(input.wifiSsid);
  const hasCoord = isValidWgs84Coord(input.lonWgs84, input.latWgs84);
  const lon = hasCoord ? (input.lonWgs84 as number) : null;
  const lat = hasCoord ? (input.latWgs84 as number) : null;
  const accuracyM =
    typeof input.accuracyM === 'number' && Number.isFinite(input.accuracyM) && input.accuracyM >= 0
      ? input.accuracyM
      : null;
  const speedMps =
    typeof input.speedMps === 'number' && Number.isFinite(input.speedMps) && input.speedMps >= 0
      ? input.speedMps
      : null;
  const reportedAt =
    typeof input.reportedAt === 'number' && Number.isFinite(input.reportedAt) && input.reportedAt > 0
      ? input.reportedAt
      : nowMs;

  const prevKnownSlot =
    prevState && prevState.slotCode !== 'offline'
      ? prevState.slotCode
      : prevState?.lastKnownSlotCode ?? null;

  // Step 0: 成员主动暂停共享
  if (member.sharePaused) {
    return {
      ignoredLowAccuracy: false,
      slotCode: 'offline',
      lastKnownSlotCode: prevKnownSlot,
      placeId: null,
      placeName: null,
      statusNote: '已暂停位置共享',
      safeStatusNote: '已暂停位置共享',
      lonWgs84: null,
      latWgs84: null,
      accuracyM: null,
      speedMps: null,
      wifiBssid: null,
      wifiSsid: null,
      confidence: 1,
      reason: 'share_paused',
      wifiLearn: null,
    };
  }

  const placeMap = new Map(places.map((p) => [p.id, p]));
  const confirmedAnchors = wifiAnchors.filter((a) => a.confirmed);

  // Step 1: 已知 Wi-Fi 锚点匹配（BSSID 优先于 SSID；多个命中时关联围栏面积更小优先）
  const bssidHits: Array<{ anchor: WifiAnchorRecord; place: PlaceRecord; areaM2: number }> = [];
  if (wifiBssid) {
    for (const a of confirmedAnchors) {
      if (a.matchMode === 'bssid' && normalizeBssid(a.bssid) === wifiBssid) {
        const place = placeMap.get(a.placeId);
        if (place && (!place.ownerMemberId || place.ownerMemberId === member.id)) {
          bssidHits.push({ anchor: a, place, areaM2: computePlaceAreaM2(place) });
        }
      }
    }
  }
  const ssidHits: Array<{ anchor: WifiAnchorRecord; place: PlaceRecord; areaM2: number }> = [];
  if (bssidHits.length === 0 && wifiSsid) {
    const lowerWifiSsid = wifiSsid.toLowerCase();
    for (const a of confirmedAnchors) {
      if (a.matchMode === 'ssid' && normalizeSsid(a.ssid)?.toLowerCase() === lowerWifiSsid) {
        const place = placeMap.get(a.placeId);
        if (!place || (place.ownerMemberId && place.ownerMemberId !== member.id)) continue;
        // 仅在同时具备高置信新鲜坐标（<=150m）且距围栏中心超过 50km（跨城同名公共 Wi-Fi）时跳过
        if (lon != null && lat != null && accuracyM != null && accuracyM <= 150) {
          const d = haversineDistanceM(lon, lat, place.centerLonWgs84, place.centerLatWgs84);
          if (d > SSID_MAX_CHECK_DIST_M) continue;
        }
        ssidHits.push({ anchor: a, place, areaM2: computePlaceAreaM2(place) });
      }
    }
  }

  const matchedList = bssidHits.length > 0 ? bssidHits : ssidHits;
  if (matchedList.length > 0) {
    matchedList.sort((a, b) => a.areaM2 - b.areaM2);
    const { place } = matchedList[0];
    const via = bssidHits.length > 0 ? 'bssid' : 'ssid';
    const hasValidLocation =
      lon != null && lat != null && (accuracyM == null || accuracyM <= INVALID_ACCURACY_THRESHOLD_M);
    const insideBoundPlace =
      hasValidLocation && isCoordInsidePlace(lon as number, lat as number, place);
    // 位置强制锁定在 Wi-Fi 绑定区域内：坐标落在围栏内保留真实值，漂移到围栏外或无坐标则锁定围栏中心
    const lockedLon = insideBoundPlace ? (lon as number) : place.centerLonWgs84;
    const lockedLat = insideBoundPlace ? (lat as number) : place.centerLatWgs84;
    const reason =
      via === 'bssid'
        ? hasValidLocation
          ? 'wifi_bssid_anchor+location'
          : 'wifi_bssid_anchor'
        : hasValidLocation
        ? 'wifi_ssid_anchor+location'
        : 'wifi_ssid_anchor';
    return {
      ignoredLowAccuracy: false,
      slotCode: place.slotCode,
      lastKnownSlotCode: place.slotCode,
      placeId: place.id,
      placeName: place.name,
      statusNote: hasValidLocation
        ? `在${place.name}（Wi-Fi 锁定 + 位置）`
        : `在${place.name}（Wi-Fi 锁定）`,
      safeStatusNote: buildSafeStatusNote(place.slotCode, slots),
      lonWgs84: lockedLon,
      latWgs84: lockedLat,
      accuracyM: insideBoundPlace ? accuracyM : 15,
      speedMps: 0,
      wifiBssid,
      wifiSsid,
      confidence: via === 'bssid' ? 0.99 : 0.94,
      reason,
      wifiLearn: null,
    };
  }

  // 无有效坐标且未命中 Wi-Fi：保留上一次已知状态
  if (lon == null || lat == null) {
    return {
      ignoredLowAccuracy: true,
      slotCode: prevState?.slotCode ?? 'offline',
      lastKnownSlotCode: prevKnownSlot,
      placeId: prevState?.placeId ?? null,
      placeName: prevState?.placeName ?? null,
      statusNote: prevState?.statusNote ?? '等待首次位置更新',
      safeStatusNote: prevState?.safeStatusNote ?? '等待首次位置更新',
      lonWgs84: prevState?.lonWgs84 ?? null,
      latWgs84: prevState?.latWgs84 ?? null,
      accuracyM: prevState?.accuracyM ?? null,
      speedMps: null,
      wifiBssid,
      wifiSsid,
      confidence: prevState?.confidence ?? 0.3,
      reason: 'heartbeat_no_coord',
      wifiLearn: null,
    };
  }

  // 极低精度脏点（> 1500m）：仅刷心跳，不覆写位置
  if (accuracyM != null && accuracyM > INVALID_ACCURACY_THRESHOLD_M) {
    return {
      ignoredLowAccuracy: true,
      slotCode: prevState?.slotCode ?? 'offline',
      lastKnownSlotCode: prevKnownSlot,
      placeId: prevState?.placeId ?? null,
      placeName: prevState?.placeName ?? null,
      statusNote: prevState?.statusNote ?? '信号较弱，保持上次状态',
      safeStatusNote: prevState?.safeStatusNote ?? buildSafeStatusNote(prevState?.slotCode ?? 'offline', slots),
      lonWgs84: prevState?.lonWgs84 ?? null,
      latWgs84: prevState?.latWgs84 ?? null,
      accuracyM: prevState?.accuracyM ?? null,
      speedMps: null,
      wifiBssid,
      wifiSsid,
      confidence: prevState?.confidence ?? 0.4,
      reason: 'ignored_low_accuracy',
      wifiLearn: null,
    };
  }

  const sortedPlaces = sortCandidatePlaces(places, member.id);

  // Step 2: 嵌套地理围栏判定（最小面积优先：宿舍/实验室 > 学校）
  const geoMatch = matchPlaceByCoord(lon, lat, accuracyM, sortedPlaces, member.id);
  if (geoMatch) {
    const { place, exactHit, edgeDistM, areaM2 } = geoMatch;
    let wifiLearn: WifiLearnDecision | null = null;

    if (wifiBssid && (accuracyM == null || accuracyM <= AUTO_LEARN_MAX_ACCURACY_M) && exactHit) {
      const alreadyBound = confirmedAnchors.some(
        (a) => a.matchMode === 'bssid' && normalizeBssid(a.bssid) === wifiBssid
      );
      if (!alreadyBound) {
        const samePlace = existingObservedWifi?.suggestedPlaceId === place.id;
        const firstSeenAt = samePlace ? existingObservedWifi!.firstSeenAt : reportedAt;
        const nextSamePlaceHitCount = samePlace
          ? existingObservedWifi!.samePlaceHitCount + 1
          : 1;
        const spanOk = reportedAt - firstSeenAt >= AUTO_LEARN_MIN_SPAN_MS;
        const shouldPromoteAnchor =
          family.autoLearnWifi &&
          !existingObservedWifi?.ignored &&
          nextSamePlaceHitCount >= AUTO_LEARN_MIN_HITS &&
          spanOk;

        wifiLearn = {
          bssid: wifiBssid,
          ssid: wifiSsid,
          placeId: place.id,
          placeName: place.name,
          shouldRecordObserved: true,
          shouldPromoteAnchor,
          nextSamePlaceHitCount,
          firstSeenAt,
        };
      }
    }

    const movingInCampus =
      place.slotCode === 'school' &&
      areaM2 > CAMPUS_LARGE_AREA_M2 &&
      speedMps != null &&
      speedMps >= family.travelSpeedMps &&
      (accuracyM ?? 50) <= 80;

    return {
      ignoredLowAccuracy: false,
      slotCode: place.slotCode,
      lastKnownSlotCode: place.slotCode,
      placeId: place.id,
      placeName: place.name,
      statusNote: movingInCampus
        ? `在${place.name}内移动`
        : exactHit
        ? `在${place.name}`
        : `在${place.name}附近`,
      safeStatusNote: buildSafeStatusNote(place.slotCode, slots),
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: exactHit ? 0.94 : Math.max(0.75, 0.9 - edgeDistM / 200),
      reason:
        place.geometryType === 'polygon'
          ? exactHit
            ? 'geofence_polygon'
            : 'geofence_polygon_tolerance'
          : exactHit
          ? 'geofence_circle'
          : 'geofence_circle_tolerance',
      wifiLearn,
    };
  }

  // Step 3: 室内精度突降滞回防抖
  if (
    prevState?.placeId &&
    reportedAt - prevState.reportedAt < HYSTERESIS_WINDOW_MS &&
    accuracyM != null &&
    accuracyM > 150
  ) {
    const prevPlace = placeMap.get(prevState.placeId);
    if (prevPlace) {
      const distToPrev = haversineDistanceM(lon, lat, prevPlace.centerLonWgs84, prevPlace.centerLatWgs84);
      if (distToPrev < accuracyM + prevPlace.radiusM + 120) {
        return {
          ignoredLowAccuracy: true,
          slotCode: prevPlace.slotCode,
          lastKnownSlotCode: prevPlace.slotCode,
          placeId: prevPlace.id,
          placeName: prevPlace.name,
          statusNote: `在${prevPlace.name}（防抖维持）`,
          safeStatusNote: buildSafeStatusNote(prevPlace.slotCode, slots),
          lonWgs84: prevState.lonWgs84,
          latWgs84: prevState.latWgs84,
          accuracyM: prevState.accuracyM,
          speedMps: null,
          wifiBssid,
          wifiSsid,
          confidence: 0.72,
          reason: 'hysteresis_hold_place',
          wifiLearn: null,
        };
      }
    }
  }

  // 评估是否正在高速/持续移动
  const instantMoving =
    speedMps != null && speedMps >= family.travelSpeedMps && (accuracyM ?? 50) <= 120;

  let displacementMoving = false;
  if (!instantMoving) {
    const candidateLogs = recentLogs.filter(
      (l) =>
        l.lonWgs84 != null &&
        l.latWgs84 != null &&
        reportedAt - l.reportedAt > 5_000 &&
        reportedAt - l.reportedAt <= TRANSIT_LOOKBACK_MS &&
        (l.accuracyM == null || l.accuracyM <= 300)
    );
    const refLog = candidateLogs[0];
    if (refLog && refLog.lonWgs84 != null && refLog.latWgs84 != null) {
      const dtSec = (reportedAt - refLog.reportedAt) / 1000;
      const distM = haversineDistanceM(refLog.lonWgs84, refLog.latWgs84, lon, lat);
      const avgSpeed = dtSec > 0 ? distM / dtSec : 0;
      const accSum = (accuracyM ?? 30) + (refLog.accuracyM ?? 30);
      if (
        distM >= family.travelDisplacementM &&
        avgSpeed >= Math.max(1.2, family.travelSpeedMps * 0.78) &&
        distM > accSum * 0.8
      ) {
        displacementMoving = true;
      }
    }
  }

  const nearestBase = findNearestBasePlace(lon, lat, sortedPlaces);
  const normBaseCity = normalizeCityName(baseCity ?? family.homeCity);
  const normCurCity = normalizeCityName(geoContext?.city);
  const poiName = geoContext?.poiName ?? null;

  // Step 4: 跨市远行（优先城市对比，缺失城市时用距常驻地 >= awayTripDistanceKm 兜底）
  if (normBaseCity && normCurCity && normBaseCity !== normCurCity) {
    const cityLabel = geoContext?.city ?? normCurCity;
    return {
      ignoredLowAccuracy: false,
      slotCode: 'travel',
      lastKnownSlotCode: 'travel',
      placeId: null,
      placeName: poiName ?? cityLabel,
      statusNote: poiName ? `远行 · ${cityLabel} · ${poiName}` : `远行 · ${cityLabel}`,
      safeStatusNote: '远行中',
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: 0.9,
      reason: 'cross_city_travel',
      wifiLearn: null,
    };
  }
  if (nearestBase && nearestBase.distM >= family.awayTripDistanceKm * 1000) {
    const km = Math.round(nearestBase.distM / 1000);
    return {
      ignoredLowAccuracy: false,
      slotCode: 'travel',
      lastKnownSlotCode: 'travel',
      placeId: null,
      placeName: poiName,
      statusNote: poiName ? `远行 · ${poiName}（约 ${km} km）` : `远行中（距常驻地约 ${km} km）`,
      safeStatusNote: '远行中',
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: 0.85,
      reason: 'far_from_home_travel',
      wifiLearn: null,
    };
  }

  // Step 5: 离开围栏后的「在路上 (transit) vs 出去玩 (outing + POI 名)」智能判定
  if (instantMoving || displacementMoving) {
    return {
      ignoredLowAccuracy: false,
      slotCode: 'transit',
      lastKnownSlotCode: 'transit',
      placeId: null,
      placeName: null,
      statusNote: instantMoving ? `在路上（约 ${(speedMps! * 3.6).toFixed(0)} km/h）` : '在路上（移动中）',
      safeStatusNote: '在路上',
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: instantMoving ? 0.9 : 0.82,
      reason: instantMoving ? 'speed_transit' : 'displacement_transit',
      wifiLearn: null,
    };
  }

  const outingThresholdM = (family.outingDistanceKm || 5) * 1000;
  if (nearestBase && nearestBase.distM >= outingThresholdM) {
    return {
      ignoredLowAccuracy: false,
      slotCode: 'outing',
      lastKnownSlotCode: 'outing',
      placeId: null,
      placeName: poiName,
      statusNote: poiName
        ? `出去玩 · ${poiName}`
        : `出去玩（距${nearestBase.place.name}约 ${(nearestBase.distM / 1000).toFixed(1)} km）`,
      safeStatusNote: '外出游玩',
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: 0.86,
      reason: poiName ? 'outing_with_poi' : 'outing_over_distance',
      wifiLearn: null,
    };
  }

  // 离校/离家在 5km 内：若停靠于明确 POI 且速度极低 -> 出去玩 · POI；否则 -> 在路上
  const isStationaryAtPoi = Boolean(poiName) && (speedMps == null || speedMps < 1.0);
  if (nearestBase && !isStationaryAtPoi) {
    const kmStr = (nearestBase.distM / 1000).toFixed(1);
    return {
      ignoredLowAccuracy: false,
      slotCode: 'transit',
      lastKnownSlotCode: 'transit',
      placeId: null,
      placeName: null,
      statusNote: `在路上（距${nearestBase.place.name}约 ${kmStr} km）`,
      safeStatusNote: '在路上',
      lonWgs84: lon,
      latWgs84: lat,
      accuracyM,
      speedMps,
      wifiBssid,
      wifiSsid,
      confidence: 0.78,
      reason: 'outside_near_base_transit',
      wifiLearn: null,
    };
  }

  return {
    ignoredLowAccuracy: false,
    slotCode: 'outing',
    lastKnownSlotCode: 'outing',
    placeId: null,
    placeName: poiName,
    statusNote: poiName ? `出去玩 · ${poiName}` : '外出游玩中',
    safeStatusNote: '外出游玩',
    lonWgs84: lon,
    latWgs84: lat,
    accuracyM,
    speedMps,
    wifiBssid,
    wifiSsid,
    confidence: poiName ? 0.84 : 0.76,
    reason: poiName ? 'outing_with_poi' : 'outside_places_outing',
    wifiLearn: null,
  };
}

/** 查询表盘时动态应用超时离线规则（Step 6） */
export function resolveDisplaySlot(
  state: MemberStateRecord | null,
  member: MemberRecord,
  family: FamilyRecord,
  slots: ClockSlotRecord[],
  nowMs: number
): {
  slotCode: string;
  isStaleOffline: boolean;
  safeStatusNote: string;
  statusNote: string;
} {
  if (member.sharePaused) {
    return {
      slotCode: 'offline',
      isStaleOffline: false,
      safeStatusNote: '已暂停位置共享',
      statusNote: '已暂停位置共享',
    };
  }
  if (!state) {
    return {
      slotCode: 'offline',
      isStaleOffline: true,
      safeStatusNote: '等待首次上线',
      statusNote: '等待设备首次上报位置',
    };
  }
  const staleMs = family.staleOfflineMinutes * 60_000;
  if (nowMs - state.reportedAt > staleMs) {
    const mins = Math.round((nowMs - state.reportedAt) / 60_000);
    const spanText = mins >= 120 ? `${Math.round(mins / 60)} 小时` : `${mins} 分钟`;
    return {
      slotCode: 'offline',
      isStaleOffline: true,
      safeStatusNote: `已离线（${spanText}前更新）`,
      statusNote: `已离线（上次：${state.statusNote ?? buildSafeStatusNote(state.slotCode, slots)}）`,
    };
  }
  return {
    slotCode: state.slotCode,
    isStaleOffline: false,
    safeStatusNote: state.safeStatusNote ?? buildSafeStatusNote(state.slotCode, slots),
    statusNote: state.statusNote ?? buildSafeStatusNote(state.slotCode, slots),
  };
}
