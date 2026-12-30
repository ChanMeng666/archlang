/** preview --review: the fixture's five warnings; preview --review: clean plans, storeys and the corpus; preview --review: one mark per warning, and no ring on a g… */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { exampleNames } from "./helpers/corpus.js";
import { sha256 as sha } from "./helpers/digest.js";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildReviewSheet, REVIEW_MAX_CROPS, type ReviewSheet, reviewSheetAndWarnings } from "../src/cli/review.js";
import * as core from "../src/index.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

/**
 * `arch preview --review` (plan-soundness PS5.4): the review sheet rings every element a
 * warning names, keys each to a legend and adds a fixed-scale close-up of every flagged
 * opening and furniture piece. It is drawing-only: it consumes `compile()` and `lint()`
 * and feeds neither (the digest suites hold the corpus; this file holds the sheet).
 */

const FIXTURE = "test/review-sheet/fixture.arch";

function run(args: string[], input?: string): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args, { input });
}

/**
 * To exercise the warnings fixed by fix/examples-sound (2026-10-27), read the examples
 * AS THEY WERE: the current source with the lines that fix
 * changed put back, each found exactly once. Of those, only `hillside-villa` still overflows its
 * sheet (card SR7.1e: the fit no longer reserves the sheet margin under the chains and the title
 * block that stand in it), so `materials` is read on an A4 its building overflows.
 */
const AS_WAS: Record<string, [string, string][]> = {
  "courtyard-house.arch": [["  roof overhang 500", "  roof overhang 600"]],
  // `W_SCALE_OVERFLOW`, with the legend it then drew (`legend all` since SR7.34: a plain one lists no
  // fixture): not as it was, since its old A3 now holds it, but on A4.
  "materials.arch": [
    ["  paper A2 landscape", "  paper A4 landscape"],
    ["  legend\n", "  legend all\n"],
  ],
  "themed.arch": [["  door   at (1500,H)    width 900  wall exterior swing in\n", ""]],
  // `W_DRAWING_OVERFLOW`: its old A2, with the legend it then drew, and its old doors.
  "hillside-villa.arch": [
    ["  paper A1 landscape", "  paper A2 landscape"],
    ["  legend\n", "  legend all\n"],
    ["d_linen  on w_linen_s at 1100 width 800", "d_linen  on w_linen_s at 1100 width 700"],
    ["d_en2_corr on en2.wall at 5300 width 800", "d_en2_corr on en2.wall at 5300 width 700"],
    ["d_enm      on en_m.wall at 7500 width 800", "d_enm      on en_m.wall at 7500 width 700"],
    ["d_enb2     pocket on en_b2.wall at 7500 width 800", "d_enb2     pocket on en_b2.wall at 7500 width 700"],
  ],
};
const asWas = (file: string): string => {
  let source = readFileSync(`examples/${file}`, "utf8");
  for (const [now, before] of AS_WAS[file]!) {
    if (source.split(now).length !== 2) throw new Error(`${file}: "${now}" is not found exactly once`);
    source = source.replace(now, before);
  }
  return source;
};

const sheetOf = (source: string, level?: number): ReviewSheet => {
  const s = buildReviewSheet(source, level !== undefined ? { level } : {});
  if ("kind" in s) throw new Error(`no sheet: ${s.kind}`);
  return s;
};

