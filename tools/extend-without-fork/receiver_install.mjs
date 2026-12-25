// Run only with trusted tarballs. npm skips lifecycle scripts, but this runs the installed code.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";

const [archive, preview, version, typescript] = process.argv.slice(2);
const host = "@chanmeng666/archlang";
const windows = process.platform === "win32";
const real = realpathSync.native;
const cwd = real(mkdtempSync(join(tmpdir(), "receiver-")));
const path = (file) => join(cwd, file);
const read = (file) => JSON.parse(readFileSync(path(file), "utf8"));
const write = (file, data) => writeFileSync(path(file), typeof data === "string" ? data : JSON.stringify(data));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(node_|npm_|path$)/i.test(k)));

// Only npm and tar need the system PATH. No npx, inherited loaders or global tsc/archlang.
function run(command, args, input, expected = 0) {
  const system = command === "npm" || command === "tar";
  // Only fixed strings reach cmd.exe. User-supplied paths never go through a shell.
  const cmd = windows && (command === "npm" || command.endsWith(".cmd"));
  const result = spawnSync(cmd ? process.env.ComSpec : command, cmd ? ["/d", "/c", command, ...args] : args, {
    cwd,
    env: { ...env, PATH: system ? process.env.PATH : dirname(process.execPath) },
    input,
    encoding: "utf8",
    timeout: 120_000, // a hung npm must not hang the check
  });
  if (result.error?.code === "ENOENT") throw new Error(`${command} is not on the PATH, or is not in the package`);
  if (result.error) throw result.error;
  if (result.status !== expected)
    throw new Error(`${command} exited ${result.status}, expected ${expected}\n${result.stderr}${result.stdout}`);
  return result;
}

function npm(...args) {
  run("npm", [
    ...args,
    "--offline",
    "--cache=./cache",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--no-update-notifier",
    "--userconfig=./empty",
    "--globalconfig=./empty-global",
    "--workspaces=false",
    "--prefix=.",
    "--install-links",
    "--strict-peer-deps",
  ]);
}

