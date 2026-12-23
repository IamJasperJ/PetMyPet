# PetMyPet Desktop 0.5.1

Windows 与 macOS 的透明桌宠、编程任务看板和逐帧动作工坊。主应用在 [desktop](desktop/)，使用 Tauri 2、Rust、React 和 TypeScript。无需 API Key。

## 功能

- 透明置顶桌宠，支持拖放、全屏显示规则、窗口停靠和空闲动作。
- 自动发现 Codex 本机形象与任务，按需接入 VS Code、Cursor、Claude Code 和 Git。
- 动作工坊支持绘制、拆帧、贴纸、时间轴和状态触发。角色和动作都可通过 ZIP 分享。
- 在「联动」检查扩展心跳和连接回执。Cursor 请打开普通代码窗口。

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

用[左右打招呼](Examples/Wave.zip)、[爱心泡泡](Examples/Heart.zip)和[米酥](Examples/Miso.zip)试用资源包。Live2D 和 Spine 依赖用户单独提供的运行库和模型，属于实验功能。Windows x64 已完成交叉构建，仍需真机验收。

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
