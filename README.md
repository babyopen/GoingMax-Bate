# Gemini

> Gomini 架构标准实现 / 多层单向依赖 / 严格分层 / 按导航页面聚合

## 项目简介

面向生肖彩票数据的预测分析前端，基于 **Gomini 架构**（平台层 / 核心层 / 业务层 / 视图层 / 事件层 / 入口层）实现，并使用 **Capacitor 9** 封装 iOS / Android 原生应用。

底部导航共 5 个入口，命名已全局统一（导航标签 / aria-label / 页面容器 / 路由 pageKey）：

| 导航 | 页面容器 | 路由 pageKey | 内容 |
|---|---|---|---|
| 主页 | `filterPage` | `filter` | 筛选方案、生肖/波色/五行/头尾数等多维筛选、号码排除 |
| 广播 | `analysisPage` | `analysis` | 历史记录、全维度分析、生肖关联分析 |
| 资料 | `randomPage` | `random` | 主推、Giong、Gemini 预测、终极算法、滑动窗口回测 |
| 设置 | `settingsPage` | `settings` | 系统设置、外观主题与主页卡片管理 |
| 浏览（圆形按钮） | `browserPage` | — | 书签管理（增删/列表）+ 内置 iframe 浏览 |

## Capacitor 原生应用

- App 名称：`MiniMax`
- Bundle ID / Application ID：`com.gemini.macau`
- `webDir`：`www`（由 `npm run build:web` 从源码生成，不手工编辑）
- 已集成：`@capacitor/app`、`@capacitor/haptics`、`@capacitor/status-bar`
- iOS 最低版本 16.0；Capacitor 9 需要 Xcode 27+
- Android：compileSdk / targetSdk 37，minSdk 26，JDK 21，Gradle Wrapper 9.8.2

原生能力统一经 `platform/web/native-bridge.js` 适配，浏览器预览时全部安全降级：

| 能力 | 说明 |
|---|---|
| 状态栏 | 跟随手动主题或系统外观切换前景色；`capacitor.config.json` 不重复声明状态栏样式 |
| 触觉 | 底部导航切换与浏览按钮点击调用 `ImpactStyle.Light` |
| 返回键 | Android 硬件返回键链路：内嵌 iframe → 上一底部标签 → 交还系统退出；由 `app.js` 组装、平台层只负责分发 |

```bash
# 1. 安装依赖（按 package-lock.json）
npm ci

# 2. 仅构建 Web 运行资源并校验 index.html 与 CSS 的本地引用
npm run build:web

# 3. 首次生成原生工程（ios/、android/ 已存在时不要重复 add）
npx cap add ios
npx cap add android

# 4. Web 源码变化后，复制资源并同步插件到双端
npm run sync
npm run sync:ios
npm run sync:android

# 5. 用 Xcode / Android Studio 打开
npm run open:ios
npm run open:android

# 6. 命令行运行（连接设备或启动模拟器后按提示选择目标）
npm run run:ios
npm run run:android

# 7. Android Debug APK
npm run build:android:debug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

Android 命令行构建需要设置 `JAVA_HOME` 与 `ANDROID_HOME`，并安装 SDK Platform 37.0、Build-Tools 37.0.0。SDK 包名是 `platforms;android-37.0`，不是 `platforms;android-37`。`android/local.properties` 只记录本机 SDK 路径，不应提交。

```bash
export JAVA_HOME=/path/to/jdk-21/Contents/Home   # macOS；其他平台指向 JDK 21 根目录
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sdkmanager "platforms;android-37.0" "build-tools;37.0.0"
```

### 发布构建

iOS：在 Xcode 的 **Signing & Capabilities** 选择 Team 与 Provisioning Profile，归档 `App` scheme：

```bash
xcodebuild -workspace ios/App/App.xcworkspace \
  -scheme App -configuration Release \
  -destination 'generic/platform=iOS' archive \
  -archivePath build/Gemini.xcarchive
