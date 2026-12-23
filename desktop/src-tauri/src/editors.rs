use crate::events::{now, root};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    time::Duration,
};
use uuid::Uuid;
const PACKAGE: &str = include_str!("../../../Editor/package.json");
const SCRIPT: &[u8] = include_bytes!("../../../Editor/extension.js");
const VSIX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/petmypet.vsix"));
const OLD_HASH: &str = "681f8722163701c5378d9ca4c8c6aa67d7e9c02a7696f731919dad7e84af7367";
const VER: &str = "0.2.0";
static CHANGE: Mutex<()> = Mutex::new(());
fn read(p: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(p).ok()?).ok()
}
fn common(v: &Value) -> bool {
    v["name"] == "petmypet" && v["publisher"] == "local"
}
fn check(dir: &Path, old: bool) -> &'static str {
    if dir.is_symlink() {
        return "conflict";
    }
    if !dir.exists() {
        return "missing";
    }
    let manifest = dir.join("package.json");
    let js = dir.join("extension.js");
    if !dir.is_dir() || manifest.is_symlink() || js.is_symlink() {
        return "conflict";
    }
    if let Ok(files) = fs::read_dir(dir) {
        if files.flatten().any(|f| {
            !matches!(
                f.file_name().to_str(),
                Some("package.json" | "extension.js" | ".vsixmanifest" | ".DS_Store")
            )
        }) {
            return "conflict";
        }
    }
    if js.exists() {
        let Ok(bytes) = fs::read(&js) else {
            return "conflict";
        };
        if if old {
            Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>()
                != OLD_HASH
        } else {
            bytes != SCRIPT
        } {
            return "conflict";
        }
    }
    if manifest.exists() {
        let Some(mut actual) = read(&manifest) else {
            return "conflict";
        };
        if !common(&actual) {
            return "conflict";
        }
        actual.as_object_mut().unwrap().remove("__metadata");
        let expected = if old {
            json!({"name":"petmypet","publisher":"local","displayName":"PetMyPet","version":"0.1.0","engines":{"vscode":"^1.80.0"},"activationEvents":["onStartupFinished"],"main":"./extension.js"})
        } else {
            serde_json::from_str(PACKAGE).unwrap()
        };
        if actual != expected {
            return "conflict";
        }
    }
    if !js.is_file() || !manifest.is_file() {
        "damaged"
    } else if old {
        "old"
    } else {
        "current"
    }
}
struct Editor {
    name: &'static str,
    key: &'static str,
    base: PathBuf,
    cli: Option<PathBuf>,
}
impl Editor {
    fn new(home: &Path, tool: &str) -> Result<Self, String> {
        let (name, key, cmd, product) = match tool {
            "VS Code" => ("VS Code", "vscode", "code", "Visual Studio Code"),
            "Cursor" => ("Cursor", "cursor", "cursor", "Cursor"),
            _ => return Err("未知编辑器".into()),
        };
        let candidates: Vec<PathBuf> = if cfg!(target_os = "macos") {
            [PathBuf::from("/Applications"), home.join("Applications")]
                .iter()
                .map(|p| p.join(format!("{product}.app/Contents/Resources/app/bin/{cmd}")))
                .collect()
        } else if cfg!(windows) {
            let dir = if cmd == "code" {
                "Microsoft VS Code"
            } else {
                "cursor"
            };
            [
                home.join("AppData/Local/Programs"),
                PathBuf::from(
                    std::env::var_os("ProgramFiles").unwrap_or("C:\\Program Files".into()),
                ),
            ]
            .iter()
            .map(|p| p.join(dir).join(format!("bin/{cmd}.cmd")))
            .collect()
        } else {
            vec![
                PathBuf::from(format!("/usr/bin/{cmd}")),
                PathBuf::from(format!("/usr/local/bin/{cmd}")),
            ]
        };
        Ok(Self {
            name,
            key,
            base: home.join(format!(".{key}/extensions")),
            cli: candidates.into_iter().find(|p| p.is_file()),
        })
    }
    fn health(&self) -> PathBuf {
        root().join("Connections").join(self.key)
    }
    fn dir(&self, v: &str) -> PathBuf {
        self.base.join(format!("local.petmypet-{v}"))
    }
    fn registered(&self) -> Option<String> {
        read(&self.base.join("extensions.json"))?
            .as_array()?
            .iter()
            .find(|v| v["identifier"]["id"] == "local.petmypet")?["version"]
            .as_str()
            .map(String::from)
    }
    fn state(&self) -> &'static str {
        let current = check(&self.dir(VER), false);
        let previous = check(&self.dir("0.1.0"), true);
        if current == "conflict" || previous == "conflict" {
            return "conflict";
        }
        if self.registered().is_some_and(|v| v != VER && v != "0.1.0") {
            return "conflict";
        }
        if current == "missing" {
            return previous;
        }
        current
    }
    fn status(&self) -> Value {
        let beat = read(&self.health().join("heartbeat.json")).unwrap_or_default();
        let last = beat["time"]
            .as_f64()
            .filter(|_| beat["tool"] == self.key && beat["version"] == VER);
        let state = self.state();
        let reg = self.registered();
        json!({"name":self.name,"state":state,"version":VER,"registered":reg,"found":self.cli.is_some(),"running":crate::platform::editor_running(self.key),"last":last,"online":state=="current"&&last.is_some_and(|t|(-2.0..=15.0).contains(&(now()-t)))})
    }
    fn run(&self, args: &[&str]) -> Result<(), String> {
        let exe = self
            .cli
            .as_ref()
            .ok_or_else(|| format!("未找到 {} 的本地命令行，请检查应用安装路径", self.name))?;
        let mut cmd = Command::new(exe);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let out = cmd.args(args).output().map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(format!(
                "{} 命令失败：{}",
                self.name,
                String::from_utf8_lossy(&out.stderr)
                    .chars()
                    .take(360)
                    .collect::<String>()
            ));
        }
        Ok(())
    }
    fn change(&self, action: &str) -> Result<String, String> {
        let _lock = CHANGE.lock().map_err(|_| "接入锁不可用")?;
        let state = self.state();
        let registered = self.registered();
        if state == "conflict" {
            return Err(
                "检测到自定义文件或其他版本，原文件已保留。请先在编辑器里检查 PetMyPet 扩展。"
                    .into(),
            );
        }
        if action == "disconnect" && state == "missing" && registered.is_none() {
            return Ok("已断开".into());
        }
        if action == "install" && state == "current" && registered.as_deref() == Some(VER) {
            return Ok("已安装，无需重复接入".into());
        }
        if self.cli.is_none() {
            return Err(format!("未检测到 {}，请先安装编辑器", self.name));
        }
        let backup = root()
            .join("ExtensionBackups")
            .join(self.key)
            .join(Uuid::new_v4().to_string());
        fs::create_dir_all(&backup).map_err(|e| e.to_string())?;
        let mut old_dirs = Vec::new();
        for (v, legacy) in [(VER, false), ("0.1.0", true)] {
            let dir = self.dir(v);
            if dir.exists() {
                if check(&dir, legacy) == "conflict" {
                    return Err("文件已经变更，已停止".into());
                }
                let dest = backup.join(v);
                fs::create_dir(&dest).map_err(|e| e.to_string())?;
                for file in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
                    if file.path().is_symlink() || !file.path().is_file() {
                        return Err("检测到其他文件，已停止".into());
                    }
                    fs::copy(file.path(), dest.join(file.file_name()))
                        .map_err(|e| e.to_string())?;
                }
                old_dirs.push((dir, legacy));
            }
        }
        if action == "disconnect" {
            if registered.is_some() {
                self.run(&["--uninstall-extension", "local.petmypet"])?;
            }
            for (dir, legacy) in old_dirs {
                if dir.exists() && check(&dir, legacy) != "conflict" {
                    fs::rename(&dir, backup.join(dir.file_name().unwrap()))
                        .map_err(|e| e.to_string())?;
                }
            }
            return Ok("已断开，重载编辑器窗口后停止后台扩展".into());
        }
        let vsix = backup.join("PetMyPet.vsix");
        fs::write(&vsix, VSIX).map_err(|e| e.to_string())?;
        let target = self.dir(VER);
        let displaced = backup.join("incomplete");
        if target.exists() && (state == "damaged" || registered.as_deref() != Some(VER)) {
            fs::rename(&target, &displaced).map_err(|e| e.to_string())?;
        }
        let result = self.run(&[
            "--install-extension",
            vsix.to_str().ok_or("安装路径无效")?,
            "--force",
        ]);
        if result.is_err() || self.state() != "current" || self.registered().as_deref() != Some(VER)
        {
            if displaced.exists() && !target.exists() {
                let _ = fs::rename(displaced, target);
            }
            result?;
            return Err(format!(
                "{} 尚未注册新版扩展，请检查默认配置文件。备份在 {}",
                self.name,
                backup.display()
            ));
        }
        Ok("已安装并注册。若编辑器已开启，请重载窗口。".into())
    }
    fn probe(&self) -> Result<String, String> {
        if self.state() != "current" {
            return Err("请先安装或修复扩展".into());
        }
        let dir = self.health();
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let nonce = Uuid::new_v4().to_string();
        let tmp = dir.join(&nonce);
        fs::write(&tmp, &nonce)
            .and_then(|_| fs::rename(tmp, dir.join("probe")))
            .map_err(|e| e.to_string())?;
        for _ in 0..32 {
            std::thread::sleep(Duration::from_millis(200));
            if read(&dir.join("reply.json")).is_some_and(|v| {
                v["tool"] == self.key && v["version"] == VER && v["nonce"] == nonce
            }) {
                return Ok(format!("{} 已收到测试请求并返回回执", self.name));
            }
        }
        Err(format!(
            "未收到 {} 的回执，请打开或重载窗口，检查扩展是否启用",
            self.name
        ))
    }
}
pub fn execute(tool: &str, action: &str) -> Result<String, String> {
    let editor = Editor::new(&dirs::home_dir().ok_or("无法定位用户目录")?, tool)?;
    match action {
        "status" => Ok(editor.status().to_string()),
        "test" => editor.probe(),
        "install" | "repair" | "disconnect" => editor.change(action),
        _ => Err("未知操作".into()),
    }
}
#[tauri::command]
pub async fn editor_action(tool: String, action: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || execute(&tool, &action))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn editors_status() -> Vec<Value> {
    let Some(home) = dirs::home_dir() else {
        return vec![];
    };
    ["VS Code", "Cursor"]
        .iter()
        .map(|tool| Editor::new(&home, tool).unwrap().status())
        .collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn managed_files() {
        let base = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let editor = Editor::new(&base, "Cursor").unwrap();
        assert_eq!(editor.state(), "missing");
        let d = editor.dir(VER);
        fs::create_dir_all(&d).unwrap();
        assert_eq!(editor.state(), "damaged");
        fs::write(d.join("extension.js"), SCRIPT).unwrap();
        let mut meta: Value = serde_json::from_str(PACKAGE).unwrap();
        meta["__metadata"] = json!({"size":123});
        fs::write(d.join("package.json"), meta.to_string()).unwrap();
        fs::write(
            editor.base.join("extensions.json"),
            json!([{"identifier":{"id":"local.petmypet"},"version":VER}]).to_string(),
        )
        .unwrap();
        assert_eq!(editor.state(), "current");
        assert!(editor.change("install").unwrap().contains("无需"));
        fs::write(d.join("extension.js"), "custom").unwrap();
        assert!(editor.change("repair").is_err());
        assert!(editor.change("disconnect").is_err());
        assert_eq!(
            fs::read_to_string(d.join("extension.js")).unwrap(),
            "custom"
        );
        fs::remove_dir_all(base).unwrap()
    }
}
