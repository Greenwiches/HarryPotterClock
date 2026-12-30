import { useEffect, useState } from 'react';
import {
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  Wifi,
} from 'lucide-react';
import waxSealPng from '../assets/art/wax-seal.png';
import waxSealWebp from '../assets/art/wax-seal.webp';
import { useClockStore } from '../store/useClockStore';
import type { AdminMemberItem, TrackingMode, VisibilityMode } from '../types';

export function AdminScrollView() {
  const clockState = useClockStore((s) => s.clockState);
  const config = useClockStore((s) => s.config);
  const demoMode = useClockStore((s) => s.demoMode);
  const places = useClockStore((s) => s.places);
  const adminMembers = useClockStore((s) => s.adminMembers);
  const observedWifis = useClockStore((s) => s.observedWifis);
  const wifiAnchors = useClockStore((s) => s.wifiAnchors);
  const engineStatus = useClockStore((s) => s.engineStatus);

  const updateSelfProfile = useClockStore((s) => s.updateSelfProfile);
  const refreshCurrentWifi = useClockStore((s) => s.refreshCurrentWifi);
  const adminToggleVisibilityMode = useClockStore((s) => s.adminToggleVisibilityMode);
  const adminUpdateRules = useClockStore((s) => s.adminUpdateRules);
  const adminUpdateFamilyCredentials = useClockStore((s) => s.adminUpdateFamilyCredentials);
  const adminCreateSlot = useClockStore((s) => s.adminCreateSlot);
  const adminDeleteSlot = useClockStore((s) => s.adminDeleteSlot);
  const adminBindWifiToPlace = useClockStore((s) => s.adminBindWifiToPlace);
  const adminDeleteWifiAnchor = useClockStore((s) => s.adminDeleteWifiAnchor);
  const adminSwitchMemberMode = useClockStore((s) => s.adminSwitchMemberMode);
  const adminSwitchMemberVisibility = useClockStore((s) => s.adminSwitchMemberVisibility);
  const adminAddMember = useClockStore((s) => s.adminAddMember);
  const adminUpdateMemberProfile = useClockStore((s) => s.adminUpdateMemberProfile);
  const adminDeleteMember = useClockStore((s) => s.adminDeleteMember);
  const adminGenerateInvite = useClockStore((s) => s.adminGenerateInvite);
  const adminClaimWifi = useClockStore((s) => s.adminClaimWifi);
  const adminIgnoreWifi = useClockStore((s) => s.adminIgnoreWifi);
  const showToast = useClockStore((s) => s.showToast);

  // 本人资料快捷编辑（管理员与普通成员均可使用）
  const selfMember = clockState?.members.find((m) => m.isSelf);
  const [selfName, setSelfName] = useState(selfMember?.name ?? config?.memberName ?? '');
  const [selfColor, setSelfColor] = useState(selfMember?.avatarColor ?? '#1b4d3e');

  // 家庭名称与多家庭账号密码
  const [familyNameInput, setFamilyNameInput] = useState(clockState?.family.name ?? config?.familyName ?? '');
  const [credFamilyCode, setCredFamilyCode] = useState(clockState?.family.familyCode ?? config?.familyCode ?? '');
  const [credNewPassword, setCredNewPassword] = useState('');

  // 待认领 Wi-Fi 下拉选择目标地点
  const [observedTargets, setObservedTargets] = useState<Record<string, string>>({});
  const [wifiRefreshing, setWifiRefreshing] = useState(false);

  // 新增/行内编辑成员
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#233d63');
  const [inviteCard, setInviteCard] = useState<{ name: string; code: string } | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#1b4d3e');
  const [editRole, setEditRole] = useState<'admin' | 'member'>('member');

  // 自定义槽位
  const [newSlotCode, setNewSlotCode] = useState('');
  const [newSlotLabel, setNewSlotLabel] = useState('');
  const [newSlotColor, setNewSlotColor] = useState('#2a6b63');

  // Wi-Fi 绑定（当前连接 + 手动录入）
  const [quickWifiPlaceId, setQuickWifiPlaceId] = useState('');
  const [manualWifiMode, setManualWifiMode] = useState<'ssid' | 'bssid'>('ssid');
  const [manualWifiValue, setManualWifiValue] = useState('');
  const [manualWifiPlaceId, setManualWifiPlaceId] = useState('');

  // 智能规则
  const [hbInput, setHbInput] = useState(String(clockState?.family.heartbeatMinutes ?? 25));
  const [dispInput, setDispInput] = useState(String(clockState?.family.minDisplacementM ?? 150));
  const [speedInput, setSpeedInput] = useState(String(clockState?.family.travelSpeedMps ?? 2.2));
  const [outingKmInput, setOutingKmInput] = useState(String(clockState?.family.outingDistanceKm ?? 5));
  const [awayKmInput, setAwayKmInput] = useState(String(clockState?.family.awayTripDistanceKm ?? 30));
  const [offlineInput, setOfflineInput] = useState(String(clockState?.family.staleOfflineMinutes ?? 180));
  const [homeCityInput, setHomeCityInput] = useState(clockState?.family.homeCity ?? '');
  const [amapKeyInput, setAmapKeyInput] = useState('');
  const [autoLearnInput, setAutoLearnInput] = useState(clockState?.family.autoLearnWifi ?? true);

  useEffect(() => {
    if (selfMember) {
      setSelfName(selfMember.name);
      setSelfColor(selfMember.avatarColor);
    }
  }, [selfMember?.name, selfMember?.avatarColor]);

  useEffect(() => {
    if (!clockState) return;
    setFamilyNameInput(clockState.family.name);
    setCredFamilyCode(clockState.family.familyCode ?? config?.familyCode ?? '');
    setHbInput(String(clockState.family.heartbeatMinutes ?? 25));
    setDispInput(String(clockState.family.minDisplacementM ?? 150));
    setSpeedInput(String(clockState.family.travelSpeedMps ?? 2.2));
    setOutingKmInput(String(clockState.family.outingDistanceKm ?? 5));
    setAwayKmInput(String(clockState.family.awayTripDistanceKm ?? 30));
    setOfflineInput(String(clockState.family.staleOfflineMinutes ?? 180));
    setHomeCityInput(clockState.family.homeCity ?? '');
    setAutoLearnInput(clockState.family.autoLearnWifi ?? true);
  }, [clockState?.family.configVersion, clockState?.family.name]);

  const startEditMember = (m: AdminMemberItem) => {
    setEditingMemberId(m.id);
    setEditName(m.name);
    setEditColor(m.avatarColor);
    setEditRole(m.role);
  };

  const isAdmin = demoMode || clockState?.requester.role === 'admin' || config?.role === 'admin';
  const vis = clockState?.family.visibilityMode ?? 'clock_only';
  const placeNameMap = new Map(places.map((p) => [p.id, p.name]));
  const bindablePlaces = isAdmin ? places : places.filter((p) => p.canBind || p.ownerMemberId === clockState?.requester.id);

  return (
    <div className="h-full overflow-y-auto hp-scroll p-4 pb-28 space-y-4 max-w-md mx-auto">
      <div className="text-center space-y-1 pt-2">
        <h2 className="text-xl font-bold text-[#efd492] tracking-wider">{isAdmin ? '家族管理密信' : '我的资料与密信'}</h2>
        <p className="text-[11px] text-[#c7b494] hp-sans">
          {isAdmin ? '改名管理成员 · 配宿舍槽位与 Wi-Fi · 调智能位置规则' : '随时修改你的表盘称呼与指针配色'}
        </p>
      </div>

      {/* 本人称呼与指针颜色（管理员与普通成员均可立刻修改） */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-2.5 hp-sans">
        <div className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
          <UserCheck className="w-4 h-4 text-[#1b4d3e]" />
          我的称呼与指针配色
        </div>
        <div className="flex gap-2">
          <input
            value={selfName}
            onChange={(e) => setSelfName(e.target.value)}
            placeholder="输入你的称呼"
            className="flex-1 min-w-0 rounded-xl bg-white/80 px-3 py-2 text-xs text-[#291d14] outline-none"
          />
          <input
            type="color"
            value={selfColor}
            onChange={(e) => setSelfColor(e.target.value)}
            className="w-9 h-9 rounded-lg bg-white/80 p-1 cursor-pointer shrink-0"
          />
          <button
            type="button"
            onClick={() => void updateSelfProfile({ name: selfName, avatarColor: selfColor })}
            className="hp-emerald-btn px-3.5 rounded-xl text-xs font-bold shrink-0"
          >
            保存
          </button>
        </div>
      </div>

      {/* 所有成员通用：当前 Wi-Fi 自动检测 + 待认领 Wi-Fi 观察池 + 手动绑定/锚点列表 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
            <Wifi className="w-4 h-4 text-[#1b4d3e]" />
            Wi-Fi 自动识别与位置绑定
          </div>
          <button
            type="button"
            disabled={wifiRefreshing}
            onClick={async () => {
              setWifiRefreshing(true);
              try {
                await refreshCurrentWifi();
              } finally {
                setWifiRefreshing(false);
              }
            }}
            className="px-2.5 py-1 rounded-full bg-[#1b4d3e]/12 text-[#1b4d3e] text-[10.5px] font-bold flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${wifiRefreshing ? 'animate-spin' : ''}`} />
            刷新检测
          </button>
        </div>

        {/* 当前已连接 Wi-Fi */}
        <div className="rounded-2xl bg-[#1b4d3e]/10 p-2.5 space-y-2 text-[11px]">
          {engineStatus?.currentWifiConnected ? (
            <>
              <div className="text-[#1b4d3e]">
                当前已连：<b>{engineStatus.currentWifiSsid || (engineStatus.currentWifiBssid ? '隐藏 Wi-Fi' : '已连接（待授权定位以读取名称）')}</b>
                {engineStatus.currentWifiBssid ? ` (${engineStatus.currentWifiBssid})` : ''}
              </div>
              {(engineStatus.currentWifiBssid || engineStatus.currentWifiSsid) && bindablePlaces.length > 0 && (
                <div className="flex gap-1.5">
                  <select
                    value={quickWifiPlaceId || bindablePlaces[0]?.id || ''}
                    onChange={(e) => setQuickWifiPlaceId(e.target.value)}
                    className="flex-1 rounded-lg bg-white px-2 py-1.5 text-[11px] text-[#291d14] outline-none"
                  >
                    {bindablePlaces.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.slotCode})</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      void adminBindWifiToPlace(quickWifiPlaceId || bindablePlaces[0]?.id || '', {
                        bssid: engineStatus.currentWifiBssid || null,
                        ssid: engineStatus.currentWifiSsid || null,
                        matchMode: engineStatus.currentWifiBssid ? 'bssid' : 'ssid',
                      })
                    }
                    className="hp-emerald-btn px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0"
                  >
                    绑定当前
                  </button>
                </div>
              )}
              {(engineStatus.currentWifiBssid || engineStatus.currentWifiSsid) && bindablePlaces.length === 0 && (
                <div className="text-[10px] text-[#6d5741]">请先在「活点图」添加一个你的地点（如宿舍/家），即可一键绑定此 Wi-Fi。</div>
              )}
            </>
          ) : (
            <div className="text-[#6d5741]">当前未连接 Wi-Fi（连上新 Wi-Fi 后后台会自动采集并出现在下方观察池）</div>
          )}
        </div>

        {/* 待认领 Wi-Fi 观察池（所有成员可见自己的，管理员可见全家） */}
        <div className="space-y-1.5 pt-1 border-t border-[#6b4914]/15">
          <div className="text-[11px] font-bold text-[#291d14]">
            待认领 Wi-Fi 观察池 ({observedWifis.length})
          </div>
          {observedWifis.length === 0 ? (
            <p className="text-[10.5px] text-[#6d5741]">
              连上任意未绑定的新 Wi-Fi 并完成一次自动/手动上报后，就会立即出现在这里供你认领。
            </p>
          ) : (
            observedWifis.map((o) => {
              const isSsidOnly = o.bssid.startsWith('ssid:');
              const targetId = observedTargets[o.id] || o.suggestedPlaceId || bindablePlaces[0]?.id || '';
              return (
                <div key={o.id} className="rounded-2xl bg-white/80 p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#291d14] truncate">{o.ssid || o.bssid}</div>
                      <div className="text-[10px] text-[#6d5741]">
                        出现 {o.hitCount} 次 · {isSsidOnly ? '仅名称（Android 脱敏）' : o.bssid}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void adminIgnoreWifi(o)}
                      className="bg-[#291d14]/10 text-[#6d5741] hover:text-[#8f2920] px-2 py-1 rounded-lg text-[10px] font-bold shrink-0"
                    >
                      忽略
                    </button>
                  </div>
                  {bindablePlaces.length > 0 && (
                    <div className="flex gap-1.5">
                      <select
                        value={targetId}
                        onChange={(e) => setObservedTargets((prev) => ({ ...prev, [o.id]: e.target.value }))}
                        className="flex-1 min-w-0 rounded-lg bg-[#f4e8cf]/70 px-2 py-1 text-[10.5px] text-[#291d14] outline-none"
                      >
                        {bindablePlaces.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} ({p.slotCode})</option>
                        ))}
                      </select>
                      {!isSsidOnly && (
                        <button
                          type="button"
                          onClick={() => void adminClaimWifi(o, targetId, 'bssid')}
                          className="hp-emerald-btn px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0"
                        >
                          认领
                        </button>
                      )}
                      {o.ssid && (
                        <button
                          type="button"
                          onClick={() => void adminClaimWifi(o, targetId, 'ssid')}
                          className="hp-indigo-btn px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0"
                        >
                          {isSsidOnly ? '按名称绑定' : '按SSID'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* 手动绑定 */}
        {bindablePlaces.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-[#6b4914]/15 text-xs">
            <div className="text-[10.5px] font-bold text-[#6d5741]">手动设定任意 Wi-Fi 的位置：</div>
            <div className="flex gap-1.5">
              <select
                value={manualWifiMode}
                onChange={(e) => setManualWifiMode(e.target.value as 'ssid' | 'bssid')}
                className="rounded-xl bg-white/85 px-2 py-1.5 text-[11px] text-[#291d14] outline-none shrink-0"
              >
                <option value="ssid">按名称</option>
                <option value="bssid">按MAC</option>
              </select>
              <input
                value={manualWifiValue}
                onChange={(e) => setManualWifiValue(e.target.value)}
                placeholder={manualWifiMode === 'ssid' ? '如：Dorm-5G' : '如：aa:bb:cc:11:22:33'}
                className="flex-1 min-w-0 rounded-xl bg-white/85 px-2.5 py-1.5 text-[11px] text-[#291d14] outline-none"
              />
            </div>
            <div className="flex gap-1.5">
              <select
                value={manualWifiPlaceId || bindablePlaces[0]?.id || ''}
                onChange={(e) => setManualWifiPlaceId(e.target.value)}
                className="flex-1 rounded-xl bg-white/85 px-2.5 py-1.5 text-[11px] text-[#291d14] outline-none"
              >
                {bindablePlaces.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.slotCode})</option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  const val = manualWifiValue.trim();
                  if (!val) return;
                  const ok = await adminBindWifiToPlace(manualWifiPlaceId || bindablePlaces[0]?.id || '', {
                    matchMode: manualWifiMode,
                    ssid: manualWifiMode === 'ssid' ? val : null,
                    bssid: manualWifiMode === 'bssid' ? val : null,
                  });
                  if (ok) setManualWifiValue('');
                }}
                className="hp-indigo-btn px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0"
              >
                添加绑定
              </button>
            </div>
          </div>
        )}

        {/* 已生效锚点 */}
        {wifiAnchors.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-[#6b4914]/15">
            <div className="text-[10.5px] font-bold text-[#6d5741]">已生效 Wi-Fi 锚点 ({wifiAnchors.length})</div>
            {wifiAnchors.map((a) => (
              <div key={a.id} className="rounded-xl bg-white/75 px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                <div className="min-w-0">
                  <span className="font-bold text-[#291d14]">{a.ssid || a.bssid}</span>
                  <span className="ml-1.5 text-[10px] text-[#1b4d3e]">
                    → {placeNameMap.get(a.placeId) ?? '地点'}
                    {a.source === 'auto_learned' ? ' · 自学' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void adminDeleteWifiAnchor(a.id)}
                  className="text-[#8f2920] p-1 shrink-0"
                  title="解绑锚点"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {!isAdmin && (
        <div className="hp-parchment-card rounded-3xl p-5 text-center space-y-2 hp-sans">
          <Shield className="w-7 h-7 text-[#9c6e1d] mx-auto" />
          <div className="text-xs font-bold text-[#291d14]">成员/全局规则仅家族管理员可编辑</div>
          <p className="text-[11px] text-[#6d5741]">
            你可以在「活点图」添加自己的宿舍/公司围栏，并在上方绑定你发现的 Wi-Fi。
          </p>
        </div>
      )}

      {isAdmin && (
        <>
          {/* 家庭名称 + 家庭号密码 + 全局 C↔B 双态 */}
          <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#291d14]">家庭名称与视野魔法</span>
              {config?.serverUrl && (
                <a
                  href={config.serverUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-[#1b4d3e] font-bold flex items-center gap-0.5"
                >
                  Web 后台 <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <div className="text-[10.5px] text-[#6d5741] bg-[#291d14]/6 rounded-xl px-2.5 py-1.5">
              当前家庭号：<b className="font-mono text-[#1b4d3e]">{clockState?.family.familyCode || config?.familyCode || 'family1'}</b>
              {clockState?.family.hasAdminPassword ? ' · 已设独立密码' : ' · 未设独立密码'}
            </div>
            <div className="flex gap-2">
              <input
                value={familyNameInput}
                onChange={(e) => setFamilyNameInput(e.target.value)}
                placeholder="家庭名称"
                className="flex-1 min-w-0 rounded-xl bg-white/80 px-3 py-2 text-xs text-[#291d14] outline-none"
              />
              <button
                type="button"
                onClick={() => familyNameInput.trim() && void adminUpdateRules({ name: familyNameInput.trim() })}
                className="hp-brass-frame text-[#efd492] px-3 rounded-xl text-xs font-bold shrink-0"
              >
                改名
              </button>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[#6b4914]/15">
              <div className="text-[10.5px] font-bold text-[#6d5741] flex items-center gap-1">
                <KeyRound className="w-3 h-3 text-[#9c6e1d]" /> 本家庭账号与独立管理员密码
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <input
                  value={credFamilyCode}
                  onChange={(e) => setCredFamilyCode(e.target.value)}
                  placeholder="家庭号（如 family1）"
                  className="rounded-xl bg-white/80 px-2.5 py-1.5 font-mono text-[#291d14] outline-none"
                />
                <input
                  type="password"
                  value={credNewPassword}
                  onChange={(e) => setCredNewPassword(e.target.value)}
                  placeholder="新密码（留空不改）"
                  className="rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await adminUpdateFamilyCredentials({
                    familyCode: credFamilyCode.trim() || undefined,
                    newPassword: credNewPassword.trim() || undefined,
                  });
                  if (ok) setCredNewPassword('');
                }}
                className="w-full py-1.5 rounded-xl hp-emerald-btn text-[11px] font-bold"
              >
                保存家庭号与独立密码
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void adminToggleVisibilityMode('clock_only')}
                className={`rounded-2xl p-3 text-left transition ${
                  vis === 'clock_only' ? 'hp-emerald-btn' : 'bg-[#291d14]/8 text-[#291d14]'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-1">
                  <EyeOff className="w-3.5 h-3.5" /> C · 隐形斗篷
                </div>
                <div className={`text-[10px] mt-1 ${vis === 'clock_only' ? 'text-[#f8efd9]/80' : 'text-[#6d5741]'}`}>
                  普通成员仅看表盘指针
                </div>
              </button>
              <button
                type="button"
                onClick={() => void adminToggleVisibilityMode('family_map')}
                className={`rounded-2xl p-3 text-left transition ${
                  vis === 'family_map' ? 'hp-indigo-btn' : 'bg-[#291d14]/8 text-[#291d14]'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> B · 活点地图
                </div>
                <div className={`text-[10px] mt-1 ${vis === 'family_map' ? 'text-[#f8efd9]/80' : 'text-[#6d5741]'}`}>
                  全家可在地图上互看位置
                </div>
              </button>
            </div>
          </div>

          {/* 猫头鹰绑定密信 */}
          {inviteCard && (
            <div className="hp-brass-frame rounded-3xl p-4 text-center space-y-2 hp-sans relative overflow-hidden">
              <picture className="block w-14 h-14 mx-auto">
                <source srcSet={waxSealWebp} type="image/webp" />
                <img
                  src={waxSealPng}
                  alt="火漆印章"
                  draggable={false}
                  className="w-full h-full object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
                />
              </picture>
              <div className="text-[11px] text-[#efd492]">猫头鹰绑定密信 · {inviteCard.name}</div>
              <div className="text-3xl font-mono font-bold tracking-[0.28em] text-[#fff6e0]">
                {inviteCard.code}
              </div>
              <button
                type="button"
                onClick={() => {
                  const text = `韦斯莱魔法时钟绑定信息\n成员：${inviteCard.name}\n邀请码：${inviteCard.code}${config?.serverUrl ? `\n服务地址：${config.serverUrl}` : ''}`;
                  void navigator.clipboard.writeText(text);
                  showToast('已复制绑定密信，可直接发给家人');
                }}
                className="hp-wax-seal px-4 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> 复制密信
              </button>
            </div>
          )}

          {/* 家族成员完整管理（改名 / 配色 / 角色 / 解绑设备 / 删除 / 派发密信） */}
          <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
            <div className="font-bold text-sm text-[#291d14]">家族成员管理 ({adminMembers.length})</div>
            <div className="flex gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="新增成员称呼（如：妈妈/女友）"
                className="flex-1 min-w-0 rounded-xl bg-white/80 px-3 py-2 text-xs text-[#291d14] outline-none"
              />
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="w-9 h-9 rounded-lg bg-white/80 p-1 cursor-pointer shrink-0"
              />
              <button
                type="button"
                onClick={() => {
                  void adminAddMember(newName, newColor);
                  setNewName('');
                }}
                className="hp-wax-seal px-3 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 加人
              </button>
            </div>

            <div className="space-y-2">
              {adminMembers.map((m) => {
                const isEditing = editingMemberId === m.id;
                return (
                  <div key={m.id} className="rounded-2xl bg-white/75 p-2.5 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-7 h-7 rounded-full text-white font-bold flex items-center justify-center border border-[#efd492] shrink-0"
                          style={{ background: m.avatarColor }}
                        >
                          {m.name.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-[#291d14] truncate flex items-center gap-1">
                            {m.name}
                            {m.role === 'admin' && (
                              <span className="text-[9px] px-1 py-0.5 rounded bg-[#c9973e]/25 text-[#6b4914]">管理员</span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#6d5741] truncate">
                            {m.hasBoundDevice ? m.deviceName || '已绑定' : '待绑定'}
                            {m.batteryLevel != null ? ` · ${m.batteryLevel}%` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingMemberId(null) : startEditMember(m))}
                          className="p-1.5 rounded-full bg-[#291d14]/10 text-[#291d14]"
                          title="编辑姓名/颜色/角色"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const code = await adminGenerateInvite(m.id);
                            if (code) setInviteCard({ name: m.name, code });
                          }}
                          className="hp-wax-seal px-2.5 py-1 rounded-full text-[10px] font-bold"
                        >
                          派发密信
                        </button>
                        {m.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`确定移除成员「${m.name}」吗？其手机令牌将立即失效。`)) {
                                void adminDeleteMember(m.id);
                              }
                            }}
                            className="p-1.5 rounded-full bg-[#8f2920]/10 text-[#8f2920]"
                            title="删除成员"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <div className="rounded-xl bg-[#f4e8cf]/85 p-2 space-y-2 border border-[#c9973e]/30">
                        <div className="flex gap-1.5">
                          <input
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="新称呼"
                            className="flex-1 min-w-0 rounded-lg bg-white px-2.5 py-1.5 text-xs text-[#291d14] outline-none"
                          />
                          <input
                            type="color"
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value)}
                            className="w-8 h-8 rounded-lg bg-white p-0.5 cursor-pointer shrink-0"
                          />
                          <select
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as 'admin' | 'member')}
                            className="rounded-lg bg-white px-1.5 py-1 text-[10px] text-[#291d14] outline-none"
                          >
                            <option value="member">成员</option>
                            <option value="admin">管理员</option>
                          </select>
                        </div>
                        <div className="flex justify-between gap-1.5">
                          {m.hasBoundDevice && m.id !== config?.memberId ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`确定解绑「${m.name}」当前手机设备吗？解绑后可重发邀请码。`)) {
                                  void adminUpdateMemberProfile(m.id, { unbindDevice: true });
                                }
                              }}
                              className="px-2 py-1 rounded-lg bg-[#8f2920]/12 text-[#8f2920] text-[10px] font-bold"
                            >
                              解绑旧设备
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="px-2.5 py-1 rounded-lg bg-[#291d14]/10 text-[#6d5741] text-[10px] font-bold"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!editName.trim()) return;
                                const ok = await adminUpdateMemberProfile(m.id, {
                                  name: editName.trim(),
                                  avatarColor: editColor,
                                  role: editRole,
                                });
                                if (ok) setEditingMemberId(null);
                              }}
                              className="px-3 py-1 rounded-lg hp-emerald-btn text-[10px] font-bold"
                            >
                              保存修改
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={m.trackingMode}
                        onChange={(e) => void adminSwitchMemberMode(m.id, e.target.value as 'inherit' | TrackingMode)}
                        className="rounded-lg bg-[#e6d1a8]/65 px-2 py-1 text-[10px] text-[#291d14] outline-none"
                      >
                        <option value="inherit">保活：跟随全局</option>
                        <option value="mode_a">保活：A 常驻守候</option>
                        <option value="mode_b">保活：B 隐形被动</option>
                      </select>
                      <select
                        value={m.mapVisibilityOverride}
                        onChange={(e) =>
                          void adminSwitchMemberVisibility(m.id, e.target.value as 'inherit' | VisibilityMode)
                        }
                        className="rounded-lg bg-[#e6d1a8]/65 px-2 py-1 text-[10px] text-[#291d14] outline-none"
                      >
                        <option value="inherit">视野：跟随全局</option>
                        <option value="clock_only">视野：C 隐形斗篷</option>
                        <option value="family_map">视野：B 活点可见</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 自定义表盘槽位 */}
          <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
            <div className="font-bold text-sm text-[#291d14]">表盘槽位管理 ({clockState?.slots.length ?? 0})</div>
            <div className="flex gap-1.5 text-xs">
              <input
                value={newSlotCode}
                onChange={(e) => setNewSlotCode(e.target.value)}
                placeholder="code如lab"
                className="w-24 rounded-xl bg-white/80 px-2.5 py-2 text-[#291d14] outline-none"
              />
              <input
                value={newSlotLabel}
                onChange={(e) => setNewSlotLabel(e.target.value)}
                placeholder="名称如实验室"
                className="flex-1 min-w-0 rounded-xl bg-white/80 px-2.5 py-2 text-[#291d14] outline-none"
              />
              <input
                type="color"
                value={newSlotColor}
                onChange={(e) => setNewSlotColor(e.target.value)}
                className="w-9 h-9 rounded-lg bg-white/80 p-1 cursor-pointer shrink-0"
              />
              <button
                type="button"
                onClick={async () => {
                  const ok = await adminCreateSlot(newSlotCode, newSlotLabel, newSlotColor);
                  if (ok) {
                    setNewSlotCode('');
                    setNewSlotLabel('');
                  }
                }}
                className="hp-emerald-btn px-3 rounded-xl font-bold shrink-0"
              >
                加槽位
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(clockState?.slots ?? []).map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-bold text-[#291d14]"
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
                  {s.label}
                  {!s.isSystem && (
                    <button
                      type="button"
                      onClick={() => void adminDeleteSlot(s.id)}
                      className="text-[#8f2920] hover:opacity-75"
                      title="删除自定义槽位"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>

          {/* 智能位置识别规则 */}
          <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
            <div className="font-bold text-sm text-[#291d14] flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-[#9c6e1d]" />
              智能位置识别规则
            </div>
            <div className="rounded-xl bg-[#291d14]/6 p-2.5 text-[10.5px] text-[#54402d] leading-relaxed">
              优先级：<b>Wi-Fi 锚点</b> ＞ <b>小面积围栏</b>（宿舍/实验室自动优于学校）＞ <b>跨市远行</b> ＞ <b>校外超 {outingKmInput || 5}km 或停靠 POI 出去玩（显示店名）</b> ＞ <b>在路上</b>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">常驻城市（跨市判定）</span>
                <input value={homeCityInput} onChange={(e) => setHomeCityInput(e.target.value)} placeholder="如：广州市" className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">出去玩阈值（km）</span>
                <input type="number" step="0.5" value={outingKmInput} onChange={(e) => setOutingKmInput(e.target.value)} className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">远行兜底距离（km）</span>
                <input type="number" value={awayKmInput} onChange={(e) => setAwayKmInput(e.target.value)} className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">在路上速度（m/s）</span>
                <input type="number" step="0.1" value={speedInput} onChange={(e) => setSpeedInput(e.target.value)} className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">基础心跳（分钟）</span>
                <input type="number" value={hbInput} onChange={(e) => setHbInput(e.target.value)} className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#6d5741] font-bold">离线超时（分钟）</span>
                <input type="number" value={offlineInput} onChange={(e) => setOfflineInput(e.target.value)} className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none" />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="text-[10px] text-[#6d5741] font-bold">高德 Web POI Key（可选，留空自动免费识别中文 POI）</span>
                <input
                  value={amapKeyInput}
                  onChange={(e) => setAmapKeyInput(e.target.value)}
                  placeholder={clockState?.family.hasAmapWebKey ? '已配置（留空保持不变）' : '可选填入高德 Web 服务 Key'}
                  className="w-full rounded-xl bg-white/80 px-2.5 py-1.5 text-[#291d14] outline-none"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#291d14] cursor-pointer">
              <input
                type="checkbox"
                checked={autoLearnInput}
                onChange={(e) => setAutoLearnInput(e.target.checked)}
                className="accent-[#1b4d3e] w-4 h-4"
              />
              围栏内稳定 Wi-Fi 自动学习晋升为省电锚点
            </label>
            <button
              type="button"
              onClick={() =>
                void adminUpdateRules({
                  heartbeatMinutes: Math.max(15, Math.min(120, Number(hbInput) || 25)),
                  minDisplacementM: Math.max(50, Math.min(2000, Number(dispInput) || 150)),
                  travelSpeedMps: Math.max(0.8, Math.min(30, Number(speedInput) || 2.2)),
                  outingDistanceKm: Math.max(0.5, Math.min(50, Number(outingKmInput) || 5)),
                  awayTripDistanceKm: Math.max(5, Math.min(500, Number(awayKmInput) || 30)),
                  staleOfflineMinutes: Math.max(30, Math.min(1440, Number(offlineInput) || 180)),
                  homeCity: homeCityInput.trim() || null,
                  ...(amapKeyInput.trim() ? { amapWebKey: amapKeyInput.trim() } : {}),
                  autoLearnWifi: autoLearnInput,
                })
              }
              className="w-full py-2 rounded-full hp-wax-seal text-xs font-bold"
            >
              保存规则并立即重算状态
            </button>
          </div>
        </>
      )}
    </div>
  );
}
