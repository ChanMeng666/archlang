/** RM3.1 second half: the round-trip law for `place` (each printed where its rows stand, PS3.13), the `place order` and `component arguments` reports, and `placeOrder` itself. */

import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  type Diagnostic,
  lint,
  planFromJson,
  type PlanJson,
  planToJson,
} from "../src/index.js";
import { placeOrder, ROW_ORDER } from "../src/plan-json/place-order.js";
import { sha256 } from "./helpers/digest.js";

/**
 * The law. A `place` expands where it is written, so the order of a plan's elements depends on
 * where each `place` stands among the root statements. The document's way back prints each `place`
 * before the first root row that follows one of its rows in the same array, and the law is:
 *
 * 1. Whatever `planToJson` does not report comes back: the same SVG, the same `describe()`, the
 *    same `lint()` and compile diagnostics (but spans), and JSON → arch → JSON is the same
 *    document. Two parts of `describe()` are outside it: `freedom`, which names how the SOURCE
 *    wrote a position, and the text of an opening's `relation` where a body wrote a parameter,
 *    which comes back as its number (`test/position-roundtrip.test.ts`).
 * 2. For a root in the order the document prints it whose drawing passes hold one kind each (no
 *    `outdoor` beside its rooms, no column or fence beside its furniture), nothing is reported,
 *    wherever the `place`s stand: every position round-trips.
 * 3. With two kinds in a pass the document's arrays do not hold which of two kinds was written
 *    first, and a `place` written between them (after the root's rooms and before its `outdoor`)
 *    is printed after both. That, and an ungrouped root round a `place`, is reported as
 *    `place order`; it is never silent.
 * 4. The root's `walls from rooms` is written before every `place`. A `place` that stood before
 *    it is reported the same way where the order can be read: its component derives walls too,
 *    or it has an opening and the root's statement an `open` clause.
 */

/** One root statement of each row kind the document prints, in the order it prints them. */
const ROOT = [
  "wall id=rw exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
  "wall id=rw2 partition thickness 100 { (2000,0) (2000,3000) }",
  'room id=r1 at (0,0) size 2000x3000 label "One"',
  'room id=r2 at (2000,0) size 2000x3000 label "Two"',
  "outdoor id=lawn lawn at (0,3000) size 4000x2000",
  "door id=rd at (1000,0) width 900 wall rw swing in",
  "door id=rd2 at (2000,1500) width 800 wall rw2",
  "window id=rwin at (3000,0) width 900 wall rw",
  "furniture id=rb bed at (200,800) size 1400x2000",
  "furniture id=rt table at (2600,1200) size 1000x800",
  "column id=rc at (1900,2900) size 200x200",
  "fence id=rf picket { (0,5000) (4000,5000) }",
  "dim (0,-600)->(4000,-600) offset 0",
  "dim (0,-900)->(2000,-900) offset 0",
];

/** A unit with a wall, a room, a door, a window, a piece and a dimension; `extra` adds statements. */
const component = (extra = ""): string => `component c(w) {
    wall id=w exterior thickness 200 { (0,0) (w,0) (w,3000) (0,3000) close }
    room id=r at (0,0) size w x 3000 label "Room"
    door id=d at (1000,0) width 900 wall w swing in
    window id=n at (2000,3000) width 900 wall w
    furniture id=k desk in r anchor top-right inset 300 size 1400x700
    dim (0,3400)->(w,3400) offset 300
${extra}  }`;

const A = "place c(4000) as a at (6000,0)";
const B = "place c(4000) as b at (12000,0) mirror x";
/** The two as the way back prints them: the arguments are applied, so the component takes none. */
const A_BACK = "place c() as a at (6000,0)";
const B_BACK = "place c() as b at (12000,0) mirror x";
/** The root rows whose pass holds one kind: no `outdoor`, column or fence. */
const PLAIN = ROOT.filter((r) => !/^(outdoor|column|fence)\b/.test(r));

/** The plan with `A` written before root statement `i` and `B` before root statement `j` (`i <= j`). */
function planAt(rows: readonly string[], i: number, j: number, comp = component()): string {
  const lines = rows.slice();
  lines.splice(j, 0, B);
  lines.splice(i, 0, A);
  return `plan "p" {\n  units mm\n  ${comp}\n  ${lines.join("\n  ")}\n}\n`;
}

