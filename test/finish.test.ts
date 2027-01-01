/** finish law 4 — no core path moved; finish law 6 — a source that does not compile is returned untouched; finish — fill only what is missing; choosing the sheet; an authored sheet is kept; stages; edge layouts; the title; the notes rows. The rest of the former single file (FT3c). */

import fc from "fast-check";
import { describe as suite, expect, it, vi } from "vitest";
import { titleValueFits } from "../src/title-fit.js";
import { escapeStr } from "../src/expr-source.js";
import { codesOf, fittedProject, sheetStage } from "../src/finish.js";
import {
  compile,
  describe as describePlan,
  FINISH_STAGES,
  FINISH_STAGES_AVAILABLE,
  finish,
  format,
  lint,
} from "../src/index.js";
import * as parser from "../src/parser.js";
import { PAPER_SIZES } from "../src/sheet.js";
import { AUTHORS_HEIGHT, BASELINE, SEMANTIC_BASELINE } from "./byte-identity-baseline.js";
import { type CompilerApi, allStoreysDigestWith, semanticDigestWith } from "./helpers/byte-identity-digest.js";
import { heightFreeSource } from "./helpers/height-free-source.js";
import {
  BARE,
  errorsOf,
  isSubsequence,
  NAMES,
  overflows,
  SHELL,
  srcOf,
  world,
  wroteSheet,
} from "./helpers/finish-shared.js";
import { runs } from "./setup/fast-check.js";

/**
 * `finish()` — the sheet stage (`docs/adr/0024-finish-as-explicit-transform.md`). The
 * furnish stage is pinned in `test/finish-furnish.test.ts`; the laws over the examples
 * below run both stages, and a case about one sheet decision asks for `only: "sheet"`.
 *
 * Laws 4 and 6 are named in the suite titles below; laws 1, 3 and 5 are in
 * `test/finish-corpus-laws.test.ts` and law 2 in `test/finish-never-worse.test.ts`.
 * The corpus is every shipped example,
 * read from the directory rather than listed, so a new example is covered without an edit
 * here; the generated corpus is in `test/fuzz.test.ts`.
 */

suite("finish law 4 — no core path moved: every example renders, describes and lints as before", () => {
  const API: CompilerApi = { compile, describe: describePlan, lint };
  const authorsHeight = new Set(AUTHORS_HEIGHT);
  const measured = (name: string): string => (authorsHeight.has(name) ? heightFreeSource(srcOf(name)) : srcOf(name));

  it("covers the whole baseline", () => {
    // 31 since `sheet-notes` was added (a new row, not a re-measured one); 34 with the office, cafe and classroom;
    // 35 with `remodel` (B3b); 36 with `turning-stair` (S2); 37 with `knob-flat` (P4); 38 with `courtyard-family` (RM8.5).
    expect(BASELINE.length).toBe(38);
    expect(SEMANTIC_BASELINE.length).toBe(38);
  });

  for (const [name, sha] of BASELINE)
    it(`${name}: SHA-256 of every storey's SVG + describe() + lint() is the pinned one`, () => {
      // Finishing first is the point: a transform that left state behind in a stage memo
      // would move the digest of the plan it was called on.
      finish(srcOf(name), { world, reissue: true });
      expect(allStoreysDigestWith(API, measured(name), { world })).toBe(sha);
    }, 120000);

  for (const [name, sha] of SEMANTIC_BASELINE)
    it(`${name}: describe() + lint() are the pinned ones`, () => {
      expect(semanticDigestWith(API, measured(name), { world })).toBe(sha);
    }, 30_000);
});

suite("finish law 6 — a source that does not compile is returned untouched", () => {
  for (const [what, src] of [
    ["a parse error", `plan "X" {\n  units mm\n  room at (0,0) size\n}\n`],
    [
      "a resolve error",
      `plan "X" {\n  units mm\n  room id=a at (0,0) size 0x0\n  door on nowhere at 50% width 900\n}\n`,
    ],
    ["no plan at all", "this is not a plan"],
    ["the empty string", ""],
  ] as const)
    it(`${what}`, () => {
      expect(errorsOf(src).length).toBeGreaterThan(0);
      const r = finish(src, { reissue: true });
      expect(r.source).toBe(src);
      expect(r.changed).toBe(false);
      expect(r.changes).toEqual([]);
      expect(r.unresolved.length).toBeGreaterThan(0);
    });
});

// These two laws read the same first pass. Keep only its immutable source text.
const finished = new Map<string, string>();
function finishedExample(name: string): string {
  const hit = finished.get(name);
  if (hit !== undefined) return hit;
  const source = finish(srcOf(name), { world }).source;
  finished.set(name, source);
  return source;
}

