import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  AdminMemberItem,
  AppUpdateInfo,
  BindWifiPayload,
  ClockPlaceItem,
  ClockSlot,
  ClockStateResponse,
  DevicePolicy,
  FamilyRulesPatch,
  ObservedWifiItem,
  TrackingMode,
  TrackingModeSetting,
  VisibilityMode,
  VisibilityOverride,
  WifiAnchorItem,
} from '../types';

function cleanUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function clockFetchJson<T>(
  baseUrl: string,
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; token?: string; body?: unknown } = {}
): Promise<T> {
  const url = `${cleanUrl(baseUrl)}${path}`;
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method,
      headers,
      data: options.body,
      connectTimeout: 10000,
      readTimeout: 12000,
    });
    const parsed =
      typeof res.data === 'string'
        ? (JSON.parse(res.data || '{}') as T & { error?: string })
        : ((res.data ?? {}) as T & { error?: string });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(parsed.error || `请求失败（HTTP ${res.status}）`);
    }
    return parsed;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
  return data;
}

export interface AuthSessionResponse {
  token: string;
  family: { id: string; familyCode?: string | null; name: string; visibilityMode: VisibilityMode };
  member: { id: string; name: string; role: 'admin' | 'member'; avatarColor: string };
  policy: DevicePolicy;
}

export async function apiRegisterFamily(
  serverUrl: string,
  body: {
    familyCode: string;
    familyName: string;
    adminName: string;
    password: string;
    registerCode?: string;
  }
) {
  return clockFetchJson<AuthSessionResponse>(serverUrl, '/api/families/register', {
    method: 'POST',
    body,
  });
}

export async function apiBootstrapFamily(
  serverUrl: string,
  body: { secret: string; familyName: string; adminName: string; familyCode?: string; password?: string }
) {
  return clockFetchJson<AuthSessionResponse>(serverUrl, '/api/setup/bootstrap', {
    method: 'POST',
    body,
  });
}

export async function apiAdminLogin(
  serverUrl: string,
  payload: { familyCode?: string; password?: string; secret?: string }
) {
  return clockFetchJson<AuthSessionResponse>(serverUrl, '/api/auth/admin-login', {
    method: 'POST',
    body: payload,
  });
}

export async function apiRedeemInvite(serverUrl: string, inviteCode: string, deviceName?: string) {
  return clockFetchJson<AuthSessionResponse>(serverUrl, '/api/auth/redeem-invite', {
    method: 'POST',
    body: { inviteCode, deviceName },
  });
}

export async function apiGetClockState(serverUrl: string, token: string) {
  return clockFetchJson<ClockStateResponse>(serverUrl, '/api/clock/state', { token });
}

export async function apiReportTelemetry(
  serverUrl: string,
  token: string,
  payload: {
    lonWgs84?: number;
    latWgs84?: number;
    accuracyM?: number;
    signalSource?: string;
    runtimeMode?: string;
  }
) {
  return clockFetchJson<{ ok: boolean; policy: DevicePolicy }>(
    serverUrl,
    '/api/telemetry/report',
    { method: 'POST', token, body: payload }
  );
}

export async function apiUpdateSelfControls(
  serverUrl: string,
  token: string,
  patch: { sharePaused?: boolean; trackingMode?: TrackingModeSetting }
) {
  return clockFetchJson<{ ok: boolean; policy: DevicePolicy }>(
    serverUrl,
    '/api/clock/self-controls',
    { method: 'POST', token, body: patch }
  );
}

export async function apiUpdateSelfProfile(
  serverUrl: string,
  token: string,
  patch: { name?: string; avatarColor?: string }
) {
  return clockFetchJson<{ ok: boolean; member: { id: string; name: string; role: 'admin' | 'member'; avatarColor: string } }>(
    serverUrl,
    '/api/clock/self-profile',
    { method: 'PATCH', token, body: patch }
  );
}

export async function apiListPlaces(serverUrl: string, token: string) {
  return clockFetchJson<{ places: ClockPlaceItem[] }>(serverUrl, '/api/places', { token });
}

export async function apiCreatePlace(
  serverUrl: string,
  token: string,
  body: {
    name: string;
    slotCode: string;
    geometryType: 'circle' | 'polygon';
    centerLonWgs84: number;
    centerLatWgs84: number;
    radiusM: number;
    polygonWgs84?: [number, number][][][];
    scope?: 'self' | 'family';
    bindWifi?: BindWifiPayload;
  }
) {
  return clockFetchJson<{ place: ClockPlaceItem; boundWifi?: boolean; recomputedCount?: number }>(
    serverUrl,
    '/api/places',
    { method: 'POST', token, body }
  );
}

export async function apiDeletePlace(serverUrl: string, token: string, placeId: string) {
  return clockFetchJson<{ ok: boolean }>(serverUrl, `/api/places/${placeId}`, {
    method: 'DELETE',
    token,
  });
}

export async function apiAdminSetFamilyMode(
  serverUrl: string,
  token: string,
  patch: FamilyRulesPatch
) {
  return clockFetchJson<{ family: FamilyRulesPatch; recomputedCount?: number }>(
    serverUrl,
    '/api/admin/family',
    { method: 'PATCH', token, body: patch }
  );
}

