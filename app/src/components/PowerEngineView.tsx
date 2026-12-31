import { useEffect } from 'react';
import { Activity, BatteryCharging, Bell, CheckCircle2, Download, Leaf, RefreshCw, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import {
  nativeOpenAppSettings,
  nativeOpenBatterySettings,
  nativeRequestBgLocation,
  nativeRequestFgLocation,
  nativeRequestNotificationPerm,
} from '../services/nativeClock';
import { useClockStore } from '../store/useClockStore';
import type { PowerProfile } from '../types';

function formatAgo(ts: number | undefined): string {
  if (!ts) return '暂无';
  const m = Math.round((Date.now() - ts) / 60_000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  return `${Math.round(m / 60)} 小时前`;
}

export function PowerEngineView() {
  const engineStatus = useClockStore((s) => s.engineStatus);
  const clockState = useClockStore((s) => s.clockState);
  const config = useClockStore((s) => s.config);
  const demoMode = useClockStore((s) => s.demoMode);
  const demoPowerProfile = useClockStore((s) => s.demoPowerProfile);
  const refreshEngineStatus = useClockStore((s) => s.refreshEngineStatus);
  const switchMyTrackingMode = useClockStore((s) => s.switchMyTrackingMode);
  const switchPowerProfile = useClockStore((s) => s.switchPowerProfile);
  const switchAccount = useClockStore((s) => s.switchAccount);
  const unbind = useClockStore((s) => s.unbind);
  const exitDemoMode = useClockStore((s) => s.exitDemoMode);
  const appVersionName = useClockStore((s) => s.appVersionName);
  const updateInfo = useClockStore((s) => s.updateInfo);
  const updateChecking = useClockStore((s) => s.updateChecking);
  const updateDownloading = useClockStore((s) => s.updateDownloading);
  const updateProgress = useClockStore((s) => s.updateProgress);
  const updateMessage = useClockStore((s) => s.updateMessage);
  const checkAppUpdate = useClockStore((s) => s.checkAppUpdate);
  const startAppUpdate = useClockStore((s) => s.startAppUpdate);

  useEffect(() => {
    void refreshEngineStatus();
  }, [refreshEngineStatus]);

  const curMode =
    engineStatus?.trackingMode ?? clockState?.policy.trackingMode ?? config?.preferredTrackingMode ?? 'mode_a';
  const curProfile: PowerProfile = demoMode
    ? demoPowerProfile
    : engineStatus?.powerProfile ?? 'balanced';
  const effectiveHb = demoMode
    ? curProfile === 'ultra'
      ? 45
      : curProfile === 'balanced'
      ? 25
      : 15
    : engineStatus?.effectiveHeartbeatMinutes ?? 25;
  const savedCount = demoMode ? 28 : engineStatus?.savedWakeupsCount ?? 0;
  const wakeupCount = demoMode ? 12 : engineStatus?.wakeupCount ?? 0;
  const wifiFastHits = demoMode ? 9 : engineStatus?.wifiFastHitCount ?? 0;
  const wifiHitRate = wakeupCount > 0 ? Math.round((wifiFastHits * 100) / wakeupCount) : 0;
  const avgWakeupMs = demoMode ? 680 : engineStatus?.avgWakeupMs ?? 0;

  return (
    <div className="h-full overflow-y-auto hp-scroll p-4 pb-28 space-y-4 max-w-md mx-auto">
      <div className="text-center space-y-1 pt-2">
        <h2 className="text-xl font-bold text-[#efd492] tracking-wider">省电守护咒</h2>
        <p className="text-[11px] text-[#c7b494] hp-sans">
          独立原生子进程 <code className="text-[#efd492]">:clock</code> · 纯 AlarmManager 调度 · 零 GPS 主动唤醒
        </p>
      </div>

      {/* 缺少定位权限时顶部醒目提示 */}
      {!demoMode && engineStatus && !engineStatus.fineLocationGranted && (
        <button
          type="button"
          onClick={() => void nativeRequestFgLocation().then(refreshEngineStatus)}
          className="w-full rounded-2xl bg-[#8f2920] border border-[#efd492]/50 text-[#fff6e6] p-3 text-xs font-bold hp-sans text-left"
        >
          ⚠️ 尚未授予精确定位权限，后台静默引擎无法启动！点此立即开启。
        </button>
      )}

      {/* A/B 双模式切换 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
        <div className="flex items-center gap-2 text-sm font-bold text-[#291d14]">
          <BatteryCharging className="w-4 h-4 text-[#1b4d3e]" />
          后台保活模式（随时热切换）
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void switchMyTrackingMode('mode_a')}
            className={`rounded-2xl p-3 text-left transition ${
              curMode === 'mode_a' ? 'hp-emerald-btn' : 'bg-[#291d14]/8 text-[#291d14]'
            }`}
          >
            <div className="font-bold text-xs">A · 常驻守候</div>
            <div className={`text-[10px] mt-1 leading-snug ${curMode === 'mode_a' ? 'text-[#f8efd9]/80' : 'text-[#6d5741]'}`}>
              极低优先级静默通知，国产安卓极难被杀，日均约 0.5%–1.5%
            </div>
          </button>
          <button
            type="button"
            onClick={() => void switchMyTrackingMode('mode_b')}
            className={`rounded-2xl p-3 text-left transition ${
              curMode === 'mode_b' ? 'hp-indigo-btn' : 'bg-[#291d14]/8 text-[#291d14]'
            }`}
          >
            <div className="font-bold text-xs">B · 隐形被动</div>
            <div className={`text-[10px] mt-1 leading-snug ${curMode === 'mode_b' ? 'text-[#f8efd9]/80' : 'text-[#6d5741]'}`}>
              通知栏零常驻条目，纯被动监听与闹钟兜底，极致无打扰
            </div>
          </button>
        </div>
      </div>

      {/* 三档自适应节能策略 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-3 hp-sans">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#291d14]">
            <Leaf className="w-4 h-4 text-[#1b4d3e]" />
            自适应节能档位
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1b4d3e]/12 text-[#1b4d3e]">
            当前心跳 ≈ {effectiveHb} 分钟
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'ultra', title: '超级省电', desc: '合并Doze窗\n极限续航' },
            { id: 'balanced', title: '均衡模式', desc: '日常推荐\n变化秒更' },
            { id: 'responsive', title: '灵敏模式', desc: '较快更新\n出门使用' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void switchPowerProfile(item.id)}
              className={`rounded-2xl p-2.5 text-center transition ${
                curProfile === item.id ? 'hp-emerald-btn' : 'bg-[#291d14]/8 text-[#291d14]'
              }`}
            >
              <div className="font-bold text-xs">{item.title}</div>
              <div
                className={`text-[9.5px] mt-1 whitespace-pre-line leading-tight ${
                  curProfile === item.id ? 'text-[#f8efd9]/80' : 'text-[#6d5741]'
                }`}
              >
                {item.desc}
              </div>
            </button>
          ))}
        </div>
        <div className="text-[10.5px] text-[#6d5741] leading-relaxed">
          已修复 Mode A 双份唤醒冲突；已知 Wi-Fi 稳态、低电量（&lt;20%）及夜间熄屏（00:00–06:30）自动拉长心跳并优先复用 5 分钟内缓存定位。
        </div>
      </div>

      {/* 引擎实时状态 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-2 text-xs hp-sans">
        <div className="font-bold text-[#291d14] flex items-center gap-1.5 mb-1">
          <Wifi className="w-4 h-4 text-[#9c6e1d]" />
          守护引擎实时遥测
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">子进程运行态</span>
          <span className="font-bold text-[#1b4d3e]">{engineStatus?.activeRuntimeMode ?? (demoMode ? 'demo' : '待启动')}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12 gap-2">
          <span className="text-[#6d5741] shrink-0">服务器地址</span>
          <span className="font-mono text-[10.5px] text-[#291d14] truncate max-w-[200px]" title={config?.serverUrl ?? ''}>
            {config?.serverUrl || (demoMode ? '本地演示模式' : '未连接')}
          </span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">累计拦截冗余唤醒</span>
          <span className="font-bold text-[#1b4d3e]">{savedCount} 次</span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">自适应心跳 / 省电态</span>
          <span className="font-medium text-[#291d14]">
            {effectiveHb} 分钟{engineStatus?.isPowerSaveMode ? ' · 系统省电中' : ''}
          </span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">当前 Wi-Fi</span>
          <span className="font-medium text-[#291d14] truncate max-w-[180px]">
            {engineStatus?.currentWifiConnected
              ? engineStatus.currentWifiSsid || '已连接（需开定位读名）'
              : '未连接 Wi-Fi'}
          </span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">已自动学习 Wi-Fi 锚点</span>
          <span className="font-bold text-[#291d14]">{engineStatus?.knownWifiCount ?? clockState?.policy.knownWifiBssids.length ?? 0} 个</span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">断网待补报队列</span>
          <span className="font-bold text-[#291d14]">{engineStatus?.pendingCount ?? 0} 条</span>
        </div>
        <div className="flex justify-between py-1 border-b border-[#6b4914]/12">
          <span className="text-[#6d5741]">上次同步时间</span>
          <span className="font-medium text-[#291d14]">{formatAgo(engineStatus?.lastSentAt)}</span>
        </div>
        <div className="flex justify-between py-1">
          <span className="text-[#6d5741]">持久化后台 Job / 定位总开关</span>
          <span className="font-bold text-[#1b4d3e]">
            {engineStatus?.jobScheduled || demoMode ? 'Job已挂起' : '待调度'} ·{' '}
            {engineStatus?.locationServiceEnabled ?? demoMode ? '定位开' : '定位关'}
          </span>
        </div>
      </div>

      {/* 能耗自测与诊断卡片 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-2.5 text-xs hp-sans">
        <div className="font-bold text-[#291d14] flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-[#1b4d3e]" />
          能耗自测与诊断（真实埋点）
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-white/75 p-2.5">
            <div className="text-base font-bold text-[#1b4d3e]">{wakeupCount}</div>
            <div className="text-[10px] text-[#6d5741]">后台唤醒次数</div>
          </div>
          <div className="rounded-2xl bg-white/75 p-2.5">
            <div className="text-base font-bold text-[#233d63]">{wifiHitRate}%</div>
            <div className="text-[10px] text-[#6d5741]">Wi-Fi快判率</div>
          </div>
          <div className="rounded-2xl bg-white/75 p-2.5">
            <div className="text-base font-bold text-[#9c6e1d]">{avgWakeupMs}ms</div>
            <div className="text-[10px] text-[#6d5741]">均值耗时</div>
          </div>
        </div>
        <div className="text-[10.5px] text-[#6d5741] leading-relaxed">
          已消除前台每次同步并发 4 请求、反复重启原生服务、多层大模糊阴影造成的亮屏高耗电；后台通过系统级持久化 <b>JobScheduler</b> 一瞬间唤醒检查并秒休眠，不唤醒 WebView。
        </div>
      </div>

      {/* 版本与自动更新卡片 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-2.5 text-xs hp-sans">
        <div className="flex items-center justify-between">
          <div className="font-bold text-[#291d14] flex items-center gap-1.5">
            <Download className="w-4 h-4 text-[#9b2d22]" />
            版本与自动更新
          </div>
          <span className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[#291d14]/10 text-[#291d14]">
            v{appVersionName}
          </span>
        </div>
        {updateInfo ? (
          <div className="rounded-2xl bg-[#1b4d3e]/10 p-2.5 space-y-2">
            <div className="font-bold text-[#1b4d3e]">
              发现新版本 {updateInfo.tagName}（可覆盖安装不丢数据）
            </div>
            {updateDownloading && (
              <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden">
                <div
                  className="h-full bg-[#1b4d3e] transition-all"
                  style={{ width: `${updateProgress}%` }}
                />
              </div>
            )}
            <button
              type="button"
              disabled={updateDownloading}
              onClick={() => void startAppUpdate()}
              className="w-full py-2 rounded-full hp-wax-seal text-xs font-bold disabled:opacity-60"
            >
              {updateDownloading ? `正在免代理下载… ${updateProgress}%` : `立即下载并覆盖安装 ${updateInfo.tagName}`}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={updateChecking}
            onClick={() => void checkAppUpdate(true)}
            className="w-full py-2 rounded-full hp-emerald-btn text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
            {updateChecking ? '正在检查 GitHub 最新版本…' : '检查 GitHub 新版本'}
          </button>
        )}
        {updateMessage && (
          <div className="text-[10.5px] text-[#6d5741] leading-relaxed">{updateMessage}</div>
        )}
      </div>

      {/* 国产安卓保活体检清单 */}
      <div className="hp-parchment-card rounded-3xl p-4 space-y-2 text-xs hp-sans">
        <div className="font-bold text-[#291d14] flex items-center gap-1.5 mb-1">
          <ShieldCheck className="w-4 h-4 text-[#1b4d3e]" />
          国产安卓保活权限体检（关 App 持续守护）
        </div>
        <button
          type="button"
          onClick={() => void nativeRequestFgLocation().then(refreshEngineStatus)}
          className="w-full py-2.5 px-3 rounded-2xl bg-white/75 flex items-center justify-between"
        >
          <span className="flex items-center gap-2 text-[#291d14]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#6d5741]" />
            1. 精确位置权限（读坐标与 Wi-Fi）
          </span>
          <span className={`font-bold ${engineStatus?.fineLocationGranted ? 'text-[#1b4d3e]' : 'text-[#9b2d22]'}`}>
            {engineStatus?.fineLocationGranted ? '已开启' : '必开'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void nativeRequestBgLocation().then(refreshEngineStatus)}
          className="w-full py-2.5 px-3 rounded-2xl bg-white/75 flex items-center justify-between"
        >
          <span className="flex items-center gap-2 text-[#291d14]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#6d5741]" />
            2. 始终允许后台位置（关 App 仍更新）
          </span>
          <span className={`font-bold ${engineStatus?.backgroundLocationGranted ? 'text-[#1b4d3e]' : 'text-[#9b2d22]'}`}>
            {engineStatus?.backgroundLocationGranted ? '已开启' : '去授权'}
          </span>
        </button>
        <div className="text-[10.5px] text-[#6d5741] px-1 leading-relaxed">
          完成上方授权与自启动后，划掉/关闭 App 界面仍由独立 <code className="font-mono">:clock</code> 子进程监听位置与 Wi-Fi 变化，不会唤醒主界面耗电。
        </div>
        <button
          type="button"
          onClick={() => void nativeRequestNotificationPerm().then(refreshEngineStatus)}
          className="w-full py-2.5 px-3 rounded-2xl bg-white/75 flex items-center justify-between"
        >
          <span className="flex items-center gap-2 text-[#291d14]">
            <Bell className="w-3.5 h-3.5 text-[#6d5741]" />
            静默守护通知（Android 13+）
          </span>
          <span className={`font-bold ${engineStatus?.notificationGranted ? 'text-[#1b4d3e]' : 'text-[#9b2d22]'}`}>
            {engineStatus?.notificationGranted ? '已允许' : '去授权'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void nativeOpenBatterySettings()}
          className="w-full py-2.5 px-3 rounded-2xl bg-white/75 flex items-center justify-between"
        >
          <span className="flex items-center gap-2 text-[#291d14]">
            <BatteryCharging className="w-3.5 h-3.5 text-[#6d5741]" />
            忽略电池优化白名单
          </span>
          <span className={`font-bold ${engineStatus?.ignoringBatteryOptimizations ? 'text-[#1b4d3e]' : 'text-[#9b2d22]'}`}>
            {engineStatus?.ignoringBatteryOptimizations ? '已加入' : '去设置'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void nativeOpenAppSettings()}
          className="w-full py-2.5 px-3 rounded-2xl bg-white/75 flex items-center justify-between"
        >
          <span className="flex items-center gap-2 text-[#291d14]">
            <Smartphone className="w-3.5 h-3.5 text-[#6d5741]" />
            系统自启动 / 后台活动
          </span>
          <span className="font-bold text-[#1b4d3e]">打开</span>
        </button>
      </div>

      <div className="space-y-2 hp-sans">
        <button
          type="button"
          onClick={() => {
            if (demoMode) exitDemoMode();
            else if (window.confirm('返回登录页重新登录或切换账号？（会保留记住的服务地址）')) void switchAccount();
          }}
          className="w-full py-2.5 rounded-full hp-brass-frame text-[#efd492] text-xs font-semibold"
        >
          {demoMode ? '退出演示模式返回登录页' : '返回登录页 / 切换账号'}
        </button>
        {!demoMode && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('确定解绑并清除本机保存的所有登录凭据吗？')) void unbind();
            }}
            className="w-full py-2.5 rounded-full bg-[#8f2920]/25 border border-[#b43b2c]/50 text-[#f8d7d0] text-xs font-semibold"
          >
            解绑并清除本机登录凭据
          </button>
        )}
      </div>
    </div>
  );
}
