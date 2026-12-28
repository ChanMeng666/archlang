// Manual only. Install each exact npm release outside the checkout. The copied editor host
// and the API below load the same package, even when this checkout has a build of its own.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { planToGeoJson } from "../plan-to-geojson/plan_to_geojson.mjs";
import { compare, entryRule, estimate, hobGate, integrity, versions } from "./receive.mjs";

const pkg = "@chanmeng666/archlang";

export function observe(api, runRevision, source) {
  const hobCodes = api.ERROR_CODES.filter((code) => code.startsWith("W_HOB_"));
  let furniture = null;
  function lint(text) {
    const { diagnostics, coverage } = api.lintWithCoverage(text);
    furniture = coverage?.families.find((f) => f.family === "furniture") ?? null;
    return diagnostics;
  }
  const { compile, drawing, check } = runRevision(1, source, { compile: api.compile, lint });
  if (!drawing.drawn) throw new Error("Kitchen did not compile");
  const { json: plan, pages, dropped, droppedKeeps, diagnostics } = api.planToJson(source);
  if (!plan || pages?.length || dropped?.length || droppedKeeps || diagnostics.length)
    throw new Error("Expected a single Plan JSON document without export diagnostics or reported losses");
  return {
    hobCodes,
    row: {
      source,
      compile,
      drawn: drawing.drawn,
      check,
      furniture,
      hob: hobGate(hobCodes, check, furniture, plan),
      plan,
      geo: planToGeoJson(plan),
      estimate: estimate(plan),
      entry: entryRule(plan),
    },
  };
}

async function install(version) {
  const cwd = mkdtempSync(join(tmpdir(), "archlang-receiver-"));
  try {
    return await captureRelease(version, cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

async function captureRelease(version, cwd) {
  writeFileSync(join(cwd, "package.json"), '{"private":true}\n');
  execFileSync(
    "npm",
    [
      "install",
      `${pkg}@${version}`,
      "--prefix=.",
      "--save-exact",
      "--ignore-scripts",
      "--omit=optional",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org",
    ],
    { cwd, timeout: 90000 },
  );
  const folder = join(cwd, "node_modules", pkg);
  const meta = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(cwd, "package-lock.json"), "utf8")).packages[`node_modules/${pkg}`];
  if (
    meta.name !== pkg ||
    meta.version !== version ||
    lock.version !== version ||
    new URL(lock.resolved).origin !== "https://registry.npmjs.org" ||
    lock.integrity !== integrity[version]
  )
    throw new Error(`Wrong install for ${pkg}@${version}`);
  const api = await import(pathToFileURL(join(folder, meta.exports["."].import)).href);
  const host = join(cwd, "host.mjs");
  copyFileSync(new URL("../editor-host/host.mjs", import.meta.url), host);
  const { runRevision } = await import(pathToFileURL(host).href);
  const capture = (name) => observe(api, runRevision, readFileSync(new URL(name, import.meta.url), "utf8"));
  const { hobCodes, row } = capture("without.arch");
  return {
    origin: "npm",
    package: pkg,
    version,
    integrity: lock.integrity,
    hobCodes,
    without: row,
    with: capture("with.arch").row,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3 || process.argv[2] !== "--from-npm")
    throw new Error("Usage: node tools/receiver/record.mjs --from-npm");
  const records = [];
  for (const version of versions) records.push(await install(version));
  compare(...records);
  for (const record of records) {
    const out = new URL(`records/npm-${record.version}.json`, import.meta.url);
    writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
    console.log(fileURLToPath(out));
  }
}
