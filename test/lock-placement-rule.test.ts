/**
 * A placement written as another rule, and the clauses that are no element's (RM9.917). Two rules can put an
 * element on one spot today and apart after the next edit, so `impact`, `diffPlans` and a lock say that the
 * rule changed. Writing the same rule another way is no change.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { indexStatements } from "../src/analyze/depends.js";
import { PlacementRules, type RuleSide } from "../src/analyze/placement-rule.js";
import { diffReport } from "../src/diff-report.js";
import { bindingSide, BindingChanges, definitionsOf } from "../src/impact-bindings.js";
import { diffPlans, impact, makeVirtualWorld, NULL_WORLD, parse } from "../src/index.js";
import type { ResolvedPlan } from "../src/ir.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAllUnmemoised } from "../src/resolve-full.js";
import { traceScopes } from "../src/scope-trace.js";
import { runArch } from "./helpers/cli.js";

const plan = (...lines: string[]): string => `plan "P" {\n${lines.join("\n")}\n}\n`;
const A = "room id=a at (0,0) size 4000x4000";
const B = "room id=b at (4000,0) size 4000x4000";
const WALLS = "walls from rooms exterior 200 partition 100";
const door = (pos: string, pair = "a and b"): string => `door id=k between ${pair} ${pos} width 900`;
const withDoor = (pos: string): string => plan(A, B, WALLS, door(pos));
const withB = (b: string): string => plan("let E = 4000", A, b, WALLS, door("at center"));

/** Both directions: a lock on `id` breaks once, says `placement rule changed`, and there is one row of it. */
function rewritten(before: string, after: string, id: string): void {
  for (const [x, y] of [
    [before, after],
    [after, before],
  ] as const) {
    const r = impact(x, y, { lock: [id] });
    expect(r.ok, y).toBe(true);
    expect(r.lock, y).toMatchObject({ ok: false, checked: true, refused: [] });
    expect(r.lock!.violations, y).toHaveLength(1);
    expect(r.lock!.violations[0]).toMatchObject({ id, change: "changed" });
    expect(r.lock!.violations[0]!.detail).toMatch(/^placement rule changed: .+ → .+/);
    const rows = r.changed.filter((c) => c.id === id);
    expect(rows, y).toMatchObject([{ change: "changed", detail: r.lock!.violations[0]!.detail, root: "edited" }]);
  }
}

/** Both directions: nothing changed, and every lock holds. */
function same(before: string, after: string, ...ids: string[]): void {
  for (const [x, y] of [
    [before, after],
    [after, before],
  ] as const) {
    const r = impact(x, y, { lock: ids });
    expect(r.ok, y).toBe(true);
    expect(r.lock, y).toMatchObject({ ok: true, violations: [] });
    expect(r.changed, y).toEqual([]);
    const d = diffPlans(x, y);
    expect([...d.rooms, ...d.openings], y).toEqual([]);
  }
}

