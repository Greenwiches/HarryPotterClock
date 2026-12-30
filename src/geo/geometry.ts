import type { BBoxWgs84, MultiPolygonCoords } from '../types';

const EARTH_RADIUS_M = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;

export function isValidWgs84Coord(lon: unknown, lat: unknown): boolean {
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/** Haversine 球面大圆距离（米） */
export function haversineDistanceM(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLambda = (lon2 - lon1) * DEG_TO_RAD;

  const sinDPhi = Math.sin(dPhi / 2);
  const sinDLambda = Math.sin(dLambda / 2);
  const a = sinDPhi * sinDPhi + Math.cos(phi1) * Math.cos(phi2) * sinDLambda * sinDLambda;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

/** 计算 MultiPolygon 的外接矩形 [minLon, minLat, maxLon, maxLat] */
export function computeMultiPolygonBBox(multi: MultiPolygonCoords): BBoxWgs84 | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  let found = false;

  for (const poly of multi) {
    for (const ring of poly) {
      for (const pt of ring) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const [lon, lat] = pt;
        if (!isValidWgs84Coord(lon, lat)) continue;
        found = true;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }

  return found ? [minLon, minLat, maxLon, maxLat] : null;
}

/** 计算 MultiPolygon 质心近似（用于圆退化距离、SSID 距离校验及地图定位） */
export function computeMultiPolygonCenter(multi: MultiPolygonCoords): {
  lon: number;
  lat: number;
  radiusM: number;
} | null {
  const bbox = computeMultiPolygonBBox(multi);
  if (!bbox) return null;
  const lon = (bbox[0] + bbox[2]) / 2;
  const lat = (bbox[1] + bbox[3]) / 2;
  const halfDiag = haversineDistanceM(bbox[0], bbox[1], bbox[2], bbox[3]) / 2;
  return { lon, lat, radiusM: Math.max(30, Math.round(halfDiag)) };
}

/** 快速判断点是否落在外扩后的 BBox 内（支持经纬度近似米级缓冲） */
export function isPointInBBoxExpanded(
  lon: number,
  lat: number,
  bbox: BBoxWgs84,
  bufferM = 0
): boolean {
  const dLat = bufferM / 111320;
  const cosLat = Math.max(0.2, Math.cos(lat * DEG_TO_RAD));
  const dLon = bufferM / (111320 * cosLat);
  return (
    lon >= bbox[0] - dLon &&
    lon <= bbox[2] + dLon &&
    lat >= bbox[1] - dLat &&
    lat <= bbox[3] + dLat
  );
}

/** 点是否在单个闭合环内（Ray Casting 射线法） */
function pointInRing(lon: number, lat: number, ring: [number, number][]): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 点是否在带洞的单个 Polygon 内（外环内且不在任何内洞内） */
function pointInPolygonWithHoles(lon: number, lat: number, poly: [number, number][][]): boolean {
  if (poly.length === 0) return false;
  if (!pointInRing(lon, lat, poly[0])) return false;
  for (let h = 1; h < poly.length; h++) {
    if (pointInRing(lon, lat, poly[h])) return false;
  }
  return true;
}

/** 点是否在带洞 MultiPolygon 内 */
export function pointInMultiPolygon(
  lon: number,
  lat: number,
  multi: MultiPolygonCoords
): boolean {
  for (const poly of multi) {
    if (pointInPolygonWithHoles(lon, lat, poly)) return true;
  }
  return false;
}

/** 点到线段的最短距离（局部等距平面投影近似，单位米，城区/校园尺度误差极小） */
function pointToSegmentDistanceM(
  pLon: number,
  pLat: number,
  aLon: number,
  aLat: number,
  bLon: number,
  bLat: number
): number {
  const refLat = ((aLat + bLat) / 2) * DEG_TO_RAD;
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(20000, Math.cos(refLat) * metersPerDegLat);

  const px = (pLon - aLon) * metersPerDegLon;
  const py = (pLat - aLat) * metersPerDegLat;
  const bx = (bLon - aLon) * metersPerDegLon;
  const by = (bLat - aLat) * metersPerDegLat;

  const lenSq = bx * bx + by * by;
  if (lenSq === 0) return Math.hypot(px, py);

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  return Math.hypot(px - t * bx, py - t * by);
}

/** 点到 MultiPolygon 外环边界的最短距离（米） */
export function distanceToMultiPolygonEdgeM(
  lon: number,
  lat: number,
  multi: MultiPolygonCoords
): number {
  let minDist = Infinity;
  for (const poly of multi) {
    const outer = poly[0];
    if (!outer || outer.length < 2) continue;
    for (let i = 0; i < outer.length - 1; i++) {
      const d = pointToSegmentDistanceM(
        lon,
        lat,
        outer[i][0],
        outer[i][1],
        outer[i + 1][0],
        outer[i + 1][1]
      );
      if (d < minDist) minDist = d;
    }
    const last = outer[outer.length - 1];
    const first = outer[0];
    if (last[0] !== first[0] || last[1] !== first[1]) {
      const d = pointToSegmentDistanceM(lon, lat, last[0], last[1], first[0], first[1]);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

/** 将 GeoJSON Polygon 或 MultiPolygon 标准化为合法 WGS-84 MultiPolygon */
export function normalizeToMultiPolygon(raw: unknown): MultiPolygonCoords | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { type?: unknown; coordinates?: unknown };

  let coords: unknown;
  if (obj.type === 'Polygon' && Array.isArray(obj.coordinates)) {
    coords = [obj.coordinates];
  } else if (obj.type === 'MultiPolygon' && Array.isArray(obj.coordinates)) {
    coords = obj.coordinates;
  } else if (Array.isArray(raw)) {
    coords = raw;
  } else {
    return null;
  }

  const out: MultiPolygonCoords = [];
  for (const poly of coords as unknown[]) {
    if (!Array.isArray(poly)) continue;
    const rings: [number, number][][] = [];
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 3) continue;
      const pts: [number, number][] = [];
      for (const p of ring) {
        if (Array.isArray(p) && isValidWgs84Coord(p[0], p[1])) {
          pts.push([p[0], p[1]]);
        }
      }
      if (pts.length >= 3) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          pts.push([first[0], first[1]]);
        }
        rings.push(pts);
      }
    }
    if (rings.length > 0) out.push(rings);
  }
  return out.length > 0 ? out : null;
}

