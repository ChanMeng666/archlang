/**
 * `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]` (card RM9.146, issue #1608, design
 * `docs/plans/product-roadmap/design/roof-window.md`): a window in a declared roof plane.
 *
 * The design's acceptance tests in its order: (1) on a 26° slope, `width 680 length 1180` has a plan
 * depth of 1060.58 and its sill and head at `z(at) ∓ 258.64`; (2) the host found by default, named,
 * none, two, and a roof without planes, and a footprint across a ridge or past the outline as
 * `E_ROOF_WINDOW_FACE`; (3) with and without a window, `describe --facts headroom` and the
 * `--overlay headroom` lines are byte-identical; (4) an imported file placed turned and mirrored
 * carries the window; (5) the legend row only when used. The byte-identity law is
 * `roof-window-byte-identity.test.ts`; `test/spec-forms.test.ts` covers the form and its refusals.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  makeVirtualWorld,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
  type RRoofWindow,
} from "../src/index.js";
import { makeFrame, tp } from "../src/frame.js";
import type { Point } from "../src/ast.js";
import { HEADROOM_LAYER } from "../src/overlays/headroom.js";

const plan = (body: string) => `plan "R" {\n  units mm\n  height 2600\n${body}\n}\n`;
const BOX =
  "  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n" +
  "  room id=attic at (100,100) size 7800x4800 uses bedroom\n";
const GABLE26 = `${BOX}  roof overhang 600 ridge x pitch 26\n`;

/** Every element of every storey (or of the one plan) a source resolves to. */
function elementsOf(src: string, world = makeVirtualWorld({})) {
  const r = resolvePlan(src, { world });
  return r.levels.length > 0 ? r.levels.flatMap((l) => l.ir.elements) : r.ir!.elements;
}
const windowsOf = (src: string, world?: ReturnType<typeof makeVirtualWorld>) =>
  elementsOf(src, world).filter((e): e is RRoofWindow => e.kind === "roof_window");
/** The windows without their source spans, which move with the text around them. */
const placedOf = (src: string) => windowsOf(src).map(({ span: _span, ...w }) => w);
const roofsOf = (src: string, world?: ReturnType<typeof makeVirtualWorld>) =>
  elementsOf(src, world).filter((e): e is RRoof => e.kind === "roof");
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string) => errors(src).map((d) => d.code);
const rad = (deg: number) => (deg * Math.PI) / 180;

