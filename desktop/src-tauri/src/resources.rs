#[cfg(test)]
use serde_json::json;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{http::Response, AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

pub fn root() -> PathBuf {
    std::env::var_os("PETMYPET_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::data_local_dir().unwrap().join("PetMyPet"))
}
pub fn files(dir: &Path) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
}

const LIVE: &[&str] = &["live2dcubismcore.min.js", "pixi.min.js", "cubism4.min.js"];
const SPINE: &[&str] = &["spine-player.js"];
pub struct Mount {
    dir: PathBuf,
    row: u8,
    paused: bool,
    status: u8,
}
pub type Mounts = Mutex<HashMap<String, Mount>>;
#[tauri::command]
pub fn rig_state(
    token: String,
    row: u8,
    paused: bool,
    mounts: tauri::State<Mounts>,
) -> Result<u8, String> {
    let mut lock = mounts.lock().unwrap();
    let model = lock.get_mut(&token).ok_or("模型已卸载")?;
    model.row = row.min(8);
    model.paused = paused;
    Ok(model.status)
}
fn is_data(name: &str) -> bool {
    let path = Path::new(name);
    !name.contains(['\\', ':', '\0'])
        && name
            .split('/')
            .all(|p| !p.is_empty() && p != "." && p != "..")
        && matches!(
            path.extension()
                .and_then(|x| x.to_str())
                .unwrap_or("")
                .to_ascii_lowercase()
                .as_str(),
            "moc3"
                | "skel"
                | "json"
                | "atlas"
                | "bin"
                | "png"
                | "jpg"
                | "jpeg"
                | "webp"
                | "txt"
                | "wav"
                | "mp3"
        )
}
fn inside(dir: &Path, name: &str) -> Option<PathBuf> {
    if !is_data(name) {
        return None;
    }
    let path = dir.join(name).canonicalize().ok()?;
    (path.starts_with(dir.canonicalize().ok()?) && path.is_file()).then_some(path)
}
fn rig_root(id: &str) -> Option<PathBuf> {
    if let Some(key) = id.strip_prefix("model/") {
        let uuid = Uuid::parse_str(key).ok()?;
        return Some(root().join("Desktop/models").join(uuid.to_string()));
    }
    let (_, _, image) = crate::library().into_iter().find(|v| v.0 == id)?;
    let parent = image.parent()?;
    if !parent.join("pet.json").is_file() {
        return None;
    }
    let rig = parent.join("rig");
    (rig.is_dir() && !rig.is_symlink()).then_some(rig)
}
fn enumerate(dir: &Path, base: &Path, list: &mut Vec<String>, depth: usize) -> Result<(), String> {
    if depth > 20 {
        return Err("模型目录嵌套过深".into());
    }
    for file in files(dir) {
        if file.is_symlink() {
            continue;
        }
        if file.is_dir() {
            enumerate(&file, base, list, depth + 1)?;
        } else if let Ok(name) = file.strip_prefix(base) {
            let name = name.to_string_lossy().replace('\\', "/");
            if is_data(&name) {
                list.push(name)
            }
            if list.len() > 1600 {
                return Err("模型文件过多".into());
            }
        }
    }
    Ok(())
}
#[tauri::command]
pub fn rig_files(id: String) -> Result<Vec<String>, String> {
    let mut out = vec![];
    if let Some(dir) = rig_root(&id) {
        enumerate(&dir, &dir, &mut out, 0)?;
    }
    Ok(out)
}
#[tauri::command]
pub async fn rig_file(id: String, name: String) -> Result<tauri::ipc::Response, String> {
    let file = rig_root(&id)
        .and_then(|dir| inside(&dir, &name))
        .ok_or("缺少模型资源")?;
    if file.metadata().map_err(|e| e.to_string())?.len() > 268435456 {
        return Err("资源过大".into());
    }
    Ok(tauri::ipc::Response::new(
        fs::read(file).map_err(|e| e.to_string())?,
    ))
}
// Transfer one length-prefixed JSON manifest and the concatenated binary files.
fn install(bytes: &[u8], dest: &Path) -> Result<(), String> {
    let header = bytes.get(..4).ok_or("缺少清单")?;
    let size = u32::from_le_bytes(header.try_into().unwrap()) as usize;
    let items: Vec<(String, usize)> =
        serde_json::from_slice(bytes.get(4..4 + size).ok_or("清单错误")?)
            .map_err(|e| e.to_string())?;
    if items.len() > 1600 || bytes.len() > 270_000_000 {
        return Err("模型过大".into());
    }
    let mut cursor = 4 + size;
    for (name, len) in items {
        if !is_data(&name) {
            return Err("不允许的模型文件".into());
        }
        let end = cursor.checked_add(len).ok_or("文件长度错误")?;
        let file = dest.join(name);
        let part = bytes.get(cursor..end).ok_or("文件长度错误")?;
        fs::create_dir_all(file.parent().unwrap()).map_err(|e| e.to_string())?;
        use std::io::Write;
        fs::File::create_new(file)
            .and_then(|mut f| f.write_all(part))
            .map_err(|e| e.to_string())?;
        cursor = end;
    }
    if cursor != bytes.len() {
        return Err("多余的文件数据".into());
    }
    manifest(dest)?;
    Ok(())
}
fn manifest(dir: &Path) -> Result<&'static [&'static str], String> {
    let cfg: Value = serde_json::from_slice(
        &fs::read(inside(dir, "rig.json").ok_or("缺少 rig.json")?).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    inside(dir, cfg["model"].as_str().ok_or("未指定模型")?).ok_or("模型路径无效")?;
    match cfg["engine"].as_str() {
        Some("live2d") => Ok(LIVE),
        Some("spine") => {
            inside(dir, cfg["atlas"].as_str().ok_or("缺少 atlas")?).ok_or("图集路径无效")?;
            Ok(SPINE)
        }
        _ => Err("未知模型类型".into()),
    }
}
#[tauri::command]
pub async fn install_rig(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("无模型数据".into());
    };
    let key = Uuid::new_v4().to_string();
    let dest = root().join("Desktop/models").join(&key);
    if let Err(e) = install(data, &dest) {
        let _ = fs::remove_dir_all(&dest);
        return Err(e);
    }
    Ok(format!("model/{key}"))
}
#[tauri::command]
pub fn mount_rig(id: String, mounts: tauri::State<Mounts>) -> Result<Option<String>, String> {
    let Some(dir) = rig_root(&id) else {
        return Ok(None);
    };
    let libs = manifest(&dir)?;
    let missing = libs
        .iter()
        .filter(|f| !root().join("Runtimes").join(f).is_file())
        .copied()
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        return Err(format!("缺少 {}，已使用预览图", missing.join("、")));
    }
    let token = Uuid::new_v4().to_string();
    mounts.lock().unwrap().insert(
        token.clone(),
        Mount {
            dir,
            row: 0,
            paused: false,
            status: 0,
        },
    );
    Ok(Some(token))
}
#[tauri::command]
pub fn unmount_rig(token: String, mounts: tauri::State<Mounts>) {
    mounts.lock().unwrap().remove(&token);
}
pub fn serve(app: &AppHandle, path: &str) -> Option<Response<Vec<u8>>> {
    let (token, part) = path.strip_prefix('/')?.split_once('/')?;
    let state = app.state::<Mounts>();
    let dir = {
        let mut lock = state.lock().ok()?;
        let model = lock.get_mut(token)?;
        if matches!(part, "_ready" | "_error" | "_motion") {
            if part == "_ready" {
                model.status = 1
            }
            if part == "_error" {
                model.status = 2
            }
            if crate::smoke::enabled() && part != "_motion" {
                eprintln!("renderer {part}");
            }
            return Response::builder()
                .header("Access-Control-Allow-Origin", "*")
                .header("Cache-Control", "no-store")
                .header("Content-Type", "application/json")
                .body(serde_json::to_vec(&(model.row, model.paused)).ok()?)
                .ok();
        }
        model.dir.clone()
    };
    let part = percent_encoding::percent_decode_str(part)
        .decode_utf8()
        .ok()?;
    let name = part.as_ref();
    if crate::smoke::enabled() {
        eprintln!("model request {name}");
    }
    let (mime, data) = if name == "index.html" {
        let scripts = manifest(&dir)
            .ok()?
            .iter()
            .map(|lib| format!("<script src=\"runtime/{lib}\"></script>"))
            .collect::<String>();
        (
            "text/html; charset=utf-8",
            include_str!("rig.html")
                .replace("<!--libs-->", &scripts)
                .into_bytes(),
        )
    } else if let Some(lib) = name.strip_prefix("runtime/") {
        if !LIVE.contains(&lib) && !SPINE.contains(&lib) {
            return None;
        }
        (
            "application/javascript",
            fs::read(root().join("Runtimes").join(lib)).ok()?,
        )
    } else {
        let file = inside(&dir, name)?;
        let mime = match file.extension()?.to_str()? {
            "json" => "application/json",
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "atlas" | "txt" => "text/plain",
            "wav" => "audio/wav",
            "mp3" => "audio/mpeg",
            _ => "application/octet-stream",
        };
        (mime, fs::read(file).ok()?)
    };
    Response::builder()
        .header("Access-Control-Allow-Origin", "*")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Type", mime)
        .body(data)
        .ok()
}
#[tauri::command]
pub fn open_folder(kind: String) -> Result<(), String> {
    if !matches!(kind.as_str(), "Pets" | "Runtimes") {
        return Err("未知目录".into());
    }
    let folder = root().join(kind);
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    std::process::Command::new(if cfg!(windows) {
        "explorer.exe"
    } else if cfg!(target_os = "macos") {
        "/usr/bin/open"
    } else {
        "xdg-open"
    })
    .arg(folder)
    .spawn()
    .map_err(|e| e.to_string())?;
    Ok(())
}
fn bindings() -> PathBuf {
    root().join("Desktop/folders.json")
}
fn lookup() -> HashMap<String, PathBuf> {
    fs::read(bindings())
        .ok()
        .and_then(|d| serde_json::from_slice(&d).ok())
        .unwrap_or_default()
}
fn sequence(path: &Path) -> Vec<PathBuf> {
    let mut list = files(path)
        .filter(|p| {
            p.is_file()
                && !p.is_symlink()
                && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("png"))
        })
        .collect::<Vec<_>>();
    list.sort_by(|a, b| natord::compare(&a.to_string_lossy(), &b.to_string_lossy()));
    list.truncate(60);
    list
}
#[tauri::command]
pub async fn link_frames(app: AppHandle) -> Result<Option<String>, String> {
    let Some(dir) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let dir = dir.into_path().map_err(|e| e.to_string())?;
    if sequence(&dir).is_empty() {
        return Err("请选择含 PNG 的目录".into());
    }
    let key = Uuid::new_v4().to_string();
    let mut map = lookup();
    map.insert(key.clone(), dir);
    fs::create_dir_all(bindings().parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(bindings(), serde_json::to_vec(&map).unwrap()).map_err(|e| e.to_string())?;
    Ok(Some(key))
}
#[tauri::command]
pub async fn linked_frames(key: String) -> Result<tauri::ipc::Response, String> {
    let path = lookup().remove(&key).ok_or("目录未关联")?;
    let mut out = Vec::new();
    for file in sequence(&path) {
        let meta = file.metadata().map_err(|e| e.to_string())?;
        if meta.len() + out.len() as u64 > 128 * 1024 * 1024 {
            return Err("序列超过 128 MiB".into());
        }
        let data = fs::read(file).map_err(|e| e.to_string())?;
        if !data.starts_with(b"\x89PNG\r\n\x1a\n") {
            continue;
        }
        out.extend((data.len() as u32).to_le_bytes());
        out.extend(data);
    }
    if out.is_empty() {
        return Err("关联的 PNG 序列不可用".into());
    }
    Ok(tauri::ipc::Response::new(out))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn model_files() {
        assert!(!is_data("../x.json"));
        assert!(!is_data("x.js"));
        assert!(!is_data("/tmp/image.png"));
        let tmp = std::env::temp_dir().join(Uuid::new_v4().to_string());
        for engine in ["live2d", "spine"] {
            let dir = tmp.join(engine);
            let cfg =
                json!({"engine":engine,"model":"model.json","atlas":"data.atlas"}).to_string();
            let manifest = json!([
                ["rig.json", cfg.len()],
                ["model.json", 2],
                ["data.atlas", 1]
            ])
            .to_string();
            let mut bytes = (manifest.len() as u32).to_le_bytes().to_vec();
            bytes.extend(manifest.as_bytes());
            bytes.extend(cfg.as_bytes());
            bytes.extend(b"{}a");
            install(&bytes, &dir).unwrap();
            assert!(inside(&dir, "model.json").is_some());
            assert!(inside(&dir, "../spine/rig.json").is_none());
        }
        for n in ["10.png", "2.png"] {
            fs::write(tmp.join(n), b"").unwrap()
        }
        assert!(sequence(&tmp)[0].ends_with("2.png"));
        fs::remove_dir_all(tmp).unwrap();
    }
}
