import { states, type Mood, type Job } from "./core.ts";

export const triggers = [
  "pat",
  "hold",
  "play",
  "win",
  ...states.filter((s) => s !== "rest" && s !== "idle"),
] as const;
export type Trigger =
  "pat" | "hold" | "play" | "win" | Exclude<Mood, "rest" | "idle">;
export const labels: Record<Trigger, string> = {
  pat: "双击",
  hold: "长按",
  play: "空闲时玩耍",
  win: "集齐星星",
  thinking: "思考中",
  working: "工作中",
  waiting: "需要你确认",
  done: "完成啦",
  failed: "遇到错误",
};
export const styles = ["安静", "自在", "活泼"] as const;
export type Step = {
  row: number;
  text: string;
  ms: number;
  effect: string;
  clip?: string;
};
export type Rule = {
  id: string;
  trigger: Trigger;
  source: string;
  cooldown: number;
  chance: number;
  enabled: boolean;
  steps: Step[];
};
export const effects = ["爱心泡泡", "星星雨", "摇摆舞", "空中转圈"];
export const step = (row = 3, text = "", ms = 1400, effect = ""): Step => ({
  row,
  text,
  ms,
  effect,
});
export function validRules(rules: Rule[]) {
  const bounded = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  const short = (s: string, n: number) =>
    typeof s === "string" && s.length <= n;
  return (
    Array.isArray(rules) &&
    rules.length <= 64 &&
    rules.every(
      (r) =>
        r &&
        short(r.id, 100) &&
        r.id.length &&
        short(r.source, 64) &&
        typeof r.enabled === "boolean" &&
        triggers.includes(r.trigger) &&
        bounded(r.cooldown, 0, 3600) &&
        bounded(r.chance, 1, 100) &&
        Array.isArray(r.steps) &&
        bounded(r.steps.length, 1, 8) &&
        r.steps.every(
          (s) =>
            s &&
            bounded(s.row, 0, 8) &&
            short(s.text, 40) &&
            bounded(s.ms, 300, 10000) &&
            (!s.effect ? s.effect === "" : effects.includes(s.effect)) &&
            (s.clip === undefined || short(s.clip, 256)),
        ),
    ) &&
    new Set(rules.map((r) => r.id)).size === rules.length
  );
}
export function taskTrigger(
  job: Job | undefined,
  events: import("./core.ts").Signal[],
) {
  return job &&
    events.some(
      (e) =>
        e.source === job.source &&
        e.session === job.session &&
        e.state === job.state &&
        e.time === job.time,
    )
    ? job.state
    : undefined;
}
export function delay(style: number, random = Math.random) {
  return ([90, 25, 12][style] + random() * [60, 30, 13][style]) * 1000;
}
export class Director {
  cooldowns = new Map<string, number>();
  lastPat = -Infinity;
  taps = 0;
  lastPlay = -1;
  choose(
    rules: Rule[],
    trigger: Trigger,
    source: string,
    now: number,
    random = Math.random,
  ) {
    const candidates = rules
      .filter(
        (r) =>
          r.enabled &&
          r.trigger === trigger &&
          (!r.source || r.source === source),
      )
      .sort((a, b) => Number(!!b.source) - Number(!!a.source));
    for (const r of candidates) {
      if ((this.cooldowns.get(r.id) ?? 0) > now || random() * 100 >= r.chance)
        continue;
      this.cooldowns.set(r.id, now + r.cooldown * 1000);
      return r.steps;
    }
  }
  spontaneous(
    trigger: "pat" | "hold" | "win" | "play",
    now: number,
    random = Math.random,
  ) {
    if (trigger === "win")
      return [
        step(4, "五颗都接住啦！", 1700, "星星雨"),
        step(3, "送你一颗 ★", 1800, "爱心泡泡"),
      ];
    if (trigger === "hold")
      return [step(8, "嗯？", 900), step(0, "再靠近一点点", 1800, "爱心泡泡")];
    if (trigger === "pat") {
      this.taps = now - this.lastPat < 5500 ? (this.taps + 1) % 3 : 0;
      this.lastPat = now;
      return [
        [step(8, "嗯？", 600), step(3, "在呢", 1600, "爱心泡泡")],
        [step(4, "接住！", 1400, "星星雨"), step(3, "还要玩吗？")],
        [
          step(0, "晕乎乎…", 1000, "摇摆舞"),
          step(8, "换我摸摸你", 1600, "爱心泡泡"),
        ],
      ][this.taps];
    }
    const plays = [
      [step(8, "", 900), step(4, "", 1200, "星星雨")],
      [step(3, "", 1100), step(0, "", 1800, "摇摆舞")],
      [step(8, "", 1000), step(4, "", 1200, "空中转圈"), step(0)],
    ];
    this.lastPlay =
      (this.lastPlay +
        1 +
        Math.floor(random() * (plays.length - (this.lastPlay < 0 ? 0 : 1)))) %
      plays.length;
    return plays[this.lastPlay];
  }
}
export function frameAt(steps: Step[], elapsed: number) {
  for (const s of steps) {
    if (elapsed < s.ms) return { step: s, remaining: s.ms - elapsed };
    elapsed -= s.ms;
  }
}
