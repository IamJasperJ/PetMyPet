import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";

export function Rig({
  id,
  row,
  paused,
  children,
}: {
  id: string;
  row: number;
  paused: boolean;
  children: ReactNode;
}) {
  const [token, setToken] = useState("");
  const [ready, display] = useState(false);
  useEffect(() => {
    let active = true,
      handle = "";
    const release = (token: string) => invoke("unmount_rig", { token });
    invoke<string | null>("mount_rig", { id })
      .then((value) => {
        if (!value) return;
        if (!active) {
          void release(value);
          return;
        }
        handle = value;
        setToken(value);
      })
      .catch((e) =>
        window.dispatchEvent(
          new CustomEvent("rig-error", { detail: String(e) }),
        ),
      );
    return () => {
      active = false;
      if (handle) void release(handle);
    };
  }, [id]);
  useEffect(() => {
    if (!token) return;
    let active = true,
      timer: number;
    async function sync() {
      const result = await invoke<number>("rig_state", {
        token,
        row,
        paused,
      }).catch(() => 2);
      if (!active) return;
      if (result === 0) {
        timer = window.setTimeout(sync, 250);
        return;
      }
      display(result === 1);
      if (result === 2)
        window.dispatchEvent(
          new CustomEvent("rig-error", {
            detail: "模型加载失败，请检查素材与运行库版本",
          }),
        );
    }
    void sync();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, row, paused]);
  return (
    <>
      {!ready && children}
      {token && (
        <iframe
          data-ready={ready}
          title="桌宠模型"
          sandbox="allow-scripts"
          style={{
            position: "absolute",
            inset: 0,
            border: 0,
            width: 192,
            height: 208,
            opacity: ready ? 1 : 0,
            pointerEvents: "none",
          }}
          src={convertFileSrc(token, "petrig") + "/index.html"}
        />
      )}
    </>
  );
}
