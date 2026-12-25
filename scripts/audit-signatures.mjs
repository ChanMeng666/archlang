#!/usr/bin/env node
/**
 * nightly.yml: `npm audit signatures`, with exactly one error expected.
 *
 * The workspaces depend on the root package, so npm also looks up the root's own version on the
 * registry. Between a version bump and its publish that version is not there and npm stops with
 * ETARGET (#766, #776). That one case is expected: the error is ETARGET, it names the root package at
 * the root's own version, and the registry, read here, never had that version: it is neither in the
 * version list nor in the publish dates, which keep a version that was taken down. Any other package or
 * version, any other error, and a registry reply that cannot be read stay red.
 *
 * npm stops at the first such error, before it has judged the other packages, so passing it over would
 * hide a bad signature elsewhere. The audit therefore runs again with the root's `package.json` naming
 * its newest published version, and that second run's exit code is the verdict. The file is put back,
 * except when the process is killed during that run.
 *
 *   node scripts/audit-signatures.mjs      # exit: npm's own code, or the second run's
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

/** Whether npm's output is one ETARGET, for exactly `name@version`. */
export function isMissingVersion(output, name, version) {
  const lines = output.split(/\r?\n/);
  const codes = lines.filter((l) => /^npm (?:error|ERR!) code /.test(l)).map((l) => l.split(" ").at(-1));
  const missing = lines.flatMap((l) => {
    const at = l.indexOf("No matching version found for ");
    return at === -1 ? [] : [l.slice(at + "No matching version found for ".length).trimEnd()];
  });
  return codes.length === 1 && codes[0] === "ETARGET" && missing.length === 1 && missing[0] === `${name}@${version}.`;
}

/** The JSON an `npm view … --json` printed, or null when there is none. */
function viewed({ status, stdout }) {
  if (status !== 0) return null;
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

/**
 * Run the audit in `root`; `run(args)` runs npm there and returns `{ status, stdout, stderr }`. The run that
 * gives the verdict is logged first, since the nightly issue quotes only the start of the log.
 */
export function auditSignatures({ root, run, log }) {
  const audit = () => {
    const r = run(["audit", "signatures"]);
    const output = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `${r.error.message}\n` : ""}`;
    return { exit: r.status ?? 1, output };
  };
  const first = audit();
  const stands = (why) => {
    log(first.output.trimEnd());
    if (why) log(`audit-signatures: ${why}, so the error above stands.`);
    return first.exit;
  };
  if (first.exit === 0) return stands();

  const file = join(root, "package.json");
  const text = readFileSync(file, "utf8");
  const pkg = JSON.parse(text);
  const own = `${pkg.name}@${pkg.version}`;
  if (!isMissingVersion(first.output, pkg.name, pkg.version)) return stands();

  // npm 12 wraps what it prints in an array of one, 12.0 the version list too; npm 10 and 11 do not.
  const versions = [viewed(run(["view", pkg.name, "versions", "--json"]))].flat(2);
  const newest = versions.at(-1);
  if (!versions.every((v) => typeof v === "string") || !newest)
    return stands(`cannot read ${pkg.name}'s versions on npm`);
  if (versions.includes(pkg.version)) return stands(`${own} is on npm`);
  // A version taken down after its publish leaves `versions` but keeps its date in `time`.
  const [time] = [viewed(run(["view", pkg.name, "time", "--json"]))].flat();
  if (!time || !Object.hasOwn(time, newest)) return stands(`cannot read ${pkg.name}'s publish dates on npm`);
  if (Object.hasOwn(time, pkg.version)) return stands(`${own} was published and then taken down`);

  let second;
  try {
    writeFileSync(file, `${JSON.stringify({ ...pkg, version: newest }, null, 2)}\n`);
    second = audit();
  } finally {
    writeFileSync(file, text);
  }
  log(`audit-signatures: second audit, with the root at ${newest}, because ${own} is not on npm yet:`);
  log(second.output.trimEnd());
  log(
    `audit-signatures: EXPECTED: ${own} is this repository's own version and was never on npm, so the ETARGET ` +
      "that stopped the first run does not count:",
  );
  log(first.output.trimEnd());
  return second.exit;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Ubuntu runs this. On Windows, where npm needs a shell, the spawn fails, which reads as red.
  // So does a run that times out: it has no exit code.
  const run = (args) => spawnSync("npm", args, { cwd: ROOT, encoding: "utf8", timeout: 300_000 });
  process.exitCode = auditSignatures({ root: ROOT, run, log: (s) => console.log(s) });
}