suite("finish — fill only what is missing, delete nothing", () => {
  it("a bare plan gains all six statements, on a sheet it fits", () => {
    const r = finish(BARE, { only: "sheet" });
    expect(r.changes.map((c) => c.statement)).toEqual(["paper", "scale", "dims", "schedule", "legend", "title"]);
    expect(r.changes.every((c) => c.kind === "added" && c.stage === "sheet")).toBe(true);
    expect(r.source).toContain("  paper A4 landscape\n  scale 1:50\n  dims auto all\n  schedule rooms\n  legend\n");
    expect(r.source).toContain(`  title { project "Bare" }\n}\n`);
    expect(describePlan(r.source).sheet).toEqual({
      paper: "A4",
      orientation: "landscape",
      scale_denominator: 50,
      scale_auto: false,
      fits: true,
    });
  });

  it("adds plain schedule rooms when the room stamps already show the schedule's net areas", () => {
    const { source } = finish(`plan "Room schedule" {
  wall exterior thickness 300 { (0,0) (6500,0) (6500,3800) (0,3800) close }
  wall interior thickness 300 { (3000,0) (3000,3800) }
  room id=a at (0,0) size 3000x3800 label "West"
  room id=b at (3000,0) size 3500x3800 label "East"
}`);
    expect(
      source
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("schedule ")),
    ).toEqual(["schedule rooms"]);

    const { svg } = compile(source);
    const text = [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
    const heading = text.indexOf("NET AREA (m²)");
    expect(heading).toBeGreaterThan(-1);
    for (const [room, expectedNet, stamp] of [
      ["West", "9.45", "9.5"],
      ["East", "11.20", "11.2"],
    ] as const) {
      // Each schedule row prints the room name, centreline area, then net area.
      const net = text[text.indexOf(room, heading) + 2];
      expect(net).toBe(expectedNet);
      expect(text[text.indexOf(room) + 1]).toBe(`${stamp} m²`);
    }
    expect(text.filter((value) => value === "Room areas net of walls (* room outline)")).toHaveLength(1);
  });

  for (const name of NAMES)
    it(`${name}: every authored byte survives, in order`, () => {
      const src = srcOf(name);
      const source = finishedExample(name);
      expect(isSubsequence(src, source)).toBe(true);
      for (const line of src.split("\n")) if (line.trim().startsWith("#")) expect(source).toContain(line);
    }, 30_000);

  it("the title block invents no date and no author: the project is the plan's own name", () => {
    const r = finish(BARE);
    const title = r.changes.find((c) => c.statement === "title")!;
    expect(title.text).toBe(`title { project "Bare" }`);
    expect(r.source).not.toMatch(/drawn_by|date /);
  });

  it("an authored title, dim, axes and north are left exactly as written", () => {
    const src = `plan "Kept" {
  units mm
  north right
${SHELL}
  axes { x at 0, 6000 y at 0, 4000 }
  dim (0,-100)->(6000,-100) offset 300
  title { drawn_by "Someone" }
}
`;
    const r = finish(src);
    expect(isSubsequence(src, r.source)).toBe(true);
    expect(r.changes.map((c) => c.statement)).not.toContain("title");
    expect(r.changes.map((c) => c.statement)).not.toContain("dims");
    expect(r.source).toContain(`title { drawn_by "Someone" }`);
    expect(r.source).not.toContain("dims auto");
    expect(r.unresolved.some((u) => u.statement === "dims" && u.reason.includes("hand-written"))).toBe(true);
  });

  it("a plan with no name gets no title block, and says so", () => {
    const r = finish(BARE.replace(`"Bare"`, `""`));
    expect(r.changes.map((c) => c.statement)).not.toContain("title");
    expect(r.unresolved.some((u) => u.statement === "title")).toBe(true);
  });

  it("keeps the file's own line endings and indentation", () => {
    const crlf = BARE.replace(/\n/g, "\r\n").replace(/^ {2}/gm, "\t");
    const r = finish(crlf);
    expect(r.changed).toBe(true);
    expect(r.source.replace(/\r\n/g, "")).not.toContain("\n");
    expect(r.source).toContain("\tpaper A4 landscape\r\n\tscale 1:50\r\n");
    expect(r.source).toContain(`\ttitle { project "Bare" }\r\n}`);
  });

  it("finishes a plan written on one line", () => {
    const src = `plan "One" { units mm ${SHELL.replace(/\n\s*/g, " ")} }`;
    const r = finish(src);
    expect(r.changed).toBe(true);
    expect(errorsOf(r.source)).toEqual([]);
    expect(isSubsequence(src, r.source)).toBe(true);
    expect(finish(r.source).source).toBe(r.source);
  });

  it("puts `paper` on the line above an authored `scale`, and `scale` below an authored `paper`", () => {
    const withScale = finish(BARE.replace("  north up\n", "  scale 1:100   # issued scale\n  north up\n"));
    expect(withScale.source).toContain("  paper A4 landscape\n  scale 1:100   # issued scale\n");
    expect(withScale.changes.map((c) => c.statement)).not.toContain("scale");
    const withPaper = finish(BARE.replace("  north up\n", "  paper A3   # the office plotter\n  north up\n"));
    expect(withPaper.source).toContain("  paper A3   # the office plotter\n  scale 1:50\n");
    expect(withPaper.changes.map((c) => c.statement)).not.toContain("paper");
  });

  it("adds no `legend` that would draw nothing, however deep the notes make the table band (SR7.34)", () => {
    // No wall, ground or floor pattern, status or window kind: the plain legend lists nothing (the
    // WC is a fixture). Three notes fill the band, which the gate must not read as legend rows.
    const src = `plan "N" {
  units mm
  room id=a at (0,0) size 4000x3000 label "WC" uses wc
  furniture wc at (500,500) size 400x700
  notes "One." "Two." "Three."
}
`;
    const r = finish(src, { only: "sheet" });
    expect(r.changes.map((c) => c.statement)).not.toContain("legend");
    expect(r.source).not.toMatch(/^ {2}legend\b/m);
    // With a wall it has a hatch to list, and the legend is added.
    const walled = src.replace(
      "  notes",
      "  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  notes",
    );
    expect(finish(walled, { only: "sheet" }).changes.map((c) => c.statement)).toContain("legend");
  });
});