suite("1. on a 26° slope: the footprint foreshortened, the sill and head off the plane", () => {
  const src = plan(`${GABLE26}  roof_window id=rw1 at (4200, 1500) width 680 length 1180`);
  const [w] = windowsOf(src);

  it("plan depth 1180 · cos 26° = 1060.58 up the slope, 680 along the level line", () => {
    expect(errors(src)).toEqual([]);
    const xs = w!.footprint.map((p) => p.x);
    const ys = w!.footprint.map((p) => p.y);
    // A `ridge x` gable's north face rises in +y: the slope runs along y, the level line along x.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(680, 9);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1060.58, 2);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1180 * Math.cos(rad(26)), 9);
  });

  it("sill and head at z(at) ∓ 258.64, z(at) read off the face the window sits in", () => {
    const face = roofsOf(src)[0]!.surfaces!.find(
      (s) => s.kind === "roof" && s.ring.some((p) => p.y < 1500) && s.ring.every((p) => p.y <= 2500),
    ) as RRoofSurface;
    // The face is level along x: z is linear in y between its two edges.
    const lo = face.ring.reduce((b, p, i) => (p.y < face.ring[b]!.y ? i : b), 0);
    const hi = face.ring.reduce((b, p, i) => (p.y > face.ring[b]!.y ? i : b), 0);
    const [y0, y1, z0, z1] = [face.ring[lo]!.y, face.ring[hi]!.y, face.z[lo]!, face.z[hi]!];
    const z = z0 + ((1500 - y0) * (z1 - z0)) / (y1 - y0);
    const half = 590 * Math.sin(rad(26));
    expect(half).toBeCloseTo(258.64, 2);
    expect(w!.sill).toBeCloseTo(z - half, 6);
    expect(w!.head).toBeCloseTo(z + half, 6);
  });

  it("describe() reports it, behind the heights gate a door's head uses", () => {
    const d = describePlan(src) as unknown as { roof_windows?: unknown[] };
    expect(d.roof_windows).toEqual([
      {
        id: "rw1",
        roof: "roof_1",
        at: { x: 4200, y: 1500 },
        width: 680,
        length: 1180,
        sill: expect.any(Number),
        head: expect.any(Number),
      },
    ]);
  });

  it("without a stated height, describe() reports it without sill and head", () => {
    const d = describePlan(src.replace("  height 2600\n", "")) as unknown as { roof_windows?: object[] };
    expect(d.roof_windows).toEqual([{ id: "rw1", roof: "roof_1", at: { x: 4200, y: 1500 }, width: 680, length: 1180 }]);
  });

  it("it draws one thin dashed rectangle on A-ROOF, its footprint", () => {
    const nodes = compile(src).scene!.nodes.filter((n) => n.layerName === "A-ROOF" && n.prim.t === "polygon");
    // The roof's outline, then the window.
    expect(nodes.length).toBe(2);
    const n = nodes[1]!;
    expect(n.lineType).toBe("dashed");
    expect(n.lineWeight).toBe("thin");
    expect(n.prim.t === "polygon" && n.prim.pts).toEqual(w!.footprint);
  });

  it("`arch fmt` prints it back, and the formatted plan resolves to the same window", () => {
    const named = plan(`${GABLE26}  roof_window id=rw1 at (4200, 1500) width 680 length 1180 roof roof_1`);
    for (const s of [src, named]) {
      const out = format(s);
      expect(out).toMatch(/roof_window id=rw1 at \(4200, 1500\) width 680 length 1180/);
      expect(format(out)).toBe(out);
      expect(placedOf(out)).toEqual(placedOf(s));
    }
  });

  it("the word stays a name: `let roof_window`, `room id=roof_window` parse as before", () => {
    const s = plan('  let roof_window = 3000\n  room id=roof_window at (0,0) size roof_window x 3000 label "R"');
    expect(errors(s)).toEqual([]);
  });
});

