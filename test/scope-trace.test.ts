/**
 * PS4.7 (card RM2.3): `impact` resolves bindings, not names. One binding is one variable of one scope,
 * and what is compared is the value an element read. And the whole-plan warning of PS4.6, which pairs
 * by the floor it is about. The same edit on two storeys, in two instances, and with an element gone.
 */
import { describe as suite, expect, it } from "vitest";
import { impact, lint, makeVirtualWorld, resolvePlan } from "../src/index.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
type Report = ReturnType<typeof impact>;
/** The report of one text replacement, which must be there once. */
const edit = (src: string, from: string, to: string, world?: ReturnType<typeof makeVirtualWorld>): Report => {
  expect(src.split(from)).toHaveLength(2);
  const r = impact(src, src.replace(from, to), world ? { world } : {});
  expect(r.ok, r.summary.join("\n")).toBe(true);
  return r;
};
const why = (steps: Report["held"][number]["because"]): string => steps.map((s) => `${s.name} ${s.change}`).join(" < ");
const changed = (r: Report): string[] => r.changed.map((c) => `${c.name}: ${why(c.why)}`);
const held = (r: Report): string[] => r.held.map((h) => `${h.name}: ${why(h.because)}`);
const lets = (r: Report): string[] => r.lets.map((l) => (l.reads ? `${l.name} reads ${l.reads}` : l.name));

suite("a binding is one variable of one scope", () => {
  const TWO = plan(`  let A = 3000
  let B = 3000
  component unit(w) {
    let BEDW = w - 1000
    room id=r at (0,0) size 4000x4000
    furniture bed id=b at (0,0) size BEDW x 2000
  }
  place unit(A) as p at (0,0)
  place unit(B) as q at (9000,0) rotate 90 mirror x`);

  it("a component's `let` is one per placed instance: the other instance neither changed nor held", () => {
    const p = edit(TWO, "A = 3000", "A = 3500");
    expect(changed(p)).toEqual(["p.b: BEDW reads w < w reads A < A 3000 → 3500"]);
    expect(held(p)).toEqual([]);
    const q = edit(TWO, "B = 3000", "B = 3500");
    expect(changed(q)).toEqual(["q.b: BEDW reads w < w reads B < B 3000 → 3500"]);
    expect(held(q)).toEqual([]);
  });

  it("an argument written differently is the root of what reads it, in its own instance", () => {
    const r = edit(TWO, "unit(B)", "unit(3500)");
    expect(changed(r)).toEqual(["q.b: BEDW reads w < w changed"]);
    expect(r.changed[0]!.root).toBe("let");
    expect(held(r)).toEqual([]);
  });

  it("a block's `let W` is not the plan's `W`", () => {
    const src = plan(`  let W = 3000
  let K = 1000
  room id=a at (0,0) size W x 3000
  if true {
    let W = K
    room id=c at (0,9000) size W x 3000
  }`);
    const r = edit(src, "K = 1000", "K = 2000");
    expect(r.lets).toEqual([
      { name: "K", before: "1000", after: "2000" },
      { name: "W", before: "K", after: "K", reads: ["K"] },
    ]);
    expect(changed(r)).toEqual(["c: W reads K < K 1000 → 2000"]);
    expect(held(r)).toEqual([]);
    const top = edit(src, "W = 3000", "W = 3500");
    expect(changed(top)).toEqual(["a: W 3000 → 3500"]);
    expect(held(top)).toEqual([]);
  });

  it("a name rebound later in the same scope is read as it stood where it was read", () => {
    const src = plan(`  let W = 1000
  let K = 500
  room id=a at (0,0) size 3000 x 3000
  furniture table id=t at (W,0) size 500x500
  W = W + K
  furniture table id=u at (W,0) size 500x500`);
    const r = edit(src, "K = 500", "K = 900");
    expect(changed(r)).toEqual(["u: W reads K < K 500 → 900"]);
    expect(held(r)).toEqual([]);
  });

  it("each storey binds for itself, and similar rooms on two storeys are told apart", () => {
    const src = plan(`  let G = 3000
  level 1 {
    let W = G
    room id=a at (0,0) size W x 3000
  }
  level 2 {
    let W = 3000
    room id=a at (0,0) size W x 3000
  }`);
    const up = edit(src, "W = 3000", "W = 3500");
    expect(changed(up)).toEqual([]);
    expect(held(up)).toEqual([]);
    expect(up.other_storeys!.map((s) => [s.level, s.changed.map((c) => `${c.name}: ${why(c.why)}`)])).toEqual([
      [2, ["a: W 3000 → 3500"]],
    ]);
    const down = edit(src, "G = 3000", "G = 3500");
    expect(changed(down)).toEqual(["a: W reads G < G 3000 → 3500"]);
    expect(down.other_storeys).toBeUndefined();
  });

  it("a module's `let` and the plan's of the same name, read through an imported component", () => {
    const world = makeVirtualWorld({
      "u.arch": `plan "U" {\n  let D = 2000\n  component u(w) { room id=r at (0,0) size w x D }\n}\n`,
    });
    const src = `${plan(`  import "u.arch": u\n  let N = 3000\n  place u(N) as p at (0,0)\n  place u(4000) as q at (9000,0)`)}`;
    const r = edit(src, "N = 3000", "N = 3500", world);
    expect(changed(r)).toEqual(["p.r: N 3000 → 3500"]);
    expect(held(r)).toEqual([]);
  });

  it("an element taken away leaves the others' bindings as they were", () => {
    const src = plan(`  let D = 1000
  room id=h at (0,0) size 9000x4000
  for i in 0..3 { furniture chair at (i*D + 500, 500) size 500x500 }`);
    const r = edit(src, "0..3", "0..2");
    expect(changed(r).map((c) => c.split(":")[0])).toEqual(["chair_3"]);
    expect(held(r)).toEqual([]);
  });
});

