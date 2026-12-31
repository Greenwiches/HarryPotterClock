import type {
  AdminMemberItem,
  ClockPlaceItem,
  ClockSlot,
  ClockStateResponse,
  ObservedWifiItem,
  VisibilityMode,
  WifiAnchorItem,
} from './types';

export const DEMO_SLOTS: ClockSlot[] = [
  { id: 's_home', code: 'home', label: '家', color: '#1b4d3e', icon: 'home', sortOrder: 0, isSystem: false },
  { id: 's_dorm', code: 'dorm', label: '宿舍', color: '#2a6b63', icon: 'dorm', sortOrder: 1, isSystem: false },
  { id: 's_school', code: 'school', label: '学校', color: '#233d63', icon: 'school', sortOrder: 2, isSystem: false },
  { id: 's_work', code: 'work', label: '工作', color: '#9c6e1d', icon: 'briefcase', sortOrder: 3, isSystem: false },
  { id: 's_transit', code: 'transit', label: '在路上', color: '#9b2d22', icon: 'navigation', sortOrder: 4, isSystem: true },
  { id: 's_outing', code: 'outing', label: '出去玩', color: '#2a7b5c', icon: 'sparkles', sortOrder: 5, isSystem: true },
  { id: 's_travel', code: 'travel', label: '远行', color: '#5b3b7d', icon: 'plane', sortOrder: 6, isSystem: true },
  { id: 's_offline', code: 'offline', label: '休眠', color: '#6b665d', icon: 'moon', sortOrder: 7, isSystem: true },
];

export const DEMO_PLACES: ClockPlaceItem[] = [
  {
    id: 'demo_home',
    ownerMemberId: null,
    slotCode: 'home',
    name: '陋居',
    geometryType: 'circle',
    centerLonWgs84: 113.3065,
    centerLatWgs84: 23.1095,
    radiusM: 220,
  },
  {
    id: 'demo_school',
    ownerMemberId: null,
    slotCode: 'school',
    name: '霍格沃茨校区',
    geometryType: 'polygon',
    centerLonWgs84: 113.372,
    centerLatWgs84: 23.048,
    radiusM: 480,
    polygonWgs84: [
      [
        [
          [113.364, 23.042],
          [113.381, 23.043],
          [113.382, 23.055],
          [113.365, 23.054],
          [113.364, 23.042],
        ],
      ],
    ],
  },
  {
    id: 'demo_work',
    ownerMemberId: null,
    slotCode: 'work',
    name: '魔法部',
    geometryType: 'circle',
    centerLonWgs84: 113.3245,
    centerLatWgs84: 23.124,
    radiusM: 200,
  },
];

const DEMO_COORD_BY_SLOT: Record<string, { lon: number; lat: number; placeName: string; safeNote: string; fullNote: string }> = {
  home: { lon: 113.3065, lat: 23.1095, placeName: '陋居', safeNote: '在家', fullNote: '在陋居（Wi-Fi 锚点）' },
  dorm: { lon: 113.3685, lat: 23.0465, placeName: '格兰芬多宿舍', safeNote: '在宿舍', fullNote: '在格兰芬多宿舍（小面积优先）' },
  school: { lon: 113.3725, lat: 23.0485, placeName: '霍格沃茨校区', safeNote: '在学校', fullNote: '在霍格沃茨校区' },
  work: { lon: 113.3248, lat: 23.1238, placeName: '魔法部实验室', safeNote: '在工作', fullNote: '在魔法部实验室（Wi-Fi 锚点）' },
  transit: { lon: 113.341, lat: 23.088, placeName: '', safeNote: '在路上', fullNote: '在路上（距学校约 2.1 km）' },
  outing: { lon: 113.3285, lat: 23.1322, placeName: '正佳广场', safeNote: '外出游玩', fullNote: '出去玩 · 正佳广场' },
  travel: { lon: 114.05, lat: 22.54, placeName: '深圳市', safeNote: '远行中', fullNote: '远行 · 深圳市' },
  offline: { lon: 113.3065, lat: 23.1095, placeName: '陋居', safeNote: '休眠中', fullNote: '已休眠（猫头鹰小憩中）' },
};

const SEED_MEMBERS = [
  { id: 'd_molly', name: '莫丽', role: 'admin' as const, color: '#1b4d3e', slot: 'home', batt: 96, charging: true },
  { id: 'd_arthur', name: '亚瑟', role: 'member' as const, color: '#9c6e1d', slot: 'work', batt: 74, charging: false },
  { id: 'd_ron', name: '罗恩', role: 'member' as const, color: '#9b2d22', slot: 'transit', batt: 62, charging: false },
  { id: 'd_ginny', name: '金妮', role: 'member' as const, color: '#2a6b63', slot: 'dorm', batt: 88, charging: false },
  { id: 'd_harry', name: '哈利', role: 'member' as const, color: '#2a7b5c', slot: 'outing', batt: 81, charging: false },
];

