/**
 * RM9.455: a new label neither breaks a lock nor hides another change from it.
 *
 * Law: with every label in the plan changed, a lock gives the verdict the same edit gets with
 * the labels left alone. At least one edit per element class that can carry a written id
 * (a `roof` and a `dim` cannot), each alone, with new labels, and the other way round.
 */
import { describe as suite, expect, it } from "vitest";
import type { ElementDef } from "../src/index.js";
import { impact, type ImpactLock, type ImpactOptions } from "../src/index.js";
import { marker } from "./tables/id-deltas.js";

const plan = (body: string): string => `plan "t" {\n  units mm\n  grid 50\n${body}\n}\n`;
const lockOf = (a: string, b: string, ids: string[], opts: ImpactOptions = {}): ImpactLock =>
  impact(a, b, { ...opts, lock: ids }).lock!;
/** Every quoted label renamed; the plan's name and everything else stay. */
const rename = (src: string): string => src.replace(/label "(\w+)"/g, 'label "$1 two"');
const verdict = (l: ImpactLock) => l.violations.map((v) => v.id);

const HOUSE =
  plan(`  room id=a at (0,0) size 4000x4000 label "Kitchen" floor boards 100 x 2000 along 0 origin (0,0) uses kitchen
  room id=b at (4000,0) size 4000x4000 label "Hall" at (6000,2000) floor tile
  room id=c circle at (12000,2000) radius 1000 label "Drum"
  room id=g polygon (0,9000) (3000,9000) (3000,11000) (0,12000) label "Den"
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,4000) }
  door id=d on mid at 2000 width 900 hinge left swing in
  window id=w on shell at 2000 width 1200
  opening id=o on shell at 6000 width 900
  furniture sofa id=f at (500,500) size 1800x900 label "Sofa"
  furniture crate id=k at (500,2500) size 600x600 label "Crate"
  column id=p at (4500,500) size 300x300
  stair id=s at (6500,500) size 1000x3000 dir up
  outdoor id=y lawn at (0,5000) size 4000x3000 label "Garden"
  outdoor id=z paving polygon (5000,5000) (8000,5000) (8000,8000) label "Yard"
  route id=r ped (0,4500) (8000,4500) label "Path"
  elevator id=e at (10000,6000) size 1600x1600
  void id=v at (10000,9000) size 1000x1000
  fence id=q { (0,14000) (5000,14000) }
  roof overhang 500 ridge x pitch 35 eaves 2600
  roof_window id=n at (4000,1000) width 780 length 980`);
const IDS = ["a", "b", "c", "g", "shell", "mid", "d", "w", "o", "f", "k", "p", "s", "y", "z", "r", "e", "v", "q", "n"];

const EDITS: [name: string, from: string, to: string, broken: string[]][] = [
  ["nothing", "", "", []],
  ["a room's size", "room id=a at (0,0) size 4000x4000", "room id=a at (0,0) size 3800x4000", ["a"]],
  ["a room's corner", "room id=g polygon (0,9000)", "room id=g polygon (0,9050)", ["g"]],
  ["a circle's radius", "radius 1000", "radius 1100", ["c"]],
  ["a floor's boards", "boards 100 x", "boards 120 x", ["a"]],
  ["a floor's angle", "along 0", "along 45", ["a"]],
  ["a floor's origin", "origin (0,0)", "origin (50,0)", ["a"]],
  ["a floor's pattern", "floor tile", "floor stone", ["b"]],
  ["a floor taken away", " floor tile", "", ["b"]],
  ["a room's uses", "uses kitchen", "uses dining", ["a"]],
  ["a room's label position", "at (6000,2000)", "at (6500,2000)", ["b"]],
  ["a wall's thickness", "partition thickness 100", "partition thickness 150", ["mid"]],
  ["a wall's material, which no lock reads", "partition thickness 100", "partition thickness 100 material brick", []],
  ["a door's swing", "swing in", "swing out", ["d"]],
  ["a window's place", "window id=w on shell at 2000", "window id=w on shell at 2100", ["w"]],
  ["an opening's width", "at 6000 width 900", "at 6000 width 1000", ["o"]],
  ["a piece's place", "id=f at (500,500)", "id=f at (600,500)", ["f"]],
  ["a piece's kind", "furniture sofa", "furniture bench", ["f"]],
  ["a piece's turn", 'size 600x600 label "Crate"', 'size 600x600 label "Crate" rotate 90', ["k"]],
  ["a column's size", "size 300x300", "size 350x300", ["p"]],
  ["a stair's direction", "dir up", "dir down", ["s"]],
  ["a ground surface's kind", "id=y lawn", "id=y deck", ["y"]],
  ["a ground surface's corner", "(8000,8000) label", "(8000,8100) label", ["z"]],
  ["a route's end", "(8000,4500) label", "(8500,4500) label", ["r"]],
  ["a route's kind", "id=r ped", "id=r service", ["r"]],
  ["a lift's size", "size 1600x1600", "size 1700x1600", ["e"]],
  ["a void's place", "id=v at (10000,9000)", "id=v at (10100,9000)", ["v"]],
  ["a fence's end", "(5000,14000) }", "(5500,14000) }", ["q"]],
  ["a roof window's length", "length 980", "length 1180", ["n"]],
];

