import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  MapPin,
  PenTool,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wifi,
} from 'lucide-react';
import {
  apiRequest,
  clearStoredSession,
  getStoredBaseUrl,
  getStoredToken,
  setStoredSession,
} from './api';
import studyBgDesktopJpg from './assets/art/study-bg-desktop.jpg';
import studyBgDesktopWebp from './assets/art/study-bg-desktop.webp';
import waxSealPng from './assets/art/wax-seal.png';
import waxSealWebp from './assets/art/wax-seal.webp';
import { FamilyMap } from './components/FamilyMap';
import { WeasleyDial } from './components/WeasleyDial';
import type {
  ClockSlot,
  ClockStateResponse,
  FamilyInfo,
  LocationLogItem,
  MemberAdmin,
  ObservedWifiItem,
  PlaceItem,
  WifiAnchorItem,
} from './types';

type AdminTab = 'overview' | 'members' | 'places' | 'rules' | 'logs';

function formatTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const diffMin = Math.round((Date.now() - ts) / 60_000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  if (diffMin < 1440) return `${Math.round(diffMin / 60)} 小时前`;
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

function buildDemoData() {
  const now = Date.now();
  const slots: ClockSlot[] = [
    { id: 's1', code: 'home', label: '家', color: '#1b4d3e', icon: 'home', sortOrder: 0, isSystem: false },
    { id: 's_dorm', code: 'dorm', label: '宿舍', color: '#2a6b63', icon: 'dorm', sortOrder: 1, isSystem: false },
    { id: 's2', code: 'school', label: '学校', color: '#233d63', icon: 'school', sortOrder: 2, isSystem: false },
    { id: 's3', code: 'work', label: '工作', color: '#9c6e1d', icon: 'briefcase', sortOrder: 3, isSystem: false },
    { id: 's4', code: 'transit', label: '在路上', color: '#9b2d22', icon: 'navigation', sortOrder: 4, isSystem: true },
    { id: 's5', code: 'outing', label: '出去玩', color: '#2a7b5c', icon: 'sparkles', sortOrder: 5, isSystem: true },
    { id: 's6', code: 'travel', label: '远行', color: '#5b3b7d', icon: 'plane', sortOrder: 6, isSystem: true },
    { id: 's7', code: 'offline', label: '休眠', color: '#6b665d', icon: 'moon', sortOrder: 7, isSystem: true },
  ];
  const family: FamilyInfo = {
    id: 'demo',
    name: '韦斯莱陋居（演示）',
    visibilityMode: 'family_map',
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
  };
  const places: PlaceItem[] = [
    { id: 'p1', ownerMemberId: null, slotCode: 'home', name: '陋居', geometryType: 'circle', centerLonWgs84: 113.3065, centerLatWgs84: 23.1095, radiusM: 220, polygonWgs84: null, priority: 10 },
    {
      id: 'p2',
      ownerMemberId: null,
      slotCode: 'school',
      name: '霍格沃茨校区',
      geometryType: 'polygon',
      centerLonWgs84: 113.372,
      centerLatWgs84: 23.048,
      radiusM: 480,
      polygonWgs84: [[[[113.364, 23.042], [113.381, 23.043], [113.382, 23.055], [113.365, 23.054], [113.364, 23.042]]]],
      priority: 15,
    },
  ];
  const members: MemberAdmin[] = [
    { id: 'm1', name: '莫丽', role: 'admin', avatarColor: '#1b4d3e', trackingMode: 'mode_a', mapVisibilityOverride: 'inherit', sharePaused: false, hasBoundDevice: true, deviceName: 'Xiaomi 15', runtimeMode: 'mode_a', batteryLevel: 95, isCharging: true, lastConfigVersion: 1, lastSeenAt: now - 60_000 },
    { id: 'm2', name: '亚瑟', role: 'member', avatarColor: '#9c6e1d', trackingMode: 'mode_a', mapVisibilityOverride: 'inherit', sharePaused: false, hasBoundDevice: true, deviceName: 'HUAWEI Pura 70', runtimeMode: 'mode_a', batteryLevel: 78, isCharging: false, lastConfigVersion: 1, lastSeenAt: now - 240_000 },
    { id: 'm3', name: '罗恩', role: 'member', avatarColor: '#9b2d22', trackingMode: 'mode_b', mapVisibilityOverride: 'inherit', sharePaused: false, hasBoundDevice: true, deviceName: 'OPPO Find X8', runtimeMode: 'mode_b', batteryLevel: 63, isCharging: false, lastConfigVersion: 1, lastSeenAt: now - 480_000 },
    { id: 'm4', name: '金妮', role: 'member', avatarColor: '#233d63', trackingMode: 'mode_a', mapVisibilityOverride: 'inherit', sharePaused: false, hasBoundDevice: true, deviceName: 'vivo X200', runtimeMode: 'mode_a', batteryLevel: 88, isCharging: false, lastConfigVersion: 1, lastSeenAt: now - 180_000 },
  ];
  const clockState: ClockStateResponse = {
    serverTime: now,
    family,
    slots,
    members: [
      { id: 'm1', name: '莫丽', role: 'admin', avatarColor: '#1b4d3e', isSelf: true, slotCode: 'home', lastKnownSlotCode: 'home', isStaleOffline: false, sharePaused: false, statusNote: '在陋居（Wi-Fi 锚点）', reportedAt: now - 60_000, batteryLevel: 95, isCharging: true, canSeeMap: true, lonWgs84: 113.3065, latWgs84: 23.1095, wifiSsid: 'The-Burrow-5G', runtimeMode: 'mode_a' },
      { id: 'm2', name: '亚瑟', role: 'member', avatarColor: '#9c6e1d', isSelf: false, slotCode: 'work', lastKnownSlotCode: 'work', isStaleOffline: false, sharePaused: false, statusNote: '在魔法部', reportedAt: now - 240_000, batteryLevel: 78, isCharging: false, canSeeMap: true, lonWgs84: 113.3248, latWgs84: 23.1238, wifiSsid: 'Ministry-Guest', runtimeMode: 'mode_a' },
      { id: 'm3', name: '罗恩', role: 'member', avatarColor: '#9b2d22', isSelf: false, slotCode: 'transit', lastKnownSlotCode: 'transit', isStaleOffline: false, sharePaused: false, statusNote: '骑扫帚赶路中', reportedAt: now - 480_000, batteryLevel: 63, isCharging: false, canSeeMap: true, lonWgs84: 113.341, latWgs84: 23.088, runtimeMode: 'mode_b' },
      { id: 'm4', name: '金妮', role: 'member', avatarColor: '#233d63', isSelf: false, slotCode: 'school', lastKnownSlotCode: 'school', isStaleOffline: false, sharePaused: false, statusNote: '在霍格沃茨校区', reportedAt: now - 180_000, batteryLevel: 88, isCharging: false, canSeeMap: true, lonWgs84: 113.3725, latWgs84: 23.0485, runtimeMode: 'mode_a' },
    ],
  };
  const observed: ObservedWifiItem[] = [
    { id: 'ow1', memberId: 'm4', bssid: 'c8:3a:35:89:1f:2a', ssid: 'Hogwarts-Library-5G', suggestedPlaceId: 'p2', lastLonWgs84: 113.372, lastLatWgs84: 23.048, hitCount: 3, samePlaceHitCount: 1, lastSeenAt: now - 600_000 },
  ];
  const anchors: WifiAnchorItem[] = [
    { id: 'wa1', placeId: 'p1', bssid: 'aa:bb:cc:11:22:33', ssid: 'The-Burrow-5G', matchMode: 'bssid', source: 'auto_learned', note: null, createdAt: now - 3_600_000 },
  ];
  return { slots, family, places, members, clockState, observed, anchors };
}

export function App() {
  const [token, setToken] = useState(getStoredToken);
  const [demoMode, setDemoMode] = useState(false);
  const [baseUrlInput, setBaseUrlInput] = useState(getStoredBaseUrl);
  const [familyCodeInput, setFamilyCodeInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [registerCodeInput, setRegisterCodeInput] = useState('');
  const [familyNameInput, setFamilyNameInput] = useState('韦斯莱家');
  const [adminNameInput, setAdminNameInput] = useState('管理者');
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'bootstrap'>('login');
  const [credFamilyCode, setCredFamilyCode] = useState('');
  const [credNewPassword, setCredNewPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [loading, setLoading] = useState(false);

  const [clockState, setClockState] = useState<ClockStateResponse | null>(null);
  const [family, setFamily] = useState<FamilyInfo | null>(null);
  const [members, setMembers] = useState<MemberAdmin[]>([]);
  const [slots, setSlots] = useState<ClockSlot[]>([]);
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [anchors, setAnchors] = useState<WifiAnchorItem[]>([]);
  const [observed, setObserved] = useState<ObservedWifiItem[]>([]);
  const [logs, setLogs] = useState<LocationLogItem[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [focusCoord, setFocusCoord] = useState<[number, number] | null>(null);

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberColor, setNewMemberColor] = useState('#233d63');
  const [latestInvite, setLatestInvite] = useState<{ memberName: string; code: string } | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberColor, setEditMemberColor] = useState('#1b4d3e');
  const [editMemberRole, setEditMemberRole] = useState<'admin' | 'member'>('member');
  const [manualWifiMode, setManualWifiMode] = useState<'ssid' | 'bssid'>('ssid');
  const [manualWifiVal, setManualWifiVal] = useState('');
  const [manualWifiPlaceId, setManualWifiPlaceId] = useState('');

  const [pickPlaceMode, setPickPlaceMode] = useState(false);
  const [drawPolyMode, setDrawPolyMode] = useState(false);
  const [drawnPolygon, setDrawnPolygon] = useState<[number, number][][][] | null>(null);
  const [newPlaceName, setNewPlaceName] = useState('');
  const [newPlaceSlot, setNewPlaceSlot] = useState('home');
  const [newPlaceLon, setNewPlaceLon] = useState('113.314');
  const [newPlaceLat, setNewPlaceLat] = useState('23.112');
  const [newPlaceRadius, setNewPlaceRadius] = useState('180');
  const [newPlaceOwner, setNewPlaceOwner] = useState('');

  const [newSlotCode, setNewSlotCode] = useState('');
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotColor, setNewSlotColor] = useState('#2a7b5c');
  const [claimTargets, setClaimTargets] = useState<Record<string, string>>({});
  const [logMemberFilter, setLogMemberFilter] = useState('');

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const enterDemo = () => {
    const d = buildDemoData();
    setDemoMode(true);
    setClockState(d.clockState);
    setFamily(d.family);
    setMembers(d.members);
    setSlots(d.slots);
    setPlaces(d.places);
    setObserved(d.observed);
    setAnchors(d.anchors);
    setLogs([]);
    setSelectedMemberId('m3');
    notify('已进入韦斯莱陋居演示管理台');
  };

  const loadAll = useCallback(async () => {
    if (!token || demoMode) return;
    setLoading(true);
    try {
      const [cs, fam, mem, sl, pl, wf, lg] = await Promise.all([
        apiRequest<ClockStateResponse>('/api/clock/state'),
        apiRequest<{ family: FamilyInfo }>('/api/admin/family'),
        apiRequest<{ members: MemberAdmin[] }>('/api/admin/members'),
        apiRequest<{ slots: ClockSlot[] }>('/api/admin/slots'),
        apiRequest<{ places: PlaceItem[] }>('/api/admin/places'),
        apiRequest<{ anchors: WifiAnchorItem[]; observed: ObservedWifiItem[] }>('/api/admin/wifi-anchors'),
        apiRequest<{ logs: LocationLogItem[] }>(
          `/api/admin/logs?limit=120${logMemberFilter ? `&memberId=${encodeURIComponent(logMemberFilter)}` : ''}`
        ),
      ]);
      setClockState(cs);
      setFamily(fam.family);
      setCredFamilyCode(fam.family.familyCode ?? '');
      setMembers(mem.members);
      setSlots(sl.slots);
      setPlaces(pl.places);
      setAnchors(wf.anchors);
      setObserved(wf.observed);
      setLogs(lg.logs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加载失败';
      notify(msg, 'err');
      if (msg.includes('401') || msg.includes('令牌无效')) {
        clearStoredSession();
        setToken('');
      }
    } finally {
      setLoading(false);
    }
  }, [token, demoMode, logMemberFilter, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint =
        authMode === 'register'
          ? '/api/families/register'
          : authMode === 'bootstrap'
          ? '/api/setup/bootstrap'
          : '/api/auth/admin-login';
      const bodyObj =
        authMode === 'register'
          ? {
              familyCode: familyCodeInput.trim().toLowerCase(),
              familyName: familyNameInput.trim(),
              adminName: adminNameInput.trim(),
              password: secretInput.trim(),
              ...(registerCodeInput.trim() ? { registerCode: registerCodeInput.trim() } : {}),
            }
          : authMode === 'bootstrap'
          ? { secret: secretInput, familyName: familyNameInput, adminName: adminNameInput }
          : {
              ...(familyCodeInput.trim() ? { familyCode: familyCodeInput.trim().toLowerCase() } : {}),
              password: secretInput.trim(),
            };
      const data = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        baseUrl: baseUrlInput,
        token: '',
        bodyObj,
      });
      setStoredSession(baseUrlInput, data.token);
      setDemoMode(false);
      setToken(data.token);
      notify(authMode === 'register' ? '已创建独立家庭' : authMode === 'bootstrap' ? '家庭时钟已启封' : '管理员登录成功');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '认证失败';
      setAuthError(msg);
      if (msg.includes('尚未初始化') || msg.includes('尚未创建任何家庭')) setAuthMode('register');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePatchFamily = async (patch: Partial<FamilyInfo>) => {
    if (demoMode && family) {
      setFamily({ ...family, ...patch });
      notify('演示：策略已更新');
      return;
    }
    try {
      const res = await apiRequest<{ family: FamilyInfo }>('/api/admin/family', { method: 'PATCH', bodyObj: patch });
      setFamily(res.family);
      notify('家庭策略已更新，手机将在下次心跳热切换');
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '更新失败', 'err');
    }
  };

  const handleAddPlace = async () => {
    if (!newPlaceName.trim()) {
      notify('请先填写地点名称', 'err');
      return;
    }
    if (demoMode) {
      setPlaces((prev) => [
        {
          id: `dp_${Date.now()}`,
          ownerMemberId: newPlaceOwner || null,
          slotCode: newPlaceSlot,
          name: newPlaceName.trim(),
          geometryType: drawnPolygon ? 'polygon' : 'circle',
          centerLonWgs84: Number(newPlaceLon),
          centerLatWgs84: Number(newPlaceLat),
          radiusM: Number(newPlaceRadius),
          polygonWgs84: drawnPolygon,
          priority: 10,
        },
        ...prev,
      ]);
      setNewPlaceName('');
      setDrawnPolygon(null);
      setDrawPolyMode(false);
      notify('演示：已添加魔法围栏');
      return;
    }
    try {
      await apiRequest('/api/admin/places', {
        method: 'POST',
        bodyObj: {
          name: newPlaceName.trim(),
          slotCode: newPlaceSlot,
          geometryType: drawnPolygon ? 'polygon' : 'circle',
          centerLonWgs84: Number(newPlaceLon),
          centerLatWgs84: Number(newPlaceLat),
          radiusM: Number(newPlaceRadius),
          polygonWgs84: drawnPolygon,
          ownerMemberId: newPlaceOwner || null,
        },
      });
      setNewPlaceName('');
      setDrawnPolygon(null);
      setPickPlaceMode(false);
      setDrawPolyMode(false);
      notify('魔法围栏已保存至 D1');
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败', 'err');
    }
  };

  const handleImportGeoJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const geojson = JSON.parse(await file.text());
      if (demoMode) {
        notify('演示模式不支持批量写入 D1，请登录真实后端后导入');
        return;
      }
      const res = await apiRequest<{ importedCount: number }>('/api/admin/places/import-geojson', {
        method: 'POST',
        bodyObj: { geojson, defaultSlotCode: newPlaceSlot, defaultRadiusM: 180 },
      });
      notify(`成功导入 ${res.importedCount} 个地理围栏`);
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '导入 GeoJSON 失败', 'err');
    } finally {
      e.target.value = '';
    }
  };

  if (!token && !demoMode) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-4 bg-[#14100d]">
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#14100d]">
          <picture className="w-full h-full block">
            <source srcSet={studyBgDesktopWebp} type="image/webp" />
            <img
              src={studyBgDesktopJpg}
              alt=""
              draggable={false}
              decoding="async"
              className="w-full h-full object-cover object-center opacity-90"
            />
          </picture>
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(215, 168, 82, 0.1) 0%, rgba(18, 13, 9, 0.45) 55%, rgba(10, 7, 5, 0.8) 100%)',
            }}
          />
        </div>
        <div className="relative z-10 w-full max-w-md space-y-4">
          <form onSubmit={handleAuthSubmit} className="brass-card rounded-3xl p-8 space-y-5 hp-sans">
            <div className="text-center space-y-2">
              <picture className="block w-20 h-20 mx-auto">
                <source srcSet={waxSealWebp} type="image/webp" />
                <img
                  src={waxSealPng}
                  alt="火漆封印"
                  draggable={false}
                  className="w-full h-full object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.5)]"
                />
              </picture>
              <h1 className="text-2xl font-bold text-[#291d14] pt-1" style={{ fontFamily: '"Songti SC", Georgia, serif' }}>
                韦斯莱家庭魔法时钟
              </h1>
              <p className="text-xs text-[#6d5741]">霍格沃茨管理员封印台 · Cloudflare Workers + D1</p>
            </div>

            <div className="flex rounded-full bg-[#291d14]/10 p-1 text-xs font-bold">
              <button type="button" onClick={() => setAuthMode('login')} className={`flex-1 py-1.5 rounded-full transition ${authMode === 'login' ? 'hp-emerald-btn' : 'text-[#6d5741]'}`}>管理员登录</button>
              <button type="button" onClick={() => setAuthMode('register')} className={`flex-1 py-1.5 rounded-full transition ${authMode === 'register' ? 'hp-emerald-btn' : 'text-[#6d5741]'}`}>创建家庭</button>
              <button type="button" onClick={() => setAuthMode('bootstrap')} className={`flex-1 py-1.5 rounded-full transition ${authMode === 'bootstrap' ? 'hp-emerald-btn' : 'text-[#6d5741]'}`}>自建初始化</button>
            </div>

            <div className="space-y-3 text-sm">
              <input value={baseUrlInput} onChange={(e) => setBaseUrlInput(e.target.value)} placeholder="后端地址（同源部署留空即可）" className="w-full rounded-xl bg-white/80 px-3.5 py-2.5 text-[#291d14] outline-none" />
              {authMode === 'login' && (
                <input value={familyCodeInput} onChange={(e) => setFamilyCodeInput(e.target.value)} placeholder="家庭号（如 lin2026，老家庭默认 family1）" className="w-full rounded-xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none" />
              )}
              {(authMode === 'register' || authMode === 'bootstrap') && (
                <>
                  {authMode === 'register' && (
                    <input required value={familyCodeInput} onChange={(e) => setFamilyCodeInput(e.target.value)} placeholder="设置家庭号（3-32位字母/数字，如 lin2026）" className="w-full rounded-xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none" />
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <input value={familyNameInput} onChange={(e) => setFamilyNameInput(e.target.value)} placeholder="家庭名称" className="rounded-xl bg-white/80 px-3 py-2 text-[#291d14] outline-none" />
                    <input value={adminNameInput} onChange={(e) => setAdminNameInput(e.target.value)} placeholder="你的称呼" className="rounded-xl bg-white/80 px-3 py-2 text-[#291d14] outline-none" />
                  </div>
                </>
              )}
              <input
                type="password"
                required
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder={
                  authMode === 'register'
                    ? '设置独立管理员密码（至少 6 位）'
                    : authMode === 'bootstrap'
                    ? 'ADMIN_SECRET 管理员密钥'
                    : '家庭管理员密码（老家庭可填原密钥）'
                }
                className="w-full rounded-xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none"
              />
              {authMode === 'register' && (
                <input value={registerCodeInput} onChange={(e) => setRegisterCodeInput(e.target.value)} placeholder="建家暗号（仅服务器要求时填写，默认留空）" className="w-full rounded-xl bg-white/80 px-3.5 py-2 text-[#291d14] outline-none" />
              )}
            </div>

            {authError && <div className="text-xs text-[#8f2920] bg-[#8f2920]/10 rounded-xl px-3 py-2">{authError}</div>}

            <button type="submit" disabled={authLoading} className="w-full py-2.5 rounded-full hp-wax-btn font-bold text-sm disabled:opacity-60">
              {authLoading ? '正在验证…' : authMode === 'register' ? '创建独立家庭并进入' : authMode === 'bootstrap' ? '启封家庭与管理员' : '进入管理观测台'}
            </button>
          </form>

          <button type="button" onClick={enterDemo} className="w-full py-2.5 rounded-full hp-brass-frame text-[#efd492] text-xs font-bold flex items-center justify-center gap-1.5 hp-sans">
            <Sparkles className="w-4 h-4" />
            免后端体验：韦斯莱陋居演示管理台
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; Icon: typeof Clock }> = [
    { id: 'overview', label: '表盘与活点图', Icon: Clock },
    { id: 'members', label: '成员与保活', Icon: Users },
    { id: 'places', label: '围栏与 Wi-Fi', Icon: MapPin },
    { id: 'rules', label: '槽位与规则', Icon: Settings },
    { id: 'logs', label: '审计日志', Icon: ScrollText },
  ];

  const placeNameMap = new Map(places.map((p) => [p.id, p.name]));
  const memberNameMap = new Map(members.map((m) => [m.id, m.name]));

  return (
    <div className="relative min-h-screen flex flex-col bg-[#14100d]">
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#14100d]">
        <picture className="w-full h-full block">
          <source srcSet={studyBgDesktopWebp} type="image/webp" />
          <img
            src={studyBgDesktopJpg}
            alt=""
            draggable={false}
            decoding="async"
            className="w-full h-full object-cover object-center opacity-88"
          />
        </picture>
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(215, 168, 82, 0.08) 0%, rgba(16, 12, 9, 0.48) 58%, rgba(10, 7, 5, 0.82) 100%)',
          }}
        />
      </div>
      <div className="relative z-10 min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 hp-brass-frame px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#efd492] to-[#8a5d10] p-0.5">
            <div className="w-full h-full rounded-full bg-[#1c1510] flex items-center justify-center text-[#efd492]">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div>
            <h1 className="text-base font-bold text-[#efd492] tracking-wider">
              {family?.name ?? '韦斯莱家'} · 魔法时钟观测台
            </h1>
            <p className="text-[11px] text-[#c7b494] hp-sans">
              v{family?.configVersion ?? 1} · {members.length} 位成员 · {places.length} 个围栏{demoMode ? ' · 演示预览' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 hp-sans">
          {family && (
            <button
              type="button"
              onClick={() => void handlePatchFamily({ visibilityMode: family.visibilityMode === 'clock_only' ? 'family_map' : 'clock_only' })}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                family.visibilityMode === 'family_map' ? 'hp-indigo-btn' : 'hp-emerald-btn'
              }`}
            >
              {family.visibilityMode === 'family_map' ? <><Eye className="w-3.5 h-3.5" />B · 活点地图互看</> : <><EyeOff className="w-3.5 h-3.5" />C · 隐形斗篷表盘</>}
            </button>
          )}
          <button type="button" onClick={() => void loadAll()} className="p-2 rounded-full hp-brass-frame text-[#efd492]" title="刷新">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => { clearStoredSession(); setToken(''); setDemoMode(false); }} className="p-2 rounded-full hp-brass-frame text-[#c7b494]" title="退出">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <nav className="px-4 lg:px-6 pt-4 flex flex-wrap gap-2 hp-sans">
        {navItems.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === id ? 'hp-wax-btn' : 'hp-brass-frame text-[#d9c49c] hover:text-[#fff6e0]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
        {tab === 'overview' && clockState && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 hp-brass-frame rounded-[32px] p-5 flex flex-col items-center gap-4">
              <WeasleyDial
                slots={clockState.slots}
                members={clockState.members}
                selectedMemberId={selectedMemberId}
                onSelectMember={(id) => {
                  setSelectedMemberId(id);
                  const m = clockState.members.find((x) => x.id === id);
                  if (m && typeof m.lonWgs84 === 'number' && typeof m.latWgs84 === 'number') setFocusCoord([m.lonWgs84, m.latWgs84]);
                }}
              />
              <div className="w-full space-y-2 hp-sans">
                {clockState.members.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => {
                      setSelectedMemberId(m.id);
                      if (typeof m.lonWgs84 === 'number' && typeof m.latWgs84 === 'number') setFocusCoord([m.lonWgs84, m.latWgs84]);
                    }}
                    className={`brass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between cursor-pointer ${
                      selectedMemberId === m.id ? 'ring-2 ring-[#efd492]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full text-white text-xs font-bold flex items-center justify-center border-2 border-[#c9973e] shrink-0" style={{ background: m.avatarColor }}>
                        {m.name.slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#291d14] truncate">{m.name} · {m.statusNote}</div>
                        <div className="text-[11px] text-[#6d5741]">
                          {formatTime(m.reportedAt)}{m.batteryLevel != null ? ` · 电量 ${m.batteryLevel}%` : ''}{m.wifiSsid ? ` · ${m.wifiSsid}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#291d14]/10 text-[#291d14] shrink-0">
                      {m.runtimeMode === 'mode_b' ? 'B 隐形' : 'A 守候'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 brass-card rounded-[32px] p-4 h-[560px] flex flex-col gap-2 hp-sans">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-[#291d14]">活点地图全局视图（WGS-84）</span>
                <span className="text-[11px] text-[#6d5741]">
                  {family?.visibilityMode === 'family_map' ? '普通成员可见地图' : '普通成员处于隐形斗篷（管理员始终可见）'}
                </span>
              </div>
              <div className="flex-1 min-h-0">
                <FamilyMap members={clockState.members} places={places} focusCoord={focusCoord} onSelectMember={(id) => setSelectedMemberId(id)} />
              </div>
            </div>
          </div>
        )}

        {tab === 'members' && (
          <div className="space-y-4 hp-sans">
            <div className="brass-card rounded-3xl p-5 flex flex-wrap items-end gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-[#6d5741] font-bold">新成员称呼</span>
                <input value={newMemberName} onChange={(e) => setNewMemberName(e.target.value)} placeholder="例如：妈妈 / 妹妹" className="block rounded-xl bg-white/80 px-3 py-2 text-sm text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[#6d5741] font-bold">指针配色</span>
                <input type="color" value={newMemberColor} onChange={(e) => setNewMemberColor(e.target.value)} className="block h-9 w-14 rounded-lg bg-white/80 p-1 cursor-pointer" />
              </label>
              <button
                type="button"
                onClick={async () => {
                  if (!newMemberName.trim()) return;
                  if (demoMode) {
                    notify('演示模式：请登录真实后端后新增成员');
                    return;
                  }
                  try {
                    await apiRequest('/api/admin/members', { method: 'POST', bodyObj: { name: newMemberName.trim(), avatarColor: newMemberColor } });
                    setNewMemberName('');
                    notify('已添加家庭成员');
                    void loadAll();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : '新增成员失败', 'err');
                  }
                }}
                className="px-4 py-2 rounded-full hp-wax-btn text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> 新增成员
              </button>
            </div>

            {latestInvite && (
              <div className="hp-brass-frame rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[#f4e8cf] flex items-center gap-3">
                  <picture className="block w-12 h-12 shrink-0">
                    <source srcSet={waxSealWebp} type="image/webp" />
                    <img src={waxSealPng} alt="火漆印章" draggable={false} className="w-full h-full object-contain drop-shadow" />
                  </picture>
                  <span>
                    猫头鹰绑定密信 · <b>{latestInvite.memberName}</b>：
                    <span className="ml-3 font-mono text-2xl font-bold tracking-[0.26em] text-[#efd492]">{latestInvite.code}</span>
                  </span>
                </div>
                <button type="button" onClick={() => { void navigator.clipboard.writeText(latestInvite.code); notify('已复制邀请码'); }} className="hp-wax-btn px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1">
                  <Copy className="w-3.5 h-3.5" /> 复制密信
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {members.map((m) => (
                <div key={m.id} className="brass-card rounded-3xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-full text-white font-bold flex items-center justify-center border-2 border-[#c9973e]" style={{ background: m.avatarColor }}>{m.name.slice(0, 1)}</span>
                      <div>
                        <div className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
                          {m.name}
                          {m.role === 'admin' && <span className="px-1.5 py-0.5 rounded bg-[#c9973e]/25 text-[#6b4914] text-[10px]"><Shield className="w-3 h-3 inline -mt-0.5" /> 管理员</span>}
                        </div>
                        <div className="text-[11px] text-[#6d5741]">{m.hasBoundDevice ? m.deviceName || '已绑定安卓设备' : '待绑定'} · {formatTime(m.lastSeenAt)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (editingMemberId === m.id) {
                            setEditingMemberId(null);
                          } else {
                            setEditingMemberId(m.id);
                            setEditMemberName(m.name);
                            setEditMemberColor(m.avatarColor);
                            setEditMemberRole(m.role);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-full bg-[#291d14]/10 text-[#291d14] text-[11px] font-bold"
                      >
                        {editingMemberId === m.id ? '收起' : '编辑'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (demoMode) { setLatestInvite({ memberName: m.name, code: 'HP792K' }); return; }
                          try {
                            const res = await apiRequest<{ inviteCode: string }>(`/api/admin/members/${m.id}/invite`, { method: 'POST' });
                            setLatestInvite({ memberName: m.name, code: res.inviteCode });
                          } catch (err) {
                            notify(err instanceof Error ? err.message : '生成邀请码失败', 'err');
                          }
                        }}
                        className="hp-wax-btn px-3 py-1.5 rounded-full text-[11px] font-bold"
                      >
                        派发密信
                      </button>
                      {m.role !== 'admin' && (
                        <button
                          type="button"
                          title="删除成员"
                          onClick={async () => {
                            if (!window.confirm(`确定要移除家庭成员「${m.name}」吗？其绑定设备令牌将立即失效。`)) return;
                            if (demoMode) {
                              setMembers((prev) => prev.filter((x) => x.id !== m.id));
                              notify(`演示：已移除 ${m.name}`);
                              return;
                            }
                            try {
                              await apiRequest(`/api/admin/members/${m.id}`, { method: 'DELETE' });
                              notify(`已移除成员「${m.name}」`);
                              void loadAll();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : '删除成员失败', 'err');
                            }
                          }}
                          className="p-1.5 rounded-full bg-[#8f2920]/10 text-[#8f2920] hover:bg-[#8f2920]/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {editingMemberId === m.id && (
                    <div className="rounded-2xl bg-white/75 p-3 space-y-2 text-xs border border-[#c9973e]/30">
                      <div className="flex flex-wrap gap-2 items-center">
                        <input
                          value={editMemberName}
                          onChange={(e) => setEditMemberName(e.target.value)}
                          placeholder="成员姓名"
                          className="flex-1 min-w-[120px] rounded-lg bg-white px-2.5 py-1.5 text-[#291d14] outline-none"
                        />
                        <input
                          type="color"
                          value={editMemberColor}
                          onChange={(e) => setEditMemberColor(e.target.value)}
                          className="w-8 h-8 rounded bg-white p-0.5 cursor-pointer"
                        />
                        <select
                          value={editMemberRole}
                          onChange={(e) => setEditMemberRole(e.target.value as 'admin' | 'member')}
                          className="rounded-lg bg-white px-2 py-1.5 text-[#291d14] outline-none"
                        >
                          <option value="member">普通成员</option>
                          <option value="admin">管理员</option>
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!editMemberName.trim()) return;
                            if (demoMode) {
                              setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, name: editMemberName.trim(), avatarColor: editMemberColor, role: editMemberRole } : x)));
                              setEditingMemberId(null);
                              notify('演示：已更新成员信息');
                              return;
                            }
                            try {
                              await apiRequest(`/api/admin/members/${m.id}`, {
                                method: 'PATCH',
                                bodyObj: { name: editMemberName.trim(), avatarColor: editMemberColor, role: editMemberRole },
                              });
                              setEditingMemberId(null);
                              notify('已保存成员信息');
                              void loadAll();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : '保存失败', 'err');
                            }
                          }}
                          className="hp-emerald-btn px-3 py-1.5 rounded-lg font-bold"
                        >
                          保存
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <select
                      value={m.trackingMode}
                      onChange={async (e) => {
                        if (demoMode) return;
                        await apiRequest(`/api/admin/members/${m.id}`, { method: 'PATCH', bodyObj: { trackingMode: e.target.value } });
                        notify('已下发保活模式');
                        void loadAll();
                      }}
                      className="rounded-xl bg-white/80 px-2.5 py-1.5 outline-none text-[#291d14]"
                    >
                      <option value="inherit">保活：跟随全局</option>
                      <option value="mode_a">A · 常驻守候</option>
                      <option value="mode_b">B · 隐形被动</option>
                    </select>
                    <select
                      value={m.mapVisibilityOverride}
                      onChange={async (e) => {
                        if (demoMode) return;
                        await apiRequest(`/api/admin/members/${m.id}`, { method: 'PATCH', bodyObj: { mapVisibilityOverride: e.target.value } });
                        notify('已更新视野权限');
                        void loadAll();
                      }}
                      className="rounded-xl bg-white/80 px-2.5 py-1.5 outline-none text-[#291d14]"
                    >
                      <option value="inherit">视野：跟随全局</option>
                      <option value="clock_only">C · 隐形斗篷</option>
                      <option value="family_map">B · 活点可见</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'places' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 hp-sans">
            <div className="lg:col-span-5 space-y-4">
              <div className="brass-card rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm text-[#291d14]">创建魔法围栏</h2>
                  <label className="px-3 py-1 rounded-full bg-[#291d14]/10 text-[11px] font-bold cursor-pointer flex items-center gap-1">
                    <Upload className="w-3 h-3" /> 导入 GeoJSON
                    <input type="file" accept=".geojson,.json" onChange={handleImportGeoJson} className="hidden" />
                  </label>
                </div>
                <input value={newPlaceName} onChange={(e) => setNewPlaceName(e.target.value)} placeholder="地点名称（如：广州大学 / 陋居）" className="w-full rounded-xl bg-white/80 px-3 py-2 text-xs outline-none" />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select value={newPlaceSlot} onChange={(e) => setNewPlaceSlot(e.target.value)} className="rounded-xl bg-white/80 px-2.5 py-2 outline-none">
                    {slots.filter((s) => !s.isSystem).map((s) => <option key={s.id} value={s.code}>{s.label}</option>)}
                  </select>
                  <select value={newPlaceOwner} onChange={(e) => setNewPlaceOwner(e.target.value)} className="rounded-xl bg-white/80 px-2.5 py-2 outline-none">
                    <option value="">全家共享</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.name} 专属</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <input value={newPlaceLon} onChange={(e) => setNewPlaceLon(e.target.value)} placeholder="经度" className="rounded-xl bg-white/80 px-2.5 py-2 outline-none" />
                  <input value={newPlaceLat} onChange={(e) => setNewPlaceLat(e.target.value)} placeholder="纬度" className="rounded-xl bg-white/80 px-2.5 py-2 outline-none" />
                  <input value={newPlaceRadius} onChange={(e) => setNewPlaceRadius(e.target.value)} placeholder="半径(m)" className="rounded-xl bg-white/80 px-2.5 py-2 outline-none" />
                </div>
                {drawnPolygon && (
                  <div className="text-[11px] text-[#1b4d3e] font-bold bg-[#1b4d3e]/10 rounded-xl px-3 py-1.5 flex justify-between items-center">
                    <span>已手绘精确多边形（{drawnPolygon[0][0].length - 1} 顶点）</span>
                    <button type="button" onClick={() => setDrawnPolygon(null)} className="underline">清除</button>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  <button type="button" onClick={() => { setDrawPolyMode(false); setPickPlaceMode((v) => !v); }} className={`py-2 rounded-full text-[11px] font-bold ${pickPlaceMode ? 'hp-wax-btn' : 'bg-[#291d14]/10 text-[#291d14]'}`}>
                    {pickPlaceMode ? '点选中…' : '点选圆心'}
                  </button>
                  <button type="button" onClick={() => { setPickPlaceMode(false); setDrawPolyMode((v) => !v); }} className={`py-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 ${drawPolyMode ? 'hp-wax-btn' : 'bg-[#291d14]/10 text-[#291d14]'}`}>
                    <PenTool className="w-3 h-3" /> {drawPolyMode ? '双击闭合' : '手绘边界'}
                  </button>
                  <button type="button" onClick={() => void handleAddPlace()} className="py-2 rounded-full hp-emerald-btn text-[11px] font-bold">
                    保存围栏
                  </button>
                </div>
              </div>

              <div className="brass-card rounded-3xl p-5 space-y-2.5">
                <h2 className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
                  <Wifi className="w-4 h-4 text-[#1b4d3e]" /> 手动添加 Wi-Fi 位置锚点
                </h2>
                <div className="flex gap-1.5 text-xs">
                  <select value={manualWifiMode} onChange={(e) => setManualWifiMode(e.target.value as 'ssid' | 'bssid')} className="rounded-xl bg-white/80 px-2 py-1.5 outline-none">
                    <option value="ssid">按名称</option>
                    <option value="bssid">按MAC</option>
                  </select>
                  <input value={manualWifiVal} onChange={(e) => setManualWifiVal(e.target.value)} placeholder={manualWifiMode === 'ssid' ? 'Wi-Fi 名称如 Dorm-5G' : 'aa:bb:cc:11:22:33'} className="flex-1 min-w-0 rounded-xl bg-white/80 px-2.5 py-1.5 outline-none" />
                </div>
                <div className="flex gap-1.5 text-xs">
                  <select value={manualWifiPlaceId || places[0]?.id || ''} onChange={(e) => setManualWifiPlaceId(e.target.value)} className="flex-1 rounded-xl bg-white/80 px-2.5 py-1.5 outline-none">
                    {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const placeId = manualWifiPlaceId || places[0]?.id;
                      if (!placeId || !manualWifiVal.trim()) return;
                      if (demoMode) {
                        setAnchors((prev) => [
                          { id: `dwa_${Date.now()}`, placeId, bssid: manualWifiMode === 'bssid' ? manualWifiVal.trim() : null, ssid: manualWifiMode === 'ssid' ? manualWifiVal.trim() : null, matchMode: manualWifiMode, source: 'manual', note: null, createdAt: Date.now() },
                          ...prev,
                        ]);
                        setManualWifiVal('');
                        notify('演示：已添加 Wi-Fi 锚点');
                        return;
                      }
                      try {
                        await apiRequest('/api/admin/wifi-anchors', {
                          method: 'POST',
                          bodyObj: { placeId, matchMode: manualWifiMode, ssid: manualWifiMode === 'ssid' ? manualWifiVal.trim() : null, bssid: manualWifiMode === 'bssid' ? manualWifiVal.trim() : null },
                        });
                        setManualWifiVal('');
                        notify('已绑定 Wi-Fi 锚点并重算状态');
                        void loadAll();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : '绑定失败', 'err');
                      }
                    }}
                    className="hp-emerald-btn px-3 py-1.5 rounded-xl font-bold shrink-0"
                  >
                    添加绑定
                  </button>
                </div>
              </div>

              <div className="brass-card rounded-3xl p-5 space-y-2.5">
                <h2 className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
                  <Wifi className="w-4 h-4 text-[#9c6e1d]" /> 未认领 Wi-Fi 观察池 ({observed.length})
                </h2>
                {observed.length === 0 ? (
                  <p className="text-xs text-[#6d5741]">免提前认领即可定位；稳定命中 2 次的 Wi-Fi 也会自动学习。</p>
                ) : (
                  observed.map((o) => (
                    <div key={o.id} className="rounded-2xl bg-white/75 p-3 space-y-2 text-xs">
                      <div className="flex justify-between font-bold text-[#291d14]">
                        <span>{o.ssid || '隐藏 Wi-Fi'}</span>
                        <span className="font-mono text-[10px] text-[#6d5741]">{o.bssid}</span>
                      </div>
                      <div className="text-[11px] text-[#6d5741]">
                        {memberNameMap.get(o.memberId) ?? '成员'} · 命中 {o.hitCount} 次 · 建议：{placeNameMap.get(o.suggestedPlaceId ?? '') ?? '未匹配'}
                      </div>
                      <div className="flex gap-1.5">
                        <select value={claimTargets[o.id] ?? o.suggestedPlaceId ?? ''} onChange={(e) => setClaimTargets((p) => ({ ...p, [o.id]: e.target.value }))} className="flex-1 rounded-lg bg-[#e6d1a8]/60 px-2 py-1 text-[11px] outline-none">
                          {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            if (demoMode) { setObserved((p) => p.filter((x) => x.id !== o.id)); notify('演示：已认领 Wi-Fi'); return; }
                            const placeId = claimTargets[o.id] || o.suggestedPlaceId || places[0]?.id;
                            if (!placeId) return;
                            try {
                              await apiRequest('/api/admin/wifi-anchors', {
                                method: 'POST',
                                bodyObj: {
                                  placeId,
                                  bssid: o.bssid.startsWith('ssid:') ? null : o.bssid,
                                  ssid: o.ssid,
                                  matchMode: o.bssid.startsWith('ssid:') ? 'ssid' : 'bssid',
                                },
                              });
                              notify('Wi-Fi 锚点已绑定');
                              void loadAll();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : '认领失败', 'err');
                            }
                          }}
                          className="hp-emerald-btn px-2.5 py-1 rounded-lg text-[11px] font-bold"
                        >
                          认领
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (demoMode) { setObserved((p) => p.filter((x) => x.id !== o.id)); notify('演示：已忽略 Wi-Fi'); return; }
                            try {
                              await apiRequest(`/api/admin/observed-wifis/${o.id}/ignore`, { method: 'POST' });
                              notify('已忽略该 Wi-Fi');
                              void loadAll();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : '忽略失败', 'err');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#291d14]/12 text-[#6d5741] hover:text-[#8f2920] text-[11px] font-bold"
                        >
                          忽略
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="brass-card rounded-3xl p-3 h-[370px]">
                <FamilyMap
                  members={clockState?.members ?? []}
                  places={places}
                  pickMode={pickPlaceMode}
                  drawPolygonMode={drawPolyMode}
                  focusCoord={focusCoord}
                  onPickCoord={(lon, lat) => {
                    setNewPlaceLon(String(lon));
                    setNewPlaceLat(String(lat));
                    setPickPlaceMode(false);
                    notify(`已选取圆心：${lat}, ${lon}`);
                  }}
                  onPolygonDrawn={(mp, cLon, cLat) => {
                    setDrawnPolygon(mp);
                    setNewPlaceLon(String(cLon));
                    setNewPlaceLat(String(cLat));
                    setDrawPolyMode(false);
                    notify('已闭合多边形，请填写名称并点击保存');
                  }}
                />
              </div>

              <div className="brass-card rounded-3xl p-5 space-y-2 max-h-60 overflow-y-auto">
                <h2 className="font-bold text-sm text-[#291d14]">已保存围栏 ({places.length}) & 已绑 Wi-Fi ({anchors.length})</h2>
                {places.map((p) => {
                  const placeAnchors = anchors.filter((a) => a.placeId === p.id);
                  return (
                    <div key={p.id} className="rounded-2xl bg-white/75 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-[#291d14]">{p.name}</span>
                          <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-[#e6d1a8]/70 text-[#6d5741]">
                            {p.slotCode} · {p.geometryType === 'polygon' ? '多边形AOI' : `${p.radiusM}m圆`}
                          </span>
                        </div>
                        <button
                          type="button"
                          title="删除围栏"
                          onClick={async () => {
                            if (demoMode) {
                              setPlaces((prev) => prev.filter((x) => x.id !== p.id));
                              setAnchors((prev) => prev.filter((a) => a.placeId !== p.id));
                              return;
                            }
                            try {
                              await apiRequest(`/api/admin/places/${p.id}`, { method: 'DELETE' });
                              void loadAll();
                            } catch (err) {
                              notify(err instanceof Error ? err.message : '删除围栏失败', 'err');
                            }
                          }}
                          className="text-[#8f2920] p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {placeAnchors.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {placeAnchors.map((a) => (
                            <span
                              key={a.id}
                              className="inline-flex items-center gap-1 rounded-full bg-[#1b4d3e]/10 text-[#1b4d3e] px-2 py-0.5 text-[10px] font-medium"
                              title={`匹配模式：${a.matchMode.toUpperCase()} · 来源：${a.source === 'auto_learned' ? '自动学习' : '手动认领'}`}
                            >
                              <Wifi className="w-2.5 h-2.5" />
                              <span>{a.ssid || a.bssid}</span>
                              {a.source === 'auto_learned' && <span className="opacity-70">自</span>}
                              <button
                                type="button"
                                aria-label="解绑 Wi-Fi 锚点"
                                onClick={async () => {
                                  if (demoMode) {
                                    setAnchors((prev) => prev.filter((x) => x.id !== a.id));
                                    notify('演示：已解绑 Wi-Fi 锚点');
                                    return;
                                  }
                                  try {
                                    await apiRequest(`/api/admin/wifi-anchors/${a.id}`, { method: 'DELETE' });
                                    notify('已解绑 Wi-Fi 锚点');
                                    void loadAll();
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : '解绑失败', 'err');
                                  }
                                }}
                                className="ml-0.5 hover:text-[#8f2920] font-bold leading-none"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'rules' && family && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 hp-sans">
            <div className="brass-card rounded-3xl p-5 space-y-4">
              <h2 className="font-bold text-sm text-[#291d14]">全局低功耗与推理规则</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">默认保活模式</span>
                  <select value={family.defaultTrackingMode} onChange={(e) => void handlePatchFamily({ defaultTrackingMode: e.target.value as 'mode_a' | 'mode_b' })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none">
                    <option value="mode_a">A · 常驻守候（稳）</option>
                    <option value="mode_b">B · 隐形被动（省）</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">心跳间隔（分钟）</span>
                  <input type="number" defaultValue={family.heartbeatMinutes} onBlur={(e) => void handlePatchFamily({ heartbeatMinutes: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">静止去重阈值（米）</span>
                  <input type="number" defaultValue={family.minDisplacementM} onBlur={(e) => void handlePatchFamily({ minDisplacementM: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">在路上速度（m/s）</span>
                  <input type="number" step="0.1" defaultValue={family.travelSpeedMps} onBlur={(e) => void handlePatchFamily({ travelSpeedMps: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">家庭名称</span>
                  <input type="text" defaultValue={family.name} onBlur={(e) => e.target.value.trim() && void handlePatchFamily({ name: e.target.value.trim() })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">常驻城市（跨市判定）</span>
                  <input type="text" defaultValue={family.homeCity ?? ''} placeholder="如：广州市" onBlur={(e) => void handlePatchFamily({ homeCity: e.target.value.trim() || null })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">出去玩阈值（km）</span>
                  <input type="number" step="0.5" defaultValue={family.outingDistanceKm ?? 5} onBlur={(e) => void handlePatchFamily({ outingDistanceKm: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">远行里程（km）</span>
                  <input type="number" defaultValue={family.awayTripDistanceKm} onBlur={(e) => void handlePatchFamily({ awayTripDistanceKm: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1 col-span-2">
                  <span className="text-[#6d5741] font-bold">高德 Web POI Key（可选，留空自动免费查中文 POI）</span>
                  <input type="text" defaultValue={family.amapWebKey ?? ''} placeholder="可选填入高德 Web 服务 Key" onBlur={(e) => void handlePatchFamily({ amapWebKey: e.target.value.trim() || null })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6d5741] font-bold">离线超时（分钟）</span>
                  <input type="number" defaultValue={family.staleOfflineMinutes} onBlur={(e) => void handlePatchFamily({ staleOfflineMinutes: Number(e.target.value) })} className="w-full rounded-xl bg-white/80 px-3 py-2 outline-none" />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[#291d14] cursor-pointer">
                <input type="checkbox" checked={family.autoLearnWifi} onChange={(e) => void handlePatchFamily({ autoLearnWifi: e.target.checked })} className="accent-[#1b4d3e] w-4 h-4" />
                启用「围栏内 Wi-Fi 自动学习」
              </label>

              <div className="pt-3 border-t border-[#6b4914]/20 space-y-2">
                <div className="text-xs font-bold text-[#291d14]">
                  本家庭账号与独立管理员密码（{family.hasAdminPassword ? '已设置独立密码' : '未设置独立密码'}）
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    value={credFamilyCode}
                    onChange={(e) => setCredFamilyCode(e.target.value)}
                    placeholder="家庭号（如 family1）"
                    className="rounded-xl bg-white/80 px-3 py-2 font-mono outline-none"
                  />
                  <input
                    type="password"
                    value={credNewPassword}
                    onChange={(e) => setCredNewPassword(e.target.value)}
                    placeholder="新密码（至少 6 位，留空不改）"
                    className="rounded-xl bg-white/80 px-3 py-2 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (demoMode) {
                      notify('演示：已更新家庭号与密码');
                      return;
                    }
                    try {
                      const res = await apiRequest<{ family: FamilyInfo }>('/api/admin/family-credentials', {
                        method: 'PATCH',
                        bodyObj: {
                          familyCode: credFamilyCode.trim() || undefined,
                          newPassword: credNewPassword.trim() || undefined,
                        },
                      });
                      setFamily(res.family);
                      setCredNewPassword('');
                      notify('已保存本家庭账号与独立密码');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : '保存失败', 'err');
                    }
                  }}
                  className="px-4 py-1.5 rounded-full hp-emerald-btn text-xs font-bold"
                >
                  保存家庭号与密码
                </button>
              </div>
            </div>

            <div className="brass-card rounded-3xl p-5 space-y-3">
              <h2 className="font-bold text-sm text-[#291d14]">表盘槽位 ({slots.length})</h2>
              <div className="flex gap-2 text-xs">
                <input value={newSlotCode} onChange={(e) => setNewSlotCode(e.target.value)} placeholder="code 如 gym" className="w-28 rounded-xl bg-white/80 px-2.5 py-2 outline-none" />
                <input value={newSlotLabel} onChange={(e) => setNewSlotLabel(e.target.value)} placeholder="名称如 健身房" className="flex-1 rounded-xl bg-white/80 px-2.5 py-2 outline-none" />
                <input type="color" value={newSlotColor} onChange={(e) => setNewSlotColor(e.target.value)} className="w-9 h-9 rounded-lg bg-white/80 p-1" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newSlotCode.trim() || !newSlotLabel.trim() || demoMode) return;
                    try {
                      await apiRequest('/api/admin/slots', { method: 'POST', bodyObj: { code: newSlotCode.trim(), label: newSlotLabel.trim(), color: newSlotColor } });
                      setNewSlotCode('');
                      setNewSlotLabel('');
                      notify('已添加表盘槽位');
                      void loadAll();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : '添加槽位失败', 'err');
                    }
                  }}
                  className="hp-emerald-btn px-3 py-2 rounded-full font-bold"
                >
                  添加
                </button>
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {slots.map((s) => (
                  <div key={s.id} className="rounded-2xl bg-white/75 px-3.5 py-2 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="w-3.5 h-3.5 rounded-full" style={{ background: s.color }} />
                      <span className="font-bold text-[#291d14]">{s.label}</span>
                      <span className="font-mono text-[10px] text-[#6d5741]">{s.code}</span>
                      {s.isSystem && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#291d14]/8 text-[#6d5741]">系统</span>
                      )}
                    </div>
                    {!s.isSystem && (
                      <button
                        type="button"
                        title="删除槽位"
                        onClick={async () => {
                          if (!window.confirm(`确定删除表盘槽位「${s.label}（${s.code}）」吗？`)) return;
                          if (demoMode) {
                            setSlots((prev) => prev.filter((x) => x.id !== s.id));
                            notify(`演示：已删除槽位「${s.label}」`);
                            return;
                          }
                          try {
                            await apiRequest(`/api/admin/slots/${s.id}`, { method: 'DELETE' });
                            notify(`已删除槽位「${s.label}」`);
                            void loadAll();
                          } catch (err) {
                            notify(err instanceof Error ? err.message : '删除槽位失败', 'err');
                          }
                        }}
                        className="text-[#8f2920] p-1 hover:bg-[#8f2920]/10 rounded-full"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'logs' && (
          <div className="brass-card rounded-3xl p-5 space-y-3 hp-sans">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-[#291d14]">采样与推理审计日志</h2>
              <select value={logMemberFilter} onChange={(e) => setLogMemberFilter(e.target.value)} className="rounded-xl bg-white/80 px-3 py-1.5 text-xs outline-none">
                <option value="">全部成员</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#6b4914]/20 text-[#6d5741]">
                    <th className="py-2 pr-3">时间</th>
                    <th className="py-2 pr-3">成员</th>
                    <th className="py-2 pr-3">推断槽位</th>
                    <th className="py-2 pr-3">依据</th>
                    <th className="py-2 pr-3">来源 / 精度</th>
                    <th className="py-2 pr-3">Wi-Fi</th>
                    <th className="py-2">电量</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#291d14]/8">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">{new Date(l.reportedAt).toLocaleString('zh-CN', { hour12: false })}</td>
                      <td className="py-2 pr-3 font-bold">{memberNameMap.get(l.memberId) ?? l.memberId}</td>
                      <td className="py-2 pr-3 font-bold text-[#1b4d3e]">{l.inferredSlotCode}{l.inferredPlaceName ? ` · ${l.inferredPlaceName}` : ''}</td>
                      <td className="py-2 pr-3 font-mono text-[10px] text-[#6d5741]">{l.reason}</td>
                      <td className="py-2 pr-3">{l.signalSource ?? '—'}{l.accuracyM != null ? ` / ±${Math.round(l.accuracyM)}m` : ''}</td>
                      <td className="py-2 pr-3 text-[11px]">{l.wifiSsid || l.wifiBssid || '—'}</td>
                      <td className="py-2">{l.batteryLevel != null ? `${l.batteryLevel}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-bold text-[#fff6e6] shadow-xl hp-sans ${toast.tone === 'err' ? 'bg-[#8f2920]' : 'bg-[#1b4d3e]'}`}>
          {toast.text}
        </div>
      )}
      </div>
    </div>
  );
}
