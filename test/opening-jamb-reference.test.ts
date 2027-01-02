/** The placement order is independent of export order. Expected points are survey controls. */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld, planFromJson, planToJson } from "../src/index.js";
import { format } from "../src/format.js";
import { completion, definition, rename } from "../src/lsp.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { BED, L_RING, STATEMENT } from "./tables/rectilinear-rooms-plans.js";
import { impact } from "../src/impact.js";
import { repair } from "../src/repair.js";
import { suggestTopology } from "../src/suggest.js";

const plan = (body: string) => `plan "Tape" { ${body} }`;
const rooms = `room id=a at (0,0) size 4000x3600
  room id=b right-of a size 4000x3600
  walls from rooms exterior 200 partition 100`;
const edge = (body: string) => plan(rooms + "\n" + body);
const sky = "window id=sky on a.top at 600 from face end to jamb width 1200";
const next = "window id=next on a.top at 400 from sky.start to jamb width 800";
const points = (src: string) => {
  expect(compile(src).errors, src).toEqual([]);
  return planToJson(src).json!.openings.map(({ x, y, width }) => [x, y, width]);
};
const refusal = (src: string, ref: string, code = "E_OPENING_DATUM") => {
  const d = compile(src).diagnostics.find((d) => d.code === code);
  expect(d, src).toBeDefined();
  expect(src.slice(d!.span!.start, d!.span!.end)).toBe(`from ${ref}`);
  return d!.message;
};

it.each([
  ["door", "door", true, false],
  ["door", "window", false, false],
  ["door", "opening", false, false],
  ["window", "door", true, true],
  ["window", "window", true, false],
  ["window", "opening", false, false],
  ["opening", "door", true, true],
  ["opening", "window", true, true],
  ["opening", "opening", true, false],
] as const)("places a %s relative to a %s in both written orders", (target, anchor, first, last) => {
  const a = `${anchor} id=entry on a.top at 1350 from start width 800`;
  const b = `${target} id=sky on a.top at 400 from entry.end to jamb width 1200`;
  for (const [body, ok] of [
    [a + "\n" + b, first],
    [b + "\n" + a, last],
  ] as const) {
    const src = edge(body);
    if (ok) {
      expect(points(src)).toContainEqual([2750, 0, 1200]);
      const control = src.replace("400 from entry.end to jamb", "1250 from end");
      expect(compile(control).errors).toEqual([]);
      expect(compile(src).svg).toBe(compile(control).svg);
    } else refusal(src, "entry.end");
  }
});

it("measures outwards from either cut and distinguishes an unknown id from a later pass", () => {
  expect(points(edge(sky + "\n" + next))).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
  ]);
  const fixed = "door id=entry on a.top at 1350 from start width 800";
  const reverse = "window id=sky on a.top at 400 from entry.end to jamb width 1200";
  for (const order of [true, false]) {
    const door = fixed.replace("1350 from start", "400 from sky.start to jamb");
    const src = edge(order ? sky + "\n" + door : door + "\n" + sky);
    expect(refusal(src, "sky.start")).toContain("Doors are placed before windows");
    refusal(src.replace("sky.start", "skyy.start"), "skyy.start", "E_UNKNOWN_REF");
    for (const width of [800, 900]) {
      const repaired = src.replace(door, fixed).replace(sky, reverse).replace("width 800", `width ${width}`);
      expect(points(repaired)).toContainEqual([2750 + (width - 800) / 2, 0, 1200]);
    }
  }
});

const wall = "wall id=w exterior thickness 200 { (0,0) (5000,0) }";
const fixed = "window id=sky on w at 2750 width 1200";
const follow = next.replace("a.top", "w");

it("projects the full cut in the target direction and follows a resized anchor", () => {
  const src = plan([wall, fixed, follow].join("\n"));
  expect(points(src)).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
  ]);
  const wider = src.replace("width 1200", "width 1400");
  expect(points(wider)[1]).toEqual([1250, 0, 800]);
  expect(impact(src, wider, { lock: ["next"] }).lock).toMatchObject({ checked: true, ok: false });
  const rev = src.replace("(0,0) (5000,0)", "(5000,0) (0,0)").replace("at 2750", "at 2250");
  expect(points(rev)[1]).toEqual([4150, 0, 800]);
  expect(points(rev.replace("sky.start", "sky.end"))[1]).toEqual([1350, 0, 800]);
  const between = edge(
    "door id=d between a and b at 900 from start width 800\nopening id=n between b and a at 400 from d.end to jamb width 1000",
  );
  expect(points(between)[1]).toEqual([4000, 2200, 1000]);
  const split = plan(`${wall} room id=a at (0,0) size 3000x3000 ${fixed} ${next}`);
  expect(refusal(split, "sky.start")).toContain("wholly on this run");
  expect(points(split.replace("3000x3000", "3350x3000"))[1]).toEqual([1350, 0, 800]);
});

