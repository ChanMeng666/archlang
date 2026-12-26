/**
 * RM9.563: an opening's position survives `fmt` and a Plan JSON round trip.
 *
 * After `at`, a bare `%` is the percent suffix and a leading `center`, `axis` or `corner` the
 * position's own word, so an expression that would print either keeps its parentheses. A Plan JSON
 * document carries no `let`, loop or parameter, so an offset that reads one is exported as its number.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compile, describe as facts, format, formatChecked, planFromJson, planToJson } from "../src/index.js";
import { parse } from "../src/parser.js";
import type { PlanJson } from "../src/plan-json.js";
import { runs } from "./setup/fast-check.js";

/** An opening's position as parsed, without the places in the text. */
const positionOf = (src: string): unknown => {
  const { plan, diagnostics } = parse(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const door = plan!.body.find((s) => s.kind === "door") as { attach: { pos: unknown } };
  return JSON.parse(JSON.stringify(door.attach.pos, (k, v) => (k === "span" ? undefined : v)));
};
const door = (at: string): string => `plan "p" {\n  door id=d on w at ${at} width 900\n}\n`;

describe("fmt keeps the parentheses a position needs", () => {
  // A trailing `%` is the suffix; `from start` a datum. Each must read back as itself.
  const KEPT = [
    "(17000 % bay)",
    "(17000 % bay)%",
    "(17000 % bay) from start",
    "(17000 % bay + 1)",
    "(1 + 2 * 17000 % bay) from end",
    "(0..17000 % bay)",
    "(center)",
    "(center + 100) from r.left",
    "(center[0])",
    "(center(2) - 1)",
    "(axis) from start",
    "(axis * 2)",
    "(corner)",
  ];
  it.each(KEPT)("%s", (at) => {
    const out = format(door(at));
    expect(out).toContain(` at ${at} width 900`);
    expect(positionOf(out)).toEqual(positionOf(door(at)));
    expect(format(out)).toBe(out);
  });

  it("adds none where the text reads back without them", () => {
    for (const [at, printed] of [
      ["(bay - 100)", "bay - 100"],
      ["40%", "40%"],
      ["(bay)%", "bay%"],
      ["center", "center"],
      ["axis 2", "axis 2"],
      ["f(17000 % bay)", "f(17000 % bay)"],
      ["(17000 % bay) * 2 / xs[7 % 4]", "(17000 % bay * 2 / xs[7 % 4])"],
      ["-(17000 % bay)", "-(17000 % bay)"],
      ["2 * (center + 1)", "2 * (center + 1)"],
      ["(center + 1) * 2", "(center + 1) * 2"],
    ] as const) {
      const out = format(door(at));
      expect(out).toContain(` at ${printed} width 900`);
      expect(positionOf(out)).toEqual(positionOf(door(at)));
    }
  });

  it("leaves the card's plan compiling to the same drawing", () => {
    const src = `plan "Bays" {\n  room id=r at (0,0) size 6000x4000 label "Hall" uses living\n  wall id=w exterior thickness 200 around [r]\n  let bay = 4000\n  door id=d on w at (17000 % bay) width 900\n}\n`;
    const { formatted: output, diagnostics } = formatChecked(src);
    expect(diagnostics).toEqual([]);
    expect(compile(src).svg).toContain("A-DOOR");
    expect(compile(output).svg).toBe(compile(src).svg);
  });
});

const ROOMS = `  room id=a at (0,0) size 5000x4000 label "Living" uses living
  room id=b at (5000,0) size 3000x4000 label "Bed" uses bedroom
  walls from rooms exterior 200 partition 100
`;
/** The `at` of every opening the document places by a relation, bodies of components included. */
const positions = (j: PlanJson): Array<string | undefined> =>
  [...j.openings, ...(j.components ?? []).flatMap((c) => c.body.openings)].flatMap((o) =>
    o.relation ? [o.relation.at] : [],
  );
/** `describe()` less each opening's `relation`, the position in the author's own words. */
const placed = (src: string): unknown =>
  JSON.parse(JSON.stringify(facts(src), (k, v) => (k === "relation" ? undefined : v)));
/** Export, check the positions, read back, and ask for the same drawing and the same facts. */
function roundTrip(src: string, at: Array<string | undefined>): void {
  const { json, diagnostics } = planToJson(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(positions(json!)).toEqual(at);
  const back = planFromJson(JSON.parse(JSON.stringify(json)));
  expect(back.diagnostics).toEqual([]);
  const svg = compile(src).svg;
  expect(svg).toContain("<svg");
  expect(compile(back.source!).svg).toBe(svg);
  expect(placed(back.source!)).toEqual(placed(src));
}

describe("Plan JSON exports a position it can read back", () => {
  const between = (at: string, before = ""): string =>
    `plan "j" {\n${ROOMS}${before}  door id=d between a and b at ${at} width 800 hinge left swing in\n}\n`;

  it("writes an offset that reads a `let` as its number", () => {
    roundTrip(between("(p - 4000) from start", "  let p = 5800\n"), ["1800 from start"]);
    roundTrip(between("(p - 4000) from end", "  let p = 5800\n"), ["1800 from end"]);
    roundTrip(between("(p - 4000) from b.bottom", "  let p = 5800\n"), ["1800 from b.bottom"]);
    roundTrip(between("(17800 % p) from start", "  let p = 4000\n"), ["1800 from start"]);
    roundTrip(between("far(2) from start", "  let far(n) = n * 900\n"), ["1800 from start"]);
    // The number in full, not at the three decimals a drawing prints.
    roundTrip(between("(p / 3) from start", "  let p = 5000\n"), [`${5000 / 3} from start`]);
  });

  it("writes each opening of a loop at its own place", () => {
    const src = `plan "j" {\n${ROOMS}  for i in 0..2 { window on a.top at (i * 1500 + 1000) from start width 900 }\n}\n`;
    roundTrip(src, ["1000 from start", "2500 from start"]);
  });

  it("writes an offset that reads a component's parameter, in the component's own frame", () => {
    for (const frame of ["", " rotate 90", " mirror x"])
      roundTrip(
        `plan "j" {\n  component unit(d) {\n    room id=a at (0,0) size 5000x4000 label "Living" uses living\n    walls from rooms exterior 200 partition 100\n    door id=d on a.bottom at d from start width 900 hinge left swing inward\n    window on a.top at (a.right - d) from start width 900\n  }\n  place unit(1500) as p at (0,0)${frame}\n}\n`,
        ["1500 from start", "3500 from start"],
      );
  });

  it("carries two instances whose numbers snap to one place as one body, and two places as two", () => {
    const pair = (first: number, second: number): string =>
      `plan "g" {\n  grid 50\n  component unit(d) {\n    room id=a at (0,0) size 5000x4000\n    walls from rooms exterior 200 partition 100\n    door id=e on a.bottom at d from start width 900 hinge left swing inward\n  }\n  place unit(${first}) as p at (0,0)\n  place unit(${second}) as q at (10000,0)\n}\n`;
    roundTrip(pair(1500, 1510), ["1500 from start"]);
    roundTrip(pair(1510, 1500), ["1510 from start"]);
    // Two places are two bodies of the one component (RM3.1, `variants`); this was refused
    // (`E_JSON_DERIVED_IN_INSTANCE`) while the record held one body per component.
    roundTrip(pair(1500, 1600), ["1500 from start"]);
    const apart = planToJson(pair(1500, 1600));
    expect(apart.json!.components![0]!.variants?.map((b) => b.openings[0]!.relation?.at)).toEqual(["1600 from start"]);
    expect(apart.json!.instances!.map((p) => p.variant)).toEqual([undefined, 1]);
    for (const snapped of [pair(1500, 1510), pair(1510, 1500)])
      expect(planToJson(snapped).json!.components![0]!.variants).toBeUndefined();
  });

  it("keeps the text that reads back on its own", () => {
    roundTrip(between("1800 from start"), ["1800 from start"]);
    roundTrip(between("2 * 900 from start"), ["2 * 900 from start"]);
    roundTrip(between("(a.bottom - 2200) from start"), ["a.bottom - 2200 from start"]);
    roundTrip(between("(17800 % 4000) from start"), ["(17800 % 4000) from start"]);
    roundTrip(between("center"), ["center"]);
  });

  it("does not round a small factor away", () => {
    roundTrip(between("0.0004 * 4500000 from start"), ["1800 from start"]);
  });
});

describe("the laws over random position expressions", () => {
  // Whole numbers and small depths, so every value is exact and `E + (V - (E))` is `V`.
  const leaf = fc.constantFrom("0", "1", "7", "250", "k", "center", "axis", "corner", "a.right");
  const { expr } = fc.letrec<{ expr: string }>((tie) => ({
    expr: fc.oneof(
      { maxDepth: 3, withCrossShrink: true },
      leaf,
      fc.tuple(tie("expr"), fc.constantFrom("+", "-", "*"), tie("expr")).map(([l, op, r]) => `${l} ${op} ${r}`),
      fc.tuple(tie("expr"), fc.constantFrom("7", "k", "center")).map(([l, r]) => `${l} % ${r}`),
      tie("expr").map((e) => `(${e})`),
      tie("expr").map((e) => `-(${e})`),
      tie("expr").map((e) => `twice(${e})`),
      tie("expr").map((e) => `[${e}, 3][0]`),
    ),
  }));
  /** `v`, written round a random expression in one of the shapes that put it first or under a `%`. */
  const written = (e: string, v: number, shape: number): string =>
    [
      `(${e} + (${v} - (${e})))`,
      `((${v} + (${e}) - (${e})) % 100000)`,
      `(${v} - (${e}) + (${e}))`,
      `(center % center + ${v} + (${e}) * 0)`,
    ][shape]!;

  it("`fmt` and a Plan JSON round trip both draw the same", { timeout: 30_000 }, () => {
    let guarded = 0;
    fc.assert(
      fc.property(expr, fc.nat(3), (e, shape) => {
        const src = `plan "r" {
  let k = 3
  let center = 11
  let axis = 5
  let corner = 2
  let twice(n) = n * 2
  wall id=w partition thickness 100 { (0,6000) (8000,6000) }
${ROOMS}  door id=d between a and b at ${written(e, 1800, shape)} from start width 800 hinge left swing in
  door id=f on w at ${written(e, 2000, shape)} width 800 hinge left swing in
  door id=g on w at ${written(e, 60, shape)}% width 800 hinge left swing in
}
`;
        const drawn = compile(src);
        expect(drawn.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        const formatted = format(src);
        if (/ at \([^,]*\) width/.test(formatted)) guarded++;
        expect(compile(formatted).svg).toBe(drawn.svg);
        expect(format(formatted)).toBe(formatted);
        const back = planFromJson(JSON.parse(JSON.stringify(planToJson(src).json)));
        expect(back.diagnostics).toEqual([]);
        expect(compile(back.source!).svg).toBe(drawn.svg);
      }),
      { numRuns: runs(120), seed: 20261225 },
    );
    expect(guarded).toBeGreaterThan(0);
  });
});
