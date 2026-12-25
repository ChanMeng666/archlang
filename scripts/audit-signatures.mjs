#!/usr/bin/env node
/**
 * nightly.yml: `npm audit signatures`, with exactly one error expected.
 *
 * The workspaces depend on the root package, so npm also looks up the root's own version on the
 * registry. Between a version bump and its publish that version is not there and npm stops with
 * ETARGET (#766, #776). That one case is expected: the error is ETARGET, it names the root package at
 * the root's own version, and the registry's version list, read here, does not have that version. Any
 * other package or version, any other error, and a version list that cannot be read stay red.
 *
 * npm stops at the first such error, before it has judged the other packages, so passing it over would
 * hide a bad signature elsewhere. The audit therefore runs again with the root's `package.json` naming
 * its newest published version, and that second run's exit code is the verdict. The file is put back.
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

/** The published versions in `npm view <pkg> versions --json`'s reply, or null when it cannot be read. */
function publishedVersions({ status, stdout }) {
  if (status !== 0) return null;
  try {
    const list = [JSON.parse(stdout)].flat();
    return list.length > 0 && list.every((v) => typeof v === "string") ? list : null;
  } catch {
    return null;
  }
}

/** Run the audit in `root`; `run(args)` runs npm there and returns `{ status, stdout, stderr }`. */
export function auditSignatures({ root, run, log }) {
  const audit = () => {
    const r = run(["audit", "signatures"]);
    const output = `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ? `${r.error.message}\n` : ""}`;
    log(output.trimEnd());
    return { exit: r.status ?? 1, output };
  };
  const first = audit();
  if (first.exit === 0) return 0;

  const file = join(root, "package.json");
  const text = readFileSync(file, "utf8");
  const pkg = JSON.parse(text);
  const own = `${pkg.name}@${pkg.version}`;
  if (!isMissingVersion(first.output, pkg.name, pkg.version)) return first.exit;
  const versions = publishedVersions(run(["view", pkg.name, "versions", "--json"]));
  if (versions === null) {
    log(`audit-signatures: cannot read ${pkg.name}'s versions on npm, so the error above stands.`);
    return first.exit;
  }
  if (versions.includes(pkg.version)) {
    log(`audit-signatures: ${own} is on npm, so the error above stands.`);
    return first.exit;
  }

  const newest = versions.at(-1);
  log(
    `audit-signatures: EXPECTED: ${own} is this repository's own version and is not on npm yet, so the ETARGET ` +
      `above does not count. npm stopped there; auditing every package again with the root at ${newest}:`,
  );
  try {
    writeFileSync(file, `${JSON.stringify({ ...pkg, version: newest }, null, 2)}\n`);
    return audit().exit;
  } finally {
    writeFileSync(file, text);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Ubuntu runs this. On Windows, where npm needs a shell, the spawn fails, which reads as red.
  const run = (args) => spawnSync("npm", args, { cwd: ROOT, encoding: "utf8" });
  process.exitCode = auditSignatures({ root: ROOT, run, log: (s) => console.log(s) });
}
