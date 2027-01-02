/** arch transform --scale: what is rewritten, what stays, what is refused, and the write boundary (card RM9.7). */

import { existsSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { scaleSource, type TransformDraft } from "../src/cli/transform.js";
import { impactOf } from "../src/impact.js";
import { sha256Hex } from "../src/cli/source-hash.js";
import { compile, parse } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { mkTmp } from "./helpers/tmp.js";

/**
 * The brief of the 2026-11-18 trial's H2, "make the whole plan a tenth smaller", on a plan written the
 * way that trial's was: rooms on `let`s and literals, doors by distance, a corridor guarded by a `keep`.
 * `validate --strict` passes it as written. It is a substitute: the trial's own plan is not in this
 * repository. Its corridor is wide enough to stay passable a tenth smaller; holding one value while the
 * rest scales (`--keep`) is not part of this command (card RM9.592).
 */
const H2 = `# H2: a small flat, to be made a tenth smaller.
plan "Flat" {
  units mm
  grid 10
  let W = 4000   # living room, wall centre to wall centre
  let D = 5000   # depth of the block
  let CORRIDOR = 1600
  let T = 200    # exterior wall

  # the rooms, corridor in the middle
  room id=living at (0, 0) size W x D label "Living" uses living
  room id=hall right-of living size CORRIDOR x D label "Hall" uses hall
  room id=bed at (W + CORRIDOR, 0) size 3600x3000 label "Bedroom" uses bedroom  # main bedroom
  room id=bath at (W + CORRIDOR, 3000) size 3600x2000 label "Bath" uses bath

  walls from rooms exterior T partition 100
  door id=d_front on living.bottom at center width 1000
  door id=d_hall between living and hall at 2500 from living.top width 900
  door id=d_bed between hall and bed at 1500 from bed.top width 900
  door id=d_bath between hall and bath at 1200 from bath.top width 900
  window id=w_living on living.left at center width 1500
  window id=w_bed on bed.right at center width 1200
  furniture bed in bed anchor top-right flush
  furniture bathtub in bath anchor bottom flush
  keep min clear hall 1200   # the corridor stays passable
}
`;

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkTmp("arch-transform-");
  file = join(dir, "plan.arch");
  writeFileSync(file, H2);
});

const json = (stdout: string): Record<string, any> => JSON.parse(stdout);
/** Replay only the reported edits. Independently compare the original and final declaration spans. */
function checkEdits(before: string, result: Pick<TransformDraft, "changes" | "source" | "lets" | "numbers">): void {
  const starts = [0, ...Array.from(before.matchAll(/\r\n?|\n/g), (m) => m.index! + m[0].length)];
  let end = 0;
  let replay = "";
  for (const { line, col, from, to } of result.changes) {
    const start = starts[line - 1]! + col - 1;
    expect(start).toBeGreaterThanOrEqual(end);
    expect(before.slice(start, start + from.length)).toBe(from);
    expect(to).not.toBe(from);
    replay += before.slice(end, start) + to;
    end = start + from.length;
  }
  expect(replay + before.slice(end)).toBe(result.source);
  expect(result.numbers.scaled).toBe(result.changes.length);

  const declarations = (text: string) => {
    const { plan, diagnostics } = parse(text);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    if (!plan) throw new Error("Missing plan");
    const found: Array<{ name: string; text: string }> = [];
    const visit = (body: typeof plan.body) => {
      for (const s of body) {
        if (s.kind === "zone") visit(s.body);
        if (s.kind === "let") found.push({ name: s.name, text: text.slice(s.span!.start, s.span!.end) });
      }
    };
    visit(plan.body);
    return found;
  };
  const a = declarations(before);
  const b = declarations(result.source);
  expect(b.map((s) => s.name)).toEqual(a.map((s) => s.name));
  const changed = a.filter((s, i) => s.text !== b[i]!.text).map((s) => s.name);
  expect(result.lets.scaled).toEqual([...new Set(changed)].sort());
}

/** A text with every number replaced by one mark: what a scaling must not touch. */
const frame = (text: string): string => text.replaceAll(/\d+(?:\.\d+)?/g, "#");
/** Wrap statements in a plan with no grid. */
const plan = (body: string): string => `plan "T" {\n  units mm\n${body}\n}\n`;
const scaled = (body: string, k = "0.5"): string => {
  const r = scaleSource(plan(body), k);
  if (!r.ok) throw new Error(`${r.reason}: ${r.error}`);
  return r.source.slice(plan("").length - 3, -3);
};
const refusal = (body: string, k = "0.5"): string => {
  const r = scaleSource(plan(body), k);
  return r.ok ? "ok" : r.reason;
};