export async function apiAdminUpdateFamilyCredentials(
  serverUrl: string,
  token: string,
  patch: { familyCode?: string; newPassword?: string }
) {
  return clockFetchJson<{ ok: boolean; family: { familyCode: string | null; hasAdminPassword: boolean } }>(
    serverUrl,
    '/api/admin/family-credentials',
    { method: 'PATCH', token, body: patch }
  );
}

export async function apiGetWifiDiscovery(serverUrl: string, token: string) {
  return clockFetchJson<{
    anchors: WifiAnchorItem[];
    observed: ObservedWifiItem[];
    places: Array<{ id: string; name: string; slotCode: string; ownerMemberId: string | null; canBind: boolean }>;
  }>(serverUrl, '/api/clock/wifi-discovery', { token });
}

export async function apiClaimMemberWifi(
  serverUrl: string,
  token: string,
  payload: { placeId: string; bssid?: string | null; ssid?: string | null; matchMode: 'bssid' | 'ssid'; note?: string | null }
) {
  return clockFetchJson<{ ok: boolean; recomputedCount?: number }>(serverUrl, '/api/clock/wifi-anchors', {
    method: 'POST',
    token,
    body: payload,
  });
}

export async function apiDeleteMemberWifiAnchor(serverUrl: string, token: string, anchorId: string) {
  return clockFetchJson<{ ok: boolean; recomputedCount?: number }>(serverUrl, `/api/clock/wifi-anchors/${anchorId}`, {
    method: 'DELETE',
    token,
  });
}

export async function apiGetLatestRelease(serverUrl: string, force = false) {
  return clockFetchJson<{ ok: boolean } & AppUpdateInfo>(
    serverUrl,
    `/api/app/latest-release${force ? '?refresh=1' : ''}`
  );
}

export async function apiIgnoreMemberObservedWifi(
  serverUrl: string,
  token: string,
  observedId: string
) {
  return clockFetchJson<{ ok: boolean }>(
    serverUrl,
    `/api/clock/observed-wifis/${observedId}/ignore`,
    { method: 'POST', token }
  );
}

export async function apiAdminCreateSlot(
  serverUrl: string,
  token: string,
  body: { code: string; label: string; color: string }
) {
  return clockFetchJson<{ slot: ClockSlot }>(serverUrl, '/api/admin/slots', {
    method: 'POST',
    token,
    body,
  });
}

export async function apiAdminDeleteSlot(serverUrl: string, token: string, slotId: string) {
  return clockFetchJson<{ ok: boolean }>(serverUrl, `/api/admin/slots/${slotId}`, {
    method: 'DELETE',
    token,
  });
}

export async function apiAdminListMembers(serverUrl: string, token: string) {
  return clockFetchJson<{ members: AdminMemberItem[] }>(serverUrl, '/api/admin/members', { token });
}

export async function apiAdminPatchMember(
  serverUrl: string,
  token: string,
  memberId: string,
  patch: {
    name?: string;
    role?: 'admin' | 'member';
    avatarColor?: string;
    trackingMode?: TrackingModeSetting;
    mapVisibilityOverride?: VisibilityOverride;
    sharePaused?: boolean;
    unbindDevice?: boolean;
  }
) {
  return clockFetchJson<{ member: AdminMemberItem }>(
    serverUrl,
    `/api/admin/members/${memberId}`,
    { method: 'PATCH', token, body: patch }
  );
}

export async function apiAdminDeleteMember(serverUrl: string, token: string, memberId: string) {
  return clockFetchJson<{ ok: boolean }>(serverUrl, `/api/admin/members/${memberId}`, {
    method: 'DELETE',
    token,
  });
}

export async function apiAdminCreateMember(serverUrl: string, token: string, name: string, avatarColor: string) {
  return clockFetchJson<{ member: AdminMemberItem }>(serverUrl, '/api/admin/members', {
    method: 'POST',
    token,
    body: { name, avatarColor },
  });
}

export async function apiAdminCreateInvite(serverUrl: string, token: string, memberId: string) {
  return clockFetchJson<{ inviteCode: string; expiresAt: number }>(
    serverUrl,
    `/api/admin/members/${memberId}/invite`,
    { method: 'POST', token }
  );
}

export async function apiAdminGetWifi(serverUrl: string, token: string) {
  return clockFetchJson<{ anchors: WifiAnchorItem[]; observed: ObservedWifiItem[] }>(
    serverUrl,
    '/api/admin/wifi-anchors',
    { token }
  );
}

export async function apiAdminClaimWifi(
  serverUrl: string,
  token: string,
  payload: { placeId: string; bssid?: string | null; ssid?: string | null; matchMode: 'bssid' | 'ssid'; note?: string | null }
) {
  return clockFetchJson<{ ok: boolean }>(serverUrl, '/api/admin/wifi-anchors', {
    method: 'POST',
    token,
    body: payload,
  });
}

export async function apiAdminDeleteWifiAnchor(serverUrl: string, token: string, anchorId: string) {
  return clockFetchJson<{ ok: boolean }>(serverUrl, `/api/admin/wifi-anchors/${anchorId}`, {
    method: 'DELETE',
    token,
  });
}

export async function apiAdminIgnoreObservedWifi(
  serverUrl: string,
  token: string,
  observedId: string
) {
  return clockFetchJson<{ ok: boolean }>(
    serverUrl,
    `/api/admin/observed-wifis/${observedId}/ignore`,
    { method: 'POST', token }
  );
}
