export type VisibilityMode = 'clock_only' | 'family_map';
export type TrackingMode = 'mode_a' | 'mode_b';
export type PowerProfile = 'ultra' | 'balanced' | 'responsive';
export type TrackingModeSetting = 'inherit' | TrackingMode;
export type VisibilityOverride = 'inherit' | VisibilityMode;

export interface CoordinateWgs84 {
  lon: number;
  lat: number;
}

/** 可选通过构建时环境变量 VITE_DEFAULT_SERVER_URL 注入，公开仓库默认留空，不在 APK 中硬编码任何私人服务器地址 */
export const DEFAULT_SERVER_URL = ((import.meta.env.VITE_DEFAULT_SERVER_URL as string | undefined) ?? '')
  .trim()
  .replace(/\/+$/, '');

export interface ClockClientConfig {
  serverUrl: string;
  deviceToken: string;
  memberId: string;
  memberName: string;
  role: 'admin' | 'member';
  familyName: string;
  familyCode?: string | null;
  enabled: boolean;
  preferredTrackingMode: TrackingMode;
  lastSyncedAt?: number;
}

export interface MapSettings {
  amapWebKey: string;
  tiandituToken: string;
  baseLayer: 'esri' | 'osm' | 'tianditu_img' | 'tianditu_vec';
}

export interface ClockSlot {
  id: string;
  code: string;
  label: string;
  color: string;
  icon: string;
  sortOrder: number;
  isSystem: boolean;
}

export interface ClockMemberView {
  id: string;
  name: string;
  role: 'admin' | 'member';
  avatarColor: string;
  isSelf: boolean;
  slotCode: string;
  lastKnownSlotCode: string | null;
  isStaleOffline: boolean;
  sharePaused: boolean;
  statusNote: string;
  reportedAt: number | null;
  batteryLevel: number | null;
  isCharging: boolean | null;
  canSeeMap: boolean;
  positioningMethods?: Array<'wifi' | 'location'>;
  placeId?: string | null;
  placeName?: string | null;
  lonWgs84?: number | null;
  latWgs84?: number | null;
  accuracyM?: number | null;
  speedMps?: number | null;
  signalSource?: string | null;
  reason?: string | null;
  wifiSsid?: string | null;
  wifiBssid?: string | null;
  runtimeMode?: string | null;
}

export interface DevicePolicy {
  configVersion: number;
  trackingMode: TrackingMode;
  heartbeatMinutes: number;
  minDisplacementM: number;
  sharePaused: boolean;
  visibilityMode: VisibilityMode;
  knownWifiBssids: string[];
  knownWifiSsids?: string[];
}

export interface AppUpdateInfo {
  tagName: string;
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  publishedAt: string | null;
  apkName: string | null;
  apkSize: number;
  githubDownloadUrl: string | null;
  proxyDownloadUrl: string;
}

export interface SavedLoginPrefs {
  serverUrl: string;
  familyCode: string;
  secretOrCode: string;
  familyName: string;
  adminName: string;
  authMode: 'invite' | 'admin' | 'register' | 'bootstrap';
  remember: boolean;
}

export interface BindWifiPayload {
  bssid?: string | null;
  ssid?: string | null;
  matchMode?: 'bssid' | 'ssid';
}

export interface FamilyRulesPatch {
  name?: string;
  visibilityMode?: VisibilityMode;
  defaultTrackingMode?: TrackingMode;
  heartbeatMinutes?: number;
  minDisplacementM?: number;
  travelSpeedMps?: number;
  travelDisplacementM?: number;
  outingDistanceKm?: number;
  awayTripDistanceKm?: number;
  staleOfflineMinutes?: number;
  autoLearnWifi?: boolean;
  homeCity?: string | null;
  amapWebKey?: string | null;
}

export interface ClockStateResponse {
  serverTime: number;
  family: {
    id: string;
    familyCode?: string | null;
    name: string;
    hasAdminPassword?: boolean;
    visibilityMode: VisibilityMode;
    defaultTrackingMode: TrackingMode;
    heartbeatMinutes?: number;
    minDisplacementM?: number;
    travelSpeedMps?: number;
    travelDisplacementM?: number;
    outingDistanceKm?: number;
    awayTripDistanceKm?: number;
    staleOfflineMinutes: number;
    autoLearnWifi?: boolean;
    homeCity?: string | null;
    hasAmapWebKey?: boolean;
    configVersion: number;
  };
  requester: {
    id: string;
    name: string;
    role: 'admin' | 'member';
    sharePaused: boolean;
    trackingMode: TrackingModeSetting;
  };
  policy: DevicePolicy;
  slots: ClockSlot[];
  members: ClockMemberView[];
}

export interface NativeEngineStatus {
  enabled: boolean;
  trackingMode: TrackingMode;
  activeRuntimeMode: string;
  powerProfile?: PowerProfile;
  effectiveHeartbeatMinutes?: number;
  savedWakeupsCount?: number;
  wakeupCount?: number;
  wifiFastHitCount?: number;
  avgWakeupMs?: number;
  locationServiceEnabled?: boolean;
  jobScheduled?: boolean;
  isPowerSaveMode?: boolean;
  heartbeatMinutes: number;
  minDisplacementM: number;
  lastSentAt: number;
  lastSignalSource: string;
  lastError: string;
  pendingCount: number;
  knownWifiCount: number;
  currentWifiConnected: boolean;
  currentWifiSsid: string;
  currentWifiBssid: string;
  fineLocationGranted: boolean;
  backgroundLocationGranted: boolean;
  notificationGranted: boolean;
  ignoringBatteryOptimizations: boolean;
  sent?: boolean;
  message?: string;
}

export interface ClockPlaceItem {
  id: string;
  ownerMemberId: string | null;
  slotCode: string;
  name: string;
  geometryType: 'circle' | 'polygon';
  centerLonWgs84?: number;
  centerLatWgs84?: number;
  radiusM: number;
  polygonWgs84?: [number, number][][][] | null;
  canBind?: boolean;
}

export interface ObservedWifiItem {
  id: string;
  memberId: string;
  bssid: string;
  ssid: string | null;
  suggestedPlaceId: string | null;
  hitCount: number;
  samePlaceHitCount: number;
  lastSeenAt: number;
}

export interface WifiAnchorItem {
  id: string;
  placeId: string;
  bssid: string | null;
  ssid: string | null;
  matchMode: 'bssid' | 'ssid';
  source: 'manual' | 'auto_learned';
  note: string | null;
  createdAt: number;
}

export interface AdminMemberItem {
  id: string;
  name: string;
  role: 'admin' | 'member';
  avatarColor: string;
  trackingMode: TrackingModeSetting;
  mapVisibilityOverride: VisibilityOverride;
  sharePaused: boolean;
  hasBoundDevice: boolean;
  deviceName: string | null;
  runtimeMode: string | null;
  batteryLevel: number | null;
  lastSeenAt: number | null;
}

export interface PoiSearchHit {
  id: string;
  name: string;
  address: string;
  lonWgs84: number;
  latWgs84: number;
}
