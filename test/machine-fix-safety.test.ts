/** Machine edits must be safe on their own, before the CLI's pass guard runs. */
import { describe, expect, it } from "vitest";
import {
  applyFixes,
  buildManifest,
  clearCache,
  compile,
  fixPassRejection,
  lint,
  makeVirtualWorld,
  resolvePlan,
  unifiedDiff,
} from "../src/index.js";
import { compileDrawing } from "../src/compile-path.js";
import { EDIT_ADVICE } from "../src/edit-advice-path.js";
import { KEEP_MEASURES, SHEET_RENDERERS } from "../src/keep-measures-path.js";
import { WALL_ADVICE } from "../src/wall-advice.js";
import { protectFixes } from "../src/publish-fixes.js";
import { parse } from "../src/parser.js";
import type { Diagnostic } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string) => `plan "P" {\n${body}\n}`;
const wall = (height: number) => `wall id=w exterior thickness 200 height ${height} { (0,0) (4000,0) }`;
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const machine = (src: string) =>
  [...compile(src).diagnostics, ...lint(src)]
    .flatMap((d) => d.fixes ?? [])
    .filter((f) => f.applicability === "machine-applicable");

describe("heights on a failed attachment", () => {
  it.each(["door", "window", "opening"])("moves a %s without shortening a valid head", (kind) => {
    for (const h of [3500, 4000]) {
      const src = plan(`${wall(h)}\n${kind} on w at 4200 width 800 head 3500`);
      expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_POS_RANGE"]);
      const out = applyFixes(src, machine(src)).output;
      expect(out).toBe(src.replace("4200", "3600"));
      expect(errors(out)).toEqual([]);
    }
  });

  it("checks the default head before offering the position and uses the actual wall for a written head", () => {
    const src = plan(`${wall(1800)}\ndoor on w at 4200 width 800`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_POS_RANGE", "E_OPENING_ABOVE_WALL"]);
    expect(machine(src)).toEqual([]);
    const written = src.replace("width 800", "width 800 head 2200");
    const lowered = applyFixes(written, machine(written)).output;
    expect(lowered).toBe(written.replace("2200", "1800"));
    expect(errors(applyFixes(lowered, machine(lowered)).output)).toEqual([]);
    const full = src.replace("door", "opening");
    expect(errors(applyFixes(full, machine(full)).output)).toEqual([]);
  });

  it("only exchanges a sill and head when the wall can take the new head", () => {
    const window = "window on w at 2000 width 1200 sill 2400 head 2100";
    expect(errors(plan(window)).map((d) => d.code)).toEqual(["E_ATTACH_WALL_REF", "E_SILL_ABOVE_HEAD"]);
    expect(machine(plan(window))).toEqual([]);
    const src = plan(`${wall(2400)}\n${window}`);
    const fixed = applyFixes(src, machine(src)).output;
    expect(fixed).toBe(src.replace("sill 2400 head 2100", "head 2400 sill 2100"));
    expect(errors(fixed)).toEqual([]);
  });

  it("makes no wall-height claim for missing or ambiguous hosts", () => {
    for (const ref of ["missing", "exterior"]) {
      const src = plan(
        `${wall(2200)}\nwall exterior thickness 100 { (0,2000) (4000,2000) }\ndoor on ${ref} at 20% width 800 head 3500`,
      );
      expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_WALL_REF"]);
      expect(machine(src)).toEqual([]);
    }
  });
});

describe("minimum radius", () => {
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 }";

  it.each(["sliding", "garage", "pocket"])("does not curve the track of a %s door", (kind) => {
    const src = plan(`${arc}\ndoor ${kind} on w at 50% width 800`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
    expect(errors(src.replace("500", "2000")).map((d) => d.code)).toEqual(["E_DOOR_KIND_CURVED"]);
    expect(machine(src)).toEqual([]);
  });

  it("keeps a valid fix with hinged leaves and a sliding door on another wall", () => {
    const src = plan(`${arc}
door double on w at 50% width 800
wall id=v partition thickness 100 { (0,5000) (4000,5000) }
door sliding on v at 50% width 800`);
    const out = applyFixes(src, machine(src)).output;
    expect(out).toBe(src.replace("radius 500", "radius 2000"));
    expect(errors(out)).toEqual([]);
  });
});

describe("fix pass error identity", () => {
  it("rejects a new cycle at equal count even with earlier edits and a cycle elsewhere", async () => {
    const src = plan(`height 0
room id=x right-of y size 300x300
room id=y right-of x size 300x300
room id=hall right-of bedrom size 3000x3000
room id=bedroom right-of hall size 3000x3000`);
    const plain = src.replace("height 0", "");
    for (const input of [plain, src]) {
      const args = ["fix", "-", "--unsafe", "--dry-run", "--json"];
      const result = await runArch(args, { input });
      expect(result.status).toBe(2);
      const report = JSON.parse(result.stdout);
      expect(report.passes).toBe(0);
      expect(report.stopReason).toContain("E_LAYOUT_CYCLE");
      expect(report.diff).toBeUndefined();
      const forced = JSON.parse((await runArch([...args, "--force"], { input })).stdout);
      expect(forced.passes).toBe(1);
      expect(forced.diff).toContain("+room id=hall right-of bedroom");
    }
  });

  it("keeps the spelling repair that reveals a duplicate already in the input", async () => {
    for (const suffix of [true, false]) {
      const typo = " uses bedrom";
      const input = plan(`room id=a at (0,0) size 4000x3000${suffix ? typo : ""}
room id=a at (4000,0) size 4000x3000${suffix ? "" : typo}`);
      const report = JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);
      expect(report.passes).toBe(1);
      expect(report.unresolved).toEqual(["E_DUP_ID"]);
      expect(report.diff).toContain("uses bedroom");
    }
  });
});

