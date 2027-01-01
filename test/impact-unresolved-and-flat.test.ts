/**
 * RM9.932: three answers `impact` gave that the two drafts do not support.
 *  1. A side that does not resolve was never linted, so no warning is healed or broken beside it.
 *  2. A plan without `level` blocks is the lowest storey of one that has them.
 *  3. An edit of `walls from rooms` is the cause of what it changes.
 * Each runs in both directions, and on the plan turned, mirrored and written back to front.
 */
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/index.js";

type Point = [number, number];
/** The eight placings of a plan `w` x `h`: turns and mirrors. Sizes swap with the axes. */
const PLACINGS = Array.from({ length: 8 }, (_, k) => {
  const [mirror, turn] = [k >= 4, k % 4];
  return {
    name: `${mirror ? "mirrored, " : ""}turned ${turn * 90}`,
    at([x, y]: Point, w: number, h: number): Point {
      let [p, q, a, b] = [mirror ? w - x : x, y, w, h];
      for (let i = 0; i < turn; i++) [p, q, a, b] = [b - q, p, b, a];
      return [p, q];
    },
  };
});
type Placing = (typeof PLACINGS)[number];
const [W, H] = [7000, 3000];
const pt = (p: Placing, q: Point): string => `(${p.at(q, W, H).join(",")})`;
const box = (p: Placing, [x, y]: Point, [w, h]: Point): string => {
  const [a, b] = [p.at([x, y], W, H), p.at([x + w, y + h], W, H)];
  const [l, t] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  return `at (${l},${t}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
};
const plan = (lines: readonly string[]): string => `plan "P" {\n  ${lines.join("\n  ")}\n}`;
const level = (n: number, lines: readonly string[]): string => `level ${n} {\n    ${lines.join("\n    ")}\n  }`;
const WRITTEN: Array<[string, (xs: string[]) => string[]]> = [
  ["as written", (xs) => xs],
  ["back to front", (xs) => [...xs].reverse()],
];
const FORMS = PLACINGS.flatMap((p) => WRITTEN.map(([order, write]) => [`${p.name}, ${order}`, p, write] as const));

const shell = (p: Placing): string =>
  `wall id=e exterior thickness 200 { ${(
    [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ] as Point[]
  )
    .map((q) => pt(p, q))
    .join(" ")} close }`;
/** A bedroom with no window: one warning. */
const bedroom = (p: Placing, door = "d"): string[] => [
  shell(p),
  `room id=r ${box(p, [0, 0], [W, H])} uses bedroom`,
  `door id=${door} at ${pt(p, [1000, 0])} width 900 wall e swing out`,
];
const codes = (ds: readonly { code: string; element?: string }[]) =>
  ds.map((d) => `${d.code} ${d.element ?? ""}`.trim());

suite("a side that does not resolve has healed and broken no warning", () => {
  it.each(FORMS)("%s", (_, p, write) => {
    const good = plan(write(bedroom(p)));
    const bad = plan(write(bedroom(p, "r")));
    const there = impact(good, bad);
    expect(codes(there.diagnostics.broke)).toEqual(["E_DUP_ID"]);
    expect(there.diagnostics.healed).toEqual([]);
    expect(there.diagnostics.unchanged_count).toBe(0);
    expect(there.coverage.diagnostics.status).toBe("unresolved");
    expect(there.summary[1]).toBe("Warnings not compared on either side: only errors are listed below");
    const back = impact(bad, good);
    expect(back.diagnostics.broke).toEqual([]);
    expect(codes(back.diagnostics.healed)).toEqual(["E_DUP_ID"]);
  });
  it("two sides with the same error count that error and no warning", () => {
    const bad = plan(bedroom(PLACINGS[0]!, "r"));
    const r = impact(bad, bad.replace("uses bedroom", "uses office"));
    expect([r.diagnostics.broke, r.diagnostics.healed, r.diagnostics.unchanged_count]).toEqual([[], [], 1]);
    expect(codes(r.diagnostics.unchanged_errors!)).toEqual(["E_DUP_ID"]);
  });
  it("two sides that resolve still have theirs", () => {
    const good = plan(bedroom(PLACINGS[0]!));
    const lit = plan([...bedroom(PLACINGS[0]!), "window id=w at (4000,0) width 1500 wall e"]);
    expect(codes(impact(good, lit).diagnostics.healed)).toEqual(["W_BEDROOM_NO_WINDOW r"]);
    expect(impact(good, lit).summary.join("\n")).not.toContain("Warnings not compared");
  });
});

suite("a plan without levels is the lowest storey of one with them", () => {
  it.each(FORMS)("wrapped in a level: nothing changed. %s", (_, p, write) => {
    const flat = plan(write(bedroom(p)));
    for (const n of [0, 1, -1]) {
      const wrapped = plan([level(n, write(bedroom(p)))]);
      for (const r of [impact(flat, wrapped), impact(wrapped, flat)]) {
        expect([r.changed, r.diagnostics]).toEqual([[], { broke: [], healed: [], unchanged_count: 1 }]);
        expect(r.id_deltas).toBeUndefined();
        expect(r.coverage.id_deltas).toEqual(r.coverage.diagnostics);
      }
    }
  });
  it("a storey added in the same edit: only its own findings are new", () => {
    const p = PLACINGS[0]!;
    const up = bedroom(p).map((l) => l.replace("id=r ", "id=up "));
    const r = impact(plan(bedroom(p)), plan([level(0, bedroom(p)), level(1, up)]));
    expect(r.diagnostics.healed).toEqual([]);
    expect(r.diagnostics.unchanged_count).toBe(1);
    expect(r.diagnostics.broke.map((d) => d.level)).not.toContain(0);
    expect(codes(r.diagnostics.broke)).toContain("W_BEDROOM_NO_WINDOW up");
  });
  it("a room edited as it is wrapped: the finding it heals is healed, once", () => {
    const p = PLACINGS[0]!;
    const lit = [...bedroom(p), "window id=w at (4000,0) width 1500 wall e"];
    const r = impact(plan(bedroom(p)), plan([level(0, lit)]));
    expect([codes(r.diagnostics.broke), codes(r.diagnostics.healed)]).toEqual([[], ["W_BEDROOM_NO_WINDOW r"]]);
  });
  it("unnamed openings are followed by where they are, as on one storey", () => {
    const at = (...xs: number[]) => xs.map((x) => `window at (${x},0) width 600 wall e`);
    const [a, b] = [
      [...bedroom(PLACINGS[0]!), ...at(3000, 4500, 6000)],
      [...bedroom(PLACINGS[0]!), ...at(4500, 6000)],
    ];
    const rows = (r: ReturnType<typeof impact>) => r.changed.map((c) => `${c.id} ${c.change}`);
    const r = impact(plan(a), plan([level(0, b)]));
    expect(rows(r)).toEqual(rows(impact(plan(a), plan(b))));
    expect(r.id_deltas).toEqual(impact(plan(a), plan(b)).id_deltas);
  });
  it("a roof reshaped as it is wrapped is the same roof", () => {
    const roof = (d: number) => `roof polygon (0,0) (4000,0) (4000,${d}) (0,${d}) ridge x pitch 30 eaves 2500`;
    const r = impact(plan([roof(3000)]), plan([level(0, [roof(3400)])]));
    expect(r.roofs?.map((x) => x.change)).toEqual(["resized"]);
    expect(r.id_deltas).toBeUndefined();
  });
  it("two storeys of different numbers stay two storeys", () => {
    const r = impact(plan([level(0, bedroom(PLACINGS[0]!))]), plan([level(1, bedroom(PLACINGS[0]!))]));
    expect([r.diagnostics.broke.length, r.diagnostics.healed.length]).toEqual([1, 1]);
    expect(r.coverage.id_deltas.reason).toBe("no_common_storey");
  });
});

suite("an edit of `walls from rooms` is a cause", () => {
  const rooms = (p: Placing): string[] => [
    `room id=a ${box(p, [0, 0], [4000, H])}`,
    `room id=b ${box(p, [4000, 0], [3000, H])}`,
  ];
  const causes = (a: string, b: string): string[] =>
    impact(a, b).changed.map((c) => `${c.name}: ${c.change}, ${c.root}${c.why.map((w) => ` < ${w.name}`).join("")}`);
  const both = (a: string, b: string): string[][] => [causes(a, b), causes(b, a)];
  const ring = "the exterior wall derived from the rooms";

  it.each(FORMS)("%s", (_, p, write) => {
    const s = (walls: string) => plan(write([...rooms(p), walls]));
    const base = s("walls from rooms exterior 200 partition 100 { open between a and b width 1000 }");
    // The name gives the rooms in source order.
    const open = `opening between ${write(["a", "b"]).join(" and ")}`;
    const wall = expect.stringMatching(/^the partition between "[ab]" and "[ab]": rethickened, edited$/);
    expect(both(base, base.replace("width 1000", "width 2000"))).toEqual([
      [`${open}: resized, edited`],
      [`${open}: resized, edited`],
    ]);
    const shut = base.replace(" { open between a and b width 1000 }", "");
    expect(both(base, shut)).toEqual([[`${open}: removed, edited`], [`${open}: added, edited`]]);
    expect(both(base, base.replace("partition 100", "partition 150"))).toEqual([[wall], [wall]]);
    const one = shut.replace("partition 100", "partition 100 { between a and b thickness 150 }");
    expect(both(shut, one)).toEqual([[wall], [wall]]);
    expect(both(base, base.replace("exterior 200", "exterior 300"))[0]).toEqual([`${ring}: rethickened, edited`]);
  });
  it("only the part of the statement that says the wall: a moved room still explains it", () => {
    const s = (w: number, t: number) =>
      plan([
        `room id=a at (0,0) size ${w}x3000`,
        "room id=b right-of a size 3000x3000",
        `walls from rooms exterior ${t} partition 100`,
      ]);
    const r = impact(s(4000, 200), s(4500, 300)).changed;
    const partition = r.find((c) => c.name.startsWith("the partition"))!;
    expect([partition.root, partition.why.map((w) => `${w.via} ${w.name}`)]).toEqual(["edited", ["on a"]]);
  });
  it("the thickness through a name is still the name's", () => {
    const s = (t: number) =>
      plan([`let T = ${t}`, ...rooms(PLACINGS[0]!), "walls from rooms exterior 200 partition T"]);
    expect(causes(s(100), s(150))).toEqual(['the partition between "a" and "b": rethickened, let < T']);
  });
  it("a room taken away explains the ring that stood on it", () => {
    const s = (...xs: string[]) => plan([...xs, "walls from rooms exterior 200 partition 100"]);
    const [a, b] = rooms(PLACINGS[0]!);
    expect(both(s(a!, b!), s(a!))).toEqual([
      expect.arrayContaining([`${ring}: resized, edited < b`]),
      expect.arrayContaining([`${ring}: resized, edited < b`]),
    ]);
  });
  it("the whole statement, written or deleted", () => {
    const [bare, walled] = [
      plan(rooms(PLACINGS[0]!)),
      plan([...rooms(PLACINGS[0]!), "walls from rooms exterior 200 partition 100"]),
    ];
    for (const rows of both(bare, walled)) expect(rows.every((x) => x.endsWith(", edited"))).toBe(true);
  });
  it("inside a component, and on an upper storey", () => {
    const s = (t: number) =>
      `plan "P" {\n  component c() {\n    ${rooms(PLACINGS[0]!).join("\n    ")}\n    walls from rooms exterior 200 partition ${t}\n  }\n  level 0 { place c() as k at (0,0) rotate 90 }\n  level 1 { place c() as k at (0,0) mirror x }\n}`;
    const r = impact(s(100), s(150));
    expect(r.changed.map((c) => [c.change, c.root])).toEqual([["rethickened", "edited"]]);
    expect(r.other_storeys?.[0]?.changed.map((c) => [c.change, c.root])).toEqual([["rethickened", "edited"]]);
  });
});
