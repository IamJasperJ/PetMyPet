import { validRules } from "./behavior.ts";
import { initial, validate, type Clip, type Config } from "./core.ts";
import { get, keys, delMany } from "idb-keyval";
export const schemaVersion = 2;
const object = (x: unknown) =>
  !!x && typeof x === "object" && !Array.isArray(x);
export function parseConfig(data: string): Config {
  const parsed = JSON.parse(data);
  if (
    !object(parsed) ||
    (parsed.schemaVersion != null &&
      ![1, schemaVersion].includes(parsed.schemaVersion))
  )
    throw Error("配置版本或格式异常");
  if (parsed.schemaVersion !== schemaVersion) {
    delete parsed.listen;
    delete parsed.alerts;
    if (Array.isArray(parsed.rules))
      for (const r of parsed.rules) {
        if (
          ["thinking", "working", "waiting", "done", "failed"].includes(
            r.trigger,
          )
        ) {
          r.trigger = "manual";
          r.enabled = false;
        }
        delete r.source;
      }
  }
  const c: Config = { ...initial, ...parsed };
  for (const [k, v] of Object.entries(initial)) {
    const field = c[k as keyof Config];
    if (
      Array.isArray(v)
        ? !Array.isArray(field)
        : typeof v === "object"
          ? !object(field)
          : typeof field !== typeof v
    )
      throw Error("配置字段异常 " + k);
  }
  if (
    !validRules(c.rules) ||
    ![0, 1, 2].includes(c.tempo) ||
    !Number.isFinite(c.size) ||
    c.size < 80 ||
    c.size > 260 ||
    c.speed < 0.5 ||
    c.speed > 2 ||
    !c.pets.every(
      (p) => typeof p.id === "string" && typeof p.name === "string",
    ) ||
    !c.appRules.every(
      (r) =>
        typeof r.name === "string" &&
        ["show", "hide", "fullscreen"].includes(r.mode),
    ) ||
    !c.habits.every((n) => Number.isInteger(n) && n >= 0 && n <= 8) ||
    !Object.values(c.mapping).every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 8,
    ) ||
    !Object.values(c.sequences).every(
      (s) => Array.isArray(s) && s.every((v) => typeof v === "string"),
    ) ||
    !Object.values(c.folders).every((v) => typeof v === "string")
  )
    throw Error("配置内容异常");
  c.clips.forEach(validate);
  return c;
}
export function recover(storage: Pick<Storage, "getItem">) {
  for (const key of ["config", "previous"]) {
    try {
      const s = storage.getItem(key);
      if (s) return { cfg: parseConfig(s), backup: key === "previous" };
    } catch {}
  }
  return { cfg: structuredClone(initial), backup: !!storage.getItem("config") };
}
export function commit(storage: Storage, c: Config) {
  const data = JSON.stringify({ ...c, schemaVersion });
  parseConfig(data);
  const old = storage.getItem("config");
  if (old && old !== data) {
    let valid = false;
    try {
      parseConfig(old);
      valid = true;
    } catch {}
    if (valid) storage.setItem("previous", old);
    else storage.setItem("damaged", old);
  }
  if (!old) storage.setItem("previous", data);
  storage.setItem("config", data);
}
export function drafts(
  storage: Pick<Storage, "getItem"> = localStorage,
): Clip[] {
  try {
    const a = JSON.parse(storage.getItem("drafts") || "[]");
    return a.map(validate);
  } catch {
    return [];
  }
}
export function remember(c: Clip, storage: Storage = localStorage) {
  validate(c);
  const list = drafts(storage);
  const original = storage.getItem("drafts");
  if (original && list.length === 0 && original !== "[]")
    storage.setItem("damagedDrafts", original);
  storage.setItem(
    "drafts",
    JSON.stringify([c, ...list.filter((d) => d.id !== c.id)].slice(0, 15)),
  );
}
export function refs(c: Config, history: Clip[]) {
  const used = new Set([c.selected, ...c.pets.map((p) => p.id)]);
  for (const key of [...used]) used.add(key + "-builtin");
  for (const clip of [...c.clips, ...history]) {
    if (clip.sound) used.add(clip.sound);
    for (const p of clip.poses) if (p.asset) used.add(p.asset);
  }
  for (const group of Object.values(c.sequences))
    for (const id of group ?? []) used.add(id);
  return used;
}
export async function measure(c: Config, extra: Clip[], clean = false) {
  const used = refs(c, [...drafts(), ...extra]);
  if (clean && localStorage.getItem("damagedDrafts"))
    throw Error("草稿备份需要恢复，暂停清理");
  if (clean && localStorage.getItem("drafts")) {
    const records = JSON.parse(localStorage.getItem("drafts")!);
    if (!Array.isArray(records) || records.length !== drafts().length)
      throw Error("草稿异常，暂停清理");
  }
  for (const k of ["config", "previous", "damaged"]) {
    const old = localStorage.getItem(k);
    if (old) {
      try {
        for (const id of refs(parseConfig(old), [])) used.add(id);
      } catch {
        if (clean) throw Error("有损坏的配置快照，暂不清理素材");
      }
    }
  }
  const all = await keys<string>();
  const unused: string[] = [];
  let total = 0,
    free = 0;
  for (const id of all) {
    if (typeof id !== "string" || !/^[a-f0-9]{64}\.[a-z0-9]+$/i.test(id))
      continue;
    const size = (await get<Uint8Array>(id))?.byteLength ?? 0;
    total += size;
    if (!used.has(id)) {
      unused.push(id);
      free += size;
    }
  }
  if (clean) await delMany(unused);
  return { total, free, count: unused.length };
}

export function readPosition(storage: Pick<Storage, "getItem">) {
  try {
    const p = JSON.parse(storage.getItem("position") || "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
  } catch {}
  return null;
}
