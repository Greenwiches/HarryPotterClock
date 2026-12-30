# 哈利波特韦斯莱家庭魔法时钟（独立软件）设计规格

- **日期**：2026-12-29
- **状态**：最终独立架构（不与 `VII.MapSnapPLUS` 共用安装包）
- **仓库结构**（独立仓库根目录）：
  - `src/` + `migrations/`：Cloudflare Workers + D1（SQLite）权威后端
  - `web/`：独立响应式 Web 管理后台（OpenLayers 手绘多边形 + 底图切换 + 演示模式）
  - `app/`：**独立 Android 客户端软件《韦斯莱魔法时钟》**（包名 `com.weasleyclock.app`，独立哈利波特古铜时钟矢量图标，纯原生 `:clock` 超低功耗引擎）
  - `.github/workflows/android-apk.yml`：独立 GitHub Actions 自动构建 APK 工作流

---

## 1. 与 MapSnapPLUS 的解耦与联动

- **完全独立保存与安装**：`VII.MapSnapPLUS` 保持为纯净的出行地图软件（`16a3990`），《韦斯莱魔法时钟》拥有独立的工程、应用图标、包名 `com.weasleyclock.app`、权限体系与 GitHub Actions 编包流程。
- **GIS 能力独立复用与数据互通**：
  - `app/src/geo/` 与 `app/src/services/mapServices.ts` 独立内置精简版 WGS-84 ↔ GCJ-02 双向纠偏、天地图/Esri/OSM 底图、高德 POI 搜索与 4 级 AOI 多边形抓取；
  - 支持直接导入 `MapSnapPLUS` 导出的 `.geojson` 地点/多边形文件，一键生成家庭时钟精确地理围栏。

---

## 2. 极低功耗 Android 原生 `:clock` 引擎（零 WorkManager 依赖）

- 全部后台组件显式隔离运行于 `android:process=":clock"`（与 WebView 主进程物理隔离，永不唤醒主进程）：
  - `ClockForegroundService`（Mode A：`IMPORTANCE_MIN` 静默守候 + `PASSIVE_PROVIDER` + `ConnectivityManager.NetworkCallback` + 低频单次 `NETWORK_PROVIDER` + Android 11+ `CancellationSignal` 10 秒强制超时取消）；
  - `PassiveLocationReceiver`（两模式共用，接收系统与其他 App 的被动位置）；
  - `ClockAlarmReceiver`（两模式共用，由 **`AlarmManager.setAndAllowWhileIdle(ELAPSED_REALTIME_WAKEUP, ...)`** 调度，无需敏感精确闹钟权限，彻底替代 `WorkManager`）；
  - `BootCompletedReceiver`（开机/升级后仅恢复 `PASSIVE_PROVIDER` 与 `AlarmManager`，严守 Android 14+ 规范不违规强拉 `location` FGS）。
- `ClockConfigStore`：SQLite WAL + `busy_timeout = 3000` + 50 条 FIFO 断网补报队列。
- `WifiSnapshotHelper`：只读取当前已连接路由器的 SSID/BSSID，绝不调用耗电的 `WifiManager.startScan()`。
- `ClockHttpReporter`：端侧静态去重 + 远端 `policy` 热更新（支持管理员远程切换 A/B 保活模式与下发已知 Wi-Fi 列表）。
- `WeasleyClockPlugin`：桥接 Capacitor 9，包含 Android 13+ `POST_NOTIFICATIONS` 状态检测与申请方法。

---

## 3. 哈利波特专属美学规范

- **午夜胡桃木书房 × 锻造古铜 × 活点地图做旧羊皮纸 × 红火漆印章**：
  - 午夜书房深底：`#161210` / `#211a16`
  - 做旧羊皮纸：`#f4e8cf` → `#dfcaa2`
  - 锻造古铜金：`#c9973e` / 高光 `#efd492` / 暗铜 `#6b4914`
  - 霍格沃茨深翠绿：`#1b4d3e`
  - 格兰芬多火漆红：`#8f2920` / `#b43b2c`
  - 星夜活点靛蓝：`#233d63`
  - 羽毛笔焦墨：`#291d14` / `#6d5741`
- **电影级 SVG 韦斯莱魔法时钟**：多层古铜雕花表壳、12 颗铆钉、60 格刻度、SVG 纸纹滤镜、八角罗盘底纹、`<textPath>` 沿圆周弯曲且下半圆自动翻转永不倒立的中文槽位铭文、缓慢咬合运转的中心机械齿轮、以及带发条回弹动画和直立圆形肖像吊坠的镂空黄铜指针。

---

## 4. 权威推理与隐私脱敏（与后端实现一致）

- **免手工认领 Wi-Fi**：陌生区域通过 Android `NETWORK_PROVIDER` 利用系统 Wi-Fi/基站指纹库直接反查经纬度，不启动 GPS。
- **围栏内 Wi-Fi 自动学习**：高精度（`≤ 80 m`）命中同一围栏 2 次且间隔 `≥ 20 min` 自动晋升为省电锚点。
- **默认 C 模式服务端强脱敏**：`clock_only` 模式下普通成员绝不可获取他人经纬度/精度/速度/Wi-Fi/具体地名；管理员可随时一键切换 B 模式（`family_map` 活点地图互看）。
