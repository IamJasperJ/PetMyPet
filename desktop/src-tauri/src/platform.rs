#[tauri::command]
pub fn foreground() -> Option<([f64; 6], String)> {
    #[cfg(target_os = "macos")]
    unsafe {
        extern "C" {
            fn pet_front(out: *mut f64, name: *mut std::ffi::c_char, len: usize) -> i32;
        }
        let mut values = [0.; 6];
        let mut name = [0i8; 1024];
        let status = pet_front(values.as_mut_ptr(), name.as_mut_ptr(), name.len());
        values[5] = (status == 2) as i32 as f64;
        return (status != 0).then(|| {
            (
                values,
                std::ffi::CStr::from_ptr(name.as_ptr())
                    .to_string_lossy()
                    .into_owned(),
            )
        });
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::{Foundation::*, System::Threading::*, UI::WindowsAndMessaging::*};
        let hwnd = GetForegroundWindow();
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 || pid == std::process::id() || IsIconic(hwnd) != 0 {
            return None;
        }
        let mut r = RECT::default();
        if GetWindowRect(hwnd, &mut r) == 0 {
            return None;
        }
        let mut name = String::new();
        let mut meeting = false;
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if !handle.is_null() {
            let mut path = [0u16; 1024];
            let mut n = path.len() as u32;
            if QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut n) != 0 {
                let exe = String::from_utf16_lossy(&path[..n as usize]).to_lowercase();
                name = exe
                    .rsplit('\\')
                    .next()
                    .unwrap_or_default()
                    .trim_end_matches(".exe")
                    .into();
                meeting = matches!(
                    exe.rsplit('\\').next(),
                    Some("zoom.exe" | "teams.exe" | "ms-teams.exe" | "wemeetapp.exe" | "webex.exe")
                );
            }
            CloseHandle(handle);
        }
        return Some((
            [
                r.left as f64,
                r.top as f64,
                (r.right - r.left) as f64,
                (r.bottom - r.top) as f64,
                pid as f64,
                meeting as i32 as f64,
            ],
            name,
        ));
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    None
}
#[tauri::command]
pub fn windows_for_pet() -> Vec<[f64; 5]> {
    #[cfg(target_os = "macos")]
    unsafe {
        extern "C" {
            fn pet_windows(out: *mut f64, limit: i32) -> i32;
        }
        let mut items = vec![[0.; 5]; 128];
        let n = pet_windows(items.as_mut_ptr().cast(), 128);
        items.truncate(n as usize);
        return items;
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::{Foundation::*, UI::WindowsAndMessaging::*};
        unsafe extern "system" fn each(hwnd: HWND, data: LPARAM) -> i32 {
            let mut r = RECT::default();
            if IsWindowVisible(hwnd) != 0
                && IsIconic(hwnd) == 0
                && GetWindowRect(hwnd, &mut r) != 0
                && r.right - r.left > 150
                && r.bottom - r.top > 80
                && GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW as i32 == 0
            {
                let items = &mut *(data as *mut Vec<[f64; 5]>);
                items.push([
                    r.left as f64,
                    r.top as f64,
                    (r.right - r.left) as f64,
                    (r.bottom - r.top) as f64,
                    hwnd as usize as f64,
                ]);
                if items.len() >= 128 {
                    return 0;
                }
            }
            1
        }
        let mut items: Vec<[f64; 5]> = vec![];
        EnumWindows(Some(each), (&mut items as *mut Vec<[f64; 5]>) as isize);
        return items;
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    vec![]
}
#[tauri::command]
pub fn display_policy(app: tauri::AppHandle, top: bool, spaces: bool) -> Result<(), String> {
    use tauri::Manager;
    let pet = app.get_webview_window("pet").ok_or("找不到桌宠窗口")?;
    #[cfg(target_os = "macos")]
    unsafe {
        extern "C" {
            fn pet_configure(ptr: *mut std::ffi::c_void, top: i32, spaces: i32) -> i32;
        }
        let ptr = pet.ns_window().map_err(|e| e.to_string())?;
        if pet_configure(ptr, top as i32, spaces as i32) == 0 {
            return Err("全屏辅助窗口属性未生效".into());
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        pet.set_always_on_top(top).map_err(|e| e.to_string())?;
        #[cfg(not(windows))]
        pet.set_visible_on_all_workspaces(spaces)
            .map_err(|e| e.to_string())?;
        #[cfg(windows)]
        let _ = spaces;
    }
    Ok(())
}
