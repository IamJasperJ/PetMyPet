import { StarGame } from "./StarGame";
import { Director, delay, frameAt, taskTrigger, type Step } from "./behavior";
import { t } from "./lang";
import { readPosition } from "./storage";
import { alphaHit } from "./hit";
import { useEffect, useState, useRef } from "react";
import {
  getCurrentWindow,
  currentMonitor,
  availableMonitors,
  cursorPosition,
  PhysicalPosition,
  LogicalSize,
} from "@tauri-apps/api/window";
import { listen, emitTo } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { Avatar, type Scene } from "./Avatar";
import {
  advance,
  shouldHide,
  current,
  key,
  match,
  duration,
  states,
  titles,
  type Signal,
  type Job,
  type Config,
} from "./core";
import {
  smoke,
  snapshot,
  load,
  control,
  effects,
  type Preview,
} from "./bridge";
import { bytes, objectURL, fallback } from "./assets";
const win = getCurrentWindow();
let cfg = load(),
  jobs: Job[] = [],
  until = 0,
  idle = Date.now(),
  active = "",
  drag = false,
  walking = false;
let sound: HTMLAudioElement | undefined;
async function audio(scene: Scene) {
  sound?.pause();
  if (sound?.src.startsWith("blob:")) URL.revokeObjectURL(sound.src);
  if (
    !scene.clip?.sound &&
    cfg.alerts &&
    !cfg.muted &&
    ["waiting", "failed"].includes(scene.mood)
  ) {
    const ctx = new AudioContext();
    const tone = ctx.createOscillator(),
      volume = ctx.createGain();
    tone.frequency.value = scene.mood === "waiting" ? 720 : 400;
    volume.gain.value = 0.06;
    volume.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
    tone.connect(volume).connect(ctx.destination);
    tone.start();
    tone.stop(ctx.currentTime + 0.32);
    tone.onended = () => void ctx.close();
    setTimeout(() => {
      if (ctx.state !== "closed") void ctx.close();
    }, 1500);
  }
  const id = scene.clip?.sound;
  if (id && !cfg.muted) {
    const url = objectURL(
      await bytes(id),
      id.endsWith(".mp3")
        ? "audio/mpeg"
        : id.endsWith(".wav")
          ? "audio/wav"
          : "audio/aiff",
    );
    sound = new Audio(url);
    sound.onended = () => URL.revokeObjectURL(url);
    await sound.play().catch(() => URL.revokeObjectURL(url));
  }
}
async function nativeDisplay() {
  try {
    await invoke("display_policy", { top: cfg.top, spaces: cfg.spaces });
  } catch (e) {
    await emitTo("settings", "notice", String(e));
  }
}
async function resize() {
  await win.setSize(
    new LogicalSize(Math.max(220, cfg.size * 1.34), cfg.size * 1.28 + 50),
  );
}
let perched = 0,
  autoHidden = false;
