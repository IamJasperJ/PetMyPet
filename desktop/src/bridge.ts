import { commit, recover } from "./storage";
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { initial, type Config, type Clip, type Mood } from "./core";
export const control = (action: string) => invoke("control", { action });
export const load = (): Config => ({
  ...initial,
  ...(smoke
    ? { selected: smoke.skin || "miso" }
    : recover(localStorage).cfg),
});
export function save(c: Config) {
  if (!smoke) commit(localStorage, c);
  return emitTo("pet", "config", c);
}
export type Preview = {
  clip?: Clip;
  effect?: string;
  mood?: Mood;
  row?: number;
};
export const play = (p: Preview) => emitTo("pet", "preview", p);
export { effects } from "./behavior";
export type Library = {
  pets: { id: string; name: string }[];
};
export type Smoke = {
  page: string;
  template: boolean;
  motion: boolean;
  skin?: string;
};
export const smoke = await invoke<Smoke | null>("options");
export function snapshot() {
  if (!smoke) return;
  const root = document.getElementById("root")!;
  void invoke("snapshot", {
    report: JSON.stringify({
      modelUrl: root.querySelector("iframe")?.getAttribute("src"),
      diagnostic: document.body.dataset.diagnostic,
      content: root.innerText.slice(0, 400),
      model: !!root.querySelector("iframe[data-ready=true]"),
      images: [...root.querySelectorAll("img")].filter(
        (img) => img.naturalWidth > 0,
      ).length,
    }),
  });
}

if (smoke)
  window.addEventListener(
    "securitypolicyviolation",
    (e) =>
      (document.body.dataset.diagnostic =
        e.violatedDirective + " " + e.blockedURI),
  );