describe("preview --review: the fixture's five warnings", () => {
  const source = readFileSync(FIXTURE, "utf8");
  const sheet = sheetOf(source);

  it("numbers every warning in source order and rings the element each one names", () => {
    const ids = (m: ReviewSheet["marks"][number]): string[] => m.ringed.map((r) => `${r.kind}:${r.id}`);
    expect(sheet.marks.map((m) => [m.n, m.code, m.channel, ids(m), m.line])).toEqual([
      [1, "W_ROOM_DISCONNECTED", "lint", ["room:r_store"], 15],
      [2, "W_LEAF_ACROSS_DOORWAY", "lint", ["door:d_front"], 17],
      [3, "W_OPENING_AT_JUNCTION", "lint", ["door:d_garden"], 21],
      [4, "W_WC_SIDE_CLEARANCE", "lint", ["furniture:wc_1"], 24],
      [5, "W_FURNITURE_OVERLAP", "lint", ["furniture:coffee_table_4"], 27],
    ]);
    expect(sheet.marks.every((m) => m.unringed === undefined && m.span !== undefined)).toBe(true);
    // Exactly the default-ruleset lint set, message for message: nothing added, nothing lost.
    const linted = lint(source);
    expect(sheet.marks.map((m) => m.message).sort()).toEqual(linted.map((d) => d.message).sort());
    // The room is ringed by its own floor (the box is the band's outer edge); a door by a
    // circle about its centre.
    expect(sheet.marks[0]!.ringed[0]!.box).toEqual({ x: 6965.83, y: -34.17, w: 3068.34, h: 3068.34 });
    expect(sheet.marks[1]!.ringed[0]!.box).toEqual({ x: 3136.1, y: -563.9, w: 1127.8, h: 1127.8 });
    expect(sheet.cropsOmitted).toEqual([]);
  });

  it("crops every flagged opening and furniture piece at one scale (the --json crop list, pinned)", () => {
    expect(sheet.crops).toEqual([
      { n: [2], element: { id: "d_front", kind: "door" }, box: { x: 2500, y: -1200, w: 2400, h: 2400 } },
      { n: [3], element: { id: "d_garden", kind: "door" }, box: { x: 6350, y: 4800, w: 2400, h: 2400 } },
      { n: [4], element: { id: "wc_1", kind: "furniture" }, box: { x: -769.25, y: 4500, w: 2400, h: 2400 } },
      {
        n: [5],
        element: { id: "coffee_table_4", kind: "furniture" },
        box: { x: 7386.1, y: 3100, w: 2427.8, h: 2400 },
      },
    ]);
    // A room is ringed but never cropped.
    expect(sheet.crops.some((c) => c.element.kind === "room")).toBe(false);
  });

  it("embeds the default drawing byte for byte and quotes no id in the legend", () => {
    const plain = compile(source, { noCache: true }).svg;
    const inner = plain.slice(plain.indexOf(">") + 1, plain.lastIndexOf("</svg>"));
    expect(sheet.svg).toContain(inner);
    const legend = /<g id="rv-legend">([\s\S]*?)<\/g>/.exec(sheet.svg)![1]!;
    for (const m of sheet.marks) for (const r of m.ringed) expect(legend).not.toContain(`"${r.id}"`);
  });

  it("the sheet's SVG is pinned (a drawing test: re-pin only with a stated reason)", () => {
    // Re-pinned for PS2.66: the fixture gained a basin in its bath (a bath with a WC and no basin is now
    // a sixth warning, W_ROOM_MISSING_DEFINING), so the drawing holds one more piece; the five marks are unchanged.
    expect(sha(sheet.svg)).toBe("7eb6263e5098c5ccc4ad3009e910d0435492cb9b4d6ab2c27212e0871ad9962f");
    // Deterministic: a second build is the same bytes.
    expect(sheetOf(source).svg).toBe(sheet.svg);
  });

  it("building the sheet moves nothing it reads: compile, describe and lint are unchanged after it", () => {
    const fresh = readFileSync("examples/two-bed.arch", "utf8");
    const before = sha(
      compile(fresh, { noCache: true }).svg + JSON.stringify(describePlan(fresh)) + JSON.stringify(lint(fresh)),
    );
    sheetOf(fresh);
    sheetOf(source);
    const after = sha(
      compile(fresh, { noCache: true }).svg + JSON.stringify(describePlan(fresh)) + JSON.stringify(lint(fresh)),
    );
    expect(after).toBe(before);
  });
});

