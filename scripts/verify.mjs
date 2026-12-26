import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const cwd = await mkdtemp(join(tmpdir(), "calendar-package-"));
const name = "perp-funding-calendar-widget";
try {
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ name: "calendar-consumer", private: true }),
  );
  const archive = execFileSync(
    "npm",
    ["pack", "--silent", "--ignore-scripts", "--pack-destination", cwd],
    { encoding: "utf8" },
  ).trim();
  const run = (cmd, args) => execFileSync(cmd, args, { cwd, encoding: "utf8" });
  run("npm", [
    "install",
    "--prefix",
    cwd,
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    join(cwd, archive),
  ]);
  assert.match(
    run(join(cwd, "node_modules/.bin/perp-funding-calendar"), ["--help"]),
    /snapshot/,
  );
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `import {snapshot, demoSnapshot} from "${name}"; if(typeof snapshot!=="function"||demoSnapshot().rows.length!==20)process.exit(1)`,
  ]);
  const folder = join(cwd, "node_modules", name);
  assert.match(
    await readFile(join(folder, "dist/widget.js"), "utf8"),
    /customElements/,
  );
  assert.match(
    await readFile(join(folder, "demo/index.html"), "utf8"),
    /perp-funding-calendar/,
  );
  console.log("Installed CLI, ESM import, bundle and demo passed.");
} finally {
  await rm(cwd, { recursive: true, force: true });
}
