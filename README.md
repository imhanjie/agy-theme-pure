# agy-theme-pure

适用于 **macOS Antigravity 桌面工作台** 的无侵入式 **明暗主题（Codex 风格）** 与 **简体中文界面本地化** 加载器，已验证适配 **Antigravity 2.35.2**。

## 效果预览

**深色模式**

![深色主题预览](docs/preview-dark.png)

**浅色模式**

![浅色主题预览](docs/preview-light.png)

## 功能特性

- **Codex 风格明暗双主题**：跟随 Antigravity 原生外观设置实时切换明暗配色（深色预设背景 `#181818`），以 2x 显示比例为基准，作用于宽度 `>= 760px` 的桌面布局。
- **侧栏与工作台视觉增强**：
  - 52px 左侧图标轨、品牌字标、透明叠加顶栏与滚动渐隐遮罩、会话导航刻度条（悬停展开动效）、统一输入框卡片与毛玻璃模型菜单。
  - 保留搜索、历史导航、侧栏折叠、分隔线拖动和项目列表等原生控件；未选中对话时突出当前项目。
  - 侧栏长标题悬停平滑滚动、虚拟列表项目折叠/展开动效。
- **实用状态与快捷控件**：
  - **Home 按钮**：从工具或设置页一键返回当前/最近会话。
  - **账号菜单**：在左轨底部显示头像与快捷设置入口。
  - **Gemini 剩余额度仪表盘**：外环显示 5 小时额度，菱形显示每周额度，点击展开完整重置时间详情。
  - **上下文窗口指示器**：在输入框底部实时显示当前会话 Token 占比与明细。
- **可逆简体中文界面本地化**：
  - 内置 1,300+ 条工作台界面词条（[zh-CN.json](zh-CN.json)），同时支持 Antigravity 自有标签的原生右键菜单翻译。
  - 在「设置 → 通用 → 界面语言」可实时切换 `简体中文` / `English`，自动同步多窗口并持久化到本地。
  - 严格保留项目名、消息正文、模型名、文件内容、代码块和终端输出原文，不误翻用户数据。

## 环境要求

- **操作系统**：macOS
- **Node.js**：`20.19` 或更高版本
- **Antigravity**：桌面客户端（已验证版本 `2.35.2`）

## 快速开始

### 1. 克隆仓库并安装依赖

```sh
git clone https://github.com/imhanjie/agy-theme-pure.git
cd agy-theme-pure
npm ci
```

### 2. 选择运行方式

首次使用前请先正常退出正在运行的 Antigravity。

#### 方式 A：安装后台监听服务（推荐日常使用）

安装 macOS 用户级 `LaunchAgent` 并首次启动带主题的 Antigravity，随后即可关闭终端：

```sh
node install.mjs install --launch
```

之后可直接从 Dock 或 Finder 打开 Antigravity。普通启动缺少调试参数时，后台服务会询问一次。选择「重新打开」会请求应用正常退出，等它退出后重新打开并加载主题；选择「稍后」会继续使用当前窗口。若要直接启动带主题的应用，也可以在应用完全退出后运行：

```sh
node install.mjs launch
# 或
npm run launch
```

#### 方式 B：前台运行并热重载（适合开发调试）

保持终端运行即可实时预览对主题样式和中文词典的修改，按 `Ctrl+C` 自动还原原生界面并退出：

```sh
npm start
# 或
node install.mjs start
```

### 3. 常用管理命令

| 命令 | 说明 |
| :--- | :--- |
| `node install.mjs install [--launch]` | 安装并启动 macOS 后台监听服务；加 `--launch` 同时打开 Antigravity |
| `node install.mjs launch` | 以调试模式启动 Antigravity（配合后台服务使用） |
| `node install.mjs start` | 前台运行并监听文件变更热重载（等同 `npm start`） |
| `node install.mjs status` | 查看后台服务、运行进程、语言偏好与调试连接状态 |
| `node install.mjs doctor` | 一键诊断 Node、依赖、Antigravity 版本、服务与调试端口 |
| `node install.mjs uninstall [--purge]` | 停止并移除后台服务；加 `--purge` 一并删除语言偏好与日志 |

## 更新已安装的主题

如果是按上面的步骤克隆安装的，请在原来的 `agy-theme-pure` 目录打开终端。前台运行的用户先按 `Ctrl+C` 停止加载器。然后拉取 `main` 的最新提交并安装对应依赖：

```sh
git pull --ff-only origin main && npm ci
```

更新成功后，按原来的运行方式重新加载：

