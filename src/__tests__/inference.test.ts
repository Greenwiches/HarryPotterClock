import { describe, expect, it } from 'vitest';
import { AUTO_LEARN_MIN_SPAN_MS, inferMemberState, resolveDisplaySlot } from '../engine/inference';
import { DEFAULT_SLOTS, type ClockSlotRecord, type FamilyRecord, type MemberRecord, type PlaceRecord } from '../types';

const now = 1_767_000_000_000;

const baseFamily: FamilyRecord = {
  id: 'fam_1',
  familyCode: 'family1',
  name: '韦斯莱家',
  adminPasswordHash: null,
  hasAdminPassword: false,
  visibilityMode: 'clock_only',
  defaultTrackingMode: 'mode_a',
  heartbeatMinutes: 25,
  minDisplacementM: 150,
  travelSpeedMps: 2.2,
  travelDisplacementM: 220,
  outingDistanceKm: 5,
  awayTripDistanceKm: 30,
  staleOfflineMinutes: 180,
  autoLearnWifi: true,
  homeCity: '广州市',
  amapWebKey: null,
  configVersion: 1,
  createdAt: now,
  updatedAt: now,
};

const baseMember: MemberRecord = {
  id: 'mem_1',
  familyId: 'fam_1',
  name: '罗恩',
  role: 'member',
  avatarColor: '#d95d39',
  tokenHash: 'hash',
  trackingMode: 'inherit',
  mapVisibilityOverride: 'inherit',
  sharePaused: false,
  deviceName: null,
  runtimeMode: 'mode_a',
  batteryLevel: 85,
  isCharging: false,
  lastConfigVersion: 1,
  lastSeenAt: now,
  createdAt: now,
  updatedAt: now,
};

const slots: ClockSlotRecord[] = DEFAULT_SLOTS.map((s, idx) => ({
  id: `slot_${idx}`,
  familyId: 'fam_1',
  ...s,
  createdAt: now,
}));

const homePlace: PlaceRecord = {
  id: 'plc_home',
  familyId: 'fam_1',
  ownerMemberId: null,
  slotCode: 'home',
  name: '陋居',
  geometryType: 'circle',
  centerLonWgs84: 113.30,
  centerLatWgs84: 23.10,
  radiusM: 150,
  polygonWgs84: null,
  bboxWgs84: null,
  priority: 10,
  createdAt: now,
  updatedAt: now,
};

const campusPlace: PlaceRecord = {
  id: 'plc_school',
  familyId: 'fam_1',
  ownerMemberId: 'mem_1',
  slotCode: 'school',
  name: '霍格沃茨校区',
  geometryType: 'polygon',
  centerLonWgs84: 113.37,
  centerLatWgs84: 23.05,
  radiusM: 500,
  polygonWgs84: [
    [
      [
        [113.36, 23.04],
        [113.38, 23.04],
        [113.38, 23.06],
        [113.36, 23.06],
        [113.36, 23.04],
      ],
    ],
  ],
  bboxWgs84: [113.36, 23.04, 113.38, 23.06],
  priority: 20,
  createdAt: now,
  updatedAt: now,
};