suite("L1: an opening held by another rule at the same spot", () => {
  it.each([
    ["at center", "at 2000 from start"],
    ["at 2000 from start", "at 2000 from end"],
    ["at center", "at 2000 from end"],
    ["at center", "at 2000 from a.top"],
    ["at 2000 from a.top", "at 2000 from a.bottom"],
  ])("%s → %s", (p, q) => {
    rewritten(withDoor(p), withDoor(q), "k");
    const d = diffPlans(withDoor(p), withDoor(q));
    expect(d.openings).toMatchObject([
      {
        id: "k",
        change: "changed",
        placementChanged: true,
        relationBefore: `between a and b ${p}`,
        relationAfter: `between a and b ${q}`,
      },
    ]);
    expect(d.summary).toEqual([`door k placement rule changed: between a and b ${p} → between a and b ${q}`]);
  });

  it("on a written wall and on a room's edge, for a window and a cased opening too", () => {
    const wall = "wall id=w partition thickness 100 { (4000,0) (4000,4000) }";
    for (const kind of ["door", "window", "opening"])
      for (const host of ["w", "a.left"]) {
        const at = (pos: string) =>
          plan(A, B, host === "w" ? wall : WALLS, `${kind} id=k on ${host} at ${pos} width 900`);
        rewritten(at("center"), at("2000 from start"), "k");
        rewritten(at("2000 from start"), at("2000 from end"), "k");
      }
  });

  it("turned, mirrored and nested instances", () => {
    for (const frame of ["", "rotate 90", "rotate 180", "mirror x", "rotate 270 mirror y"]) {
      const placed = (pos: string) =>
        plan(`component wing() { ${A}\n${B}\n${WALLS}\n${door(pos)} }`, `place wing() as q at (0,9000) ${frame}`);
      rewritten(placed("at center"), placed("at 2000 from start"), "q.k");
      rewritten(placed("at 2000 from start"), placed("at 2000 from end"), "q.k");
      same(placed("at center"), placed("at   center\t"), "q.k");
    }
  });

  it("each copy of one component, and nothing else of it", () => {
    const two = (pos: string) =>
      plan(
        `component wing() { ${A}\n${B}\n${WALLS}\n${door(pos)} }`,
        "place wing() as p at (0,0)",
        "place wing() as q at (0,9000)",
      );
    const r = impact(two("at center"), two("at 2000 from end"), { lock: ["p.k", "q.k", "p.a", "q.b"] });
    expect(r.lock!.violations.map((v) => v.id)).toEqual(["p.k", "q.k"]);
    expect(r.changed.map((c) => c.id)).toEqual(["p.k", "q.k"]);
  });

  it("says once what an opening did when it also slid or grew", () => {
    const r = impact(withDoor("at 2000 from start"), withDoor("at 1500 from start"), { lock: ["k"] });
    expect(r.changed).toMatchObject([{ id: "k", change: "moved", detail: "moved 500 mm up" }]);
    const both = impact(withDoor("at 2000 from start"), withDoor("at 1500 from end"));
    expect(both.changed[0]!.change).toBe("moved");
    expect(both.changed[0]!.detail).toBe(
      "placement rule changed: between a and b at 2000 from start → between a and b at 1500 from end; moved 500 mm down",
    );
  });
});

suite("L39: a room placed by another rule at the same spot", () => {
  const SIZE = "size 4000x4000";
  it.each([
    [`room id=b at (4000,0) ${SIZE}`, `room id=b right-of a ${SIZE}`],
    [`room id=b at (4000,0) ${SIZE}`, `room id=b at (E,0) ${SIZE}`],
    [`room id=b right-of a ${SIZE}`, `room id=b right-of a align bottom ${SIZE}`],
    [`room id=b right-of a ${SIZE}`, `room id=b at (E,0) ${SIZE}`],
  ])("%s → %s", (p, q) => {
    rewritten(withB(p), withB(q), "b");
    expect(diffPlans(withB(p), withB(q)).rooms).toMatchObject([{ id: "b", change: "changed" }]);
  });

  it("quotes both clauses, and the door beside it is not held for it", () => {
    const r = impact(withB(B), withB(`room id=b right-of a ${SIZE}`), { lock: ["b", "k"] });
    expect(r.lock!.violations.map((v) => v.message)).toEqual([
      'Locked room "b" placement rule changed: at (4000, 0) → right-of a.',
    ]);
    expect(r.held).toEqual([]);
    expect(diffPlans(withB(B), withB(`room id=b right-of a ${SIZE}`))).toMatchObject({
      rooms: [{ id: "b", change: "changed", placementBefore: "at (4000, 0)", placementAfter: "right-of a" }],
      summary: ["b placement rule changed: at (4000, 0) → right-of a"],
    });
  });

  it("a new label does not hide it, in any script or with none", () => {
    for (const label of ["Kitchen", "厨房", ""]) {
      const r = impact(withB(B), withB(`room id=b right-of a ${SIZE} label "${label}"`), { lock: ["b"] });
      expect(r.lock!.violations.map((v) => v.detail)).toEqual(["placement rule changed: at (4000, 0) → right-of a"]);
    }
    const only = impact(withB(B), withB(`${B} label "Kitchen"`), { lock: ["b"] });
    expect(only.lock!.ok).toBe(true);
  });

  it("the `place` round a component, and the other kinds a clause places", () => {
    const placed = (at: string) =>
      plan("let E = 4000", A, `component c() { room id=r at (0,0) ${SIZE} }`, `place c() as u at ${at}`);
    rewritten(placed("(4000,0)"), placed("(E,0)"), "u.r");
    expect(impact(placed("(4000,0)"), placed("(E,0)")).changed[0]!.detail).toBe(
      "placement rule changed: place u at (4000, 0) → place u at (E, 0)",
    );
    const wall = (points: string) => plan(A, B, `wall id=w partition thickness 100 { ${points} }`);
    rewritten(wall("(4000,0) (4000,4000)"), wall("(a.right,0) (a.right,4000)"), "w");
    const sofa = (at: string) => plan(A, `furniture sofa id=s ${at} size 1000x1000`);
    rewritten(sofa("at (1500,1500)"), sofa("at (a.cx - 500,1500)"), "s");
  });

  it("a strip written for rooms at points", () => {
    const own = plan("room id=a at (0,0) size 3000x4000", "room id=b at (3000,0) size 2000x4000");
    const strip = (gap: string) =>
      plan(`strip right at (0,0) gap ${gap} height 4000 {\nroom id=a size 3000\nroom id=b size 2000\n}`);
    rewritten(own, strip("0"), "b");
    same(strip("0"), strip("1 - 1"), "a", "b");
  });
});

