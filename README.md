# agy-theme-pure

为 **macOS** 和 **Windows** 上的 Antigravity 提供六套明暗配色、订阅额度与会话用量统计。

![深色主题预览](docs/preview-dark.png)

![浅色主题预览](docs/preview-light.png)

![淡绿配色预览](docs/preview-green.png)

<img src="docs/preview-quota.png" alt="订阅额度预览" width="320">
<img src="docs/preview-session-usage.png" alt="会话上下文占用明细与上次回答用量" width="320">

## 适配版本

**Antigravity 2.40.0**（兼容旧版 HTTPS 工作台）

## 特性

- **六套明暗配色**：Codex（默认）、Claude Code、淡绿、雾蓝、浅藤紫、暖沙，随工作台自动切换明暗。
- **订阅额度**：侧栏显示 Gemini 5 小时与每周剩余额度。鼠标悬停时显示重置倒计时，点击可按模型组查看明细。「Pure 主题设置」支持分段刻度（默认）和细线两种样式，也可关闭额度查询（默认每 10 分钟刷新）。
- **上下文与回答用量**：输入框圆环查看上下文占用与分类明细，同时提供会话及上次回答的缓存命中率、输出量、生成速率（TPS）与首 Token 耗时。
- **常用提示词**：点击输入框的灯泡可添加、编辑或删除常用提示词，点选一条即可插入光标处，保留已有草稿。
- **会话动效与音频可视化**：AI 处理消息时，输入框内侧显示流动光晕，工具调用文字带有扫光效果。可选开启音频可视化，让左侧刻度随系统音乐跳动（仅本机处理）。
- **无侵入与应用内更新**：通过本机调试端口注入，不修改 Antigravity 应用包；正式安装版支持校验后一键更新。

## 原理

主题通过 Chrome DevTools Protocol（CDP）连接到 Antigravity 在本机开启的调试端口，在工作台窗口中加载样式和脚本。配色和界面调整在运行时生效，磁盘上的 Antigravity 应用包保持原样。

额度查询沿用当前登录会话，调用工作台自带的 `cloudCodeService.retrieveUserQuotaSummary()` 方法，在侧栏展示它返回的剩余额度和重置时间。整个过程无需另填账号凭据或 API 密钥，查询本身也不会发起模型生成请求。可在「Pure 主题设置」中关闭额度查询。

## 安装

使用源码安装前，请先**正常退出 Antigravity**。

> 已安装 v0.5.18 的用户可在「设置 → Pure 主题设置 → 当前版本」中直接检查并安装更新，原有配色和其他主题偏好会保留。

### macOS

环境要求：**Node.js >= 20.19**。

```sh
git clone https://github.com/imhanjie/agy-theme-pure.git
cd agy-theme-pure
npm ci
node install.mjs install --launch
```

### Windows

#### 方式一：双击安装（推荐，免装 Node.js）

1. 点击本仓库页面右上角 **Code → Download ZIP** 并解压到本地。
2. 保持联网，双击运行 **`install-windows.cmd`**。

> 安装器会自动安装依赖；若本机没有 Node.js 22.13+，会自动从官网下载匹配的 x64 / ARM64 便携版并校验 SHA-256。

#### 方式二：PowerShell 命令行

环境要求：Git、**Node.js >= 22.13**。

```powershell
git clone https://github.com/imhanjie/agy-theme-pure.git
cd agy-theme-pure
npm.cmd ci
node install.mjs install --launch
```

> 若 Antigravity 安装在自定义目录，安装前先执行 `$env:AGY_APP_PATH = 'D:\Apps\Antigravity\Antigravity.exe'`（使用双击安装器时，可在同一 PowerShell 窗口运行 `.\install-windows.cmd`）。

## 启动与使用

安装完成后会自动打开工作台，在 **设置 → Pure 主题设置** 中即可切换配色与各项开关。工作台语言由 Antigravity 管理，Pure 自带的设置和面板使用简体中文。

「启用 Pure 外观」控制主题、字体、提示词和用量等增强功能，切换后工作台窗口会重新载入一次。关闭后，设置入口、手动检查更新和项目地址仍然可用。

- **照常启动（推荐）**：直接点击原版 Antigravity 图标（macOS 的 Dock / Finder，Windows 的桌面 / 任务栏 / 开始菜单）。后台服务随登录自启，在应用启动后的 **12 秒内**检测到普通启动时，会自动正常退出并带主题重开一次。
- **一步带主题启动**：
  - macOS：运行 `npm run launch`
  - Windows：从开始菜单打开 **Antigravity (Pure)**

