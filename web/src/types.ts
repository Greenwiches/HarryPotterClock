export type VisibilityMode = 'clock_only' | 'family_map';
export type TrackingMode = 'mode_a' | 'mode_b';
export type TrackingModeSetting = 'inherit' | TrackingMode;
export type VisibilityOverride = 'inherit' | VisibilityMode;

export interface FamilyInfo {
  id: string;
  familyCode?: string | null;
  name: string;
  hasAdminPassword?: boolean;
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

export interface MemberAdmin {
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
  isCharging: boolean | null;
  lastConfigVersion: number | null;
  lastSeenAt: number | null;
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

export interface ClockStateResponse {
  serverTime: number;
  family: FamilyInfo;
  slots: ClockSlot[];
  members: ClockMemberView[];
}

export interface PlaceItem {
  id: string;
  ownerMemberId: string | null;
  slotCode: string;
  name: string;
  geometryType: 'circle' | 'polygon';
  centerLonWgs84: number;
  centerLatWgs84: number;
  radiusM: number;
  polygonWgs84: [number, number][][][] | null;
  priority: number;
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

export interface ObservedWifiItem {
  id: string;
  memberId: string;
  bssid: string;
  ssid: string | null;
  suggestedPlaceId: string | null;
  lastLonWgs84: number | null;
  lastLatWgs84: number | null;
  hitCount: number;
  samePlaceHitCount: number;
  lastSeenAt: number;
}

export interface LocationLogItem {
  id: string;
  memberId: string;
  lonWgs84: number | null;
  latWgs84: number | null;
  accuracyM: number | null;
  speedMps: number | null;
  wifiBssid: string | null;
  wifiSsid: string | null;
  signalSource: string | null;
  inferredSlotCode: string;
  inferredPlaceName: string | null;
  reason: string | null;
  batteryLevel: number | null;
  reportedAt: number;
}