const lintText = (ds: Diagnostic[]): string =>
  JSON.stringify(
    ds.map(({ span: _span, relatedSpans: _related, fixes, ...rest }) => ({
      ...rest,
      ...(fixes ? { fixes: fixes.map((x) => ({ ...x, edits: x.edits.map((e) => e.newText) })) } : {}),
    })),
  );
/** SVG, `describe()` but its run wrapper and `freedom`, and `lint()` but its spans, as one digest. */
const facts = (src: string): string => {
  const out = compile(src);
  const { ok: _ok, diagnostics: _d, freedom: _f, ...scene } = describePlan(src);
  return sha256(`${out.svg ?? ""}\n${JSON.stringify(scene)}\n${lintText(lint(src))}\n${lintText(out.diagnostics)}`);
};
const clauses = (src: string): string[] =>
  (planToJson(src).dropped ?? []).map((d) => d.clause).filter((c) => c !== "auto id");
const back = (json: PlanJson | undefined): string => {
  const r = planFromJson(json);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.source!;
};

describe("the law: a `place` comes back where it stood", () => {
  it("every pair of positions among grouped root statements round-trips, and reports nothing", () => {
    expect(PLAIN).toHaveLength(11);
    let checked = 0;
    for (let i = 0; i <= PLAIN.length; i++)
      for (let j = i; j <= PLAIN.length; j++) {
        const src = planAt(PLAIN, i, j);
        const out = planToJson(src);
        expect(clauses(src), `${i},${j}`).toEqual([]);
        const source = back(out.json);
        expect(facts(source), `${i},${j}`).toBe(facts(src));
        expect(planToJson(source).json, `${i},${j}`).toEqual(out.json);
        checked++;
      }
    expect(checked).toBe(78);
  }, 120_000);

  it("with two kinds in a pass: what is not reported round-trips, and only `place order` is reported", () => {
    const exact: string[] = [];
    for (let i = 0; i <= ROOT.length; i++)
      for (let j = i; j <= ROOT.length; j++) {
        const src = planAt(ROOT, i, j);
        const out = planToJson(src);
        const said = clauses(src);
        if (said.length > 0) {
          expect(said, `${i},${j}`).toEqual(["place order"]);
          continue;
        }
        const source = back(out.json);
        expect(facts(source), `${i},${j}`).toBe(facts(src));
        expect(planToJson(source).json, `${i},${j}`).toEqual(out.json);
        exact.push(`${i},${j}`);
      }
    // Reported exactly where a `place` stands between two kinds of one pass: after the rooms and
    // before the lawn (4), or after the pieces and before the column or the fence (10, 11).
    const between = (k: number): boolean => k === 4 || k === 10 || k === 11;
    const want: string[] = [];
    for (let i = 0; i <= ROOT.length; i++)
      for (let j = i; j <= ROOT.length; j++) if (!between(i) && !between(j)) want.push(`${i},${j}`);
    expect(exact).toEqual(want);
  }, 120_000);

  it("is not vacuous: the positions are different drawings", () => {
    const drawn = new Set<string>();
    for (let i = 0; i <= ROOT.length; i++) drawn.add(sha256(compile(planAt(ROOT, i, i)).svg ?? ""));
    expect(drawn.size).toBeGreaterThan(3);
  });

  it("prints the `place` between the root rows its rows stood between", () => {
    // After the first root room and the first root piece, before the second of each.
    const source = back(planToJson(planAt(ROOT, 3, 9)).json);
    const order = ["room id=r1", A_BACK, "room id=r2", "furniture id=rb", B_BACK, "furniture id=rt"].map((s) =>
      source.indexOf(s),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    // The components stand before the first `place`, and a `place` no root row follows is last.
    expect(source.indexOf("component c()")).toBeLessThan(source.indexOf(A_BACK));
    const last = back(planToJson(planAt(ROOT, ROOT.length, ROOT.length)).json);
    expect(last.trimEnd().endsWith(`${A_BACK}\n  ${B_BACK}\n}`)).toBe(true);
  });

  it("a unit with a column, a fence and a terrace round-trips wherever no root row of its pass follows", () => {
    // Rooms then `outdoor`, and pieces, columns, then fences, are one pass each. Written after the
    // root's last row of both passes, the unit's own order is the document's.
    const unit = component(
      "    outdoor id=o patio at (0,3000) size w x 1000\n    column id=col at (100,100) size 200x200\n    fence id=f picket { (0,4000) (w,4000) }\n",
    );
    for (let i = 12; i <= ROOT.length; i++) {
      const src = planAt(ROOT, i, ROOT.length, unit);
      expect(clauses(src), `${i}`).toEqual([]);
      expect(facts(back(planToJson(src).json)), `${i}`).toBe(facts(src));
    }
  });
});

describe("an order no position restates is reported, never silent", () => {
  /** A deterministic shuffle (an LCG), so the plans are the same on every run. */
  const shuffles = (count: number): string[][] => {
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    return Array.from({ length: count }, () => {
      const rows = ROOT.slice();
      for (let k = rows.length - 1; k > 0; k--) {
        const m = Math.floor(next() * (k + 1));
        [rows[k], rows[m]] = [rows[m]!, rows[k]!];
      }
      return rows;
    });
  };

  it("over shuffled roots: whatever comes back different has a row that says so", () => {
    const ORDER = ["column order", "outdoor order", "fence order", "place order"];
    let exact = 0;
    let reported = 0;
    for (const [n, rows] of shuffles(60).entries()) {
      const i = n % (rows.length + 1);
      const src = planAt(rows, i, Math.min(rows.length, i + (n % 5)));
      if (compile(src).diagnostics.some((d) => d.severity === "error")) continue;
      const said = clauses(src);
      expect(
        said.filter((c) => !ORDER.includes(c)),
        `${n}`,
      ).toEqual([]);
      const same = facts(back(planToJson(src).json)) === facts(src);
      if (said.length === 0) {
        expect(same, `${n}: nothing reported, so nothing may differ`).toBe(true);
        exact++;
      } else reported++;
    }
    expect(reported).toBeGreaterThan(10);
    expect(exact + reported).toBeGreaterThan(40);
  }, 120_000);

  it("`place order`: a root piece written before a `place` whose unit holds a room a root room follows", () => {
    const src = `plan "p" {
  units mm
  room id=r at (0,0) size 4000x3000 label "Hall"
  furniture id=b bed at (500,500) size 1000x2000
  component bay() {
    room id=x at (0,0) size 1000x1000 label "Bay"
    furniture id=c bed at (100,100) size 400x400
  }
  place bay() as a at (5000,0)
  room id=r2 at (9000,0) size 1000x1000 label "Two"
}
`;
    expect(planToJson(src).dropped).toEqual([{ clause: "place order", count: 1, ids: ["a"] }]);
    // The rooms keep their order, so the unit's piece now draws before the root's: reported, and real.
    const source = back(planToJson(src).json);
    expect(source.indexOf("place bay() as a")).toBeLessThan(source.indexOf("room id=r2"));
    expect(compile(source).svg).not.toBe(compile(src).svg);
    // Written in the document's order, the same plan has nothing to report and comes back whole.
    const grouped = src
      .replace("  furniture id=b bed at (500,500) size 1000x2000\n", "")
      .replace("}\n", "  furniture id=b bed at (500,500) size 1000x2000\n}\n");
    expect(grouped.match(/furniture id=b/g)).toHaveLength(1);
    expect(planToJson(grouped).dropped).toBeUndefined();
    expect(facts(back(planToJson(grouped).json))).toBe(facts(grouped));
  });

  it("an order within one unit is its own frame's: a column before a piece inside it is `column order`", () => {
    const inside = (body: string): string =>
      `plan "p" {\n  units mm\n  room id=r at (0,0) size 4000x3000\n  furniture id=b bed at (500,500) size 1000x2000\n  component bay() {\n${body}  }\n  place bay() as a at (5000,0)\n}\n`;
    const COLUMN = "    column id=k at (0,0) size 300x300\n";
    const PIECE = "    furniture id=c bed at (500,0) size 400x400\n";
    expect(planToJson(inside(COLUMN + PIECE)).dropped).toEqual([{ clause: "column order", count: 1, ids: ["a.k"] }]);
    // The unit's column after the root's piece is no loss: the `place` is printed after that piece.
    expect(planToJson(inside(PIECE + COLUMN)).dropped).toBeUndefined();
    expect(facts(back(planToJson(inside(PIECE + COLUMN)).json))).toBe(facts(inside(PIECE + COLUMN)));
    // Nor is a root column before the unit's piece, which the flattened document could not say.
    const rootColumn = inside(PIECE).replace("  component", "  column id=rk at (3000,0) size 300x300\n  component");
    expect(planToJson(rootColumn).dropped).toBeUndefined();
    expect(facts(back(planToJson(rootColumn).json))).toBe(facts(rootColumn));
  });
});

describe("storeys, frames and hand-written documents", () => {
  it("each storey carries its own `place`s, and each document comes back as its page", () => {
    const src = `plan "p" {
  units mm
  component bay() {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r at (0,0) size 3000x3000 label "Bay"
  }
  level 0 "Ground" {
    place bay() as g at (0,0)
    room id=hall at (3000,0) size 3000x3000 label "Hall"
  }
  level 1 "Upper" {
    room id=land at (3000,0) size 3000x3000 label "Landing"
    place bay() as u1 at (0,0) rotate 90
    place bay() as u2 at (9000,0) mirror x
  }
}
`;
    const out = planToJson(src);
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(out.pages?.map((p) => p.json.instances?.map((x) => x.name))).toEqual([["g"], ["u1", "u2"]]);
    expect((out.dropped ?? []).map((d) => d.clause).filter((c) => c !== "level")).toEqual([]);
    const pages = compile(src).pages!;
    out.pages!.forEach((p, i) => {
      const source = back(p.json);
      // A storey alone draws no storey name; the plan's own bytes are its page's but for that.
      expect(planToJson(source).json).toEqual(p.json);
      expect(describePlan(source).rooms.map((r) => r.id)).toEqual(describePlan(src).levels![i]!.rooms.map((r) => r.id));
      expect(pages[i]!.svg.length).toBeGreaterThan(0);
      // The drawing, not its length: the storey's own statements as a plan of one storey.
      const body = src.split(/\n {2}level \d "\w+" \{\n/)[i + 1]!.split("\n  }")[0]!;
      const alone = `${src.slice(0, src.indexOf("  level 0"))}${body}\n}\n`;
      expect(compile(alone).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(compile(source).svg).toBe(compile(alone).svg);
      expect(facts(source)).toBe(facts(alone));
    });
  });

  it("a hand-written document with no flattened rows prints its components first and its `place`s last", () => {
    const doc = {
      version: 1,
      plan: "p",
      units: "mm",
      rooms: [{ id: "hall", x: 0, y: 0, width: 3000, height: 3000 }],
      walls: [],
      openings: [],
      furniture: [],
      components: [
        {
          name: "bay",
          body: { rooms: [{ id: "r", x: 0, y: 0, width: 2000, height: 2000 }], walls: [], openings: [], furniture: [] },
        },
      ],
      instances: [
        { name: "a", component: "bay", at: { x: 5000, y: 0 } },
        { name: "b", component: "bay", at: { x: 8000, y: 0 }, rotate: 90 },
      ],
    };
    const r = planFromJson(doc);
    expect(r.diagnostics).toEqual([]);
    expect(r.source).toContain(
      "  component bay() {\n    room id=r at (0,0) size 2000x2000\n  }\n  room id=hall at (0,0) size 3000x3000\n  place bay() as a at (5000,0)\n  place bay() as b at (8000,0) rotate 90\n}\n",
    );
    expect(describePlan(r.source!).rooms.map((x) => x.id)).toEqual(["hall", "a.r", "b.r"]);
  });
});

describe("placeOrder", () => {
  const row = (id: string, instance?: string): { id: string; instance?: string } => ({
    id,
    ...(instance ? { instance } : {}),
  });
  const doc = (rows: Partial<Record<(typeof ROW_ORDER)[number], object[]>>): Parameters<typeof placeOrder>[0] =>
    ({ rooms: [], walls: [], openings: [], furniture: [], ...rows }) as Parameters<typeof placeOrder>[0];
  const X = [{ name: "x" }];

  it("counts the root rows in the order they print, the walls first", () => {
    expect(ROW_ORDER).toEqual(["walls", "rooms", "outdoor", "openings", "furniture", "columns", "fences", "dims"]);
    // Two walls, then the rooms: the instance's room stands between root rooms 2 and 3.
    const d = doc({ walls: [row("w1"), row("w2")], rooms: [row("a"), row("x.r", "x"), row("b")] });
    expect(placeOrder(d, X)).toEqual({ slots: [3], exact: true });
  });

  it("an instance with no row, or none a root row follows, goes last; the walls place nothing", () => {
    const d = doc({ walls: [row("x.w", "x"), row("w")], rooms: [row("a"), row("x.r", "x")] });
    expect(placeOrder(d, [{ name: "x" }, { name: "empty" }])).toEqual({ slots: [2, 2], exact: true });
  });

  it("takes the earliest of its kinds, and keeps the `place`s in their own order", () => {
    const d = doc({
      rooms: [row("x.r", "x"), row("a")],
      furniture: [row("f"), row("y.f", "y"), row("x.f", "x")],
    });
    // `x` must be before room `a` (row 0), and `y`, written before it, is never printed after it.
    const got = placeOrder(d, [{ name: "y" }, { name: "x" }]);
    expect(got.slots).toEqual([0, 0]);
    // … so the furniture pass reads y, x, f where the document holds f, y, x.
    expect(got.exact).toBe(false);
  });

  it("reads two kinds of one pass in the order `position` gives, the document's when it gives none", () => {
    // A unit's piece after the root column: the furniture array alone says "last".
    const d = doc({ furniture: [row("f"), row("x.f", "x")], columns: [row("c")] });
    const at = new Map([
      ["f", 0],
      ["c", 1],
      ["x.f", 2],
    ]);
    expect(placeOrder(d, X, (r) => at.get((r as { id: string }).id)!)).toEqual({ slots: [2], exact: true });
    // The same rows, the piece written before the column: no array says so, and the `place` is last.
    const before = new Map([
      ["f", 0],
      ["x.f", 1],
      ["c", 2],
    ]);
    expect(placeOrder(d, X, (r) => before.get((r as { id: string }).id)!)).toEqual({ slots: [2], exact: false });
    expect(placeOrder(d, X)).toEqual({ slots: [2], exact: false });
  });

  it("a door, a window and a cased opening are one order, the `openings` array's", () => {
    const o = (id: string, kind: string, instance?: string) => ({ ...row(id, instance), kind });
    // A unit's door and window between the root's door and the root's window: one position.
    const d = doc({ openings: [o("d", "door"), o("x.d", "door", "x"), o("x.w", "window", "x"), o("w", "window")] });
    expect(placeOrder(d, X)).toEqual({ slots: [1], exact: true });
    // A unit's door before a root window, where no root door follows: before the window, not last.
    const e = doc({ openings: [o("d", "door"), o("x.d", "door", "x"), o("w", "window")] });
    expect(placeOrder(e, X)).toEqual({ slots: [1], exact: true });
    // Rows one `place` cannot have made (a root window between its door and its window) are said.
    const f = doc({ openings: [o("d", "door"), o("x.d", "door", "x"), o("w", "window"), o("x.w", "window", "x")] });
    expect(placeOrder(f, X)).toEqual({ slots: [1], exact: false });
  });

  it("is linear: ten thousand rows and a thousand instances", () => {
    const rooms = Array.from({ length: 10_000 }, (_, i) =>
      i % 10 === 5 ? row(`p${i}.r`, `p${(i - 5) / 10}`) : row(`r${i}`),
    );
    const instances = Array.from({ length: 1000 }, (_, i) => ({ name: `p${i}` }));
    const got = placeOrder(doc({ rooms }), instances);
    expect(got.exact).toBe(true);
    expect(got.slots[0]).toBe(5);
    expect(got.slots[999]).toBe(8996);
  });
});

describe("what review found: each is carried or reported, never silent", () => {
  const report = (src: string): string[] =>
    (planToJson(src).dropped ?? [])
      .filter((d) => d.clause !== "auto id")
      .map((d) => `${d.clause}: ${d.ids?.join(",")}`);

  it("six hundred bodies of one component come back as a plan that compiles", () => {
    // A flat `if variant == n` chain made each `place` evaluate every body's condition: n places
    // of n bodies spent n² steps, and a plan that compiled came back as `E_STEP_LIMIT`.
    const places = Array.from({ length: 600 }, (_, i) => `  place c(${2000 + i}) as a${i} at (${i * 4000},0)`);
    const src = `plan "p" {\n  units mm\n  component c(w) { room id=r at (0,0) size w x 2000 }\n${places.join("\n")}\n}\n`;
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const out = planToJson(src);
    expect(out.json!.components![0]!.variants).toHaveLength(599);
    const source = back(out.json);
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(source).svg).toBe(compile(src).svg);
    // The selection is a halving, ten deep for 600 bodies, not a chain of 600.
    expect(source.match(/^ +if variant /gm)!.length).toBe(2 * 599);
    expect(Math.max(...source.split("\n").map((l) => l.search(/\S/)))).toBeLessThanOrEqual(2 + 2 * 10 + 2);
  }, 120_000);

  it("a `place` that draws nothing is reported as `place`: the document has no row to mark", () => {
    const empty = `plan "p" {\n  units mm\n  component e() { }\n  place e() as a at (0,0)\n  room id=r at (0,0) size 3000x3000\n}\n`;
    expect(report(empty)).toEqual(["place: a"]);
    const some = `plan "p" {\n  units mm\n  component c(n) { if n > 1 { room id=r at (0,0) size 3000x3000 } }\n  place c(1) as a at (0,0)\n  place c(2) as b at (4000,0)\n}\n`;
    expect(report(some)).toEqual(["place: a"]);
    // The one that drew is carried, and comes back.
    expect(planToJson(some).json!.instances!.map((p) => p.name)).toEqual(["b"]);
    expect(compile(back(planToJson(some).json)).svg).toBe(compile(some).svg);
  });

  it("a component's dimension written after a root dimension is reported: `lint` names the pair by source order", () => {
    const body = "component c() { dim (0,0)->(3000,0) offset 300 }";
    const root = "dim (0,0)->(1000,0) offset 500";
    const plan = (...lines: string[]): string =>
      `plan "p" {\n  units mm\n${lines.map((l) => `  ${l}\n`).join("")}  room id=q at (0,9000) size 3000x3000\n  place c() as a at (0,0)\n}\n`;
    // The component first, as the way back writes it: nothing is reported and `lint` is the same.
    const first = plan(body, root);
    expect(report(first)).toEqual([]);
    expect(facts(back(planToJson(first).json))).toBe(facts(first));
    // The root's dimension first: the way back cannot say so.
    const after = plan(root, body);
    expect(report(after)).toEqual(["place order: a"]);
    // Not vacuous: there the two sources do differ, in `lint` alone.
    expect(facts(back(planToJson(after).json))).not.toBe(facts(after));
    expect(compile(back(planToJson(after).json)).svg).toBe(compile(after).svg);
    // Two components, declared in the other order than they are first placed.
    const two = `plan "p" {\n  units mm\n  component d() { dim (0,0)->(3000,0) offset 300 }\n  component c() { dim (0,0)->(1000,0) offset 500 }\n  room id=q at (0,9000) size 3000x3000\n  place c() as a at (0,0)\n  place d() as b at (0,0)\n}\n`;
    expect(report(two)).toEqual(["place order: a,b"]);
  });
});

describe("review round 1: the root's `walls from rooms`, openings of two kinds", () => {
  const said = (src: string): string[] => clauses(src);
  /** The law for one source: nothing reported and the same plan back, or `place order` and no more. */
  const lawful = (src: string, tag = ""): boolean => {
    expect(
      compile(src).diagnostics.filter((d) => d.severity === "error"),
      tag,
    ).toEqual([]);
    const out = planToJson(src);
    if (said(src).length > 0) {
      expect(said(src), tag).toEqual(["place order"]);
      return false;
    }
    const source = back(out.json);
    expect(facts(source), tag).toBe(facts(src));
    expect(planToJson(source).json, tag).toEqual(out.json);
    return true;
  };
  const plan = (...lines: string[]): string => `plan "p" {\n  units mm\n${lines.map((l) => `  ${l}\n`).join("")}}\n`;
  const WFR = "walls from rooms exterior 200 partition 100";

  it("(a) a `place` that derives its walls, written before the root's `walls from rooms`, is reported", () => {
    const unit = `component u() {\n    room id=a at (0,0) size 4000x3000\n    ${WFR}\n  }`;
    const hall = "room id=h at (0,0) size 4000x3000";
    const x = "place u() as x at (10000,0)";
    // `describe().derived_walls` lists the instance's walls where its `place` stands.
    const before = plan(unit, hall, x, WFR);
    expect(lawful(before)).toBe(false);
    expect(facts(back(planToJson(before).json))).not.toBe(facts(before));
    // After the statement, where the way back writes it: the same plan.
    expect(lawful(plan(unit, hall, WFR, x))).toBe(true);
    expect(lawful(plan(unit, WFR, hall, x))).toBe(true);
  });

  it("(b) a `place` with an opening, written before a root `walls from rooms { open … }`, is reported", () => {
    const unit =
      "component c() {\n    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n    room id=r at (0,0) size 4000x3000\n    opening id=k at (2000,0) width 900 wall w\n  }";
    const rooms = ["room id=p at (0,0) size 3000x3000", "room id=q at (3000,0) size 3000x3000"];
    const a = "place c() as a at (20000,0)";
    const open = `${WFR} { open id=o between p and q }`;
    const before = plan(unit, ...rooms, a, open);
    expect(lawful(before)).toBe(false);
    expect(compile(back(planToJson(before).json)).svg).not.toBe(compile(before).svg);
    expect(lawful(plan(unit, ...rooms, open, a))).toBe(true);
    // With no `open` clause the statement derives no opening, and the `place` may stand anywhere.
    expect(lawful(plan(unit, ...rooms, a, WFR))).toBe(true);
    expect(lawful(plan(unit, a, ...rooms, WFR))).toBe(true);
  });

  it("a door of a component and a root window that overlap: `lint` reads the three kinds as one order", () => {
    const unit =
      "component c() {\n    wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n    room id=r at (0,0) size 4000x3000\n    door id=d at (2000,0) width 900 wall w\n  }";
    const a = "place c() as a at (0,0)";
    const v = "window id=v at (2600,0) width 900 wall exterior";
    const first = plan(unit, a, v);
    const last = plan(unit, v, a);
    // Not vacuous: the two orders are two `lint()` texts, so one position cannot serve both.
    expect(facts(first)).not.toBe(facts(last));
    expect(lawful(first)).toBe(true);
    expect(lawful(last)).toBe(true);
    expect(back(planToJson(first).json).indexOf("place c()")).toBeLessThan(
      back(planToJson(first).json).indexOf("window id=v"),
    );
    expect(back(planToJson(last).json).indexOf("window id=v")).toBeLessThan(
      back(planToJson(last).json).indexOf("place c()"),
    );
  });

  it("every position among a root with `walls from rooms`, a cased opening and each kind of opening", () => {
    const root = [
      "room id=p at (0,0) size 3000x3000",
      "room id=q at (3000,0) size 3000x3000",
      `${WFR} { open id=o between p and q }`,
      "door id=rd on p.top at center width 800",
      "window id=rw on q.top at center width 900",
      "opening id=ro on p.bottom at center width 900",
      "furniture id=rb bed at (200,200) size 1400x2000",
    ];
    const shell =
      "wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n    room id=r at (0,0) size 4000x3000";
    const units: Array<[string, string]> = [
      ["door", `component c() {\n    ${shell}\n    door id=d at (2000,0) width 900 wall w\n  }`],
      ["window", `component c() {\n    ${shell}\n    window id=n at (2000,0) width 900 wall w\n  }`],
      ["opening", `component c() {\n    ${shell}\n    opening id=k at (2000,0) width 900 wall w\n  }`],
      [
        "derives",
        `component c() {\n    room id=r at (0,0) size 4000x3000\n    room id=s at (4000,0) size 4000x3000\n    ${WFR} { open id=k between r and s }\n  }`,
      ],
      ["bare", "component c() {\n    room id=r at (0,0) size 4000x3000\n  }"],
    ];
    const exact: string[] = [];
    for (const [name, unit] of units)
      for (let i = 0; i <= root.length; i++) {
        const lines = root.slice();
        lines.splice(i, 0, "place c() as a at (20000,0)");
        if (lawful(plan(unit, ...lines), `${name} ${i}`)) exact.push(`${name} ${i}`);
      }
    // Reported: a `place` with an opening, or one that derives its walls, written before the
    // root's statement (positions 0 to 2). One that has neither comes back from anywhere. The
    // unit that derives an opening has no row for it, so its `place` is written after the root's
    // last opening: that is its place only when it stood there (positions 6 and 7).
    const want: string[] = [];
    for (const [name] of units)
      for (let i = 0; i <= root.length; i++)
        if (name === "bare" || (name === "derives" ? i > 5 : i > 2)) want.push(`${name} ${i}`);
    expect(exact).toEqual(want);
  }, 120_000);

  it("an opening a component derives is an entry of the order, though the document has no row for it", () => {
    const unit = `component u() {\n    room id=a at (0,0) size 3000x3000\n    room id=b at (3000,0) size 3000x3000\n    ${WFR} { open id=k between a and b }\n  }`;
    const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
    const r = "room id=r at (0,0) size 4000x3000";
    const x = "place u() as x at (10000,0)";
    const o = "opening id=o at (2000,0) width 900 wall w";
    // `x.k`, then `o`: the rooms alone put the `place` last, after `o`.
    const before = plan(unit, wall, r, x, o);
    expect(lawful(before)).toBe(false);
    expect(compile(back(planToJson(before).json)).svg).not.toBe(compile(before).svg);
    // `o`, then `x.k`, then a root room: the rooms put the `place` before that room, and so before `o`.
    const between = plan(unit, wall, r, o, x, "room id=r2 at (20000,0) size 3000x3000");
    expect(lawful(between)).toBe(false);
    expect(compile(back(planToJson(between).json)).svg).not.toBe(compile(between).svg);
    // Last, where the way back writes it: the same plan.
    expect(lawful(plan(unit, wall, r, o, x))).toBe(true);
  });

  it("an opening written before a `walls from rooms` that derives one keeps its place (RM9.595), but beside a root `place`", () => {
    const rooms = ["room id=p at (0,0) size 3000x3000", "room id=q at (3000,0) size 3000x3000"];
    const ro = "opening id=ro on p.bottom at center width 900";
    const d = "door id=d on q.top at center width 800";
    const open = `${WFR} { open id=o between p and q }`;
    const same = (src: string): void => {
      expect(said(src)).toEqual([]);
      expect(facts(back(planToJson(src).json))).toBe(facts(src));
      expect(compile(back(planToJson(src).json)).svg).toBe(compile(src).svg);
    };
    const counts = [
      plan(...rooms, open, ro, d),
      plan(...rooms, ro, open, d),
      plan(...rooms, ro, d, open),
      plan(open, ...rooms, ro, d),
    ].map((src) => {
      same(src);
      return planToJson(src).json!.walls_from_rooms!.after_openings;
    });
    expect(counts).toEqual([undefined, 1, 2, undefined]);
    // Not vacuous: without the count `ro`, `o` comes back as `o`, `ro`.
    const before = plan(...rooms, ro, open);
    const json = structuredClone(planToJson(before).json!);
    delete json.walls_from_rooms!.after_openings;
    expect(compile(back(json)).svg).not.toBe(compile(before).svg);
    // A count past the last row (its opening was deleted by hand) is after them all; no whole number is refused.
    json.walls_from_rooms!.after_openings = 9;
    expect(compile(back(json)).svg).toBe(compile(before).svg);
    for (const bad of [-1, 1.5, "1"]) {
      const out = planJsonToArch({ ...json, walls_from_rooms: { ...json.walls_from_rooms, after_openings: bad } });
      expect(out.source).toBeUndefined();
      expect(out.diagnostics[0]!.message).toContain("/walls_from_rooms/after_openings");
    }
    // A statement that derives no opening: its position among the openings is nothing, and is not written.
    expect(planToJson(plan(...rooms, ro, WFR)).json!.walls_from_rooms).not.toHaveProperty("after_openings");
    same(plan(...rooms, ro, WFR));
    // In a component's body the same.
    const unit = `component u() {\n    ${rooms.join("\n    ")}\n    ${d}\n    ${open}\n  }`;
    const placed = plan(unit, "place u() as x at (0,0)", "place u() as y at (20000,0)");
    expect(planToJson(placed).json!.components![0]!.body.walls_from_rooms!.after_openings).toBe(1);
    same(placed);
    // Beside a root `place` the statement is printed before the openings, and the report says so.
    const bay = "component bay() { column id=k at (0,0) size 300x300 }";
    const beside = plan(bay, "place bay() as a at (9000,0)", ...rooms, ro, open);
    expect(planToJson(beside).json!.walls_from_rooms).not.toHaveProperty("after_openings");
    expect(planToJson(beside).dropped?.filter((x) => x.clause !== "auto id")).toEqual([
      { clause: "opening order", count: 1, ids: ["ro"] },
    ]);
  });
});
