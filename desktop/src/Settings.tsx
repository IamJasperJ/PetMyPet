import { Habits } from "./Habits";
import { checkUpdates } from "./updates";
import { t } from "./lang";
import { backup, restoreBackup } from "./backup";
import { DataPanel } from "./Data";
import { cancelZip } from "./zip";
import { drafts, remember, recover } from "./storage";
import { Connections } from "./Connections";
import { Display } from "./Display";
import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, emitTo } from "@tauri-apps/api/event";
import {
  PawPrint,
  Database,
  Monitor,
  Clapperboard,
  Smile,
  Activity,
  Plug,
  PackageOpen,
  Play,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Avatar } from "./Avatar";
import { Studio, Slider } from "./Studio";
import {
  clip,
  defaults,
  rows,
  states,
  titles,
  key,
  ended,
  elapsed,
  type Config,
  type Clip,
} from "./core";
import { template } from "./templates";
import {
  smoke,
  snapshot,
  play,
  load,
  save,
  effects,
  type Library,
  type Status,
} from "./bridge";
import { store, loadPack, pack, fallback } from "./assets";
const tabs = [
  ["library", "形象", PawPrint],
  ["studio", "动作工坊", Clapperboard],
  ["habits", "习惯", Smile],
  ["display", "显示", Monitor],
  ["jobs", "任务看板", Activity],
  ["connect", "联动", Plug],
  ["packs", "资源包", PackageOpen],
  ["data", "数据与偏好", Database],
] as const;
const start = Date.now();
export function Settings() {
  const [page, go] = useState(() =>
      location.hash === "#data" ? "data" : "library",
    ),
    [cfg, set] = useState(load),
    [draft, setDraft] = useState(
      () => (!smoke && drafts()[0]) || clip("开心一下"),
    );
  const [lib, library] = useState<Library>({
    pets: [],
    root: "",
    codex: "",
    exe: "",
  });
  const [status, report] = useState<Status>({
    jobs: [],
    mood: "idle",
    caption: "",
  });
  const [msg, note] = useState(""),
    [busy, lock] = useState(false),
    [recipe, apply] = useState<Partial<Config>>();
  const input = useRef<HTMLInputElement>(null);
  const [epoch, reload] = useState(0);
  const latest = useRef(draft),
    dirty = useRef(false);
  function flush() {
    if (smoke || !dirty.current) return;
    try {
      remember(latest.current);
      dirty.current = false;
    } catch {
      note("无法自动保存草稿，请导出动作");
    }
  }
  function edit(c: Clip) {
    if (c.id !== latest.current.id) flush();
    dirty.current = true;
    latest.current = c;
    setDraft(c);
  }
  useEffect(() => {
    const timer = setTimeout(flush, 350);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [draft]);
  useEffect(() => {
    if (!smoke && recover(localStorage).backup)
      note("配置异常，已载入上一版或默认配置");
  }, []);
  const refresh = () =>
    invoke<Library>("skins").then((l) => {
      library(l);
      reload((n) => n + 1);
    });
  useEffect(() => {
    const warn = (e: Event) => note((e as CustomEvent).detail);
    window.addEventListener("rig-error", warn);
    return () => window.removeEventListener("rig-error", warn);
  }, []);
  useEffect(() => {
    if (smoke) {
      go(smoke.page);
      if (smoke.template && smoke.page !== "habits")
        template(0).then((c) => {
          setDraft(c);
          void play({ clip: c });
        });
      if (smoke.page === "habits" && smoke.template) {
        setTimeout(
          () =>
            document
              .querySelector<HTMLButtonElement>(".recipe button")
              ?.click(),
          1100,
        );
        setTimeout(() => {
          if (document.querySelectorAll(".beat").length === 2) {
            document
              .querySelector<HTMLButtonElement>(".recipe .tryRoutine")
              ?.click();
            document.body.dataset.diagnostic = "rules-ok";
          }
        }, 1500);
      }
      if (smoke.page === "data") {
        void backup(cfg, [])
          .then(restoreBackup)
          .then(({ config }) => {
            document.body.dataset.diagnostic =
              config.size === cfg.size ? "backup-ok" : "failed";
          })
          .catch((e) => (document.body.dataset.diagnostic = String(e)));
      }
      setTimeout(snapshot, 3000);
    }
    if (
      !smoke &&
      localStorage.getItem("autoCheck") === "yes" &&
      Date.now() - Number(localStorage.getItem("checked") || 0) > 86400000
    )
      void checkUpdates().then(note);
    refresh().catch((e) => note(String(e)));
    const subs = [
      listen<string>("notice", (e) => note(e.payload)),
      listen<string>("page", (e) => {
        flush();
        go(smoke?.page ?? e.payload);
      }),
      listen<Status>("status", (e) => report(e.payload)),
    ];
    return () => subs.forEach((p) => p.then((f) => f()));
  }, []);
  useEffect(() => {
    if (msg) {
      const timer = setTimeout(() => note(""), 4200);
      return () => clearTimeout(timer);
    }
  }, [msg]);
  function update(changes: Partial<Config>) {
    const next = { ...cfg, ...changes };
    try {
      save(next).catch((e) => note(String(e)));
    } catch (e) {
      note(String(e));
      throw e;
    }
    set(next);
  }
  async function run(fn: () => Promise<void>) {
    lock(true);
    note("");
    try {
      await fn();
      note(t("操作完成"));
    } catch (e) {
      note(String(e));
    } finally {
      lock(false);
    }
  }
  const pets = [{ id: "miso", name: "米酥 · 橘猫" }, ...lib.pets, ...cfg.pets];
  const selected = pets.find((p) => p.id === cfg.selected);
  function add(p: { id: string; name: string }) {
    update({
      selected: p.id,
      pets:
        cfg.pets.some((item) => item.id === p.id) || p.id === "miso"
          ? cfg.pets
          : [...cfg.pets, p],
    });
  }
  const exportZip = (action?: Clip) =>
    run(async () => {
      const data = await pack(cfg, selected?.name || "我的伙伴", action);
      if (!(await invoke("save_zip", data))) throw Error("取消导出");
    });
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (busy) return;
      if (e.altKey && /^Digit[1-8]$/.test(e.code)) {
        e.preventDefault();
        flush();
        go(tabs[Number(e.code.slice(-1)) - 1][0]);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [busy]);
  const intro = tabs.find((t) => t[0] === page);
  return (
    <main className="shell">
      <aside inert={busy}>
        <h1>
          <PawPrint /> PetMyPet
        </h1>
        <div className="portrait">
          <Avatar
            key={epoch}
            cfg={cfg}
            width={135}
            scene={{ mood: status.mood, start }}
          />
        </div>
        <strong>
          {selected?.id === "miso"
            ? t("米酥 · 橘猫")
            : selected?.name || t("正在载入")}
        </strong>
        <small className="status">{status.caption || t("陪你写代码")}</small>
        <nav>
          {tabs.map(([id, name, Icon]) => (
            <button
              className={id === page ? "active" : ""}
              key={id}
              onClick={() => {
                flush();
                go(id);
              }}
            >
              <Icon />
              {t(name)}
            </button>
          ))}
        </nav>
        <small className="version">DESKTOP　/　0.7.0</small>
      </aside>
      <article tabIndex={0} inert={busy} key={page}>
        <header>
          <h2>{t(intro?.[1] ?? "")}</h2>
          <button onClick={() => emitTo("pet", "pat")}>{t("摸摸它")}</button>
          <button onClick={() => update({ muted: !cfg.muted })}>
            {cfg.muted ? <VolumeX /> : <Volume2 />}
            {t(cfg.muted ? "已静音" : "音效")}
          </button>
        </header>
        {page === "library" && (
          <>
            <div className="line">
              <b className="grow">
                {t("我的伙伴 ·")} {pets.length}
              </b>
              <button
                onClick={() =>
                  run(() => invoke("open_folder", { kind: "Pets" }))
                }
              >
                {t("打开形象目录")}
              </button>
              <button
                onClick={() => {
                  void refresh();
                  void emitTo("pet", "reload", {});
                }}
              >
                {t("刷新")}
              </button>
              <label className="button primary">
                <Plus />
                {t("导入图片")}
                <input
                  hidden
                  type="file"
                  accept=".png,.webp,.jpg,.jpeg,.gif,.apng"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f)
                      run(async () => {
                        if (f.size > 67108864) throw Error("图片超过 64 MiB");
                        add({
                          name: f.name,
                          id: await store(
                            new Uint8Array(await f.arrayBuffer()),
                            f.name.split(".").at(-1),
                          ),
                        });
                      });
                  }}
                />
              </label>
            </div>
            <section className="grid">
              {pets.map((p) => (
                <button
                  key={epoch + p.id}
                  className={p.id === cfg.selected ? "selected" : ""}
                  onClick={() => update({ selected: p.id })}
                >
                  <Avatar
                    cfg={{ ...cfg, selected: p.id, paused: true }}
                    width={76}
                    scene={{ mood: "idle", start }}
                  />
                  <span>{p.name}</span>
                </button>
              ))}
            </section>
            <section className="card">
              <div className="pair">
                <Slider
                  name="大小"
                  value={cfg.size}
                  min={80}
                  max={260}
                  step={4}
                  change={(size) => update({ size })}
                />
                <Slider
                  name="速度"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={cfg.speed}
                  change={(speed) => update({ speed })}
                />
              </div>
              <div className="line">
                <label>
                  <input
                    type="checkbox"
                    checked={cfg.bubble}
                    onChange={(e) => update({ bubble: e.target.checked })}
                  />
                  {t("状态气泡")}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={cfg.paused}
                    onChange={(e) => update({ paused: e.target.checked })}
                  />
                  {t("暂停动画")}
                </label>
              </div>
            </section>
            <h3>{t("点播动作")}</h3>
            <div className="line">
              {effects.map((effect) => (
                <button key={t(effect)} onClick={() => play({ effect })}>
                  <Play />
                  {t(effect)}
                </button>
              ))}
            </div>
            <h3>{t("状态与基础动作")}</h3>
            {states.map((m, i) => (
              <div className="line entry" key={m}>
                <span className="grow">{t(titles[i])}</span>
                <select
                  value={cfg.mapping[m] ?? defaults[i]}
                  onChange={(e) =>
                    update({
                      mapping: { ...cfg.mapping, [m]: +e.target.value },
                    })
                  }
                >
                  {rows.map((r, j) => (
                    <option value={j} key={r}>
                      {t(r)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    run(async () => {
                      const folders = { ...cfg.folders },
                        sequences = { ...cfg.sequences };
                      if (folders[m] || sequences[m]) {
                        delete folders[m];
                        delete sequences[m];
                      } else {
                        const id = await invoke<string | null>("link_frames");
                        if (!id) return;
                        folders[m] = id;
                      }
                      update({ folders, sequences });
                    })
                  }
                >
                  {cfg.folders[m] || cfg.sequences[m]
                    ? "移除帧"
                    : "关联 PNG 目录"}
                </button>
                <button
                  onClick={() =>
                    run(async () => {
                      const c = await fallback(cfg, m);
                      await play({
                        mood: m,
                        row: c ? undefined : (cfg.mapping[m] ?? defaults[i]),
                        clip: c,
                      });
                    })
                  }
                >
                  <Play />
                </button>
              </div>
            ))}
          </>
        )}
        {page === "studio" && (
          <Studio
            cfg={cfg}
            draft={draft}
            setDraft={edit}
            update={update}
            run={run}
            exportZip={exportZip}
            importZip={() => input.current?.click()}
          />
        )}
        {page === "habits" && (
          <>
            <Habits cfg={cfg} update={update} />
            <p>{t("勾选后立即生效。散步、探头和玩耍会在空闲时随机触发。")}</p>
            {[
              "沿屏幕底边散步",
              "打盹时移到底边",
              "停靠在前台窗口上沿",
              "看向鼠标",
              "拖动时倾斜",
              "松手后自由落下",
              "空闲时玩耍",
              "深夜休息提醒",
              "从屏幕边缘探头",
            ].map(
              (h, i) =>
                h && (
                  <div key={h} className="line entry">
                    <span className="grow">{t(h)}</span>
                    {[0, 1, 2, 6, 7, 8].includes(i) && (
                      <button onClick={() => emitTo("pet", "habit", i)}>
                        {t("试试")}
                      </button>
                    )}
                    <input
                      type="checkbox"
                      checked={cfg.habits.includes(i)}
                      onChange={(e) =>
                        update({
                          habits: e.target.checked
                            ? [...cfg.habits, i]
                            : cfg.habits.filter((n) => n !== i),
                        })
                      }
                    />
                  </div>
                ),
            )}
          </>
        )}
        {page === "display" && <Display cfg={cfg} update={update} />}
        {page === "jobs" && (
          <>
            <div className="line">
              <strong className="grow">
                {status.jobs.filter((j) => !ended(j)).length} 个进行中
              </strong>
              <button
                onClick={() =>
                  run(async () => {
                    await invoke("repo", { clear: false });
                  })
                }
              >
                {t("监听 Git 仓库")}
              </button>
              {status.repo && (
                <button
                  onClick={() =>
                    run(async () => {
                      await invoke("repo", { clear: true });
                    })
                  }
                >
                  {t("停止")}
                </button>
              )}
            </div>
            <p>{status.repo}</p>
            <section className="line card">
              <label>
                <input
                  type="checkbox"
                  checked={cfg.focus}
                  onChange={(e) => update({ focus: e.target.checked })}
                />
                {t("全屏隐藏")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cfg.meetings}
                  onChange={(e) => update({ meetings: e.target.checked })}
                />
                {t("会议应用前台隐藏")}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cfg.alerts}
                  onChange={(e) => update({ alerts: e.target.checked })}
                />
                {t("强制显示重要气泡")}
              </label>
            </section>
            {status.jobs.length === 0 && (
              <section className="card">
                {t("等待本地任务。可在「联动」查看当前监听位置。")}
              </section>
            )}
            {status.jobs.map((j) => (
              <section className="line card" key={key(j)}>
                <div className="grow">
                  <strong>
                    {j.source} ·{" "}
                    {j.label || j.session.replace(".jsonl", "").slice(-8)}
                  </strong>
                  <p>{j.detail || titles[states.indexOf(j.state)]}</p>
                </div>
                <div>
                  {j.tokens != null && (
                    <small>{j.tokens.toLocaleString()} tokens　</small>
                  )}
                  {elapsed(j, Date.now() / 1000)}
                </div>
                {(j.pid ||
                  [
                    "Claude Code",
                    "Codex",
                    "Git",
                    "Visual Studio Code",
                    "VS Code",
                    "Cursor",
                  ].includes(j.source)) && (
                  <button
                    onClick={() =>
                      run(() =>
                        invoke("jump", {
                          source: j.source,
                          session: j.session,
                          pid: j.pid ?? null,
                        }),
                      )
                    }
                  >
                    {t("返回")}
                  </button>
                )}
              </section>
            ))}
          </>
        )}
        {page === "connect" && (
          <>
            <section className="card">
              <label>
                <input
                  type="checkbox"
                  checked={cfg.listen}
                  onChange={(e) => update({ listen: e.target.checked })}
                />
                {t("自动跟随 Codex 本地会话")}
              </label>
              <p>{lib.codex}</p>
              <small>
                {t("仅在本机解析最近更新的会话。关闭后仍可使用形象。")}
              </small>
            </section>
            <Connections />
            <p>
              VS Code、Cursor 通过本机 CLI 注册内置 VSIX。Claude Code
              将备份并修改现有 settings.json，请新开会话。移动应用前先断开。
            </p>
            <h3>{t("本机事件目录")}</h3>
            <p>{lib.root}/Events</p>
            <h3>{t("命令行入口")}</h3>
            <p>{lib.exe}</p>
          </>
        )}
        {page === "data" && (
          <DataPanel
            cfg={cfg}
            draft={draft}
            edit={(c) => {
              edit(c);
              go("studio");
            }}
            update={update}
            run={run}
          />
        )}
        {page === "packs" && (
          <>
            <section className="card">
              <h3>{t("带上你的伙伴")}</h3>
              <p>
                {t(
                  "导入独立动作或完整角色。独立动作会载入工坊，保存后才能自动触发。",
                )}
              </p>
              <div className="line">
                <button
                  className="primary"
                  onClick={() => input.current?.click()}
                >
                  {t("导入 ZIP")}
                </button>
                <button onClick={() => exportZip()}>
                  {t("导出当前形象和动作")}
                </button>
              </div>
            </section>
            {recipe && (
              <section className="card">
                <h3>{t("应用刚导入的配套设置？")}</h3>
                <p>
                  {t(
                    "会替换动作库、帧关联、映射和习惯，并应用包内的显示及提醒偏好。建议先导出备份。",
                  )}
                </p>
                <button
                  onClick={() => {
                    update(recipe);
                    apply(undefined);
                    note("已应用");
                  }}
                >
                  {t("确认替换")}
                </button>{" "}
                <button onClick={() => apply(undefined)}>
                  {t("仅保留形象")}
                </button>
              </section>
            )}
            <section className="card">
              <h3>{t("Live2D / Spine · 实验功能")}</h3>
              <p>
                模型随形象包的 rig 目录导入。请仅将来自可信来源的运行库放入
                Runtimes，再到形象页刷新。缺少运行库时显示预览图。
              </p>
              <button
                onClick={() =>
                  run(() => invoke("open_folder", { kind: "Runtimes" }))
                }
              >
                {t("打开运行库目录")}
              </button>
            </section>
            <h3>
              {t("我的动作 ·")} {cfg.clips.length}
            </h3>
            {cfg.clips.map((c) => (
              <div className="line entry" key={c.id}>
                <b className="grow">{c.name}</b>
                <button onClick={() => play({ clip: c })}>{t("播放")}</button>
                <button
                  onClick={() => {
                    edit(c);
                    go("studio");
                  }}
                >
                  {t("编辑")}
                </button>
                <button onClick={() => exportZip(c)}>{t("导出")}</button>
              </div>
            ))}
          </>
        )}
      </article>
      <input
        ref={input}
        hidden
        type="file"
        accept=".zip"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            run(async () => {
              if (file.size > 270000000) throw Error("资源包过大");
              const r = await loadPack(
                new Uint8Array(await file.arrayBuffer()),
              );
              if (r.action) {
                edit(r.action);
                go("studio");
                void play({ clip: r.action });
              } else if (r.pet) {
                add(r.pet);
                apply(r.recipe);
                go("packs");
              }
            });
        }}
      />
      {(busy || msg) && (
        <div className="toast" role="status">
          {busy ? (
            <>
              {t("处理中…")} <progress aria-label="Processing" />{" "}
              <button onClick={cancelZip}>{t("取消压缩 / 解压")}</button>
            </>
          ) : (
            msg
          )}
        </div>
      )}
    </main>
  );
}
