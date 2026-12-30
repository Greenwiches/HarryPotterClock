import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { gcj02ToWgs84 } from '../geo/crs';
import type { PoiSearchHit } from '../types';

const AMAP_BASE = 'https://restapi.amap.com';

async function fetchJsonSmart<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      if (res.status < 200 || res.status >= 300) return null;
      return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

/** 高德 POI 关键字搜索（自动纠偏为 WGS-84） */
export async function searchAmapPois(keyword: string, amapKey: string): Promise<PoiSearchHit[]> {
  if (!keyword.trim() || !amapKey.trim()) return [];
  const params = new URLSearchParams({
    key: amapKey.trim(),
    keywords: keyword.trim(),
    offset: '8',
    page: '1',
  });
  const data = await fetchJsonSmart<{
    status?: string;
    pois?: Array<{ id?: string; name?: string; address?: string | string[]; location?: string }>;
  }>(`${AMAP_BASE}/v3/place/text?${params.toString()}`);

  if (data?.status !== '1' || !Array.isArray(data.pois)) return [];
  const out: PoiSearchHit[] = [];
  for (const p of data.pois) {
    if (!p.location || !p.location.includes(',')) continue;
    const [lo, la] = p.location.split(',').map(Number);
    if (!Number.isFinite(lo) || !Number.isFinite(la)) continue;
    const wgs = gcj02ToWgs84(lo, la);
    out.push({
      id: p.id || `${lo}_${la}`,
      name: p.name || keyword,
      address: typeof p.address === 'string' ? p.address : '',
      lonWgs84: wgs.lon,
      latWgs84: wgs.lat,
    });
  }
  return out;
}

function parseAmapShapeToMultiPolygon(shape: string | undefined): [number, number][][][] | null {
  if (!shape || !shape.includes(',')) return null;
  const polys: [number, number][][][] = [];
  for (const part of shape.split('|')) {
    const ring: [number, number][] = [];
    for (const pair of part.split(';')) {
      const [lo, la] = pair.split(',').map(Number);
      if (!Number.isFinite(lo) || !Number.isFinite(la)) continue;
      const wgs = gcj02ToWgs84(lo, la);
      ring.push([wgs.lon, wgs.lat]);
    }
    if (ring.length >= 3) {
      const f = ring[0];
      const l = ring[ring.length - 1];
      if (f[0] !== l[0] || f[1] !== l[1]) ring.push([f[0], f[1]]);
      polys.push([ring]);
    }
  }
  return polys.length > 0 ? polys : null;
}

/** 复用 MapSnapPLUS 的 4 级 AOI 多边形自动抓取思路：高德 detail shape -> OSM Nominatim */
export async function fetchPlaceAoiPolygon(
  hit: PoiSearchHit,
  amapKey: string
): Promise<[number, number][][][] | null> {
  if (amapKey.trim() && !hit.id.includes('_')) {
    const params = new URLSearchParams({
      key: amapKey.trim(),
      id: hit.id,
      extensions: 'all',
    });
    const detail = await fetchJsonSmart<{ status?: string; pois?: Array<{ shape?: string }> }>(
      `${AMAP_BASE}/v3/place/detail?${params.toString()}`
    );
    const poly = parseAmapShapeToMultiPolygon(detail?.pois?.[0]?.shape);
    if (poly) return poly;
  }

  // 回退 OSM Nominatim 多边形轮廓
  const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&polygon_geojson=1&limit=3&q=${encodeURIComponent(hit.name)}`;
  const nom = await fetchJsonSmart<
    Array<{ geojson?: { type?: string; coordinates?: unknown } }>
  >(nomUrl, 4500);
  if (Array.isArray(nom)) {
    for (const item of nom) {
      const g = item.geojson;
      if (!g?.coordinates) continue;
      if (g.type === 'Polygon') return [g.coordinates as [number, number][][]];
      if (g.type === 'MultiPolygon') return g.coordinates as [number, number][][][];
    }
  }
  return null;
}