describe("comments in machine edits", () => {
  const room = "room at (0,0) size 4000x3000";
  const mark = "# 保留 #  ";
  it.each([
    ["W_DIM_INSIDE", `${room}\ndim (0,0)->(4000,0) |offset 500`],
    ["E_HEIGHT_RANGE", "height |0"],
    ["E_OPENING_ABOVE_WALL", `${wall(3000)}\nwindow on w at 2000 width 900 head |4500`],
    ["E_ATTACH_POS_RANGE", `${wall(3000)}\ndoor on w at |5100 width 900`],
    ["W_POCKET_RUN", `${wall(3000)}\ndoor pocket on w at 3150 width 800 slide |right`],
  ])("protects a comment inside %s, keeping edits without it", (code, body) => {
    const bare = plan(body.replaceAll("|", ""));
    const fixes = machine(bare);
    expect(fixes).toHaveLength(1);
    const fixed = applyFixes(bare, fixes).output;
    expect(errors(fixed)).toEqual([]);
    expect(lint(fixed).map((d) => d.code)).not.toContain(code);
    for (const eol of ["\n", "\r\n", "\r"]) {
      const src = plan(body.replaceAll("|", mark + "\n" + mark + "\n")).replaceAll("\n", eol);
      expect([...compile(src).diagnostics, ...lint(src)].map((d) => d.code)).toContain(code);
      expect(applyFixes(src, machine(src)).output).toBe(src);
    }
  });

  it("says why it cannot move a door across a comment", () => {
    const src = plan(`${wall(3000)}\ndoor on w at # keep\n4200 width 800`);
    const d = errors(src)[0]!;
    expect(d.code).toBe("E_ATTACH_POS_RANGE");
    expect(d.fixes).toBeUndefined();
    expect(d.hints?.join(" ")).toMatch(/(remove|delete|discard|lose) a comment/i);
  });

  it("keeps comments outside an edit and protects a module using its own offsets", () => {
    const src = plan(`${wall(4000)}\ndoor on w at 4200 width 800 # keep\nhead 3500`);
    expect(applyFixes(src, machine(src)).output).toBe(src.replace("4200", "3600"));
    const input = plan('import "lib.arch": part\npart()');
    const world = makeVirtualWorld({
      "lib.arch": plan(`component part() {\n${room}\ndim (0,0)->(4000,0) # keep\noffset 500\n}`),
    });
    const d = lint(input, { world }).find((d) => d.code === "W_DIM_INSIDE");
    expect(d?.file).toBe("lib.arch");
    expect(d?.fixes).toBeUndefined();
    expect(d?.hints?.join(" ")).toMatch(/(remove|delete|discard|lose) a comment/i);
  });
});

