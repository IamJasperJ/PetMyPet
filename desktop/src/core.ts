export const states = [
  "idle",
  "thinking",
  "working",
  "waiting",
  "done",
  "failed",
  "rest",
] as const;
export type Mood = (typeof states)[number];
export const titles = [
  "待机",
  "思考中",
  "工作中",
  "需要你确认",
  "完成啦",
  "遇到错误",
  "打盹",
];
export const rows = [
  "呼吸",
  "向右跑",
  "向左跑",
  "挥手",
  "跳跃",
  "沮丧",
  "工作",
  "等待",
  "观察",
];
export const counts = [6, 8, 8, 4, 5, 8, 6, 6, 6];
export const defaults = [0, 8, 6, 7, 4, 5, 0];
export interface Signal {
  pid?: number;
  source: string;
  session: string;
  state: Mood;
  time: number;
  label?: string;
  detail?: string;
}
export type Job = Signal & { start: number; tokens?: number };
export const key = (s: Signal) => JSON.stringify([s.source, s.session]);
export const ended = (j: Signal) =>
  ["idle", "done", "failed"].includes(j.state);
export function advance(
  jobs: Job[],
  batch: Signal[],
  time: number,
  usage: Record<string, number> = {},
) {
  const map = new Map(jobs.map((j) => [key(j), j]));
  for (const s of batch) {
    const old = map.get(key(s));
    if (
      !states.includes(s.state) ||
      s.time > time + 5 ||
      (old && s.time < old.time)
    )
      continue;
    map.set(key(s), { ...s, start: old && !ended(old) ? old.start : s.time });
  }
  return [...map.values()]
    .filter((j) => ended(j) || time - j.time < 1800)
    .map((j) =>
      j.source === "Codex" ? { ...j, tokens: usage[j.session] ?? j.tokens } : j,
    )
    .sort((a, b) => b.time - a.time)
    .slice(0, 40);
}
export function current(jobs: Job[], time: number) {
  const rank = (s: Signal) => [0, 1, 1, 4, 2, 3, 0][states.indexOf(s.state)];
  return jobs
    .filter(
      (j) =>
        time - j.time <
        [0, 1800, 1800, 1800, 6, 12, 60][states.indexOf(j.state)],
    )
    .sort((a, b) => rank(b) - rank(a) || b.time - a.time)[0] as Job | undefined;
}
export type Pose = {
  row: number;
  duration: number;
  x: number;
  y: number;
  angle: number;
  zoom: number;
  asset?: string;
  sticker?: boolean;
  mirror?: boolean;
  curve?: string;
  alpha?: number;
};
export type Clip = {
  id: string;
  name: string;
  triggers: Mood[];
  sources: string[];
  mode: string;
  text: string;
  sound: string;
  poses: Pose[];
};
export const frame = (row = 0, fields: Partial<Pose> = {}): Pose => ({
  row,
  duration: 0.45,
  x: 0,
  y: 0,
  angle: 0,
  zoom: 1,
  ...fields,
});
export const clip = (
  name = "新动作",
  poses = [frame(3), frame(4, { y: -14 }), frame()],
): Clip => ({
  id: crypto.randomUUID(),
  name,
  triggers: [],
  sources: [],
  mode: "循环",
  text: "",
  sound: "",
  poses,
});
export const duration = (c: Clip) =>
  c.poses.reduce((a, p) => a + p.duration, 0);
