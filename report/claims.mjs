// Run the reviewed snippets only at the audited revision, in disposable folders.
import { read, scan, pages } from "./docs.mjs";
import { cli } from "./cli.mjs";
import { isolated } from "./temporary.mjs";
import { spawnSync, execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { compile, describe, lint } from "../dist/index.js";
import { renderSaysNo } from "../scripts/says-no.ts";
import { renderLesson } from "../scripts/repair-lesson.ts";
import { headingIds } from "../docs-site/link-rewrite.mjs";
import { decodePlanHash } from "../src/cli/share-codec.mjs";
execFileSync("git", ["diff", "--exit-code", "10a7d3bc9", "--", "docs", "README.md", "spec.llm.md"], {
  stdio: "ignore",
});
const blocks = new Map([...scan()].filter((x) => x.kind === "block").map((x) => [x.file + ":" + x.line, x.body]));
const at = (file) => (line) => {
  const s = blocks.get(file + ":" + line);
  if (!s) throw Error(file + " " + line);
  return s;
};
let checks = 0,
  failed = 0;
function test(label, value, want = true) {
  checks++;
  if (!isDeepStrictEqual(value, want)) {
    console.log("review", label, JSON.stringify({ value, want }).slice(0, 350));
    failed++;
  }
}
const log = (s) =>
  lint(s)
    .map((d) => d.code)
    .sort();
const news = at("docs/whats-new.md");
const csv = await cli(["takeoff", "-", "--format", "csv", "--waste", "10"], news(161));
test("takeoff", csv.out.trim(), news(80));
const hob = news(749);
test("hob", log(hob), ["W_HOB_NO_LANDING"]);
test("counters", log(hob.slice(0, -1) + news(765) + "\n}"), []);
const levels = news(216);
test("stacked", log(levels), ["W_HABITABLE_NO_WINDOW", "W_STAIR_NO_LANDING", "W_STAIR_NO_VOID"]);
const moved = levels.replace("at (200,200) size 1000x2400 dir down", "at (3000,200) size 1000x2400 dir down");
test(
  "stack keep",
  compile(moved).diagnostics.some((d) => d.code === "W_KEEP_VIOLATED"),
);
test("stack lint", log(moved).includes("W_SHAFT_FOOTPRINT_MISMATCH"));
test(
  "renamed stair",
  log(moved.replace(/keep stacked.*\n/, "").replace("id=core at (3000", "id=cor at (3000")).filter(
    (c) => c === "W_STAIR_UNMATCHED",
  ).length,
  2,
);
test("sheet", compile(news(501)).svg.includes("10,4 m² netto"));
const analysis = at("docs/analysis.md");
const studio = read("examples/studio.arch");
function subset(path, a, b) {
  if (path === "caption") {
    for (const part of b.split(/, |…/).filter(Boolean)) test("caption", a.includes(part));
    return;
  }
  if (Array.isArray(b) && b[0] && typeof b[0] === "object") {
    for (const row of b) {
      const key = ["id", "roomId", "fromRoomId"].find((k) => k in row);
      subset(
        path + " " + row[key],
        a?.find((r) => r[key] === row[key]),
        row,
      );
    }
  } else if (b && typeof b === "object" && !Array.isArray(b)) {
    for (const [k, value] of Object.entries(b)) if (k !== "…") subset(path ? path + "." + k : k, a?.[k], value);
  } else test(path, a, b);
}
subset("", describe(studio), JSON.parse(analysis(31)));
subset("", describe(studio), JSON.parse("{" + analysis(366) + "}"));
const rec = at("docs/recognition-to-plan-json.md");
const converted = await cli(["compile", "--from-json", "-", "-o", "-"], rec(59));
test(
  "recognized",
  converted.err
    .split("\n")
    .filter((s) => s.startsWith("warning["))
    .join("\n"),
  rec(82),
);
const rl = await cli(["lint", "-"], rec(89));
test("recognized lint", (rl.out + rl.err).includes(rec(103)));
const eg = await cli(["describe", "examples/two-storey.arch", "--facts", "egress", "--json", "--select", "egress"]);
const pkg = import.meta.resolve("@chanmeng666/archlang");
function run(body, input = "", args = []) {
  writeFileSync("case.mjs", body.replaceAll('"@chanmeng666/archlang"', JSON.stringify(pkg)));
  return spawnSync(process.execPath, ["case.mjs", ...args], { input, encoding: "utf8", timeout: 12000 });
}
const root = at("README.md");
await isolated(async () => {
  test("window", run(root(190)).stdout.trim(), "light 1200 mm\n1000 pass\n1400 reject");
  test("desk", run(root(228)).stdout.trim(), "desk.svg\nwider.svg\nE_PARSE\nplain.svg");
  for (const [file, x] of [
    ["desk", 2000],
    ["wider", 2200],
  ]) {
    const shape = read(file + ".svg").match(/<[^>]*#1565c0[^>]*>/)?.[0];
    test(file, shape?.includes(x + ",1500") || shape?.includes(x + " 1500"));
  }
  test("plain", read("plain.svg").includes("#1565c0"), false);
  const bad = run(root(228).replace("wide 1400", "wide 0"));
  test("bad width", bad.status === 1 && bad.stderr.includes("DESKPAD_SIZE"));
  writeFileSync("scan.json", rec(59));
  test("recognized source", run(rec(42), "", ["scan.json"]).stdout.trim(), rec(89));
  const route = JSON.parse(run(analysis(2290), eg.out).stdout);
  test(
    "egress",
    route.shortest_route.map((r) => r.via),
    ["d_bed2", "stair", "front"],
  );
  const setup =
    "const source=" + JSON.stringify(studio) + ",src=source,before=source,after=source,raw='{\"rooms\":4}';\n";
  for (const [doc, line] of [
    ["analysis", 3652],
    ["axonometric", 147],
    ["intent", 530],
    ["language-reference", 6106],
  ]) {
    const r = run(setup + at("docs/" + doc + ".md")(line).replace(", type PlanDiff", ""));
    test(doc, r.status, 0);
  }
});
const changelog = new Set(headingIds(read("CHANGELOG.md")).map((h) => h.gh));
let shares = 0,
  anchors = 0;
const hashes = new Set();
for (const file of pages) {
  const md = read(file);
  for (const [, hash] of md.matchAll(/https:\/\/playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)/g)) {
    shares++;
    hashes.add(hash);
    const source = decodePlanHash(hash);
    const errors = compile(source, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    test(
      file + " share " + shares,
      errors.map((d) => d.code),
      [],
    );
  }
  for (const [, id] of md.matchAll(/\/blob\/main\/CHANGELOG\.md#([\w-]+)/g)) {
    anchors++;
    test(id, changelog.has(id));
  }
}
console.log({ shares, unique: hashes.size, anchors, checks, failed });
const says = read("docs/says-no.md");
const lesson = read("docs/repair-a-room.md");
const result = await renderSaysNo(says);
test("says-no", result.text === says);
test("lesson", (await renderLesson(lesson)) === lesson);
console.log({ demos: result.demos.length, checks, failed });
if (failed) process.exitCode = 1;
