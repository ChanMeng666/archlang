// All inputs share one output directory. The Markdown basename also
// determines the prefix of every image written by the CLI for that file.
import { readFileSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";

const claimed = new Map();
const jobs = [];
// The shell checks both inputs and out-dir for CR/LF before sending names.
for (const file of readFileSync(0, "utf8").split("\n")) {
  if (!file) continue;
  const source = realpathSync.native(file);
  const target = join(process.env.INPUT_OUT_DIR, basename(file, ".md") + ".out.md");
  const key = target.normalize("NFC").toLowerCase();
  const first = claimed.get(key);
  if (first) {
    if (first.source === source) continue;
    const message = `${first.file} and ${file} would both write ${target}. Rename one file or leave out-dir empty.`;
    console.error(`::error::arch-render: ${message.replaceAll("%", "%25")}`);
    process.exit(1);
  }
  claimed.set(key, { file, source });
  jobs.push(file, target);
}
process.stdout.write(jobs.join("\n"));