describe("preview --review: clean plans, storeys and the corpus", () => {
  it("a clean plan rings nothing and draws no close-up strip", () => {
    const studio = readFileSync("examples/studio.arch", "utf8");
    expect(sheetOf(studio).marks.map((m) => m.code)).toEqual(["W_SCALE_WITHOUT_PAPER"]);
    const sheet = sheetOf(studio.replace("  scale 1:50", ""));
    expect(sheet.marks).toEqual([]);
    expect(sheet.crops).toEqual([]);
    expect(sheet.svg).toContain("No warnings: nothing is ringed.");
    expect(sheet.svg).not.toContain("<use ");
  });

  it("draws one storey per sheet, with that storey's warnings (and each ensuite instance its own ring)", () => {
    const source = asWas("hillside-villa.arch");
    const upper = sheetOf(source, 2);
    expect(upper.level).toBe(2);
    const ringed = upper.marks.filter((m) => m.code === "W_PATH_TOO_NARROW").map((m) => m.ringed[0]?.id);
    // Three placed ensuites raise one message from one component span; the hint's door places each.
    // `r_linen` rings the walk to the linen cupboard (the 700 mm doors of the villa before
    // fix/examples-sound, which also gave each bedroom its own suite).
    expect(ringed).toEqual(["en2.room", "en_b2.room", "en_m.room", "r_linen"]);
    expect(sheetOf(source, 1).marks.some((m) => m.code === "W_PATH_TOO_NARROW")).toBe(false);
    expect(buildReviewSheet(source, { level: 9 })).toEqual({ kind: "badLevel", levels: [1, 2] });
  }, 60_000);

  it("over the examples, every warning that names an element is ringed; the rest name the whole sheet", () => {
    const unringed = new Set<string>();
    let ringed = 0;
    const files = exampleNames().filter((n) => n !== "imports.arch");
    const sources = [...files.map((f) => readFileSync(`examples/${f}`, "utf8")), ...Object.keys(AS_WAS).map(asWas)];
    for (const source of sources) {
      if (source.includes("import ")) continue;
      const levels = compile(source, { noCache: true }).pages?.map((p) => p.level) ?? [undefined];
      for (const level of levels) {
        for (const m of sheetOf(source, level).marks) {
          if (m.ringed.length > 0) ringed++;
          else unringed.add(m.code);
        }
      }
    }
    expect(ringed).toBeGreaterThan(0);
    // Whole-plan and sheet-level warnings: no element statement contains their span.
    expect([...unringed].sort()).toEqual([
      "W_DRAWING_OVERFLOW",
      "W_NO_ENTRANCE",
      "W_SCALE_OVERFLOW",
      "W_SCALE_WITHOUT_PAPER",
    ]);
  }, 120000);
});

