import { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Clock,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Map as MapIcon,
  MapPin,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ScrollText,
  Sparkles,
  Wifi,
} from 'lucide-react';
import studyBgMobileJpg from './assets/art/study-bg-mobile.jpg';
import studyBgMobileWebp from './assets/art/study-bg-mobile.webp';
import waxSealPng from './assets/art/wax-seal.png';
import waxSealWebp from './assets/art/wax-seal.webp';
import { AdminScrollView } from './components/AdminScrollView';
import { MarauderMapView } from './components/MarauderMapView';
import { PowerEngineView } from './components/PowerEngineView';
import { WeasleyClockDial } from './components/WeasleyClockDial';
import { useClockStore, type AppTab } from './store/useClockStore';
import { DEFAULT_SERVER_URL } from './types';

function formatAgo(ts: number | null | undefined): string {
  if (!ts) return '待上线';
  const m = Math.round((Date.now() - ts) / 60_000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  if (m < 1440) return `${Math.round(m / 60)} 小时前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

export function App() {
  const config = useClockStore((s) => s.config);
  const savedLogin = useClockStore((s) => s.savedLogin);
  const demoMode = useClockStore((s) => s.demoMode);
  const activeTab = useClockStore((s) => s.activeTab);
  const loading = useClockStore((s) => s.loading);
  const clockState = useClockStore((s) => s.clockState);
  const selectedMemberId = useClockStore((s) => s.selectedMemberId);
  const toast = useClockStore((s) => s.toast);

  const hydrateFromNative = useClockStore((s) => s.hydrateFromNative);
  const updateSavedLogin = useClockStore((s) => s.updateSavedLogin);
  const setActiveTab = useClockStore((s) => s.setActiveTab);
  const setSelectedMemberId = useClockStore((s) => s.setSelectedMemberId);
  const setFocusCoord = useClockStore((s) => s.setFocusCoord);
  const enterDemoMode = useClockStore((s) => s.enterDemoMode);
  const exitDemoMode = useClockStore((s) => s.exitDemoMode);
  const shuffleDemoStates = useClockStore((s) => s.shuffleDemoStates);
  const toggleDemoVisibility = useClockStore((s) => s.toggleDemoVisibility);
  const registerFamilyAndBind = useClockStore((s) => s.registerFamilyAndBind);
  const bootstrapAndBind = useClockStore((s) => s.bootstrapAndBind);
  const bindAsAdmin = useClockStore((s) => s.bindAsAdmin);
  const bindByInvite = useClockStore((s) => s.bindByInvite);
  const refreshState = useClockStore((s) => s.refreshState);
  const triggerReportNow = useClockStore((s) => s.triggerReportNow);
  const toggleSharePaused = useClockStore((s) => s.toggleSharePaused);
  const switchAccount = useClockStore((s) => s.switchAccount);
  const updateInfo = useClockStore((s) => s.updateInfo);
  const updateDownloading = useClockStore((s) => s.updateDownloading);
  const updateProgress = useClockStore((s) => s.updateProgress);
  const checkAppUpdate = useClockStore((s) => s.checkAppUpdate);
  const startAppUpdate = useClockStore((s) => s.startAppUpdate);
  const dismissAppUpdate = useClockStore((s) => s.dismissAppUpdate);

  const [authMode, setAuthMode] = useState<'invite' | 'admin' | 'register' | 'bootstrap'>(
    savedLogin.authMode === 'bootstrap' ? 'register' : savedLogin.authMode
  );
  const [serverUrl, setServerUrl] = useState(savedLogin.serverUrl || DEFAULT_SERVER_URL);
  const [familyCode, setFamilyCode] = useState(savedLogin.familyCode || '');
  const [secretOrCode, setSecretOrCode] = useState(savedLogin.secretOrCode);
  const [familyName, setFamilyName] = useState(savedLogin.familyName);
  const [adminName, setAdminName] = useState(savedLogin.adminName);
  const [registerCode, setRegisterCode] = useState('');
  const [rememberCreds, setRememberCreds] = useState(savedLogin.remember);

  useEffect(() => {
    void hydrateFromNative();
  }, [hydrateFromNative]);

  useEffect(() => {
    if (savedLogin.serverUrl && !serverUrl) setServerUrl(savedLogin.serverUrl);
    if (savedLogin.familyCode && !familyCode) setFamilyCode(savedLogin.familyCode);
    if (savedLogin.secretOrCode && !secretOrCode) setSecretOrCode(savedLogin.secretOrCode);
    setRememberCreds(savedLogin.remember);
  }, [savedLogin.serverUrl, savedLogin.familyCode, savedLogin.secretOrCode, savedLogin.remember]);

  // 启动自动拉取 + 前台 180 秒低频轻量轮询（仅拉 /api/clock/state），切后台立即停表保电
  useEffect(() => {
    if (!config || demoMode) return;
    void refreshState(true, 'all');
    void checkAppUpdate(false);

    let timer: number | null = null;
    const startTimer = () => {
      if (timer !== null) return;
      timer = window.setInterval(() => {
        if (!document.hidden) void refreshState(true, 'clock');
      }, 180_000);
    };
    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) stopTimer();
      else {
        void refreshState(true, 'clock');
        void checkAppUpdate(false);
        startTimer();
      }
    };
    startTimer();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [config, demoMode, refreshState, checkAppUpdate]);

  // 切到活点图 / 密信页时才按需拉取围栏或管理数据，减少首页常驻耗电
  useEffect(() => {
    if (!config || demoMode) return;
    if (activeTab === 'map') void refreshState(true, 'places');
    else if (activeTab === 'admin') void refreshState(true, 'admin');
  }, [activeTab, config, demoMode, refreshState]);

  const isEntered = Boolean(config?.deviceToken) || demoMode;

  // 未绑定入口：霍格沃茨封印登录台 + 免服务器演示模式
  if (!isEntered) {
    return (
      <div className="relative w-full h-full bg-[#14100d] overflow-y-auto hp-scroll flex items-center justify-center p-4 hp-safe-top hp-safe-bottom">
        {/* 独立固定竖屏星空魔法书房背景（消除 background-attachment: fixed 耗电与拉伸） */}
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#14100d]">
          <picture className="w-full h-full block">
            <source srcSet={studyBgMobileWebp} type="image/webp" />
            <img
              src={studyBgMobileJpg}
              alt=""
              draggable={false}
              decoding="async"
              className="w-full h-full object-cover object-top opacity-90"
            />
          </picture>
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 24%, rgba(215, 168, 82, 0.14) 0%, rgba(20, 14, 10, 0.42) 55%, rgba(12, 9, 6, 0.82) 100%)',
            }}
          />
        </div>
        <div className="relative z-10 w-full max-w-sm space-y-4">
          <div className="text-center space-y-2">
            <picture className="block w-20 h-20 mx-auto">
              <source srcSet={waxSealWebp} type="image/webp" />
              <img
                src={waxSealPng}
                alt="火漆封印"
                draggable={false}
                className="w-full h-full object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.72)]"
              />
            </picture>
            <h1 className="text-2xl font-bold text-[#f4e8cf] tracking-[0.14em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]">韦斯莱魔法时钟</h1>
            <p className="text-[11px] text-[#c7b494] hp-sans">
              独立极低功耗安卓守护 · 活点地图与隐形斗篷
            </p>
          </div>

          <div className="hp-parchment-card rounded-3xl p-5 space-y-3.5 hp-sans">
            <div className="grid grid-cols-3 gap-1 bg-[#291d14]/10 p-1 rounded-full text-[11px] font-bold">
              {([
                { id: 'invite', label: '邀请码' },
                { id: 'admin', label: '管理员' },
                { id: 'register', label: '创建家庭' },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAuthMode(item.id)}
                  className={`py-1.5 rounded-full transition ${
                    authMode === item.id ? 'hp-emerald-btn' : 'text-[#6d5741]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="space-y-1">
                <input
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="服务器地址（如 https://your-clock.pages.dev）"
                  className="w-full rounded-2xl bg-white/80 px-3.5 py-2.5 text-[#291d14] outline-none"
                />
                <div className="flex items-center justify-between px-1 text-[10px] text-[#6d5741]">
                  <span>请输入自建或家人分享的服务器地址</span>
                  {DEFAULT_SERVER_URL && serverUrl.trim() !== DEFAULT_SERVER_URL && (
                    <button
                      type="button"
                      onClick={() => setServerUrl(DEFAULT_SERVER_URL)}
                      className="text-[#1b4d3e] font-bold underline"
                    >
                      恢复默认
                    </button>
                  )}
                </div>
              </div>

              {authMode === 'admin' && (
                <input
                  value={familyCode}
                  onChange={(e) => setFamilyCode(e.target.value)}
                  placeholder="家庭号（如 lin2026，老家庭默认 family1）"
                  className="w-full rounded-2xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none"
                />
              )}

              {(authMode === 'register' || authMode === 'bootstrap') && (
                <>
                  {authMode === 'register' && (
                    <input
                      value={familyCode}
                      onChange={(e) => setFamilyCode(e.target.value)}
                      placeholder="设置家庭号（3-32位字母/数字，如 lin2026）"
                      className="w-full rounded-2xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none"
                    />
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={familyName}
                      onChange={(e) => setFamilyName(e.target.value)}
                      placeholder="家庭名称"
                      className="rounded-2xl bg-white/80 px-3 py-2 text-[#291d14] outline-none"
                    />
                    <input
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="你的称呼"
                      className="rounded-2xl bg-white/80 px-3 py-2 text-[#291d14] outline-none"
                    />
                  </div>
                </>
              )}

              <input
                type={authMode === 'invite' ? 'text' : 'password'}
                value={secretOrCode}
                onChange={(e) => setSecretOrCode(e.target.value)}
                placeholder={
                  authMode === 'invite'
                    ? '输入 6 位猫头鹰邀请码'
                    : authMode === 'register'
                    ? '设置管理员密码（至少 6 位）'
                    : authMode === 'bootstrap'
                    ? '输入自建 ADMIN_SECRET 密钥'
                    : '输入家庭管理员密码（老家庭可填原密钥）'
                }
                className="w-full rounded-2xl bg-white/80 px-3.5 py-2.5 font-mono text-[#291d14] outline-none"
              />

              {authMode === 'register' && (
                <input
                  value={registerCode}
                  onChange={(e) => setRegisterCode(e.target.value)}
                  placeholder="建家暗号（仅服务器要求时填写，默认留空）"
                  className="w-full rounded-2xl bg-white/80 px-3.5 py-2 text-[#291d14] outline-none"
                />
              )}

              <label className="flex items-center gap-2 text-[11px] text-[#6d5741] px-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberCreds}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberCreds(checked);
                    updateSavedLogin({ remember: checked, serverUrl, familyCode, secretOrCode, familyName, adminName, authMode });
                  }}
                  className="accent-[#1b4d3e] w-3.5 h-3.5"
                />
                记住服务地址与凭据（覆盖升级免重设）
              </label>
            </div>

            <button
              type="button"
              disabled={
                loading ||
                !serverUrl.trim() ||
                !secretOrCode.trim() ||
                (authMode === 'register' && (!familyCode.trim() || !familyName.trim() || !adminName.trim()))
              }
              onClick={() => {
                updateSavedLogin({ remember: rememberCreds, serverUrl, familyCode, secretOrCode, familyName, adminName, authMode });
                if (authMode === 'invite') void bindByInvite(serverUrl, secretOrCode);
                else if (authMode === 'admin') void bindAsAdmin(serverUrl, familyCode, secretOrCode);
                else if (authMode === 'register') {
                  void registerFamilyAndBind(serverUrl, {
                    familyCode,
                    familyName,
                    adminName,
                    password: secretOrCode,
                    registerCode,
                  });
                } else {
                  void bootstrapAndBind(serverUrl, secretOrCode, familyName, adminName);
                }
              }}
              className="w-full py-2.5 rounded-full hp-wax-seal text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {authMode === 'invite'
                ? '兑换密信并开启守护'
                : authMode === 'admin'
                ? '管理员封印进入'
                : authMode === 'register'
                ? '创建独立家庭并启封'
                : '自建初始化并启封'}
            </button>
          </div>

          <button
            type="button"
            onClick={enterDemoMode}
            className="w-full py-2.5 rounded-full hp-brass-frame text-[#efd492] text-xs font-bold flex items-center justify-center gap-1.5 hp-sans"
          >
            <Sparkles className="w-4 h-4" />
            免服务器体验：韦斯莱陋居演示表盘
          </button>
        </div>

        {toast && (
          <div className={`fixed top-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full text-xs font-bold text-white shadow-xl hp-sans ${toast.tone === 'err' ? 'bg-[#8f2920]' : 'bg-[#1b4d3e]'}`}>
            {toast.text}
          </div>
        )}
      </div>
    );
  }

  const selectedMember =
    clockState?.members.find((m) => m.id === selectedMemberId) ?? clockState?.members[0] ?? null;
  const sharePaused = clockState?.requester.sharePaused ?? false;
  const isMapMode = clockState?.family.visibilityMode === 'family_map';

  const navItems: Array<{ id: AppTab; label: string; Icon: typeof Clock }> = [
    { id: 'clock', label: '魔法钟', Icon: Clock },
    { id: 'map', label: '活点图', Icon: MapIcon },
    { id: 'power', label: '守护咒', Icon: BatteryCharging },
    { id: 'admin', label: '密信', Icon: ScrollText },
  ];

  return (
    <div className="w-full h-full bg-[#14100d] relative overflow-hidden">
      {/* 独立固定竖屏星空魔法书房背景 */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#14100d]">
        <picture className="w-full h-full block">
          <source srcSet={studyBgMobileWebp} type="image/webp" />
          <img
            src={studyBgMobileJpg}
            alt=""
            draggable={false}
            decoding="async"
            className="w-full h-full object-cover object-top opacity-88"
          />
        </picture>
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 22%, rgba(215, 168, 82, 0.14) 0%, rgba(20, 14, 10, 0.45) 58%, rgba(12, 9, 6, 0.85) 100%)',
          }}
        />
      </div>
      <div className="relative z-10 w-full h-full">
      {activeTab === 'clock' && (
        <div className="h-full overflow-y-auto hp-scroll p-4 pb-28 hp-safe-top max-w-md mx-auto space-y-4">
          {/* 顶栏标题 */}
          <div className="flex items-center justify-between pt-1">
            <div>
              <h1 className="text-lg font-bold text-[#efd492] tracking-wider">
                {clockState?.family.name ?? config?.familyName ?? '韦斯莱魔法时钟'}
              </h1>
              <div className="text-[10px] text-[#c7b494] hp-sans flex items-center gap-1.5">
                {isMapMode ? (
                  <><Eye className="w-3 h-3 text-[#8ab4f8]" /> B · 活点地图互看</>
                ) : (
                  <><EyeOff className="w-3 h-3 text-[#efd492]" /> C · 隐形斗篷隐私</>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {demoMode && (
                <button
                  type="button"
                  onClick={toggleDemoVisibility}
                  className="px-2.5 py-1.5 rounded-full hp-brass-frame text-[10px] text-[#efd492] font-bold hp-sans"
                >
                  切 C↔B
                </button>
              )}
              <button
                type="button"
                onClick={() => (demoMode ? shuffleDemoStates() : void refreshState(false))}
                className="w-8 h-8 rounded-full hp-brass-frame text-[#efd492] flex items-center justify-center"
                title={demoMode ? '随机拨动指针' : '刷新'}
              >
                {demoMode ? (
                  <Sparkles className="w-4 h-4" />
                ) : (
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (demoMode) {
                    exitDemoMode();
                  } else if (window.confirm('返回登录页以切换账号或重新绑定？（已记住的地址与凭据会保留）')) {
                    void switchAccount();
                  }
                }}
                className="w-8 h-8 rounded-full hp-brass-frame text-[#d9c49c] flex items-center justify-center"
                title="返回登录页 / 切换账号"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 发现 GitHub 新版本时的自动推送提示条 */}
          {updateInfo && (
            <div className="hp-parchment-card rounded-2xl p-3 flex items-center justify-between gap-2 hp-sans">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1b4d3e] flex items-center gap-1">
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  发现新版本 {updateInfo.tagName}
                </div>
                <div className="text-[10px] text-[#6d5741] truncate">
                  {updateDownloading
                    ? `正在下载更新… ${updateProgress}%`
                    : '点击即可覆盖安装，保留全部数据与登录态'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={updateDownloading}
                  onClick={() => void startAppUpdate()}
                  className="hp-wax-seal px-3 py-1 rounded-full text-[10.5px] font-bold disabled:opacity-60"
                >
                  {updateDownloading ? `${updateProgress}%` : '立即更新'}
                </button>
                {!updateDownloading && (
                  <button
                    type="button"
                    onClick={dismissAppUpdate}
                    className="text-[10px] text-[#6d5741] px-1"
                  >
                    稍后
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 深胡桃木烫金展台托起电影级韦斯莱魔法时钟 */}
          <div className="hp-brass-frame rounded-[32px] p-4 flex flex-col items-center relative">
            {/* 四角黄铜折角饰件 */}
            <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t-2 border-l-2 border-[#efd492]/60 rounded-tl-sm" />
            <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t-2 border-r-2 border-[#efd492]/60 rounded-tr-sm" />
            <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b-2 border-l-2 border-[#efd492]/60 rounded-bl-sm" />
            <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b-2 border-r-2 border-[#efd492]/60 rounded-br-sm" />

            {clockState ? (
              <WeasleyClockDial
                slots={clockState.slots}
                members={clockState.members}
                selectedMemberId={selectedMember?.id ?? null}
                onSelectMember={(id) => setSelectedMemberId(id)}
                size={316}
              />
            ) : (
              <div className="py-20 text-xs text-[#efd492] hp-sans">正在唤醒魔法表盘…</div>
            )}

            {/* 选中成员缎带条 */}
            {selectedMember && (
              <div className="w-full mt-2 pt-3 border-t border-[#c9973e]/25 flex items-center justify-between gap-2 hp-sans">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#f4e8cf] truncate">
                    {selectedMember.name} · {selectedMember.statusNote}
                  </div>
                  <div className="text-[10px] text-[#c7b494]">
                    {formatAgo(selectedMember.reportedAt)}
                    {selectedMember.batteryLevel != null ? ` · 电量 ${selectedMember.batteryLevel}%` : ''}
                    {selectedMember.isCharging ? ' 充电中' : ''}
                  </div>
                  {(selectedMember.reason || selectedMember.accuracyM != null) && (
                    <div className="text-[9.5px] text-[#efd492]/80 truncate">
                      依据：{selectedMember.reason ?? '自动'}
                      {selectedMember.accuracyM != null ? ` · ±${Math.round(selectedMember.accuracyM)}m` : ''}
                      {selectedMember.wifiSsid ? ` · ${selectedMember.wifiSsid}` : ''}
                    </div>
                  )}
                  {selectedMember.positioningMethods && selectedMember.positioningMethods.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {selectedMember.positioningMethods.includes('wifi') && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1b4d3e]/80 text-[#e9f7f2] border border-[#efd492]/35 text-[9px] font-bold">
                          <Wifi className="w-2.5 h-2.5" /> Wi-Fi 锁定
                        </span>
                      )}
                      {selectedMember.positioningMethods.includes('location') && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#233d63]/85 text-[#e8f0fc] border border-[#efd492]/35 text-[9px] font-bold">
                          <MapPin className="w-2.5 h-2.5" /> 位置定位
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {selectedMember.canSeeMap &&
                  typeof selectedMember.lonWgs84 === 'number' &&
                  typeof selectedMember.latWgs84 === 'number' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFocusCoord({
                          lon: selectedMember.lonWgs84!,
                          lat: selectedMember.latWgs84!,
                        });
                        setActiveTab('map');
                      }}
                      className="hp-wax-seal px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0"
                    >
                      活点定位
                    </button>
                  )}
              </div>
            )}
          </div>

          {/* 快捷动作按钮 */}
          <div className="grid grid-cols-2 gap-2.5 hp-sans">
            <button
              type="button"
              onClick={() => void triggerReportNow()}
              className="py-2.5 rounded-full hp-emerald-btn text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5" />
              {demoMode ? '随机施法拨动' : '立即上报位置'}
            </button>
            <button
              type="button"
              onClick={() => (demoMode ? exitDemoMode() : void toggleSharePaused())}
              className={`py-2.5 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 ${
                sharePaused || demoMode ? 'hp-wax-seal' : 'hp-brass-frame text-[#efd492]'
              }`}
            >
              {demoMode ? (
                '退出演示返回绑定'
              ) : sharePaused ? (
                <><PlayCircle className="w-3.5 h-3.5" /> 恢复共享</>
              ) : (
                <><PauseCircle className="w-3.5 h-3.5" /> 暂停共享</>
              )}
            </button>
          </div>

          {/* 成员羊皮纸状态卷轴列表 */}
          <div className="space-y-2 hp-sans">
            {clockState?.members.map((m) => (
              <div
                key={m.id}
                onClick={() => setSelectedMemberId(m.id)}
                className={`hp-parchment-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                  selectedMember?.id === m.id ? 'ring-2 ring-[#efd492]' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-9 h-9 rounded-full text-white text-xs font-bold flex items-center justify-center border-2 border-[#c9973e] shrink-0"
                    style={{ background: m.avatarColor }}
                  >
                    {m.name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#291d14] truncate">
                      {m.name} · {m.statusNote}
                    </div>
                    <div className="text-[10px] text-[#6d5741]">
                      {formatAgo(m.reportedAt)}
                      {m.batteryLevel != null ? ` · ${m.batteryLevel}%` : ''}
                      {m.wifiSsid ? ` · ${m.wifiSsid}` : ''}
                    </div>
                    {m.positioningMethods && m.positioningMethods.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {m.positioningMethods.includes('wifi') && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1b4d3e]/12 text-[#1b4d3e] text-[9px] font-bold">
                            <Wifi className="w-2.5 h-2.5" /> Wi-Fi
                          </span>
                        )}
                        {m.positioningMethods.includes('location') && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#233d63]/12 text-[#233d63] text-[9px] font-bold">
                            <MapPin className="w-2.5 h-2.5" /> 位置
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {m.canSeeMap && typeof m.lonWgs84 === 'number' && typeof m.latWgs84 === 'number' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFocusCoord({ lon: m.lonWgs84!, lat: m.latWgs84! });
                      setActiveTab('map');
                    }}
                    className="p-2 rounded-full hp-indigo-btn shrink-0"
                    title="在活点地图上查看"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'map' && <MarauderMapView />}
      {activeTab === 'power' && <PowerEngineView />}
      {activeTab === 'admin' && <AdminScrollView />}

      {/* 底部深胡桃木烫金浮动胶囊 Dock */}
      <nav className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-30 hp-brass-frame rounded-full p-1.5 flex items-center gap-1 hp-safe-bottom hp-sans">
        {navItems.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-w-[66px] px-3 py-1.5 rounded-full flex flex-col items-center gap-0.5 text-[10px] font-bold transition ${
                active ? 'hp-wax-seal' : 'text-[#d9c49c] hover:text-[#fff6e0]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {toast && (
        <div
          className={`fixed bottom-[92px] left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 py-2 rounded-full text-xs font-bold text-[#fff6e6] shadow-lg border border-[#efd492]/25 hp-sans max-w-[90vw] truncate ${
            toast.tone === 'err'
              ? 'bg-[#8f2920]/95'
              : toast.tone === 'info'
              ? 'bg-[#233d63]/95'
              : 'bg-[#1b4d3e]/95'
          }`}
        >
          {toast.text}
        </div>
      )}
      </div>
    </div>
  );
}
