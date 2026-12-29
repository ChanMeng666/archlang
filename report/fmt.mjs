import { count } from "./count.mjs";
// Run from the checkout root after npm run build. No files are rewritten.
import { spawnSync } from "node:child_process";
import { compile, format } from "../dist/index.js";

const cases = {
  F1: 'plan "P" { let a=1 let b=2 + # B\n3 }',
  F2: 'plan "P" { let a=1 north up # N\n}',
  F3: 'plan "P" {} # end',
  F4: 'plan "P" { wall w thickness 100 { (0,0)\n\n(3000,0) } }',
  F5: 'plan "P" { # note\r \r\n}',
};

function fmt(input) {
  const p = spawnSync(process.execPath, ["dist/cli.js", "fmt", "-", "--json"], { input, encoding: "utf8" });
  if (p.status !== 0) throw new Error(p.stderr + p.stdout);
  return JSON.parse(p.stdout);
}

for (const [id, input] of Object.entries(cases)) {
  const first = fmt(input);
  const second = fmt(first.formatted);
  if (compile(input).errors.length || !first.parsed || !second.parsed) throw new Error(id);
  const firstText = first.formatted;
  const moved = {
    F1: firstText.includes("let a = 1  # B"),
    F2: firstText.includes("let a = 1  # N"),
    F3: firstText.indexOf("# end") < firstText.indexOf("}"),
    F4: !/\(0, 0\)\n\n/.test(firstText),
    F5: second.changed,
  };
  count(input, moved[id]);
  console.log(
    id,
    JSON.stringify({
      input,
      first: first.formatted,
      second: second.formatted,
      changedAgain: second.changed,
      libraryFixed: format(format(input)) === format(input),
    }),
  );
}