suite("the same rule written another way is no change", () => {
  it.each([
    ["spaces and a comment", "at center", "at    center  width 900 # the middle\n #"],
    ["arithmetic on numbers", "at 2000 from start", "at (1000+1000) from start"],
    ["a unit", "at 2000 from start", "at 2m from start"],
    ["a compass word", "at 2000 from a.top", "at 2000 from a.north"],
  ])("%s", (_, p, q) => same(withDoor(p), withDoor(q), "a", "b", "k"));

  it("a percentage and center, a plain length and the same from the start, a window's default", () => {
    const wall = "wall id=w partition thickness 100 { (4000,0) (4000,4000) }";
    const on = (pos: string) => plan(A, B, wall, `door id=k on w ${pos} width 900`);
    same(on("at 50%"), on("at center"), "k");
    same(on("at 2000"), on("at 2000 from start"), "k");
    const pane = (pos: string) => plan(A, WALLS, `window id=k on a.top ${pos} width 900`);
    same(pane(""), pane("at center"), "k");
  });

  it("the rooms of `between` the other way round, the default align and gap", () => {
    same(plan(A, B, WALLS, door("at center")), plan(A, B, WALLS, door("at center", "b and a")), "k");
    const rel = (clause: string) => withB(`room id=b right-of a ${clause} size 4000x4000`);
    same(rel(""), rel("align top"), "b");
    same(rel(""), rel("gap 0"), "b");
    same(rel("align middle"), rel("align center"), "b");
  });

  it("an outline written as numbers in another form, and lines in another order", () => {
    const ring = "room id=b polygon (4000,0) (8000,0) (8000,4000) (4000,4000)";
    // A box written as a polygon always had a row; only its points are no rule of their own.
    expect(impact(withB(B), withB(ring)).changed[0]!.detail).toBe("changed");
    same(withB(ring), withB("room id=b polygon (4000,4000) (8000,4000) (8000,0) (4000,0)"), "b");
  });

  it("but a furniture outline that reads another name, or a name defined another way, is a change", () => {
    const piece = (w: string, head = "let W = 2000") =>
      plan(head, A, `furniture counter id=c polygon (0,0) (${w},0) (${w},600) (0,600) in a`);
    rewritten(piece("2000"), piece("W"), "c");
    const way = impact(piece("W"), piece("W", "let D = 4000\nlet W = D / 2"), { lock: ["c"] });
    expect(way.lock).toMatchObject({ ok: false, checked: true });
    same(piece("W"), piece("W").replace("(0,0) (W,0)", "(0, 0)  (W, 0)"), "c");
  });

  it("a room or a `let` that was only renamed", () => {
    const named = (id: string) =>
      plan(`room id=${id} at (0,0) size 4000x4000 label "Hall"`, `room id=b right-of ${id} size 4000x4000`);
    expect(impact(named("a"), named("hall"), { lock: ["b"] }).lock!.ok).toBe(true);
    const half = (n: string) => plan(`let ${n} = 2000`, A, B, WALLS, door(`at ${n} from start`));
    expect(impact(half("H"), half("MID"), { lock: ["k"] }).lock!.ok).toBe(true);
  });
});

