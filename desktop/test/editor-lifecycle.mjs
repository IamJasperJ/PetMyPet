// Exercise the real editor installer in throwaway user profiles. No user's editor files touched.
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  unlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const bundle = path.join(
  mkdtempSync(path.join(tmpdir(), "pet-bundle-")),
  "demo.vsix",
);
execFileSync(process.execPath, ["extension.mjs", bundle]);
for (const [name, cli] of [
  ["Visual Studio Code", "code"],
  ["Cursor", "cursor"],
]) {
  const command =
    "/Applications/" + name + ".app/Contents/Resources/app/bin/" + cli;
  if (!existsSync(command)) continue;
  const dir = mkdtempSync(path.join(tmpdir(), "pet-test-"));
  const folder = path.join(dir, "extensions");
  const run = (...args) =>
    execFileSync(
      command,
      [
        "--extensions-dir",
        folder,
        "--user-data-dir",
        path.join(dir, "profile"),
        ...args,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  const js = path.join(folder, "local.petmypet-0.2.0", "extension.js");
  try {
    run("--install-extension", bundle, "--force");
    assert.deepEqual(readFileSync(js), readFileSync("../Editor/extension.js"));
    unlinkSync(js);
    run("--install-extension", bundle, "--force");
    assert.deepEqual(readFileSync(js), readFileSync("../Editor/extension.js"));
    run("--uninstall-extension", "local.petmypet");
    assert.ok(!run("--list-extensions").includes("local.petmypet"));
    console.log(
      name,
      "isolated install, damaged file repair and uninstall passed",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