> 后台服务仅接管刚打开的普通会话；已运行超过 12 秒的窗口，以及通过链接、文件或自定义参数启动的会话都会原样保留。

## 卸载

### macOS

```sh
# 卸载后台服务（保留偏好与日志）
node ~/.gemini/antigravity/agy-theme-pure/app/install.mjs uninstall

# 彻底卸载（一并清理偏好与日志）
node ~/.gemini/antigravity/agy-theme-pure/app/install.mjs uninstall --purge
```

### Windows

```powershell
# 卸载后台服务（保留偏好与日志）
node "$env:USERPROFILE\.gemini\antigravity\agy-theme-pure\app\install.mjs" uninstall

# 彻底卸载（一并清理偏好与日志）
node "$env:USERPROFILE\.gemini\antigravity\agy-theme-pure\app\install.mjs" uninstall --purge
```

> Windows 也可直接双击源码目录或 `%USERPROFILE%\.gemini\antigravity\agy-theme-pure\app` 中的 **`uninstall-windows.cmd`**（无需本机 Node.js，默认保留偏好、日志与便携版 Node.js）。在源码目录内运行两平台都可简写为 `node install.mjs uninstall`。

## 常用命令

安装器会将程序复制到 `~/.gemini/antigravity/agy-theme-pure/app/`，安装完成后可移走源码目录；以下命令在源码目录或 `app` 目录均可运行：

| 操作 | 方式 |
| :--- | :--- |
| 应用内更新 | 设置 → Pure 主题设置 → 当前版本 → 检查更新 → 立即更新 |
| 查看状态 / 诊断 | `npm run status` / `npm run doctor` |
| 前台运行（热重载） | `npm start`（`Ctrl+C` 还原并退出） |

## 进阶说明

- **音频可视化**（默认关闭）：音频仅在本机内存中分析，只向窗口传递 8 个频段强度；系统开启「减少动态效果」时保持静止。
  - **macOS**：需 macOS 14.2+，首次启用请允许系统音频录制（源码安装需 Xcode 命令行工具）。
  - **Windows**：基于默认输出设备的 WASAPI 回环采集，首次启用时调用系统 `.NET Framework` 编译组件。
- **自动更新**：启动时及每小时检查 GitHub 正式版，发现新版后头像处显示红点；正式安装版支持校验 SHA-256 后自动替换并重启，开发模式仅提供检查。
- **偏好与日志路径**：
  - 偏好：`~/.gemini/antigravity/agy-theme-pure/preferences.json`
  - 日志：`~/Library/Logs/agy-theme-pure.log`（macOS） / `~/.gemini/antigravity/agy-theme-pure/agy-theme-pure.log`（Windows）
- **其他提示**：连接到已打开的窗口时，刷新一次即可使深色预设生效。

## 本地开发调试

在仓库根目录首次先运行 `npm ci`。如果正式版后台服务正在运行，先暂停它，再启动开发版：

- **macOS**
  ```sh
  launchctl bootout "gui/$(id -u)/com.agy-theme-pure.agent"
  npm start
  ```
- **Windows（PowerShell）**
  ```powershell
  node install.mjs stop
  npm.cmd start
  ```

看到「正在监听文件变化」后，修改 CSS 或界面脚本会自动热重载；修改 `theme.mjs` 需按 `Ctrl+C` 重启 `npm start`。

调试结束后按 `Ctrl+C` 退出，按以下方式恢复正式版（或直接执行 `node install.mjs install` 将当前改动装为正式版）：
- **macOS**：`launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.agy-theme-pure.agent.plist"`
- **Windows**：`node install.mjs agent`

> **扩展与发布**：新增配色编辑 [palettes.json](./palettes.json)（颜色数组按 `[浅色, 深色]` 排列）。发版时同步 `package.json` 与锁文件版本并推送 `vX.Y.Z` 标签即可触发自动构建发布。

> 为兼容 v0.5.18 更新器的文件检查，GitHub Release 的 `.tgz` 安装包额外包含 7 个空文件。源码和普通 `npm pack` 产物均不包含它们。从 v0.6.0 起，更新器不再要求这些文件。停止支持从旧版直接升级时，删除[发布流程](.github/workflows/release.yml)中的 `Include empty files required by the v0.5.18 updater` 步骤即可。

## 致谢

- 感谢 [LINUX DO](https://linux.do/) 社区。
- 感谢 [unicode-animations](https://github.com/gunnargray-dev/unicode-animations) 提供全部 Unicode 点阵加载动画样式。

---

[MIT License](LICENSE) · 非官方社区项目，与 Google、Antigravity 或 OpenAI 无隶属关系。