suite("a name the rule reads", () => {
  const half = (h: string, w = 4000) => plan(`let W = ${w}`, `let H = ${h}`, A, B, WALLS, door("at H from start"));
  it("given by another expression is a change, with a row that names it", () => {
    const r = impact(half("2000"), half("W / 2"), { lock: ["k", "a"] });
    expect(r.lock!.violations.map((v) => v.detail)).toEqual([
      "placement rule changed: it reads H, which is defined another way",
    ]);
    expect(r.changed).toMatchObject([
      {
        id: "k",
        change: "changed",
        detail: r.lock!.violations[0]!.detail,
        root: "let",
        why: [{ via: "param", name: "H" }],
      },
    ]);
    expect(r.summary).toContain("    why: reads H (2000 → W / 2)");
    expect(r.held).toEqual([]);
    expect(diffReport(half("2000"), half("W / 2")).openings.changed).toMatchObject([{ id: "k" }]);
    const twice = (body: string) => plan(`let f(x) = ${body}`, A, "room id=b at (f(2000),0) size 4000x4000");
    expect(impact(twice("x * 2"), twice("x + 2000"), { lock: ["b"] }).lock!.ok).toBe(false);
    // Two steps away, and the argument of a component.
    const far = (q: string) => plan("let W = 4000", `let Q = ${q}`, "let H = Q", A, B, WALLS, door("at H from start"));
    expect(impact(far("2000"), far("W / 2"), { lock: ["k"] }).lock!.ok).toBe(false);
    const arg = (v: string) =>
      plan(
        "let W = 4000",
        `component c(h) { ${A}\n${B}\n${WALLS}\n${door("at h from start")} }`,
        `place c(${v}) as u at (0,0)`,
      );
    expect(impact(arg("2000"), arg("W / 2"), { lock: ["u.k"] }).lock!.ok).toBe(false);
  });
  it("that another renamed name reads, or that is written another way, is no change", () => {
    const named = (w: string, h: string, by = "/ 2") =>
      plan(`let ${w} = 4000`, `let ${h} = ${w} ${by}`, A, B, WALLS, door(`at ${h} from start`));
    for (const [x, y] of [
      [named("W", "HALF"), named("WIDTH", "HALF")],
      [named("W", "HALF"), named("WIDTH", "MID")],
      [named("W", "HALF"), named("W", "HALF", "/ (1 + 1)")],
      [named("W", "HALF"), named("WIDTH", "MID", "/ (1 + 1) # half")],
    ] as const)
      same(x, y, "k", "a", "b");
    // Two names of one value: which of them it reads is not known from the value.
    const two = (p: string, q: string, by: string) =>
      plan(`let ${p} = 4000`, `let ${q} = 4000`, `let H = ${by} / 2`, A, B, WALLS, door("at H from start"));
    expect(impact(two("V", "W", "V"), two("V", "W", "W"), { lock: ["k"] }).lock!.ok).toBe(false);
  });
  it("that is a parameter or the variable of a `for` keeps its name: another is reported", () => {
    const inner = (n: string) =>
      plan(`component c(${n}) { room id=r at (${n},0) size 900x900 }`, "place c(500) as x at (0,0)");
    expect(impact(inner("w"), inner("v"), { lock: ["x.r"] }).lock!.ok).toBe(false);
    const loop = (n: string) => plan(`for ${n} in 0..1 { room at (${n} * 3000,0) size 900x900 }`);
    expect(impact(loop("i"), loop("j")).changed.length).toBeGreaterThan(0);
  });
  it("is looked behind once, in steps that grow with what it reads and not with the elements that read it", () => {
    const work = (turns: number, doors: number): number => {
      const text = (by: string) =>
        plan(
          "let S = 1",
          "let t = 0",
          `for i in 0..${turns} {\nlet u = ${by}\nt = t + u\n}`,
          ...Array.from({ length: doors }, (_, k) => `column id=c${k} at (t + ${k * 900}, 0) size 300x300`),
        );
      const [x, y] = [text("i * S"), text("S * i * 1")];
      const defs = definitionsOf(parse(x).plan!, parse(y).plan!);
      const irs: ResolvedPlan[] = [];
      const [a, b] = [x, y].map((src, k) => {
        const ast = parse(src).plan!;
        const { trace, value } = traceScopes(() => resolveAllUnmemoised(ast, BUILTIN_REGISTRY, NULL_WORLD));
        irs.push(value.ir!);
        return bindingSide(src, ast, defs![k]!, trace, new Map([[undefined, trace.storeys.get(value.ir!)!]]));
      });
      const rules = new PlacementRules(
        [x, y].map((src, k) => {
          const ast = parse(src).plan!;
          return { plan: ast, index: indexStatements(ast), ir: irs[k]! };
        }) as [RuleSide, RuleSide],
        new Map(),
        new Map(),
      );
      const storey = new BindingChanges(a!, b!).storeys(undefined, undefined);
      const before = a!.trace.work + b!.trace.work;
      for (let k = 0; k < doors; k++)
        expect(storey.redefined(new Set(["t"]), rules, (s) => s.elements.get(`c${k}`))?.name).toBe("u");
      return a!.trace.work + b!.trace.work - before;
    };
    const [one, twice, many] = [work(400, 1), work(800, 1), work(400, 50)];
    // Each side's reads are paid for before they are copied.
    expect(one).toBeGreaterThan(800);
    expect(twice).toBeLessThan(2.1 * one);
    expect(many - one).toBeLessThan(50 * 20);
  });
  it("given another number is judged by where the element went", () => {
    expect(impact(half("2000"), half("1000 + 1000"), { lock: ["k"] }).lock!.ok).toBe(true);
    expect(impact(half("2000"), half("2000", 5000), { lock: ["k"] }).lock!.ok).toBe(true);
    expect(impact(half("2000"), half("1900"), { lock: ["k"] }).lock!.violations).toMatchObject([{ change: "moved" }]);
  });
});

