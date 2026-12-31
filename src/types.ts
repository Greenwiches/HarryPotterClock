export type VisibilityMode = 'clock_only' | 'family_map';
export type TrackingMode = 'mode_a' | 'mode_b';
export type TrackingModeSetting = 'inherit' | TrackingMode;
export type VisibilityOverride = 'inherit' | VisibilityMode;
export type MemberRole = 'admin' | 'member';
export type GeometryType = 'circle' | 'polygon';
export type WifiMatchMode = 'bssid' | 'ssid';
export type WifiAnchorSource = 'manual' | 'auto_learned';

/** GeoJSON MultiPolygon 坐标：polygon -> ring -> [lon, lat] (WGS-84) */
export type MultiPolygonCoords = [number, number][][][];
export type BBoxWgs84 = [number, number, number, number];

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  ADMIN_SECRET?: string;
  /** 可选：公开注册建家暗号；不设置则任何朋友均可自由创建独立家庭 */
  REGISTER_CODE?: string;
  /** 可选：GitHub 自动更新仓库（默认 Greenwiches/HarryPotterClock） */
  GITHUB_REPO?: string;
}

export interface FamilyRecord {
  id: string;
  familyCode: string | null;
  name: string;
  adminPasswordHash: string | null;
  hasAdminPassword: boolean;
  visibilityMode: VisibilityMode;
  defaultTrackingMode: TrackingMode;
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
  configVersion: number;
  createdAt: number;
  updatedAt: number;
}

export interface ClockSlotRecord {
  id: string;
  familyId: string;
  code: string;
  label: string;
  color: string;
  icon: string;
  sortOrder: number;
  isSystem: boolean;
  createdAt: number;
}

export interface MemberRecord {
  id: string;
  familyId: string;
  name: string;
  role: MemberRole;
  avatarColor: string;
  tokenHash: string | null;
  trackingMode: TrackingModeSetting;
  mapVisibilityOverride: VisibilityOverride;
  sharePaused: boolean;
  deviceName: string | null;
  runtimeMode: string | null;
  batteryLevel: number | null;
  isCharging: boolean | null;
  lastConfigVersion: number | null;
  lastSeenAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface PlaceRecord {
  id: string;
  familyId: string;
  ownerMemberId: string | null;
  slotCode: string;
  name: string;
  geometryType: GeometryType;
  centerLonWgs84: number;
  centerLatWgs84: number;
  radiusM: number;
  polygonWgs84: MultiPolygonCoords | null;
  bboxWgs84: BBoxWgs84 | null;
  priority: number;
  createdAt: number;
  updatedAt: number;
}

export interface WifiAnchorRecord {
  id: string;
  familyId: string;
  placeId: string;
  bssid: string | null;
  ssid: string | null;
  matchMode: WifiMatchMode;
  source: WifiAnchorSource;
  confirmed: boolean;
  note: string | null;
  createdAt: number;
}

export interface ObservedWifiRecord {
  id: string;
  familyId: string;
  memberId: string;
  bssid: string;
  ssid: string | null;
  suggestedPlaceId: string | null;
  lastLonWgs84: number | null;
  lastLatWgs84: number | null;
  lastAccuracyM: number | null;
  hitCount: number;
  samePlaceHitCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  ignored: boolean;
}

export interface MemberStateRecord {
  memberId: string;
  familyId: string;
  slotCode: string;
  lastKnownSlotCode: string | null;
  placeId: string | null;
  placeName: string | null;
  statusNote: string | null;
  safeStatusNote: string | null;
  lonWgs84: number | null;
  latWgs84: number | null;
  accuracyM: number | null;
  speedMps: number | null;
  wifiBssid: string | null;
  wifiSsid: string | null;
  signalSource: string | null;
  confidence: number;
  reason: string | null;
  batteryLevel: number | null;
  isCharging: boolean | null;
  reportedAt: number;
  updatedAt: number;
}

export interface LocationLogRecord {
  id: string;
  familyId: string;
  memberId: string;
  lonWgs84: number | null;
  latWgs84: number | null;
  accuracyM: number | null;
  speedMps: number | null;
  wifiBssid: string | null;
  wifiSsid: string | null;
  signalSource: string | null;
  inferredSlotCode: string;
  inferredPlaceId: string | null;
  inferredPlaceName: string | null;
  reason: string | null;
  batteryLevel: number | null;
  isCharging: boolean | null;
  reportedAt: number;
  createdAt: number;
}

export interface TelemetryReportInput {
  lonWgs84?: number | null;
  latWgs84?: number | null;
  accuracyM?: number | null;
  speedMps?: number | null;
  wifiBssid?: string | null;
  wifiSsid?: string | null;
  signalSource?: string | null;
  batteryLevel?: number | null;
  isCharging?: boolean | null;
  runtimeMode?: string | null;
  deviceName?: string | null;
  reportedAt?: number | null;
}

export interface DevicePolicy {
  configVersion: number;
  trackingMode: TrackingMode;
  heartbeatMinutes: number;
  minDisplacementM: number;
  sharePaused: boolean;
  visibilityMode: VisibilityMode;
  knownWifiBssids: string[];
  knownWifiSsids: string[];
}

export interface DefaultSlotDef {
  code: string;
  label: string;
  color: string;
  icon: string;
  sortOrder: number;
  isSystem: boolean;
}

export const DEFAULT_SLOTS: DefaultSlotDef[] = [
  { code: 'home', label: '家', color: '#1b4d3e', icon: 'home', sortOrder: 0, isSystem: false },
  { code: 'dorm', label: '宿舍', color: '#2a6b63', icon: 'dorm', sortOrder: 1, isSystem: false },
  { code: 'school', label: '学校', color: '#233d63', icon: 'school', sortOrder: 2, isSystem: false },
  { code: 'work', label: '工作', color: '#9c6e1d', icon: 'briefcase', sortOrder: 3, isSystem: false },
  { code: 'transit', label: '在路上', color: '#9b2d22', icon: 'navigation', sortOrder: 4, isSystem: true },
  { code: 'outing', label: '出去玩', color: '#2a7b5c', icon: 'sparkles', sortOrder: 5, isSystem: true },
  { code: 'travel', label: '远行', color: '#5b3b7d', icon: 'plane', sortOrder: 6, isSystem: true },
  { code: 'offline', label: '休眠', color: '#6b665d', icon: 'moon', sortOrder: 7, isSystem: true },
];