type Bounds = [number, number, number, number, number, number];
async function desktop(near = false, demo = false) {
  if (
    !demo &&
    !cfg.games &&
    !cfg.players &&
    !cfg.appRules.length &&
    !cfg.focus &&
    !cfg.meetings &&
    !autoHidden &&
    !(cfg.habits.includes(2) && (near || perched))
  )
    return false;
  const front = await invoke<[Bounds, string] | null>("foreground");
  const rect = front?.[0];
  const m = await currentMonitor();
  if (!m) return false;
  const scale = navigator.userAgent.includes("Macintosh") ? m.scaleFactor : 1;
  const [x, y, w, h] = rect
    ? rect.slice(0, 4).map((n) => Math.round(n * scale))
    : [0, 0, 0, 0];
  const full =
    !!rect &&
    x <= m.position.x + 2 &&
    y <= m.position.y + 2 &&
    w >= m.size.width - 2 &&
    h >= m.size.height - 2;
  const hide = shouldHide(cfg, front?.[1] ?? "", full, !!rect?.[5]);
  if (hide && !autoHidden && (await win.isVisible())) {
    autoHidden = true;
    await win.hide();
  }
  if (!hide && autoHidden) {
    autoHidden = false;
    await win.show();
  }
  if (
    (!cfg.habits.includes(2) && !demo) ||
    hide ||
    (!near && !demo && !perched)
  ) {
    perched = 0;
    return false;
  }
  const size = await win.outerSize(),
    pos = await win.outerPosition();
  const center = pos.x + size.width / 2;
  const bounds = await invoke<number[][]>("windows_for_pet");
  const area = m.workArea;
  for (const item of bounds) {
    const [x, y, w] = item.slice(0, 3).map((n) => Math.round(n * scale));
    if (!near && !demo && item[4] !== perched) continue;
    if (
      y - size.height < area.position.y ||
      y >= area.position.y + area.size.height ||
      x + w <= area.position.x ||
      x >= area.position.x + area.size.width
    )
      continue;
    if (
      near &&
      (Math.abs(pos.y + size.height - y) > 48 * m.scaleFactor ||
        center < x ||
        center > x + w)
    )
      continue;
    const tx = Math.round(
      Math.max(
        area.position.x,
        Math.min(
          area.position.x + area.size.width - size.width,
          x + (w - size.width) / 2,
        ),
      ),
    );
    const ty = Math.round(y - size.height + 8 * m.scaleFactor);
    if (tx !== pos.x || ty !== pos.y)
      await win.setPosition(new PhysicalPosition(tx, ty));
    perched = item[4];
    return true;
  }
  perched = 0;
  return false;
}
async function restore() {
  await resize();
  const saved = readPosition(localStorage);
  if (!saved) return;
  const { x, y } = saved,
    size = await win.outerSize();
  if (
    (await availableMonitors()).some(
      ({ workArea: a }) =>
        x + size.width / 2 >= a.position.x &&
        x + size.width / 2 < a.position.x + a.size.width &&
        y + size.height / 2 >= a.position.y &&
        y + size.height / 2 < a.position.y + a.size.height,
    )
  )
    await win.setPosition(new PhysicalPosition(x, y));
}
async function dock() {
  const m = await currentMonitor();
  if (!m) return;
  perched = 0;
  const { x } = await win.outerPosition();
  await win.setPosition(
    new PhysicalPosition(
      x,
      m.workArea.position.y +
        m.workArea.size.height -
        (await win.outerSize()).height,
    ),
  );
}
async function fall() {
  if (await desktop(true)) return;
  if (!cfg.habits.includes(5)) return;
  const m = await currentMonitor();
  if (!m) return;
  const pos = await win.outerPosition(),
    floor =
      m.workArea.position.y +
      m.workArea.size.height -
      (await win.outerSize()).height;
  for (let i = 1; i < 100 && !drag && pos.y < floor; i++) {
    pos.y = Math.min(floor, pos.y + i * 4);
    await win.setPosition(pos);
    await new Promise((r) => setTimeout(r, 20));
  }
}
async function walk(peek: boolean) {
  if (drag || walking) return;
  walking = true;
  try {
    const m = await currentMonitor();
    if (!m) return;
    const start = await win.outerPosition(),
      size = await win.outerSize();
    const left = m.workArea.position.x,
      right = left + m.workArea.size.width - size.width;
    const y = m.workArea.position.y + m.workArea.size.height - size.height;
    if (peek) {
      await win.setPosition(
        new PhysicalPosition(Math.round(right + size.width * 0.35), y - 55),
      );
      await new Promise((r) => setTimeout(r, 2200));
      if (!drag && walking) await win.setPosition(start);
      return;
    }
    const direction = start.x > (left + right) / 2 ? -1 : 1;
    for (let i = 0; i < 65 && !drag && walking; i++) {
      await win.setPosition(
        new PhysicalPosition(
          Math.round(
            Math.min(right, Math.max(left, start.x + direction * i * 3)),
          ),
          y,
        ),
      );
      await new Promise((r) => setTimeout(r, 35));
    }
  } finally {
    walking = false;
  }
}
export function Pet() {
  const [config, set] = useState(cfg),
    [menu, popup] = useState(false);
  const [scene, show] = useState<Scene>({ start: Date.now(), mood: "idle" });
  const [epoch, reload] = useState(0);
  const [tilt, lean] = useState(0);
  const [gameId, setGameId] = useState(0);
  const playing = useRef(false);
  const director = useRef(new Director());
  const timerRef = useRef<number | undefined>(undefined);
  function cancel() {
    clearTimeout(timerRef.current);
    walking = false;
    active = "";
    until = 0;
  }
  function routine(
    steps: Step[],
    mood: Scene["mood"] = "idle",
    fallbackText = "",
    localize = false,
  ) {
    if (!steps.length) return;
    cancel();
    const start = Date.now();
    until = start + steps.reduce((total, s) => total + s.ms, 0);
    const tick = () => {
      const now = Date.now();
      const frame = frameAt(steps, now - start);
      if (!frame) return;
      const { step: s, remaining } = frame;
      const clip = cfg.clips.find((c) => c.id === s.clip);
      present({
        mood,
        start: now,
        row: s.row,
        caption: (localize ? t(s.text) : s.text) || clip?.text || fallbackText,
        effect: s.effect,
        clip,
      });
      timerRef.current = window.setTimeout(tick, remaining);
    };
    tick();
  }
  function interact(trigger: "hold" | "win" | "play" | "pat") {
    const now = Date.now();
    if (trigger !== "play") idle = now;
    const rule = director.current.choose(cfg.rules, trigger, "", now);
    if (rule) return routine(rule);
    if (trigger === "pat") {
      const clip = match(cfg.clips, "done", "双击");
      if (clip) return preview({ clip, effect: "爱心泡泡" });
    }
    routine(director.current.spontaneous(trigger, now), "idle", "", true);
  }
  function game(on: boolean) {
    popup(false);
    playing.current = on;
    setGameId((id) => (on ? id + 1 : 0));
    if (on) {
      cancel();
      idle = Date.now();
      present({ mood: "idle", row: 8, start: idle });
    }
  }
  function present(next: Scene) {
    show(next);
    audio(next).catch(console.warn);
  }
  function preview(p: Preview) {
    cancel();
    game(false);
    active = "";
    idle = Date.now();
    until =
      idle + Math.max(4000, p.clip ? (duration(p.clip) * 1000) / cfg.speed : 0);
    present({
      ...p,
      mood: p.mood ?? p.clip?.triggers[0] ?? "done",
      start: idle,
      caption: p.clip?.text || p.clip?.name || p.effect || "预览",
    });
  }
  async function habit(i: number) {
    perched = 0;
    if (i === 2) {
      if (!(await desktop(false, true)))
        await emitTo("settings", "notice", "未找到上方有足够空间的窗口");
      return;
    }
    if (i === 1) {
      preview({ mood: "rest", row: 0 });
      await dock();
      return;
    }
    if (i === 0 || i === 8) {
      const m = await currentMonitor(),
        pos = await win.outerPosition();
      const left =
        m &&
        pos.x + (await win.outerSize()).width / 2 >
          m.workArea.position.x + m.workArea.size.width / 2;
      preview({ row: i === 0 ? (left ? 2 : 1) : 8, mood: "idle" });
      await walk(i === 8);
    }
    if (i === 6) interact("play");
    if (i === 7) preview({ row: 3, effect: "夜深啦，休息一下" });
  }
  function pat() {
    game(false);
    interact("pat");
  }
  useEffect(() => {
    let pendingTask: Job | undefined;
    let busy = false,
      night = Number(localStorage.getItem("night") || 0),
      nextIdle = Date.now() + delay(cfg.tempo);
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        if (!drag) await desktop().catch(console.warn);
        const batch = await invoke<{
          events: Signal[];
          usage: Record<string, number>;
          repo?: string;
        }>("poll", { listen: cfg.listen });
        const now = Date.now();
        jobs = advance(jobs, batch.events, now / 1000, batch.usage).filter(
          (j) => cfg.listen || j.source !== "Codex",
        );
        const event = current(jobs, now / 1000);
        if (event) idle = now;
        const mood = event?.state ?? (now - idle > 300000 ? "rest" : "idle");
        const caption = event
          ? event.source +
            " · " +
            (event.detail || t(titles[states.indexOf(mood)]))
          : "";
        await emitTo("settings", "status", {
          jobs,
          mood,
          caption,
          repo: batch.repo,
        });
        const urgent = mood === "waiting" || mood === "failed";
        const fresh = taskTrigger(event, batch.events);
        if (fresh) pendingTask = event;
        if (
          pendingTask !== undefined &&
          (!event ||
            key(event) !== key(pendingTask) ||
            pendingTask.time !== event.time ||
            pendingTask.state !== event.state)
        )
          pendingTask = undefined;
        if (urgent && fresh) {
          game(false);
          cancel();
        }
        if (playing.current || drag || Date.now() < until) return;
        until = 0;
        const session = (event ? key(event) : "") + mood;
        if (pendingTask) {
          const { state, source } = pendingTask;
          pendingTask = undefined;
          if (!cfg.paused && state !== "rest" && state !== "idle") {
            const steps = director.current.choose(
              cfg.rules,
              state,
              source,
              now,
            );
            if (steps) {
              routine(steps, state, caption);
              return;
            }
          }
        }
        if (session !== active) {
          const c =
            match(cfg.clips, mood, event?.source || "") ??
            (await fallback(cfg, mood).catch((e) => {
              void emitTo("settings", "notice", String(e));
              return undefined;
            }));
          if (until > Date.now() || drag || playing.current) return;
          active = session;
          present({ mood, start: now, caption: c?.text || caption, clip: c });
          if (mood === "rest" && cfg.habits.includes(1)) void dock();
        }
        if (
          !cfg.paused &&
          !drag &&
          now >= nextIdle &&
          (await win.isVisible())
        ) {
          nextIdle = now + delay(cfg.tempo);
          const hour = new Date().getHours();
          if (
            cfg.habits.includes(7) &&
            (hour >= 23 || hour < 5) &&
            now - night > 3600000 &&
            !["waiting", "failed"].includes(mood)
          ) {
            night = now;
            localStorage.setItem("night", String(now));
            preview({ row: 3, effect: "夜深啦，休息一下" });
          } else if (mood === "idle" && !perched) {
            const choices = cfg.habits.filter((i) => [0, 6, 8].includes(i));
            const i = choices[Math.floor(Math.random() * choices.length)];
            if (i !== undefined) void habit(i);
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        busy = false;
      }
    };
    let moved = 0;
    const syncMenu = () =>
      invoke("playlist", { names: cfg.clips.map((c) => c.name) });
    const subs = [
      win.onMoved(({ payload }) => {
        if (smoke) return;
        clearTimeout(moved);
        moved = window.setTimeout(() => {
          if (!walking)
            localStorage.setItem(
              "position",
              JSON.stringify({ x: payload.x, y: payload.y }),
            );
        }, 280);
      }),
      listen("reload", () => {
        reload((n) => n + 1);
        active = "";
      }),
      listen("stars", () => game(true)),
      listen<Step[]>("routine", (e) => {
        game(false);
        routine(e.payload);
      }),
      listen<number>("habit", (e) => void habit(e.payload)),
      listen<string>("play-item", ({ payload }) => {
        const [kind, n] = payload.split(":");
        if (kind === "demo") preview({ effect: effects[+n] });
        else if (cfg.clips.length)
          preview({
            clip: cfg.clips[
              n === "random" ? Math.floor(Math.random() * cfg.clips.length) : +n
            ],
          });
      }),
      listen<Config>("config", (e) => {
        const old = cfg;
        cfg = e.payload;
        if (cfg.tempo !== old.tempo) nextIdle = Date.now() + delay(cfg.tempo);
        if (
          cfg.paused ||
          cfg.selected !== old.selected ||
          JSON.stringify(old.rules) !== JSON.stringify(cfg.rules)
        ) {
          cancel();
          game(false);
        }
        set(cfg);
        if (JSON.stringify(cfg.clips) !== JSON.stringify(old.clips))
          void syncMenu();
        active = "";
        if (cfg.top !== old.top || cfg.spaces !== old.spaces)
          void nativeDisplay();
        if (cfg.size !== old.size) void resize();
        if (cfg.muted) sound?.pause();
        if (!cfg.habits.includes(3)) lean(0);
      }),
      listen<Preview>("preview", (e) => preview(e.payload)),
      listen("pat", pat),
    ];
    if (smoke) {
      void (async () => {
        await resize();
        if (smoke?.page === "habits" && smoke.template) {
          game(true);
          for (let i = 0; i < 5; i++) {
            await new Promise((r) => setTimeout(r, 140));
            const star =
              document.querySelector<HTMLButtonElement>(".starplay .star");
            if (!star || !star.getBoundingClientRect().width) return;
            star.click();
          }
          await new Promise((r) => setTimeout(r, 160));
          if (
            !document.querySelector(".starplay") &&
            document.querySelector(".spark")
          )
            document.body.dataset.diagnostic = "stars-ok";
          await new Promise((r) => setTimeout(r, 1850));
          if (
            document.body.dataset.diagnostic === "stars-ok" &&
            document.querySelector(".bubble")?.textContent === t("接住！")
          )
            document.body.dataset.diagnostic = "preview-ok";
        }
        if (smoke?.motion) {
          const before = await win.outerPosition();
          await walk(true);
          await walk(false);
          const after = await win.outerPosition();
          if (after.x === before.x) throw Error("walk failed");
          await win.setPosition(new PhysicalPosition(after.x, after.y - 100));
          cfg.habits.push(5);
          await fall();
          if ((await win.outerPosition()).y < after.y - 2)
            throw Error("fall failed");
        }
        setTimeout(snapshot, 2800);
      })();
    } else void restore();
    void nativeDisplay();
    void syncMenu();
    void poll();
    const timer = setInterval(poll, 1000);
    let pending = false;
    let ignored = false;
    const gaze = setInterval(
      async () => {
        if (drag || pending) return;
        if (!cfg.passthrough && ignored) {
          ignored = false;
          await win.setIgnoreCursorEvents(false);
        }
        if (
          ((!cfg.habits.includes(3) || cfg.paused) && !cfg.passthrough) ||
          document.hidden
        )
          return;
        pending = true;
        try {
          const [mouse, pos, scale] = await Promise.all([
            cursorPosition(),
            win.outerPosition(),
            win.scaleFactor(),
          ]);
          const dx = (mouse.x - pos.x) / scale - window.innerWidth / 2,
            dy = (mouse.y - pos.y) / scale - window.innerHeight / 2;
          if (cfg.passthrough) {
            const ignore = !alphaHit(
              dx + window.innerWidth / 2,
              dy + window.innerHeight / 2,
            );
            if (ignore !== ignored) {
              await win.setIgnoreCursorEvents(ignore);
              ignored = ignore;
            }
          }
          if (cfg.habits.includes(3) && !cfg.paused)
            lean(Math.hypot(dx, dy) < 280 ? Math.round(dx / 36) : 0);
        } finally {
          pending = false;
        }
      },
      cfg.passthrough ? 60 : 160,
    );
    return () => {
      cancel();
      clearTimeout(click.current);
      clearInterval(timer);
      clearInterval(gaze);
      clearTimeout(moved);
      subs.forEach((s) => s.then((f) => f()));
    };
  }, []);
  const click = useRef<number | undefined>(undefined);
  return (
    <main
      className="pet"
      onContextMenu={(e) => {
        e.preventDefault();
        if (playing.current) {
          game(false);
          return;
        }
        popup(!menu);
      }}
      onMouseLeave={() => lean(0)}
    >
      {(config.bubble ||
        (config.alerts && ["waiting", "failed"].includes(scene.mood))) &&
        scene.caption && (
          <div className={"bubble " + scene.mood}>{scene.caption}</div>
        )}
      <div
        className="hit"
        style={{ transform: "rotate(" + tilt + "deg)" }}
        onPointerMove={(e) => {
          if (config.habits.includes(3) && !drag)
            lean((e.clientX - window.innerWidth / 2) / 24);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (menu) {
            popup(false);
            return;
          }
          const x = e.clientX,
            y = e.clientY;
          const hold = window.setTimeout(() => {
            cleanup();
            clearTimeout(click.current);
            click.current = undefined;
            interact("hold");
          }, 620);
          const move = (event: PointerEvent) => {
            if (Math.hypot(event.clientX - x, event.clientY - y) < 4) return;
            cleanup();
            perched = 0;
            clearTimeout(click.current);
            click.current = undefined;
            cancel();
            drag = true;
            walking = false;
            if (cfg.habits.includes(4)) lean(12);
            win.startDragging().finally(() => {
              drag = false;
              lean(0);
              setTimeout(() => void fall(), 180);
            });
          };
          const up = () => {
            cleanup();
            if (click.current) {
              clearTimeout(click.current);
              click.current = undefined;
              pat();
            } else
              click.current = window.setTimeout(() => {
                click.current = undefined;
                void control("jobs");
              }, 300);
          };
          function cleanup() {
            clearTimeout(hold);
            window.removeEventListener("blur", cleanup);
            window.removeEventListener("pointercancel", cleanup);
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
          }
          window.addEventListener("pointercancel", cleanup);
          window.addEventListener("blur", cleanup);
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
      >
        <Avatar
          key={epoch}
          cfg={config}
          width={config.size}
          scene={scene}
          gaze={tilt}
        />
      </div>
      {!!gameId && (
        <StarGame
          key={gameId}
          exit={() => game(false)}
          hit={() =>
            present({
              mood: "idle",
              start: Date.now(),
              row: 4,
              effect: "星星雨",
            })
          }
          win={() => {
            game(false);
            interact("win");
          }}
        />
      )}
      {menu && (
        <div className="popup">
          <button onClick={() => game(true)}>★ {t("接住星星")}</button>
          <button
            onClick={() => {
              popup(false);
              void control("habits");
            }}
          >
            {t("我的连续动作")}
          </button>
          <button
            onClick={() => {
              popup(false);
              control("library");
            }}
          >
            {t("打开设置")}
          </button>
          <button
            onClick={() => {
              popup(false);
              control("studio");
            }}
          >
            {t("制作动作")}
          </button>
          {effects.map((effect) => (
            <button key={t(effect)} onClick={() => preview({ effect })}>
              {t(effect)}
            </button>
          ))}
          {config.clips.length > 0 && (
            <button
              onClick={() =>
                preview({
                  clip: config.clips[
                    Math.floor(Math.random() * config.clips.length)
                  ],
                })
              }
            >
              {t("随机播放一个")}
            </button>
          )}
          {config.clips.map((clip) => (
            <button key={clip.id} onClick={() => preview({ clip })}>
              {clip.name}
            </button>
          ))}
          <button
            onClick={() => {
              popup(false);
              control("jobs");
            }}
          >
            {t("任务看板")}
          </button>
          <button
            onClick={() => {
              popup(false);
              control("home");
            }}
          >
            {t("回到主屏幕")}
          </button>
          <button
            onClick={() => {
              popup(false);
              control("toggle");
            }}
          >
            {t("隐藏")}
          </button>
          <button onClick={() => control("quit")}>{t("退出")}</button>
        </div>
      )}
    </main>
  );
}