suite("F4: axes and zones have rows", () => {
  const grid = (y: string, zone = 'zone north "North"', w = 3000) =>
    plan(`let W = ${w}`, `axes { x at 0, 4000\ny at 0, ${y} }`, `${zone} { room id=a at (0,0) size 4000x3000 }`);
  it("an axis that moved, came or went", () => {
    const r = impact(grid("3000"), grid("3500"));
    expect(r.changed).toMatchObject([
      { kind: "axis", name: "A", change: "moved", detail: "moved 500 mm down", root: "edited" },
    ]);
    expect(r.summary).toContain("Changed (1):");
    expect(r.summary).toContain("  axis A moved 500 mm down");
    const more = impact(grid("3000"), grid("3000, 4000"));
    expect(more.changed.map((c) => [c.name, c.change])).toEqual([
      ["A", "moved"],
      ["B", "moved"],
      ["C", "added"],
    ]);
    const let_ = impact(grid("W"), grid("W", undefined, 3200));
    expect(let_.changed).toMatchObject([{ kind: "axis", root: "let", why: [{ name: "W", change: "3000 → 3200" }] }]);
  });
  it("a zone given another name, an empty one, none, or a fill", () => {
    const zone = (z: string) => impact(grid("3000"), grid("3000", z)).changed.map((c) => [c.kind, c.name, c.detail]);
    expect(zone('zone north "South"')).toEqual([["zone", "north", 'relabeled "North" → "South"']]);
    expect(zone('zone north "北区"')).toEqual([["zone", "north", 'relabeled "North" → "北区"']]);
    expect(zone('zone north ""')).toEqual([["zone", "north", 'relabeled "North" → ""']]);
    expect(zone("zone north")).toEqual([["zone", "north", 'relabeled "North" → (no label)']]);
    expect(zone('zone north "North" fill "#aabbcc"')).toEqual([["zone", "north", "fill (none) → #aabbcc"]]);
    expect(zone('zone hall "North"')).toEqual([
      ["zone", "hall", "added"],
      ["zone", "north", "removed"],
    ]);
  });
  it("no row without an edit, and the report of `arch diff` has the same rows", () => {
    expect(impact(grid("3000"), grid("  3000 # edge")).changed).toEqual([]);
    const d = diffReport(grid("3000"), grid("3500", 'zone north "South"'));
    expect(d.other.changed.map((c) => `${c.kind} ${c.name}`)).toEqual(["axis A", "zone north"]);
  });
  it("an axis is the whole plan's: one row, whatever number of storeys", () => {
    const three = (y: string, h: string) =>
      plan(
        "let G = 1000",
        `let H = ${h}`,
        `axes { x at 0, 4000\ny at 0, ${y} }`,
        ...[1, 2, 3].map((n) => `level ${n} { zone z "${y}" { room id=a at (H,0) size 4000x4000 } }`),
      );
    const r = impact(three("3000", "1000"), three("3500", "G"));
    const rows = (of: { kind: string; name: string }[]) => of.map((c) => `${c.kind} ${c.name}`);
    expect(rows(r.changed)).toEqual(["axis A", "room a", "zone z"]);
    expect(r.other_storeys!.map((s) => rows(s.changed))).toEqual([
      ["room a", "zone z"],
      ["room a", "zone z"],
    ]);
  });
  it("on an upper storey, where a component's own namespace is no zone", () => {
    const two = (z: string) => plan(`level 1 { ${A} }`, `level 2 { zone n "${z}" { ${A} } }`);
    expect(impact(two("N"), two("S")).other_storeys).toMatchObject([
      { level: 2, changed: [{ kind: "zone", name: "n", detail: 'relabeled "N" → "S"' }] },
    ]);
    const placed = (as: string) => plan(`component c() { ${A} }`, `place c() as ${as} at (0,0)`);
    expect(impact(placed("u"), placed("v")).changed.some((c) => c.kind === "zone")).toBe(false);
  });
});

