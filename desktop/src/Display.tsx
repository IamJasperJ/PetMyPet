import { t } from "./lang";
import { useState } from "react";
import { type Config, type Visibility } from "./core";
export function Display({
  cfg,
  update,
}: {
  cfg: Config;
  update: (value: Partial<Config>) => void;
}) {
  const [name, edit] = useState("");
  const [mode, select] = useState<Visibility>("show");
  const choices = {
    show: "始终显示",
    hide: "始终隐藏",
    fullscreen: "仅全屏时隐藏",
  };
  const mac = navigator.userAgent.includes("Macintosh");
  function add() {
    const value = name
      .trim()
      .toLowerCase()
      .replace(/\.exe$/, "");
    if (!value) return;
    update({
      appRules: [
        ...cfg.appRules.filter((r) => r.name !== value),
        { name: value, mode },
      ],
    });
    edit("");
  }
  return (
    <>
      <section className="card">
        <h3>{t("桌宠显示")}</h3>
        <div className="line">
          <label>
            <input
              type="checkbox"
              checked={cfg.top}
              onChange={(e) => update({ top: e.target.checked })}
            />
            {t("始终置顶")}
          </label>
          {mac && (
            <label>
              <input
                type="checkbox"
                checked={cfg.spaces}
                onChange={(e) => update({ spaces: e.target.checked })}
              />
              {t("所有桌面空间")}
            </label>
          )}
          <label>
            <input
              type="checkbox"
              checked={!cfg.focus}
              onChange={(e) => update({ focus: !e.target.checked })}
            />
            {t("全屏应用中显示")}
          </label>
        </div>
        {(!cfg.top || (mac && !cfg.spaces)) && (
          <p>
            {t("要让桌宠覆盖其他应用的全屏窗口，请同时开启置顶")}
            {mac ? "和所有桌面空间" : ""}。
          </p>
        )}
        <h3>{t("自动隐藏")}</h3>
        <div className="line">
          {(
            [
              ["games", "常见游戏"],
              ["players", "视频播放器"],
              ["meetings", "会议应用"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={cfg[key]}
                onChange={(e) => update({ [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>
        <small>
          {t(
            "按前台应用名称判断，不读取播放或通话内容。未识别的应用可单独添加。",
          )}
        </small>
      </section>
      <section className="card">
        <h3>{t("应用例外")}</h3>
        <p>
          {t("例外优先于自动隐藏。")}
          {mac
            ? "填写应用显示名，例如 Visual Studio Code、Cursor、ChatGPT。"
            : "填写进程名，例如 Code.exe、Cursor.exe。"}
        </p>
        <div className="line">
          <input
            className="grow"
            placeholder={t("应用名称")}
            value={name}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          <select
            value={mode}
            onChange={(e) => select(e.target.value as Visibility)}
          >
            {Object.entries(choices).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
          <button className="primary" onClick={add} disabled={!name.trim()}>
            {t("添加 / 更新")}
          </button>
        </div>
        {cfg.appRules.map((rule) => (
          <div className="line" key={rule.name}>
            <strong className="grow">{rule.name}</strong>
            {t(choices[rule.mode])}
            <button
              onClick={() =>
                update({
                  appRules: cfg.appRules.filter((r) => r.name !== rule.name),
                })
              }
            >
              {t("跟随全局")}
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