suite("a value, not a name", () => {
  it("a binding whose value stayed changes nothing and holds nothing", () => {
    const src = plan(`  let W = 3000
  let x = 0 * W
  let y = max(W, 9000)
  room id=r at (0,0) size 9000x9000
  furniture bed id=b at (x, 0) size 1000x2000
  furniture bed id=c at (0, y - 3000) size 1000x2000
  for i in 0..3 { furniture chair at (i*W, 4000) size 500x500 }`);
    const r = edit(src, "W = 3000", "W = 3500");
    expect(lets(r)).toEqual(["W"]);
    expect(changed(r)).toEqual(["chair_4: W 3000 → 3500", "chair_5: W 3000 → 3500"]);
    // The loop's first chair stands at 0*W: nothing it reads could have moved it.
    expect(held(r)).toEqual([]);
  });

  it("an element that did not follow a value it reads is still held", () => {
    const src = plan(`  let W = 3000
  room id=r at (0,0) size 9000x9000
  furniture bed id=b at (min(W, 2000), 0) size 1000x2000`);
    const r = edit(src, "W = 3000", "W = 3500");
    expect(changed(r)).toEqual([]);
    expect(held(r)).toEqual(["b: W 3000 → 3500"]);
  });

  it("a `let` written another way for the same value is listed, and reaches nothing", () => {
    const src = plan(`  let W = 3000\n  room id=r at (0,0) size W x 3000`);
    const r = edit(src, "W = 3000", "W = 2 * 1500");
    expect(lets(r)).toEqual(["W"]);
    expect([changed(r), held(r)]).toEqual([[], []]);
  });

  it("a function changed with its text, or with what it reads", () => {
    const src = plan(`  let K = 100
  let f(a) = a + K
  room id=r at (0,0) size f(3000) x 3000`);
    expect(changed(edit(src, "K = 100", "K = 200"))).toEqual(["r: f reads K < K 100 → 200"]);
    expect(changed(edit(src, "a + K", "a - K"))).toEqual([
      "r: f(a) = a + K".replace("f(a) = a + K", "f a + K → a - K"),
    ]);
  });
});

suite("a long program", () => {
  it("a `while` of thousands of turns, each reading the last, is answered without running deep", () => {
    const src = plan(`  let N = 1
  let x = 0
  let n = 0
  while n < 5000 { let t = x + N
    x = t
    n = n + 1 }
  room id=r at (0,0) size 3000 x (x + 1000)`);
    const r = edit(src, "N = 1", "N = 2");
    expect(r.changed.map((c) => [c.name, c.root])).toEqual([["r", "let"]]);
    expect(r.changed[0]!.why.at(-1)).toMatchObject({ name: "N", change: "1 → 2" });
  }, 30_000);
});

