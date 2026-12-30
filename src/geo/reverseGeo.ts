export interface GeoContext {
  city: string | null;
  district: string | null;
  poiName: string | null;
  formattedAddress: string | null;
}

interface CacheEntry {
  value: GeoContext | null;
  expiresAt: number;
}

const CACHE_TTL_MS = 30 * 60_000;
const REVERSE_TIMEOUT_MS = 1800;
const cache = new Map<string, CacheEntry>();

// WGS-84 -> GCJ-02（供可选高德 Web 服务逆地理接口准确纠偏）
function outOfChina(lon: number, lat: number): boolean {
  return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

function wgs84ToGcj02(lon: number, lat: number): [number, number] {
  if (outOfChina(lon, lat)) return [lon, lat];
  const a = 6378245.0;
  const ee = 0.00669342162296594323;
  let dLat = transformLat(lon - 105.0, lat - 35.0);
  let dLon = transformLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - ee * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((a * (1 - ee)) / (magic * sqrtMagic)) * Math.PI);
  dLon = (dLon * 180.0) / ((a / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lon + dLon, lat + dLat];
}

function cleanPoiName(raw: string | null | undefined, road?: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s.length < 2) return null;
  if (/^\d+[号栋座层]?$/.test(s)) return null;
  if (road && s === road.trim()) return null;
  return s;
}

async function fetchJsonWithTimeout<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REVERSE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupViaAmap(lon: number, lat: number, amapKey: string): Promise<GeoContext | null> {
  const [gLon, gLat] = wgs84ToGcj02(lon, lat);
  const url =
    `https://restapi.amap.com/v3/geocode/regeo?key=${encodeURIComponent(amapKey)}` +
    `&location=${gLon.toFixed(6)},${gLat.toFixed(6)}&extensions=all&radius=250&poitype=`;
  const data = await fetchJsonWithTimeout<{
    status?: string;
    regeocode?: {
      formatted_address?: string;
      addressComponent?: {
        province?: string;
        city?: string | string[];
        district?: string | string[];
      };
      pois?: Array<{ name?: string; distance?: string }>;
    };
  }>(url);
  if (data?.status !== '1' || !data.regeocode) return null;
  const ac = data.regeocode.addressComponent;
  const cityRaw = typeof ac?.city === 'string' && ac.city.trim() ? ac.city : ac?.province ?? null;
  const district = typeof ac?.district === 'string' && ac.district.trim() ? ac.district : null;
  const topPoi = data.regeocode.pois?.[0];
  const poiName = cleanPoiName(topPoi?.name);
  return {
    city: cityRaw ? cityRaw.trim() : null,
    district,
    poiName,
    formattedAddress: data.regeocode.formatted_address ?? null,
  };
}

async function lookupViaNominatim(lon: number, lat: number): Promise<GeoContext | null> {
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}` +
    `&lon=${lon.toFixed(6)}&zoom=18&addressdetails=1&accept-language=zh-CN`;
  const data = await fetchJsonWithTimeout<{
    name?: string;
    display_name?: string;
    address?: {
      city?: string;
      town?: string;
      municipality?: string;
      county?: string;
      state?: string;
      suburb?: string;
      city_district?: string;
      road?: string;
      amenity?: string;
      shop?: string;
      tourism?: string;
      leisure?: string;
    };
  }>(url, { 'User-Agent': 'WeasleyFamilyClock/1.5 (personal family clock app)' });
  if (!data) return null;
  const addr = data.address ?? {};
  const city =
    addr.city ||
    addr.municipality ||
    addr.county ||
    addr.town ||
    null;
  const district = addr.city_district || addr.suburb || null;
  const poiCandidate =
    addr.amenity || addr.tourism || addr.leisure || addr.shop || data.name || null;
  return {
    city: city ? city.trim() : null,
    district: district ? district.trim() : null,
    poiName: cleanPoiName(poiCandidate, addr.road),
    formattedAddress: data.display_name ?? null,
  };
}

async function lookupViaBigDataCloud(lon: number, lat: number): Promise<GeoContext | null> {
  const url =
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(5)}` +
    `&longitude=${lon.toFixed(5)}&localityLanguage=zh`;
  const data = await fetchJsonWithTimeout<{
    city?: string;
    locality?: string;
    principalSubdivision?: string;
  }>(url);
  if (!data) return null;
  const city = data.city || data.locality || data.principalSubdivision || null;
  return {
    city: city ? city.trim() : null,
    district: data.locality && data.locality !== city ? data.locality.trim() : null,
    poiName: null,
    formattedAddress: null,
  };
}

/**
 * 免费优先逆地理编码 + 附近 POI / 城市识别（带 300m 网格 30min 缓存与 1.8s 超时保护）：
 * 1. 若家庭配置了可选的高德 Web 服务 Key，优先走高德获取最准中文 POI；
 * 2. 否则自动走 0 元免 Key 的 OpenStreetMap Nominatim + BigDataCloud 兜底。
 */
export async function lookupGeoContext(
  lon: number,
  lat: number,
  amapKey?: string | null
): Promise<GeoContext | null> {
  const key = `${Math.round(lon * 333)}_${Math.round(lat * 333)}_${amapKey ? 'amap' : 'free'}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;

  let result: GeoContext | null = null;
  if (amapKey && amapKey.trim()) {
    result = await lookupViaAmap(lon, lat, amapKey.trim());
  }
  if (!result) {
    result = await lookupViaNominatim(lon, lat);
  }
  if (!result?.city) {
    const fallback = await lookupViaBigDataCloud(lon, lat);
    if (fallback?.city) {
      result = {
        city: fallback.city,
        district: result?.district ?? fallback.district,
        poiName: result?.poiName ?? null,
        formattedAddress: result?.formattedAddress ?? null,
      };
    }
  }

  cache.set(key, { value: result, expiresAt: now + CACHE_TTL_MS });
  if (cache.size > 400) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
  return result;
}
