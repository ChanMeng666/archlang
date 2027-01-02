/** Hard keeps, sheet fit and the bytes written by fix and transform. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { STEPS_PER_CHARACTER } from "../src/publish-fixes.js";
import { runArch } from "./helpers/cli.js";
import { mkTmp } from "./helpers/tmp.js";

let cwd: string;
let file: string;
beforeEach(() => {
  cwd = mkTmp("arch-rewrite-");
  file = join(cwd, "p.arch");
});

async function json(args: string[], status = 0, input?: string) {
  const r = await runArch([...args, "--json"], { cwd, input });
  expect(r.status, r.stderr).toBe(status);
  return JSON.parse(r.stdout);
}

const doors = `plan "P" {
  wall id=w partition thickness 100 { (0,0) (5000,0) }
  door id=a at (1000,200) width 800 wall w
  door id=b at (3000,200) width 800 wall w
  keep offset a from w 200
  keep offset b from w 0
}
`;
const holds = async () => (await json(["describe", file])).keeps.map((k: { holds: boolean }) => k.holds);

it("fix cannot pay for one broken hard keep by healing the other", async () => {
  writeFileSync(file, doors);
  expect(await holds()).toEqual([true, false]);
  const report = await json(["fix", file, "--backup"]);
  expect(report).toMatchObject({ wrote: false, applied: [], stopReason: expect.stringContaining("hard keep") });
  expect(readFileSync(file)).toEqual(Buffer.from(doors));
  expect(existsSync(file + ".bak")).toBe(false);
  expect((await json(["fix", file, "--force"])).wrote).toBe(true);
  expect(readFileSync(file)).toEqual(
    Buffer.from(
      doors
        .replace("at (1000,200) width 800 wall w", "on w at 20% width 800")
        .replace("at (3000,200) width 800 wall w", "on w at 60% width 800"),
    ),
  );
  expect(await holds()).toEqual([false, true]);
});

it("fix checks both iterations of one keep at the same span", async () => {
  const src = doors.replace(
    "  keep offset a from w 200\n  keep offset b from w 0",
    "  for i in 0..2 { keep offset a from w i * 200 }",
  );
  writeFileSync(file, src);
  expect(await holds()).toEqual([false, true]);
  expect((await json(["fix", file])).stopReason).toContain("hard keep");
  expect(readFileSync(file)).toEqual(Buffer.from(src));
  expect((await json(["fix", file, "--force"])).wrote).toBe(true);
  expect(await holds()).toEqual([true, false]);
});

it("fix allows a soft failure and a shifted, already broken hard keep", async () => {
  const src = doors.replace("from w 200", "from w 200 soft").replace("from w 0", "from w 100");
  writeFileSync(file, src);
  expect(await holds()).toEqual([true, false]);
  expect((await json(["fix", file])).wrote).toBe(true);
  expect(readFileSync(file, "utf8")).toContain("door id=b on w at 60% width 800");
  expect(await holds()).toEqual([false, false]);
});

it("fix checks a hard keep even when earlier warnings fill the report", async () => {
  const src = doors.replace("keep offset a", "for i in 0..500 { keep offset b from w 100 }\n  keep offset a");
  writeFileSync(file, src);
  expect((await json(["fix", file])).stopReason).toContain("hard keep");
  expect(readFileSync(file)).toEqual(Buffer.from(src));
});

const switched = `plan "P" {
  let W = 6001
  room id=a at (0,0) size W x 6000
  if W > 6000 { keep fixed a.right at 6001 }
  else { keep fixed a.right at 6000 }
}
`;
const scale = ["transform", "p.arch", "--scale", "0.4"];

it("transform refuses a newly active failing hard keep before writing", async () => {
  writeFileSync(file, switched);
  expect(await holds()).toEqual([true]);
  const report = await json([...scale, "--backup"], 2);
  expect(report).toMatchObject({ reason: "keep-broken", wrote: false, ok: false });
  expect(report.impact.keeps).toMatchObject({
    broke: [],
    added: [{ grade: "hard", residual_mm: { after: -3600 } }],
    removed: [{ grade: "hard", residual_mm: { before: 0 } }],
  });
  expect(readFileSync(file)).toEqual(Buffer.from(switched));
  expect(existsSync(file + ".bak")).toBe(false);
});

it.each([
  ["6000 soft", false],
  ["2400", true],
] as const)("transform allows a newly active keep at %s", async (limit, held) => {
  const src = switched.replace("at 6000 }", `at ${limit} }`);
  writeFileSync(file, src);
  expect((await json(scale)).wrote).toBe(true);
  const expected = src.replace("W = 6001", "W = 2400").replace("W x 6000", "W x 2400").replace("W > 6000", "W > 2400");
  expect(readFileSync(file)).toEqual(Buffer.from(expected));
  expect(await holds()).toEqual([held]);
});

it("transform allows an already failing hard keep when its residual changes", async () => {
  const src = 'plan "P" { room id=a at (0,0) size 4000x3000 keep fixed a.right at 5000 }';
  writeFileSync(file, src);
  expect(await holds()).toEqual([false]);
  expect((await json(scale)).wrote).toBe(true);
  expect(readFileSync(file)).toEqual(Buffer.from(src.replace("4000x3000", "1600x1200")));
  expect(await holds()).toEqual([false]);
});

it("transform distinguishes a JSON stdin preview from writing the scaled source", async () => {
  const input = 'plan "P" { room at (0,0) size 4000x3000 }';
  const source = 'plan "P" { room at (0,0) size 8000x6000 }';
  const args = ["transform", "-", "--scale", "2"];
  const preview = await json(args, 0, input);
  expect(preview).toMatchObject({ changed: true, wrote: false, target: "-", source });
  expect(preview.written_hash).toBeUndefined();
  expect(await runArch(args, { cwd, input })).toMatchObject({ status: 0, stdout: source });
  expect(existsSync(file)).toBe(false);
  const write = await json([...args, "-o", file], 0, input);
  expect(write).toMatchObject({ changed: true, wrote: true, target: file, written_hash: preview.output_hash });
  expect(readFileSync(file)).toEqual(Buffer.from(source));
});

const sheet = `plan "P" {
  room at (0,0) size 5000x7000
  dim (0,0)->(5000,0) offset 1200
}
`;
const codes = async (command: string) => (await json([command, file])).diagnostics.map((d: { code: string }) => d.code);

it("fix leaves an inside dimension unresolved when reversing it would spoil the fitted sheet", async () => {
  writeFileSync(file, sheet);
  expect((await json(["finish", file])).wrote).toBe(true);
  const fitted = readFileSync(file);
  expect(fitted.toString()).toContain("paper A4 landscape");
  expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
  expect(await codes("lint")).toContain("W_DIM_INSIDE");
  const report = await json(["fix", file]);
  expect(report).toMatchObject({
    wrote: false,
    applied: [],
    unresolved: ["W_DIM_INSIDE"],
    skipped: [{ code: "W_DIM_INSIDE", reason: expect.stringContaining("W_DRAWING_OVERFLOW") }],
  });
  expect(readFileSync(file)).toEqual(fitted);
  expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
});

const issued = sheet.replace(
  "  room",
  '  paper A4 landscape\n  scale 1:50\n  schedule rooms\n  title { project "P" }\n  room',
);
const safe = "dim (0,0)->(0,7000) offset -300";
const risky = "dim (0,0)->(5000,0) offset 1200";
const swapped = "dim (5000, 0)->(0, 0) offset 1200";

it.each([true, false])(
  "fix keeps the independent dimension on either side of the skipped one (first = %s)",
  async (first) => {
    const src = issued.replace(risky, [first ? safe : risky, "# 门厅", first ? risky : safe].join("\n  "));
    writeFileSync(file, src);
    expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
    const report = await json(["fix", file]);
    expect(report).toMatchObject({ wrote: true, applied: [{ code: "W_DIM_INSIDE" }], unresolved: ["W_DIM_INSIDE"] });
    expect(report.skipped).toContainEqual({
      code: "W_DIM_INSIDE",
      reason: expect.stringContaining("W_DRAWING_OVERFLOW"),
    });
    expect(readFileSync(file)).toEqual(Buffer.from(src.replace(safe, "dim (0, 7000)->(0, 0) offset -300")));
    expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
    expect((await json(["fix", file])).wrote).toBe(false);
  },
);

it("fix still swaps the dimension on a larger sheet or one that already overflows", async () => {
  for (const src of [
    issued.replace("A4", "A3"),
    issued.replace(risky, `dim (5000, 0)->(0, 0) offset 1500\n  ${risky}`),
  ]) {
    writeFileSync(file, src);
    const overflow = src.includes("1500");
    expect((await codes("compile")).includes("W_DRAWING_OVERFLOW")).toBe(overflow);
    expect((await json(["fix", file])).wrote).toBe(true);
    expect(readFileSync(file)).toEqual(Buffer.from(src.replace(risky, swapped)));
    expect((await codes("compile")).includes("W_DRAWING_OVERFLOW")).toBe(overflow);
    expect(await codes("lint")).not.toContain("W_DIM_INSIDE");
  }
});

it("fix measures the sheet with the imported room and leaves both files intact", async () => {
  const modulePath = join(cwd, "lib.arch");
  const library = 'plan "L" { room at (0,0) size 5000x7000 }';
  const src = issued.replace("room at (0,0) size 5000x7000", 'import "lib.arch" as unit\n  place unit() as u at (0,0)');
  writeFileSync(modulePath, library);
  writeFileSync(file, src);
  expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
  expect((await json(["fix", file])).skipped).toContainEqual({
    code: "W_DIM_INSIDE",
    reason: expect.stringContaining("W_DRAWING_OVERFLOW"),
  });
  expect(readFileSync(file)).toEqual(Buffer.from(src));
  expect(readFileSync(modulePath)).toEqual(Buffer.from(library));
});

it("fix protects the shared sheet on the upper storey even with --force", async () => {
  const src = issued
    .replace("  room", "  level 1 { room at (0,0) size 2000x2000 }\n  level 2 {\n  room")
    .replace("1200", "1200\n  }");
  writeFileSync(file, src);
  expect(await codes("compile")).not.toContain("W_DRAWING_OVERFLOW");
  const report = await json(["fix", file, "--force"]);
  expect(report).toMatchObject({ wrote: false, unresolved: ["W_DIM_INSIDE"] });
  expect(report.unfixedWarnings).toContainEqual(
    expect.objectContaining({ code: "W_DIM_INSIDE", level: 2, reason: expect.stringContaining("W_DRAWING_OVERFLOW") }),
  );
  expect(readFileSync(file)).toEqual(Buffer.from(src));
});

it("fix restores a misspelled outdoor statement before judging whether the yard fits", async () => {
  const src = `plan "g" { units mm paper A4 portrait scale 1:100
  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "R" uses living
  outdor id=y lawn at (0,3500) size 4000x40000 label "Yard"
}`;
  writeFileSync(file, src);
  expect((await json(["compile", file], 2)).diagnostics).toContainEqual(expect.objectContaining({ code: "E_PARSE" }));
  expect(await json(["fix", file])).toMatchObject({ wrote: true, applied: [{ code: "E_PARSE" }] });
  expect(readFileSync(file)).toEqual(Buffer.from(src.replace("outdor", "outdoor")));
  expect(await codes("compile")).toEqual(["W_DRAWING_OVERFLOW"]);
});

it("fix clamps a sliding door before judging the axes omitted from the partial drawing", async () => {
  const src = `plan "P" {
  paper A4 landscape
  scale 1:50
  axes { x at 0, 20000 y at 0, 4000 }
  room at (0,0) size 4000x3000
  wall id=w partition thickness 100 { (0,0) (4000,0) }
  door sliding on w at 50% width 900 open 1.5
}`;
  writeFileSync(file, src);
  expect((await json(["compile", file], 2)).diagnostics).toContainEqual(
    expect.objectContaining({ code: "E_DOOR_OPEN_RANGE" }),
  );
  expect(await json(["fix", file])).toMatchObject({ wrote: true, applied: [{ code: "E_DOOR_OPEN_RANGE" }] });
  expect(readFileSync(file)).toEqual(Buffer.from(src.replace("open 1.5", "open 1")));
  expect(await codes("compile")).toEqual(["W_DRAWING_OVERFLOW"]);
});

const bottom = "dim (0,0)->(5000,0) offset 600";
const top = "dim (5000,7000)->(0,7000) offset 600";
const pair = issued.replace(risky, bottom + "\n  " + top);

it("fix keeps the first of two safe swaps when only their combination overflows", async () => {
  const first = pair.replace(bottom, "dim (5000, 0)->(0, 0) offset 600");
  const second = pair.replace(top, "dim (0, 7000)->(5000, 7000) offset 600");
  writeFileSync(file, first.replace(top, "dim (0, 7000)->(5000, 7000) offset 600"));
  expect(await codes("compile")).toEqual(["W_DRAWING_OVERFLOW"]);
  for (const fitting of [first, second, pair]) {
    writeFileSync(file, fitting);
    expect(await codes("compile")).toEqual([]);
  }
  const report = await json(["fix", file]);
  expect(report).toMatchObject({ wrote: true, applied: [{ code: "W_DIM_INSIDE" }], unresolved: ["W_DIM_INSIDE"] });
  expect(report.skipped).toContainEqual({
    code: "W_DIM_INSIDE",
    reason: expect.stringContaining("W_DRAWING_OVERFLOW"),
  });
  expect(readFileSync(file)).toEqual(Buffer.from(first));
  expect(await codes("compile")).toEqual([]);
});

it("fix keeps unverified edits unresolved with bounded work", async () => {
  const src = pair + "#" + "x".repeat(Math.ceil(MAX_EVAL_STEPS / STEPS_PER_CHARACTER)) + "\n";
  writeFileSync(file, src);
  const skipped = { code: "W_DIM_INSIDE", reason: expect.stringContaining("could not verify sheet fit") };
  expect(await json(["fix", file, "--backup"])).toMatchObject({
    wrote: false,
    applied: [],
    skipped: [skipped, skipped],
    unresolved: ["W_DIM_INSIDE"],
  });
  expect(readFileSync(file).equals(Buffer.from(src))).toBe(true);
  expect(existsSync(file + ".bak")).toBe(false);
});
