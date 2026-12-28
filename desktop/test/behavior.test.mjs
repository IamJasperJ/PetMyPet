import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Director, step, delay, frameAt, validRules } from "../src/behavior.ts";
import { parseConfig } from "../src/storage.ts";
import { backup, restoreBackup } from "../src/backup.ts";
const rule = {
  id: "one",
  enabled: true,
  trigger: "pat",
  chance: 50,
  cooldown: 10,
  steps: [step()],
};
test("local rule order, probability and cooldown", () => {
  const d = new Director();
  const choose = (time, n) => d.choose([rule], "pat", time, () => n);
  assert.equal(choose(0, 0), rule.steps);
  assert.equal(choose(9999, 0), undefined);
  assert.equal(choose(10000, 0.5), undefined);
  assert.equal(choose(10000, 0), rule.steps);
  assert.equal(
    d.choose([{ ...rule, enabled: false }], "pat", 20000, () => 0),
    undefined,
  );
});
test("old external rules retain their steps for manual playback", () => {
  const cfg = parseConfig(
    JSON.stringify({
      schemaVersion: 1,
      listen: true,
      alerts: true,
      rules: [
        { ...rule, source: "demo", trigger: "done" },
        { ...rule, id: "two", source: "" },
      ],
    }),
  );
  assert.deepEqual(cfg.rules, [
    { ...rule, trigger: "manual", enabled: false },
    { ...rule, id: "two" },
  ]);
  assert.equal("listen" in cfg, false);
  assert.equal("alerts" in cfg, false);
});
test("sequence boundaries and delayed timer recovery", () => {
  const steps = [step(4, "", 600), step(0, "", 500), step(3)];
  assert.equal(frameAt(steps, 599).remaining, 1);
  assert.equal(frameAt(steps, 600).step.row, 0);
  assert.equal(frameAt(steps, 2400).step.row, 3);
  assert.equal(frameAt(steps, 2500), undefined);
});
test("repeat pets reset after a pause and idle choices avoid immediate repeats", () => {
  const d = new Director();
  const pat = (t) => d.spontaneous("pat", t);
  assert.notDeepEqual(pat(0), pat(900));
  assert.deepEqual(pat(9000), new Director().spontaneous("pat", 0));
  assert.notDeepEqual(
    d.spontaneous("play", 0, () => 0),
    d.spontaneous("play", 5000, () => 0),
  );
  assert.deepEqual(
    [0, 1, 2].map((v) => delay(v, () => 0)),
    [90000, 25000, 12000],
  );
});
test("previous configs migrate, malformed rules rejected, backup round trip", async () => {
  assert.deepEqual(parseConfig("{}").rules, []);
  assert.throws(() => parseConfig('{"tempo":4}'));
  for (const r of [
    { ...rule, steps: [] },
    { ...rule, steps: [step(20)] },
    { ...rule, chance: 0 },
    { ...rule, steps: [step(2, "", 0)] },
    { ...rule, trigger: "bogus" },
  ])
    assert.equal(validRules([r]), false);
  assert.equal(validRules([rule, rule]), false);
  const { config } = await restoreBackup(
    await backup(parseConfig(JSON.stringify({ rules: [rule], tempo: 2 })), []),
  );
  assert.deepEqual(config.rules, [rule]);
  assert.equal(config.tempo, 2);
});
