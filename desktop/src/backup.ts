import { strToU8, strFromU8, zipSync } from "fflate";
import { validate, type Config, type Clip, animationKeys } from "./core.ts";
import { parseConfig, refs, drafts } from "./storage.ts";
import { bytes, hash, loadPack, pack, sequence, unpack } from "./assets.ts";
import { offload } from "./zip.ts";
import { setMany } from "idb-keyval";

const asset = /^[a-f0-9]{64}\.[a-z0-9]+$/i;
export async function backup(config: Config, history = drafts()) {
  const cfg = structuredClone(config);
  for (const state of animationKeys)
    if (cfg.folders[state]) cfg.sequences[state] = await sequence(cfg, state);
  cfg.folders = {};
  const files: Record<string, Uint8Array> = {};
  const models: Record<string, string> = {};
  for (const id of refs(cfg, history)) {
    if (asset.test(id)) files["data/" + id] = await bytes(id);
    else if (
      (id.startsWith("model/") && !id.endsWith("-builtin")) ||
      (id === cfg.selected && /^(local|builtin)\//.test(id))
    ) {
      const name = "models/" + Object.keys(models).length + ".zip";
      models[id] = name;
      files[name] = await pack(
        { ...cfg, selected: id, clips: [], sequences: {} },
        cfg.pets.find((p) => p.id === id)?.name ?? id,
      );
    }
  }
  files["backup.json"] = strToU8(
    JSON.stringify({ version: 1, cfg, history, models }),
  );
  if (
    Object.keys(files).length > 1600 ||
    Object.values(files).reduce((n, f) => n + f.length, 0) > 268435456
  )
    throw Error("超出备份上限，请先分别导出大型角色");
  return typeof Worker === "undefined"
    ? zipSync(files)
    : offload<Uint8Array>(false, files);
}
export async function restoreBackup(data: Uint8Array) {
  const files =
    typeof Worker === "undefined"
      ? unpack(data, true)
      : await offload<Record<string, Uint8Array>>(true, data, true);
  if (!files["backup.json"])
    throw Error("请选择数据备份，普通形象包请从资源包导入");
  const { version, cfg, history, models } = JSON.parse(
    strFromU8(files["backup.json"]),
  );
  if (
    version !== 1 ||
    !Array.isArray(history) ||
    history.length > 15 ||
    !models ||
    typeof models !== "object"
  )
    throw Error("备份格式不兼容");
  const config = parseConfig(JSON.stringify(cfg));
  const saved: Clip[] = history.map(validate);
  config.folders = {};
  const dataSet: [string, Uint8Array][] = [];
  for (const id of refs(config, saved)) {
    if (!asset.test(id)) continue;
    const b = files["data/" + id];
    if (!b || (await hash(b)) !== id.split(".")[0])
      throw Error("备份素材不完整");
    dataSet.push([id, b]);
  }
  for (const id of [config.selected, ...config.pets.map((p) => p.id)]) {
    if (!asset.test(id) && id !== "miso" && !Object.hasOwn(models, id))
      throw Error("备份缺少角色");
  }
  for (const [old, path] of Object.entries(models)) {
    if (
      typeof path !== "string" ||
      !/^models\/\d+\.zip$/.test(path) ||
      !files[path]
    )
      throw Error("缺少模型");
    const { pet } = await loadPack(files[path]);
    if (!pet) throw Error("角色格式异常");
    config.pets = config.pets.filter((p) => p.id !== old && p.id !== pet.id);
    if (pet.id !== "miso") config.pets.push(pet);
    if (config.selected === old) config.selected = pet.id;
  }
  await setMany(dataSet);
  return { config, saved };
}