- **后台服务**：运行 `node install.mjs install`，它会重新加载 LaunchAgent，保留语言偏好。如果 Antigravity 已经以调试模式打开，可以继续使用当前窗口。
- **前台运行**：重新运行 `npm start`。

如果这次更新涉及默认深色配色或原生右键菜单翻译，等加载器连接后，刷新一次已打开的工作台窗口。运行 `npm pkg get version` 可查看本地主题版本，`git rev-parse --short HEAD` 可查看具体提交。

## 工作原理与安全边界

- **不修改应用安装包**：全程不改写 `/Applications/Antigravity.app` 内的任何二进制、资源或签名文件。
- **仅连接本机回环地址**：通过 `--remote-debugging-port=0` 开启随机本机调试端口，并严格校验仅连接 `127.0.0.1` / `localhost` 上的 Antigravity 渲染页（通过 Chrome DevTools Protocol 注入 CSS/JS，并在内存中拦截 `/main.js` 响应体应用深色预设与原生菜单翻译钩子）。
- **零联网、零遥测**：除调用工作台页面已有的内部服务展示你自己的账号与剩余额度外，加载器本身不发起任何外部网络请求，也不收集或上传任何数据。
- **无损退出与卸载**：按 `Ctrl+C` 停止前台进程或卸载后台服务时，会自动移除页面注入的样式、控件并将 DOM 文本还原为英文原文；重启 Antigravity 即可完全回到原生状态。
- **本地配置文件**：
  - 语言偏好：`~/Library/Application Support/agy-theme-pure/language.json`
  - 单实例锁：`~/Library/Application Support/agy-theme-pure/runner.pid`
  - 后台服务配置：`~/Library/LaunchAgents/com.agy-theme-pure.agent.plist`
  - 后台运行日志：`~/Library/Logs/agy-theme-pure.log`

## 目录结构

```text
.
├── install.mjs             # 安装/卸载 LaunchAgent、启动应用与 doctor 自检脚本
├── theme.mjs               # CDP 守护加载器、热更新与多窗口语言同步
├── workbench-resource.mjs  # 内存拦截 /main.js（深色预设与原生右键菜单钩子）
├── sidebar.css             # Codex 风格明暗主题与桌面布局样式
├── sidebar.js              # 侧栏动效、Home 按钮、账号菜单、额度仪表盘与上下文指示器
├── language.js             # 可逆 DOM 翻译引擎与「设置 → 通用」语言选择器
├── zh-CN.json              # 简体中文界面词典
└── test/                   # 基础单元测试（npm test）
```

## 常见问题（FAQ）

**后台服务显示「运行中」，为什么退出应用后再点 Dock 图标，主题就消失了？**

从 v0.1.0 更新后，在仓库目录运行一次 `node install.mjs install`，让后台服务使用新版启动参数。此后普通启动会显示重开提示。若选了「稍后」，同一次启动不会再提示；需要主题时，可保存工作、完全退出并运行 `npm run launch`。使用 `npm run status` 可核对服务和端口状态。

**1. 连接到已经运行的 Antigravity 后，为什么默认深色背景或右键菜单翻译没有立刻生效？**
`/main.js` 的默认深色预设与原生菜单翻译钩子通过 CDP `Fetch` 在页面加载阶段生效。如果应用在加载器连接之前就已经打开，刷新一次该窗口即可生效。

**2. 为什么 macOS 顶部菜单栏或系统文件选择器还是英文？**
Antigravity 提供的界面元素与自有右键菜单会随「界面语言」切换；macOS 系统自行提供的原生菜单项和文件对话框仍跟随系统语言设置。

**3. Antigravity 更新到新版本后，部分功能失效怎么办？**
可先运行 `node install.mjs doctor` 查看当前版本和诊断信息。如果 Antigravity 升级导致 `/main.js` 混淆特征变化，加载器会自动降级跳过不匹配的补丁并在终端输出提示，而其余 CSS/DOM 主题与翻译仍会尽力工作。欢迎提交 Issue 附带 `doctor` 输出以便适配新版本。

**4. 如何自定义深色背景或调整主题/翻译？**
- 原生背景色可在「设置 → 外观 → 深色主题 → 背景色」中单独调整。
- 如需修改样式或词条，直接编辑 `sidebar.css`、`sidebar.js`、`language.js` 或 `zh-CN.json`，并在前台运行 `npm start` 即可实时热重载预览。

## 免责声明

本项目为非官方的开源社区主题与本地化工具，与 Google、Antigravity 或 OpenAI 无任何隶属、背书或合作关系。所有相关产品名称、商标与品牌标识均归其各自权利人所有。

## 开源协议

基于 [MIT License](LICENSE) 开源。