it("an upper storey's rule has its row, and a `for` body's", () => {
  const two = (pos: string) => plan(`level 1 { ${A} }`, `level 2 { ${A}\n${B}\n${WALLS}\n${door(pos)} }`);
  expect(impact(two("at center"), two("at 2000 from end")).other_storeys).toMatchObject([
    { level: 2, changed: [{ id: "k", change: "changed" }] },
  ]);
  const loop = (x: string) => plan("for i in 0..3 {", `room at (${x},0) size 4000x4000`, "}");
  const r = impact(loop("i * 4000"), loop("i * 2000 * 2"));
  expect(r.changed.every((c) => c.detail.startsWith("placement rule changed: "))).toBe(true);
  expect(r.changed.length).toBeGreaterThan(1);
});

it("quotes a long clause cut, never whole", () => {
  const long = `max(${"0,".repeat(30000)}W)`;
  const at = (x: string) => plan("let W = 4000", A, `room id=b at (${x},0) size 4000x4000`);
  const r = impact(at("4000"), at(long), { lock: ["b"] });
  expect(r.ok).toBe(true);
  expect(r.lock!.ok).toBe(false);
  expect(JSON.stringify(r.changed).length + JSON.stringify(r.lock).length).toBeLessThan(1500);
});

it("the command line says what the library says, and putting the clause back passes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rule-"));
  const file = (name: string, text: string): string => {
    writeFileSync(join(dir, name), text);
    return join(dir, name);
  };
  const old = file("old.arch", withDoor("at center"));
  const now = file("new.arch", withDoor("at 2000 from start"));
  const back = file("back.arch", withDoor("at   center"));
  const run = (x: string) => runArch(["impact", x, "--against", old, "--lock", "k", "--json"]);
  const bad = await run(now);
  expect(bad.status).toBe(2);
  const lib = impact(withDoor("at center"), withDoor("at 2000 from start"), { lock: ["k"] });
  expect(JSON.parse(bad.stdout).lock).toEqual(JSON.parse(JSON.stringify(lib.lock)));
  expect((await run(back)).status).toBe(0);
}, 20_000);

it("reads the clause of an imported component in its own file", () => {
  const lib = (pos: string) =>
    makeVirtualWorld({ "lib.arch": plan(`component wing() { ${A}\n${B}\n${WALLS}\n${door(pos)} }`) });
  const src = plan('import "lib.arch": wing', "place wing() as q at (0,0)");
  const r = impact(src, src, { beforeWorld: lib("at center"), world: lib("at 2000 from start"), lock: ["q.k"] });
  expect(r.lock).toMatchObject({ ok: false, violations: [{ id: "q.k", change: "changed" }] });
});