suite("a warning about a piece of floor (PS4.6)", () => {
  // The floor right of `a` and `b` is in no room; the warning sits on the first room beside it.
  const src = plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  room id=a at (0,0) size 5000x3000 label "A"
  room id=b at (0,3000) size 5000x3000 label "B"`);
  const site = (s: string): string => {
    const d = lint(s).filter((x) => x.code === "W_FLOOR_UNASSIGNED");
    expect(d).toHaveLength(1);
    return s.slice(d[0]!.span!.start, d[0]!.span!.end).slice(0, 9);
  };
  const floors = (r: Report) =>
    [r.diagnostics.broke, r.diagnostics.healed].map((xs) => xs.filter((d) => d.code === "W_FLOOR_UNASSIGNED").length);

  it("is one finding when another room comes to stand beside the floor first", () => {
    const after = src.replace("  room id=a", '  room id=n at (5000,0) size 1000x6000 label "N"\n  room id=a');
    expect([site(src), site(after)]).toEqual(["room id=a", "room id=n"]);
    expect(floors(impact(src, after))).toEqual([0, 0]);
    expect(floors(impact(after, src))).toEqual([0, 0]);
  });

  it("is two when the floor is another one", () => {
    // The same rooms, and the empty floor is in another shell.
    const two = (first: number, second: number) =>
      plan(`  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall exterior thickness 200 { (20000,0) (29000,0) (29000,6000) (20000,6000) close }
  room id=a at (0,0) size ${first}x6000 label "A"
  room id=b at (20000,0) size ${second}x6000 label "B"`);
    expect(floors(impact(two(5000, 9000), two(9000, 5000)))).toEqual([1, 1]);
  });
});

suite("beside the rows (RM2.3)", () => {
  const room = 'room id=h at (0,0) size 9000x4000 label "Hall"\n';
  const paving = (xs: readonly number[], clause = "") =>
    xs.map((x) => `outdoor paving at (${x},5000) size 2000x1000${clause}\n`).join("");

  it("outdoor surfaces with no written id pair by where they stand, not by their number", () => {
    const [a, b] = [plan(room + paving([0, 3000, 6000])), plan(room + paving([3000, 6000]))];
    const gone = impact(a, b);
    expect(gone.changed.map((c) => [c.name, c.change, c.by_number])).toEqual([["paving_1", "removed", undefined]]);
    const came = impact(b, a);
    expect(came.changed.map((c) => [c.name, c.change, c.by_number])).toEqual([["paving_1", "added", undefined]]);
    // One that moved while another went cannot be told from them all: said, not guessed in silence.
    const both = impact(a, plan(room + paving([3400, 6400])));
    expect(both.changed.length).toBeGreaterThan(0);
    for (const c of both.changed.filter((x) => x.change === "moved")) expect(c.by_number).toBe(true);
  });

  it("a storey's own figures are named in `not_read`, and an edit of one has no row", () => {
    const src = plan(
      "  level 1 height 2800 { room id=a at (0,0) size 3000x3000 }\n  level 2 { room id=b at (0,0) size 3000x3000 }",
    );
    const r = edit(src, "height 2800", "height 3100");
    expect(changed(r)).toEqual([]);
    for (const part of [r.coverage!.elements, r.coverage!.other_storeys!])
      expect(part.not_read).toEqual(expect.arrayContaining(["level.height", "level.clear", "level.slab"]));
  });

  it("the exterior walls two instances derived have a name each; one alone keeps the plain one", () => {
    const unit = `  component u(w) {
    room id=a at (0,0) size w x 3000
    walls from rooms exterior 200 partition 100
  }\n`;
    const two = plan(`${unit}  place u(3000) as p at (0,0)\n  place u(4000) as q at (20000,0) rotate 90`);
    const names = (r: Report) => r.changed.filter((c) => c.kind === "wall").map((c) => c.name);
    expect(names(edit(two, "u(4000)", "u(4500)"))).toEqual(["the exterior wall derived from the rooms in q"]);
    expect(names(edit(two, "u(3000)", "u(3500)"))).toEqual(["the exterior wall derived from the rooms in p"]);
    const one = plan(`${unit}  place u(3000) as p at (0,0)`);
    expect(names(edit(one, "u(3000)", "u(3500)"))).toEqual(["the exterior wall derived from the rooms"]);
  });

  it("an error both sides have is listed, beside the ones only one has", () => {
    const src = plan("  room id=a at (0,0) size 3000x3000\n  room id=a at (9000,0) size 3000x3000");
    const r = impact(src, src.replace("9000", "8000").replace("units mm", "units mm\n  furniture bed at (nope,0)"));
    expect(r.ok).toBe(false);
    expect(r.diagnostics.unchanged_errors?.map((d) => d.code)).toEqual(["E_DUP_ID"]);
    expect(r.diagnostics.broke.map((d) => d.code)).toContain("E_UNKNOWN_REF");
    expect(r.diagnostics.broke.map((d) => d.code)).not.toContain("E_DUP_ID");
    expect(r.summary.some((l) => l === "Errors both sides have (1):")).toBe(true);
    const fine = plan("  room id=a at (0,0) size 3000x3000");
    expect(impact(fine, fine).diagnostics).not.toHaveProperty("unchanged_errors");
  });
});

it("asking for the bindings changes nothing of the resolution everyone else reads", () => {
  const src = plan("  let W = 3000\n  room id=r at (0,0) size W x 3000");
  const before = resolvePlan(src).ir;
  impact(src, src.replace("3000\n", "3500\n"));
  expect(resolvePlan(src).ir).toEqual(before);
});