function check() {
  if (!typescript) throw new Error("Usage: node receiver_install.mjs host.tgz preview.json version typescript.tgz");
  copyFileSync(archive, path("host.tgz"));
  // npm 10 and 11 print an array of packages, npm 12 an object keyed by package name.
  const plans = Object.values(JSON.parse(readFileSync(preview, "utf8")));
  assert.equal(plans.length, 1, "expected a single npm pack preview");
  const [plan] = plans;
  // A failed `npm pack --json` prints one object too, `{ "error": … }`.
  assert.ok(
    Array.isArray(plan?.files),
    `the preview is not an npm pack file list: ${JSON.stringify(plan).slice(0, 300)}`,
  );
  const actual = run("tar", ["-tzf", "host.tgz"]).stdout.trimEnd().split(/\r?\n/).sort();
  assert.deepEqual(actual, plan.files.map((f) => "package/" + f.path.replaceAll("\\", "/")).sort());
  const integrity =
    "sha512-" +
    createHash("sha512")
      .update(readFileSync(path("host.tgz")))
      .digest("base64");
  assert.equal(integrity, plan.integrity, "tarball digest differs from preview");
  console.log(`${actual.length} files match preview, ${integrity}`);
  assert.equal(plan.name, host);
  assert.equal(plan.version, version, `expected ${host}@${version}, received ${plan.name}@${plan.version}`);

  // The host has no peer requirement. Give it a consumer with one, installed as a copy.
  copyFileSync(typescript, path("typescript.tgz"));
  write("package.json", { private: true });
  mkdirSync(path("peer"));
  write("peer/package.json", {
    name: "sample-peer",
    version: "1.0.0",
    exports: "./index.mjs",
    peerDependencies: { [host]: version },
  });
  write("peer/index.mjs", `export default import.meta.resolve("${host}");`);
  npm("install", "./host.tgz", "./typescript.tgz", "./peer");
  const modules = "node_modules/";
  const pkg = modules + host;
  const lock = read("package-lock.json").packages;
  assert.equal(lock[pkg].integrity, integrity);
  assert.deepEqual(
    Object.keys(lock).filter((p) => p.endsWith(pkg)),
    [pkg],
  );
  for (const name of [host, "sample-peer", "typescript"]) {
    const dir = path(modules + name);
    assert.equal(real(dir), dir, `linked install: ${dir}`);
  }
  const manifest = read(pkg + "/package.json");
  assert.equal(manifest.version, version);
  const entry = path(pkg + "/" + manifest.exports["."].import);
  assert.equal(real(entry), entry);
  write(
    "root.mjs",
    `
    import assert from "node:assert/strict";
    import { fileURLToPath } from "node:url";
    import peer from "sample-peer";
    import { describe } from "${host}";
    assert.equal(peer, import.meta.resolve("${host}"));
    assert.equal(typeof describe, "function");
    console.log(fileURLToPath(peer));
  `,
  );
  assert.equal(run(process.execPath, ["root.mjs"]).stdout.trim(), entry);
  console.log(`${host}@${version} root and peer resolve one host: ${entry}`);

  const types = manifest.exports["."].types;
  assert.ok(types, "missing exports[.].types");
  assert.ok(actual.includes("package/" + types.replace(/^\.\//, "")), `missing declaration ${types}`);
  write("use.mts", `import { describe } from "${host}"; const ok: boolean = describe("").ok;`);
  write("tsconfig.json", { compilerOptions: { strict: true, noEmit: true, module: "NodeNext", types: [] } });
  assert.ok(existsSync(path("node_modules/typescript/bin/tsc")), `${typescript} has no bin/tsc`);
  const files = run(process.execPath, ["node_modules/typescript/bin/tsc", "-p", ".", "--listFiles"]).stdout;
  assert.ok(files.split(/\r?\n/).includes(path(pkg + "/" + types).replaceAll("\\", "/")), `unresolved ${types}`);
  console.log(`TypeScript ${lock["node_modules/typescript"].version} strict consumer passed`);

  assert.ok(manifest.bin?.archlang, "missing bin.archlang");
  const executable = "package/" + manifest.bin.archlang.replace(/^\.\//, "");
  assert.ok(actual.includes(executable), `missing executable ${manifest.bin.archlang}, named by bin.archlang`);
  const bin = windows ? ".\\node_modules\\.bin\\archlang.cmd" : "./node_modules/.bin/archlang";
  const target = real(path(pkg + "/" + manifest.bin.archlang));
  assert.ok(target.startsWith(path(pkg) + sep));
  if (!windows) assert.equal(real(path(bin)), target);
  assert.equal(run(bin, ["--version"]).stdout.trim(), version);
  const source = 'plan "Receiver" { units mm room id=shop at (0,0) size 4000x3000 label "Workshop" }';
  write("shop.arch", source);
  const describe = (file, input) => JSON.parse(run(bin, ["describe", file, "--json"], input).stdout);
  assert.equal(describe("shop.arch").rooms[0].area_m2, 12);
  assert.equal(describe("-", source.replace("4000", "5000")).rooms[0].area_m2, 15);
  const bad = run(bin, ["compile", "-", "-o", "-"], 'plan "Bad" { bogus }', 2);
  assert.match(bad.stderr, /E_PARSE/);
  assert.equal(describe(pkg + "/examples/studio.arch").rooms.length, 4);
  console.log("archlang file 12 m², stdin 15 m², invalid E_PARSE exit 2, studio.arch 4 rooms");

  npm("uninstall", host, "sample-peer", "typescript");
  assert.deepEqual(Object.keys(read("package-lock.json").packages).filter(Boolean), []);
  for (const dir of [modules, modules + ".bin", modules + "@chanmeng666"]) {
    const allowed = dir === modules ? [".package-lock.json", ".bin", "@chanmeng666"] : [];
    if (existsSync(path(dir)))
      assert.deepEqual(
        readdirSync(path(dir)).filter((x) => !allowed.includes(x)),
        [],
      );
  }
  run(
    process.execPath,
    ["--input-type=module"],
    `
    import assert from "node:assert/strict";
    assert.throws(() => import.meta.resolve("${host}"), { code: "ERR_MODULE_NOT_FOUND" });
  `,
  );
  console.log("uninstalled: no packages, shims or resolvable host");
}

try {
  check();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
