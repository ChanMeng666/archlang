// Print CLI commands and selected results. All variants go via stdin.
// This also works when the checkout is read-only after the build.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { definition, renameOutcome } from "../dist/index.js";

function cli(args, input) {
  console.log("$ node dist/cli.js " + args.join(" "));
  const result = spawnSync(process.execPath, ["dist/cli.js", ...args], { input, encoding: "utf8" });
  if (result.error) throw result.error;
  if (![0, 2].includes(result.status)) throw Error(result.stderr);
  if (result.status === 2) console.log("exit 2");
  return JSON.parse(result.stdout);
}
const show = (v) => console.log(JSON.stringify(v));
const names = ["open", "short", "clear", "dependency", "count", "rename", "net"];
const selected = process.argv[2];
if (selected && !names.includes(selected)) throw Error("Choose " + names.join(", "));
for (const name of selected ? [selected] : names) {
  const file = "report/cases/" + name + ".arch";
  const text = readFileSync(file, "utf8");
  console.log("\n" + file + "\n" + text);
  const errors = (input) =>
    show(
      cli(["compile", input ? "-" : file, "--json"], input).diagnostics.map(({ code, message }) => ({ code, message })),
    );
  const describe = (src, facts) =>
    cli(["describe", src ? "-" : file, "--json", ...(facts ? ["--facts", facts] : [])], src);
  const diff = (src) => cli(["diff", file, "-", "--json"], src);
  const plan = (src) => cli(["compile", src ? "-" : file, "--format", "json", "-o", "-"], src);
  if (name === "open") {
    errors();
    const other = text.replaceAll(".3", ".1");
    show(describe(other, "walls").walls[1]);
    const window = other.replace("\n}", "\n window on a.top at 450 from end width 800\n}");
    errors(window);
    errors(window.replace(" width 2800.1", ""));
    errors(text.replace("0,6000", "0,0"));
  }
  if (name === "short") {
    errors();
    errors(text.replace("thickness 100.1", "thickness 100"));
  }
  if (name === "clear") {
    errors();
    show(describe(text.replace("clear 200x2500", "size 500x3000")).rooms[0]);
  }
  if (name === "count") {
    const newText = text.replace("id=a", "id=exterior");
    show(describe(newText, "walls").walls);
    show(diff(newText).walls);
    show(diff(text).walls);
  }
  if (name === "rename") {
    const use = text.indexOf("center.top");
    console.log('definition(source, use), renameOutcome(source, use, "z")');
    show(definition(text, use));
    show(renameOutcome(text, use, "z"));
    const after = text.replace("id=center", "id=z").replace("center.top", "z.top");
    show([plan().openings[0], plan(after).openings[0]]);
    show(renameOutcome(after, after.indexOf("z.top"), "center"));
    show(renameOutcome(text.replace("at center width", "at 800 from end width"), use, "z"));
    const end = text.replace("at center width", "at 800 from end width").replaceAll("center", "end");
    show(renameOutcome(end, end.indexOf("end.top"), "z"));
  }
  if (name === "dependency" || name === "net") {
    const target = name === "net" ? "a" : "exterior";
    const width = name === "net" ? 5000 : 3400;
    const after = text.replace("3000x", width + "x");
    const hash = createHash("sha256").update(text).digest("hex");
    const lock = name === "net" ? ["--lock", "b"] : [];
    const before = describe(undefined, "depends");
    show(before.depends.elements.find((r) => r.id === "b"));
    show([before.rooms[1], describe(after).rooms[1]]);
    const edited = cli([
      "edit",
      file,
      "--room",
      target,
      "--old",
      "3000",
      "--set",
      "size.w=" + width,
      "--expected-hash",
      hash,
      ...lock,
      "--json",
    ]);
    show({
      ok: edited.ok,
      exactSource: edited.source === after,
      locks: edited.locks,
      b: edited.impact?.changed.find((c) => c.id === "b"),
    });
    const impact = cli(["impact", "-", "--against", file, ...lock, "--json"], after);
    show({ changed: impact.changed, held: impact.held, totals: impact.totals });
    show(diff(after).rooms);
    if (name === "dependency") {
      const control = text.replace("id=exterior", "id=a").replace("right-of exterior", "right-of a");
      show(describe(control, "depends").depends.elements.find((r) => r.id === "b"));
    }
  }
}
