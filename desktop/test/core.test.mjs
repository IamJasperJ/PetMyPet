import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  advance,
  current,
  sample,
  initial,
  match,
  frame,
  clip,
  validate,
} from "../src/core.ts";
import { loadPack, pack, bytes, unpack } from "../src/assets.ts";
import { zipSync } from "fflate";
const event = (session, state, time) => ({
  session,
  state,
  time,
  source: "Codex",
});
test("parallel sessions, token counts, stale event and expiration", () => {
  const jobs = advance(
    [],
    [
      event("a", "working", 1),
      event("b", "waiting", 2),
      event("c", "failed", 3),
    ],
    4,
    { a: 17 },
  );
  assert.equal(current(jobs, 4).state, "waiting");
  const next = advance(
    jobs,
    [event("b", "done", 6), event("b", "working", 4)],
    6,
  );
  assert.equal(current(next, 6).state, "failed");
  assert.equal(current(next, 16).tokens, 17);
  assert.equal(current(next, 1802), undefined);
});
test("legacy assets roundtrip", async () => {
  for (const name of ["Wave", "Heart", "Miso"]) {
    const result = await loadPack(readFileSync("../Examples/" + name + ".zip"));
    if (result.action) {
      const c = result.action;
      assert.equal(c.poses.length, name === "Wave" ? 2 : 16);
      const out = await loadPack(await pack(initial, "me", c));
      assert.deepEqual(out.action.poses, c.poses);
      assert.notEqual(out.action.id, c.id);
      if (name === "Heart") assert.ok((await bytes(c.poses[0].asset)).length);
    } else {
      assert.equal(result.recipe.clips.length, 3);
      const out = await loadPack(
        await pack({ ...initial, ...result.recipe }, "me"),
      );
      assert.equal(out.recipe.clips[0].sound, result.recipe.clips[0].sound);
    }
  }
});
test("timing and source filters", () => {
  const c = clip("x", [
    frame(1, { duration: 1, x: 20 }),
    frame(2, { duration: 1, x: -20 }),
  ]);
  assert.equal(sample(c, 0.5).x, 0);
  c.sources = ["VS Code"];
  c.triggers = ["working"];
  assert.equal(match([c], "working", "Visual Studio Code"), c);
  assert.equal(match([c], "working", "Codex"), undefined);
  assert.throws(() => validate({ ...c, poses: [frame(15)] }));
  assert.throws(() => unpack(zipSync({ "../file.png": new Uint8Array() })));
});

test("legacy PNG directory stays separate from hand-edited timelines", async () => {
  const legacy = unpack(readFileSync("../Examples/Miso.zip"));
  const frameBytes = Object.entries(
    unpack(readFileSync("../Examples/Heart.zip")),
  ).find(([key]) => key.startsWith("frames/"))[1];
  legacy["animations/idle/2.png"] = frameBytes;
  const { recipe } = await loadPack(zipSync(legacy));
  assert.equal(recipe.clips.length, 3);
  assert.equal(recipe.sequences.idle.length, 1);
  const result = unpack(await pack({ ...initial, ...recipe }, "test"));
  assert.deepEqual(result["animations/idle/01.png"], frameBytes);
  assert.equal(
    Object.keys(result).filter((k) => k.startsWith("animations/")).length,
    1,
  );
});
test("model pack retains nested binary resources using a mock IPC store", async () => {
  const { mockIPC, clearMocks } = await import("@tauri-apps/api/mocks");
  const old = globalThis.window;
  globalThis.window = {};
  const model = new Map();
  mockIPC((cmd, payload) => {
    if (cmd === "install_rig") {
      const view = new DataView(payload.buffer, payload.byteOffset);
      const size = view.getUint32(0, true);
      let pos = 4 + size;
      for (const [name, len] of JSON.parse(
        new TextDecoder().decode(payload.slice(4, pos)),
      )) {
        model.set(name, payload.slice(pos, pos + len));
        pos += len;
      }
      return "model/fixture";
    }
    if (cmd === "rig_files") return [...model.keys()];
    if (cmd === "rig_file") return model.get(payload.name);
    throw Error(cmd);
  });
  try {
    const legacy = unpack(readFileSync("../Examples/Miso.zip"));
    legacy["rig/rig.json"] = new TextEncoder().encode(
      '{"engine":"live2d","model":"a/model.json"}',
    );
    legacy["rig/a/model.json"] = new Uint8Array([123, 125]);
    const { pet, recipe } = await loadPack(zipSync(legacy));
    const result = unpack(
      await pack({ ...initial, ...recipe, selected: pet.id }, "model"),
    );
    assert.deepEqual(result["rig/a/model.json"], legacy["rig/a/model.json"]);
    assert.throws(() => unpack(zipSync({ "rig/run.js": new Uint8Array() })));
  } finally {
    clearMocks();
    globalThis.window = old;
  }
});

import { shouldHide } from "../src/core.ts";
test("full screen defaults, exclusions and precedence", () => {
  assert.equal(shouldHide(initial, "Cursor", true, false), false);
  assert.equal(
    shouldHide({ ...initial, focus: true }, "Cursor", true, false),
    true,
  );
  assert.equal(
    shouldHide({ ...initial, players: true }, "VLC.exe", false, false),
    true,
  );
  assert.equal(
    shouldHide({ ...initial, games: true }, "DOTA2", false, false),
    true,
  );
  assert.equal(
    shouldHide({ ...initial, meetings: true }, "zoom", false, true),
    true,
  );
  assert.equal(
    shouldHide(
      { ...initial, focus: true, appRules: [{ name: "cursor", mode: "show" }] },
      "Cursor.exe",
      true,
      false,
    ),
    false,
  );
  assert.equal(
    shouldHide(
      { ...initial, appRules: [{ name: "code", mode: "fullscreen" }] },
      "Code",
      false,
      false,
    ),
    false,
  );
  assert.equal(
    shouldHide(
      { ...initial, appRules: [{ name: "code", mode: "fullscreen" }] },
      "Code",
      true,
      false,
    ),
    true,
  );
});
