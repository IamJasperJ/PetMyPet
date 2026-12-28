export const labels = {
  pat: "双击",
  hold: "长按",
  play: "空闲时玩耍",
  win: "集齐星星",
  manual: "仅手动",
};
export type Trigger = keyof typeof labels;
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
        typeof r.enabled === "boolean" &&
        typeof r.trigger === "string" &&
        Object.hasOwn(labels, r.trigger) &&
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
            (s.effect === "" || effects.includes(s.effect)) &&
            (s.clip === undefined || short(s.clip, 256)),
        ),
    ) &&
    new Set(rules.map((r) => r.id)).size === rules.length
  );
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
    trigger: Exclude<Trigger, "manual">,
    now: number,
    random = Math.random,
  ) {
    for (const r of rules) {
      if (!r.enabled || r.trigger !== trigger) continue;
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