export function buildDemoClockState(
  visibilityMode: VisibilityMode = 'family_map',
  memberSlots?: Record<string, string>
): ClockStateResponse {
  const now = Date.now();
  return {
    serverTime: now,
    family: {
      id: 'demo_fam',
      name: '韦斯莱陋居（演示）',
      visibilityMode,
      defaultTrackingMode: 'mode_a',
      heartbeatMinutes: 25,
      minDisplacementM: 150,
      travelSpeedMps: 2.2,
      outingDistanceKm: 5,
      awayTripDistanceKm: 30,
      staleOfflineMinutes: 180,
      autoLearnWifi: true,
      homeCity: '广州市',
      hasAmapWebKey: false,
      configVersion: 1,
    },
    requester: {
      id: 'd_molly',
      name: '莫丽',
      role: 'admin',
      sharePaused: false,
      trackingMode: 'mode_a',
    },
    policy: {
      configVersion: 1,
      trackingMode: 'mode_a',
      heartbeatMinutes: 25,
      minDisplacementM: 150,
      sharePaused: false,
      visibilityMode,
      knownWifiBssids: ['aa:bb:cc:11:22:33'],
    },
    slots: DEMO_SLOTS,
    members: SEED_MEMBERS.map((m, idx) => {
      const slot = memberSlots?.[m.id] ?? m.slot;
      const meta = DEMO_COORD_BY_SLOT[slot] ?? DEMO_COORD_BY_SLOT.home;
      const jitter = (idx - 2) * 0.0011;
      const canSeeMap = m.id === 'd_molly' || visibilityMode === 'family_map';
      return {
        id: m.id,
        name: m.name,
        role: m.role,
        avatarColor: m.color,
        isSelf: m.id === 'd_molly',
        slotCode: slot,
        lastKnownSlotCode: slot,
        isStaleOffline: slot === 'offline',
        sharePaused: false,
        statusNote: canSeeMap ? meta.fullNote : meta.safeNote,
        reportedAt: now - (idx * 7 + 1) * 60_000,
        batteryLevel: canSeeMap ? m.batt : null,
        isCharging: canSeeMap ? m.charging : null,
        canSeeMap,
        ...(canSeeMap
          ? {
              positioningMethods:
                slot === 'home' || slot === 'work'
                  ? (['wifi', 'location'] as Array<'wifi' | 'location'>)
                  : slot === 'offline'
                  ? []
                  : (['location'] as Array<'wifi' | 'location'>),
              placeName: meta.placeName || null,
              lonWgs84: meta.lon + jitter,
              latWgs84: meta.lat + jitter * 0.6,
              accuracyM: 22,
              signalSource: slot === 'home' || slot === 'work' ? 'wifi_anchor' : 'network',
              wifiSsid: slot === 'home' ? 'The-Burrow-5G' : slot === 'work' ? 'Ministry-Guest' : null,
              runtimeMode: idx % 2 === 0 ? 'mode_a' : 'mode_b',
            }
          : {}),
      };
    }),
  };
}

export function buildDemoAdminMembers(): AdminMemberItem[] {
  const now = Date.now();
  return SEED_MEMBERS.map((m, idx) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    avatarColor: m.color,
    trackingMode: idx % 2 === 0 ? 'mode_a' : 'mode_b',
    mapVisibilityOverride: 'inherit',
    sharePaused: false,
    hasBoundDevice: true,
    deviceName: ['Xiaomi 15', 'HUAWEI Pura 70', 'OPPO Find X8', 'vivo X200', 'Honor Magic7'][idx],
    runtimeMode: idx % 2 === 0 ? 'mode_a' : 'mode_b',
    batteryLevel: m.batt,
    lastSeenAt: now - idx * 6 * 60_000,
  }));
}

export function buildDemoObservedWifis(): ObservedWifiItem[] {
  return [
    {
      id: 'dw_1',
      memberId: 'd_ginny',
      bssid: 'c8:3a:35:89:1f:2a',
      ssid: 'Hogwarts-Library-5G',
      suggestedPlaceId: 'demo_school',
      hitCount: 3,
      samePlaceHitCount: 1,
      lastSeenAt: Date.now() - 12 * 60_000,
    },
  ];
}

export function buildDemoWifiAnchors(): WifiAnchorItem[] {
  return [
    {
      id: 'dwa_1',
      placeId: 'demo_home',
      bssid: 'aa:bb:cc:11:22:33',
      ssid: 'The-Burrow-5G',
      matchMode: 'bssid',
      source: 'auto_learned',
      note: '演示自动学习锚点',
      createdAt: Date.now() - 3_600_000,
    },
  ];
}

export function randomizeDemoSlots(prev: Record<string, string>): Record<string, string> {
  const pool = ['home', 'dorm', 'school', 'work', 'transit', 'outing', 'travel'];
  const next: Record<string, string> = {};
  for (const m of SEED_MEMBERS) {
    const cur = prev[m.id] ?? m.slot;
    const candidates = pool.filter((x) => x !== cur);
    next[m.id] = candidates[Math.floor(Math.random() * candidates.length)];
  }
  return next;
}
