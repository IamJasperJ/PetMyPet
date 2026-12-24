# PetMyPet Desktop 0.7.0

Windows 与 macOS 的透明桌宠、编程任务看板和逐帧动作工坊。主应用在 [desktop](desktop/)，使用 Tauri 2、Rust、React 和 TypeScript。无需 API Key。

[![Desktop CI](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml/badge.svg)](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml)　[MIT](LICENSE)　[English](#english)

![内置角色米酥与逐帧动画编辑器](Examples/studio.png)

## 功能

- 右键选「接住星星」，点击五颗随机排列的星星。长按或连续双击桌宠，看看它的不同反应。
- 在「习惯」选择空闲节奏，把已保存的自定义动作、气泡和特效串成最多八步的反应。可选触发来源、概率和冷却时间。
- 外部程序可在本机调用 `petmypet emit MyAgent done task-1`。先在「习惯」创建「完成啦」规则并填入来源 `MyAgent`。当前仅接收本地状态事件。

- 透明置顶桌宠，支持拖放、全屏显示规则、窗口停靠和空闲动作。
- 自动发现 Codex 本机形象与任务，按需接入 VS Code、Cursor、Claude Code 和 Git。
- 动作工坊支持绘制、拆帧、贴纸、时间轴和状态触发。角色和动作都可通过 ZIP 分享。
- 在「联动」检查扩展心跳和连接回执。Cursor 请打开普通代码窗口。

- 数据与偏好支持自动保存草稿、备份恢复、查看素材占用和确认后清理。登录自启、透明像素穿透与自动检查更新默认关闭。

## 获取与使用

在 [Desktop CI](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml) 中打开成功的 main 构建，在 Artifacts 选择对应架构。CI 产物保留 7 天，供测试使用。暂未发布正式 Release。

## 使用

Windows x64 需要 WebView2 Runtime。解压后保留 PetMyPet.exe 和 WebView2Loader.dll 在同一个目录。Apple Silicon Mac 使用 PetMyPet Desktop.app。单击桌宠看任务，双击互动，右键进入设置。关闭设置不退出桌宠。

## 从旧版迁移

v0.4 的用户沿用同一应用标识和 WebView 存储。建议先在「资源包」导出当前配置。v0.3 的用户可直接在「资源包」导入旧形象 ZIP，先检查角色，再决定是否替换动作与习惯。只有旧 macOS 偏好文件时可用[离线迁移脚本](tools/export_legacy.py)。不要同时运行新旧版本。

## 第一次开发

在装有 Node.js、Rust stable 和对应平台编译工具的机器上，从仓库根目录运行。

```sh
cd desktop
npm ci
npm run tauri dev
```

用[左右打招呼](Examples/Wave.zip)、[爱心泡泡](Examples/Heart.zip)和[米酥](Examples/Miso.zip)试用资源包。Live2D 和 Spine 依赖用户单独提供的运行库和模型，属于实验功能。Windows x64 已通过原生 CI 构建和启动检查，仍需交互式真机验收。

## 构建与测试

在 desktop 目录执行以下命令。请保留项目根目录下的 Editor、Tests 和 Examples，编译和测试会读取这些文件。

```sh
npm run build
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
node ../Tests/editor.js
```

- macOS 应用使用 `npm run tauri build -- --bundles app`。
- Windows 原生构建使用 `npm run tauri build -- --bundles nsis`。
- 在 Apple Silicon Mac 上交叉构建 Windows x64 便携包需要 LLVM-MinGW 和 Rust 的 x86_64-pc-windows-gnullvm 目标。安装依赖后从项目根目录运行 `tools/release.sh`。

## 数据与配置

Codex 监听默认开启，可在「联动」关闭。程序解析本机近期活动日志中的事件与累计 Token。VS Code 和 Cursor 接入会安装内置扩展。Claude Code 接入会备份并更新用户的 settings.json，移动程序前请先断开。请只导入可信的资源包，迁移电脑前先导出自己的动作与角色。

## 贡献

提交 PR 前运行上面的检查，注明系统、架构和验证结果。修改资源格式时请补充旧包往返测试。问题反馈中请移除个人素材、会话内容、配置和密钥。项目代码采用 [MIT](LICENSE)，第三方模型、运行库及用户素材各自遵循其原有授权。

## English

PetMyPet is a desktop companion for Windows and macOS. It follows local coding tasks, displays alerts and lets you draw, import and share animations. No API key is required.

- Hold or repeatedly double-click your pet, or right-click to catch five stars. In Habits, chain up to eight steps per reaction and choose pace, source, probability and cooldown.
- Open [Desktop CI](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml) and select a successful main run to download test artifacts. Windows requires WebView2. On macOS, select the correct Apple Silicon or Intel build.
- Right-click your pet for settings. Open the last tab, **数据与偏好**, and select English. Some system messages and tray items are still in Chinese.
- Click once for tasks or twice to interact. Try the [Wave](Examples/Wave.zip) or [Heart](Examples/Heart.zip) packs. Back up your work before replacing a library.
- Codex session monitoring runs locally and can be disabled. Editor integrations are optional. Claude Code integration backs up and updates your user settings. Disconnect before moving the binary.
- Install Node.js 24, stable Rust and the native Tauri prerequisites. In `desktop`, run `npm ci` then `npm run tauri dev`. Run the checks above before submitting a PR.