suite("RM9.455: a lock reads past a label", () => {
  it.each(EDITS)("%s: the same verdict with every label changed", (_name, from, to, broken) => {
    if (from) expect(HOUSE.split(from)).toHaveLength(2);
    const after = HOUSE.replace(from, to);
    for (const [a, b] of [
      [HOUSE, after],
      [HOUSE, rename(after)],
      [rename(after), HOUSE],
    ] as const) {
      const l = lockOf(a, b, IDS);
      expect(l.checked).toBe(true);
      expect(l.refused).toEqual([]);
      expect(verdict(l)).toEqual(broken);
      expect(l.ok).toBe(broken.length === 0);
    }
  });

  it("the card's plan: a label and a board origin that read one `let`", () => {
    const src = (p: number, label = ' label "{p}"') =>
      `plan "E" {\n  let p=${p}\n  room id=r at (0,0) size p x 4000\n  room id=b at (0,5000) size 6000x6000${label} floor boards 100 x 2000 origin (p,5000)\n}\n`;
    const v = lockOf(src(3000), src(3200), ["b"]).violations;
    expect(v).toMatchObject([{ id: "b", kind: "room", change: "changed", message: 'Locked room "b" changed.' }]);
    expect(v.map((x) => x.message)).toEqual(
      lockOf(src(3000, ""), src(3200, ""), ["b"]).violations.map((x) => x.message),
    );
  });

  it("a label added or taken away is a label change", () => {
    const bare = HOUSE.replace(/ label "\w+"(?! at)/g, "");
    expect(bare).not.toBe(HOUSE);
    expect(verdict(lockOf(HOUSE, bare, IDS))).toEqual([]);
    expect(verdict(lockOf(bare, HOUSE, IDS))).toEqual([]);
  });

  it.each(["rotate 90", "rotate 180", "mirror x"])("holds in a %s frame", (frame) => {
    const part = (origin: number, label: string) =>
      `component C() {\n  room id=r at (0,0) size 3000x2000 label "${label}" floor boards 100 x 2000 origin (${origin},0)\n  furniture crate id=k at (300,300) size 600x400 label "${label}"\n}\n${plan(`  place C() as u at (9000,9000) ${frame}`)}`;
    const ids = ["u.r", "u.k"];
    expect(lockOf(part(0, "A"), part(0, "B"), ids).ok).toBe(true);
    expect(verdict(lockOf(part(0, "A"), part(50, "A"), ids))).toEqual(["u.r"]);
    expect(verdict(lockOf(part(0, "A"), part(50, "B"), ids))).toEqual(["u.r"]);
  });

  it("a new label does not hide a piece mirrored in its own footprint", () => {
    const at = (y: number, label: string, m = "") =>
      `component C() {\n  furniture sofa id=k at (0,0) size 2000x1000 label "${label}"\n}\n${plan(`  place C() as u at (0,${y})${m}`)}`;
    const alone = lockOf(at(0, "A"), at(1000, "A", " mirror y"), ["u.k"]);
    const both = lockOf(at(0, "A"), at(1000, "B", " mirror y"), ["u.k"]);
    expect(alone.ok).toBe(false);
    expect(both.ok).toBe(false);
  });

  it("only the lowest storey is read, and an upper repeat is named", () => {
    const house = (label: string, floor: string) =>
      `plan "t" {\n  units mm\n  level 1 {\n    room id=a at (0,0) size 3000x3000 label "${label}" floor ${floor}\n  }\n  level 2 {\n    room id=a at (0,0) size 3000x3000 label "Up"\n  }\n}\n`;
    expect(lockOf(house("A", "tile"), house("B", "tile"), ["a"])).toMatchObject({ ok: true, lowest_only: ["a"] });
    expect(lockOf(house("A", "tile"), house("B", "stone"), ["a"])).toMatchObject({ ok: false, lowest_only: ["a"] });
  });

  it("a plugin's element is compared by every field its author wrote, `label` included", () => {
    const beacon = (kind: string): ElementDef => ({
      ...marker,
      kind,
      keyword: kind,
      parse(ctx) {
        const kw = ctx.eatKeyword(kind);
        return {
          kind,
          id: ctx.parseIdOpt(),
          at: ctx.parsePoint(),
          label: ctx.parseStringExpr(),
          line: kw.line,
        } as never;
      },
      resolve: (n, ctx) =>
        ({ ...marker.resolve!(n, ctx), kind, label: ctx.evalStr((n as unknown as { label: never }).label) }) as never,
    });
    const opts = { plugins: [beacon("beacon")] };
    const at = (x: number, label: string) => plan(`  beacon id=m (${x},0) "${label}"`);
    expect(lockOf(at(0, "A"), at(0, "A"), ["m"], opts).ok).toBe(true);
    expect(verdict(lockOf(at(0, "A"), at(0, "B"), ["m"], opts))).toEqual(["m"]);
    expect(verdict(lockOf(at(0, "A"), at(100, "B"), ["m"], opts))).toEqual(["m"]);
    // The same for a plugin that takes over a core kind whose own label is a name.
    const route = { plugins: [beacon("route")] };
    const r = (label: string) => plan(`  route id=m (0,0) "${label}"`);
    expect(verdict(lockOf(r("A"), r("B"), ["m"], route))).toEqual(["m"]);
  });

  it("many relabelled, locked rooms are checked within the step budget", () => {
    const n = 2000;
    const src = (label: string) =>
      plan(
        Array.from(
          { length: n },
          (_, i) =>
            `  room id=r${i} at (${(i % 50) * 3000},${Math.floor(i / 50) * 3000}) size 3000x3000 label "${label}${i}" floor tile`,
        ).join("\n"),
      );
    const l = lockOf(
      src("A"),
      src("B"),
      Array.from({ length: n }, (_, i) => `r${i}`),
    );
    expect(l).toMatchObject({ ok: true, checked: true, violations: [] });
  }, 30_000);
});