suite("finish — choosing the sheet", () => {
  const plan = (w: number, h: number): string =>
    `plan "P" {\n  units mm\n  wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n  room id=r at (0,0) size ${w}x${h} label "Hall" uses living\n}\n`;
  const sheetOf = (src: string) => describePlan(finish(src).source).sheet;

  it("picks the finest scale before the smallest sheet, and A0 only when A4–A1 hold nothing", () => {
    const sizes: string[] = [];
    for (const w of [5000, 12000, 30000, 60000, 150000, 400000]) {
      const sheet = sheetOf(plan(w, Math.round(w * 0.6)))!;
      expect(sheet.fits && sheet.drawing_fits !== false, `${w} mm`).toBe(true);
      sizes.push(`${sheet.paper} 1:${sheet.scale_denominator}`);
    }
    // 1:50 is kept for as long as any sheet up to A1 holds it; A0 never appears before 1:500 does.
    expect(sizes[0]).toBe("A4 1:50");
    expect(sizes.filter((s) => s.endsWith("1:50")).length).toBeGreaterThan(1);
    const firstA0 = sizes.findIndex((s) => s.startsWith("A0"));
    if (firstA0 >= 0)
      for (const s of sizes.slice(0, firstA0)) expect(PAPER_SIZES.slice(0, 4)).toContain(s.split(" ")[0]);
  });

  it("prefers landscape on a tie and portrait only when landscape does not hold the drawing", () => {
    expect(sheetOf(plan(6000, 4000))).toMatchObject({ paper: "A4", orientation: "landscape" });
    expect(sheetOf(plan(3000, 7000))).toMatchObject({ paper: "A4", orientation: "portrait" });
  });

  it("uses `dims auto overall` when the short facade is under 60 mm on paper, `all` otherwise", () => {
    const narrow = finish(plan(9000, 2500)); // 2700 mm outer at 1:50 = 54 mm
    expect(narrow.changes.find((c) => c.statement === "dims")?.text).toBe("dims auto overall");
    const wide = finish(plan(9000, 4000));
    expect(wide.changes.find((c) => c.statement === "dims")?.text).toBe("dims auto all");
  });

  it("reports, and adds no paper, when nothing up to A0 at 1:500 holds the drawing", () => {
    const r = finish(plan(900000, 700000));
    expect(r.changes.map((c) => c.statement)).not.toContain("paper");
    expect(r.changes.map((c) => c.statement)).not.toContain("scale");
    expect(r.unresolved.some((u) => u.statement === "paper")).toBe(true);
    expect(finish(r.source).source).toBe(r.source);
  });

  it("sizes a multi-storey plan for the largest storey, not the first", () => {
    const storey = (n: number, w: number, h: number): string =>
      `  level ${n} {\n    wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n    room id=r at (0,0) size ${w}x${h} label "Floor" uses living\n  }\n`;
    const small = `plan "Tower" {\n  units mm\n${storey(1, 6000, 4000)}${storey(2, 6000, 4000)}}\n`;
    const grown = `plan "Tower" {\n  units mm\n${storey(1, 6000, 4000)}${storey(2, 30000, 20000)}}\n`;
    const a = finish(small);
    const b = finish(grown);
    expect(describePlan(a.source).sheet).toMatchObject({ paper: "A4", scale_denominator: 50 });
    const sheet = describePlan(b.source).sheet!;
    expect(`${sheet.paper} 1:${sheet.scale_denominator}`).not.toBe("A4 1:50");
    expect(sheet.fits && sheet.drawing_fits !== false).toBe(true);
    expect(overflows(b.source)).toEqual([]);
    expect(compile(b.source, { noCache: true }).pages?.length).toBe(2);
  });
});

