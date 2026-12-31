import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { create } from 'zustand';
import {
  buildDemoAdminMembers,
  buildDemoClockState,
  buildDemoObservedWifis,
  buildDemoWifiAnchors,
  DEMO_PLACES,
  randomizeDemoSlots,
} from '../demoClock';
import { buildPlacePayload } from '../geo/dialMath';
import {
  apiAdminCreateInvite,
  apiAdminCreateMember,
  apiAdminCreateSlot,
  apiAdminDeleteMember,
  apiAdminDeleteSlot,
  apiAdminListMembers,
  apiAdminLogin,
  apiAdminPatchMember,
  apiAdminSetFamilyMode,
  apiAdminUpdateFamilyCredentials,
  apiBootstrapFamily,
  apiClaimMemberWifi,
  apiCreatePlace,
  apiDeleteMemberWifiAnchor,
  apiDeletePlace,
  apiGetClockState,
  apiGetLatestRelease,
  apiGetWifiDiscovery,
  apiIgnoreMemberObservedWifi,
  apiListPlaces,
  apiRedeemInvite,
  apiRegisterFamily,
  apiReportTelemetry,
  apiUpdateSelfControls,
  apiUpdateSelfProfile,
} from '../services/clockApi';
import {
  nativeConfigureAndStart,
  nativeDownloadAndInstallUpdate,
  nativeGetAppVersion,
  nativeGetEngineStatus,
  nativeLoadAppState,
  nativeRefreshCurrentWifi,
  nativeRequestFgLocation,
  nativeSaveAppState,
  nativeSetPowerProfile,
  nativeSetTrackingMode,
  nativeStopTracking,
  nativeTriggerReportNow,
} from '../services/nativeClock';
import {
  DEFAULT_SERVER_URL,
  type AdminMemberItem,
  type AppUpdateInfo,
  type BindWifiPayload,
  type ClockClientConfig,
  type ClockPlaceItem,
  type ClockStateResponse,
  type CoordinateWgs84,
  type FamilyRulesPatch,
  type MapSettings,
  type NativeEngineStatus,
  type ObservedWifiItem,
  type PowerProfile,
  type SavedLoginPrefs,
  type TrackingMode,
  type VisibilityMode,
  type WifiAnchorItem,
} from '../types';

const CFG_KEY = 'wfc_app_config';
const MAP_KEY = 'wfc_app_map_settings';
const LOGIN_KEY = 'wfc_app_saved_login';

const DEFAULT_LOGIN: SavedLoginPrefs = {
  serverUrl: DEFAULT_SERVER_URL,
  familyCode: '',
  secretOrCode: '',
  familyName: '韦斯莱家',
  adminName: '管理者',
  authMode: 'invite',
  remember: true,
};

function loadConfig(): ClockClientConfig | null {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    return raw ? (JSON.parse(raw) as ClockClientConfig) : null;
  } catch {
    return null;
  }
}

function saveConfig(cfg: ClockClientConfig | null): void {
  const json = cfg ? JSON.stringify(cfg) : '';
  if (cfg) localStorage.setItem(CFG_KEY, json);
  else localStorage.removeItem(CFG_KEY);
  void nativeSaveAppState({ sessionJson: json });
}

function loadMapSettings(): MapSettings {
  try {
    const raw = localStorage.getItem(MAP_KEY);
    if (raw) return JSON.parse(raw) as MapSettings;
  } catch {
    // ignore
  }
  return { amapWebKey: '', tiandituToken: '', baseLayer: 'esri' };
}

