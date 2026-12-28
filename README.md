# PetMyPet Desktop 0.8.0

一只可以自己画、自己编动作的离线桌宠，支持 macOS 和 Windows。使用 Tauri 2、Rust、React 和 TypeScript。

[![Desktop CI](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml/badge.svg)](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml)　[MIT](LICENSE)　[English](#english)

![内置角色米酥与逐帧动画编辑器](Examples/studio.png)

## 从米酥开始

单击挥手，双击摸摸，长按或拖动试试。右键可以点播动作、打开设置或玩「接住星星」。从托盘找回隐藏或移出屏幕的桌宠，关闭设置后它还会继续陪你。

- **形象**　导入 PNG、JPEG、GIF、APNG 或 WebP，选择大小、速度、待机与打盹动作。
- **动作工坊**　绘制或导入动画帧，制作贴纸、位移、旋转、气泡与音效。将动作绑定到待机、双击或打盹，也可以只手动播放。
- **习惯**　设置空闲节奏、散步和停靠。把动作串成最多八步的反应，设置概率和冷却。
- **显示**　调整置顶、全屏显示与按应用自动隐藏。透明区域穿透在「数据与偏好」中开启。
- **资源包**　试试 [挥手](Examples/Wave.zip)、[爱心](Examples/Heart.zip) 和 [米酥](Examples/Miso.zip)。替换完整动作库前请备份。
- **数据与偏好**　切换语言、设置登录启动、恢复草稿或导出完整备份。

## 运行与升级

Windows x64 便携版需 WebView2 Runtime，解压时保留同目录的 WebView2Loader.dll。macOS 请使用对应架构的应用。可在 [Desktop CI](https://github.com/IamJasperJ/PetMyPet/actions/workflows/desktop.yml) 已成功的构建中查找相应提交的临时产物。

升级前用旧版导出完整备份，退出旧版。旧版外部工具绑定不再执行，相关连续动作保留为已停用的手动规则。需要继续使用其他应用目录里的形象时，请将角色目录复制到「形象 → 打开形象目录」后刷新，或导入备份。旧版安装的第三方扩展和钩子请在旧版中断开。应用本身只使用本地资源。

## 开发

安装 Node.js 24、Rust stable 及对应系统的 Tauri 构建依赖。在 desktop 目录运行以下命令，测试会使用相邻的 Examples 和 Tests 目录。

```sh
npm ci
npm run build
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri dev
```

macOS 打包使用 `npm run tauri build -- --bundles app`，Windows 原生安装包使用 `npm run tauri build -- --bundles nsis`。Apple Silicon Mac 配置 LLVM-MinGW 和 x86_64-pc-windows-gnullvm 目标后可运行根目录的 `tools/release.sh` 生成本地双平台压缩包。

项目代码使用 [MIT](LICENSE)。第三方运行库、模型和用户素材遵循其各自的许可证。提交问题时请移除个人数据。

## English

PetMyPet is an offline desktop companion for Windows and macOS. Click to wave, double-click to pet, hold to interact or right-click to play. Draw or import frames in Studio and combine them into routines in Habits. Import the [Wave](Examples/Wave.zip) or [Heart](Examples/Heart.zip) sample to get started.

Back up your library before upgrading. Local interactions replace external task triggers. The app no longer reads other apps’ pet folders. Import a backup or copy a character folder into the local pet library. Change the interface language in the last settings tab.
