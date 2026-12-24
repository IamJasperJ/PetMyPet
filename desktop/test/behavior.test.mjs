import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Director,
  step,
  delay,
  frameAt,
  taskTrigger,
  validRules,
} from "../src/behavior.ts";
import { parseConfig } from "../src/storage.ts";
import { advance, current } from "../src/core.ts";
import { backup, restoreBackup } from "../src/backup.ts";
const rule = {
  id: "one",
  enabled: true,
  trigger: "done",
  chance: 50,
  cooldown: 10,
  source: "",
  steps: [step()],
};
test("exact source before wildcard, cooldown expiry, probability and disabled rules", () => {
  const d = new Director(),
    specific = { ...rule, id: "two", source: "Agent", steps: [step(8)] };
  const choose = (time, n, source = "Agent") =>
    d.choose([rule, specific], "done", source, time, () => n);
  assert.equal(choose(0, 0), specific.steps);
  assert.equal(choose(1, 0), rule.steps);
  assert.equal(choose(2, 0), undefined);
  assert.equal(choose(10000, 0.5), undefined);
  assert.equal(choose(10000, 0), specific.steps);
  assert.equal(choose(10001, 0.2, "Other"), rule.steps);
  assert.equal(
    d.choose([{ ...rule, enabled: false }], "done", "", 50000, () => 0),
    undefined,
  );
});
test("sequence boundaries and delayed timer recovery", () => {
  const steps = [step(4, "", 600), step(0, "", 500), step(3)];
  assert.equal(frameAt(steps, 599).remaining, 1);
  assert.equal(frameAt(steps, 600).step.row, 0);
  assert.equal(frameAt(steps, 2400).step.row, 3);
  assert.equal(frameAt(steps, 2500), undefined);
});
test("new foreground signal only, ignore old sessions and rejected future events", () => {
  const s = { source: "Tavern", state: "done", session: "a", time: 10 };
  const job = current(advance([], [s], 10), 10);
  assert.equal(taskTrigger(job, [s]), "done");
  for (const e of [
    { ...s, session: "b" },
    { ...s, time: 100 },
    { ...s, state: "failed" },
  ])
    assert.equal(taskTrigger(job, [e]), undefined);
  assert.equal(taskTrigger(job, []), undefined);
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