/** 单个闭合环的局部等距投影面积（Shoelace 公式，平方米） */
function ringAreaM2(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  let refLat = 0;
  for (const [, lat] of ring) refLat += lat;
  refLat = (refLat / ring.length) * DEG_TO_RAD;
  const mPerDegLat = 111320;
  const mPerDegLon = Math.max(20000, Math.cos(refLat) * mPerDegLat);
  const originLon = ring[0][0];
  const originLat = ring[0][1];

  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    const x1 = (p1[0] - originLon) * mPerDegLon;
    const y1 = (p1[1] - originLat) * mPerDegLat;
    const x2 = (p2[0] - originLon) * mPerDegLon;
    const y2 = (p2[1] - originLat) * mPerDegLat;
    twice += x1 * y2 - x2 * y1;
  }
  return Math.abs(twice) * 0.5;
}

/** 计算带洞 MultiPolygon 的精确面积（平方米） */
export function computeMultiPolygonAreaM2(multi: MultiPolygonCoords): number {
  let total = 0;
  for (const poly of multi) {
    if (poly.length === 0) continue;
    let polyArea = ringAreaM2(poly[0]);
    for (let h = 1; h < poly.length; h++) {
      polyArea -= ringAreaM2(poly[h]);
    }
    if (polyArea > 0) total += polyArea;
  }
  return total;
}

/** 计算围栏真实占地面积（平方米）：多边形用 Shoelace 面积，圆形用 πr² */
export function computePlaceAreaM2(place: {
  geometryType: 'circle' | 'polygon';
  polygonWgs84?: MultiPolygonCoords | null;
  radiusM: number;
}): number {
  if (place.geometryType === 'polygon' && place.polygonWgs84 && place.polygonWgs84.length > 0) {
    const area = computeMultiPolygonAreaM2(place.polygonWgs84);
    if (area > 0) return area;
  }
  const r = Math.max(10, place.radiusM || 150);
  return Math.PI * r * r;
}

/** 规范化城市名用于跨市比较（去掉「市 / 特别行政区 / 地区」后缀） */
export function normalizeCityName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/(特别行政区|自治州|地区|市)$/g, '');
  return s || null;
}

/** 清洗并规范化 Wi-Fi BSSID（过滤 Android 伪造/隐藏默认值） */
export function normalizeBssid(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/-/g, ':');
  if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(cleaned)) return null;
  if (cleaned === '02:00:00:00:00:00' || cleaned === '00:00:00:00:00:00' || cleaned === 'ff:ff:ff:ff:ff:ff') {
    return null;
  }
  return cleaned;
}

/** 清洗 Wi-Fi SSID（去掉 Android 包裹引号，过滤 <unknown ssid>） */
export function normalizeSsid(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    s = s.slice(1, -1).trim();
  }
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === '<unknown ssid>' || lower === 'unknown' || lower === '0x') return null;
  return s;
}
