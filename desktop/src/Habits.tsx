import { useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { Play, Plus, Trash2, Stars, ArrowUp, ArrowDown } from "lucide-react";
import { type Config, rows, states } from "./core";
import {
  effects,
  labels,
  styles,
  step,
  type Rule,
  type Trigger,
  type Step,
} from "./behavior";
import { t } from "./lang";
import "./habits.css";

export function Habits({
  cfg,
  update,
}: {
  cfg: Config;
  update: (changes: Partial<Config>) => void;
}) {
  const [selected, select] = useState("");
  const rule = cfg.rules.find((r) => r.id === selected) ?? cfg.rules[0];
  function add(trigger: Trigger) {
    const id = crypto.randomUUID();
    update({
      rules: [
        ...cfg.rules,
        {
          id,
          trigger,
          source: "",
          chance: 100,
          cooldown: 0,
          enabled: true,
          steps: [step(8, "", 800), step(4, t("接住！"), 1700, "星星雨")],
        },
      ],
    });
    select(id);
  }
  function edit(changes: Partial<Rule>) {
    update({
      rules: cfg.rules.map((r) => (r === rule ? { ...r, ...changes } : r)),
    });
  }
  function modify(index: number, changes: Partial<Step>) {
    edit({
      steps: rule.steps.map((s, i) => (i === index ? { ...s, ...changes } : s)),
    });
  }
  function swap(i: number, j: number) {
    const steps = [...rule.steps];
    [steps[i], steps[j]] = [steps[j], steps[i]];
    edit({ steps });
  }
  return (
    <>
      <section className="playfield">
        <div>
          <small>PLAY　/　01</small>
          <h2>{t("接住星星")}</h2>
          <p>{t("在桌宠身边找到五颗星。没有倒计时，随时可以停。")}</p>
          <button className="primary" onClick={() => emitTo("pet", "stars")}>
            <Stars />
            {t("开始玩")}
          </button>
        </div>
        <div className="orbit" aria-hidden="true">
          <i>✦</i>
          <b>★</b>
          <i>✦</i>
        </div>
      </section>
      <div className="line">
        <strong className="grow">{t("空闲节奏")}</strong>
        {styles.map((s, i) => (
          <button
            key={s}
            className={i === cfg.tempo ? "active" : ""}
            aria-pressed={i === cfg.tempo}
            onClick={() => update({ tempo: i })}
          >
            {t(s)}
          </button>
        ))}
      </div>
      <p>{t("双击摸摸，连续双击有不同反应。按住不动也试试。")}</p>
      <div className="line">
        <strong className="grow">{t("我的连续动作")}</strong>
        <button onClick={() => add("pat")} disabled={cfg.rules.length >= 64}>
          <Plus />
          {t("添加规则")}
        </button>
      </div>
      {!rule ? (
        <div className="recipe">
          <p>{t("把动作工坊里的作品串起来，给不同的时刻安排专属反应。")}</p>
          <div className="line">
            {(["pat", "play", "done"] as const).map((k) => (
              <button key={k} onClick={() => add(k)}>
                ＋ {t(labels[k])}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="line">
            {cfg.rules.map((r, i) => (
              <button
                key={r.id}
                onClick={() => select(r.id)}
                className={r === rule ? "active" : ""}
              >
                {i + 1} · {t(labels[r.trigger])}
                {!r.enabled ? " ○" : ""}
              </button>
            ))}
          </div>
          <section className="recipe">
            <div className="line">
              <label>
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={(e) => edit({ enabled: e.target.checked })}
                />
                {t("启用")}
              </label>
              <select
                aria-label={t("触发条件")}
                value={rule.trigger}
                onChange={(e) =>
                  edit({ trigger: e.target.value as Trigger, source: "" })
                }
              >
                {Object.entries(labels).map(([key, name]) => (
                  <option key={key} value={key}>
                    {t(name)}
                  </option>
                ))}
              </select>
              {states.some((s) => s === rule.trigger) && (
                <input
                  placeholder={t("来源留空匹配全部")}
                  maxLength={64}
                  value={rule.source}
                  onChange={(e) => edit({ source: e.target.value })}
                />
              )}
              <button
                className="tryRoutine"
                onClick={() => emitTo("pet", "routine", rule.steps)}
              >
                <Play />
                {t("预览")}
              </button>
              <button
                aria-label={t("删除规则")}
                onClick={() => {
                  if (confirm(t("删除规则？")))
                    update({ rules: cfg.rules.filter((r) => r !== rule) });
                }}
              >
                <Trash2 />
              </button>
            </div>
            <div className="line">
              <label>
                {t("概率")}{" "}
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={rule.chance}
                  onChange={(e) => edit({ chance: +e.target.value })}
                />
                {rule.chance}%
              </label>
              <label>
                {t("冷却")}{" "}
                <select
                  value={rule.cooldown}
                  onChange={(e) => edit({ cooldown: +e.target.value })}
                >
                  {[0, 5, 15, 30, 60, 300, 600, 3600].map((n) => (
                    <option key={n} value={n}>
                      {n} {t("秒")}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {rule.steps.map((s, i) => (
              <div className="beat" key={i}>
                <div className="line">
                  <b>{i + 1}</b>
                  <select
                    aria-label={t("动作")}
                    value={s.clip ? "clip:" + s.clip : s.row}
                    onChange={(e) => {
                      const v = e.target.value;
                      modify(
                        i,
                        v.startsWith("clip:")
                          ? { clip: v.slice(5) }
                          : { clip: undefined, row: +v },
                      );
                    }}
                  >
                    {rows.map((row, j) => (
                      <option key={row} value={j}>
                        {t(row)}
                      </option>
                    ))}
                    {s.clip && !cfg.clips.some((c) => c.id === s.clip) && (
                      <option value={"clip:" + s.clip}>
                        {t("动作缺失")} · {t(rows[s.row])}
                      </option>
                    )}
                    {cfg.clips.map((c) => (
                      <option key={c.id} value={"clip:" + c.id}>
                        ★ {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("特效")}
                    value={s.effect}
                    onChange={(e) => modify(i, { effect: e.target.value })}
                  >
                    <option value="">{t("无特效")}</option>
                    {effects.map((v) => (
                      <option key={v} value={v}>
                        {t(v)}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-label={t("上移")}
                    disabled={!i}
                    onClick={() => swap(i, i - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label={t("下移")}
                    disabled={i === rule.steps.length - 1}
                    onClick={() => swap(i, i + 1)}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    aria-label={t("删除步骤")}
                    disabled={rule.steps.length === 1}
                    onClick={() =>
                      edit({ steps: rule.steps.filter((_, j) => i !== j) })
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
                <div className="line">
                  <input
                    className="grow"
                    placeholder={t("气泡文字（可选）")}
                    maxLength={40}
                    value={s.text}
                    onChange={(e) => modify(i, { text: e.target.value })}
                  />
                  <label>
                    <input
                      type="range"
                      min="300"
                      max="10000"
                      step="100"
                      value={s.ms}
                      onChange={(e) => modify(i, { ms: +e.target.value })}
                    />
                    {(s.ms / 1000).toFixed(1)} {t("秒")}
                  </label>
                </div>
              </div>
            ))}
            <button
              disabled={rule.steps.length >= 8}
              onClick={() => edit({ steps: [...rule.steps, step()] })}
            >
              <Plus />
              {t("添加步骤")}
            </button>
            <p>
              {t(
                "自动保存。优先匹配指定来源，再按顺序选择第一条满足条件的规则。",
              )}
            </p>
          </section>
        </>
      )}
      <h3>{t("日常习惯")}</h3>
    </>
  );
}