# 之后在 Xcode Organizer 或 xcodebuild -exportArchive 中按正式 ExportOptions.plist 导出 .ipa
```

Android：由 Android Studio 的 **Generate Signed Bundle / APK** 配置正式 keystore，或在 `android/` 中配置不入库的签名属性后执行：

```bash
cd android
./gradlew bundleRelease   # .aab，用于应用商店
./gradlew assembleRelease # 未提供签名时生成未签名 release 包，不能直接安装发布
```

正式 `.ipa`、`.apk`、`.aab` 必须使用发布团队自己的证书和 keystore。当前仓库不包含这些秘密材料。

### 当前验证边界

已实际执行的检查：ESLint 强制校验退出码 0（0 错 0 警）；`npm run build:web` 校验 94 个 HTML 引用 + 1 个 CSS 引用通过；`npx cap sync` 双端成功并识别 App / Haptics / Status Bar 三个插件；iOS 模拟器 Debug 构建 `BUILD SUCCEEDED`（Xcode 27.2）；Android `./gradlew assembleDebug` `BUILD SUCCESSFUL`，产物 `app-debug.apk` 约 5.2 MB，`aapt` 读出 `com.gemini.macau` / versionName 2.8.0 / minSdk 26 / targetSdk 37。

未验证项：双端真机的安全区、触觉手感、键盘、后台恢复、iframe 与视频播放、帧率，以及正式签名发布。模拟器构建成功不等于真机验收通过。Android Debug APK 使用 Debug 签名，仅供测试，不是正式上架包。应用图标与启动图仍为 Capacitor 默认素材，发布前需替换。

## 架构宪法

完整规则见 [.trae/rules/Going.md](.trae/rules/Going.md)，核心红线：

| 层级 | 允许 | 禁止 |
|---|---|---|
| 平台层 `platform/web/` | DOM / 弹窗 / Toast | 业务计算 |
| 核心层 `core/` | 配置 / 工具 / 状态 / 存储 | DOM 操作 |
| 业务层 `business/`、`pages/*/business/` | 计算 / 算法 / 数据处理 | **任何 DOM 操作** |
| 视图层 `views/`、`pages/*/views/` | 渲染 DOM / 调用业务数据 | 业务计算 |
| 事件层 `event.js` | 事件委托（data-action） | 渲染代码 |
| 入口层 `app.js` | 初始化 / 注册路由 | 业务逻辑 |

## 目录结构

```
项目根目录/
├── index.html              # 入口 HTML
├── app.js                  # 入口层
├── event.js                # 事件层
│
├── pages/                  # 按导航页面聚合（每页独立文件夹，含 views + business）
│   ├── ZhuYe/              # 主页
│   │   ├── views/          #   ZhuYe.js、ZhuYeFenZu.js
│   │   └── business/       #   business-filter.js、business-filter-group.js、business-exclude.js
│   ├── GuangBo/            # 广播
│   │   ├── views/          #   FenXi.js、FenXiLiShi.js、FenXiQuanWeiDu.js、FenXiShengXiaoGuanLian.js
│   │   └── business/       #   business-analysis.js
│   ├── ZiLiao/             # 资料
│   │   ├── views/          #   TuiJian / ZhuTui / Giong / DaXiao / DanShuang / WuXing / BoSe /
│   │   │                   #   TongJi / ZhongJi / HuaDongChuangKouLiShi / PaiChu / BuKeNeng
│   │   └── business/       #   business-zodiac-*.js ×7、business-ultimate、business-giong、
│   │                       #   business-sliding-window ×2、business-impossible
│   ├── SheZhi/             # 设置
│   │   ├── views/          #   SheZhi.js、KaPianGuanLi.js、DengLu.js、WoDe.js
│   │   └── business/       #   business-settings.js、business-auth.js
│   └── LiuLan/             # 浏览（书签）
│       ├── views/          #   ShuQian.js
│       └── business/       #   business-bookmark.js
│
├── views/                  # 公共视图（跨页面复用，不归入单页）
│   ├── TongYong/           # 通用视图（TongYong / TongYongGiong）
│   ├── TanChuang/          # 弹窗（PiLiangTanChuang / ChongDieTanChuang）
│   └── KuaiJieDaoHang/     # 快捷导航
│
├── business/               # 公共业务（跨页面复用）
│   ├── main/               # 主业务（quick-nav / view-helper / cross-exclusion 等）
│   └── common/             # 通用业务（data / lru / sort / specials / hot-backtest）
│
├── platform/               # 平台层（通用 DOM / 渲染 / 弹窗 / 原生桥接）
│   └── web/                # dom / render / toast / native-bridge / modals
│
├── core/                   # 核心层（受保护契约，变更需说明影响）
│   ├── config.js / utils.js / state.js / storage.js
│   └── common/             # 通用工具（cache / string / platform）
│
├── data/                   # 数据层（data-query.js / filter.js）
├── css/                    # 全局样式（含 daoHang.css 底部胶囊导航、fontawesome.css）
├── scripts/build-web.js    # 仅复制 Web 运行资源并校验引用
├── capacitor.config.json   # appId / webDir / iOS / Android / StatusBar 配置
├── ios/                    # Xcode 工程（Swift Package Manager 依赖）
├── android/                # Android Studio / Gradle 工程
├── www/                    # Web 构建副本（生成目录，不手工维护）
├── webfonts/               # 本地化字体（FontAwesome solid 子集，仅含项目实际使用的图标字形）
├── vendor/                 # 本地化第三方库（hls.min.js 线路一 HLS 播放、flv.min.js 线路二 FLV 播放，按需加载）
│                           # + capacitor-*.js（Capacitor 运行时与插件）
│
├── .trae/rules/            # 架构宪法与规则
├── .eslintrc.js            # ESLint 强制校验
├── .eslintignore
└── package.json
```

## 修改规范

1. **单向依赖**：上层调用下层，禁止反向依赖或循环依赖
2. **单一职责**：一个文件只做一件事；页面专属文件放入对应 `pages/<页面>/`，跨页复用文件放入公共 `views/`、`business/`
3. **受保护契约**：`core/config.js` / `core/state.js` / `core/storage.js` 可变更，但需检查引用并验证旧数据兼容
4. **事件统一**：交互使用 `data-action`，事件集中在 `event.js`，禁止内联事件与 hover 交互
5. **静态资源本地化**：图标库等资源走 `webfonts/` + `css/` 本地文件，第三方 JS 库走 `vendor/`，避免外网 CDN 阻塞首屏；新增图标时需同步更新 `css/fontawesome.css` 与字体子集

## 登录与账号

应用启动时若未登录会显示全屏登录门禁（`#authGate`）。认证模式由 `core/config.js` 的 `CONFIG.AUTH_MODE` 决定：

| 模式 | 说明 |
|---|---|
| `local`（默认） | 本地登录：邮箱 + 密码，首次登录在本机自动建号；密码经加盐 SHA-256 多轮迭代后存入 `localAccounts`，账号与资料仅存本机，不上传云端 |
| `supabase` | Supabase 云端登录：邮箱 / 手机号 + 密码，支持注册；需在 `CONFIG.SUPABASE` 填入 `URL` 与 `ANON_KEY` |

- 登录门禁与账号资料编辑视图：`pages/SheZhi/views/DengLu.js`；认证业务：`pages/SheZhi/business/business-auth.js`
- 本地会话存放于 `authSession`，本地账号表存放于 `localAccounts`（键名见 `core/storage.js` 的 `Storage.KEYS`）
- 设置页「账号」分组可编辑昵称 / 头像 / 副标题展示方式；本地模式下资料写回本机账号表，重新登录后仍保留

## 文档

- [架构宪法](.trae/rules/Going.md)