describe("arch transform --scale: the trial's H2 in one command", () => {
  it("starts clean under validate --strict", async () => {
    expect((await runArch(["validate", file, "--strict"])).status).toBe(0);
  });

  it("shrinks the plan in place and leaves it clean under validate --strict", async () => {
    const r = await runArch(["transform", file, "--scale", "0.9", "--json"]);
    expect(r.status).toBe(0);
    const out = json(r.stdout);
    expect(out).toMatchObject({ ok: true, changed: true, wrote: true, scale: "0.9" });
    expect(out.keep).toBeUndefined();
    const now = readFileSync(file, "utf8");
    expect(now).toBe(out.source);
    expect(out.written_hash).toBe(sha256Hex(now));
    expect(out.source_hash).toBe(sha256Hex(H2));
    expect((await runArch(["validate", file, "--strict"])).status).toBe(0);
    // Lengths of the outline moved; the sizes that are made did not.
    expect(now).toContain("let W = 3600 ");
    expect(now).toContain("let D = 4500 ");
    expect(now).toContain("let CORRIDOR = 1440\n");
    expect(now).toContain("let T = 200 ");
    expect(now).toContain("size 3240x2700");
    expect(now).toContain("at (W + CORRIDOR, 2700) size 3240x1800");
    expect(now).toContain("at 2250 from living.top width 900");
    expect(now).toContain("exterior T partition 100");
    expect(now).toContain("keep min clear hall 1200 ");
    expect(out.lets).toEqual({ scaled: ["CORRIDOR", "D", "W"], fixed: ["T"], unread: [], follows: [] });
    // The report says what moved and that the keep held.
    expect(out.impact.ok).toBe(true);
    expect(out.impact.lets.map((l: { name: string }) => l.name)).toEqual(["CORRIDOR", "D", "W"]);
    expect(out.impact.keeps.broke).toEqual([]);
    expect(out.impact.keeps.held).toHaveLength(1);
  });

  it("keeps every comment, every `let` and the layout: only numbers differ", () => {
    const r = scaleSource(H2, "0.9");
    if (!r.ok) throw new Error(r.error);
    expect(frame(r.source)).toBe(frame(H2));
    expect(r.source.match(/#.*$/gm)).toEqual(H2.match(/#.*$/gm));
    expect(r.source.match(/let \w+/g)).toEqual(H2.match(/let \w+/g));
    expect(r.changes.length).toBe(r.numbers.scaled);
    expect(r.numbers.rounded).toBe(0);
  });

  it("refuses when a hard `keep` would break, and the refusal carries the impact report", async () => {
    // A corridor of 1400 shrinks to 1260 between centres, 1110 clear: under the keep's 1200.
    const narrow = H2.replace("let CORRIDOR = 1600", "let CORRIDOR = 1400");
    writeFileSync(file, narrow);
    const r = await runArch(["transform", file, "--scale", "0.9", "--json"]);
    expect(r.status).toBe(2);
    const out = json(r.stdout);
    expect(out).toMatchObject({ ok: false, wrote: false, reason: "keep-broken" });
    expect(out.impact.keeps.broke).toHaveLength(1);
    expect(out.source).toBeUndefined();
    expect(readFileSync(file, "utf8")).toBe(narrow);
    const said = await runArch(["transform", file, "--scale", "0.9"]);
    expect(said.status).toBe(2);
    expect(said.stderr).toContain("not scaled (keep-broken)");
    expect(said.stderr).toContain("Keeps broke (1)");
  });

  it("does not know --keep: holding one value while the rest scales is another card's", async () => {
    for (const args of [["--keep", "CORRIDOR"], ["--keep=living"]]) {
      const r = await runArch(["transform", file, "--scale", "0.9", ...args]);
      expect([args[0], r.status]).toEqual([args[0], 3]);
    }
    expect(readFileSync(file, "utf8")).toBe(H2);
  });
});

describe("arch transform --scale: which numbers scale", () => {
  const cases: Array<[string, string, string]> = [
    ["room: corner and size", "  room at (1000, 2000) size 4000x3000", "  room at (500, 1000) size 2000x1500"],
    [
      "room: polygon",
      "  room polygon (0,0) (4000,0) (4000,3000) (0,3000)",
      "  room polygon (0,0) (2000,0) (2000,1500) (0,1500)",
    ],
    ["room: circle", "  room circle at (4000, 4000) radius 2000", "  room circle at (2000, 2000) radius 1000"],
    [
      "room: gap",
      "  room id=a at (0,0) size 4000x3000\n  room right-of a gap 200 size 2000x3000",
      "  room id=a at (0,0) size 2000x1500\n  room right-of a gap 100 size 1000x1500",
    ],
    [
      "room: boards stay",
      "  room at (0,0) size 4000x3000 floor boards 120x1800 joint 4",
      "  room at (0,0) size 2000x1500 floor boards 120x1800 joint 4",
    ],
    [
      "wall: points move, thickness and height stay",
      "  wall exterior thickness 200 height 2700 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
      "  wall exterior thickness 200 height 2700 { (0,0) (2000,0) (2000,1500) (0,1500) close }",
    ],
    [
      "door: distance moves, width and head stay",
      "  door on w at 1500 from start width 900 head 2100",
      "  door on w at 750 from start width 900 head 2100",
    ],
    ["door: a position in % stays", "  door on w at 50% width 900", "  door on w at 50% width 900"],
    ["window: sill stays", "  window at (2000, 0) width 1200 sill 900", "  window at (1000, 0) width 1200 sill 900"],
    [
      "furniture: place moves, size stays",
      "  furniture sofa at (1000, 2000) size 900x2000 rotate 90",
      "  furniture sofa at (500, 1000) size 900x2000 rotate 90",
    ],
    [
      "furniture: offset moves, clear stays",
      "  furniture wc against wall w offset 1600 size 400x700 clear front 600",
      "  furniture wc against wall w offset 800 size 400x700 clear front 600",
    ],
    [
      "furniture: what may stand in a clear zone stays",
      "  furniture bed at (1000, 2000) size 900x2000 clear sides 700 allow nightstand within 600",
      "  furniture bed at (500, 1000) size 900x2000 clear sides 700 allow nightstand within 600",
    ],
    [
      "furniture: a clear side stays",
      "  furniture bed at (1000, 2000) size 900x2000 clear left 700 clear right 600",
      "  furniture bed at (500, 1000) size 900x2000 clear left 700 clear right 600",
    ],
    [
      "furniture: clear corners stay",
      "  furniture bed at (1000, 2000) size 900x2000 clear front 700 clear sides 600 clear corners rotate 180",
      "  furniture bed at (500, 1000) size 900x2000 clear front 700 clear sides 600 clear corners rotate 180",
    ],
    [
      "furniture: a seated side stays",
      "  furniture island at (1000, 2000) size 2000x1000 seating bottom stools 3 overhang 300 clear behind 900",
      "  furniture island at (500, 1000) size 2000x1000 seating bottom stools 3 overhang 300 clear behind 900",
    ],
    [
      "furniture: the ends of a seated edge move with the outline",
      "  furniture island polygon (0, 0) (8000, 0) (8000, 2000) seating edge from (0, 0) to (8000, 0) stools 2 overhang 300",
      "  furniture island polygon (0, 0) (4000, 0) (4000, 1000) seating edge from (0, 0) to (4000, 0) stools 2 overhang 300",
    ],
    [
      "furniture: what a tall cabinet holds stays, and what comes after it moves",
      "  furniture tall_cabinet at (1000, 2000) size 600x600 clear front 900 in k sections height 1000 { oven height 600 drawer height 400 }\n  column at (3000, 3000) size 300x300",
      "  furniture tall_cabinet at (500, 1000) size 600x600 clear front 900 in k sections height 1000 { oven height 600 drawer height 400 }\n  column at (1500, 1500) size 300x300",
    ],
    ["column: size stays", "  column at (3000, 3000) size 300x300", "  column at (1500, 1500) size 300x300"],
    [
      "stair: footprint stays",
      "  stair at (1000, 1000) size 1000x3000 dir up width 1000",
      "  stair at (500, 500) size 1000x3000 dir up width 1000",
    ],
    ["dim: points move, offset stays", "  dim (0,0)->(4000,0) offset 300", "  dim (0,0)->(2000,0) offset 300"],
    [
      "walls from rooms: thicknesses stay",
      "  walls from rooms exterior 300 partition 100",
      "  walls from rooms exterior 300 partition 100",
    ],
    [
      "void and outdoor: sizes move",
      "  void at (0,0) size 2000x1000\n  outdoor lawn at (0, 4000) size 6000x2000",
      "  void at (0,0) size 1000x500\n  outdoor lawn at (0, 2000) size 3000x1000",
    ],
    [
      "settings: grid, scale and height stay; axes move",
      "  grid 50\n  scale 1:50\n  height 3000\n  axes { x at 0, 4000 y at 0, 3000 }",
      "  grid 50\n  scale 1:50\n  height 3000\n  axes { x at 0, 2000 y at 0, 1500 }",
    ],
    [
      "keep: its numbers stay",
      "  room id=a at (0,0) size 4000x3000\n  keep fixed a.left at 0",
      "  room id=a at (0,0) size 2000x1500\n  keep fixed a.left at 0",
    ],
    [
      "keep: a clause word or a room's id is no read of a `let` of that name",
      "  let side = 3000\n  let a = 4000\n  site { street south boundary (-9000,-9000) (9000,-9000) (9000,9000) (-9000,9000) }\n  room id=a at (0,0) size a x side\n  keep site setback side 10 advisory\n  keep fixed a.left at 0",
      "  let side = 1500\n  let a = 2000\n  site { street south boundary (-4500,-4500) (4500,-4500) (4500,4500) (-4500,4500) }\n  room id=a at (0,0) size a x side\n  keep site setback side 10 advisory\n  keep fixed a.left at 0",
    ],
    ["units: a literal keeps its unit", "  room at (0, 0) size 4m x 3.5m", "  room at (0, 0) size 2m x 1.75m"],
    ["negative coordinates", "  room at (-1000, -500) size 4000x3000", "  room at (-500, -250) size 2000x1500"],
    [
      "level: storey height stays",
      "  level 0 height 3000 {\n    room at (0,0) size 4000x3000\n  }",
      "  level 0 height 3000 {\n    room at (0,0) size 2000x1500\n  }",
    ],
  ];
  it.each(cases)("%s", (_name, before, after) => {
    expect(scaled(before)).toBe(after);
  });
});

describe("arch transform --scale: a door's `leaf` and `clear opening`", () => {
  const W = "  wall id=w exterior thickness 200 { (0,0) (9000,0) }\n";
  const W2 = "  wall id=w exterior thickness 200 { (0,0) (18000,0) }\n";
  it("keeps both sizes, as it keeps `width`, wherever they stand on the line", () => {
    for (const tail of ["width 900 leaf 826 clear opening 765", "clear opening 765 leaf 826 width 900"])
      expect(scaled(`${W}  door on w at 2500 ${tail}`, "2"), tail).toBe(`${W2}  door on w at 5000 ${tail}`);
    const body = (at: number): string => `  component c() { door at (${at},0) leaf 826 clear opening 765 width 900 }`;
    expect(scaled(body(2500), "2")).toBe(body(5000));
  });

  it("a wall named `leaf` or `clear` is a name, and the position after it scales", () => {
    const on = (w: string, at: number, far: number): string =>
      `  wall id=${w} exterior thickness 200 { (0,0) (${far},0) }\n  door on ${w} at ${at} width 900 leaf 826`;
    for (const w of ["leaf", "clear"]) expect(scaled(on(w, 2500, 9000), "2"), w).toBe(on(w, 5000, 18000));
  });
});

describe("arch transform --scale: a sectional door's `lift` (RM9.340)", () => {
  const W = "  height 5000\n  wall id=w exterior thickness 200 { (0,0) (9000,0) }\n";
  const W2 = "  height 5000\n  wall id=w exterior thickness 200 { (0,0) (18000,0) }\n";
  it("keeps the length after `high` wherever the clause stands on the line", () => {
    for (const tail of ["lift high 900 width 3000 head 3000", "width 3000 head 3000 lift high 900"])
      expect(scaled(`${W}  door garage on w at 2500 ${tail}`, "2"), tail).toBe(
        `${W2}  door garage on w at 5000 ${tail}`,
      );
    expect(scaled(`${W}  door garage at (2500,0) lift high 900 width 3000 head 3000`, "2")).toBe(
      `${W2}  door garage at (5000,0) lift high 900 width 3000 head 3000`,
    );
  });

  it("keeps it in a component never placed, where nothing compiled would tell", () => {
    const body = (at: number): string =>
      `  component c() { door garage at (${at},0) lift high 900 width 3000 head 3000 }`;
    expect(scaled(body(2500), "2")).toBe(body(5000));
  });

  it("a wall or a room named `lift` in a door is a name, and the position after it scales", () => {
    const onWall = (at: number, far: number, tail = ""): string =>
      `wall id=lift exterior thickness 200 { (0,0) (${far},0) }\n  door${tail && " garage"} on lift at ${at} width 900${tail}`;
    const between = (at: number, s: number, tail = ""): string =>
      `room id=hall at (0, 0) size ${4000 * s}x${3000 * s}\n  room id=lift at (${4000 * s}, 0) size ${2000 * s}x${3000 * s}\n  walls from rooms exterior 200 partition 100\n  door${tail && " garage"} between hall and lift at ${at} from hall.top width 900${tail}`;
    for (const tail of ["", " lift high 900 head 2100"]) {
      expect(scaled(`  ${onWall(2500, 9000, tail)}`, "2")).toBe(`  ${onWall(5000, 18000, tail)}`);
      expect(scaled(`  ${between(1200, 1, tail)}`, "2")).toBe(`  ${between(2400, 2, tail)}`);
      // Never placed, so nothing compiled would tell.
      expect(scaled(`  component c() {\n  ${onWall(2500, 9000, tail)}\n  }`, "2")).toBe(
        `  component c() {\n  ${onWall(5000, 18000, tail)}\n  }`,
      );
      expect(scaled(`  component c() {\n  ${between(1200, 1, tail)}\n  }`, "2")).toBe(
        `  component c() {\n  ${between(2400, 2, tail)}\n  }`,
      );
    }
  });

  it("a name that is a word of the clause scales by what reads it", () => {
    const named = (w: string, n: number, at: number, far: number): string =>
      `  height 5000\n  let ${w} = ${n}\n  wall id=w exterior thickness 200 { (0,0) (${far},0) (${far},${w}) }\n  door garage on w at ${at} lift high 900 width 3000 head 3000\n  door garage on w at ${at * 3} lift standard width 2000 head 3000`;
    for (const w of ["high", "standard", "lift"])
      expect(scaled(named(w, 4000, 2500, 9000), "2"), w).toBe(named(w, 8000, 5000, 18000));
  });
});

describe("arch transform --scale: names and expressions", () => {
  it("scales a `let` where it is written, never where it is read", () => {
    expect(scaled("  let W = 4000\n  room at (0, 0) size W x 3000\n  room at (W, 0) size W x 3000")).toBe(
      "  let W = 2000\n  room at (0, 0) size W x 1500\n  room at (W, 0) size W x 1500",
    );
  });

  it("lists only top-level lets whose own numbers were rewritten", async () => {
    const source = plan(`  let X = 0.00
  let W = 3000
  let A = W * W
  let D = W
  room id=a at (X,0) size W x D`);
    writeFileSync(file, source);
    const rounded = await runArch(["transform", file, "--scale", "1.000001", "--json"]);
    expect(rounded.status).toBe(0);
    const preview = json(rounded.stdout);
    expect(preview).toMatchObject({ changed: false, wrote: false });
    expect(preview.lets).toEqual({ scaled: [], fixed: [], unread: [], follows: ["A", "D", "W", "X"] });
    expect(readFileSync(file, "utf8")).toBe(source);

    const r = await runArch(["transform", file, "--scale", "2", "--json"]);
    expect(r.status).toBe(0);
    const expected = source.replace("3000", "6000");
    const out = json(r.stdout);
    expect(out).toMatchObject({ ok: true, wrote: true, source: expected, numbers: { scaled: 1 } });
    expect(out.lets).toEqual({ scaled: ["W"], fixed: [], unread: [], follows: ["A", "D", "X"] });
    const human = await runArch(["transform", file, "--scale", "2", "--dry-run"]);
    expect(human.status).toBe(0);
    expect(human.stderr).toContain("let following the scale with no number rewritten in its declaration: A, D, X");
    expect(readFileSync(file, "utf8")).toBe(expected);
  });

  it("distinguishes a reassignment from a rewrite in the let declaration", async () => {
    const source = plan(`  let x = 0
  while x < 9000 {
    room at (x,0) size 3000x3000
    x = x + 3000
  }`);
    writeFileSync(file, source);
    const args = ["transform", file, "--scale", "2", "--dry-run"];
    const preview = await runArch([...args, "--json"]);
    expect(preview.status).toBe(0);
    const out = JSON.parse(preview.stdout);
    expect(out.source).toBe(source.replace("9000", "18000").replaceAll("3000", "6000"));
    expect(out.lets).toEqual({ scaled: [], fixed: [], unread: [], follows: ["x"] });
    checkEdits(source, out);
    const human = await runArch(args);
    expect(human.status).toBe(0);
    expect(human.stderr).toContain("let following the scale with no number rewritten in its declaration: x\n");
    expect(readFileSync(file, "utf8")).toBe(source);
  });

  it("reports each edited function and zone binding once, in JSON and on stderr", async () => {
    const source = plan(`  # 200 and 3000 stay in this comment
  let plus(n) = n + 200 + 50
  zone core "中区" {
    zone inner {
      let W = 3000
      let alias = W
      let same(x) = x + 0
      let spare = 42
      let wallSize(t) = t + 20
      room id=r at (0,0) size plus(alias) x same(W) label ""
      walls from rooms exterior wallSize(180) partition 100
    }
  }`).replaceAll("\n", "\r\n");
    writeFileSync(file, source);
    const args = ["transform", file, "--scale", "2"];
    const preview = await runArch([...args, "--dry-run"]);
    expect(preview.status).toBe(0);
    expect(preview.stderr).toContain("let scaled where written: W, plus\n");
    expect(readFileSync(file, "utf8")).toBe(source);
    const write = await runArch([...args, "--json"]);
    expect(write.status).toBe(0);
    const out = JSON.parse(write.stdout);
    expect(out.lets).toEqual({
      scaled: ["W", "plus"],
      fixed: ["wallSize"],
      follows: ["alias", "same"],
      unread: ["spare"],
    });
    expect(out.source).toBe(source.replace("n + 200 + 50", "n + 400 + 100").replace("W = 3000", "W = 6000"));
    expect(readFileSync(file, "utf8")).toBe(out.source);
    checkEdits(source, out);
    expect(compile(out.source).errors).toEqual([]);
  });

  it("accounts for the whole rewrite across scopes, rounding and unchanged text", () => {
    const sources = [
      H2,
      plan(""),
      plan(`  zone z { let f(x) = x + 10.5 }
  let W = 3000
  room at (0,0) size f(W) x 2000 label "3000"`),
      plan(`  let W = 0
  component bay() { zone z { let W = 3000
    room at (0,0) size W x 4000 } }
  place bay() as a at (6000,2000) rotate 90 mirror x
  place bay() as b at (12000,2000)`),
      plan(`  let W = 0
  level 1 { room at (0,0) size 4000x2000 }
  level 2 { zone z { let W = 3000
    room at (0,0) size W x 2000 } }`),
    ];
    for (const source of sources) {
      for (const factor of ["2", "1.000001"]) {
        const result = scaleSource(source, factor);
        if (!result.ok) throw new Error(result.error);
        checkEdits(source, result);
      }
    }
  });

  it("keeps a loop's edit separate from a top-level let of the same name", async () => {
    const source = plan(`  let W = 0
  for i in 0..2 {
    let W = 3000
    room at (i * 4000, 0) size W x 2000
  }`);
    writeFileSync(file, source);
    const run = await runArch(["transform", file, "--scale", "2", "--dry-run", "--json"]);
    expect(run.status).toBe(0);
    const out = JSON.parse(run.stdout);
    expect(out).toMatchObject({ changed: true, wrote: false });
    expect(out.lets).toEqual({ scaled: [], fixed: [], unread: ["W"], follows: [] });
    expect(out.source).toContain("let W = 6000");
    checkEdits(source, out);
    expect(readFileSync(file, "utf8")).toBe(source);
  });

  it("leaves a `let` read only where a size stays, and one nothing reads", () => {
    const r = scaleSource(
      plan(
        '  let T = 200\n  let NOTE = 12\n  wall exterior thickness T { (0,0) (4000,0) }\n  room at (0,0) size 4000x3000 label "{NOTE}"',
      ),
      "0.5",
    );
    expect(r.ok && r.lets).toEqual({ scaled: [], fixed: ["T"], unread: ["NOTE"], follows: [] });
    expect(r.ok && r.source).toContain("let T = 200\n  let NOTE = 12\n");
  });

  it("scales the stride of a loop, not its count", () => {
    expect(scaled("  let N = 3\n  for i in 0..N {\n    room at (i * 3000, 0) size 3000x4000\n  }")).toBe(
      "  let N = 3\n  for i in 0..N {\n    room at (i * 1500, 0) size 1500x2000\n  }",
    );
  });

  it("treats a bare number beside a name in a product as a factor", () => {
    expect(scaled("  let W = 4000\n  room at (W / 2, W * 2 + 300) size W x 3000")).toBe(
      "  let W = 2000\n  room at (W / 2, W * 2 + 150) size W x 1500",
    );
  });

  it("lets a size that stays offset a length that scales", () => {
    expect(
      scaled("  let T = 200\n  let H = 3000\n  wall exterior thickness T { (0, H + T / 2) (4000, H + T / 2) }"),
    ).toBe("  let T = 200\n  let H = 1500\n  wall exterior thickness T { (0, H + T / 2) (2000, H + T / 2) }");
  });

  it("carries a component's parameters to what is passed for them", () => {
    expect(
      scaled(
        "  component bay(w, t) {\n    wall exterior thickness t { (0,0) (w,0) }\n  }\n  place bay(3000, 200) as a at (1000, 0)",
      ),
    ).toBe(
      "  component bay(w, t) {\n    wall exterior thickness t { (0,0) (w,0) }\n  }\n  place bay(1500, 200) as a at (500, 0)",
    );
  });

  it("follows a long chain of names from the one place that says it is a length", { timeout: 30_000 }, () => {
    // Only the last name is read as a length; every one before it is a length through it.
    const lets = Array.from({ length: 2000 }, (_, i) => `  let A${i + 1} = A${i} / 2 + 10`).join("\n");
    const r = scaleSource(plan(`  let A0 = 1000\n${lets}\n  room at (0, 0) size A2000 x 3000`), "0.5");
    if (!r.ok) throw new Error(r.error);
    expect(r.lets.scaled).toHaveLength(2001);
    // A0, each `+ 10`, and the room's depth: the divisors stay, and so does the corner at zero.
    expect(r.numbers).toMatchObject({ scaled: 2002, fixed: 2002 });
    expect(r.source).toContain("let A0 = 500\n  let A1 = A0 / 2 + 5\n");
  });

  it.each(["2", "1.001"])("refuses near-jamb offsets before rewriting at scale %s", async (factor) => {
    const rooms =
      "room id=a at (0,0) size 4000x3600 room id=b right-of a size 4000x3600 walls from rooms exterior 200 partition 100";
    for (const face of ["", "face "]) {
      const win = `window on a.top at 600 from ${face}end to jamb width 1200`;
      for (const body of [
        `wall id=w exterior thickness 200 { (0,0) (4000,0) } wall partition thickness 100 { (4000,0) (4000,3000) }\n${win.replace("a.top", "w")}`,
        `${rooms}\n${win}`,
        face
          ? `${rooms} window id=w on a.top at 1250 from end width 1200\nwindow on a.top at 400 from w.start to jamb width 800`
          : `${rooms} door id=d on a.top at 1350 from start width 800\nwindow on a.top at 400 from d.end to jamb width 1200`,
        `${rooms}\nopening between a and b at 800 from ${face}a.top to jamb width 800`,
        `component flat() { ${rooms}\ndoor between a and b at 800 from ${face}start to jamb width 800 } place flat() as f at (0,0)`,
      ]) {
        const source = plan(body);
        expect(compile(source).errors).toEqual([]);
        writeFileSync(file, source);
        for (const flags of [["--dry-run"], []]) {
          const r = await runArch(["transform", file, "--scale", factor, "--json", ...flags]);
          expect(r.status).toBe(2);
          const out = json(r.stdout);
          expect(out).toMatchObject({ ok: false, wrote: false, reason: "unsupported", line: 4 });
          expect(out.error).toMatch(/gap.*width.*wall thickness.*centre/);
          expect(out.source).toBeUndefined();
          expect(readFileSync(file, "utf8")).toBe(source);
        }
      }
    }
  });

  it("scales the centre of id=jamb, keeping the fixed width and wall thickness", () => {
    const body =
      "room id=a at (0,0) size 4000x3600 room id=b right-of a size 4000x3600 walls from rooms exterior 200 partition 100\nwindow id=jamb on a.top at 1250 from end width 1200";
    const src = plan(scaled(body, "2"));
    const centre = (s: string) => compile(s).scene!.walls!.flatMap((w) => w.openings)[0]!.at.x;
    expect(centre(src)).toBe(5500);
    expect(centre(src.replace("2500 from end", "1200 from face end to jamb"))).toBe(6150);
  });

  it("explains why a fixed thickness prevents scaling measured faces, even within the check tolerance", () => {
    const wall = "wall exterior thickness 720 face left { (0,0) (7520,0) }";
    for (const factor of ["2", "1.001"]) {
      expect(scaleSource(plan(wall), factor)).toMatchObject({
        ok: false,
        reason: "unsupported",
        error: expect.stringContaining("wall thickness stays fixed"),
      });
    }
    const axis = scaleSource(plan("wall face thickness 720 { (0,360) (7520,360) }"), "2");
    expect(axis).toMatchObject({ ok: true, source: expect.stringContaining("thickness 720 { (0,720) (15040,720) }") });
  });

  it("refuses what it cannot decide, with the line", () => {
    // One name as a room's width and as a door's width.
    const mixed = scaleSource(
      plan("  let W = 900\n  room at (0,0) size W x 3000\n  door on w at 500 from start width W"),
      "0.5",
    );
    expect(mixed).toMatchObject({ ok: false, reason: "mixed-use", line: 5 });
    expect(refusal("  room at (0, 0) size (2 * 1500) x 3000")).toBe("ambiguous-product");
    expect(
      refusal(
        "  let A = 4000\n  let B = 3000\n  let AREA = A * B\n  room at (0,0) size A x B\n  room at (AREA, 0) size A x B",
      ),
    ).toBe("mixed-use");
    expect(refusal("  room at (0, 0) size 12ftx10ft")).toBe("imperial");
    expect(refusal("  set room(gap: 200)\n  room at (0,0) size 4000x3000")).toBe("unsupported");
    expect(refusal("  site { terrain { tri (0,0,0) (1000,0,0) (0,1000,100) } }")).toBe("unsupported");
    expect(refusal('  import "lib/x.arch": y\n  room at (0,0) size 4000x3000')).toBe("imports");
    expect(scaleSource("plan {", "0.5")).toMatchObject({ ok: false, reason: "parse-error" });
  });
});

describe("arch transform --scale: rounding", () => {
  it("keeps the file untouched when all dimensions round back to their original values", async () => {
    const source = 'plan "P" {\nroom id=a at (0.00,0) size 3000x2100\n}\n';
    writeFileSync(file, source);
    const past = new Date("2020-01-01T00:00:00Z");
    utimesSync(file, past, past);
    const run = await runArch(["transform", file, "--scale", "1.000001", "--backup", "--json"]);
    expect(run.status).toBe(0);
    const out = json(run.stdout);
    expect(out).toMatchObject({
      ok: true,
      changed: false,
      wrote: false,
      numbers: { scaled: 0, fixed: 4, rounded: 0 },
      changes: [],
      source,
      output_hash: sha256Hex(source),
    });
    expect(out).not.toHaveProperty("diff");
    expect(out).not.toHaveProperty("written_hash");
    expect(existsSync(file + ".bak")).toBe(false);
    expect(readFileSync(file)).toEqual(Buffer.from(source));
    expect(statSync(file).mtimeMs).toBe(past.getTime());
  });

  it("doubles just the dimensions and preserves the spelling of zero", async () => {
    const source = plan("  room id=a at (0.00,0) size 3000x2100");
    const expected = plan("  room id=a at (0.00,0) size 6000x4200");
    writeFileSync(file, source);
    const run = await runArch(["transform", file, "--scale", "2", "--json"]);
    expect(run.status).toBe(0);
    expect(json(run.stdout)).toMatchObject({
      changed: true,
      wrote: true,
      numbers: { scaled: 2, fixed: 2, rounded: 0 },
      changes: [
        { from: "3000", to: "6000" },
        { from: "2100", to: "4200" },
      ],
      written_hash: sha256Hex(expected),
    });
    expect(readFileSync(file, "utf8")).toBe(expected);
  });

  it("counts only the rounded dimension that actually changed, even with units", () => {
    // At 1.0002 the width gains 0.6 mm and the depth gains 0.42 mm.
    const r = scaleSource(plan("  room at (-0.00mm,0) size 3.00m x 2.10m"), "1.0002");
    expect(r).toMatchObject({
      ok: true,
      source: plan("  room at (-0.00mm,0) size 3.001m x 2.10m"),
      numbers: { scaled: 1, fixed: 3, rounded: 1 },
      changes: [{ from: "3.00m", to: "3.001m" }],
    });
  });

  it("preserves the unmoved axis of a stair even when the other axis shifts", () => {
    const body = `  room at (0,0) size 8000x8000
  stair id=s dir up width 1000 {
    flight at (1800.00,3000) size 1000x1540
    landing at (1800.00,2000) size 1000x1000
    flight at (270.00,2000) size 1530x1000
  }`;
    expect(compile(plan(body)).errors).toEqual([]);
    const result = scaled(body, "1.00026");
    expect(result).toContain("flight at (1800.00,3001)");
    expect(result).toContain("landing at (1800.00,2001)");
    expect(result).toContain("flight at (270.00,2001)");
  });

  it("keeps two rooms that met meeting, on the plan's grid", () => {
    // 3350 × 0.9 = 3015 and 6700 × 0.9 = 6030: each edge is snapped, so the second room starts where the first ends.
    const r = scaleSource(
      plan("  grid 50\n  room at (0, 0) size 3350x4000\n  room at (3350, 0) size 3350x4000"),
      "0.9",
    );
    expect(r.ok && r.source).toContain("room at (0, 0) size 3000x3600\n  room at (3000, 0) size 3050x3600");
    expect(r.ok && r.numbers).toMatchObject({ rounded: 3, grid_mm: 50 });
  });

  it.each([
    ["0.5", "101", "50.5"],
    ["2.5", "105", "52.5"],
    ["0.25", "-100.5", "-50.25"],
    ["2.5mm", "0.105m", "0.0525m"],
    ["0.0000001", "0.0000003", "0.0000002"],
  ])("writes exact multiples of grid %s for %s", (grid, x, expected) => {
    const body = (value: string) => plan(`  grid ${grid} column id=c at (${value},0) size 200x200`);
    const result = scaleSource(body(x), "0.5");
    expect(result.ok && result.source).toBe(body(expected));
    expect(result.ok && result.numbers.rounded).toBe(grid === "0.0000001" ? 1 : 0);
  });

  it("rounds half steps away from zero and keeps a shared fractional edge", () => {
    const col = (x: string) => `  grid 2.5 column at (${x},0) size 200x200`;
    expect(scaled(col("-102.5"))).toBe(col("-52.5"));
    expect(scaled(col("103"))).toBe(col("52")); // off the grid, written in whole mm
    expect(scaled(col("102.1"))).toBe(col("51.1"));
    const rooms = (a: string, b: string, h: string) =>
      `  grid 2.5 room at (0,0) size ${a}x${h} room at (${a},0) size ${b}x${h}`;
    expect(scaled(rooms("3002.5", "3002.5", "4000"))).toBe(rooms("1502.5", "1500", "2000"));
  });

  it("rounds a number to the fineness it was written with", () => {
    // Off the grid stays whole millimetres; a decimal keeps its decimals.
    expect(scaled("  grid 50\n  furniture wc against wall w offset 1625\n  dim (0.25, 0)->(3333, 0)", "0.9")).toBe(
      "  grid 50\n  furniture wc against wall w offset 1463\n  dim (0.23, 0)->(3000, 0)",
    );
  });

  it("takes a factor from 0.01 to 100, the ends included", () => {
    const body = "  room at (0, 0) size 4000x3000";
    expect(scaled(body, "0.01")).toBe("  room at (0, 0) size 40x30");
    expect(scaled(body, "100")).toBe("  room at (0, 0) size 400000x300000");
    expect(refusal(body, "0.009")).toBe("invalid-scale");
    expect(refusal(body, "100.01")).toBe("invalid-scale");
    expect(refusal(body, "1.0")).toBe("unchanged");
  });

  it("scales a turned and mirrored component with its place", () => {
    expect(
      scaled(
        "  component bay() {\n    room at (0,0) size 3000x4000\n  }\n  place bay() as a at (6000, 2000) rotate 90 mirror x",
      ),
    ).toBe(
      "  component bay() {\n    room at (0,0) size 1500x2000\n  }\n  place bay() as a at (3000, 1000) rotate 90 mirror x",
    );
  });

  it("refuses a factor it cannot apply (exit 3)", async () => {
    for (const k of ["1", "0", "-2", "abc", "1e3", "1000"]) {
      const r = await runArch(["transform", file, "--scale", k]);
      expect([k, r.status]).toEqual([k, 3]);
    }
    expect((await runArch(["transform", file])).status).toBe(3);
    expect(readFileSync(file, "utf8")).toBe(H2);
  });
});

describe("arch transform: a report that lists a row for each pair", () => {
  const rooms = Array.from(
    { length: 60 },
    (_, i) =>
      `  room id=r${i} at (${i * 4000},0) size 4000x3000\n  door on r${i}.top at 700 from start width 900\n` +
      `  furniture sofa at (${100 + i * 50},1000) size 2000x900`,
  ).join("\n");
  const sofas = (n: number, step: number) =>
    plan(
      `  room at (0,0) size 60000x40000 label "Hall"\n  for i in 0..${n} { furniture sofa at (5000 + i*${step}, 5000) size 2000x900 }`,
    );
  // [what, the plan, the factor, the rows left out of each list]. Of a draft that does not resolve no warning is
  // compared (RM9.932), so none of the last one's is healed.
  it.each<[string, string, string, number | undefined, number | undefined]>([
    ["pairs that part", sofas(20, 100), "10", undefined, 121],
    ["pairs that meet", sofas(20, 2000), "0.05", 140, undefined],
    ["errors, and a refusal", plan(`  walls from rooms exterior 200 partition 100\n${rooms}`), "0.5", 10, undefined],
  ])("lists 50 of %s and counts the rest", { timeout: 60_000 }, async (_what, source, k, broke, healed) => {
    const draft = scaleSource(source, k);
    if (!draft.ok) throw new Error(draft.error);
    writeFileSync(file, source);
    // The comparison `transform` makes: a plan that scaled is compared as the old one times the factor.
    const all = impactOf(source, draft.source, {
      numbersOnly: compile(draft.source).diagnostics.every((d) => d.severity !== "error"),
    });
    const run = ["transform", file, "--scale", k, "--dry-run"];
    const { impact } = json((await runArch([...run, "--json"])).stdout);
    for (const [key, title, more] of [
      ["broke", "Broke", broke],
      ["healed", "Healed", healed],
    ] as const) {
      const rows = all.diagnostics[key];
      expect(all.summary).not.toContain(`  and ${more} more`);
      const errorsFirst = [
        ...rows.filter((d) => d.severity === "error"),
        ...rows.filter((d) => d.severity !== "error"),
      ];
      expect(impact.diagnostics[key]).toEqual(more === undefined ? rows : errorsFirst.slice(0, 50));
      expect(impact.diagnostics[`${key}_omitted`]).toBe(more);
      if (more === undefined) {
        if (!all.ok) expect(rows).toEqual([]);
        continue;
      }
      expect(rows).toHaveLength(50 + more);
      const at = impact.summary.indexOf(`${title} (${rows.length}):`);
      expect(at).toBeGreaterThan(-1);
      for (const [i, d] of impact.diagnostics[key].entries())
        expect(impact.summary[at + 1 + i]).toContain(`: ${d.message}`);
      expect(impact.summary[at + 51]).toBe(`  and ${more} more`);
      expect(impact.summary[at + 52]).toMatch(/^\S/);
      // The text a person reads: the rows once, then the count.
      const said = (await runArch(run)).stderr;
      if (key === "broke" || all.ok) expect(said).toContain(`  and ${more} more\n`);
      if (!all.ok && key === "broke") expect(said).toContain(`(${rows.length} errors)`);
    }
  });
});

describe("arch transform: the write boundary", () => {
  const ARGS = ["--scale", "0.9"];

  it("an unfinished output option never falls back to an in-place rewrite", async () => {
    for (const flag of ["-o", "--out", "--out="]) {
      const r = await runArch(["transform", "plan.arch", "--scale", "2", "--json", flag], { cwd: dir });
      expect([r.status, r.stdout], flag).toEqual([3, ""]);
      expect(r.stderr).toContain(flag.split("=")[0]!);
      expect(readFileSync(file)).toEqual(Buffer.from(H2));
      expect(readdirSync(dir)).toEqual(["plan.arch"]);
    }
  });

  it("writes a plan with a piece drawn from its back line, its depth unchanged", async () => {
    const back = (room: string, points: string) =>
      `plan "K" {\n  units mm\n  room id=k at (0,0) size ${room}\n  furniture worktop back ${points} depth 600 clear front 400\n}\n`;
    writeFileSync(file, back("5000x4000", "(100,2700) (100,100) (3700,100)"));
    const r = await runArch(["transform", file, "--scale", "0.5", "--json"]);
    expect(json(r.stdout)).toMatchObject({ ok: true, wrote: true });
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(back("2500x2000", "(50,1350) (50,50) (1850,50)"));
  });

  it("--dry-run writes nothing and still reports the diff and the result", async () => {
    const r = await runArch(["transform", file, ...ARGS, "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    const out = json(r.stdout);
    expect(out).toMatchObject({ ok: true, changed: true, wrote: false });
    expect(out.written_hash).toBeUndefined();
    expect(out.diff).toContain("-  let W = 4000 ");
    expect(out.output_hash).toBe(sha256Hex(out.source));
    expect(readFileSync(file, "utf8")).toBe(H2);
  });

  it("-o leaves the input alone and --backup keeps the original", async () => {
    const other = join(dir, "small.arch");
    expect((await runArch(["transform", file, ...ARGS, "--out", other, "--quiet"])).stderr).toBe("");
    expect(readFileSync(file, "utf8")).toBe(H2);
    expect(readFileSync(other, "utf8")).toContain("let W = 3600 ");
    expect((await runArch(["transform", file, ...ARGS, "--backup"])).status).toBe(0);
    expect(readFileSync(`${file}.bak`, "utf8")).toBe(H2);
    expect(readFileSync(file, "utf8")).toBe(readFileSync(other, "utf8"));
  });

  it("--expected-hash refuses another revision of the file (exit 4)", async () => {
    const stale = await runArch(["transform", file, ...ARGS, "--expected-hash", "0".repeat(64), "--json"]);
    expect(stale.status).toBe(4);
    expect(json(stale.stdout).code).toBe("E_STALE_SOURCE");
    expect(readFileSync(file, "utf8")).toBe(H2);
    const fresh = await runArch(["transform", file, ...ARGS, "--expected-hash", sha256Hex(H2), "--json"]);
    expect(fresh.status).toBe(0);
    expect(existsSync(`${file}.bak`)).toBe(false);
  });

  it("reads stdin and writes stdout", async () => {
    const r = await runArch(["transform", "-", ...ARGS], { input: H2 });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("let W = 3600 ");
    expect(r.stderr).toContain("11 numbers rewritten");
  });

  it("refuses a plan that does not compile, and a result that does not", async () => {
    writeFileSync(file, H2.replace("size W x D", "size W x"));
    expect(json((await runArch(["transform", file, ...ARGS, "--json"])).stdout)).toMatchObject({
      ok: false,
      reason: "compile-error",
      side: "parent",
    });
    // A door 300 mm from the corner cannot follow the wall to half its length.
    writeFileSync(
      file,
      plan(
        "  room id=a at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100\n  door on a.top at 700 from start width 900",
      ),
    );
    const r = await runArch(["transform", file, "--scale", "0.5", "--json"]);
    expect(r.status).toBe(2);
    expect(json(r.stdout)).toMatchObject({ ok: false, wrote: false, reason: "compile-error" });
    expect(json(r.stdout).impact.diagnostics.broke.length).toBeGreaterThan(0);
  });
});

describe("arch transform --scale over the examples", () => {
  const dirOf = join(__dirname, "..", "examples");
  const files = readdirSync(dirOf)
    .filter((f) => f.endsWith(".arch"))
    .sort();

  const refused: Record<string, string> = {
    "imports.arch": "imports",
    "laneway-house.arch": "mixed-use",
    "museum-wings.arch": "imports",
  };

  it("still exercises every expected refusal", () => {
    expect(files).toEqual(expect.arrayContaining(Object.keys(refused)));
  });

  it.each(files)("doubles %s exactly, touching only numbers, or gives its expected refusal", (f) => {
    const source = readFileSync(join(dirOf, f), "utf8");
    const r = scaleSource(source, "2");
    if (!r.ok) {
      expect(r.reason).toBe(refused[f]);
      return;
    }
    expect(refused[f]).toBeUndefined();
    expect([f, r.numbers.rounded]).toEqual([f, 0]);
    expect([f, frame(r.source)]).toEqual([f, frame(source)]);
    checkEdits(source, r);
    expect(scaleSource(source, "2")).toEqual(r);
  });
});

describe("arch transform --scale: a room by its clear size, a load-bearing wall", () => {
  const BODY = `  grid 50
  room id=l at (0,0) SIZE_L label "Living" uses living
  room id=r right-of l align top SIZE_R label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door id=d between l and r at 1500 from r.top width 900
  wall id=g garden thickness 250 load_bearing { (0,6000) (8000,6000) }`;
  const written = (l: string, r: string): string => plan(BODY.replace("SIZE_L", l).replace("SIZE_R", r));
  const CLEAR = written("clear 4150x3800", "clear 3550x3800 faces top exterior");

  it("scales the room between its wall centrelines, as the same room written `size`", async () => {
    const twin = written("size 4300x4000", "size 3700x4000");
    for (const k of ["0.9", "1.37"]) {
      const [a, b] = [scaleSource(CLEAR, k), scaleSource(twin, k)];
      if (!a.ok || !b.ok) throw new Error("refused");
      expect(compile(a.source, { noCache: true }).svg).toBe(compile(b.source, { noCache: true }).svg);
      expect(a.source).toContain("faces top exterior");
      expect(a.source).toContain("walls from rooms exterior 200 partition 100");
      // The annotation stays, and so does the wall's thickness.
      expect(a.source).toContain("thickness 250 load_bearing {");
    }
    writeFileSync(file, CLEAR);
    const r = await runArch(["transform", file, "--scale", "0.9", "--json"]);
    expect(r.status).toBe(0);
    // 4300 and 3700 between centres become 3850 and 3350 on the grid; the walls take 150 off each.
    expect(json(r.stdout).source).toContain("clear 3700x3400");
    expect(json(r.stdout).source).toContain("clear 3200x3400 faces");
  });

  it("reads the mark on either side of `thickness`, and is not refused for a clear size in two numbers", () => {
    expect(scaled("  wall id=g garden thickness 250 material brick load_bearing { (0,0) (8000,0) }")).toBe(
      "  wall id=g garden thickness 250 material brick load_bearing { (0,0) (4000,0) }",
    );
    const two = scaleSource(CLEAR.replace("4150x3800", "4150 x 3800"), "0.9");
    expect(two.ok && two.source).toContain("clear 3700 x 3400");
  });

  it("refuses a clear size it cannot place, and one the walls leave nothing of", () => {
    const one = (size: string): string =>
      `  let W = 4000\n  room id=a at (0,0) clear ${size}\n  walls from rooms exterior 200 partition 100`;
    expect(refusal(one("W x 3000"))).toBe("unsupported");
    expect(refusal(one("300x3000"), "0.1")).toBe("out-of-range");
    expect(
      refusal(
        "  component c() {\n    room id=a at (0,0) clear 3000x3000\n    walls from rooms exterior 200 partition 100\n  }\n  place c() as p at (0,0)",
      ),
    ).toBe("unsupported");
  });
});