it("refuses self, cycles, repeated and unavailable cuts without retrying a placement", () => {
  const read = (body: string, ref = "sky.start") => refusal(plan(`${wall} ${body} ${follow}`), ref);
  refusal(plan(`${wall} ${follow.replace("sky.start", "next.start")}`), "next.start");
  const loop = "window id=sky on w at 400 from next.end to jamb width 1200";
  refusal(plan(`${wall} ${loop} ${follow}`), "next.end");
  read(`${fixed} ${fixed.replace("2750", "4200")}`);
  read(`for i in 0..2 { ${fixed} }`);
  read(fixed.replace("2750", "7000"));
  read(`wall id=v exterior thickness 200 { (0,2000) (5000,2000) } ${fixed.replace("on w", "on v")}`);
  refusal(
    plan(`${wall} ${fixed.replace("id=sky ", "")} ${follow.replace("sky.start", "window_1.start")}`),
    "window_1.start",
  );
  refusal(
    edge(
      "window id=sky on a.top at corner a.left width 900 window on a.left at corner a.top width 900 " +
        next.replace("sky.start", "sky.end"),
    ),
    "sky.end",
  );
  refusal(
    edge(next.replace("sky.start", "pass.end")).replace(
      "partition 100",
      "partition 100 { open id=pass between a and b width 1000 }",
    ),
    "pass.end",
  );
  refusal(
    plan(
      `component part() { ${wall} ${fixed} } place part() as x at (0,0) window on x.w at 400 from x.sky.start to jamb width 800`,
    ),
    "x.sky.start",
  );
  refusal(plan(`level 0 { ${wall} ${fixed} } level 1 { ${wall} ${follow} }`), "sky.start", "E_UNKNOWN_REF");
});

it("round-trips the measured relation, keeps the expression in source and names only its direct anchor", () => {
  const src = edge(
    `let gap=400 let w=800\n${sky}\n${next.replace("400 from", "(gap % 900) from").replace("width 800", "width w")}`,
  );
  expect(format(src)).toContain("(gap % 900) from sky.start to jamb");
  const out = planToJson(src);
  expect(out.json!.openings[1]?.relation?.at).toBe("400 from sky.start to jamb");
  const back = planFromJson(out.json!);
  expect(back.diagnostics).toEqual([]);
  expect(points(back.source!)).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
  ]);
  expect(compile(back.source!).svg).toBe(compile(src).svg);
  const data = describe(src, { facts: ["depends", "provenance"] });
  expect(data.depends!.elements.find((e) => e.id === "next")).toMatchObject({ on: ["a", "sky"], params: ["gap", "w"] });
  expect(data.provenance!.elements.find((e) => e.id === "next")?.on).toContain("sky");
  const named = plan(`${wall} ${fixed} ${follow}`);
  expect(points(planFromJson(planToJson(named).json!).source!)).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
  ]);
});

it("offers only placed jambs and renames just the id across two instances", () => {
  const body = `${wall} ${fixed} ${follow} door id=d on w at 4200 width 800 window id=later on w at 500 width 400`;
  const src = plan(`component flat() { ${body} } place flat() as p at (0,0) place flat() as q at (8000,0)`);
  const slot = src.replace("sky.start to jamb", "|");
  const offers = completion(slot.replaceAll("|", ""), slot.indexOf("|")).filter((x) => x.label.includes("."));
  expect(offers.map((x) => x.label).sort()).toEqual(["d.end", "d.start", "sky.end", "sky.start"]);
  const choice = offers.find((x) => x.label === "sky.start")!;
  expect(slot.replaceAll("|", choice.insertText!)).toBe(src);
  const at = src.indexOf("sky.start");
  expect(definition(src, at)?.start).toBe(src.indexOf("sky on"));
  const edits = rename(src, at, "first")!;
  expect(edits).toHaveLength(2);
  let changed = src;
  for (const { span, newText } of edits.sort((a, b) => b.span.start - a.span.start))
    changed = changed.slice(0, span.start) + newText + changed.slice(span.end);
  expect(changed).toBe(src.replaceAll("sky", "first"));
  expect(compile(changed).errors).toEqual([]);
  expect(rename(src, at, "later")).toBeNull();
});

