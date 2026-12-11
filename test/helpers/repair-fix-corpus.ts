import { readdirSync } from "node:fs";
import { sha256 } from "./digest.js";
import type { CliRun } from "./cli.js";

/** Hash the real streams and exit codes, in the same order on the baseline and current CLI. */
export async function authoringDigest(
  cmd: "repair" | "fix",
  run: (args: string[]) => Promise<CliRun>,
): Promise<string> {
  const rows: string[] = [];
  for (const file of readdirSync("examples")
    .filter((f) => f.endsWith(".arch"))
    .sort()) {
    const args = [cmd, `examples/${file}`];
    if (cmd === "fix") args.push("--dry-run");
    const human = await run(args);
    const json = await run([...args, "--json"]);
    const report = JSON.parse(json.stdout);
    // Project away exactly the additive zero-fix explanation. All bytes on a
    // productive fix, and on every repair of this corpus, enter the digest verbatim.
    if (cmd === "fix" && report.applied.length === 0 && report.unfixedWarnings) {
      const { unfixedWarnings, ...legacy } = report;
      for (const w of unfixedWarnings) {
        const line = `  [${w.code}] ${w.file ? w.file + ": " : ""}${w.message} — ${w.reason}\n`;
        if (!human.stderr.includes(line)) throw new Error(`${file}: missing warning explanation ${line}`);
        human.stderr = human.stderr.replace(line, "");
      }
      if (json.stdout !== JSON.stringify(report, null, 2) + "\n") throw new Error(`${file}: unexpected JSON format`);
      json.stdout = JSON.stringify(legacy, null, 2) + "\n";
    }
    for (const r of [human, json]) rows.push(JSON.stringify([file, r.status, r.stdout, r.stderr]));
  }
  return sha256(rows.join(""));
}
