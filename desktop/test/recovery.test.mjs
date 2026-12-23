import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clear, keys, get } from "idb-keyval";
import { zipSync, strToU8 } from "fflate";
import { clip, frame, initial } from "../src/core.ts";
import {
  recover,
  readPosition,
  commit,
  remember,
  drafts,
  measure,
} from "../src/storage.ts";
import { store, loadPack } from "../src/assets.ts";
import { backup, restoreBackup } from "../src/backup.ts";
import { readFileSync } from "node:fs";
class Storage {
  values = new Map();
  getItem(k) {
    return this.values.get(k) ?? null;
  }
  setItem(k, v) {
    this.values.set(k, v);
  }
}
test("recover previous settings and preserve invalid source", () => {
  const s = new Storage();
  commit(s, initial);
  commit(s, { ...initial, size: 248 });
  s.setItem("config", "{");
  assert.equal(recover(s).backup, true);
  assert.equal(recover(s).cfg.size, 144);
  commit(s, initial);
  assert.equal(s.getItem("damaged"), "{");
  s.setItem("config", '{"clips":[{}]}');
  assert.equal(recover(s).backup, true);
  s.setItem("position", "{");
  assert.equal(readPosition(s), null);
  assert.throws(() => commit(s, { ...initial, speed: 7 }));
});
test("draft history, reference-aware cleanup, full restore and corruption", async () => {
  globalThis.localStorage = new Storage();
  await clear();
  const img = readFileSync("src-tauri/icons/32x32.png");
  const id = await store(img);
  const unused = await store(new Uint8Array([1]));
  for (let n = 0; n < 16; n++)
    remember(clip("draft " + n, [frame(0, { asset: id })]));
  assert.equal(drafts().length, 15);
  assert.equal(drafts()[0].name, "draft 15");
  const stats = await measure(initial, [], true);
  assert.equal(stats.count, 1);
  assert.equal(await get(unused), undefined);
  assert.ok(await get(id));
  const data = await backup({ ...initial, speed: 1.5 });
  await clear();
  const r = await restoreBackup(data);
  assert.equal(r.saved.length, 15);
  assert.equal(r.config.speed, 1.5);
  assert.ok(await get(id));
  await assert.rejects(() =>
    restoreBackup(zipSync({ "backup.json": strToU8("{}") })),
  );
});
test("malformed pack does not commit staged image", async () => {
  await clear();
  const zip = zipSync({
    "pet.json": strToU8('{"spritesheetPath":"preview.png"}'),
    "preview.png": readFileSync("src-tauri/icons/32x32.png"),
    "behaviors.json": strToU8('{"clips":[{}],"mapping":{},"habits":[]}'),
  });
  await assert.rejects(loadPack(zip));
  assert.equal((await keys()).length, 0);
});
