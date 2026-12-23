use serde_json::{json, Value};
use std::{fs, io, path::Path};
use uuid::Uuid;
const HOOKS: [&str; 6] = [
    "UserPromptSubmit",
    "PreToolUse",
    "PermissionRequest",
    "PostToolUse",
    "Stop",
    "SessionEnd",
];
fn managed(v: &Value) -> bool {
    let Some(cmd) = v["hooks"][0]["command"].as_str() else {
        return false;
    };
    if v != &json!({"hooks":[{"type":"command","command":cmd,"timeout":3}]}) {
        return false;
    }
    let Some(raw) = cmd.strip_suffix(" --claude") else {
        return false;
    };
    let path = raw
        .trim_matches(['\'', '"'])
        .replace('\\', "/")
        .to_lowercase();
    path.ends_with("/petmypet desktop.app/contents/macos/petmypet")
        || path.ends_with("/petmypet.exe")
        || path.ends_with("/petmypet")
}
fn command() -> io::Result<Value> {
    let exe = std::env::current_exe()?;
    let command = if cfg!(windows) {
        format!("\"{}\" --claude", exe.to_string_lossy().replace('\\', "/"))
    } else {
        format!(
            "'{}' --claude",
            exe.to_string_lossy().replace('\'', "'\"'\"'")
        )
    };
    Ok(json!({"hooks":[{"type":"command","command":command,"timeout":3}]}))
}
#[tauri::command]
pub fn claude_status() -> String {
    let Some(path) = dirs::home_dir().map(|h| h.join(".claude/settings.json")) else {
        return "找不到用户目录".into();
    };
    let Some(cfg) = fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
    else {
        return "未找到有效的 settings.json".into();
    };
    let current = command().ok();
    let mut total = 0;
    let mut valid = 0;
    for name in HOOKS {
        let Some(list) = cfg["hooks"][name].as_array() else {
            continue;
        };
        let hits = list.iter().filter(|v| managed(v)).count();
        total += hits;
        if hits == 1 && current.as_ref().is_some_and(|v| list.contains(v)) {
            valid += 1
        }
    }
    if valid == 6 {
        "已配置 · 6 项钩子".into()
    } else if total == 0 {
        "未接入".into()
    } else {
        format!("检测到 {total} 项钩子 · 请修复重复、缺失或旧路径")
    }
}
fn claude(home: &Path, add: bool) -> io::Result<()> {
    let dir = home.join(".claude");
    let path = dir.join("settings.json");
    let mut cfg: Value = serde_json::from_slice(&fs::read(&path)?)?;
    let original = cfg.clone();
    let invalid = || io::Error::other("配置格式无效，未修改");
    let hooks = cfg
        .as_object_mut()
        .ok_or_else(invalid)?
        .entry("hooks")
        .or_insert(json!({}))
        .as_object_mut()
        .ok_or_else(invalid)?;
    let entry = command()?;
    for name in HOOKS {
        let list = hooks
            .entry(name)
            .or_insert(json!([]))
            .as_array_mut()
            .ok_or_else(invalid)?;
        list.retain(|v| v != &entry && !managed(v));
        if add {
            list.push(entry.clone())
        }
        if list.is_empty() {
            hooks.remove(name);
        }
    }
    if cfg == original {
        return Ok(());
    }
    let live: Value = serde_json::from_slice(&fs::read(&path)?)?;
    if original != live {
        return Err(io::Error::other("配置在操作中有变化，请重新检测"));
    }
    fs::copy(
        &path,
        dir.join(format!("settings.petmypet-{}.bak", Uuid::new_v4())),
    )?;
    let tmp = dir.join(format!("{}.tmp", Uuid::new_v4()));
    fs::write(&tmp, serde_json::to_vec_pretty(&cfg)?)?;
    fs::set_permissions(&tmp, fs::metadata(&path)?.permissions())?;
    fs::rename(tmp, path)
}
#[tauri::command]
pub fn integrate(tool: String, add: bool) -> Result<(), String> {
    let home = dirs::home_dir().ok_or("找不到用户目录")?;
    match tool.as_str() {
        "VS Code" | "Cursor" => {
            return crate::editors::execute(&tool, if add { "install" } else { "disconnect" })
                .map(|_| ())
        }
        "Claude Code" => claude(&home, add),
        _ => return Err("不支持的应用".into()),
    }
    .map_err(|e| e.to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reversible() {
        let home = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir_all(&home).unwrap();
        fs::create_dir(home.join(".claude")).unwrap();
        let path = home.join(".claude/settings.json");
        let old = json!({"other":"value","hooks":{"Stop":[{"hooks":[{"type":"command","command":"other"}]}]}});
        let mut duplicates = old.clone();
        for _ in 0..2 {
            duplicates["hooks"]["Stop"].as_array_mut().unwrap().push(json!({"hooks":[{"type":"command","command":"'/old/PetMyPet Desktop.app/Contents/MacOS/petmypet' --claude","timeout":3}]}))
        }
        fs::write(&path, duplicates.to_string()).unwrap();
        claude(&home, true).unwrap();
        claude(&home, true).unwrap();
        let edited: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(edited["hooks"]["Stop"].as_array().unwrap().len(), 2);
        claude(&home, false).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap(),
            old
        );
        fs::remove_dir_all(home).unwrap();
    }
}