function loadSavedLogin(): SavedLoginPrefs {
  try {
    const raw = localStorage.getItem(LOGIN_KEY);
    if (raw) {
      return { ...DEFAULT_LOGIN, ...(JSON.parse(raw) as Partial<SavedLoginPrefs>) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_LOGIN };
}

function persistSavedLogin(prefs: SavedLoginPrefs): void {
  const payload = prefs.remember
    ? prefs
    : { ...DEFAULT_LOGIN, serverUrl: prefs.serverUrl, authMode: prefs.authMode, remember: false };
  const json = JSON.stringify(payload);
  localStorage.setItem(LOGIN_KEY, json);
  void nativeSaveAppState({ savedLoginJson: json });
}

export type AppTab = 'clock' | 'map' | 'power' | 'admin';

interface ClockStore {
  config: ClockClientConfig | null;
  mapSettings: MapSettings;
  savedLogin: SavedLoginPrefs;
  hydrated: boolean;
  activeTab: AppTab;
  loading: boolean;
  demoMode: boolean;
  demoSlots: Record<string, string>;
  demoVisibility: VisibilityMode;
  demoPowerProfile: PowerProfile;

  clockState: ClockStateResponse | null;
  places: ClockPlaceItem[];
  adminMembers: AdminMemberItem[];
  observedWifis: ObservedWifiItem[];
  wifiAnchors: WifiAnchorItem[];
  engineStatus: NativeEngineStatus | null;
  selectedMemberId: string | null;
  focusCoord: CoordinateWgs84 | null;
  toast: { text: string; tone: 'ok' | 'err' | 'info' } | null;

  appVersionName: string;
  appVersionCode: number;
  updateInfo: AppUpdateInfo | null;
  updateChecking: boolean;
  updateDownloading: boolean;
  updateProgress: number;
  updateMessage: string;

  showToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  setActiveTab: (tab: AppTab) => void;
  setSelectedMemberId: (id: string | null) => void;
  setFocusCoord: (coord: CoordinateWgs84 | null) => void;
  updateMapSettings: (patch: Partial<MapSettings>) => void;
  updateSavedLogin: (patch: Partial<SavedLoginPrefs>) => void;
  hydrateFromNative: () => Promise<void>;

  checkAppUpdate: (manual?: boolean) => Promise<void>;
  startAppUpdate: () => Promise<void>;
  dismissAppUpdate: () => void;

  enterDemoMode: () => void;
  exitDemoMode: () => void;
  shuffleDemoStates: () => void;
  toggleDemoVisibility: () => void;

  registerFamilyAndBind: (
    serverUrl: string,
    input: { familyCode: string; familyName: string; adminName: string; password: string; registerCode?: string }
  ) => Promise<boolean>;
  bootstrapAndBind: (serverUrl: string, secret: string, familyName: string, adminName: string) => Promise<boolean>;
  bindAsAdmin: (serverUrl: string, familyCode: string, password: string) => Promise<boolean>;
  bindByInvite: (serverUrl: string, inviteCode: string) => Promise<boolean>;
  switchAccount: () => Promise<void>;
  unbind: () => Promise<void>;
  updateSelfProfile: (patch: { name?: string; avatarColor?: string }) => Promise<boolean>;

  refreshState: (silent?: boolean, scope?: 'all' | 'clock' | 'places' | 'admin') => Promise<void>;
  refreshEngineStatus: () => Promise<void>;
  refreshCurrentWifi: () => Promise<void>;
  triggerReportNow: () => Promise<void>;
  switchMyTrackingMode: (mode: TrackingMode) => Promise<void>;
  switchPowerProfile: (profile: PowerProfile) => Promise<void>;
  toggleSharePaused: () => Promise<void>;

  savePlace: (input: {
    name: string;
    slotCode: string;
    coord: CoordinateWgs84;
    polygonWgs84?: [number, number][][][] | null;
    radiusM?: number;
    scope?: 'self' | 'family';
    bindWifi?: BindWifiPayload;
  }) => Promise<boolean>;
  deletePlace: (placeId: string) => Promise<void>;

  adminToggleVisibilityMode: (mode: VisibilityMode) => Promise<void>;
  adminUpdateRules: (patch: FamilyRulesPatch) => Promise<void>;
  adminUpdateFamilyCredentials: (patch: { familyCode?: string; newPassword?: string }) => Promise<boolean>;
  adminCreateSlot: (code: string, label: string, color: string) => Promise<boolean>;
  adminDeleteSlot: (slotId: string) => Promise<void>;
  adminBindWifiToPlace: (placeId: string, wifi: BindWifiPayload) => Promise<boolean>;
  adminSwitchMemberMode: (memberId: string, mode: 'inherit' | TrackingMode) => Promise<void>;
  adminSwitchMemberVisibility: (memberId: string, mode: 'inherit' | VisibilityMode) => Promise<void>;
  adminAddMember: (name: string, color: string) => Promise<void>;
  adminUpdateMemberProfile: (
    memberId: string,
    patch: { name?: string; avatarColor?: string; role?: 'admin' | 'member'; unbindDevice?: boolean }
  ) => Promise<boolean>;
  adminDeleteMember: (memberId: string) => Promise<void>;
  adminDeleteWifiAnchor: (anchorId: string) => Promise<void>;
  adminGenerateInvite: (memberId: string) => Promise<string | null>;
  adminClaimWifi: (item: ObservedWifiItem, placeId: string, matchMode: 'bssid' | 'ssid') => Promise<void>;
  adminIgnoreWifi: (item: ObservedWifiItem) => Promise<void>;
}

let toastTimer: number | null = null;
let lastNativePolicySig = '';
let lastUpdateCheckAt = 0;

function buildPolicySignature(
  serverUrl: string,
  deviceToken: string,
  enabled: boolean,
  policy: {
    trackingMode: TrackingMode;
    heartbeatMinutes: number;
    minDisplacementM: number;
    knownWifiBssids: string[];
    knownWifiSsids?: string[];
  }
): string {
  const b = [...(policy.knownWifiBssids ?? [])].sort().join(',');
  const s = [...(policy.knownWifiSsids ?? [])].sort().join(',');
  return `${serverUrl}|${deviceToken.slice(0, 12)}|${enabled ? 1 : 0}|${policy.trackingMode}|${policy.heartbeatMinutes}|${policy.minDisplacementM}|${b}|${s}`;
}

function semverToCode(ver: string): number {
  const clean = ver.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
  const maj = Number.isFinite(parts[0]) ? Math.max(0, parts[0]) : 0;
  const min = Number.isFinite(parts[1]) ? Math.max(0, Math.min(99, parts[1])) : 0;
  const pat = Number.isFinite(parts[2]) ? Math.max(0, Math.min(99, parts[2])) : 0;
  return maj * 10000 + min * 100 + pat;
}

export const useClockStore = create<ClockStore>((set, get) => ({
  config: loadConfig(),
  mapSettings: loadMapSettings(),
  savedLogin: loadSavedLogin(),
  hydrated: false,
  activeTab: 'clock',
  loading: false,
  demoMode: false,
  demoSlots: {},
  demoVisibility: 'family_map',
  demoPowerProfile: 'balanced',

  clockState: null,
  places: [],
  adminMembers: [],
  observedWifis: [],
  wifiAnchors: [],
  engineStatus: null,
  selectedMemberId: null,
  focusCoord: null,
  toast: null,

  appVersionName: '1.7.0',
  appVersionCode: 7,
  updateInfo: null,
  updateChecking: false,
  updateDownloading: false,
  updateProgress: 0,
  updateMessage: '',

  showToast: (text, tone = 'ok') => {
    if (toastTimer) window.clearTimeout(toastTimer);
    set({ toast: { text, tone } });
    toastTimer = window.setTimeout(() => set({ toast: null }), 3000);
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedMemberId: (id) => set({ selectedMemberId: id }),
  setFocusCoord: (coord) => set({ focusCoord: coord }),

  updateMapSettings: (patch) => {
    const next = { ...get().mapSettings, ...patch };
    const json = JSON.stringify(next);
    localStorage.setItem(MAP_KEY, json);
    void nativeSaveAppState({ mapSettingsJson: json });
    set({ mapSettings: next });
  },

  updateSavedLogin: (patch) => {
    const next = { ...get().savedLogin, ...patch };
    persistSavedLogin(next);
    set({ savedLogin: next });
  },

  hydrateFromNative: async () => {
    if (get().hydrated) return;
    const ver = await nativeGetAppVersion();
    set({ appVersionName: ver.versionName, appVersionCode: ver.versionCode });
    const snap = await nativeLoadAppState();
    if (snap) {
      let nextCfg = get().config;
      let nextMap = get().mapSettings;
      let nextLogin = get().savedLogin;

      if (!nextCfg && snap.sessionJson) {
        try {
          const parsed = JSON.parse(snap.sessionJson) as ClockClientConfig;
          if (parsed?.deviceToken && parsed?.serverUrl) {
            nextCfg = parsed;
            localStorage.setItem(CFG_KEY, snap.sessionJson);
          }
        } catch {
          // ignore
        }
      } else if (nextCfg && !snap.sessionJson) {
        void nativeSaveAppState({ sessionJson: JSON.stringify(nextCfg) });
      }

      if (snap.mapSettingsJson) {
        try {
          const parsed = JSON.parse(snap.mapSettingsJson) as MapSettings;
          if (!localStorage.getItem(MAP_KEY)) {
            nextMap = parsed;
            localStorage.setItem(MAP_KEY, snap.mapSettingsJson);
          }
        } catch {
          // ignore
        }
      }

      if (snap.savedLoginJson) {
        try {
          const parsed = JSON.parse(snap.savedLoginJson) as SavedLoginPrefs;
          if (!localStorage.getItem(LOGIN_KEY) && parsed?.serverUrl !== undefined) {
            nextLogin = { ...DEFAULT_LOGIN, ...parsed };
            localStorage.setItem(LOGIN_KEY, snap.savedLoginJson);
          }
        } catch {
          // ignore
        }
      }

      set({ config: nextCfg, mapSettings: nextMap, savedLogin: nextLogin, hydrated: true });
    } else {
      set({ hydrated: true });
    }
    void get().refreshEngineStatus();
  },

  enterDemoMode: () => {
    const state = buildDemoClockState('family_map', {});
    set({
      demoMode: true,
      demoSlots: {},
      demoVisibility: 'family_map',
  demoPowerProfile: 'balanced',
      clockState: state,
      places: DEMO_PLACES,
      adminMembers: buildDemoAdminMembers(),
      observedWifis: buildDemoObservedWifis(),
      wifiAnchors: buildDemoWifiAnchors(),
      selectedMemberId: 'd_ron',
      activeTab: 'clock',
    });
    get().showToast('已进入韦斯莱陋居演示表盘（可切活点地图或随机施法）', 'info');
  },

  exitDemoMode: () => {
    set({
      demoMode: false,
      clockState: null,
      places: [],
      adminMembers: [],
      observedWifis: [],
      selectedMemberId: null,
      activeTab: 'clock',
    });
  },

  shuffleDemoStates: () => {
    const nextSlots = randomizeDemoSlots(get().demoSlots);
    const vis = get().demoVisibility;
    set({
      demoSlots: nextSlots,
      clockState: buildDemoClockState(vis, nextSlots),
    });
    get().showToast('指针已随魔法拨动 ✨');
  },

  toggleDemoVisibility: () => {
    const nextVis: VisibilityMode =
      get().demoVisibility === 'family_map' ? 'clock_only' : 'family_map';
    set({
      demoVisibility: nextVis,
      clockState: buildDemoClockState(nextVis, get().demoSlots),
    });
    get().showToast(
      nextVis === 'family_map' ? '已施展活点地图显形（B 模式）' : '已披上隐形斗篷（C 模式）',
      'info'
    );
  },

  registerFamilyAndBind: async (serverUrl, input) => {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      get().showToast('请先填写服务器地址', 'err');
      return false;
    }
    set({ loading: true });
    try {
      const res = await apiRegisterFamily(cleanUrl, {
        familyCode: input.familyCode.trim().toLowerCase(),
        familyName: input.familyName.trim(),
        adminName: input.adminName.trim(),
        password: input.password.trim(),
        ...(input.registerCode?.trim() ? { registerCode: input.registerCode.trim() } : {}),
      });
      const cfg: ClockClientConfig = {
        serverUrl: cleanUrl,
        deviceToken: res.token,
        memberId: res.member.id,
        memberName: res.member.name,
        role: res.member.role,
        familyName: res.family.name,
        familyCode: res.family.familyCode ?? input.familyCode.trim().toLowerCase(),
        enabled: true,
        preferredTrackingMode: res.policy.trackingMode,
        lastSyncedAt: Date.now(),
      };
      saveConfig(cfg);
      get().updateSavedLogin({
        serverUrl: cleanUrl,
        familyCode: cfg.familyCode ?? '',
        secretOrCode: input.password.trim(),
        familyName: input.familyName,
        adminName: input.adminName,
        authMode: 'admin',
      });
      const engine = await nativeConfigureAndStart({
        serverUrl: cfg.serverUrl,
        deviceToken: cfg.deviceToken,
        trackingMode: res.policy.trackingMode,
        heartbeatMinutes: res.policy.heartbeatMinutes,
        minDisplacementM: res.policy.minDisplacementM,
        enabled: true,
        knownWifiBssids: res.policy.knownWifiBssids,
      });
      set({ config: cfg, demoMode: false, engineStatus: engine });
      if (Capacitor.isNativePlatform() && !engine.fineLocationGranted) {
        await nativeRequestFgLocation();
      }
      get().showToast(`已创建独立家庭「${cfg.familyName}」（${cfg.familyCode}）`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '创建家庭失败', 'err');
      return false;
    } finally {
      set({ loading: false });
    }
  },

  bootstrapAndBind: async (serverUrl, secret, familyName, adminName) => {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      get().showToast('请先填写服务器地址', 'err');
      return false;
    }
    set({ loading: true });
    try {
      const res = await apiBootstrapFamily(cleanUrl, {
        secret: secret.trim(),
        familyName: familyName.trim() || '韦斯莱家',
        adminName: adminName.trim() || '管理者',
      });
      const cfg: ClockClientConfig = {
        serverUrl: cleanUrl,
        deviceToken: res.token,
        memberId: res.member.id,
        memberName: res.member.name,
        role: res.member.role,
        familyName: res.family.name,
        familyCode: res.family.familyCode ?? 'family1',
        enabled: true,
        preferredTrackingMode: res.policy.trackingMode,
        lastSyncedAt: Date.now(),
      };
      saveConfig(cfg);
      get().updateSavedLogin({
        serverUrl: cleanUrl,
        familyCode: cfg.familyCode ?? 'family1',
        secretOrCode: secret.trim(),
        familyName,
        adminName,
        authMode: 'bootstrap',
      });
      const engine = await nativeConfigureAndStart({
        serverUrl: cfg.serverUrl,
        deviceToken: cfg.deviceToken,
        trackingMode: res.policy.trackingMode,
        heartbeatMinutes: res.policy.heartbeatMinutes,
        minDisplacementM: res.policy.minDisplacementM,
        enabled: true,
        knownWifiBssids: res.policy.knownWifiBssids,
      });
      set({ config: cfg, demoMode: false, engineStatus: engine });
      if (Capacitor.isNativePlatform() && !engine.fineLocationGranted) {
        await nativeRequestFgLocation();
      }
      get().showToast(`已创建家庭「${cfg.familyName}」并启用守候引擎`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '初始化失败', 'err');
      return false;
    } finally {
      set({ loading: false });
    }
  },

  bindAsAdmin: async (serverUrl, familyCode, password) => {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      get().showToast('请先填写服务器地址', 'err');
      return false;
    }
    set({ loading: true });
    try {
      const cleanFamilyCode = familyCode.trim().toLowerCase();
      const res = await apiAdminLogin(cleanUrl, {
        ...(cleanFamilyCode ? { familyCode: cleanFamilyCode } : {}),
        password: password.trim(),
      });
      const cfg: ClockClientConfig = {
        serverUrl: cleanUrl,
        deviceToken: res.token,
        memberId: res.member.id,
        memberName: res.member.name,
        role: res.member.role,
        familyName: res.family.name,
        familyCode: res.family.familyCode ?? (cleanFamilyCode || null),
        enabled: true,
        preferredTrackingMode: res.policy.trackingMode,
        lastSyncedAt: Date.now(),
      };
      saveConfig(cfg);
      get().updateSavedLogin({
        serverUrl: cleanUrl,
        familyCode: cfg.familyCode ?? '',
        secretOrCode: password.trim(),
        authMode: 'admin',
      });
      const engine = await nativeConfigureAndStart({
        serverUrl: cfg.serverUrl,
        deviceToken: cfg.deviceToken,
        trackingMode: res.policy.trackingMode,
        heartbeatMinutes: res.policy.heartbeatMinutes,
        minDisplacementM: res.policy.minDisplacementM,
        enabled: true,
        knownWifiBssids: res.policy.knownWifiBssids,
      });
      set({ config: cfg, demoMode: false, engineStatus: engine });
      if (Capacitor.isNativePlatform() && !engine.fineLocationGranted) {
        await nativeRequestFgLocation();
      }
      get().showToast(`欢迎回来，${cfg.memberName}`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '管理员登录失败', 'err');
      return false;
    } finally {
      set({ loading: false });
    }
  },

  bindByInvite: async (serverUrl, inviteCode) => {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      get().showToast('请先填写服务器地址', 'err');
      return false;
    }
    set({ loading: true });
    try {
      const res = await apiRedeemInvite(cleanUrl, inviteCode.trim(), Capacitor.getPlatform());
      const cfg: ClockClientConfig = {
        serverUrl: cleanUrl,
        deviceToken: res.token,
        memberId: res.member.id,
        memberName: res.member.name,
        role: res.member.role,
        familyName: res.family.name,
        familyCode: res.family.familyCode ?? null,
        enabled: true,
        preferredTrackingMode: res.policy.trackingMode,
        lastSyncedAt: Date.now(),
      };
      saveConfig(cfg);
      get().updateSavedLogin({ serverUrl: cleanUrl, secretOrCode: inviteCode.trim(), authMode: 'invite' });
      const engine = await nativeConfigureAndStart({
        serverUrl: cfg.serverUrl,
        deviceToken: cfg.deviceToken,
        trackingMode: res.policy.trackingMode,
        heartbeatMinutes: res.policy.heartbeatMinutes,
        minDisplacementM: res.policy.minDisplacementM,
        enabled: true,
        knownWifiBssids: res.policy.knownWifiBssids,
      });
      set({ config: cfg, demoMode: false, engineStatus: engine });
      if (Capacitor.isNativePlatform() && !engine.fineLocationGranted) {
        await nativeRequestFgLocation();
      }
      get().showToast(`已绑定「${cfg.familyName} · ${cfg.memberName}」`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '绑定失败', 'err');
      return false;
    } finally {
      set({ loading: false });
    }
  },

  switchAccount: async () => {
    await nativeStopTracking();
    // 保留 savedLogin 记住的服务地址与凭据，平滑退回最初登录/绑定页
    saveConfig(null);
    set({
      config: null,
      demoMode: false,
      clockState: null,
      places: [],
      adminMembers: [],
      observedWifis: [],
      wifiAnchors: [],
      engineStatus: null,
      selectedMemberId: null,
      activeTab: 'clock',
    });
    get().showToast('已返回登录页，可重新登录或切换账号', 'info');
  },

  unbind: async () => {
    await nativeStopTracking();
    saveConfig(null);
    localStorage.removeItem(LOGIN_KEY);
    void nativeSaveAppState({ savedLoginJson: '' });
    set({
      config: null,
      savedLogin: { ...DEFAULT_LOGIN },
      clockState: null,
      places: [],
      adminMembers: [],
      observedWifis: [],
      wifiAnchors: [],
      engineStatus: null,
      selectedMemberId: null,
      activeTab: 'clock',
    });
    get().showToast('已解绑并清除本机登录信息', 'info');
  },

  updateSelfProfile: async (patch) => {
    if (get().demoMode) {
      set((s) =>
        s.clockState
          ? {
              clockState: {
                ...s.clockState,
                requester: { ...s.clockState.requester, ...patch },
                members: s.clockState.members.map((m) =>
                  m.isSelf ? { ...m, ...(patch.name ? { name: patch.name } : {}), ...(patch.avatarColor ? { avatarColor: patch.avatarColor } : {}) } : m
                ),
              },
            }
          : {}
      );
      get().showToast('演示：已更新个人称呼', 'info');
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      const res = await apiUpdateSelfProfile(cfg.serverUrl, cfg.deviceToken, patch);
      const nextCfg = { ...cfg, memberName: res.member.name };
      saveConfig(nextCfg);
      set({ config: nextCfg });
      get().showToast(`称呼已更新为「${res.member.name}」`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '修改称呼失败', 'err');
      return false;
    }
  },

  refreshEngineStatus: async () => {
    set({ engineStatus: await nativeGetEngineStatus() });
  },

  refreshCurrentWifi: async () => {
    const st = await nativeRefreshCurrentWifi();
    set({ engineStatus: st });
    if (st.currentWifiConnected) {
      const label = st.currentWifiSsid || st.currentWifiBssid || '已连接（请确认已授权精确定位）';
      get().showToast(`当前 Wi-Fi：${label}`, st.currentWifiSsid || st.currentWifiBssid ? 'ok' : 'info');
    } else {
      get().showToast('当前未连接 Wi-Fi', 'info');
    }
  },

  checkAppUpdate: async (manual = false) => {
    const cfg = get().config;
    if (!cfg || get().demoMode) {
      if (manual) get().showToast('请先连接服务器后再检查更新', 'info');
      return;
    }
    const now = Date.now();
    if (!manual && now - lastUpdateCheckAt < 6 * 3600_000) return;
    lastUpdateCheckAt = now;

    set({ updateChecking: true, ...(manual ? { updateMessage: '' } : {}) });
    try {
      const info = await apiGetLatestRelease(cfg.serverUrl, manual);
      if (!info.ok || !info.versionName) {
        if (manual) get().showToast('暂时未检测到可用的发布版本', 'info');
        return;
      }
      const localSemverCode = semverToCode(get().appVersionName);
      if (info.versionCode > localSemverCode) {
        set({ updateInfo: info, updateMessage: '' });
        if (manual) get().showToast(`发现新版本 ${info.tagName}，可点击立即更新`);
      } else {
        set({ updateInfo: null });
        if (manual) get().showToast(`当前已是最新版本 v${get().appVersionName}`);
      }
    } catch (err) {
      if (manual) get().showToast(err instanceof Error ? err.message : '检查更新失败', 'err');
    } finally {
      set({ updateChecking: false });
    }
  },

  startAppUpdate: async () => {
    const cfg = get().config;
    const info = get().updateInfo;
    if (!cfg || !info) return;
    const proxyUrl = info.proxyDownloadUrl.startsWith('http')
      ? info.proxyDownloadUrl
      : `${cfg.serverUrl.replace(/\/+$/, '')}${info.proxyDownloadUrl}`;
    set({ updateDownloading: true, updateProgress: 0, updateMessage: '正在连接下载…' });
    try {
      const res = await nativeDownloadAndInstallUpdate({
        downloadUrl: proxyUrl,
        fallbackUrl: info.githubDownloadUrl ?? undefined,
        versionName: info.versionName,
        onProgress: (percent) => set({ updateProgress: percent }),
      });
      set({ updateMessage: res.message });
      get().showToast(res.message, res.ok ? 'ok' : 'err');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '下载更新失败';
      set({ updateMessage: msg });
      get().showToast(msg, 'err');
    } finally {
      set({ updateDownloading: false });
    }
  },

  dismissAppUpdate: () => set({ updateInfo: null, updateProgress: 0, updateMessage: '' }),

  refreshState: async (silent = false, scope = 'all') => {
    const cfg = get().config;
    if (!cfg || get().demoMode) return;
    if (!silent) set({ loading: true });
    try {
      // 按需加载：首页静默轮询仅发 1 个轻量 /api/clock/state 请求，大幅降耗
      const cs = await apiGetClockState(cfg.serverUrl, cfg.deviceToken);
      set({ clockState: cs });

      if (Capacitor.isNativePlatform()) {
        const sig = buildPolicySignature(cfg.serverUrl, cfg.deviceToken, cfg.enabled, cs.policy);
        if (sig !== lastNativePolicySig) {
          lastNativePolicySig = sig;
          const engine = await nativeConfigureAndStart({
            serverUrl: cfg.serverUrl,
            deviceToken: cfg.deviceToken,
            trackingMode: cs.policy.trackingMode,
            heartbeatMinutes: cs.policy.heartbeatMinutes,
            minDisplacementM: cs.policy.minDisplacementM,
            enabled: cfg.enabled,
            knownWifiBssids: cs.policy.knownWifiBssids,
            knownWifiSsids: cs.policy.knownWifiSsids ?? [],
          });
          set({ engineStatus: engine });
        }
      }

      if (scope === 'all' || scope === 'places' || scope === 'admin') {
        const [pl, wfRes] = await Promise.all([
          apiListPlaces(cfg.serverUrl, cfg.deviceToken),
          scope === 'all' || scope === 'admin'
            ? apiGetWifiDiscovery(cfg.serverUrl, cfg.deviceToken).catch(() => null)
            : Promise.resolve(null),
        ]);
        const bindableMap = new Map((wfRes?.places ?? []).map((p) => [p.id, p.canBind]));
        const mergedPlaces = pl.places.map((p) => ({
          ...p,
          canBind: bindableMap.has(p.id)
            ? bindableMap.get(p.id)
            : cs.requester.role === 'admin' || p.ownerMemberId === cs.requester.id,
        }));
        set({
          places: mergedPlaces,
          ...(wfRes
            ? {
                observedWifis: wfRes.observed,
                wifiAnchors: wfRes.anchors ?? [],
              }
            : {}),
        });
      }

      if ((scope === 'all' || scope === 'admin') && cs.requester.role === 'admin') {
        const memRes = await apiAdminListMembers(cfg.serverUrl, cfg.deviceToken);
        set({ adminMembers: memRes.members });
      }
    } catch (err) {
      if (!silent) get().showToast(err instanceof Error ? err.message : '同步失败', 'err');
    } finally {
      if (!silent) set({ loading: false });
    }
  },

  triggerReportNow: async () => {
    if (get().demoMode) {
      get().shuffleDemoStates();
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    set({ loading: true });
    try {
      let loc: { lonWgs84?: number; latWgs84?: number; accuracyM?: number } | undefined;
      if (Capacitor.isNativePlatform()) {
        const st = await nativeTriggerReportNow();
        set({ engineStatus: st });
        get().showToast(st.message || '已触发原生上报', st.sent ? 'ok' : 'info');
      } else {
        try {
          const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 5000 });
          loc = {
            lonWgs84: pos.coords.longitude,
            latWgs84: pos.coords.latitude,
            accuracyM: pos.coords.accuracy,
          };
        } catch {
          // 仅发送心跳
        }
        await apiReportTelemetry(cfg.serverUrl, cfg.deviceToken, {
          ...loc,
          signalSource: loc ? 'web_network' : 'web_heartbeat',
          runtimeMode: 'web_manual',
        });
        get().showToast('已上报最新状态');
      }
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '上报失败', 'err');
    } finally {
      set({ loading: false });
    }
  },

  switchMyTrackingMode: async (mode) => {
    if (get().demoMode) {
      get().showToast(mode === 'mode_a' ? '演示：已切换至 A 常驻守候' : '演示：已切换至 B 隐形被动', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiUpdateSelfControls(cfg.serverUrl, cfg.deviceToken, { trackingMode: mode });
      const nextCfg = { ...cfg, preferredTrackingMode: mode };
      saveConfig(nextCfg);
      const st = await nativeSetTrackingMode(mode);
      set({ config: nextCfg, engineStatus: st });
      get().showToast(mode === 'mode_a' ? '已切换至 A · 静默守候咒' : '已切换至 B · 隐形被动节能');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '切换失败', 'err');
    }
  },

  switchPowerProfile: async (profile) => {
    if (get().demoMode) {
      set({ demoPowerProfile: profile });
      get().showToast(
        profile === 'ultra'
          ? '演示：已切换至超级省电档'
          : profile === 'balanced'
          ? '演示：已切换至均衡省电档'
          : '演示：已切换至灵敏响应档',
        'info'
      );
      return;
    }
    try {
      const st = await nativeSetPowerProfile(profile);
      set({ engineStatus: st });
      get().showToast(
        profile === 'ultra'
          ? '已开启超级省电（合并 Doze 唤醒窗）'
          : profile === 'balanced'
          ? '已切换至均衡模式'
          : '已切换至灵敏模式'
      );
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '切换节能档位失败', 'err');
    }
  },

  toggleSharePaused: async () => {
    if (get().demoMode) {
      get().showToast('演示模式下不支持暂停共享', 'info');
      return;
    }
    const cfg = get().config;
    const cur = get().clockState?.requester.sharePaused ?? false;
    if (!cfg) return;
    try {
      await apiUpdateSelfControls(cfg.serverUrl, cfg.deviceToken, { sharePaused: !cur });
      get().showToast(!cur ? '已暂停位置共享' : '已恢复位置共享', 'info');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '操作失败', 'err');
    }
  },

  savePlace: async (input) => {
    const payload = { ...buildPlacePayload(input), bindWifi: input.bindWifi };
    if (get().demoMode) {
      const nextPlace: ClockPlaceItem = {
        id: `demo_${Date.now()}`,
        ownerMemberId: payload.scope === 'family' ? null : 'd_molly',
        slotCode: payload.slotCode,
        name: payload.name,
        geometryType: payload.geometryType,
        centerLonWgs84: payload.centerLonWgs84,
        centerLatWgs84: payload.centerLatWgs84,
        radiusM: payload.radiusM,
        polygonWgs84: payload.polygonWgs84 ?? null,
      };
      set((s) => ({ places: [nextPlace, ...s.places] }));
      get().showToast(`演示：已添加围栏「${payload.name}」`);
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      const res = await apiCreatePlace(cfg.serverUrl, cfg.deviceToken, payload);
      const tips: string[] = [
        payload.geometryType === 'polygon'
          ? `已保存「${payload.name}」多边形围栏`
          : `已保存「${payload.name}」圆形围栏`,
      ];
      if (res.boundWifi) tips.push('已绑定当前 Wi-Fi');
      if ((res.recomputedCount ?? 0) > 0) tips.push('表盘状态已自动更新');
      get().showToast(tips.join(' · '));
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '保存围栏失败', 'err');
      return false;
    }
  },

  deletePlace: async (placeId) => {
    if (get().demoMode) {
      set((s) => ({ places: s.places.filter((p) => p.id !== placeId) }));
      get().showToast('演示：已移除围栏', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiDeletePlace(cfg.serverUrl, cfg.deviceToken, placeId);
      await get().refreshState(true);
      get().showToast('已删除围栏', 'info');
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '删除失败', 'err');
    }
  },

  adminToggleVisibilityMode: async (mode) => {
    if (get().demoMode) {
      get().toggleDemoVisibility();
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminSetFamilyMode(cfg.serverUrl, cfg.deviceToken, { visibilityMode: mode });
      get().showToast(mode === 'family_map' ? '已切换至 B · 活点地图互看' : '已切换至 C · 隐形斗篷表盘');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '切换失败', 'err');
    }
  },

  adminUpdateRules: async (patch) => {
    if (get().demoMode) {
      set((s) =>
        s.clockState
          ? { clockState: { ...s.clockState, family: { ...s.clockState.family, ...patch } } }
          : {}
      );
      get().showToast('演示：规则已更新', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminSetFamilyMode(cfg.serverUrl, cfg.deviceToken, patch);
      get().showToast('规则已保存并即时重算状态');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '保存规则失败', 'err');
    }
  },

  adminUpdateFamilyCredentials: async (patch) => {
    if (get().demoMode) {
      get().showToast('演示：已更新家庭号/密码设置', 'info');
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      const res = await apiAdminUpdateFamilyCredentials(cfg.serverUrl, cfg.deviceToken, patch);
      const nextCode = res.family.familyCode ?? cfg.familyCode ?? null;
      const nextCfg = { ...cfg, familyCode: nextCode };
      saveConfig(nextCfg);
      set({ config: nextCfg });
      if (nextCode) {
        get().updateSavedLogin({ familyCode: nextCode });
      }
      get().showToast('已更新本家庭账号与密码');
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '更新账号设置失败', 'err');
      return false;
    }
  },

  adminCreateSlot: async (code, label, color) => {
    const cleanCode = code.trim().toLowerCase();
    const cleanLabel = label.trim();
    if (!cleanCode || !cleanLabel) {
      get().showToast('请填写槽位代码与中文名称', 'err');
      return false;
    }
    if (get().demoMode) {
      set((s) =>
        s.clockState
          ? {
              clockState: {
                ...s.clockState,
                slots: [
                  ...s.clockState.slots,
                  {
                    id: `ds_${Date.now()}`,
                    code: cleanCode,
                    label: cleanLabel,
                    color,
                    icon: 'sparkles',
                    sortOrder: s.clockState.slots.length,
                    isSystem: false,
                  },
                ],
              },
            }
          : {}
      );
      get().showToast(`演示：已新增槽位「${cleanLabel}」`, 'info');
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      await apiAdminCreateSlot(cfg.serverUrl, cfg.deviceToken, { code: cleanCode, label: cleanLabel, color });
      get().showToast(`已新增槽位「${cleanLabel}」`);
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '新增槽位失败', 'err');
      return false;
    }
  },

  adminDeleteSlot: async (slotId) => {
    if (get().demoMode) {
      set((s) =>
        s.clockState
          ? { clockState: { ...s.clockState, slots: s.clockState.slots.filter((x) => x.id !== slotId) } }
          : {}
      );
      get().showToast('演示：已删除槽位', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminDeleteSlot(cfg.serverUrl, cfg.deviceToken, slotId);
      get().showToast('已删除槽位并重算状态', 'info');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '删除槽位失败', 'err');
    }
  },

  adminBindWifiToPlace: async (placeId, wifi) => {
    if (!placeId) {
      get().showToast('请先选择一个目标地点', 'err');
      return false;
    }
    if (get().demoMode) {
      get().showToast('演示：已绑定当前 Wi-Fi 到目标地点', 'info');
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      const matchMode = wifi.matchMode ?? (wifi.bssid ? 'bssid' : 'ssid');
      await apiClaimMemberWifi(cfg.serverUrl, cfg.deviceToken, {
        placeId,
        bssid: wifi.bssid ?? '',
        ssid: wifi.ssid ?? null,
        matchMode,
      });
      get().showToast('已绑定 Wi-Fi 锚点并自动更新状态');
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '绑定 Wi-Fi 失败', 'err');
      return false;
    }
  },

  adminSwitchMemberMode: async (memberId, mode) => {
    if (get().demoMode) {
      set((s) => ({
        adminMembers: s.adminMembers.map((m) => (m.id === memberId ? { ...m, trackingMode: mode } : m)),
      }));
      get().showToast('演示：已更新成员保活模式', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminPatchMember(cfg.serverUrl, cfg.deviceToken, memberId, { trackingMode: mode });
      get().showToast('已下发保活策略（下次上报热切换）');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '操作失败', 'err');
    }
  },

  adminSwitchMemberVisibility: async (memberId, mode) => {
    if (get().demoMode) {
      set((s) => ({
        adminMembers: s.adminMembers.map((m) =>
          m.id === memberId ? { ...m, mapVisibilityOverride: mode } : m
        ),
      }));
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminPatchMember(cfg.serverUrl, cfg.deviceToken, memberId, { mapVisibilityOverride: mode });
      get().showToast('已更新成员地图可见性');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '操作失败', 'err');
    }
  },

  adminAddMember: async (name, color) => {
    if (!name.trim()) return;
    if (get().demoMode) {
      set((s) => ({
        adminMembers: [
          ...s.adminMembers,
          {
            id: `dm_${Date.now()}`,
            name: name.trim(),
            role: 'member',
            avatarColor: color,
            trackingMode: 'inherit',
            mapVisibilityOverride: 'inherit',
            sharePaused: false,
            hasBoundDevice: false,
            deviceName: null,
            runtimeMode: null,
            batteryLevel: null,
            lastSeenAt: null,
          },
        ],
      }));
      get().showToast(`演示：已添加「${name.trim()}」`, 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminCreateMember(cfg.serverUrl, cfg.deviceToken, name.trim(), color);
      get().showToast('已添加家庭成员');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '添加失败', 'err');
    }
  },

  adminUpdateMemberProfile: async (memberId, patch) => {
    if (get().demoMode) {
      set((s) => ({
        adminMembers: s.adminMembers.map((m) =>
          m.id === memberId
            ? {
                ...m,
                ...(patch.name ? { name: patch.name } : {}),
                ...(patch.avatarColor ? { avatarColor: patch.avatarColor } : {}),
                ...(patch.role ? { role: patch.role } : {}),
                ...(patch.unbindDevice ? { hasBoundDevice: false, deviceName: null } : {}),
              }
            : m
        ),
        clockState: s.clockState
          ? {
              ...s.clockState,
              members: s.clockState.members.map((m) =>
                m.id === memberId
                  ? {
                      ...m,
                      ...(patch.name ? { name: patch.name } : {}),
                      ...(patch.avatarColor ? { avatarColor: patch.avatarColor } : {}),
                    }
                  : m
              ),
            }
          : null,
      }));
      get().showToast('演示：已保存成员资料', 'info');
      return true;
    }
    const cfg = get().config;
    if (!cfg) return false;
    try {
      const res = await apiAdminPatchMember(cfg.serverUrl, cfg.deviceToken, memberId, patch);
      if (memberId === cfg.memberId && res.member?.name) {
        const nextCfg = { ...cfg, memberName: res.member.name, role: res.member.role };
        saveConfig(nextCfg);
        set({ config: nextCfg });
      }
      get().showToast(patch.unbindDevice ? '已解绑该成员旧设备' : '已保存成员资料');
      await get().refreshState(true);
      return true;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '更新成员失败', 'err');
      return false;
    }
  },

  adminDeleteMember: async (memberId) => {
    if (get().demoMode) {
      set((s) => ({
        adminMembers: s.adminMembers.filter((m) => m.id !== memberId),
        clockState: s.clockState
          ? { ...s.clockState, members: s.clockState.members.filter((m) => m.id !== memberId) }
          : null,
      }));
      get().showToast('演示：已删除成员', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiAdminDeleteMember(cfg.serverUrl, cfg.deviceToken, memberId);
      get().showToast('已删除该成员', 'info');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '删除成员失败', 'err');
    }
  },

  adminDeleteWifiAnchor: async (anchorId) => {
    if (get().demoMode) {
      set((s) => ({ wifiAnchors: s.wifiAnchors.filter((w) => w.id !== anchorId) }));
      get().showToast('演示：已解绑 Wi-Fi 锚点', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiDeleteMemberWifiAnchor(cfg.serverUrl, cfg.deviceToken, anchorId);
      get().showToast('已解绑 Wi-Fi 锚点并重算状态', 'info');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '解绑失败', 'err');
    }
  },

  adminGenerateInvite: async (memberId) => {
    if (get().demoMode) return 'H9P7K2';
    const cfg = get().config;
    if (!cfg) return null;
    try {
      const res = await apiAdminCreateInvite(cfg.serverUrl, cfg.deviceToken, memberId);
      return res.inviteCode;
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '生成邀请码失败', 'err');
      return null;
    }
  },

  adminClaimWifi: async (item, placeId, matchMode) => {
    if (get().demoMode) {
      set((s) => ({ observedWifis: s.observedWifis.filter((w) => w.id !== item.id) }));
      get().showToast('演示：已认领 Wi-Fi 省电锚点', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      const realBssid = item.bssid && !item.bssid.startsWith('ssid:') ? item.bssid : null;
      const effectiveMode = matchMode === 'bssid' && !realBssid ? 'ssid' : matchMode;
      await apiClaimMemberWifi(cfg.serverUrl, cfg.deviceToken, {
        placeId,
        bssid: realBssid,
        ssid: item.ssid,
        matchMode: effectiveMode,
      });
      get().showToast('已绑定 Wi-Fi 省电锚点并立即重算');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '认领失败', 'err');
    }
  },

  adminIgnoreWifi: async (item) => {
    if (get().demoMode) {
      set((s) => ({ observedWifis: s.observedWifis.filter((w) => w.id !== item.id) }));
      get().showToast('演示：已忽略该 Wi-Fi', 'info');
      return;
    }
    const cfg = get().config;
    if (!cfg) return;
    try {
      await apiIgnoreMemberObservedWifi(cfg.serverUrl, cfg.deviceToken, item.id);
      get().showToast('已忽略该 Wi-Fi', 'info');
      await get().refreshState(true);
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '忽略失败', 'err');
    }
  },
}));
