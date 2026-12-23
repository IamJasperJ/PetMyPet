import { offload } from "./zip.ts";
import { setMany } from "idb-keyval";
import { get, set } from "idb-keyval";
import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";
import { invoke } from "@tauri-apps/api/core";
import {
  validate,
  frame,
  states,
  sequenceClip,
  type Mood,
  type Clip,
  type Config,
} from "./core.ts";
export const hash = async (data: Uint8Array) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data.slice())),
  )
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
export async function store(data: Uint8Array, suffix = "png") {
  const id = (await hash(data)) + "." + suffix;
  await set(id, data);
  return id;
}
export async function bytes(id: string): Promise<Uint8Array> {
  if (id.startsWith("model/") && (await get(id + "-builtin")))
    return new Uint8Array();
  if (id.startsWith("codex/") || id.startsWith("local/"))
    return new Uint8Array(await invoke<ArrayBuffer>("skin", { id }));
  const data = await get<Uint8Array>(id);
  if (!data) throw Error("缺少素材 " + id);
  return data;
}
export function objectURL(data: Uint8Array, type = "") {
  return URL.createObjectURL(new Blob([data.slice()], { type }));
}
export const png = async (c: HTMLCanvasElement) =>
  new Uint8Array(
    await (
      await new Promise<Blob>((yes, no) =>
        c.toBlob((b) => (b ? yes(b) : no(Error("绘画保存失败")))),
      )
    ).arrayBuffer(),
  );