it("resolves in the imported frame on each level and each expanded copy", () => {
  const body = `${rooms.replace("size 4000x3600", 'size 4000x3600 label "北"').replace("right-of a size 4000x3600", 'right-of a size 4000x3600 label ""')} ${sky} ${next}`;
  const world = makeVirtualWorld({ "flat.arch": plan(body) });
  const src = plan(
    'import "flat.arch" as flat\nlevel 0 { place flat() as p at (5000,5000) rotate 90 } level 1 { place flat() as p at (20000,0) mirror x }',
  );
  const out = compile(src, { world });
  expect(out.errors).toEqual([]);
  expect(out.pages!.map((p) => p.scene!.walls!.flatMap((w) => w.openings.map((o) => o.at)))).toEqual([
    [
      { x: 5000, y: 7750 },
      { x: 5000, y: 6350 },
    ],
    [
      { x: 17250, y: 0 },
      { x: 18650, y: 0 },
    ],
  ]);
  expect(
    points(plan(`${wall} ${fixed} for i in 0..2 { window on w at 400 + i * 900 from sky.start to jamb width 800 }`)),
  ).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
    [450, 0, 800],
  ]);
});

it("keeps the gap in repair and suggests around the actual span", () => {
  const src = plan(`grid 50 room id=r at (0,0) size 5000x5000 label "R"
    walls from rooms exterior 200 partition 100
    door id=first on r.bottom at 3200 from start width 800
    door on r.bottom at 1350 from first.start to jamb width 900 hinge left swing in
    furniture chest at (700,4400) size 800x500`);
  expect(lint(src).map((d) => d.code)).toContain("W_DOORWAY_BLOCKED");
  const result = repair(src);
  expect(result.changed).toBe(true);
  expect(result.source).toContain("1350 from first.start to jamb");
  expect(compile(result.source).errors).toEqual([]);
  expect(lint(result.source).map((d) => d.code)).not.toContain("W_DOORWAY_BLOCKED");
  expect(suggestTopology(result.source)).toEqual([]);
});

it.each([800, 900])("replays a measured move at width %i in the written frame", (width) => {
  for (const reversed of [false, true]) {
    const start = reversed ? "(5000,0) (0,0)" : "(0,0) (5000,0)";
    const side = reversed ? "start" : "end";
    const lead = `at 1800 from entry.${side} to jamb`;
    const source = `${wall.replace("(0,0) (5000,0)", start)}
      wall partition thickness 200 { (4450,0) (4450,3000) }
      door id=entry on w at ${reversed ? 3650 : 1350} width 800
      window id=t on w ${lead} width ${width}`;
    for (const frame of ["", "rotate 90", "mirror x", "rotate 270 mirror y"]) {
      const src = plan(`component flat() { ${source} } place flat() as p at (5000,0) ${frame}`);
      expect(compile(src).errors).toEqual([]);
      const code = "W_OPENING_AT_JUNCTION";
      const hints = lint(src)
        .find((d) => d.code === code)!
        .hints!.join(" ");
      const edits = hints.match(/at [\d.]+ from entry\.(?:start|end) to jamb/g);
      expect(edits).toEqual([`at ${2500 - width} from entry.${side} to jamb`]);
      const moved = src.replace(lead, edits![0]!);
      expect(compile(moved).errors).toEqual([]);
      expect(lint(moved).map((d) => d.code)).not.toContain(code);
    }
  }
});

it("names a dotted opening that is outside this group, cut to a bounded length", () => {
  const src = plan(`${wall} ${fixed} ${follow.replace("sky.start", "x.sky.start")}`);
  expect(refusal(src, "x.sky.start")).toContain("`x.sky`");
  const id = `x.${"z".repeat(60000)}`;
  expect(refusal(src.replace("x.sky.start", `${id}.start`), `${id}.start`).length).toBeLessThan(200);
});

it("keeps the mullion check and never advises moving the anchor to change its own gap", () => {
  const src = edge(sky + "\n" + next.replace("400 from", "50 from"));
  const code = "W_OPENING_OVERLAP";
  const hints = lint(src).find((d) => d.code === code)!.hints!;
  expect(hints.filter((h) => h.includes("Move") || h.startsWith("Or move"))).toHaveLength(1);
  expect(hints.join(" ")).toContain("at 100 from sky.start to jamb");
  const moved = src.replace("50 from sky.start", "100 from sky.start");
  expect(compile(moved).errors).toEqual([]);
  expect(lint(moved).map((d) => d.code)).not.toContain(code);
});

