// The repository's own hand-written plans: every tracked .arch file and every fenced example.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const ls = (p) => execFileSync("git", ["ls-files", "-z", p], { encoding: "utf8" }).split("\0").filter(Boolean);
for (const f of ls("*.arch")) console.log(JSON.stringify({ id: f, group: "file", file: f, src: readFileSync(f, "utf8") }));
for (const f of ls("docs/*.md"))
  [...readFileSync(f, "utf8").matchAll(/^```arch[^\n]*\n([\s\S]*?)^```/gm)].forEach((m, i) =>
    console.log(JSON.stringify({ id: `${f}#${i}`, group: "doc", file: f, src: m[1] })));
