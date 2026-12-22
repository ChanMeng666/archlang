// Run via npm run canary:community so the tarball contains a fresh core build.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = join(root, "test", "community-canary");
const run = mkdtempSync(join(tmpdir(), "archlang-community-"));
try {
  for (const file of ["package.json", "package-lock.json"]) {
    copyFileSync(join(fixture, file), join(run, file));
  }
  // Skip npm's automatic registry peer. The checkout tarball supplies it below.
  const npm = process.env.npm_execpath;
  execFileSync(process.execPath, [npm, "ci", "--ignore-scripts", "--legacy-peer-deps", "--no-audit", "--no-fund"], {
    cwd: run,
    stdio: "inherit",
  });
  const tarball = execFileSync(
    process.execPath,
    [npm, "pack", "--offline", "--ignore-scripts", "--silent", "--pack-destination", run],
    {
      cwd: root,
      encoding: "utf8",
    },
  ).trim();
  const core = "node_modules/@chanmeng666/archlang";
  mkdirSync(dirname(join(run, core)), { recursive: true });
  // Exclusive creation fails if npm installed a registry peer at the target.
  mkdirSync(join(run, core));
  // GNU tar treats an archive path with a Windows drive letter as a remote host.
  execFileSync("tar", ["-xzf", tarball, "--strip-components", "1", "-C", core], { cwd: run });
  const extracted = JSON.parse(readFileSync(join(run, core, "package.json"), "utf8"));
  const checkout = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(extracted.version, checkout.version, "packed core version differs from checkout");
  const mep = join(run, "node_modules", "archlang-mep");
  const pkg = JSON.parse(readFileSync(join(mep, "package.json"), "utf8"));
  const cli = join(mep, pkg.bin["archlang-mep"]);
  // The core exposes an ESM import, and its package.json is private. Resolve
  // the public entry with the same import conditions and search path as the CLI.
  const entry = execFileSync(
    process.execPath,
    ["--input-type=module", "--eval", 'console.log(import.meta.resolve("@chanmeng666/archlang"))'],
    { cwd: dirname(cli), encoding: "utf8" },
  ).trim();
  assert.equal(
    realpathSync(fileURLToPath(entry)),
    realpathSync(join(run, core, checkout.exports["."].import)),
    "archlang-mep did not load the core packed from this checkout",
  );
  console.log(`archlang-mep@${pkg.version} resolves checkout core@${extracted.version} to ${entry}`);

  const sheets = ["electrical", "plumbing", "electrical-setout", "plumbing-setout"];
  const files = [
    ...sheets.flatMap((sheet) => [`${sheet}.svg`, `${sheet}.dxf`]),
    "takeoff.json",
    "setout-and-materials.xlsx",
  ];
  for (const plan of ["furnished-flat", "two-bed", "tiny-house"]) {
    const output = join(run, plan);
    const input = join(fixture, "plans", `${plan}.arch`);
    const stdout = execFileSync(process.execPath, [cli, input, "-f", "svg,dxf", "-o", output], {
      cwd: run,
      encoding: "utf8",
    });
    const points = /^Setting-out points:\s*(\d+) electrical,\s*(\d+) plumbing/im.exec(stdout);
    assert.ok(
      points && Number(points[1]) + Number(points[2]) > 0,
      `${plan}: expected setting-out points in stdout\n${stdout}`,
    );
    for (const file of files) {
      const stat = statSync(join(output, file));
      assert.ok(stat.isFile() && stat.size > 0, `${plan}: expected a non-empty ${file}`);
    }
    console.log(`${plan}: ${points[0]}. Verified ${files.length} non-empty files.`);
  }
} finally {
  rmSync(run, { recursive: true, force: true });
}