export function match(clips: Clip[], state: Mood, source: string) {
  return clips.find(
    (c) =>
      c.triggers.includes(state) &&
      (!c.sources.length ||
        c.sources.includes(
          source.includes("Visual Studio Code") ? "VS Code" : source,
        )),
  );
}
export function sample(c: Clip, time: number, seed = 1) {
  const length = duration(c);
  if (c.mode === "一次" && time >= length) return c.poses.at(-1)!;
  const sequence = c.poses.slice();
  let local = time % length;
  if (c.mode === "随机") {
    let r = Math.floor(time / length) + seed;
    for (let i = sequence.length - 1; i > 0; i--) {
      r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
      const j = r % (i + 1);
      [sequence[i], sequence[j]] = [sequence[j], sequence[i]];
    }
  }
  let prev = c.mode === "一次" ? frame() : sequence.at(-1)!;
  for (const p of sequence) {
    if (local < p.duration) {
      const u = local / p.duration;
      const f =
        p.curve === "直接"
          ? 1
          : p.curve === "匀速"
            ? u
            : p.curve === "弹跳"
              ? 1 - (1 - u) ** 2 * Math.abs(Math.cos(u * Math.PI * 2))
              : u * u * (3 - 2 * u);
      const mix = (a: number, b: number) => a + (b - a) * f;
      return {
        ...p,
        x: mix(prev.x, p.x),
        y: mix(prev.y, p.y),
        angle: mix(prev.angle, p.angle),
        zoom: mix(prev.zoom, p.zoom),
        alpha: mix(prev.alpha ?? 1, p.alpha ?? 1),
      };
    }
    local -= p.duration;
    prev = p;
  }
  return prev;
}
export type Config = {
  rules: import("./behavior").Rule[];
  tempo: number;
  passthrough: boolean;
  top: boolean;
  spaces: boolean;
  games: boolean;
  players: boolean;
  appRules: { name: string; mode: Visibility }[];
  focus: boolean;
  meetings: boolean;
  alerts: boolean;
  sequences: Partial<Record<Mood, string[]>>;
  folders: Partial<Record<Mood, string>>;
  selected: string;
  size: number;
  speed: number;
  bubble: boolean;
  listen: boolean;
  muted: boolean;
  paused: boolean;
  mapping: Record<string, number>;
  habits: number[];
  clips: Clip[];
  pets: { id: string; name: string }[];
};
export const initial: Config = {
  rules: [],
  tempo: 1,
  passthrough: false,
  top: true,
  spaces: true,
  games: false,
  players: false,
  appRules: [],
  focus: false,
  meetings: false,
  alerts: true,
  sequences: {},
  folders: {},
  selected: "miso",
  size: 144,
  speed: 1,
  bubble: true,
  listen: true,
  muted: false,
  paused: false,
  mapping: {},
  habits: [3, 4, 6],
  clips: [],
  pets: [],
};
export function validate(c: Clip) {
  const range = (n: number, a: number, b: number) =>
    Number.isFinite(n) && n >= a && n <= b;
  if (
    !c ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      c.id,
    ) ||
    typeof c.name !== "string" ||
    typeof c.id !== "string" ||
    typeof c.text !== "string" ||
    typeof c.sound !== "string" ||
    !Array.isArray(c.sources) ||
    !c.sources.every((x) => typeof x === "string") ||
    !Array.isArray(c.triggers) ||
    !c.triggers.every((x) => states.includes(x)) ||
    !["一次", "循环", "随机"].includes(c.mode) ||
    !Array.isArray(c.poses) ||
    !range(c.poses.length, 1, 300) ||
    !c.poses.every(
      (p) =>
        Number.isInteger(p.row) &&
        range(p.row, 0, 8) &&
        range(p.duration, 0.02, 6) &&
        range(p.x, -96, 96) &&
        range(p.y, -96, 96) &&
        range(p.angle, -180, 180) &&
        range(p.zoom, 0.1, 1.5) &&
        range(p.alpha ?? 1, 0, 1) &&
        (p.sticker == null || typeof p.sticker === "boolean") &&
        (p.mirror == null || typeof p.mirror === "boolean") &&
        (p.curve == null || typeof p.curve === "string") &&
        (!p.asset || /^[a-f0-9]{64}\.png$/.test(p.asset)),
    )
  )
    throw Error("动作格式或参数不正确");
  return c;
}

export function elapsed(job: Job, now: number) {
  const seconds = Math.max(
    0,
    Math.floor((ended(job) ? job.time : now) - job.start),
  );
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function sequenceClip(mood: Mood, ids: string[]) {
  return clip(
    titles[states.indexOf(mood)],
    ids.map((asset) => frame(0, { duration: 1 / 7, asset, curve: "直接" })),
  );
}

export type Visibility = "show" | "hide" | "fullscreen";
export function shouldHide(
  cfg: Config,
  app: string,
  full: boolean,
  meeting: boolean,
) {
  const name = app
    .trim()
    .toLowerCase()
    .replace(/\.exe$/, "");
  const rule = cfg.appRules.find(
    (r) => r.name.toLowerCase().replace(/\.exe$/, "") === name,
  );
  if (rule) return rule.mode === "hide" || (rule.mode === "fullscreen" && full);
  const game = [
    "steam",
    "steam_osx",
    "epicgameslauncher",
    "minecraft",
    "robloxplayerbeta",
    "league of legends",
    "dota2",
    "cs2",
  ].includes(name);
  const player = [
    "vlc",
    "iina",
    "mpv",
    "quicktime player",
    "potplayermini64",
    "potplayermini",
    "infuse",
    "windows media player",
  ].includes(name);
  return (
    (cfg.focus && full) ||
    (cfg.meetings && meeting) ||
    (cfg.games && game) ||
    (cfg.players && player)
  );
}
