import { t as tr } from "./lang";
import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
type Entry = {
  name: string;
  found: boolean;
  running: boolean;
  registered: string | null;
  version: string;
  state: "conflict" | "old" | "current" | "damaged" | "missing";
  online: boolean;
  last: number | null;
};
function status(item: Entry) {
  if (item.state === "conflict") return "文件有改动 · 已保护";
  if (item.state === "damaged") return "扩展缺失文件";
  if (item.state === "old") return "需要升级";
  if (item.online) return "已连接";
  if (!item.found) return "未找到编辑器命令行";
  if (item.state === "missing")
    return item.registered ? "注册存在，文件缺失" : "未接入";
  if (item.registered !== item.version) return "扩展尚未注册";
  return !item.running
    ? "已安装 · 等待启动"
    : item.last
      ? "心跳已过期"
      : "等待扩展激活";
}
export function Connections() {
  const [claude, describe] = useState("");
  const [tools, set] = useState<Entry[]>([]);
  const [pending, lock] = useState(""),
    [error, warn] = useState("");
  const [messages, notes] = useState<Record<string, string>>({});
  async function refresh() {
    try {
      set(await invoke<Entry[]>("editors_status"));
      describe(await invoke<string>("claude_status"));
      warn("");
    } catch (e) {
      warn(String(e));
    }
  }
  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, []);
  async function act(tool: string, action: string) {
    lock(tool);
    const note = (message: string) =>
      notes((prev) => ({ ...prev, [tool]: message }));
    note(action === "test" ? "正在等待编辑器回执…" : "正在处理…");
    try {
      note(await invoke<string>("editor_action", { tool, action }));
    } catch (e) {
      note(String(e));
    } finally {
      lock("");
      void refresh();
    }
  }
  return (
    <>
      <div className="line">
        <b className="grow">{tr("本地编辑器")}</b>
        <button onClick={refresh}>{tr("重新检测")}</button>
      </div>
      {error && <p>{error}</p>}
      {tools.map((t) => {
        const managed = t.found && t.state !== "conflict";
        const fresh = t.state === "current" && t.registered === t.version;
        const age = t.last
          ? Math.max(0, Math.floor(Date.now() / 1000 - t.last))
          : null;
        return (
          <section className="card" key={t.name}>
            <div className="line">
              <b className="grow">{t.name}</b>
              <strong style={{ color: t.online ? "#167254" : "#9a5712" }}>
                {tr(status(t))}
              </strong>
            </div>
            <small>
              {tr(t.running ? "窗口已启动" : "未检测到运行窗口")} ·{" "}
              {t.registered ? "注册版本 " + t.registered : "默认配置未注册"} ·{" "}
              {age === null ? "尚未收到心跳" : "最近心跳 " + age + " 秒前"}
            </small>
            <div className="line">
              {!fresh && (
                <button
                  className="primary"
                  disabled={!managed || !!pending}
                  onClick={() => act(t.name, "install")}
                >
                  {tr(t.state === "old" ? "升级" : "接入")}
                </button>
              )}
              <button
                disabled={!!pending || t.state !== "current"}
                onClick={() => act(t.name, "test")}
              >
                {tr("测试连接")}
              </button>
              <button
                disabled={
                  !!pending ||
                  !managed ||
                  (t.state === "missing" && !t.registered)
                }
                onClick={() => act(t.name, "repair")}
              >
                {tr("修复")}
              </button>
              <button
                disabled={
                  !!pending ||
                  !managed ||
                  (t.state === "missing" && !t.registered)
                }
                onClick={() => act(t.name, "disconnect")}
              >
                {tr("断开")}
              </button>
            </div>
            {!t.online && fresh && (
              <p>
                {t.name === "Cursor"
                  ? "请打开普通代码编辑窗口。仅使用 Agents 窗口时扩展可能不会启动。"
                  : "请打开编辑器窗口。"}
                若仍未连接，请检查扩展是否已启用或执行 Developer: Reload
                Window。
              </p>
            )}
            {t.state === "conflict" && (
              <p>
                检测到其他版本或自定义内容，未覆盖。请在编辑器里检查
                local.petmypet。
              </p>
            )}
            {messages[t.name] && <p role="status">{messages[t.name]}</p>}
          </section>
        );
      })}
      <section className="card">
        <div className="line">
          <strong className="grow">Claude Code</strong>
          <small>{claude}</small>
        </div>
        <div className="line">
          {[true, false].map((add) => (
            <button
              key={String(add)}
              disabled={!!pending}
              onClick={async () => {
                lock("Claude Code");
                try {
                  await invoke("integrate", { tool: "Claude Code", add });
                  notes((m) => ({
                    ...m,
                    Claude: add ? "配置已同步，新开会话生效" : "已断开",
                  }));
                  await refresh();
                } catch (e) {
                  notes((m) => ({ ...m, Claude: String(e) }));
                } finally {
                  lock("");
                }
              }}
            >
              {add ? (claude === "未接入" ? "接入" : "修复") : "断开"}
            </button>
          ))}
        </div>
        {messages.Claude && <p>{messages.Claude}</p>}
      </section>
    </>
  );
}
