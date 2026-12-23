use chrono::{DateTime, Local};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    process::Command,
};
use uuid::Uuid;

pub fn root() -> PathBuf {
    std::env::var_os("PETMYPET_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::data_local_dir().unwrap().join("PetMyPet"))
}
pub fn codex() -> PathBuf {
    std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| dirs::home_dir().unwrap().join(".codex"))
}
pub fn files(dir: &Path) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
}
pub fn now() -> f64 {
    Local::now().timestamp_millis() as f64 / 1000.
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Signal {
    source: String,
    session: String,
    state: String,
    time: f64,
    #[serde(default)]
    label: Option<String>,
    #[serde(default)]
    detail: Option<String>,
    #[serde(default)]
    pid: Option<u32>,
}
impl Signal {
    fn new(source: &str, session: &str, state: &str) -> Self {
        Self {
            source: source.into(),
            session: session.into(),
            state: state.into(),
            time: now(),
            label: None,
            detail: None,
            pid: None,
        }
    }
    fn valid(&self) -> bool {
        matches!(
            self.state.as_str(),
            "idle" | "working" | "waiting" | "done" | "thinking" | "failed" | "rest"
        ) && !self.session.is_empty()
            && !self.source.is_empty()
            && self.time.is_finite()
    }
    fn emit(&self) -> Result<(), String> {
        if !self.valid() {
            return Err("invalid signal".into());
        }
        let folder = root().join("Events");
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let f = folder.join(Uuid::new_v4().to_string());
        fs::write(&f, serde_json::to_vec(self).unwrap())
            .and_then(|_| fs::rename(&f, f.with_extension("json")))
            .map_err(|e| e.to_string())
    }
}
pub fn cli(args: &[String]) -> Option<i32> {
    match args.get(1)?.as_str() {
        "emit" => Some(
            if args.len() >= 4
                && Signal::new(
                    &args[2],
                    args.get(4).map(String::as_str).unwrap_or("main"),
                    &args[3],
                )
                .emit()
                .is_ok()
            {
                0
            } else {
                64
            },
        ),
        "--claude" => {
            if let Ok(d) = serde_json::from_reader::<_, Value>(std::io::stdin().lock()) {
                let state = match d["hook_event_name"].as_str().unwrap_or("") {
                    "UserPromptSubmit" => "thinking",
                    "PreToolUse" | "PostToolUse" => "working",
                    "PermissionRequest" => "waiting",
                    "Stop" => "done",
                    "SessionEnd" => "idle",
                    _ => return Some(0),
                };
                let mut s = Signal::new(
                    "Claude Code",
                    d["session_id"].as_str().unwrap_or("main"),
                    state,
                );
                s.pid = crate::platform::host_pid();
                s.label = d["cwd"]
                    .as_str()
                    .and_then(|c| Path::new(c).file_name())
                    .map(|s| s.to_string_lossy().into_owned());
                let _ = s.emit();
            }
            Some(0)
        }
        "--check" => {
            let batch = Monitor::default().poll(true, false);
            let library = crate::library();
            for (id, _, file) in &library {
                if !id.starts_with("builtin/") && image::image_dimensions(file).is_err() {
                    eprintln!("invalid image: {id}");
                    return Some(1);
                }
            }
            println!(
                "Skins {} · Codex events {}",
                library.len() + 1,
                batch["events"].as_array().unwrap().len()
            );
            Some(0)
        }
        _ => None,
    }
}
#[derive(Default)]
pub struct Monitor {
    offsets: HashMap<PathBuf, u64>,
    resumed: HashSet<PathBuf>,
    next_discovery: f64,
    watcher: Option<RecommendedWatcher>,
    changes: Arc<Mutex<HashSet<PathBuf>>>,
    usage: HashMap<String, u64>,
    pub repo: Option<PathBuf>,
    pub head: Option<String>,
    conflict: bool,
    last_git: f64,
}
impl Monitor {
    fn parse(&mut self, line: &[u8], session: &str) -> Option<Signal> {
        let d: Value = serde_json::from_slice(line).ok()?;
        if d["type"] != "event_msg" {
            return None;
        }
        let p = &d["payload"];
        let state = match p["type"].as_str()? {
            "token_count" => {
                if let Some(n) = p["info"]["total_token_usage"]["total_tokens"].as_u64() {
                    self.usage.insert(session.into(), n);
                }
                return None;
            }
            "task_started" => "thinking",
            "task_complete" => "done",
            "turn_aborted" => "idle",
            "error" => "failed",
            "exec_approval_request" | "apply_patch_approval_request" => "waiting",
            "item_completed" => match p["item"]["type"].as_str()? {
                "CommandExecution" | "FileChange" | "Extension" | "McpToolCall" => "working",
                "Reasoning" => "thinking",
                _ => return None,
            },
            _ => return None,
        };
        let mut s = Signal::new("Codex", session, state);
        s.time = DateTime::parse_from_rfc3339(d["timestamp"].as_str()?)
            .ok()?
            .timestamp_millis() as f64
            / 1000.;
        Some(s)
    }
    fn tail(&mut self, file: &Path) -> std::io::Result<Vec<Signal>> {
        let mut f = fs::File::open(file)?;
        let size = f.metadata()?.len();
        let mut start = *self.offsets.get(file).unwrap_or(&0);
        if start > size {
            start = 0
        }
        if size == start {
            return Ok(vec![]);
        }
        let skip = size - start > 4_194_304;
        if skip {
            start = size - 4_194_304
        }
        f.seek(SeekFrom::Start(start))?;
        let mut data = Vec::new();
        f.take(size - start).read_to_end(&mut data)?;
        let Some(last) = data.iter().rposition(|b| *b == 10) else {
            return Ok(vec![]);
        };
        self.offsets
            .insert(file.to_owned(), start + last as u64 + 1);
        let session = file.file_name().unwrap().to_string_lossy();
        Ok(data[..last]
            .split(|b| *b == 10)
            .skip(skip as usize)
            .filter_map(|line| self.parse(line, &session))
            .collect())
    }
    fn git(&mut self) -> Option<Signal> {
        let dir = self.repo.as_ref()?;
        if now() - self.last_git < 5. {
            return None;
        }
        self.last_git = now();
        let run = |args: &[&str]| {
            let mut cmd = Command::new("git");
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            let out = cmd
                .arg("--no-optional-locks")
                .arg("-C")
                .arg(dir)
                .args(["-c", "core.fsmonitor=false"])
                .args(args)
                .output()
                .ok()?;
            out.status
                .success()
                .then(|| String::from_utf8_lossy(&out.stdout).trim().to_owned())
        };
        let blocked = !run(&["ls-files", "-u"])?.is_empty();
        let sha = run(&["rev-parse", "--verify", "HEAD"]).unwrap_or_default();
        let changed = self.head.replace(sha.clone()).is_some_and(|s| s != sha);
        let was = std::mem::replace(&mut self.conflict, blocked);
        let msg = if blocked != was {
            if blocked {
                "合并冲突"
            } else {
                "冲突已解除"
            }
        } else if changed
            && !blocked
            && run(&["reflog", "-1", "--format=%gs"])?.starts_with("commit")
        {
            "提交成功"
        } else {
            return None;
        };
        let mut s = Signal::new(
            "Git",
            &dir.to_string_lossy(),
            if blocked { "failed" } else { "done" },
        );
        s.label = dir.file_name().map(|v| v.to_string_lossy().into_owned());
        s.detail = Some(if msg == "提交成功" {
            format!("{msg} {}", sha.chars().take(7).collect::<String>())
        } else {
            msg.into()
        });
        Some(s)
    }
    fn sessions(&mut self, root: &Path) -> Vec<Signal> {
        fn recent(file: &Path) -> bool {
            file.extension().is_some_and(|e| e == "jsonl")
                && file.symlink_metadata().is_ok_and(|m| {
                    m.is_file()
                        && m.modified()
                            .is_ok_and(|t| t.elapsed().unwrap_or_default().as_secs() < 1800)
                })
        }
        // A resumed thread keeps the date of its first turn. Scan older metadata
        // periodically, then tail only active files at the usual one-second rate.
        fn dated(dir: &Path, digits: usize) -> impl Iterator<Item = PathBuf> {
            files(dir).filter(move |d| {
                d.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|s| s.len() == digits && s.bytes().all(|v| v.is_ascii_digit()))
                    && d.symlink_metadata().is_ok_and(|m| m.is_dir())
            })
        }
        if now() >= self.next_discovery {
            if self.watcher.is_none() {
                let changes = Arc::clone(&self.changes);
                if let Ok(mut watcher) =
                    notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                        if let Ok(e) = event {
                            if e.kind.is_access() {
                                return;
                            }
                            if let Ok(mut paths) = changes.lock() {
                                for path in e.paths {
                                    if path.extension().is_some_and(|ext| ext == "jsonl")
                                        && paths.len() < 4096
                                    {
                                        paths.insert(path);
                                    }
                                }
                            }
                        }
                    })
                {
                    if watcher.watch(root, RecursiveMode::Recursive).is_ok() {
                        self.watcher = Some(watcher)
                    }
                }
            }
            self.next_discovery = now() + if self.watcher.is_some() { 300. } else { 5. };
            self.resumed.clear();
            for year in dated(root, 4) {
                for month in dated(&year, 2) {
                    for day in dated(&month, 2) {
                        self.resumed.extend(files(&day).filter(|f| recent(f)))
                    }
                }
            }
            self.offsets.retain(|p, _| self.resumed.contains(p));
            self.usage.retain(|key, _| {
                self.resumed
                    .iter()
                    .any(|p| p.file_name().is_some_and(|n| n == key.as_str()))
            });
        }
        if let Ok(mut dirty) = self.changes.lock() {
            self.resumed.extend(dirty.drain().filter(|path| {
                let Ok(rel) = path.strip_prefix(root) else {
                    return false;
                };
                let parts: Vec<_> = rel.iter().collect();
                parts.len() == 4
                    && parts[..3].iter().zip([4, 2, 2]).all(|(p, n)| {
                        p.len() == n && p.as_encoded_bytes().iter().all(u8::is_ascii_digit)
                    })
            }));
        }
        self.resumed.retain(|p| recent(p));
        let mut events = vec![];
        for file in self.resumed.clone() {
            if self
                .offsets
                .get(&file)
                .is_some_and(|off| file.metadata().is_ok_and(|m| m.len() == *off))
            {
                continue;
            }
            events.extend(self.tail(&file).unwrap_or_default());
        }
        events
    }
    pub fn poll(&mut self, listen: bool, queue: bool) -> Value {
        let mut events = if listen {
            self.sessions(&codex().join("sessions"))
        } else {
            self.offsets.clear();
            self.usage.clear();
            self.resumed.clear();
            self.watcher = None;
            self.changes = Arc::default();
            self.next_discovery = 0.;
            vec![]
        };
        if queue {
            for file in files(&root().join("Events")) {
                if file.extension().is_some_and(|e| e == "json")
                    && file.metadata().is_ok_and(|m| m.len() < 65536)
                {
                    if let Some(s) = fs::read(&file)
                        .ok()
                        .and_then(|v| serde_json::from_slice::<Signal>(&v).ok())
                        .filter(Signal::valid)
                    {
                        if listen || s.source != "Codex" {
                            events.push(s)
                        }
                        let _ = fs::remove_file(file);
                    }
                }
            }
            if let Some(s) = self.git() {
                events.push(s)
            }
        }
        events.sort_by(|a, b| a.time.total_cmp(&b.time));
        json!({"events":events,"usage":self.usage,"repo":self.repo})
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn discover_new_session_and_ignore_duplicates() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        let dir = root.join("2020/03/09");
        fs::create_dir_all(&dir).unwrap();
        let mut m = Monitor::default();
        assert!(m.sessions(&root).is_empty());
        let path = dir.join("new.jsonl");
        fs::write(&path,format!("{}\n",json!({"type":"event_msg","timestamp":Local::now().to_rfc3339(),"payload":{"type":"task_started"}}))).unwrap();
        let mut got = vec![];
        for _ in 0..80 {
            got = m.sessions(&root);
            if !got.is_empty() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        assert_eq!(got.len(), 1);
        assert!(m.sessions(&root).is_empty());
    }
    #[test]
    fn resumes_old_sessions_without_replaying() {
        let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let dir = root.join("2001/01/01");
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("old.jsonl");
        let line = |kind: &str| {
            format!(
                "{}\n",
                json!({"type":"event_msg","timestamp":Local::now().to_rfc3339(),"payload":{"type":kind}})
            )
        };
        let start = line("task_started");
        fs::write(&file, &start).unwrap();
        let mut monitor = Monitor::default();
        assert_eq!(monitor.sessions(&root)[0].state, "thinking");
        assert!(monitor.sessions(&root).is_empty());
        fs::write(&file, start + &line("task_complete")).unwrap();
        assert_eq!(monitor.sessions(&root)[0].state, "done");
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn partial() {
        let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let path = dir.join("demo.jsonl");
        let data = |kind: &str| {
            json!({"type":"event_msg","timestamp":"2026-12-17T00:00:00Z","payload":{"type":kind}})
                .to_string()
        };
        let text = format!("{}\n{}", data("task_started"), data("task_complete"));
        let mut m = Monitor::default();
        fs::write(&path, &text).unwrap();
        assert_eq!(m.tail(&path).unwrap()[0].state, "thinking");
        fs::write(&path, format!("{text}\n")).unwrap();
        assert_eq!(m.tail(&path).unwrap()[0].state, "done");
        assert!(m.tail(&path).unwrap().is_empty());
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}

#[cfg(test)]
mod git_tests {
    use super::*;
    #[test]
    fn commit_conflict_and_abort() {
        let path = std::env::temp_dir().join(Uuid::new_v4().to_string());
        fs::create_dir(&path).unwrap();
        let git = |args: &[&str]| {
            Command::new("git")
                .current_dir(&path)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env("GIT_CONFIG_GLOBAL", path.join("unused"))
                .args([
                    "-c",
                    "user.name=Fixture",
                    "-c",
                    "user.email=fixture@example.invalid",
                ])
                .args(args)
                .output()
                .unwrap()
                .status
                .success()
        };
        let commit = |name: &str| {
            fs::write(path.join("sample"), name).unwrap();
            assert!(git(&["add", "sample"]));
            assert!(git(&["commit", "-m", name]));
        };
        assert!(git(&["init", "-b", "main"]));
        let mut monitor = Monitor {
            repo: Some(path.clone()),
            ..Default::default()
        };
        let mut check = || {
            monitor.last_git = 0.;
            monitor.git().map(|s| s.state)
        };
        assert_eq!(check(), None);
        commit("first");
        assert_eq!(check().as_deref(), Some("done"));
        assert!(git(&["checkout", "-b", "other"]));
        commit("other");
        assert!(git(&["checkout", "main"]));
        commit("main");
        assert!(!git(&["merge", "other"]));
        assert_eq!(check().as_deref(), Some("failed"));
        assert!(git(&["merge", "--abort"]));
        assert_eq!(check().as_deref(), Some("done"));
        fs::remove_dir_all(path).unwrap();
    }
}
