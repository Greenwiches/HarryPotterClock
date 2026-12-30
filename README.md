# 韦斯莱家庭魔法时钟（Weasley Family Clock）

哈利波特风格的多家庭位置魔法时钟独立应用，采用「午夜胡桃木书房 × 锻造古铜 × 做旧羊皮纸 × 红火漆印章」视觉美学。**开源安装包中不包含任何默认服务器地址**，使用时填入自己部署或家人/朋友分享的服务器地址即可（也支持免服务器演示模式直接体验表盘）。

## 仓库结构（三端一体化）

```text
.
├── src/ + migrations/              # Cloudflare Workers / Pages Functions + D1（SQLite）后端
├── pages/                          # Cloudflare Pages（*.pages.dev 国内免代理直连）部署入口
├── web/                            # 独立响应式 Web 管理后台（OpenLayers 手绘多边形 + 底图切换）
├── app/                            # 独立 Android 客户端（com.weasleyclock.app，React 19 + Capacitor 9）
│   ├── src/                        # 8 槽位魔法表盘 + 活点地图 + 守护咒 + 密信设置 + 演示模式
│   └── android/                    # 原生工程（独立 :clock 极低功耗守护进程）
├── deploy-pages.ps1                # Windows 一键部署私有 Cloudflare Pages（*.pages.dev）
├── deploy-cloudflare.ps1           # Windows 一键部署私有 Cloudflare Workers
└── .github/workflows/android-apk.yml  # GitHub Actions 云端自动构建 APK 并发布 Release
```

## 核心特性

1. **多家庭独立隔离 + 自由自建双轨**
   - 任何用户安装 App 后，填好服务器地址并切到「**创建家庭**」Tab，即可用「家庭号 + 家庭名称 + 称呼 + 密码」建立独立家庭（PBKDF2-SHA256 加盐哈希存库，各家庭按 `family_id` 严格隔离）。
   - 可选配置服务端 Secret `REGISTER_CODE` 开启建家暗号，防止陌生人随意注册。
   - **公开 APK 不内置任何私人服务器地址**；如需打包自带默认地址的私人 APK，可在本地或构建环境传入 `VITE_DEFAULT_SERVER_URL`。

2. **极低功耗 `:clock` 独立原生守护进程（零 WorkManager 依赖）**
   - **Mode A（常驻守候）**：`IMPORTANCE_MIN` 静默通知 + `PASSIVE_PROVIDER` + `ConnectivityManager.NetworkCallback`（带 `FLAG_INCLUDE_LOCATION_INFO`）+ 低频单次 `NETWORK_PROVIDER`（超时自动释放），绝不主动唤醒 GPS。
   - **Mode B（隐形被动）**：无常驻通知，纯被动监听与 `AlarmManager` 兜底唤醒。
   - **三档自适应节能**：超级省电 / 均衡 / 灵敏，夜间熄屏、低电量或已知 Wi-Fi 稳态自动拉长心跳；跨进程 SQLite WAL 存储配置、断网补报队列与登录凭据，覆盖升级不丢设置。

3. **8 槽位智能位置推理与 Wi-Fi 自动发现观察池**
   - 默认 8 槽位：**家 / 宿舍 / 学校 / 工作 / 在路上 / 出去玩 / 远行 / 休眠**（支持自定义扩展）。
   - **判定优先级**：暂停共享 > Wi-Fi 锚点（小面积围栏优先）> **嵌套 AOI 最小面积优先**（宿舍/实验室严格优于包裹它们的校园）> 个人专属优于全家共享 > 跨市远行 > 校外超阈值（默认 5 km）或停靠 POI 显示「出去玩 · POI 名称」> 在路上。
   - **Wi-Fi 自动识别与观察池**：所有未命中已确认锚点的新 Wi-Fi（无论是否在围栏内、哪怕 Android 12+ 脱敏仅拿到 SSID），均自动进入观察池；所有成员均可在「密信」页刷新检测当前 Wi-Fi、认领绑定或忽略。

4. **默认 C 隐形斗篷模式 ↔ 管理员一键切 B 活点地图模式**
   - **C 模式（`clock_only`）**：服务端直接剥离他人的经纬度、精度、速度、Wi-Fi 与精确地点名，普通成员仅能看到表盘指针状态。
   - **B 模式（`family_map`）**：管理员一键开启后，全家可在活点地图上互看位置。

5. **免服务器演示模式**
   - App 与 Web 端均提供「免服务器体验：韦斯莱陋居演示表盘」，无需搭建后端即可体验 8 槽位表盘、指针动画、C↔B 切换与活点地图。

## 快速开始

### 方式一：直接下载 Android 安装包
前往本仓库 **Releases** 页面下载最新的 `WeasleyClock-v*-android.apk` 并安装。

### 方式二：零成本部署你自己的 Cloudflare Pages（`*.pages.dev` 国内免代理直连）
Windows PowerShell 运行（需已安装 Node.js 20+）：
```powershell
npm install
npm --prefix web install
powershell -ExecutionPolicy Bypass -File .\deploy-pages.ps1 -ProjectName your-unique-clock-name
```
脚本会自动登录 Cloudflare、创建 D1 数据库、执行 `migrations/` 全部迁移、通过 `--force` 创建真正的经典 Cloudflare Pages 项目并部署上线，最后输出你的专属地址 `https://<your-unique-clock-name>.pages.dev`。

- **可选建家暗号**：如只想让拿到暗号的朋友建家，可在 Cloudflare Pages 控制台为项目添加 Secret 环境变量 `REGISTER_CODE`。
- **老版本 Workers 兼容**：也可使用 `deploy-cloudflare.ps1` 部署至 Cloudflare Workers（国内直连建议绑定自有域名）。

### 方式三：本地开发、测试与构建
```bash
npm install
npm --prefix web install
npm --prefix app install

npm run typecheck    # 后端 + Web + App 全量 TypeScript 检查
npm run test:run     # 后端 D1 集成测试 + App 核心算法单测
npm run build        # 构建 Web 管理后台 + 独立 App + Worker 干跑打包
```

### 手动编译 Android APK
推送代码至 GitHub 会自动触发 `.github/workflows/android-apk.yml`（Node 24 + Java 21）云端编译 APK；推送 `v*` 标签会自动创建 GitHub Release。若本地已安装 JDK 21 与 Android SDK，也可执行：
```bash
cd app
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

## 隐私与安全说明
- 本仓库公开代码不含任何个人域名、D1 数据库 ID 或签名私钥；`wrangler.local.toml`、`pages/wrangler.local.toml`、`.dev.vars`、`*.p12`/`*.jks`/`*.keystore` 均已在 `.gitignore` 中排除。
- 管理员密码使用 Web Crypto `PBKDF2-SHA256`（100,000 次迭代 + 16B 随机盐）哈希存储，不以明文落盘或返回前端。