describe("preview --review: imported files", () => {
  it("numbers review marks by first expansion of each file, then by source within it", () => {
    const room = "room id=r at (0,0) size 1000x1000 uses bedroom";
    const plan = (body: string) => `plan "P" {\n${body}\n}`;
    const calls = "place z() as left at (0,0)\nplace a() as right at (0,0)";
    const main = plan(`import "a.arch" as a\nimport "z.arch" as z\n${calls}`);
    // The first warning raised is the overlap in a.arch, but z.arch was placed first.
    for (const prefix of ["", "# padding\n"]) {
      const world = core.makeVirtualWorld({ "a.arch": plan(room), "z.arch": plan(prefix + room) });
      const result = reviewSheetAndWarnings(main, { world });
      if ("kind" in result) throw new Error(result.kind);
      const { marks } = result.sheet;
      expect(marks.map((m) => [m.n, m.file, m.code])).toEqual([
        [1, "z.arch", "W_BEDROOM_NO_WINDOW"],
        [2, "z.arch", "W_ROOM_DISCONNECTED"],
        [3, "z.arch", "W_ROOM_TOO_SMALL"],
        [4, "a.arch", "W_BEDROOM_NO_WINDOW"],
        [5, "a.arch", "W_ROOM_DISCONNECTED"],
        [6, "a.arch", "W_ROOM_OVERLAP"],
        [7, "a.arch", "W_ROOM_TOO_SMALL"],
        [8, undefined, "W_NO_ENTRANCE"],
      ]);
      expect(marks[0]!.span).toEqual([11 + prefix.length, 11 + prefix.length + room.length]);
      expect(marks[3]!.span).toEqual([11, 11 + room.length]);
      expect(marks[5]!.ringed.map((r) => r.id)).toEqual(["right.r", "left.r"]);
      expect(result.warnings.map((d) => [d.file, d.code])).toEqual(marks.map((m) => [m.file, m.code]));
    }
    const inline = plan(`component a() { ${room} }\ncomponent z() { ${room} }\n${calls}`);
    const result = reviewSheetAndWarnings(inline);
    if ("kind" in result) throw new Error(result.kind);
    const disconnected = result.sheet.marks.filter((m) => m.code === "W_ROOM_DISCONNECTED");
    expect(disconnected.map((m) => m.ringed[0]?.id)).toEqual(["right.r", "left.r"]);
  });

  it("numbers files without elements by first warning after the drawn files and before spanless marks", () => {
    const world = core.makeVirtualWorld({
      "m.arch": 'plan "M" {\nsection A (500,-900)->(500,1900) look east\nroom id=r at (0,0) size 3000x3000\n}',
      "unused.arch": 'plan "Unused" {\ncomponent extra() { while 0 { column at (0,0) size 100x100 } }\n}',
    });
    const source = 'plan "P" {\nimport "m.arch" as m\nimport "unused.arch": extra\nplace m() as one at (0,0)\n}';
    const sheet = buildReviewSheet(source, { world });
    if ("kind" in sheet) throw new Error(sheet.kind);
    // Only m.arch contributes an element. The unused component warns before the entry's
    // import does, even though that import starts earlier in its own file.
    expect(sheet.marks.map((m) => [m.n, m.file, m.code])).toEqual([
      [1, "m.arch", "W_ROOM_DISCONNECTED"],
      [2, "unused.arch", "W_WHILE_DEPRECATED"],
      [3, undefined, "W_IMPORT_SECTION"],
      [4, undefined, "W_NO_ENTRANCE"],
    ]);
    expect(sheet.marks[2]!.span).toEqual([11, 31]);
    expect(sheet.marks[3]!.span).toBeUndefined();
  });

  it("guards the overlap fallback when copied diagnostics lack private owners", () => {
    const name = "x".repeat(250);
    const room = (id: string, x: number) => `room id=${id} at (${x},0) size 4000x3000 label "${name}${id}"`;
    const source = `plan "P" {\n${room("a", 0)}\n${room("b", 3000)}\nimport "c.arch" as c\nplace c() as t at (9000,0)\n}`;
    const world = core.makeVirtualWorld({ "c.arch": `plan "C" {\n${room("c", 0)}\n}` });
    const plain = core.compile(source, { world, noCache: true });
    const note = plain.diagnostics.find((d) => d.code === "W_ROOM_OVERLAP")?.relatedSpans?.[0];
    expect(note?.span).toEqual({ start: 11, end: 11 + room("c", 0).length });
    // Re-read the real diagnostics without the WeakMap keyed by the original span objects.
    const spy = vi
      .spyOn(core, "compile")
      .mockReturnValueOnce({ ...plain, diagnostics: structuredClone(plain.diagnostics) });
    try {
      const result = reviewSheetAndWarnings(source, { world });
      expect(spy).toHaveBeenCalled();
      if ("kind" in result) throw new Error(result.kind);
      const imported = result.sheet.marks.find((m) => m.file === "c.arch");
      expect(imported?.span).toEqual([11, 11 + room("c", 0).length]);
      const overlap = result.sheet.marks.find((m) => m.code === "W_ROOM_OVERLAP");
      expect(overlap?.ringed.map((r) => r.id)).toEqual(["b", "a"]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("preview --review: one mark per warning, and no ring on a guess (red-team probes)", () => {
  const probe = (name: string): { source: string; sheet: ReviewSheet; warnings: number } => {
    const source = readFileSync(`test/review-sheet/${name}.arch`, "utf8");
    const compiled = compile(source, { noCache: true }).diagnostics.filter((d) => d.severity === "warning");
    return { source, sheet: sheetOf(source), warnings: compiled.length + lint(source).length };
  };
  const repeated = (m: ReviewSheet["marks"][number]): number | undefined =>
    m.unringed?.reason === "repeated" ? m.unringed.copies : undefined;

  it("a for loop: two identical warnings ring the two rooms they are about, never the reachable one", () => {
    const { sheet, warnings, source } = probe("p2-for");
    expect(warnings).toBe(2);
    expect(sheet.marks).toHaveLength(2);
    expect(sheet.marks.map((m) => [m.code, m.ringed.map((r) => r.id), repeated(m)])).toEqual([
      ["W_ROOM_DISCONNECTED", ["room_2"], undefined],
      ["W_ROOM_DISCONNECTED", ["room_3"], undefined],
    ]);
    // The room the door opens into is reachable: nothing rings it.
    const reachable = describePlan(source)
      .access.rooms.filter((r) => r.reachable)
      .map((r) => r.id);
    expect(reachable.length).toBeGreaterThan(0);
    for (const m of sheet.marks) for (const r of m.ringed) expect(reachable).not.toContain(r.id);
    expect(sheet.svg).not.toContain("in a repeated statement");
  });

  it("furniture in a loop: eight warnings, eight marks, each on its own copy", () => {
    const { sheet, warnings } = probe("p10-loopfurn");
    expect(warnings).toBe(8);
    expect(sheet.marks.map((m) => [m.code, m.ringed.map((r) => r.id), repeated(m)])).toEqual([
      ["W_FURNITURE_OVERLAP", ["chair_2"], undefined],
      ["W_FURNITURE_OVERLAP", ["chair_4"], undefined],
      ["W_FURNITURE_OVERLAP", ["chair_6"], undefined],
      ["W_SEAT_FACING_AWAY", ["chair_2"], undefined],
      ["W_SEAT_FACING_AWAY", ["chair_4"], undefined],
      ["W_SEAT_FACING_AWAY", ["chair_6"], undefined],
      ["W_FURNITURE_OVERLAP", ["chair_7"], undefined],
      ["W_SEAT_FACING_AWAY", ["chair_7"], undefined],
    ]);
  });

  it("a component placed twice: each warning rings its own placement, an overlap both of its rooms", () => {
    const { sheet, warnings } = probe("p3-place");
    expect(warnings).toBe(6);
    expect(sheet.marks.map((m) => [m.code, m.channel, m.ringed.map((r) => r.id), repeated(m)])).toEqual([
      ["W_ROOM_DISCONNECTED", "lint", ["p1.room"], undefined],
      ["W_ROOM_DISCONNECTED", "lint", ["p2.room"], undefined],
      ["W_ROOM_OVERLAP", "compile", ["p1.room", "hall"], undefined],
      ["W_ROOM_OVERLAP", "compile", ["p2.room", "hall"], undefined],
      ["W_WC_SIDE_CLEARANCE", "lint", ["p1.wc_1"], undefined],
      ["W_WC_SIDE_CLEARANCE", "lint", ["p2.wc_1"], undefined],
    ]);
    expect(sheet.crops.map((c) => c.element.id)).toEqual(["p1.wc_1", "p2.wc_1"]);
  });

  it("a room overlap whose rooms one loop made rings both and says no more, two of one name included", () => {
    const loop = (label: string) => `plan "Loop" {
  units mm
  for i in 0..2 {
    room at (i * 3000, 0) size 4000x4000 label "${label}" uses storage
  }
  wall exterior thickness 200 { (0,0) (7000,0) (7000,4000) (0,4000) close }
}`;
    const overlapOf = (src: string) => {
      const sheet = buildReviewSheet(src);
      if ("kind" in sheet) throw new Error(sheet.kind);
      const mark = sheet.marks.find((m) => m.code === "W_ROOM_OVERLAP")!;
      return { mark, svg: sheet.svg };
    };
    const own = overlapOf(loop("Bay {i}"));
    expect(own.mark.message).toBe('Rooms "Bay 0" and "Bay 1" overlap');
    expect(own.mark.ringed).toHaveLength(2);
    expect(own.mark.unringed).toBeUndefined();
    expect(own.svg).not.toContain("so that room is not ringed");
    const same = overlapOf(loop("Bay"));
    expect(same.mark.ringed.map((r) => r.id)).toEqual(["room_2", "room_1"]);
    expect(same.mark.unringed).toBeUndefined();
  });

  it("a room overlap rings both rooms, and the compile warning is carried as plain preview carries it", () => {
    const { sheet, warnings } = probe("p7-overlap");
    expect(warnings).toBe(4);
    const overlap = sheet.marks.find((m) => m.code === "W_ROOM_OVERLAP")!;
    expect(overlap.channel).toBe("compile");
    expect(overlap.ringed.map((r) => r.id).sort()).toEqual(["a", "b"]);
    expect(sheet.diagnostics.map((d) => d.code)).toEqual(["W_ROOM_OVERLAP"]);
  });

  it.each([
    ["at the start", (c: string, x: string) => c + x],
    ["past the cut", (c: string, x: string) => x + c],
  ])("rings both rooms of an overlap whose message quotes their long names cut, unlike %s", (_, name) => {
    const x = "x".repeat(250);
    const sheet = buildReviewSheet(`plan "Long" {
  room id=a at (0,0) size 4000x3000 label "${name("A", x)}"
  room id=b at (3000,0) size 4000x3000 label "${name("B", x)}"
}`);
    if ("kind" in sheet) throw new Error(sheet.kind);
    const mark = sheet.marks.find((m) => m.code === "W_ROOM_OVERLAP")!;
    expect(mark.message).toContain("…");
    expect(mark.ringed.map((r) => r.id).sort()).toEqual(["a", "b"]);
    expect(mark.unringed).toBeUndefined();
  });

  it("300 warnings: every one is a mark, the close-ups stop at 24 and the rest are listed", () => {
    const { sheet, warnings } = probe("p8-many");
    expect(sheet.marks).toHaveLength(warnings);
    expect(sheet.crops).toHaveLength(REVIEW_MAX_CROPS);
    const cropped = new Set(sheet.crops.flatMap((c) => c.n));
    const furniture = sheet.marks.filter((m) => m.ringed.some((r) => r.kind === "furniture")).map((m) => m.n);
    expect(sheet.cropsOmitted).toEqual(furniture.filter((n) => !cropped.has(n)));
    expect(sheet.cropsOmitted.length).toBeGreaterThan(0);
    const pieces = new Set(sheet.marks.flatMap((m) => m.ringed.filter((r) => r.kind === "furniture").map((r) => r.id)));
    expect(sheet.svg).toContain(`+${pieces.size - REVIEW_MAX_CROPS} close-ups not drawn`);
    // The crop strip is bounded: the sheet's height is the plan, the legend and at most 24 tiles.
    const h = Number(/viewBox="0 0 1600 ([\d.]+)"/.exec(sheet.svg)![1]);
    expect(h).toBeLessThan(40000);
  }, 60000);
});

describe("preview --review: the CLI", () => {
  it("writes the PNG and reports marks and crops, exit 0", async () => {
    const out = join(mkdtempSync(join(tmpdir(), "arch-review-")), "fixture.review.png");
    const r = await run(["preview", FIXTURE, "--review", "-o", out, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j).toMatchObject({ ok: true, format: "png", review: true, rings: 5 });
    expect(j.marks.map((m: { code: string }) => m.code)).toHaveLength(5);
    expect(j.crops.map((c: { n: number[] }) => c.n)).toEqual([[2], [3], [4], [5]]);
    expect(j.cropsOmitted).toEqual([]);
    expect(j.marks[0]).toMatchObject({ n: 1, code: "W_ROOM_DISCONNECTED", line: 15, col: 3 });
    expect(existsSync(out)).toBe(true);
    expect(j.bytes).toBeGreaterThan(0);
  }, 60000);

  it("refuses --ascii, --view and --overlay beside it (exit 3), and a bad --level", async () => {
    for (const extra of [["--ascii"], ["--view", "axon"], ["--overlay", "circulation"]]) {
      const r = await run(["preview", FIXTURE, "--review", ...extra]);
      expect(r.status).toBe(3);
      expect(r.stderr).toContain("--review cannot be combined with");
    }
    expect((await run(["preview", FIXTURE, "--review", "--level", "2"])).status).toBe(3);
  }, 60000);

  it("reports compile()'s warnings in diagnostics, as plain preview does", async () => {
    const out = join(mkdtempSync(join(tmpdir(), "arch-review-")), "p7.review.png");
    const p7 = "test/review-sheet/p7-overlap.arch";
    const review = JSON.parse((await run(["preview", p7, "--review", "-o", out, "--json"])).stdout);
    const plain = JSON.parse((await run(["preview", p7, "-o", `${out}.plain.png`, "--json"])).stdout);
    expect(review.diagnostics).toEqual(plain.diagnostics);
    expect(review.diagnostics.map((d: { code: string }) => d.code)).toEqual(["W_ROOM_OVERLAP"]);
  }, 60000);

  it("a broken plan fails like preview, exit 2", async () => {
    const r = await run(["preview", "-", "--review", "--json"], 'plan "B" { units mm room at (0,0) size 0x3000 }');
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).diagnostics[0].code).toBe("E_ROOM_SIZE");
  }, 60000);
});

describe("review wall rings (RM9.673)", () => {
  const wall = (points: string) => {
    const s = sheetOf(`plan "P" { grid 100
      wall id=p exterior thickness 210 { ${points} }
    }`);
    const mark = s.marks.find((m) => m.code === "W_GRID_SNAPPED")!;
    const start = s.svg.indexOf('<g id="rv-rings">');
    const rings = s.svg.slice(start, s.svg.indexOf("</g>", start));
    return { box: mark.ringed[0]!.box, paths: [...rings.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]) };
  };

  it.each(["cw", "ccw"])("follows the %s arc on both strokes and includes its bulge in the mark", (dir) => {
    const { box, paths } = wall(`(0,0) arc (4000,0) radius 2500 ${dir}`);
    const path = `M0 0A2500 2500 0 0 ${dir === "cw" ? 1 : 0} 4000 0`;
    expect(paths).toEqual([path, path]);
    expect(wall(`(0,0) arc (4000,0) radius 2500 ${dir} close`).paths).toEqual([path, path]);
    // Half-chord 2000, centre offset 1500, sagitta 1000. The pad is the same on both axes.
    expect(box.h - (box.w - 4000)).toBeCloseTo(1000, 1);
    expect(box.y - box.x).toBeCloseTo(dir === "cw" ? -1000 : 0, 1);
  });

  it("marks each placed copy in its own frame and reverses the sweep on reflection", () => {
    const s = sheetOf(`plan "Copies" { grid 100
      component wing() { wall id=p exterior thickness 210 { (0,0) arc (4000,0) radius 2500 cw } }
      place wing() as left at (0,0) rotate 90
      place wing() as right at (9000,0) mirror x
    }`);
    expect(s.marks.flatMap((m) => m.ringed.map((r) => r.id))).toEqual(["left.p", "right.p"]);
    expect(s.svg).toContain('d="M0 0A2500 2500 0 0 1 0 4000"');
    expect(s.svg).toContain('d="M9000 0A2500 2500 0 0 0 5000 0"');
  });

  it("covers the long sweep on the selected upper storey", () => {
    const s = sheetOf(
      `plan "Upper" { grid 100
      level 0 { room id=a at (0,0) size 4000x4000 }
      level 1 { wall id=p exterior thickness 210 { (0,0) arc (4000,0) radius 2500 cw major } }
    }`,
      1,
    );
    const box = s.marks[0]!.ringed[0]!.box;
    // Both horizontal extremes, and 1500 + 2500 above the chord, plus the same pad.
    expect(box.w - box.h).toBeCloseTo(1000, 1);
    expect(box.y).toBeLessThan(-4000);
    expect(s.svg).toContain(
      'd="M0 0A2500 2500 0 0 1 317.79 -3349.37A2500 2500 0 0 1 3682.21 -3349.37A2500 2500 0 0 1 4000 0"',
    );
  });

  it("keeps a straight wall's chord and a mixed wall's straight legs and closure", () => {
    expect(wall("(0,0) (4000,0)").paths).toEqual(["M0 0L4000 0", "M0 0L4000 0"]);
    const { paths } = wall("(0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) close");
    const path = "M0 0L4000 0A2000 2000 0 0 1 6000 2000A2000 2000 0 0 1 4000 4000L0 4000Z";
    expect(paths).toEqual([path, path]);
  });
});
