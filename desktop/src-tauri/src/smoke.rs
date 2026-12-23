use tauri::{AppHandle, Manager};
pub fn enabled() -> bool {
    std::env::args().any(|arg| arg == "--smoke")
}
#[tauri::command]
pub fn options() -> serde_json::Value {
    if !enabled() {
        return serde_json::Value::Null;
    }
    let pages = [
        "library", "library", "connect", "studio", "habits", "jobs", "packs", "display", "data",
    ];
    let index = std::env::var("PET_PAGE")
        .ok()
        .and_then(|x| x.parse::<usize>().ok())
        .unwrap_or(0);
    serde_json::json!({"page":pages.get(index).unwrap_or(&"library"),"template":std::env::args().any(|s|s=="--smoke-template"),"motion":std::env::args().any(|s|s=="--motion-test"),"skin":std::env::var("PET_TEST_SKIN").ok()})
}
#[tauri::command]
pub fn snapshot(
    app: AppHandle,
    window: tauri::WebviewWindow,
    report: String,
) -> Result<(), String> {
    if !enabled() {
        return Err("Diagnostic mode only".into());
    }
    let label = window.label();
    let folder = std::env::current_dir()
        .map_err(|e| e.to_string())?
        .join("build");
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    std::fs::write(folder.join(format!("{label}.txt")), report).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    {
        let path = std::ffi::CString::new(
            folder
                .join(format!("{label}.png"))
                .to_string_lossy()
                .as_bytes(),
        )
        .unwrap();
        window
            .with_webview(move |wv| unsafe {
                extern "C" {
                    fn pet_snapshot(ptr: *mut std::ffi::c_void, path: *const std::ffi::c_char);
                }
                pet_snapshot(wv.inner(), path.as_ptr());
            })
            .map_err(|e| e.to_string())?;
    }
    let count = app.state::<std::sync::atomic::AtomicUsize>();
    if count.fetch_add(1, std::sync::atomic::Ordering::SeqCst) == 1 {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(2));
            app.exit(0)
        });
    }
    Ok(())
}
pub fn start(app: &AppHandle) {
    if !enabled() {
        return;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(25));
        handle.exit(1)
    });
}