suite("2. the host, and the one face", () => {
  it("found by its centre, or named: the same window", () => {
    const found = placedOf(plan(`${GABLE26}  roof_window at (2000, 1200) width 780 length 1180`));
    const named = placedOf(plan(`${GABLE26}  roof_window at (2000, 1200) width 780 length 1180 roof roof_1`));
    expect(found.length).toBe(1);
    expect(named).toEqual(found);
  });

  it("no roof, a roof with no planes, a name that is no roof: E_ROOF_WINDOW_HOST", () => {
    const w = "  roof_window at (2000, 1200) width 780 length 1180";
    expect(codes(plan(`${BOX}${w}`))).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(codes(plan(`${BOX}  roof overhang 600\n${w}`))).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(codes(plan(`${GABLE26}${w} roof roof_9`))).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(codes(plan(`${BOX}  roof overhang 600\n${w} roof roof_1`))).toEqual(["E_ROOF_WINDOW_HOST"]);
  });

  it("a refused roof is the one error, found or named (RM9.581)", () => {
    const w = "  roof_window at (2000, 1200) width 780 length 1180";
    const refused: [string, string][] = [
      ["roof overhang 600 ridge x pitch 95", "E_ROOF_PITCH"],
      ["roof overhang 600 ridge x pitch 26 ceiling 90000", "E_ROOF_CEILING"],
      ["roof overhang -600 ridge x pitch 26", "E_ROOF_OVERHANG"],
      ["roof overhang 600 wall nope ridge x pitch 26", "E_ROOF_WALL"],
      ["roof polygon (0,0) (8000,5000) (8000,0) (0,5000) ridge x pitch 26", "E_ROOF_SELF_INTERSECT"],
    ];
    for (const [roof, code] of refused)
      for (const named of ["", " roof roof_1"]) {
        const src = plan(`${BOX}  ${roof}\n${w}${named}`);
        expect(codes(src), src).toEqual([code]);
      }
  });

  it("a refused roof answers for no window it does not lie over, and for no other name", () => {
    const small = `${BOX}  roof polygon (5000,500) (7000,500) (7000,2500) (5000,2500) ridge x pitch 95\n`;
    const at = (x: number, y: number, more = "") =>
      codes(plan(`${small}  roof_window at (${x}, ${y}) width 500 length 600${more}`)).sort();
    expect(at(6000, 1200)).toEqual(["E_ROOF_PITCH"]);
    expect(at(2000, 1200)).toEqual(["E_ROOF_PITCH", "E_ROOF_WINDOW_HOST"]);
    expect(at(6000, 1200, " roof roof_9")).toEqual(["E_ROOF_PITCH", "E_ROOF_WINDOW_HOST"]);
    // Beside a roof that stands, the window still finds that one.
    const both = `${small}  roof polygon (1000,500) (3000,500) (3000,2500) (1000,2500) rise up pitch 20\n`;
    expect(codes(plan(`${both}  roof_window at (2000, 1200) width 500 length 600`))).toEqual(["E_ROOF_PITCH"]);
    // That roof is the one it is measured against: one that runs past its eaves is still refused.
    expect(codes(plan(`${both}  roof_window at (1100, 1200) width 500 length 600`)).sort()).toEqual([
      "E_ROOF_PITCH",
      "E_ROOF_WINDOW_FACE",
    ]);
  });

  it("two roofs over its centre: E_ROOF_WINDOW_HOST, and naming one resolves it", () => {
    const two =
      `${BOX}  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 26\n` +
      "  roof polygon (1000,500) (3000,500) (3000,2500) (1000,2500) rise up pitch 20\n";
    const w = "  roof_window at (2000, 1200) width 500 length 600";
    const d = errors(plan(`${two}${w}`));
    expect(d.map((x) => x.code)).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(d[0]!.message).toMatch(/2 roofs \("roof_1", "roof_2"\)/);
    expect(codes(plan(`${two}${w} roof roof_2`))).toEqual([]);
    expect(windowsOf(plan(`${two}${w} roof roof_2`))[0]!.roof).toBe("roof_2");
  });

  it("across the ridge, past the outline, or with no size: E_ROOF_WINDOW_FACE", () => {
    // The ridge runs at y = 2500; the outline (600 overhang) ends at x = −600.
    expect(codes(plan(`${GABLE26}  roof_window at (4000, 2300) width 680 length 1180`))).toEqual([
      "E_ROOF_WINDOW_FACE",
    ]);
    expect(codes(plan(`${GABLE26}  roof_window at (-400, 1200) width 680 length 1180`))).toEqual([
      "E_ROOF_WINDOW_FACE",
    ]);
    expect(codes(plan(`${GABLE26}  roof_window at (4000, 1200) width 0 length 1180`))).toEqual(["E_ROOF_WINDOW_FACE"]);
    // Touching the ridge from its own face is inside.
    const touch = 2500 - (1180 * Math.cos(rad(26))) / 2;
    expect(codes(plan(`${GABLE26}  roof_window at (4000, ${touch - 0.001}) width 680 length 1180`))).toEqual([]);
  });

  it("a refused window draws nothing and describe() lists none", () => {
    const src = plan(`${GABLE26}  roof_window at (4000, 2300) width 680 length 1180`);
    expect(
      compile(src).scene?.nodes.filter((n) => n.layerName === "A-ROOF" && n.prim.t === "polygon").length ?? 1,
    ).toBe(1);
    expect((describePlan(src) as unknown as { roof_windows?: unknown }).roof_windows).toBeUndefined();
  });

  it("a hip face by `edges`-less hips is not needed: a `rise` mono-pitch hosts one too", () => {
    const src = plan(`${BOX}  roof overhang 600 rise up pitch 15\n  roof_window at (4000, 2500) width 780 length 1400`);
    expect(errors(src)).toEqual([]);
    const [w] = windowsOf(src);
    expect(w!.head - w!.sill).toBeCloseTo(1400 * Math.sin(rad(15)), 9);
  });

  const face = (y: number, w: string) =>
    plan(
      "  roof polygon (0,0) (3000,0) (3000,1500) (4000,1500) (4000,0) (8000,0) (8000,4000) (0,4000) " +
        `edges wall wall wall wall wall verge eave verge pitch 30 eaves 2400\n  roof_window at (3500,${y}) ${w}`,
    );

  it("an `edges` face hosts one: the slope off its eave", () => {
    const src = face(2800, "width 1000 length 1000");
    expect(errors(src)).toEqual([]);
    const [w] = windowsOf(src);
    expect(w!.head - w!.sill).toBeCloseTo(1000 * Math.sin(rad(30)), 6);
    expect((w!.head + w!.sill) / 2).toBeCloseTo(2400 + 1200 * Math.tan(rad(30)), 6);
  });

  it("a notch exactly as wide as the window, or narrower, is outside the face", () => {
    expect(codes(face(1600, "width 1000 length 1000"))).toEqual(["E_ROOF_WINDOW_FACE"]);
    expect(codes(face(1600, "width 2000 length 1000"))).toEqual(["E_ROOF_WINDOW_FACE"]);
    // Its upper edge on the notch's edge is inside.
    const y = 1500 + (1000 * Math.cos(rad(30))) / 2;
    expect(codes(face(y + 0.001, "width 1000 length 1000"))).toEqual([]);
  });

  it("a lower edge on the floor is a sill of 0, whichever side of 0 the arithmetic lands", () => {
    // A mono-pitch whose plane goes below the floor at its low eave, and the window slid down it until its lower
    // edge meets the floor.
    const at = (pitch: number, length: number, y: number) =>
      plan(
        `${BOX}  roof overhang 1500 rise up pitch ${pitch} eaves 100\n  roof_window at (4000,${y}) width 500 length ${length}`,
      );
    const raw: number[] = [];
    for (const pitch of [15, 26, 30, 45])
      for (const length of [600, 780, 1180]) {
        const why = `pitch ${pitch} length ${length}`;
        const probe = windowsOf(at(pitch, length, 2500))[0]!;
        const y = 2500 + probe.sill / Math.tan(rad(pitch));
        const src = at(pitch, length, y);
        expect(codes(src), why).toEqual([]);
        expect(Object.is(windowsOf(src)[0]!.sill, 0), why).toBe(true);
        raw.push(y);
        // A real thousandth of a millimetre below the floor is still refused, and above it still said.
        expect(codes(at(pitch, length, y + 0.001 / Math.tan(rad(pitch)))), why).toEqual(["E_HEIGHT_RANGE"]);
        expect(windowsOf(at(pitch, length, y - 0.001 / Math.tan(rad(pitch))))[0]!.sill, why).toBeCloseTo(0.001, 6);
      }
    expect(raw.length).toBe(12);
  });

  it("a roof of another placed file, copy or the plan is no host, and the message says whose the roof must be", () => {
    const ROOFED = plan(GABLE26);
    const W = "roof_window at (2000, 1200) width 780 length 1180";
    const placing = (body: string) => `plan "W" {\n  units mm\n  import "m.arch" as m\n${body}\n}\n`;
    const host = (src: string, m: string) =>
      compile(src, { world: makeVirtualWorld({ "m.arch": m }) }).diagnostics.filter(
        (d) => d.code === "E_ROOF_WINDOW_HOST",
      );
    // The plan's window over the placed file's roof, found and named, and the file's under the plan's.
    const found = host(placing(`  place m() as g at (0, 0)\n  ${W}`), ROOFED);
    const named = host(placing(`  place m() as g at (0, 0)\n  ${W} roof roof_1`), ROOFED);
    const inside = host(placing(`${GABLE26}  place m() as g at (0, 0)`), plan(`${BOX}  ${W}`));
    for (const d of [found, named, inside]) {
      expect(d.length).toBe(1);
      expect(d[0]!.message).toMatch(/of the plan or placed file it belongs to, on this storey$/);
      expect(d[0]!.hints).toBeUndefined();
    }
    // One file placed twice: copy b's window is under copy a's roof, which is written in the same file.
    const twice = host(
      placing("  place m() as a at (4000, 0)\n  place m() as b at (0, 0)"),
      plan(
        "  roof polygon (0,0) (4000,0) (4000,4000) (0,4000) rise up pitch 20\n" +
          "  roof_window at (6000,2000) width 500 length 500",
      ),
    );
    expect(twice.length).toBe(2);
    for (const d of twice) expect(d.message).toMatch(/of the plan or placed file it belongs to, on this storey$/);
  });

  it("a file called without `place` is part of the plan: its roof hosts the plan's window", () => {
    const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  m()\n  roof_window at (2000, 1200) width 780 length 1180\n}\n`;
    const world = makeVirtualWorld({ "m.arch": plan(GABLE26) });
    expect(compile(src, { world }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(windowsOf(src, world)[0]!.roof).toBe(roofsOf(src, world)[0]!.id);
  });

  it("a `roof` clause that took a statement's word as its id says so", () => {
    const w = "  roof_window at (2000, 1200) width 780 length 1180 roof";
    const hints = (src: string) => errors(src).flatMap((d) => (d.code === "E_ROOF_WINDOW_HOST" ? (d.hints ?? []) : []));
    for (const [name, src] of [
      ["overhang", plan(`${BOX}${w} overhang 600 ridge x pitch 26`)],
      ["polygon", plan(`${BOX}${w} polygon (0,0) (8000,0) (8000,5000) (0,5000) ridge x pitch 26`)],
      ["legend on the next line", plan(`${GABLE26}${w}\n  legend`)],
      ["let on the next line", plan(`${GABLE26}${w}\n  let a = 1`)],
      ["next line", plan(`${GABLE26}${w}\n  room id=z at (9000,0) size 2000x2000`)],
    ] as const) {
      expect(hints(src), name).toHaveLength(1);
      expect(hints(src)[0], name).toMatch(/takes the id of the roof/);
    }
    // A mistyped id is no statement's word.
    expect(hints(plan(`${GABLE26}${w} roof_9`))).toEqual([]);
    // Taking the hint: the statement on its own line, and the id on the next line as before.
    expect(codes(plan(`${BOX}${w.replace(/ roof$/, "")}\n  roof overhang 600 ridge x pitch 26`))).toEqual([]);
    expect(codes(plan(`${GABLE26}${w}\n  roof_1`))).toEqual([]);
  });

  it("a `roof` on the next line is a statement, not the window's clause, in both spellings", () => {
    for (const roof of [
      "overhang 600 ridge x pitch 26",
      "polygon (0,0) (8000,0) (8000,5000) (0,5000) ridge x pitch 26",
    ]) {
      const src = plan(`${BOX}  roof_window at (2000, 1200) width 780 length 1180\n  roof ${roof}`);
      expect(errors(src), roof).toEqual([]);
      expect(windowsOf(src)[0]!.roof, roof).toBe("roof_1");
    }
  });

  it("`grid` snaps the centre and the width, not the length up the slope", () => {
    const [w] = windowsOf(plan(`  grid 100\n${GABLE26}  roof_window at (2040, 1230) width 780 length 1180`));
    expect([w!.at, w!.width, w!.length]).toEqual([{ x: 2000, y: 1200 }, 800, 1180]);
  });

  it("many windows on a long face stop at the step budget", () => {
    const n = 1200;
    const top = Array.from({ length: n }, (_, i) => `(${i * 10},${i % 2})`).join(" ");
    const edges = `${"wall ".repeat(n - 1)}verge eave verge`;
    const src = plan(
      `  roof polygon ${top} (${(n - 1) * 10},4000) (0,4000) edges ${edges} pitch 30 eaves 2400\n` +
        "  for i in 0..1500 { roof_window at (6000,2500) width 10 length 10 }",
    );
    // 1500 windows: under the element limit, and under the step limit too without the window's own charge.
    expect(codes(src)).toEqual(["E_STEP_LIMIT"]);
  }, 60_000);

  it("the storey's own roof: a window on another storey than its roof finds none", () => {
    const two = (lower: string, upper: string) =>
      `plan "T" {\n  units mm\n  level 1 {\n${BOX}${lower}\n  }\n  level 2 height 2600 {\n${BOX}  roof overhang 600 ridge x pitch 26\n${upper}\n  }\n}\n`;
    const w = "  roof_window at (2000, 1200) width 780 length 1180";
    expect(codes(two("", w))).toEqual([]);
    expect(codes(two(w, ""))).toEqual(["E_ROOF_WINDOW_HOST"]);
  });

  it("inside a component it is refused, as a roof is (E_ROOF_PLACEMENT)", () => {
    const src = plan(`  component c() {\n    roof_window at (0,0) width 500 length 500\n  }\n${GABLE26}`);
    expect(codes(src)).toEqual(["E_ROOF_PLACEMENT"]);
  });
});

suite("3. the clear height does not move", () => {
  const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
  const WITH = GABLE.replace(/\n}\s*$/, "\n  roof_window id=rw at (1500, 2000) width 780 length 1180\n}\n");

  it("the fixture takes the window", () => {
    expect(WITH).not.toBe(GABLE);
    expect(errors(WITH)).toEqual([]);
    expect(windowsOf(WITH).length).toBe(1);
  });

  it("`describe --facts headroom` is byte-identical with and without it", () => {
    const facts = (s: string) =>
      JSON.stringify((describePlan(s, { facts: ["headroom"] }) as { headroom?: unknown }).headroom);
    expect(facts(GABLE)).not.toBe("undefined");
    expect(facts(WITH)).toBe(facts(GABLE));
  });

  it("the `--overlay headroom` lines are byte-identical with and without it", () => {
    const lines = (s: string) =>
      JSON.stringify(compile(s, { overlays: ["headroom"] }).scene!.nodes.filter((n) => n.layerName === HEADROOM_LAYER));
    expect(lines(GABLE)).not.toBe("[]");
    expect(lines(WITH)).toBe(lines(GABLE));
  });
});

suite("4. a placed whole-file import, turned and mirrored, carries the window", () => {
  const MOD = plan(`${GABLE26}  roof_window id=rw1 at (2000, 1200) width 780 length 1180`);
  const world = makeVirtualWorld({ "m.arch": MOD });
  const placed = (extra: string) =>
    windowsOf(`plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`, world);
  const [p0] = windowsOf(`plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (0, 0)\n}\n`, world);
  const key = (p: Point) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`;

  it.each([0, 90, 180, 270] as const)("rotate %i, plain and mirrored x and y: g · P0", (rotate) => {
    for (const mirror of [undefined, "x", "y"] as const) {
      const f = makeFrame({
        origin: { x: 1300, y: -700 },
        rotate,
        ...(mirror ? { mirror } : {}),
        prefix: "g",
        component: "m",
      });
      const [gp] = placed(`${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`);
      const why = `rotate ${rotate} mirror ${mirror}`;
      expect(gp, why).toBeDefined();
      expect(gp!.at, why).toEqual(tp(f, p0!.at));
      expect(gp!.footprint.map(key).sort(), why).toEqual(p0!.footprint.map((p) => key(tp(f, p))).sort());
      expect([gp!.width, gp!.length, gp!.sill, gp!.head], why).toEqual([p0!.width, p0!.length, p0!.sill, p0!.head]);
      expect(gp!.roof, why).toBe(p0!.roof);
      // The footprint stays in its one order: clockwise on the page, least y then least x first.
      const fp = gp!.footprint;
      const first = fp.reduce((b, p, i) => (p.y < fp[b]!.y || (p.y === fp[b]!.y && p.x < fp[b]!.x) ? i : b), 0);
      expect(first, why).toBe(0);
    }
  });
});

suite("5. the legend row only when a roof window is drawn", () => {
  const texts = (src: string) => compile(src).scene!.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));

  it("`legend` lists `roof window` with one, and not without", () => {
    const withW = plan(`${GABLE26}  roof_window at (2000, 1200) width 780 length 1180\n  legend`);
    const without = plan(`${GABLE26}  legend`);
    expect(texts(withW)).toContain("roof window");
    expect(texts(without)).not.toContain("roof window");
  });

  it("a refused window adds no row", () => {
    const refused = plan(`${GABLE26}  roof_window at (4000, 2300) width 680 length 1180\n  legend`);
    expect(
      compile(refused).scene?.nodes.some((n) => n.prim.t === "text" && n.prim.value === "roof window") ?? false,
    ).toBe(false);
  });
});