describe("adjacent tokens after an insertion", () => {
  const column = "column at (5000,0) size 200x200";
  const foyer = 'room at (0,0) size 4000x3000 label "Foyer"';
  it.each(["", " ", "\n", "# 中文\n"])("keeps a separate next statement after %j", (gap) => {
    const input = plan(foyer + gap + column);
    expect(errors(input)).toEqual([]);
    const out = applyFixes(input, machine(input)).output;
    expect(out).toBe(plan(foyer + " uses entry" + (gap || " ") + column));
    expect(errors(out)).toEqual([]);
    expect(lint(out).map((d) => d.code)).not.toContain("W_ALIAS_MATCH");
  });

  it("separates an inserted fixture turn after a quoted label", () => {
    const input = plan(`wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
room id=r at (0,0) size 4000x4000 label "WC" uses wc
furniture wc at (1800,3200) size 400x700 label "盆#一"${column}`);
    const out = applyFixes(input, machine(input)).output;
    expect(out).toBe(input.replace(column, " rotate 180 " + column));
    expect(errors(out)).toEqual([]);
    expect(lint(out).map((d) => d.code)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  });
});

describe("patches without a final LF", () => {
  const marker = "\\ No newline at end of file\n";
  const header = "--- a/p.arch\n+++ b/p.arch\n";
  it("marks both lines of the actual fix preview", async () => {
    const input = 'plan "P" { height 0 }';
    const { stdout, status } = await runArch(["fix", "-", "--dry-run", "--json"], { input });
    expect(status).toBe(0);
    expect(JSON.parse(stdout).diff).toBe(
      `--- a/stdin\n+++ b/stdout\n@@ -1,1 +1,1 @@\n-${input}\n${marker}+plan "P" {  }\n${marker}`,
    );
  });

  it.each([
    ["a", "a\n", "-a\n" + marker + "+a\n"],
    ["a\n", "a", "-a\n+a\n" + marker],
    ["a\nb", "c\nb", "-a\n+c\n b\n" + marker],
    ["a\r\n", "b\r\n", "-a\r\n+b\r\n"],
  ])("distinguishes line endings from %j to %j", (src, out, body) => {
    const n = src === "a\nb" ? 2 : 1;
    expect(unifiedDiff(src, out, "a/p.arch", "b/p.arch")).toBe(header + `@@ -1,${n} +1,${n} @@\n` + body);
  });
});

it("distinguishes a JSON-only pipe from a corrected source stream", async () => {
  const input = 'plan "P" { height 0 }';
  const json = await runArch(["fix", "-", "--json"], { input });
  expect(json.status).toBe(0);
  const report = JSON.parse(json.stdout);
  expect(report).toMatchObject({ wrote: false, target: "-", passes: 1 });
  expect(report).not.toHaveProperty("written_hash");
  expect(report.output_hash).not.toBe(report.source_hash);
  const conflict = await runArch(["fix", "-", "-o", "-", "--json"], { input });
  expect(conflict.status).toBe(3);
  expect(conflict.stderr).toContain("conflicts with --json");
  for (const args of [[], ["-o", "-"]]) {
    const stream = await runArch(["fix", "-", ...args], { input });
    expect(stream.stdout).toBe('plan "P" {  }');
  }
});

it("does not fix a shared wall from the level without the sliding door", () => {
  const input = plan(`component U() { wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 } }
level 1 { U() }
level 2 { U() door sliding on w at 50% width 800 }`);
  expect(errors(input).map((d) => d.level)).toEqual([1, 2]);
  expect(errors(input.replace("500", "2000")).map((d) => d.code)).toEqual(["E_DOOR_KIND_CURVED"]);
  expect(machine(input)).toEqual([]);
});

it("does not extend a recovered straight run under a sliding door beyond its end", () => {
  const input = plan(`wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 }
door sliding on w at 4200 width 800`);
  expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS", "E_ATTACH_POS_RANGE"]);
  expect(errors(input.replace("500", "2000")).map((d) => d.code)).toEqual(["E_DOOR_KIND_CURVED"]);
  expect(machine(input)).toEqual([]);
});

describe("radius fixes preserve the whole doorway", () => {
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (1000,0) radius 100 }";

  it.each(["door", "door double", "opening"])("does not narrow a %s to make a curve", async (kind) => {
    for (const width of [800, 900]) {
      const input = plan(`${arc}\n${kind} on w at 50% width ${width}`);
      expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
      expect(errors(input.replace("radius 100", "radius 500")).map((d) => d.code)).toEqual(["E_ARC_DOORWAY_WIDTH"]);
      expect(machine(input)).toEqual([]);
      const result = await runArch(["fix", "-", "--json"], { input });
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({ passes: 0, unresolved: ["E_ARC_RADIUS"] });
    }
    const fits = plan(`${arc}\n${kind} on w at 50% width 799`);
    const fixed = applyFixes(fits, machine(fits)).output;
    expect(fixed).toBe(fits.replace("radius 100", "radius 500"));
    expect(errors(fixed)).toEqual([]);
  });

  it.each(["door", "opening"])("protects a %s beyond the recovered chord", (kind) => {
    const input = plan(`${arc}\n${kind} on w at 1100 width 900`);
    expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS", "E_ATTACH_POS_RANGE"]);
    expect(errors(input.replace("radius 100", "radius 500")).map((d) => d.code)).toEqual(["E_ARC_DOORWAY_WIDTH"]);
    expect(machine(input)).toEqual([]);
  });

  it("checks a coordinate placement on the same wall", () => {
    const input = plan(`${arc}\ndoor at (500,0) width 900 wall w`);
    expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
    expect(machine(input)).toEqual([]);
  });

  it("checks every use of the same radius on the same and different floors", () => {
    const unit = `component U() { ${arc} }`;
    for (const body of [
      "level 1 { U() }\nlevel 2 { U() door on w at 50% width 900 }",
      "U()\nplace U() as b at (3000,0) mirror x\ndoor on b.w at 50% width 900",
    ]) {
      const input = plan(unit + "\n" + body);
      expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS", "E_ARC_RADIUS"]);
      expect(errors(input.replace("radius 100", "radius 500")).map((d) => d.code)).toEqual(["E_ARC_DOORWAY_WIDTH"]);
      expect(machine(input)).toEqual([]);
    }
  });

  it("checks parent and local openings on a placed wall without blocking an empty placement", () => {
    const place = `component U() { ${arc} }\nplace U() as a at (2000,0) rotate 90`;
    for (const panel of ["", "window on a.w at 50% width 900", "door on a.w at 50% width 799"]) {
      const src = plan(place + "\n" + panel);
      const out = applyFixes(src, machine(src)).output;
      expect(out).toBe(src.replace("radius 100", "radius 500"));
      expect(errors(out)).toEqual([]);
    }
    for (const kind of ["door sliding", "door double", "opening"]) {
      const src = plan(place + `\n${kind} on a.w at 50% width 900`);
      expect(errors(src).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
      expect(machine(src)).toEqual([]);
    }
  });
});

it("keeps a move that reveals the uncheckable swing side on a previously unplaced door", async () => {
  const input = plan(`${wall(3000)}\ndoor on w at 4200 width 800 swing inward`);
  expect(errors(input).map((d) => d.code)).toEqual(["E_ATTACH_POS_RANGE"]);
  const out = await runArch(["fix", "-"], { input });
  expect(out.status).toBe(2);
  expect(out.stdout).toBe(input.replace("4200", "3600"));
  expect(errors(out.stdout).map((d) => d.code)).toEqual(["E_SWING_SIDE"]);
  expect(out.stderr).not.toContain("rolled back");
});

describe("adjacent tokens after a replacement", () => {
  const next = "window on w at 3000 width 800";
  it("keeps the next window through compile, resolve and CLI fixes", async () => {
    const input = plan(`${wall(3000)}\ndoor sliding on w at 1000 slide left hinge left width 800${next}`);
    for (const read of [compile, resolvePlan]) {
      const diagnostics = read(input).diagnostics;
      expect(diagnostics.map((d) => d.code)).toContain("E_DOOR_KIND_CLAUSE");
      const out = applyFixes(
        input,
        diagnostics.flatMap((d) => d.fixes ?? []),
      ).output;
      expect(out).toContain("slide left " + next);
      expect(errors(out)).toEqual([]);
    }
    const result = await runArch(["fix", "-"], { input });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("slide left " + next);
  });

  it("keeps a window after flipping a hinge in lint", () => {
    const input = plan(`wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=r at (0,0) size 6000x4000 label "Room"
door on w at 13000 width 1000${next}
furniture box at (3400,2900) size 1000x500 label "X"`);
    const d = lint(input).find((d) => d.code === "W_SWING_OBSTRUCTED");
    expect(d?.fixes?.length).toBe(1);
    const out = applyFixes(input, d!.fixes!).output;
    expect(out).toContain("hinge right " + next);
    expect(errors(out)).toEqual([]);
    expect(lint(out).map((d) => d.code)).not.toContain("W_SWING_OBSTRUCTED");
  });
});

it.each([
  ["", "word", " word "],
  ["()", "word", " word "],
  ["()", "", " "],
])("separates both neighbours when replacing %j by %j", (original, newText, expected) => {
  const src = "a" + original + "b";
  const edit = { span: { start: 1, end: 1 + original.length }, newText };
  const ds: Diagnostic[] = [
    {
      message: "replace",
      severity: "error",
      fixes: [{ title: "change", applicability: "machine-applicable", edits: [edit] }],
    },
  ];
  protectFixes(src, undefined, ds);
  expect(applyFixes(src, ds[0]!.fixes!).output).toBe("a" + expected + "b");
});

it.each([
  ["head", "1799head"],
  ["in", "1799 in"],
  ["e30", "1799 e30"],
  ["2", "1799 2"],
])("respects the lexer boundary after a numeric edit before %s", (tail, expected) => {
  const src = "(1800)" + tail;
  const ds: Diagnostic[] = [
    {
      message: "width",
      severity: "error",
      fixes: [
        {
          title: "reduce width",
          applicability: "machine-applicable",
          edits: [{ span: { start: 0, end: 6 }, newText: "1799" }],
        },
      ],
    },
  ];
  protectFixes(src, undefined, ds);
  expect(applyFixes(src, ds[0]!.fixes!).output).toBe(expected);
});

it("shares a separated replacement across loop iterations", () => {
  const input = plan(`${wall(3000)}
for i in 0..2 { door sliding on w at (500 + i * 1000) slide left hinge left width 800window on w at 3000 width 800 }`);
  const ds = errors(input).filter((d) => d.code === "E_DOOR_KIND_CLAUSE");
  expect(ds).toHaveLength(2);
  expect(ds[0]!.fixes?.[0]?.edits[0]?.newText).toMatch(/slide left $/);
  expect(ds[1]!.fixes).toBe(ds[0]!.fixes);
});

it("retains the other alternatives when a machine edit covers a comment", () => {
  const src = plan("height # keep\n0");
  const start = src.indexOf("height");
  const end = src.indexOf("0") + 1;
  const safe = {
    title: "change value",
    applicability: "maybe-incorrect" as const,
    edits: [{ span: { start: end - 1, end }, newText: "3200" }],
  };
  const ds: Diagnostic[] = [
    {
      message: "height",
      severity: "error",
      fixes: [
        { title: "drop height", applicability: "machine-applicable", edits: [{ span: { start, end }, newText: "" }] },
        safe,
      ],
    },
  ];
  protectFixes(src, parse(src).plan ?? undefined, ds);
  expect(ds[0]!.fixes).toEqual([safe]);
});

it("documents fix rollbacks in the manifest", () => {
  const fix = buildManifest("0.0.0").commands.find((c) => c.name === "fix")!;
  expect(fix.output).toContain("stopReason");
  const force = fix.flags.find((f) => f.flag === "--force")!.description;
  expect(force).toContain("edited element");
  expect(force).toContain("keep");
});

it("reports a JSON-only finish pipe as a preview", async () => {
  const input = plan("room at (0,0) size 4000x3000");
  const result = await runArch(["finish", "-", "--json"], { input });
  expect(result.status).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({ changed: true, target: "-", wrote: false });
  expect(report).not.toHaveProperty("written_hash");
  expect(report.source).not.toBe(input);
  expect((await runArch(["finish", "-"], { input })).stdout).toBe(report.source);
});

describe("errors on the edited statement", () => {
  const input = plan(`${wall(3000)}\ndoor sliding on w at 1000 width 800 hinge left`);
  // Use plain spans on both sides, as after a JSON round trip.
  const original = errors(input)[0]!;
  const error = { ...original, span: { ...original.span! } };
  const applied = error.fixes!;
  const after = { ...error, span: { start: input.indexOf("door"), end: input.indexOf("door") + 4 } };

  it("does not let one old error cover two copies of the same code", () => {
    expect(fixPassRejection(input, applied, [error, { ...error, code: "E_DOOR_WIDTH" }], [after, after])).toContain(
      "E_DOOR_KIND_CLAUSE",
    );
  });

  it("never transfers an error from a different level or instance", () => {
    for (const owner of [{ level: 2 }, { instance: "other" }]) {
      expect(fixPassRejection(input, applied, [error], [{ ...after, ...owner }])).toContain("E_DOOR_KIND_CLAUSE");
    }
  });

  it("keeps the swing check for a door that already stood on its wall", () => {
    expect(fixPassRejection(input, applied, [error], [{ ...after, code: "E_SWING_SIDE" }])).toContain("E_SWING_SIDE");
  });
});

describe("radius edits respect straight-wall references", () => {
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 }";
  const ring = arc.replace(" }", " (4000,3000) (0,3000) close }");
  const room = "room id=a at (0,0) size 4000x3000";
  const grid = "axes { x at 0, 2000, 4000 y at 0, 3000 }";
  const sides = "wall id=u exterior thickness 200 { (4000,0) (4000,3000) (0,3000) (0,0) }";
  it.each([
    ["named roof", [ring, "roof overhang 400 wall w"], "E_ROOF_CURVED"],
    ["implicit roof", [ring, "roof overhang 400"], "E_ROOF_CURVED"],
    ["listed walls", [arc, sides, "roof overhang 400 wall (w,u)"], "E_ROOF_CURVED"],
    ["axis", [grid, arc, "door on w at axis 2 width 800"], "E_OPENING_DATUM"],
    ["axis window", [grid, arc, "window on w at axis 2 width 800"], "E_OPENING_DATUM"],
    ["edge offset", [room, arc, "opening on w at 1000 from a.left width 800"], "E_OPENING_DATUM"],
    ["edge window", [room, arc, "window on a.top at center width 800"], "E_OPENING_NO_SHARED_WALL"],
    [
      "between rooms",
      [room, "room id=b at (0,-3000) size 4000x3000", arc, "door between a and b at center width 800"],
      "E_OPENING_NO_SHARED_WALL",
    ],
  ] as const)("withholds the radius for %s", (_case, lines, code) => {
    const input = plan(lines.join("\n"));
    expect(errors(input).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
    expect(errors(input.replace("radius 500", "radius 2000")).map((d) => d.code)).toEqual([code]);
    expect(machine(input)).toEqual([]);
  });

  it("still allows an offset from a wall end and a roof on a different wall", () => {
    const input = plan(
      [
        arc,
        "window on w at 1000 from start width 800",
        "wall id=u exterior thickness 200 { (0,6000) (4000,6000) (4000,9000) (0,9000) close }",
        "roof overhang 400 wall u",
      ].join("\n"),
    );
    const out = applyFixes(input, machine(input)).output;
    expect(out).toBe(input.replace("radius 500", "radius 2000"));
    expect(errors(out)).toEqual([]);
  });
});

describe("edit advice in the compiler chunk", () => {
  it.each(["embed", "editor"])("keeps the two memo entries separate with %s first", (first) => {
    const clause = "door on w at 4200 width 800 head 3500";
    const body = `${wall(4000)}\n${clause}`;
    for (const source of [plan(body), plan(`level 1 { ${body} }\nlevel 2 { ${body} }`)]) {
      clearCache();
      const embed = () => compileDrawing(source, {}, undefined, undefined, KEEP_MEASURES);
      const editor = () =>
        compileDrawing(source, {}, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS, WALL_ADVICE);
      if (first === "embed") embed();
      else editor();
      const preview = embed();
      const edited = editor();
      expect(preview.errors).toEqual(edited.errors);
      expect(preview.diagnostics.every((d) => !d.fixes)).toBe(true);
      const moves = edited.diagnostics.filter((d) => d.code === "E_ATTACH_POS_RANGE");
      expect(moves.map((d) => d.fixes?.[0]?.edits[0]?.newText)).toEqual(
        source.includes("level") ? ["on w at 3600", "on w at 3600"] : ["on w at 3600"],
      );
      clearCache();
      expect(JSON.stringify(edited.diagnostics)).toBe(JSON.stringify(compile(source).diagnostics));
    }
  });

  it("keeps a page's unchecked edits apart from the editor's, whichever is compiled first", () => {
    const source = plan(`${wall(4000)}\ndoor on w at 4200 width 800`);
    const tier = (advice: typeof EDIT_ADVICE) =>
      compileDrawing(source, {}, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS, advice).diagnostics.flatMap(
        (d) => d.fixes?.map((f) => f.applicability) ?? [],
      );
    for (const order of [
      [EDIT_ADVICE, WALL_ADVICE],
      [WALL_ADVICE, EDIT_ADVICE],
    ]) {
      clearCache();
      for (const advice of [...order, ...order])
        expect(tier(advice)).toEqual([advice === EDIT_ADVICE ? "maybe-incorrect" : "machine-applicable"]);
    }
  });

  it("leaves seam repair to the editor and keeps self-contained edits in previews", () => {
    const source = plan(
      `${wall(3000)}\ndoor sliding on w at 1000 slide left hinge left width 800window on w at 3000 width 800`,
    );
    // The 300 mm tolerance still hosts the door. One millimetre farther needs a fix.
    const at = (y: number) => plan(`${wall(4000)}\ndoor at (2000,${y}) width 800 wall w`);
    expect(compileDrawing(at(300)).diagnostics).toEqual([]);
    const isolated = at(301);
    const preview = compileDrawing(isolated);
    expect(preview.diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL")?.fixes?.[0]?.edits[0]?.newText).toBe(
      "door on w at 50% width 800",
    );
    // The embed does not ask whether the wall is the one meant, so there a person confirms (RM9.915).
    const [full] = compile(isolated).diagnostics;
    expect(full!.fixes!.map((f) => f.applicability)).toEqual(["machine-applicable"]);
    expect(preview.diagnostics).toEqual([
      { ...full, fixes: [{ ...full!.fixes![0]!, applicability: "maybe-incorrect" }] },
    ]);
    const embed = compileDrawing(source);
    expect(embed.diagnostics.map((d) => d.code)).toContain("E_DOOR_KIND_CLAUSE");
    expect(embed.diagnostics.some((d) => d.fixes)).toBe(false);
    const editor = compileDrawing(source, {}, undefined, undefined, undefined, SHEET_RENDERERS, WALL_ADVICE);
    expect(editor.diagnostics.find((d) => d.code === "E_DOOR_KIND_CLAUSE")?.fixes?.[0]?.edits[0]?.newText).toMatch(
      /slide left $/,
    );
    const commented = plan(`${wall(4000)}\ndoor on w at # keep\n4200 width 800`);
    const [d] = compileDrawing(
      commented,
      {},
      undefined,
      undefined,
      KEEP_MEASURES,
      SHEET_RENDERERS,
      WALL_ADVICE,
    ).diagnostics;
    expect(d?.hints?.[0]).toContain("remove a comment");
    expect(d?.fixes).toBeUndefined();
  });
});