suite("finish — an authored sheet is kept unless reissue is asked for", () => {
  // 20 × 14 m on A4 at 1:50: it cannot fit.
  const TIGHT = `plan "Tight" {
  units mm
  paper A4 landscape
  scale 1:50
  wall id=w exterior thickness 200 { (0,0) (20000,0) (20000,14000) (0,14000) close }
  room id=r at (0,0) size 20000x14000 label "Hall" uses living
}
`;

  it.each(["\n", "\r\n"])("reissues the value tokens around comments with %j line endings", (eol) => {
    const opts = { only: "sheet", reissue: true } as const;
    const lines = (...parts: string[]) => parts.join(eol);
    const scale = lines("scale 1: # 留下", " 10");
    const paper = lines("paper A4 # 纸张", " portrait");
    for (const sheet of [scale, lines(paper, "scale 1:50"), lines(paper, scale)]) {
      const src = lines('plan "P" {', sheet, "wall exterior thickness 200 { (0,0) (30000,0) }", "}");
      const r = finish(src, opts);
      expect(r.changed).toBe(true);
      expect(r.unresolved).toEqual([]);
      expect(r.source).toContain(sheet.replace(" 10", " 50").replace("A4", "A1").replace("portrait", "landscape"));
      expect(r.source.match(/#[^\n]*/g)).toEqual(src.match(/#[^\n]*/g));
      for (const c of r.changes.filter((c) => c.kind === "replaced")) {
        expect(src.slice(c.span.start, c.span.end)).toBe(c.from);
        expect(r.source).toContain(c.text);
      }
      expect(compile(r.source).diagnostics).toEqual([]);
      expect(lint(r.source)).toEqual([]);
      expect(finish(r.source, opts).source).toBe(r.source);
    }
  });

  it.each(["paper", "scale"] as const)("reports a refused %s replacement without touching its text", (setting) => {
    const src = TIGHT.replace("scale 1:50", "scale 1: # keep me\n  10");
    const parsed = parser.parse(src);
    const field = setting === "paper" ? "paperSpan" : "scaleSpan";
    const span = parsed.plan![field]!;
    const original = src.slice(span.start, span.end);
    const codes = codesOf(src, {}, new Map());
    expect(codes.errors).toBe(false);
    // The current grammar always gives a complete span. Simulate a future
    // clause in that span with one extra token, without changing the memo.
    const end = src.indexOf(setting === "paper" ? "scale" : "wall", span.end) + (setting === "paper" ? 5 : 4);
    const spy = vi.spyOn(parser, "parse").mockReturnValueOnce({
      ...parsed,
      plan: { ...parsed.plan!, [field]: { ...span, end } },
    });
    try {
      const r = sheetStage(src, {}, true, (s) => (s === src ? codes : codesOf(s, {}, new Map())));
      expect(
        r.unresolved.some((u) =>
          u.reason.includes(`the ${setting} values could not be replaced without losing authored text`),
        ),
      ).toBe(true);
      expect(r.changes.some((c) => c.kind === "replaced")).toBe(false);
      expect(r.source).toContain(original);
      expect(r.source).toContain("scale 1: # keep me\n  10");
    } finally {
      spy.mockRestore();
    }
  });

  it("without reissue nothing is added and the misfit is reported", () => {
    const r = finish(TIGHT, { only: "sheet" });
    expect(r.source).toBe(TIGHT);
    expect(r.changed).toBe(false);
    expect(r.unresolved.some((u) => u.statement === "paper" && u.reason.includes("--reissue"))).toBe(true);
  });

  it("reissue keeps the authored scale when a larger sheet holds it, and replaces only paper", () => {
    const r = finish(TIGHT, { reissue: true });
    const replaced = r.changes.filter((c) => c.kind === "replaced");
    expect(replaced.map((c) => c.statement)).toEqual(["paper"]);
    expect(replaced[0]!.from).toBe("paper A4 landscape");
    expect(r.source).toContain("scale 1:50");
    expect(overflows(r.source)).toEqual([]);
    expect(finish(r.source, { reissue: true }).source).toBe(r.source);
  });

  it("reissue replaces paper and scale — and no other authored statement — when no sheet holds the scale", () => {
    const src = TIGHT.replace("scale 1:50", "scale 1:5").replace(
      /}\n$/,
      `  title { drawn_by "A" }\n  dims auto walls\n}\n`,
    );
    const r = finish(src, { reissue: true });
    expect(
      r.changes
        .filter((c) => c.kind === "replaced")
        .map((c) => c.statement)
        .sort(),
    ).toEqual(["paper", "scale"]);
    expect(r.source).toContain(`title { drawn_by "A" }`);
    expect(r.source).toContain("dims auto walls");
    expect(overflows(r.source)).toEqual([]);
  });

  it("gives up the margin tables before the authored sheet, and names what it left out", () => {
    // `furnished-flat` with a legend taller than its schedule, at a scale its sheet holds only
    // without one. A plain `legend` lists no furniture (SR7.34), so the flat as shipped now takes
    // its short legend; ten wall hatches, seven floors and five window kinds make it tall again.
    // 1:38 since card SR7.1e (the fit no longer reserves the bottom margin under the tables, so the
    // sheet holds this legend at the 1:42 it was read at before).
    const floors = ["tile", "paving", "deck", "concrete", "timber", "carpeting", "stone"];
    const kinds = ["fixed", "casement", "tilt", "tilt_turn", "sliding", "casement"];
    let [f, k, w] = [0, 0, 0];
    const tall = srcOf("furnished-flat")
      .replace("  scale 1:50", "  scale 1:38")
      .replace(/^( {2}room id=\S+ .*)$/gm, (line) => `${line} floor ${floors[f++ % floors.length]}`)
      .replace(/^ {2}window on /gm, () => `  window ${kinds[k++]} on `)
      .replace(
        /^( {2}wall id=\S+ +(?:exterior|partition) +thickness \d+) \{/gm,
        (_m, head: string) => `${head} material brick scale ${1 + 0.25 * w++} {`,
      );
    expect([f, k, w]).toEqual([7, 6, 10]);
    expect(overflows(tall)).toEqual([]);
    const r = finish(tall, { world });
    expect(r.changes.map((c) => c.statement)).not.toContain("legend");
    expect(r.unresolved.some((u) => u.statement === "legend" && u.reason.includes("--reissue"))).toBe(true);
    expect(overflows(r.source)).toEqual([]);
  });
});

suite("finish — stages", () => {
  it("declares sheet and furnish, and implements both", () => {
    expect([...FINISH_STAGES]).toEqual(["sheet", "furnish"]);
    expect([...FINISH_STAGES_AVAILABLE].sort()).toEqual([...FINISH_STAGES].sort());
  });

  it("`only: sheet` writes no furniture, and `only: furnish` no sheet statement", () => {
    const sheet = finish(BARE, { only: "sheet" });
    expect(sheet.changed).toBe(true);
    expect(sheet.changes.every((c) => c.stage === "sheet" && c.statement !== "furniture")).toBe(true);
    const furnish = finish(BARE, { only: "furnish" });
    expect(furnish.changed).toBe(true);
    expect(furnish.changes.every((c) => c.stage === "furnish" && c.statement === "furniture")).toBe(true);
  });

  it("a stage this version does not know changes nothing and says so", () => {
    const r = finish(BARE, { only: "landscape" as never });
    expect(r.source).toBe(BARE);
    expect(r.changed).toBe(false);
    expect(r.unresolved[0]!.reason).toContain("not available");
  });

  it("is deterministic", () => {
    expect(finish(BARE)).toEqual(finish(BARE));
  });
});

suite("finish — where the statements land (edge layouts)", () => {
  const trailingBlanks = (s: string): string[] => s.split(/\r?\n/).filter((l) => /[ \t]$/.test(l));
  const EDGES: Record<string, string> = {
    "paper is the last leading setting": `plan "Last" {\n  units mm\n  north up\n  paper A3\n${SHELL}\n}\n`,
    "a setting on the brace line": `plan "X" { paper A4 landscape\n  units mm\n${SHELL}\n}\n`,
    "a statement on the brace line": `plan "Y" { wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=r at (0,0) size 6000x4000 label "Room" uses living\n}\n`,
    "one line": `plan "One" { units mm ${SHELL.replace(/\n\s*/g, " ")} }`,
    "an empty body": `plan "E" {}`,
    "an empty body with a blank": `  plan "E" { }\n`,
    "an empty body over two lines": `plan "E" {\n}\n`,
  };

  it("`scale` is the line directly below its `paper`, before the other settings", () => {
    const r = finish(EDGES["paper is the last leading setting"]!);
    expect(r.source).toContain("  paper A3\n  scale 1:50\n  dims auto all\n  schedule rooms\n  legend\n");
  });

  it("settings follow the authored leading settings when one sits on the brace line", () => {
    const r = finish(EDGES["a setting on the brace line"]!);
    expect(r.source).toContain(`plan "X" { paper A4 landscape\n  scale 1:50\n  units mm\n  dims auto all\n`);
  });

  it("an empty body gets its settings, then the title, then a brace on the plan's own indent", () => {
    const body = (pad: string): string =>
      ["paper A4 landscape", "scale 1:50", "dims auto overall", `title { project "E" }`]
        .map((l) => `${pad}  ${l}\n`)
        .join("");
    expect(finish(EDGES["an empty body"]!).source).toBe(`plan "E" {\n${body("")}}`);
    expect(finish(EDGES["an empty body with a blank"]!).source).toBe(`  plan "E" {\n${body("  ")}  }\n`);
    expect(finish(EDGES["an empty body over two lines"]!).source).toBe(`plan "E" {\n${body("")}}\n`);
  });

  for (const [what, src] of Object.entries(EDGES))
    it(`${what}: compiles, leaves no trailing whitespace, and is a fixpoint — also after fmt`, () => {
      const r = finish(src);
      expect(r.changed).toBe(true);
      expect(errorsOf(r.source)).toEqual([]);
      expect(trailingBlanks(r.source)).toEqual([]);
      expect(finish(r.source).source).toBe(r.source);
      const formatted = format(r.source);
      const again = finish(formatted);
      expect(again.source).toBe(formatted);
      expect(again.changed).toBe(false);
    });

  for (const name of NAMES)
    it(`${name}: fmt, then finish, is a no-op on a finished plan`, () => {
      const formatted = format(finishedExample(name));
      const again = finish(formatted, { world });
      expect(again.source).toBe(formatted);
      expect(again.changed).toBe(false);
    }, 120000);
});

suite("finish — the title's project is the plan's name, exactly", () => {
  const lit = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
  const NAMES_TO_KEEP = [
    "Tab\there",
    'Quote "q"',
    "Back\\slash",
    "Two\nlines",
    "Çatı — 屋頂",
    "C:\\new\\table",
    "bell\u0007 and del\u007f",
  ];
  for (const name of NAMES_TO_KEEP)
    it(`round-trips ${JSON.stringify(name)}`, () => {
      const src = `plan ${lit(name)} {\n  units mm\n${SHELL}\n}\n`;
      expect(parser.parse(src).plan?.name).toBe(name);
      const r = finish(src);
      expect(r.changes.map((c) => c.statement)).toContain("title");
      expect(parser.parse(r.source).plan?.title?.project).toBe(name);
      expect(errorsOf(r.source)).toEqual([]);
      expect(finish(r.source).source).toBe(r.source);
    });
});

suite("finish — the title it writes fits its row: no W_TITLE_OVERFLOW from finish (SR4b.2)", () => {
  const named = (name: string): string => BARE.replace(`plan "Bare"`, `plan "${escapeStr(name)}"`);
  const withCaption = (src: string, caption: string): string =>
    src.replace("  north up\n", `  north up\n  sheet text {\n    project "${caption}"\n  }\n`);
  const overflow = (src: string): string[] =>
    lint(src)
      .filter((d) => d.code === "W_TITLE_OVERFLOW")
      .map((d) => d.message);
  const projectOf = (src: string): string | undefined => parser.parse(src).plan?.title?.project;
  /** A value `finish` wrote for `name`: the name, or a prefix of it with the cut mark after it. */
  const isShortened = (value: string, name: string): boolean =>
    value.endsWith("…") && value.length > 1 && name.startsWith(value.slice(0, -1));
  // The most characters the row holds, found with the rule's own measure, never a retyped count.
  let most = 1;
  while (titleValueFits("x".repeat(most + 1))) most++;

  it("the card's repro: a 26-character name is cut at a word, and the lint-clean plan stays clean", () => {
    const src = named("Twenty-six chars plan name");
    expect(overflow(src)).toEqual([]);
    const r = finish(src);
    const title = r.changes.find((c) => c.statement === "title")!;
    expect(title.text).toBe(`title { project "Twenty-six chars plan…" }`);
    expect(title.reason).toContain("shortened to what its row holds");
    expect(overflow(r.source)).toEqual([]);
    expect(finish(r.source).source).toBe(r.source);
  });

  it("a name as wide as the row is written whole; one character more is shortened", () => {
    const whole = "x".repeat(most);
    expect(projectOf(finish(named(whole)).source)).toBe(whole);
    const over = `${"word ".repeat(most)}`.slice(0, most + 1);
    const r = finish(named(over));
    const value = projectOf(r.source)!;
    expect(isShortened(value, over)).toBe(true);
    // At a word: what follows the kept words in the name is a space.
    expect(over[value.length - 1]).toBe(" ");
    expect(overflow(r.source)).toEqual([]);
  });

  it("a first word wider than the row is cut inside it", () => {
    const name = "y".repeat(most + 4);
    const value = projectOf(finish(named(name)).source)!;
    expect(value).toBe(`${"y".repeat(most - 1)}…`);
  });

  it("a caption `sheet text` writes is judged with the value, as the rule judges that row", () => {
    const src = withCaption(named("Haus am See"), "Bezeichnung des Vorhabens");
    expect(errorsOf(src)).toEqual([]);
    expect(overflow(src)).toEqual([]);
    const r = finish(src);
    expect(projectOf(r.source)).toBe("Haus am…");
    expect(overflow(r.source)).toEqual([]);
  });

  it("a caption no value fits beside adds no title block, and says so", () => {
    const src = withCaption(named("Haus"), "W".repeat(40));
    expect(errorsOf(src)).toEqual([]);
    const r = finish(src);
    expect(r.changes.map((c) => c.statement)).not.toContain("title");
    expect(r.unresolved.find((u) => u.statement === "title")!.reason).toContain("shorten that caption");
    expect(overflow(r.source)).toEqual([]);
  });

  it("the row's limit is the rule's own: found through lint(), never through the shared helper (SR4b.9)", () => {
    // The longest run of `x` W_TITLE_OVERFLOW passes in a written title, with no caption and
    // with a caption `sheet text` writes. A limit `fittedProject` held apart from the rule's,
    // either way, moves one of the four expectations below.
    const titled = (value: string, caption: string | null): string => {
      const src = BARE.replace("  north up\n", `  north up\n  title { project "${value}" }\n`);
      return caption === null ? src : withCaption(src, caption);
    };
    for (const caption of [null, "Bezeichnung des Vorhabens"]) {
      // Bounded: a rule that never fires would otherwise loop for ever.
      const cap = 4 * most;
      let limit = 0;
      while (limit <= cap && overflow(titled("x".repeat(limit + 1), caption)).length === 0) limit++;
      expect(limit, `W_TITLE_OVERFLOW passed every value up to ${cap} characters (${caption})`).toBeLessThanOrEqual(
        cap,
      );
      expect(limit, String(caption)).toBeGreaterThan(1);
      expect(fittedProject("x".repeat(limit), caption)).toBe("x".repeat(limit));
      const cut = fittedProject("x".repeat(limit + 1), caption)!;
      expect(cut).toBe(`${"x".repeat(limit - 1)}…`);
      expect(overflow(titled(cut, caption))).toEqual([]);
    }
  });

  it("a cut keeps whole a mark after its base, ZWJ sequences, skin tones, variation selectors, tag flags and flag pairs (SR4b.7)", () => {
    // Each name puts one of those sequences where a code-point cut would split it; the value
    // keeps the sequence whole or leaves it out. Widths count UTF-16 units, so the padding is
    // measured from `most`, the row's own count. (Not kept whole, by design: conjoining Hangul
    // jamo, virama conjuncts, prepended marks, CR LF: `graphemeBoundaries`, `src/finish.ts`.)
    const y = (n: number): string => "y".repeat(n);
    const cases: Array<[string, string]> = [
      // the card's: `Cafe` + U+0301, where the cut would keep the `e` and drop its accent
      [`${y(most - 5)}Cafe\u{301}teria`, `${y(most - 5)}Caf…`],
      [`${y(most - 2)}e\u{301}abc`, `${y(most - 2)}…`],
      // a ZWJ family: the cut would keep its first person
      [`${y(most - 3)}\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}zz`, `${y(most - 3)}…`],
      // a thumbs-up and its skin-tone modifier
      [`${y(most - 3)}\u{1F44D}\u{1F3FD}zzz`, `${y(most - 3)}…`],
      // a heart and its emoji variation selector
      [`${y(most - 2)}\u{2764}\u{FE0F}zzz`, `${y(most - 2)}…`],
      // an ideograph and its ideographic variation selector (U+E0100–U+E01EF)
      [`${y(most - 3)}\u{8FBB}\u{E0100}zz`, `${y(most - 3)}…`],
      // England's flag: a black flag and its tag characters (U+E0020–U+E007F)
      [`${y(most - 4)}\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}zz`, `${y(most - 4)}…`],
      // two flags: the cut would fall between the second flag's two regional indicators
      [`${y(most - 8)}\u{1F1F3}\u{1F1FF}\u{1F1F3}\u{1F1FF}zz`, `${y(most - 8)}\u{1F1F3}\u{1F1FF}…`],
      [`${y(most - 4)}\u{1F1F3}\u{1F1FF}\u{1F1F3}\u{1F1FF}`, `${y(most - 4)}…`],
      // an odd run of five: two flags, then a lone indicator, which starts a new one, so the cut
      // may fall before it
      [
        `${y(most - 10)}${"\u{1F1F3}\u{1F1FF}".repeat(2)}\u{1F1F3}zz`,
        `${y(most - 10)}${"\u{1F1F3}\u{1F1FF}".repeat(2)}…`,
      ],
    ];
    for (const [name, value] of cases) {
      expect(fittedProject(name, null), JSON.stringify(name)).toBe(value);
      expect(projectOf(finish(named(name), { only: "sheet" }).source)).toBe(value);
    }
  });

  it("a word is cut inside when the whole words would keep under half of what fits (SR4b.8)", () => {
    // The row's example: the word fallback kept only `A`.
    expect(fittedProject("A Supercalifragilisticexpialidocious house", null)).toBe("A Supercalifragilisticex…");
    // ...and the fidelity pair it named: there the whole words keep 16 of the 24 characters that
    // fit, more than half, so both are still cut back to the same words.
    expect(fittedProject("Min Bedroom Flat (faithful)", null)).toBe("Min Bedroom Flat…");
    expect(fittedProject("Min Bedroom Flat (laundered)", null)).toBe("Min Bedroom Flat…");
    // The threshold, from the row's own count: whole words keeping exactly half of the
    // characters that fit are kept; one character fewer and the cut falls inside the next word.
    const fit = most - 1;
    const half = Math.ceil(fit / 2);
    const z = "z".repeat(most * 2);
    expect(fittedProject(`${"x".repeat(half)} ${z}`, null)).toBe(`${"x".repeat(half)}…`);
    const under = `${"x".repeat(half - 1)} ${z}`;
    expect(fittedProject(under, null)).toBe(`${under.slice(0, fit)}…`);
  });

  it("for any name, the title finish writes raises no W_TITLE_OVERFLOW and is the name or its cut", () => {
    const ch = fc.constantFrom(..."abcXYZ 0-–(),.é中W".split(""));
    fc.assert(
      fc.property(fc.string({ unit: ch, minLength: 1, maxLength: 60 }), (name) => {
        fc.pre(name.trim() !== "");
        const r = finish(named(name), { only: "sheet" });
        expect(overflow(r.source), r.source).toEqual([]);
        const value = projectOf(r.source);
        if (value !== undefined) expect(value === name || isShortened(value, name), value).toBe(true);
        expect(fittedProject(name, null)).toBe(value ?? null);
      }),
      { numRuns: runs(25), seed: 4242 },
    );
  });
});

suite("finish — the sheet is fitted on the NOTES and DOOR & WINDOW SCHEDULE rows it will draw", () => {
  // sheet-notes.arch with its `paper`/`scale`/`notes` lines removed, then `n` notes written back.
  const withNotes = (n: number): string => {
    const base = srcOf("sheet-notes")
      .split("\n")
      .filter((l) => !/^\s*(paper|scale|notes)\b/.test(l))
      .join("\n");
    const notes = Array.from({ length: n }, (_, i) => `  notes "Note number ${i} text"`).join("\n");
    return base.replace(/(plan "[^"]*" \{\n)/, `$1${notes}\n`);
  };

  it("a plan whose notes make the band deep still gets a sheet, and it fits", () => {
    const r = finish(withNotes(18), { world, only: "sheet" });
    expect(wroteSheet(r), JSON.stringify(r.unresolved)).toBe(true);
    expect(overflows(r.source)).toEqual([]);
  });
});