export async function split(files: File[], cols: number, rows: number) {
  const poses = [];
  for (const file of files.sort((a, b) =>
    a.name.localeCompare(b.name, "zh", { numeric: true }),
  )) {
    const packed = new Uint8Array(
      await invoke<ArrayBuffer>("decode", await file.arrayBuffer()),
    );
    const view = new DataView(packed.buffer);
    for (let offset = 0; offset < packed.length;) {
      const duration = view.getUint32(offset, true) / 1000,
        size = view.getUint32(offset + 4, true);
      const url = objectURL(
        packed.slice(offset + 8, offset + 8 + size),
        "image/png",
      );
      offset += 8 + size;
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        const w = img.width / cols,
          h = img.height / rows,
          scale = Math.min(768 / Math.max(w, h), 1);
        if (
          !Number.isInteger(w) ||
          !Number.isInteger(h) ||
          !w ||
          !h ||
          poses.length + cols * rows > 300
        )
          throw Error("图集必须均分，每组不超过 300 帧");
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext("2d")!;
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(
              img,
              x * w,
              y * h,
              w,
              h,
              0,
              0,
              canvas.width,
              canvas.height,
            );
            poses.push(
              frame(0, {
                duration,
                curve: "直接",
                asset: await store(await png(canvas)),
              }),
            );
          }
      } finally {
        URL.revokeObjectURL(url);
      }
    }
  }
  if (!poses.length) throw Error("没有图片");
  return poses;
}
export async function sequence(cfg: Config, mood: Mood) {
  const key = cfg.folders[mood];
  if (!key) return cfg.sequences[mood] ?? [];
  const data = new Uint8Array(
    await invoke<ArrayBuffer>("linked_frames", { key }),
  );
  const view = new DataView(data.buffer),
    ids: string[] = [];
  for (let offset = 0; offset < data.length;) {
    const size = view.getUint32(offset, true);
    offset += 4;
    ids.push(await store(data.slice(offset, offset + size)));
    offset += size;
  }
  return ids;
}
export async function fallback(cfg: Config, mood: Mood) {
  const ids = await sequence(cfg, mood);
  return ids.length ? sequenceClip(mood, ids) : undefined;
}
export function rigPayload(entries: [string, Uint8Array][]) {
  const header = strToU8(
    JSON.stringify(entries.map(([name, b]) => [name, b.length])),
  );
  const payload = new Uint8Array(
    4 + header.length + entries.reduce((n, [, b]) => n + b.length, 0),
  );
  new DataView(payload.buffer).setUint32(0, header.length, true);
  payload.set(header, 4);
  let offset = 4 + header.length;
  for (const [, b] of entries) {
    payload.set(b, offset);
    offset += b.length;
  }
  return payload;
}
export function unpack(data: Uint8Array, backup = false) {
  let total = 0,
    count = 0;
  const seen = new Set<string>();
  return unzipSync(data, {
    filter: (f) => {
      if (
        (!backup && /\.zip$/i.test(f.name)) ||
        f.name.startsWith("/") ||
        /[\\:]/.test(f.name) ||
        f.name.split("/").includes("..") ||
        f.name
          .split("/")
          .some((p) => ["__proto__", "constructor", "prototype"].includes(p)) ||
        (!f.name.endsWith("/") &&
          !/\.(png|webp|jpeg|jpg|gif|apng|json|wav|mp3|aiff?|atlas|skel|moc3|bin|txt|zip)$/i.test(
            f.name,
          )) ||
        seen.has(f.name) ||
        ++count > 1600 ||
        (total += f.originalSize) > 268435456
      )
        throw Error("压缩包路径或大小不合法");
      seen.add(f.name);
      return !f.name.endsWith("/");
    },
  });
}
export async function loadPack(data: Uint8Array) {
  const files =
    typeof window === "undefined" || typeof Worker === "undefined"
      ? unpack(data)
      : await offload<Record<string, Uint8Array>>(true, data);
  const pending = new Map<string, Uint8Array | boolean>();
  async function stage(b: Uint8Array, suffix = "png") {
    const id = (await hash(b)) + "." + suffix;
    pending.set(id, b);
    return id;
  }
  const flush = () => setMany(Array.from(pending.entries()));

  const sub = Object.keys(files)
    .find((f) => /^[^/]+\/pet.json$/.test(f))
    ?.split("/")[0];
  const prefix = files["pet.json"] || !sub ? "" : sub + "/";
  function read(path: string) {
    const b = files[prefix + path];
    if (!b) throw Error("缺少 " + path);
    return b;
  }
  const json = (p: string) => JSON.parse(strFromU8(read(p)));
  async function load(c: Clip) {
    validate(c);
    for (const name of new Set(c.poses.map((p) => p.asset).filter(Boolean))) {
      const b = read("frames/" + name);
      const header = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (
        (await hash(b)) + ".png" !== name ||
        b.length < 24 ||
        header.getUint32(0) !== 0x89504e47 ||
        header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(16) > 768 ||
        header.getUint32(20) > 768
      )
        throw Error("帧校验失败");
      pending.set(name!, b);
    }
    if (c.sound) {
      if (!/^(sounds\/[^/]+|sound)\.(mp3|wav|aiff?)$/i.test(c.sound))
        throw Error("音效格式不正确");
      c.sound = await stage(read(c.sound), c.sound.split(".").at(-1));
    }
    c.id = crypto.randomUUID();
    return c;
  }
  if (files["action.json"]) {
    const action = await load(json("action.json"));
    await flush();
    return { action };
  }
  const info = json("pet.json");
  if (
    info.builtin !== "miso" &&
    (typeof info.spritesheetPath !== "string" ||
      !/^[^/\\]+\.(gif|png|apng|webp|jpeg|jpg)$/i.test(info.spritesheetPath))
  )
    throw Error("角色需要同目录下的预览图");
  const pet =
    info.builtin === "miso"
      ? { id: "miso", name: "米酥" }
      : {
          id: await stage(
            read(info.spritesheetPath),
            String(info.spritesheetPath).split(".").at(-1),
          ),
          name: String(info.displayName || "新伙伴"),
        };
  const rig = Object.entries(files)
    .filter(([p]) => p.startsWith(prefix + "rig/"))
    .map(([p, b]): [string, Uint8Array] => [p.slice(prefix.length + 4), b]);
  const r = files[prefix + "behaviors.json"] ? json("behaviors.json") : null;
  let recipe: Partial<Config> | undefined;
  if (r) {
    if (
      !Array.isArray(r.clips) ||
      r.clips.length > 256 ||
      !Array.isArray(r.habits) ||
      !r.habits.every(Number.isInteger) ||
      !Object.values(r.mapping).every(
        (n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 8,
      )
    )
      throw Error("配套设置格式错误");
    const clips: Clip[] = [];
    for (const c of r.clips) clips.push(await load(c));
    const sequences: Config["sequences"] = {};
    for (const state of states) {
      const names = Object.keys(files)
        .filter(
          (p) =>
            p.startsWith(prefix + "animations/" + state + "/") &&
            p.toLowerCase().endsWith(".png"),
        )
        .sort((a, b) => a.localeCompare(b, "zh", { numeric: true }))
        .slice(0, 60);
      if (names.length)
        sequences[state] = await Promise.all(names.map((p) => stage(files[p])));
    }
    recipe = {
      clips,
      habits: r.habits,
      mapping: r.mapping,
      sequences,
      folders: {},
    };
    if (r.preferences) {
      const prefs = r.preferences;
      if (
        typeof prefs.size === "number" &&
        prefs.size >= 80 &&
        prefs.size <= 260
      )
        recipe.size = prefs.size;
      if (
        typeof prefs.speed === "number" &&
        prefs.speed >= 0.5 &&
        prefs.speed <= 2
      )
        recipe.speed = prefs.speed;
      for (const k of [
        "bubble",
        "muted",
        "alerts",
        "focus",
        "meetings",
      ] as const)
        if (typeof prefs[k] === "boolean") recipe[k] = prefs[k];
    }
  }
  if (rig.length) {
    const id = await invoke<string>("install_rig", rigPayload(rig));
    if (pet.id !== "miso") pending.set(id, pending.get(pet.id)!);
    else pending.set(id + "-builtin", true);
    pet.id = id;
  }
  await flush();
  return { pet, recipe };
}
export async function pack(cfg: Config, name: string, action?: Clip) {
  const out: Record<string, Uint8Array> = {};
  const clips = structuredClone(action ? [action] : cfg.clips);
  for (const [i, c] of clips.entries()) {
    validate(c);
    if (c.sound) {
      const key =
        (action ? "sound" : "sounds/" + i) + "." + c.sound.split(".").at(-1);
      out[key] = await bytes(c.sound);
      c.sound = key;
    }
    for (const p of c.poses)
      if (p.asset) out["frames/" + p.asset] = await bytes(p.asset);
  }
  const write = (p: string, v: unknown) =>
    (out[p] = strToU8(JSON.stringify(v)));
  if (action) write("action.json", clips[0]);
  else {
    for (const state of states) {
      const ids = await sequence(cfg, state);
      for (const [i, id] of ids.entries())
        out[
          "animations/" + state + "/" + String(i + 1).padStart(2, "0") + ".png"
        ] = await bytes(id);
    }
    if (/^(local|codex|model|builtin)\//.test(cfg.selected)) {
      const names = await invoke<string[]>("rig_files", { id: cfg.selected });
      if (cfg.selected.startsWith("model/") && !names.includes("rig.json"))
        throw Error("模型资源丢失，已停止导出");
      for (const name of names)
        out["rig/" + name] = new Uint8Array(
          await invoke<ArrayBuffer>("rig_file", { id: cfg.selected, name }),
        );
    }
    if (
      cfg.selected === "miso" ||
      cfg.selected.startsWith("builtin/") ||
      (await get(cfg.selected + "-builtin"))
    )
      write("pet.json", { builtin: "miso", displayName: name });
    else {
      const b = await bytes(cfg.selected);
      const ext =
        b[0] === 0x89
          ? "png"
          : b[0] === 0xff
            ? "jpg"
            : b[0] === 71
              ? "gif"
              : "webp";
      out["skin." + ext] = b;
      write("pet.json", { displayName: name, spritesheetPath: "skin." + ext });
    }
    write("behaviors.json", {
      clips,
      mapping: cfg.mapping,
      habits: cfg.habits,
      preferences: {
        size: cfg.size,
        speed: cfg.speed,
        bubble: cfg.bubble,
        muted: cfg.muted,
        alerts: cfg.alerts,
        focus: cfg.focus,
        meetings: cfg.meetings,
      },
    });
  }
  if (!action && clips.length > 256) throw Error("完整包最多 256 个动作");
  if (
    Object.keys(out).length > 1600 ||
    Object.values(out).reduce((n, b) => n + b.length, 0) > 268435456
  )
    throw Error("超出 ZIP 大小限制");
  return typeof Worker === "undefined"
    ? zipSync(out, { level: 1 })
    : offload<Uint8Array>(false, out);
}
