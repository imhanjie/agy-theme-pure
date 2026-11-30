# agy-theme-pure

为 macOS 上的 Antigravity 提供六套明暗配色、多语言界面、订阅额度和会话用量统计。当前适配 **Antigravity 2.36.0**。

![深色主题预览](docs/preview-dark.png)

![浅色主题预览](docs/preview-light.png)

## 亮点

- **六套明暗配色**。默认 Codex，也可选 Claude Code、淡绿、雾蓝、浅藤紫和暖沙。每套都随工作台切换明暗，侧栏、会话选中背景和进度条各有配色。
- **订阅额度**。侧栏一眼可见 Gemini 的 5 小时和每周剩余额度。点击可按模型组查看剩余百分比和重置时间。默认每 10 分钟刷新，关闭侧栏额度显示后停止定时刷新。
- **上下文与回答用量**。悬停或点击输入框的上下文圆环，可查看已用量、总容量和使用百分比。展开明细可按占用从高到低查看各类内容的用量和占比。面板还分别显示整个会话和上次回答的缓存命中率，以及上次回答的输出量、生成速率（TPS）和首 Token 耗时。
- **会话动效**。AI 处理消息时，输入框边缘亮起流彩，状态文字旁显示思考动图。还可开启音频可视化，让会话左侧刻度随系统音乐跳动，音频仅在本机处理。
- **语言与外观设置**。在「设置 → Pure 主题设置」可选择简体中文、繁體中文、English、日本語或 한국어，也可调整 macOS 字体平滑和各项显示开关。首次使用按系统首选语言初始化，之后记住手动选择。界面本地化覆盖 1,300+ 词条和原生右键菜单。
- **应用内更新**。在插件设置中查看当前版本、检查 GitHub 新版并阅读发布说明。正式安装版支持一键更新，校验发布包后自动重连并保留偏好。插件通过本机调试端口加载，Antigravity 应用包保持原样。

## 安装与使用

环境要求：**macOS**、**Node.js >= 20.19**。首次安装前请先正常退出 Antigravity。

```sh
git clone https://github.com/imhanjie/agy-theme-pure.git
cd agy-theme-pure
npm ci
node install.mjs install --launch
```

安装器将程序和运行依赖复制到 `~/.gemini/antigravity/agy-theme-pure/app/`，后台服务从这个固定目录启动。首次安装会导入旧偏好。安装完成后可以移走源码目录，管理命令也可以通过 `node ~/.gemini/antigravity/agy-theme-pure/app/install.mjs` 调用。

之后直接从 Dock 或 Finder 打开 Antigravity 即可。后台服务在启动后的前 12 秒内检测到需要加载主题时，会自动正常退出并重新打开一次，无需点击「重新打开」。用 `npm run launch` 启动可直接加载主题。

### 常用命令

| 场景 | 命令 |
| :--- | :--- |
| 更新主题 | 设置 → Pure 主题设置 → 当前版本 → 检查更新 → 立即更新 |
| 前台运行 / 改样式热重载 | `npm start`（`Ctrl+C` 还原并退出） |
| 查看状态 / 环境诊断 | `npm run status` / `npm run doctor` |
| 卸载后台服务 | `node install.mjs uninstall`（加 `--purge` 一并清理配置和日志） |

## 本地开发调试

在仓库根目录操作，首次开发先运行 `npm ci`。如果正式版后台服务正在运行，先暂停它，再启动开发版：

```sh
# 仅在正式版后台服务运行时执行
launchctl bootout "gui/$(id -u)/com.agy-theme-pure.agent"

npm start
```

终端出现「正在监听文件变化」表示已连接 Antigravity 窗口。保持进程运行，修改仓库里的 CSS 或界面脚本，直接在窗口中打开对应页面验证效果。修改加载器 `theme.mjs` 后，需要按 `Ctrl+C` 再运行 `npm start`。

维护翻译时，五个语言文件都使用相同的键。Antigravity 自带文案放在 `host` 下，按界面分组，用英文原文作为键。插件文案放在 `plugin` 下，用 `settings.displayLanguage` 这样的固定标识。译文里的 `{name}` 等占位符可以调整位置。

新增配色时，在 [palettes.json](./palettes.json) 复制一条现有配置，换一个唯一的标识，填写各语言的名称和配色值。颜色数组按浅色、深色排列，`colors.canvas` 同时用于会话区和原生外观选择器。保存后即可在插件设置中切换。

调试结束后按 `Ctrl+C`，等进程退出。要恢复之前安装的正式版，运行：

```sh
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/com.agy-theme-pure.agent.plist"
```

如果要把本次改动装成正式版，直接运行 `node install.mjs install`，它会安装代码并启动后台服务。

## 插件设置

打开 Antigravity 设置，在左侧选择 **Pure 主题设置**。首次使用时，插件根据 macOS 的首选语言选择界面语言：简体中文、繁体中文、日语和韩语系统默认使用对应语言，其他语言默认英文。手动选择后，重启和升级都会沿用。这里也可以切换 macOS 字体平滑和配色方案。设置即时生效并保存在本机。

「输入框动效」默认开启，在当前会话处理消息时点亮输入框边缘。

「音频可视化」默认关闭。开启后，播放音乐时会话左侧的刻度随频谱伸缩。首次使用请按 macOS 提示允许系统音频录制。音频仅在本机内存中分析，插件只向窗口传递八个频段的强度。此功能需要 macOS 14.2 或更新版本，源码安装首次启用时需要 Xcode 命令行工具。系统开启「减少动态效果」时轨道保持静止。

插件默认在加载时和此后每小时检查一次 GitHub 正式版，可在主题设置里关闭自动检查或手动检查。发现新版后，头像和头像菜单内的「主题设置」会显示红点。发现新版后可查看更新说明，并在正式安装版中点「立即更新」。插件校验发布包的 SHA-256 和版本，替换 `app/` 后重启后台服务并重新连接窗口。仅保留当前版本。若替换中断或新版启动失败，可重新执行首次安装命令修复。开发模式从源码运行，只提供检查更新。

维护者发布时，提交一致的 `package.json` 和锁文件版本，并推送对应的 `vX.Y.Z` 标签。Release 工作流运行测试，将插件和运行依赖打包为 `agy-theme-pure-X.Y.Z.tgz` 并发布到 GitHub Releases。

## 补充说明

- 连接到已打开的窗口时，刷新一次窗口即可使深色预设与右键菜单翻译生效；macOS 系统自带菜单栏和文件对话框仍跟随系统语言。
- 原生深色背景色可在「设置 → 外观 → 深色主题 → 背景色」单独微调；若 Antigravity 升级后部分补丁未生效，可运行 `npm run doctor` 并附带输出提 Issue。
- 本地偏好与服务日志位于 `~/.gemini/antigravity/agy-theme-pure/preferences.json` 与 `~/Library/Logs/agy-theme-pure.log`。

## 致谢

感谢 [LINUX DO](https://linux.do/) 社区。

---

[MIT License](LICENSE) · 非官方社区项目，与 Google、Antigravity 或 OpenAI 无隶属关系。
