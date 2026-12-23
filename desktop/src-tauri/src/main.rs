#![cfg_attr(windows, windows_subsystem = "windows")]
mod codec;
use tauri::menu::{MenuItem, Submenu};
mod editors;
mod events;
mod integrations;
mod platform;
mod resources;
mod smoke;
use events::{codex, files, root, Monitor};
use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{menu::MenuBuilder, tray::TrayIconBuilder, AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
type Tracker = Mutex<Monitor>;
fn settings(app: &AppHandle, page: &str) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("page", page);
    }
}
fn home(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("pet") {
        if let Ok(Some(screen)) = w.primary_monitor() {
            let area = screen.work_area();
            let size = w.outer_size().unwrap_or(tauri::PhysicalSize::new(260, 300));
            let _ = w.set_position(tauri::PhysicalPosition::new(
                area.position.x + area.size.width as i32 - size.width as i32 - 40,
                area.position.y + area.size.height as i32 - size.height as i32 - 20,
            ));
        }
        let _ = w.show();
    }
}
#[tauri::command]
fn control(app: AppHandle, action: String) {
    match action.as_str() {
        a if a.starts_with("play:") || a.starts_with("demo:") => {
            let _ = app.emit_to("pet", "play-item", a);
        }
        "quit" => app.exit(0),
        "home" => home(&app),
        "toggle" => {
            if let Some(w) = app.get_webview_window("pet") {
                if w.is_visible().unwrap_or(false) {
                    let _ = w.hide();
                } else {
                    let _ = w.show();
                }
            }
        }
        "pat" => {
            let _ = app.emit_to("pet", "pat", ());
        }
        _ => settings(&app, &action),
    }
}
#[tauri::command]
async fn poll(m: tauri::State<'_, Tracker>, listen: bool) -> Result<Value, String> {
    let mut tracker = m.lock().map_err(|_| "monitor")?;
    Ok(tracker.poll(listen, !smoke::enabled()))
}
#[tauri::command]
async fn repo(
    app: AppHandle,
    m: tauri::State<'_, Tracker>,
    clear: bool,
) -> Result<Option<PathBuf>, String> {
    let folder = if clear {
        None
    } else {
        let Some(folder) = app.dialog().file().blocking_pick_folder() else {
            return Ok(m.lock().unwrap().repo.clone());
        };
        let path = folder.into_path().map_err(|e| e.to_string())?;
        if !path.join(".git").exists() {
            return Err("请选择包含 .git 的仓库根目录".into());
        }
        Some(path)
    };
    let mut monitor = m.lock().unwrap();
    *monitor = Monitor::default();
    monitor.repo = folder.clone();
    let dir = root().join("Desktop");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("repo.json"), serde_json::to_vec(&folder).unwrap())
        .map_err(|e| e.to_string())?;
    Ok(folder)
}
fn library() -> Vec<(String, String, PathBuf)> {
    let mut list = Vec::new();
    for (prefix, base) in [
        ("codex", codex().join("pets")),
        ("local", root().join("Pets")),
    ] {
        for entry in files(&base) {
            if entry.is_symlink()
                || entry
                    .file_name()
                    .is_some_and(|x| x.to_string_lossy().starts_with("."))
            {
                continue;
            }
            let mut name = entry
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string();
            let id = format!("{prefix}/{}", entry.file_name().unwrap().to_string_lossy());
            let file = if entry.is_dir() {
                let Some(info) = fs::read(entry.join("pet.json"))
                    .ok()
                    .and_then(|d| serde_json::from_slice::<Value>(&d).ok())
                else {
                    continue;
                };
                if info["builtin"] == "miso" {
                    list.push((
                        format!("builtin/{id}"),
                        info["displayName"].as_str().unwrap_or("米酥").to_owned(),
                        entry.join("pet.json"),
                    ));
                    continue;
                }
                let Some(path) = info["spritesheetPath"].as_str() else {
                    continue;
                };
                if path.contains(['/', '\\', ':']) {
                    continue;
                }
                if let Some(label) = info["displayName"].as_str() {
                    name = label.to_string()
                }
                entry.join(path)
            } else {
                entry
            };
            if file.is_file()
                && !file.is_symlink()
                && matches!(
                    file.extension()
                        .and_then(|v| v.to_str())
                        .map(str::to_ascii_lowercase)
                        .as_deref(),
                    Some("png" | "webp" | "jpg" | "jpeg" | "apng" | "gif")
                )
            {
                list.push((id, name, file))
            }
        }
    }
    list.sort();
    list
}
#[tauri::command]
fn skins() -> Value {
    json!({"pets":library().into_iter().map(|(id,name,_)|json!({"id":id,"name":name})).collect::<Vec<_>>(),"root":root(),"codex":codex(),"exe":std::env::current_exe().ok()})
}
#[tauri::command]
async fn skin(id: String) -> Result<tauri::ipc::Response, String> {
    if id.starts_with("builtin/") {
        return Err("内置形象".into());
    }
    let file = library()
        .into_iter()
        .find(|x| x.0 == id)
        .ok_or("找不到形象")?
        .2;
    if file.metadata().map_err(|e| e.to_string())?.len() > 67108864 {
        return Err("图片过大".into());
    }
    Ok(tauri::ipc::Response::new(
        fs::read(file).map_err(|e| e.to_string())?,
    ))
}
#[tauri::command]
async fn save_zip(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<bool, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("压缩包格式错误".into());
    };
    let Some(file) = app
        .dialog()
        .file()
        .set_file_name("PetMyPet.zip")
        .add_filter("ZIP", &["zip"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    use std::io::Write;
    let path = file.into_path().map_err(|e| e.to_string())?;
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().ok_or("无效路径")?)
        .map_err(|e| e.to_string())?;
    tmp.write_all(data)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    tmp.persist(path).map_err(|e| e.to_string())?;
    Ok(true)
}
#[tauri::command]
fn playlist(app: AppHandle, names: Vec<String>) -> Result<(), String> {
    let menu = app.state::<Submenu<tauri::Wry>>();
    let update = || -> tauri::Result<()> {
        while menu.items()?.len() > 4 {
            menu.remove_at(4)?;
        }
        if !names.is_empty() {
            menu.append(&MenuItem::with_id(
                &app,
                "play:random",
                "随机播放一个",
                true,
                None::<&str>,
            )?)?;
            for (i, name) in names.iter().enumerate() {
                menu.append(&MenuItem::with_id(
                    &app,
                    format!("play:{i}"),
                    name.replace('\0', ""),
                    true,
                    None::<&str>,
                )?)?;
            }
        }
        Ok(())
    };
    update().map_err(|e| e.to_string())
}
#[tauri::command]
fn startup(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let manager = app.autolaunch();
    if let Some(enable) = enabled {
        (if enable {
            manager.enable()
        } else {
            manager.disable()
        })
        .map_err(|e| e.to_string())?;
    }
    manager.is_enabled().map_err(|e| e.to_string())
}
fn main() {
    let args: Vec<_> = std::env::args().collect();
    if args.get(1).map(String::as_str) == Some("--repair-claude") {
        if let Err(e) = integrations::integrate("Claude Code".into(), true) {
            eprintln!("{e}");
            std::process::exit(1)
        }
        println!("{}", integrations::claude_status());
        return;
    }
    if args.get(1).map(String::as_str) == Some("--editor") {
        if args.len() != 4 {
            std::process::exit(64)
        }
        match editors::execute(&args[2], &args[3]) {
            Ok(s) => println!("{s}"),
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1)
            }
        }
        return;
    }
    if let Some(code) = events::cli(&args) {
        std::process::exit(code)
    }
    let mut monitor = Monitor::default();
    monitor.repo = fs::read(root().join("Desktop/repo.json"))
        .ok()
        .and_then(|v| serde_json::from_slice(&v).ok())
        .flatten();
    let mut builder = tauri::Builder::default();
    if !smoke::enabled() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            settings(app, "library")
        }));
    }
    builder
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .manage(Mutex::new(monitor))
        .manage(resources::Mounts::default())
        .manage(std::sync::atomic::AtomicUsize::new(0))
        .register_uri_scheme_protocol("petrig", |ctx, req| {
            resources::serve(ctx.app_handle(), req.uri().path()).unwrap_or_else(|| {
                tauri::http::Response::builder()
                    .status(404)
                    .body(vec![])
                    .unwrap()
            })
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            startup,
            control,
            poll,
            repo,
            skins,
            skin,
            save_zip,
            codec::decode,
            integrations::integrate,
            integrations::claude_status,
            editors::editor_action,
            editors::editors_status,
            platform::jump,
            resources::mount_rig,
            resources::rig_state,
            resources::unmount_rig,
            resources::install_rig,
            resources::rig_files,
            resources::rig_file,
            resources::open_folder,
            resources::link_frames,
            resources::linked_frames,
            playlist,
            smoke::options,
            smoke::snapshot,
            platform::windows_for_pet,
            platform::display_policy,
            platform::foreground
        ])
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            let playlist = Submenu::with_id(app, "playlist", "点播动作", true)?;
            for (i, name) in ["爱心泡泡", "星星雨", "摇摆舞", "空中转圈"]
                .iter()
                .enumerate()
            {
                playlist.append(&MenuItem::with_id(
                    app,
                    format!("demo:{i}"),
                    name,
                    true,
                    None::<&str>,
                )?)?;
            }
            app.manage(playlist.clone());
            let menu = MenuBuilder::new(app)
                .item(&playlist)
                .text("library", "形象与设置")
                .text("studio", "制作动作")
                .text("jobs", "任务看板")
                .separator()
                .text("pat", "摸摸它")
                .text("toggle", "显示 / 隐藏")
                .text("home", "回到主屏幕")
                .separator()
                .text("quit", "退出 PetMyPet")
                .build()?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("PetMyPet")
                .menu(&menu)
                .on_menu_event(|app, e| control(app.clone(), e.id().as_ref().into()))
                .build(app)?;
            platform::display_policy(app.handle().clone(), true, true)?;
            home(app.handle());
            smoke::start(app.handle());
            if smoke::enabled() || args.iter().any(|a| a == "--settings") {
                settings(app.handle(), "library")
            }
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("PetMyPet startup failed");
}
