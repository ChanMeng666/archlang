// Minimal witnesses. Run from the checkout after npm run build.
import { applyFixes, compile, describe, lint, suggestTopology } from "../dist/index.js";
import { spawnSync } from "node:child_process";
const check = (s) => [...compile(s).diagnostics, ...lint(s)];
const errors = (s) =>
  check(s)
    .filter((d) => d.severity === "error")
    .map((d) => d.code);
const plan = (body) => 'plan "P" {\n' + body + "\n}";
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
const height = (h) => wall.replace("200 {", "200 height " + h + " {");
const door = "door on w at 4200 width 800";
const room = "room at (0,0) size 4000x3000";
const fixes = (s) =>
  check(s)
    .flatMap((d) => d.fixes ?? [])
    .filter((f) => f.applicability === "machine-applicable");
const cli = (s, args) => {
  const r = spawnSync(process.execPath, ["dist/cli.js", ...args.split(" ")], { input: s, encoding: "utf8" });
  return { status: r.status, ...JSON.parse(r.stdout) };
};
function compare(name, body) {
  const s = plan(body);
  console.log(name, s, errors(s));
  const fs = fixes(s);
  for (const f of fs) {
    const out = applyFixes(s, [f]).output;
    console.log(f.title, "=>", out, errors(out));
  }
  for (const order of [fs, fs.slice().reverse()]) {
    const { output, skipped } = applyFixes(s, order);
    console.log(
      "batch",
      output,
      errors(output),
      skipped.map((x) => x.reason),
    );
  }
  const { status, ok, passes, unresolved, diff } = cli(s, "fix - --dry-run --json");
  console.log({ status, ok, passes, unresolved, diff });
}
compare("F1 tall", height(4000) + "\n" + door + " head 3500");
compare("F1 low", height(1800) + "\n" + door);
compare("F2", wall.replace("(4000,0)", "arc (4000,0) radius 500") + "\ndoor sliding on w at 50% width 800");
compare("F3", room + "\ndim (0,0)->(4000,0) # keep\noffset 500");
for (const line of [
  "height # keep\n0",
  wall + "\nwindow on w at 2000 width 900 head # keep\n4500",
  wall + "\ndoor on w at # keep\n5100 width 900",
  wall + "\ndoor pocket on w at 3150 width 800 slide # keep\nright",
]) {
  const s = plan(line);
  console.log(
    "F3",
    s,
    fixes(s).map((f) => f.title),
    applyFixes(s, fixes(s)).output,
  );
}
for (const [name, host] of [
  ["S1", height(1900)],
  ["S2", wall.replace("id=w", "id=partition") + "\nwall partition thickness 100 { (0,3000) (4000,3000) }"],
]) {
  const s = plan(host + "\n" + room + " uses bedroom");
  console.log(name, s, errors(s));
  for (const item of suggestTopology(s))
    for (const c of item.candidates) {
      const out = s.slice(0, -1) + c.insertText + "\n}";
      console.log(item.code, c.insertText, errors(out));
    }
}
compare("Tie", wall + "\ndoor sliding on w at 50% width 900 hinge left swing in");
for (const grid of ["", "grid 50\n"]) {
  const s = plan(
    grid +
      "wall exterior thickness 200 { (0,0) (4000,0) }\ndoor at (2000,0) width 1000 hinge left swing in\nfurniture table at (1100,600) size 500x500",
  );
  const r = cli(s, "repair - --json");
  const human = spawnSync(process.execPath, ["dist/cli.js", "repair", "-"], { input: s, encoding: "utf8" });
  console.log(
    "R1",
    s,
    lint(s).map((d) => d.message),
    r.changed,
    r.unresolved,
    human.stderr,
    lint(r.source).map((d) => d.code),
  );
}
compare("F4", room + ' label "Foyer"column at (5000,0) size 200x200');
compare("F5", "height 0.0000001\ndoor at (0,0) width 800 head 1");
compare("U1", "room id=a at (0,0) size 4000x3000 uses bedrom\nroom id=a at (4000,0) size 4000x3000");
const together = plan(wall + "\n" + room + " uses bedroom");
const picks = suggestTopology(together).map((s) => s.candidates[0].insertText);
for (const order of [picks, picks.slice().reverse()]) {
  const out = together.slice(0, -1) + order.join("\n") + "\n}";
  console.log(
    "U2",
    out,
    lint(out).map((d) => d.code),
  );
}

const suite = plan(`room id=a at (0,0) size 1500x3000
room id=b at (1500,0) size 4500x3000 uses bedroom
room id=c at (0,3000) size 6000x3000 uses bath
wall id=e exterior thickness 200 { (0,0) (1500,0) }
wall id=v partition thickness 100 { (1500,0) (1500,3000) }
wall id=h partition thickness 100 { (0,3000) (6000,3000) }
door on e at 750 width 800
door on v at 1500 width 800
door on h at 5200 width 800`);
const bath = suggestTopology(suite).find((q) => q.code === "W_BATH_VIA_BEDROOM");
console.log("S3", suite, bath);
for (const door of [bath.candidates[0].insertText, "door on h at 750 width 900"]) {
  const out = suite.slice(0, -1) + door + "\n}";
  console.log(
    door,
    errors(out),
    describe(out).doors.at(-1),
    lint(out).map((d) => d.code),
  );
}
const two = plan(
  "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor on exterior at 2000 width 900",
);
const hint = suggestTopology(two)[0];
console.log(
  "U3",
  two,
  lint(two).map((d) => d.code),
  hint,
  lint(two.slice(0, -1) + hint.candidates[0].insertText + "\n}").map((d) => d.code),
);