describe('状态推理状态机', () => {
  it('暂停共享时强制进入 offline 且剥离坐标', () => {
    const res = inferMemberState(
      { lonWgs84: 113.30, latWgs84: 23.10, accuracyM: 15 },
      {
        family: baseFamily,
        member: { ...baseMember, sharePaused: true },
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(res.slotCode).toBe('offline');
    expect(res.lonWgs84).toBeNull();
    expect(res.reason).toBe('share_paused');
  });

  it('无坐标但命中已知 BSSID Wi-Fi 锚点时秒判在家', () => {
    const res = inferMemberState(
      { wifiBssid: 'AA:BB:CC:DD:EE:01', wifiSsid: 'Burrow-5G' },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [
          {
            id: 'wf_1',
            familyId: 'fam_1',
            placeId: 'plc_home',
            bssid: 'aa:bb:cc:dd:ee:01',
            ssid: 'Burrow-5G',
            matchMode: 'bssid',
            source: 'manual',
            confirmed: true,
            note: null,
            createdAt: now,
          },
        ],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(res.slotCode).toBe('home');
    expect(res.reason).toBe('wifi_bssid_anchor');
    expect(res.lonWgs84).toBe(homePlace.centerLonWgs84);
  });

  it('SSID 漫游锚点在坐标超 5km 时拒绝跨城误判', () => {
    const res = inferMemberState(
      { wifiSsid: 'Eduroam', lonWgs84: 114.0, latWgs84: 22.5, accuracyM: 30 },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace, campusPlace],
        wifiAnchors: [
          {
            id: 'wf_ssid',
            familyId: 'fam_1',
            placeId: 'plc_school',
            bssid: null,
            ssid: 'Eduroam',
            matchMode: 'ssid',
            source: 'manual',
            confirmed: true,
            note: null,
            createdAt: now,
          },
        ],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(res.slotCode).toBe('travel');
    expect(res.reason).toBe('far_from_home_travel');
  });

  it('免手工认领 Wi-Fi：仅凭 NETWORK_PROVIDER 坐标命中多边形围栏并触发自动学习晋升', () => {
    const first = inferMemberState(
      {
        lonWgs84: 113.37,
        latWgs84: 23.05,
        accuracyM: 25,
        wifiBssid: '12:34:56:78:9a:bc',
        wifiSsid: 'Dorm-WiFi',
        reportedAt: now,
      },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace, campusPlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(first.slotCode).toBe('school');
    expect(first.wifiLearn?.shouldRecordObserved).toBe(true);
    expect(first.wifiLearn?.shouldPromoteAnchor).toBe(false);

    const second = inferMemberState(
      {
        lonWgs84: 113.371,
        latWgs84: 23.051,
        accuracyM: 30,
        wifiBssid: '12:34:56:78:9a:bc',
        wifiSsid: 'Dorm-WiFi',
        reportedAt: now + AUTO_LEARN_MIN_SPAN_MS + 60_000,
      },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace, campusPlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: {
          id: 'owf_1',
          familyId: 'fam_1',
          memberId: 'mem_1',
          bssid: '12:34:56:78:9a:bc',
          ssid: 'Dorm-WiFi',
          suggestedPlaceId: 'plc_school',
          lastLonWgs84: 113.37,
          lastLatWgs84: 23.05,
          lastAccuracyM: 25,
          hitCount: 1,
          samePlaceHitCount: 1,
          firstSeenAt: now,
          lastSeenAt: now,
          ignored: false,
        },
        nowMs: now + AUTO_LEARN_MIN_SPAN_MS + 60_000,
      }
    );
    expect(second.wifiLearn?.shouldPromoteAnchor).toBe(true);
  });

  it('室内精度突降(>150m)触发滞回防抖，保留原围栏', () => {
    const res = inferMemberState(
      { lonWgs84: 113.3025, latWgs84: 23.101, accuracyM: 450, reportedAt: now + 60_000 },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: {
          memberId: 'mem_1',
          familyId: 'fam_1',
          slotCode: 'home',
          lastKnownSlotCode: 'home',
          placeId: 'plc_home',
          placeName: '陋居',
          statusNote: '在陋居',
          safeStatusNote: '在家',
          lonWgs84: 113.30,
          latWgs84: 23.10,
          accuracyM: 20,
          speedMps: 0,
          wifiBssid: null,
          wifiSsid: null,
          signalSource: 'network',
          confidence: 0.95,
          reason: 'geofence_circle',
          batteryLevel: 80,
          isCharging: false,
          reportedAt: now,
          updatedAt: now,
        },
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now + 60_000,
      }
    );
    expect(res.slotCode).toBe('home');
    expect(res.reason).toBe('hysteresis_hold_place');
  });

  it('支持瞬时速度判定在路上 & 距家超阈值判定远行 & 超时动态离线', () => {
    const moving = inferMemberState(
      { lonWgs84: 113.33, latWgs84: 23.12, accuracyM: 18, speedMps: 8.5, reportedAt: now },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(moving.slotCode).toBe('transit');

    const nearBaseNoPoi = inferMemberState(
      { lonWgs84: 113.33, latWgs84: 23.12, accuracyM: 20, speedMps: 0.4, reportedAt: now },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        nowMs: now,
      }
    );
    expect(nearBaseNoPoi.slotCode).toBe('transit');
    expect(nearBaseNoPoi.reason).toBe('outside_near_base_transit');

    const outingFarWithPoi = inferMemberState(
      { lonWgs84: 113.36, latWgs84: 23.14, accuracyM: 20, speedMps: 0.2, reportedAt: now },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        geoContext: { city: '广州市', district: '天河区', poiName: '正佳广场', formattedAddress: null },
        baseCity: '广州市',
        nowMs: now,
      }
    );
    expect(outingFarWithPoi.slotCode).toBe('outing');
    expect(outingFarWithPoi.statusNote).toBe('出去玩 · 正佳广场');
    expect(outingFarWithPoi.safeStatusNote).toBe('外出游玩');

    const crossCity = inferMemberState(
      { lonWgs84: 113.5, latWgs84: 23.1, accuracyM: 20, speedMps: 0, reportedAt: now },
      {
        family: baseFamily,
        member: baseMember,
        slots,
        places: [homePlace],
        wifiAnchors: [],
        prevState: null,
        recentLogs: [],
        existingObservedWifi: null,
        geoContext: { city: '深圳市', district: '南山区', poiName: '世界之窗', formattedAddress: null },
        baseCity: '广州市',
        nowMs: now,
      }
    );
    expect(crossCity.slotCode).toBe('travel');
    expect(crossCity.reason).toBe('cross_city_travel');
    expect(crossCity.statusNote).toContain('深圳市');

    const stale = resolveDisplaySlot(
      {
        memberId: 'mem_1',
        familyId: 'fam_1',
        slotCode: 'home',
        lastKnownSlotCode: 'home',
        placeId: 'plc_home',
        placeName: '陋居',
        statusNote: '在陋居',
        safeStatusNote: '在家',
        lonWgs84: 113.30,
        latWgs84: 23.10,
        accuracyM: 20,
        speedMps: 0,
        wifiBssid: null,
        wifiSsid: null,
        signalSource: 'wifi',
        confidence: 0.99,
        reason: 'wifi_bssid_anchor',
        batteryLevel: 80,
        isCharging: false,
        reportedAt: now - 4 * 3600_000,
        updatedAt: now - 4 * 3600_000,
      },
      baseMember,
      baseFamily,
      slots,
      now
    );
    expect(stale.slotCode).toBe('offline');
    expect(stale.isStaleOffline).toBe(true);
  });

  it('嵌套 AOI 最小面积优先：宿舍 ⊂ 学校 -> 宿舍，实验室 ⊂ 学校 -> 工作，操场 -> 学校', () => {
    const dormPlace: PlaceRecord = {
      id: 'plc_dorm',
      familyId: 'fam_1',
      ownerMemberId: 'mem_1',
      slotCode: 'dorm',
      name: '南区宿舍',
      geometryType: 'polygon',
      centerLonWgs84: 113.3655,
      centerLatWgs84: 23.0455,
      radiusM: 40,
      polygonWgs84: [[[[113.365, 23.045], [113.366, 23.045], [113.366, 23.046], [113.365, 23.046], [113.365, 23.045]]]],
      bboxWgs84: [113.365, 23.045, 113.366, 23.046],
      priority: 10, // 故意给比学校更低的 priority，验证按面积最小优先！
      createdAt: now,
      updatedAt: now,
    };
    const labPlace: PlaceRecord = {
      id: 'plc_lab',
      familyId: 'fam_1',
      ownerMemberId: 'mem_1',
      slotCode: 'work',
      name: 'GIS实验室',
      geometryType: 'polygon',
      centerLonWgs84: 113.3755,
      centerLatWgs84: 23.0555,
      radiusM: 45,
      polygonWgs84: [[[[113.375, 23.055], [113.376, 23.055], [113.376, 23.056], [113.375, 23.056], [113.375, 23.055]]]],
      bboxWgs84: [113.375, 23.055, 113.376, 23.056],
      priority: 10,
      createdAt: now,
      updatedAt: now,
    };

    const inDorm = inferMemberState(
      { lonWgs84: 113.3655, latWgs84: 23.0455, accuracyM: 15, reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [campusPlace, dormPlace, labPlace], wifiAnchors: [], prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(inDorm.slotCode).toBe('dorm');
    expect(inDorm.placeName).toBe('南区宿舍');

    const inLab = inferMemberState(
      { lonWgs84: 113.3755, latWgs84: 23.0555, accuracyM: 15, reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [campusPlace, dormPlace, labPlace], wifiAnchors: [], prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(inLab.slotCode).toBe('work');
    expect(inLab.placeName).toBe('GIS实验室');

    const inCampus = inferMemberState(
      { lonWgs84: 113.3705, latWgs84: 23.0505, accuracyM: 15, reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [campusPlace, dormPlace, labPlace], wifiAnchors: [], prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(inCampus.slotCode).toBe('school');
    expect(inCampus.placeName).toBe('霍格沃茨校区');
  });

  it('Wi-Fi 锚点强制锁定绑定区域坐标，并区分单源 Wi-Fi 与双源（Wi-Fi + 位置）', () => {
    const dormPlace: PlaceRecord = {
      id: 'plc_dorm_lock',
      familyId: 'fam_1',
      ownerMemberId: 'mem_1',
      slotCode: 'dorm',
      name: '南区宿舍',
      geometryType: 'circle',
      centerLonWgs84: 113.3655,
      centerLatWgs84: 23.0455,
      radiusM: 80,
      polygonWgs84: null,
      bboxWgs84: null,
      priority: 20,
      createdAt: now,
      updatedAt: now,
    };
    const anchors = [
      {
        id: 'wa_bssid',
        familyId: 'fam_1',
        placeId: 'plc_dorm_lock',
        bssid: 'aa:bb:cc:dd:ee:01',
        ssid: 'Dorm-5G',
        matchMode: 'bssid' as const,
        source: 'manual' as const,
        confirmed: true,
        note: null,
        createdAt: now,
      },
      {
        id: 'wa_ssid',
        familyId: 'fam_1',
        placeId: 'plc_dorm_lock',
        bssid: null,
        ssid: 'Dorm-Guest',
        matchMode: 'ssid' as const,
        source: 'manual' as const,
        confirmed: true,
        note: null,
        createdAt: now,
      },
    ];

    // 1. 仅 Wi-Fi 无坐标 -> 强制锁定到围栏中心，单源 wifi_bssid_anchor
    const wifiOnly = inferMemberState(
      { wifiBssid: 'aa:bb:cc:dd:ee:01', wifiSsid: 'Dorm-5G', reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [dormPlace], wifiAnchors: anchors, prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(wifiOnly.slotCode).toBe('dorm');
    expect(wifiOnly.lonWgs84).toBeCloseTo(113.3655, 4);
    expect(wifiOnly.latWgs84).toBeCloseTo(23.0455, 4);
    expect(wifiOnly.reason).toBe('wifi_bssid_anchor');
    expect(wifiOnly.statusNote).toContain('Wi-Fi 锁定');

    // 2. Wi-Fi + 坐标漂移到围栏外 300m -> 仍强制锁定到围栏中心坐标，且标为双源
    const drifted = inferMemberState(
      { lonWgs84: 113.369, latWgs84: 23.049, accuracyM: 90, wifiBssid: 'aa:bb:cc:dd:ee:01', wifiSsid: 'Dorm-5G', reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [dormPlace], wifiAnchors: anchors, prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(drifted.slotCode).toBe('dorm');
    expect(drifted.lonWgs84).toBeCloseTo(113.3655, 4);
    expect(drifted.latWgs84).toBeCloseTo(23.0455, 4);
    expect(drifted.reason).toBe('wifi_bssid_anchor+location');
    expect(drifted.statusNote).toContain('Wi-Fi 锁定 + 位置');

    // 3. Wi-Fi + 坐标落在围栏内 -> 保留真实围栏内坐标，且标为双源
    const inside = inferMemberState(
      { lonWgs84: 113.3656, latWgs84: 23.0456, accuracyM: 18, wifiSsid: 'dorm-guest', reportedAt: now },
      { family: baseFamily, member: baseMember, slots, places: [dormPlace], wifiAnchors: anchors, prevState: null, recentLogs: [], existingObservedWifi: null, nowMs: now }
    );
    expect(inside.slotCode).toBe('dorm');
    expect(inside.lonWgs84).toBeCloseTo(113.3656, 4);
    expect(inside.latWgs84).toBeCloseTo(23.0456, 4);
    expect(inside.reason).toBe('wifi_ssid_anchor+location');
  });
});
