# agy-theme-pure

macOS Antigravity 桌面端无侵入式 **明暗主题（Codex 风格）** 与 **简体中文界面本地化**，当前仅适配 **Antigravity 2.36.0**。

![深色主题预览](docs/preview-dark.png)

![浅色主题预览](docs/preview-light.png)

## 亮点

- **Codex 风格明暗主题**：跟随原生外观自动切换（深色默认 `#181818`），52px 左侧导航轨、透明顶栏与统一输入框卡片。
- **可逆简体中文界面**：内置 1,300+ 词条及原生右键菜单翻译；在「设置 → 通用 → 界面语言」随时切换中/英，不误翻代码、终端与消息正文。
- **额度与上下文监控**：左轨新增 Gemini 剩余额度仪表盘（外环 5 小时 / 菱形每周），输入框底部实时显示上下文 Token 占比。
- **无感日常使用**：安装 macOS 后台服务后无需常开终端；直接从 Dock 打开时，会询问是否重新打开以加载主题。
- **零侵入、随时还原**：不修改 `Antigravity.app`，仅连接本机 `127.0.0.1` 调试端口，零遥测零联网，卸载或退出即恢复原生界面。

## 安装与使用

环境要求：**macOS**、**Node.js >= 20.19**。首次安装前请先正常退出 Antigravity。

```sh
git clone https://github.com/imhanjie/agy-theme-pure.git
cd agy-theme-pure
npm ci
node install.mjs install --launch
```

之后直接从 Dock / Finder 打开 Antigravity 即可（普通启动会弹窗询问是否带主题重开；也可运行 `npm run launch` 直接启动）。

### 常用命令

| 场景 | 命令 |
| :--- | :--- |
| 更新主题 | `git pull --ff-only origin main && npm ci && node install.mjs install` |
| 前台运行 / 改样式热重载 | `npm start`（`Ctrl+C` 还原并退出） |
| 查看状态 / 环境诊断 | `npm run status` / `npm run doctor` |
| 卸载后台服务 | `node install.mjs uninstall`（加 `--purge` 一并清理配置和日志） |

## 补充说明

- 连接到已打开的窗口时，刷新一次窗口即可使深色预设与右键菜单翻译生效；macOS 系统自带菜单栏和文件对话框仍跟随系统语言。
- 原生深色背景色可在「设置 → 外观 → 深色主题 → 背景色」单独微调；若 Antigravity 升级后部分补丁未生效，可运行 `npm run doctor` 并附带输出提 Issue。
- 本地偏好与服务日志位于 `~/Library/Application Support/agy-theme-pure/` 与 `~/Library/Logs/agy-theme-pure.log`。

## 致谢

感谢 [LINUX DO](https://linux.do/) 社区。

---

[MIT License](LICENSE) · 非官方社区项目，与 Google、Antigravity 或 OpenAI 无隶属关系。
