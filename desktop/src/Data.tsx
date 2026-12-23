import { english, t } from "./lang";
import { useEffect, useState } from "react";
import { checkUpdates } from "./updates";
import { invoke } from "@tauri-apps/api/core";
import { drafts, measure } from "./storage";
import { backup, restoreBackup } from "./backup";
import type { Config, Clip } from "./core";
type Props = {
  cfg: Config;
  draft: Clip;
  edit: (v: Clip) => void;
  update: (c: Config) => void;
  run: (f: () => Promise<void>) => void;
};
const mb = (bytes: number) => (bytes / 1048576).toFixed(2) + " MiB";
export function DataPanel({ cfg, draft, edit, update, run }: Props) {
  const [updateText, text] = useState(
    localStorage.getItem("versionStatus") || "",
  );
  const [startup, setStartup] = useState<boolean>();
  const [usage, show] = useState<Awaited<ReturnType<typeof measure>>>();
  const [confirm, ask] = useState(false);
  const [restore, setRestore] = useState<Uint8Array>();
  const [history, list] = useState(() => drafts());
  useEffect(() => {
    invoke<boolean>("startup", { enabled: null })
      .then(setStartup)
      .catch(console.warn);
  }, []);
  const inspect = async (clean = false) => {
    if (clean) await measure(cfg, [draft], true);
    show(await measure(cfg, [draft]));
    ask(false);
  };
  return (
    <>
      <section className="card">
        <div className="line">
          <b className="grow">{t("界面语言")}</b>
          <select
            aria-label="Language"
            value={english ? "en" : "zh"}
            onChange={(e) => {
              localStorage.setItem("language", e.target.value);
              location.hash = "data";
              location.reload();
            }}
          >
            <option value="zh">简体中文</option>
            <option value="en">English</option>
          </select>
        </div>
        <div className="line">
          <button onClick={() => checkUpdates().then(text)}>
            {t("检查更新")}
          </button>
          <label>
            <input
              type="checkbox"
              defaultChecked={localStorage.getItem("autoCheck") === "yes"}
              onChange={(e) =>
                localStorage.setItem(
                  "autoCheck",
                  e.target.checked ? "yes" : "no",
                )
              }
            />
            {t("自动检查新版本")}
          </label>
          <small>{updateText}</small>
        </div>
      </section>
      <section className="card">
        <div className="line">
          <b className="grow">{t("应用偏好")}</b>
          <label>
            <input
              type="checkbox"
              checked={!!startup}
              disabled={startup === undefined}
              onChange={(e) => {
                const enabled = e.target.checked;
                run(async () =>
                  setStartup(await invoke<boolean>("startup", { enabled })),
                );
              }}
            />
            {t("登录时启动")}
          </label>
        </div>
        <div className="line">
          <label>
            <input
              type="checkbox"
              checked={cfg.passthrough}
              onChange={() => update({ ...cfg, passthrough: !cfg.passthrough })}
            />
            {t("透明区域鼠标穿透")}
          </label>
        </div>
        <small>
          {t("适用于图片和图集。若点击困难，请从托盘进入设置关闭。")}
        </small>
      </section>
      <section className="card">
        <h3>{t("数据备份")}</h3>
        <p>
          {t(
            "包含设置、当前角色、导入的角色与动作、关联帧快照和最近草稿。外部程序、仓库路径和模型运行库单独配置。",
          )}
        </p>
        <div className="line">
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                if (!(await invoke("save_zip", await backup(cfg))))
                  throw Error("已取消");
              })
            }
          >
            {t("导出备份")}
          </button>
          <label className="button">
            {t("恢复备份")}
            <input
              hidden
              type="file"
              accept=".zip"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  run(async () => {
                    if (file.size > 270000000) throw Error("文件过大");
                    setRestore(new Uint8Array(await file.arrayBuffer()));
                  });
              }}
            />
          </label>
        </div>
        {restore && (
          <>
            <p>{t("恢复将替换设置和草稿。请先导出备份。")}</p>
            <button
              onClick={() =>
                run(async () => {
                  const { config, saved } = await restoreBackup(restore);
                  const old = localStorage.getItem("drafts");
                  try {
                    localStorage.setItem("drafts", JSON.stringify(saved));
                    update(config);
                  } catch (e) {
                    if (old) localStorage.setItem("drafts", old);
                    else localStorage.removeItem("drafts");
                    throw e;
                  }
                  list(saved);
                  setRestore(undefined);
                  setTimeout(() => location.reload(), 350);
                })
              }
            >
              {t("确认恢复")}
            </button>{" "}
            <button onClick={() => setRestore(undefined)}>{t("取消")}</button>
          </>
        )}
      </section>
      <section className="card">
        <div className="line">
          <b className="grow">{t("图片和音频")}</b>
          <button onClick={() => run(() => inspect())}>{t("检查占用")}</button>
        </div>
        {usage && (
          <p>
            {t("共")} {mb(usage.total)} · 未引用 {usage.count} 项，
            {mb(usage.free)}
          </p>
        )}
        {!!usage?.count && (
          <>
            <button
              onClick={() => (confirm ? run(() => inspect(true)) : ask(true))}
            >
              {t(confirm ? "确认删除未引用素材" : "清理未引用素材")}
            </button>{" "}
            {confirm && <button onClick={() => ask(false)}>{t("取消")}</button>}
          </>
        )}
      </section>
      <section className="card">
        <h3>
          {t("最近草稿 ·")} {history.length} / 15
        </h3>
        {history.map((c) => (
          <div key={c.id} className="line">
            <span className="grow">
              {c.name} · {c.poses.length} 帧
            </span>
            <button onClick={() => edit(c)}>{t("恢复编辑")}</button>
          </div>
        ))}
        <p>
          {t(
            "切换动作前和编辑停止后自动保存。只在点击「保存动作」后用于任务联动。",
          )}
        </p>
      </section>
    </>
  );
}