it("keeps work and output bounded for chains, a ring and a quoted reference", () => {
  const count = 100;
  const cuts = Array.from(
    { length: count },
    (_, i) => `window id=q${i} on w at ${i ? `200 from q${i - 1}.end to jamb` : "500"} width 800`,
  );
  const src = plan(wall.replace("5000", "100000") + "\n" + cuts.join("\n"));
  expect(points(src).at(-1)).toEqual([99500, 0, 800]);
  const ring = src.replace("at 500 width", "at 200 from q99.end to jamb width");
  expect(compile(ring).diagnostics.map((d) => d.code)).toEqual(Array(count).fill("E_OPENING_DATUM"));
  const id = "z".repeat(60000);
  const text = plan(wall + " " + follow.replace("sky.start", id + ".start"));
  expect(refusal(text, id + ".start", "E_UNKNOWN_REF")).not.toContain(id);
  expect(JSON.stringify(compile(text).diagnostics).length).toBeLessThan(1000);
});

it("charges both lookup paths when the anchor is not placed", () => {
  for (const [id, code, steps] of [
    ["sky", "E_OPENING_DATUM", 312],
    ["spy", "E_UNKNOWN_REF", 315],
    ["skyy", "E_UNKNOWN_REF", 319],
  ] as const) {
    const src = plan(`${wall} ${fixed} door id=d on w at 400 from ${id}.start to jamb width 800`);
    refusal(src, id + ".start", code);
    expect(evaluationSteps(resolveAll(parse(src).plan!))).toBe(steps);
  }
});

it("keeps the host ambiguity and its checked alternatives with bounded output", () => {
  const pos = "400 from " + "z".repeat(60000) + ".end to jamb";
  const src = plan(
    `room id=liv polygon ${L_RING} ${BED} ${STATEMENT} door id=d between liv and bed at ${pos} width 800`,
  );
  const [d] = compile(src).diagnostics;
  expect(d?.code).toBe("E_OPENING_HOST_AMBIGUOUS");
  expect(JSON.stringify(d).length).toBeLessThan(1000);
  const alternatives = d!.hints!.map((line) => line.split("`")[1]!);
  expect(alternatives).toHaveLength(2);
  for (const choice of alternatives)
    for (const width of [800, 900]) {
      const edited = src.replace(`between liv and bed at ${pos}`, choice).replace("width 800", `width ${width}`);
      expect(compile(edited).errors).toEqual([]);
    }
});

/** A second wall first or last, and a window measured from the jamb of `sky`, which stands on the wall `name`. */
const anchored = (name: string, otherFirst: boolean, copy: boolean) => {
  const other = "wall id=x exterior thickness 200 { (0,0) (1800,0) }";
  const own = wall.replace("id=w ", `id=${name} `);
  const body = `room id=a at (0,0) size 5000x3000 ${otherFirst ? `${other} ${own}` : `${own} ${other}`}
    window id=sky on ${name} at 900 width 800
    window id=t on a.top at 900 from sky.end to jamb width 800`;
  return plan(copy ? `component flat() { ${body} } place flat() as p at (0,0)` : body);
};
const bothPoints = [
  [900, 0, 800],
  [2600, 0, 800],
];

it("writes the resolved point when the anchor loses its host on re-import", () => {
  // Plan JSON repeats a wall's name up to 80 characters. Past that `sky` is written by its point, where the
  // wall that comes first would take it.
  const long = "w".repeat(81);
  for (const loses of [true, false]) {
    for (const copy of [false, true]) {
      const src = anchored(long, loses, copy);
      expect(compile(src).errors).toEqual([]);
      const { json, dropped } = planToJson(src);
      const rows = (copy ? json!.components![0]!.body : json!).openings;
      const row = rows[1]!;
      expect(rows[0]!.on).toBeUndefined();
      expect(row).toMatchObject({ x: 2600, y: 0, width: 800 });
      if (loses) {
        expect(dropped).toContainEqual({ clause: "opening host", count: 1, ids: [copy ? "p.sky" : "sky"] });
        expect(row.relation).toBeUndefined();
        expect(row.wall).toBe("exterior");
      } else expect(row.relation?.at).toBe("900 from sky.end to jamb");
      const back = planFromJson(json!);
      expect(back.diagnostics).toEqual([]);
      expect(points(back.source!)).toEqual(bothPoints);
    }
  }
});

it("keeps the relation where the anchor is written on its wall by name, whichever wall comes first (RM9.995)", () => {
  for (const otherFirst of [true, false])
    for (const copy of [false, true]) {
      const { json, dropped } = planToJson(anchored("w", otherFirst, copy));
      const rows = (copy ? json!.components![0]!.body : json!).openings;
      expect((dropped ?? []).filter((d) => d.clause === "opening host")).toEqual([]);
      expect(rows[0]!.on).toEqual({ wall: "w", at: "900" });
      expect(rows[1]!.relation?.at).toBe("900 from sky.end to jamb");
      const back = planFromJson(json!);
      expect(back.diagnostics).toEqual([]);
      expect(points(back.source!)).toEqual(bothPoints);
    }
});
