/**
 * `schedule outdoor` (card RM9.80, ruling RM-D191, issue #1383): a table of the authored outdoor
 * areas, grouped by zone, outside the floor area. The acceptance case is the reporter's: parking bays
 * and a common aisle drawn as `outdoor driveway|paving … label "S12"` inside `zone unit8 { … }`.
 * The byte-identity law for plans that do not write it is `test/schedule-outdoor-byte-identity.test.ts`.
 */
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { resolve, resolveAll } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import { format } from "../src/format.js";
import { parse } from "../src/parser.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { planToJson } from "../src/plan-json.js";
import { storeyPassUnits } from "../src/draw-budget.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { outdoorScheduleSteps } from "../src/sheet-tables.js";
import { rng } from "./helpers/order-shuffle.js";
import { COUNTED_SLOTS, countWork, outdoorScheduleWork } from "./helpers/outdoor-schedule-work.js";

const WORD = "schedule outdoor";
/** The same plan with the statement's bytes blanked, so every span and step stays comparable. */
const off = (src: string): string => src.replace(WORD, " ".repeat(WORD.length));

/** The reporter's lot, small: two bays of Unit 8, a bay of Unit 9 and one in its carport, the aisle, a lawn. */
const LOT = `plan "Lot" {
  units mm
  paper A2 landscape
  schedule outdoor
  room id=house at (0,16000) size 6000x5000 label "House 8"
  walls from rooms exterior 300 partition 100
  zone unit8 "Unit 8" {
    outdoor driveway polygon (0,0) (2500,0) (2500,5000) (0,5000) label "S12"
    outdoor paving id=s13 at (2500,0) size 2500x5000
  }
  zone unit9 "Unit 9" {
    outdoor paving id=s15 at (7500,0) size 2500x5000 label "S15"
    zone carport "Carport" {
      outdoor paving id=s14 at (5000,0) size 2500x5000 label "S14"
    }
  }
  outdoor driveway at (0,5000) size 10000x6000 label "Aisle"
  outdoor lawn at (0,11000) size 3000x3000
}
`;

/** Every string a compile draws, in drawing order. */
function drawn(src: string): string[] {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  return [...out.svg.matchAll(/<text\b[^>]*>([^<]*)</g)].map((m) => m[1]!.replaceAll("&amp;", "&"));
}

/** The OUTDOOR SCHEDULE's drawn strings: from its caption to its TOTAL's value. */
function table(src: string, caption = "OUTDOOR SCHEDULE", total = "TOTAL"): string[] {
  const texts = drawn(src);
  const from = texts.indexOf(caption);
  expect(from).toBeGreaterThanOrEqual(0);
  const end = texts.indexOf(total, from);
  return texts.slice(from, end + 2);
}

describe("schedule outdoor parses as a subject of its own", () => {
  it("sets its own flag and nothing else", () => {
    const plan = parse(LOT).plan!;
    expect(plan.outdoorSchedule).toBe(true);
    expect(plan.schedule).toBeUndefined();
    expect(plan.openingSchedule).toBeUndefined();
  });

  it("a mistyped subject names it in the did-you-mean and the list", () => {
    const { diagnostics } = parse(LOT.replace(WORD, "schedule outdor"));
    expect(diagnostics[0]!.message).toMatch(/did you mean "outdoor"\?/);
    expect(diagnostics[0]!.message).toContain("(available: rooms, openings, outdoor, fixtures)");
  });

  it("`arch fmt` keeps it, and Plan JSON reports it as a clause it cannot carry", () => {
    expect(format(LOT)).toMatch(/^ {2}schedule outdoor$/m);
    expect(planToJson(LOT).dropped).toContainEqual({ clause: "schedule outdoor", count: 1 });
  });
});

describe("the reporter's bays and aisle (acceptance)", () => {
  it("lists one row per named surface, label first, grouped by the innermost zone", () => {
    const summary = describePlan(LOT);
    expect(summary.schedule_outdoor).toEqual([
      // Label first: no id was written, so the row keeps the auto id as its handle.
      { id: "driveway_1", name: "S12", kind: "driveway", area_m2: 12.5, zone: "unit8" },
      // An explicit id only: the id is the name.
      { id: "s13", name: "s13", kind: "paving", area_m2: 12.5, zone: "unit8" },
      // Both written: the label wins.
      { id: "s15", name: "S15", kind: "paving", area_m2: 12.5, zone: "unit9" },
      // A nested zone is its own group, not its parent's.
      { id: "s14", name: "S14", kind: "paving", area_m2: 12.5, zone: "unit9.carport" },
      // No zone: the trailing group.
      { id: "driveway_5", name: "Aisle", kind: "driveway", area_m2: 60 },
    ]);
    // The unnamed lawn (an auto id only) is no row, and every area is the surface's own figure.
    const outdoor = new Map(summary.outdoor!.map((o) => [o.id, o.area_m2]));
    expect(outdoor.has("lawn_6")).toBe(true);
    for (const row of summary.schedule_outdoor!) expect(row.area_m2).toBe(outdoor.get(row.id));
  });

  it("draws the groups with their SUBTOTALs and a TOTAL of the listed rows", () => {
    const d = describePlan(LOT);
    expect(d.totals.outdoor_area_m2).toBe(119);
    expect(d.schedule_outdoor_totals).toEqual({
      groups: [
        { path: "unit8", name: "Unit 8", count: 2, subtotal_m2: 25 },
        { path: "unit9", name: "Unit 9", count: 1, subtotal_m2: 12.5 },
        { path: "unit9.carport", name: "Carport", count: 1, subtotal_m2: 12.5 },
        { name: "(no zone)", count: 1, subtotal_m2: 60 },
      ],
      total_m2: 110,
    });
    expect(table(LOT)).toEqual([
      ..."OUTDOOR SCHEDULE|NAME|KIND|AREA (m²)".split("|"),
      ..."Unit 8|S12|driveway|12.50|s13|paving|12.50|SUBTOTAL|25.00".split("|"),
      ..."Unit 9|S15|paving|12.50|SUBTOTAL|12.50".split("|"),
      ..."Carport|S14|paving|12.50|SUBTOTAL|12.50".split("|"),
      ..."(no zone)|Aisle|driveway|60.00|SUBTOTAL|60.00".split("|"),
      "TOTAL",
      "110.00",
    ]);
  });

  it("puts nothing into the floor area or the room schedule, and infers nothing", () => {
    const on = describePlan(LOT);
    const without = describePlan(off(LOT));
    expect(on.totals).toEqual(without.totals);
    expect(on.rooms).toEqual(without.rooms);
    expect(on.schedule).toBeUndefined();
    expect(without.schedule_outdoor).toBeUndefined();
    expect(without).not.toHaveProperty("schedule_outdoor_totals");
    // No inference: a row carries exactly its five facts (the `toEqual` above), never a count or a use.
  });
});

describe("the table's shapes", () => {
  it("a plan with no zone draws the flat table: no heading, no SUBTOTAL", () => {
    const src = LOT.replace(/ {2}zone \w+ "[^"]*" \{\n|^ {2}\}\n/gm, "").replace(
      /^ {4}zone carport[^\n]*\n|^ {4}\}\n/gm,
      "",
    );
    expect(parse(src).diagnostics).toEqual([]);
    expect(describePlan(src).schedule_outdoor!.every((r) => r.zone === undefined)).toBe(true);
    expect(table(src)).toEqual([
      ..."OUTDOOR SCHEDULE|NAME|KIND|AREA (m²)".split("|"),
      ..."S12|driveway|12.50|s13|paving|12.50|S15|paving|12.50|S14|paving|12.50|Aisle|driveway|60.00".split("|"),
      "TOTAL",
      "110.00",
    ]);
  });

  it("a plan whose surfaces are all unnamed draws the empty table, closed by a zero TOTAL", () => {
    const src = `plan "P" {\n  units mm\n  schedule outdoor\n  outdoor lawn at (0,0) size 3000x3000\n}\n`;
    const summary = describePlan(src);
    expect(summary.schedule_outdoor).toEqual([]);
    expect(summary.schedule_outdoor_totals).toEqual({ groups: [], total_m2: 0 });
    expect(summary.totals.outdoor_area_m2).toBe(9);
    expect(table(src)).toEqual([..."OUTDOOR SCHEDULE|NAME|KIND|AREA (m²)|TOTAL|0.00".split("|")]);
  });

  it("a `place`d instance is no heading: its surfaces fall to the flat table, as its rooms do", () => {
    const src = `plan "P" {
  units mm
  schedule outdoor
  component bay() {
    outdoor paving id=b at (0,0) size 2500x5000 label "S1"
  }
  place bay() as u at (0,0)
}
`;
    expect(describePlan(src).schedule_outdoor).toEqual([
      { id: "u.b", name: "S1", kind: "paving", area_m2: 12.5, zone: "u" },
    ]);
    expect(table(src)).toEqual([..."OUTDOOR SCHEDULE|NAME|KIND|AREA (m²)|S1|paving|12.50|TOTAL|12.50".split("|")]);
  });
});

describe("outdoor totals on seeded overlapping lots", () => {
  const valid = new Ajv2020().compile(JSON.parse(readFileSync("schemas/schedule-outdoor-totals.schema.json", "utf8")));
  it("requires a total and a subtotal for every group in the schema", () => {
    expect(valid({ groups: [], total_m2: 0 })).toBe(true);
    expect(valid({ groups: [] })).toBe(false);
    expect(valid({ groups: [{ name: "A", count: 1 }], total_m2: 1 })).toBe(false);
  });

  const random = rng(9104);
  const dimension = () => 100 + Math.floor(random() * 9000);
  const lots = Array.from({ length: 32 }, (_, i) => ({
    grouped: i % 2 === 0,
    sizes: Array.from({ length: 6 }, () => [dimension(), dimension()] as const),
  }));
  it.each(lots)("matches every printed SUBTOTAL and TOTAL on lot %#", ({ sizes, grouped }) => {
    // All share a corner. Use integer mm² to round each rectangle independently to hundredths.
    const size = (j: number) => `at (0,0) size ${sizes[j]!.join("x")}`;
    const cents = sizes.map(([w, h]) => Math.floor((w * h + 5000) / 10000));
    const sum = (...ids: number[]) => ids.reduce((s, j) => s + cents[j]!, 0) / 100;
    const first = `outdoor paving id=bay ${size(0)}
      outdoor lawn ${size(1)}
      outdoor paving ${size(2)} label "庭院"`;
    const second = `outdoor patio ${size(3)} label ""
      outdoor patio ${size(4)} label "庭院"`;
    const source = `plan "Lot" {
      grid 0
      schedule outdoor
      outdoor deck id=deck1 ${size(5)}
      ${grouped ? `zone a "East" { ${first} zone b "East" { ${second} } }` : `${first} ${second}`}
    }`;
    const d = describePlan(source);
    expect(d.ok, source).toBe(true);
    expect(d.schedule_outdoor).toHaveLength(5);
    expect(d.totals.outdoor_area_m2).toBe(sum(0, 1, 2, 3, 4, 5));
    const totals = d.schedule_outdoor_totals!;
    expect(valid(totals)).toBe(true);
    expect(totals.total_m2).toBe(sum(0, 2, 3, 4, 5));
    expect(totals.groups).toEqual(
      grouped
        ? [
            { path: "a", name: "East", count: 2, subtotal_m2: sum(0, 2) },
            { path: "a.b", name: "East", count: 2, subtotal_m2: sum(3, 4) },
            { name: "(no zone)", count: 1, subtotal_m2: sum(5) },
          ]
        : [],
    );

    const cells = table(source);
    const printed = cells.flatMap((text, j) => (text === "SUBTOTAL" || text === "TOTAL" ? [text, cells[j + 1]] : []));
    expect(printed).toEqual([
      ...totals.groups.flatMap((g) => ["SUBTOTAL", g.subtotal_m2.toFixed(2)]),
      "TOTAL",
      totals.total_m2.toFixed(2),
    ]);
  });
});

describe("rooms, openings and outdoor tables together", () => {
  const head = (lines: string[]) => `plan "Mix" {
  units mm
${lines.map((l) => `  ${l}\n`).join("")}  room id=a at (0,0) size 4000x3000 label "Living"
  room id=b right-of a size 3000x3000 label "Bed"
  walls from rooms exterior 300 partition 100
  door on a.bottom at center width 900
  door between a and b at center width 800
  window on a.top width 1200
  zone yard "Yard" {
    outdoor patio id=terrace at (0,-3000) size 4000x2500
  }
  outdoor lawn at (4000,-3000) size 3000x2500 label "Garden"
}
`;
  const all = ["schedule rooms", "schedule openings", "schedule outdoor"];

  it("draws all three, and the order and repetition of the statements change nothing", () => {
    const base = compile(head(all), { noCache: true });
    expect(base.errors).toEqual([]);
    const texts = drawn(head(all));
    for (const caption of ["ROOM SCHEDULE", "DOOR & WINDOW SCHEDULE", "OUTDOOR SCHEDULE"])
      expect(texts).toContain(caption);
    const summary = describePlan(head(all));
    for (const lines of [[...all].reverse(), [all[2]!, all[0]!, all[1]!, all[2]!, all[0]!]]) {
      const other = head(lines);
      expect(compile(other, { noCache: true }).svg).toBe(base.svg);
      // Written in another order the spans move; the facts do not.
      expect(describePlan(other).schedule).toEqual(summary.schedule);
      expect(describePlan(other).schedule_outdoor).toEqual(summary.schedule_outdoor);
    }
  });

  it("the room schedule and the totals are those of the plan without the outdoor table", () => {
    const on = describePlan(head(all));
    const without = describePlan(off(head(all)));
    expect(on.schedule).toEqual(without.schedule);
    expect(on.totals).toEqual(without.totals);
    expect(on.schedule_outdoor).toEqual([
      { id: "terrace", name: "terrace", kind: "patio", area_m2: 10, zone: "yard" },
      { id: "lawn_2", name: "Garden", kind: "lawn", area_m2: 7.5 },
    ]);
    expect(table(head(all))).toEqual([
      ..."OUTDOOR SCHEDULE|NAME|KIND|AREA (m²)".split("|"),
      ..."Yard|terrace|patio|10.00|SUBTOTAL|10.00".split("|"),
      ..."(no zone)|Garden|lawn|7.50|SUBTOTAL|7.50".split("|"),
      "TOTAL",
      "17.50",
    ]);
  });
});

describe("the table is bounded and counted", () => {
  /** A fixed sheet whose drawing is the same size whatever the table holds: the bays share one spot. */
  const bays = (n: number) => `plan "Bays" {
  units mm
  paper A4 portrait
  scale 1:50
  schedule outdoor
  room id=r at (0,0) size 4000x3000
  walls from rooms exterior 200 partition 100
  for i in 0..${n} { outdoor paving at (0,-1000) size 100x500 label "S{i}" }
}
`;

  it("every row counts toward the sheet fit", () => {
    expect(describePlan(bays(2)).sheet?.fits).toBe(true);
    // Sixty bays in one spot: the same drawing, which fits A4 at 1:50 until the table must fit too.
    const without = describePlan(off(bays(60)));
    expect(without.sheet?.fits).toBe(true);
    expect(without.diagnostics).toEqual([]);
    const many = describePlan(bays(60));
    expect(many.schedule_outdoor).toHaveLength(60);
    expect(many.sheet?.fits).toBe(false);
    expect(many.diagnostics.map((d) => d.code)).toEqual(["W_SCALE_OVERFLOW"]);
  });

  it("the drawing budget counts at least what the table draws, flat and grouped", () => {
    for (const src of [bays(12), LOT]) {
      const units = (s: string) => storeyPassUnits(resolve(parse(s).plan!).ir, BUILTIN_REGISTRY);
      const nodes = (s: string) => compile(s, { noCache: true }).scene!.nodes.length;
      expect(units(src) - units(off(src))).toBeGreaterThanOrEqual(nodes(src) - nodes(off(src)));
    }
  });

  it("resolve charges the table's work to the step meter, once, before it is derived", () => {
    const on = resolveAll(parse(LOT).plan!);
    const bare = resolveAll(parse(off(LOT)).plan!);
    expect(evaluationSteps(on) - evaluationSteps(bare)).toBe(outdoorScheduleSteps(on.ir.elements, on.ir.zones));
  });

  it("the zone grouping is linear: thousands of zones, each with a named surface, stay in the step budget", () => {
    // A filter per zone made this zones × surfaces (5.76M steps), stopping at E_STEP_LIMIT.
    const zoned = (n: number) =>
      `plan "Zones" {\n  units mm\n  schedule outdoor\n${Array.from(
        { length: n },
        (_, i) =>
          `  zone z${i} { outdoor paving id=p${i} at (${(i % 60) * 1000},${Math.floor(i / 60) * 1000}) size 900x900 }`,
      ).join("\n")}\n}\n`;
    const summary = describePlan(zoned(2400));
    expect(summary.diagnostics.map((d) => d.code)).not.toContain("E_STEP_LIMIT");
    expect(summary.schedule_outdoor).toHaveLength(2400);
    expect(summary.schedule_outdoor_totals?.groups).toHaveLength(2400);
    expect(summary.schedule_outdoor_totals?.total_m2).toBe(1944);
    expect(summary.schedule_outdoor?.[2399]).toEqual({
      id: "p2399",
      name: "p2399",
      kind: "paving",
      area_m2: 0.81,
      zone: "z2399",
    });
    const steps = (n: number) => {
      const { ir } = resolveAll(parse(zoned(n)).plan!);
      return outdoorScheduleSteps(ir.elements, ir.zones);
    };
    expect(steps(2400)).toBe(2 * steps(1200));
  });

  it("the zone grouping's measured work is linear in zones and in surfaces, never their product", () => {
    // `outdoorScheduleSteps` is a formula the code is not held to, so this counts what `outdoorSchedule`
    // does (`test/helpers/outdoor-schedule-work.ts` lists what it counts: property reads, Map and Set
    // calls, Array scans either way, sort comparisons, and every Array/Map/Set iterator step, which is
    // `for…of` and spread). A scan per zone (or per surface) over the other side multiplies; a linear
    // pass does not. The `both < 2.5` check carries the product law (a product quadruples when both
    // double); the single-axis `< 2.2` checks guard zones² and surfaces².
    // Blind spot: a hand-written index loop over a plain array reads nothing this counter sees.
    const work = (zones: number, faces: number): number => {
      const w = outdoorScheduleWork(zones, faces);
      expect(w.rows).toBe(faces);
      return w.reads;
    };
    const base = work(100, 200);
    expect(base).toBeGreaterThan(1000); // the counter really sees the work
    const moreZones = work(200, 200);
    const moreFaces = work(100, 400);
    const both = work(200, 400);
    expect(moreZones / base).toBeLessThan(2.2);
    expect(moreFaces / base).toBeLessThan(2.2);
    expect(both / base).toBeLessThan(2.5); // a product would be ~4
    expect(both / base).toBeGreaterThan(1.5);
  });

  it("the step charge is bound to the measured work: within constant factors of it as the lot grows", () => {
    // RM9.108: the charge resolve() takes (`outdoorScheduleSteps`) and the work counted above stay
    // proportional over a family growing eightfold on each axis. A rewrite whose work outgrows the
    // formula (a scan per zone, per surface, in either direction or by iteration) breaks the upper
    // bound at the large end; a formula that charges more than is done breaks the lower one. The last
    // three add zones that hold nothing: they cost the grouping a pass and nothing else, so they pin
    // the formula's zone term (without it the charge falls far below the work).
    const family: [number, number, number?][] = [
      [100, 200],
      [200, 200],
      [100, 400],
      [200, 400],
      [400, 800],
      [100, 800],
      [800, 800],
      [100, 200, 800],
      [100, 200, 3200],
      [800, 800, 3200],
    ];
    const ratios = family.map(([zones, faces, empty]) => {
      const w = outdoorScheduleWork(zones, faces, empty);
      expect(w.rows).toBe(faces);
      expect(w.steps).toBeGreaterThan(0);
      return w.reads / w.steps;
    });
    for (const r of ratios) {
      expect(r).toBeGreaterThanOrEqual(1); // the charge never exceeds the counted work
      expect(r).toBeLessThanOrEqual(5); // the counted work never outgrows the charge
    }
    expect(Math.max(...ratios) / Math.min(...ratios)).toBeLessThan(1.5);
  });

  it("the work counter sees Map, Set and for…of iteration, the backward and copying Array scans and Object.keys", () => {
    // Each form, run n times over n items, must count at least n²: the counter cannot miss it.
    // `findLast`/`findLastIndex` are ES2023, past this repo's `lib`, so they are typed here.
    type Backward = {
      findLast(p: (x: number) => boolean): number | undefined;
      findLastIndex(p: (x: number) => boolean): number;
    };
    const back = (a: number[]) => a as unknown as Backward;
    // Likewise the ES2023 copying methods.
    type Copying = {
      toSorted(c: (x: number, y: number) => number): number[];
      toReversed(): number[];
      toSpliced(start: number, del: number): number[];
    };
    const copying = (a: number[]) => a as unknown as Copying;
    const n = 40;
    const xs = Array.from({ length: n }, (_, i) => i);
    const forms: Record<string, (xs: number[], m: Map<number, number>, s: Set<number>) => number> = {
      "Map iteration": (_, m) => {
        let k = 0;
        for (let i = 0; i < n; i++) for (const _e of m) k++;
        return k;
      },
      "Map values()": (_, m) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += [...m.values()].length;
        return k;
      },
      "Map forEach": (_, m) => {
        let k = 0;
        for (let i = 0; i < n; i++)
          m.forEach(() => {
            k++;
          });
        return k;
      },
      "Set iteration": (_, __, s) => {
        let k = 0;
        for (let i = 0; i < n; i++) for (const _e of s) k++;
        return k;
      },
      "Set forEach": (_, __, s) => {
        let k = 0;
        for (let i = 0; i < n; i++)
          s.forEach(() => {
            k++;
          });
        return k;
      },
      "for…of over an array": (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) for (const _e of a) k++;
        return k;
      },
      findLast: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) if (back(a).findLast((x) => x < 0) === undefined) k++;
        return k;
      },
      findLastIndex: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += back(a).findLastIndex((x) => x < 0);
        return k;
      },
      lastIndexOf: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.lastIndexOf(-1);
        return k;
      },
      reduceRight: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.reduceRight((s, x) => s + x, 0);
        return k;
      },
      slice: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.slice().length;
        return k;
      },
      concat: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.concat([]).length;
        return k;
      },
      join: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.join(",").length;
        return k;
      },
      "sort without a comparator": (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += a.sort().length;
        return k;
      },
      toSorted: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += copying(a).toSorted((x, y) => x - y).length;
        return k;
      },
      toReversed: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += copying(a).toReversed().length;
        return k;
      },
      toSpliced: (a) => {
        let k = 0;
        for (let i = 0; i < n; i++) k += copying(a).toSpliced(0, 0).length;
        return k;
      },
      "Object.keys": (a) => {
        const o = Object.fromEntries(a.map((x) => [`k${x}`, x]));
        let k = 0;
        for (let i = 0; i < n; i++) k += Object.keys(o).length;
        return k;
      },
      "Object.values": (a) => {
        const o = Object.fromEntries(a.map((x) => [`k${x}`, x]));
        let k = 0;
        for (let i = 0; i < n; i++) k += Object.values(o).length;
        return k;
      },
      "Object.entries": (a) => {
        const o = Object.fromEntries(a.map((x) => [`k${x}`, x]));
        let k = 0;
        for (let i = 0; i < n; i++) k += Object.entries(o).length;
        return k;
      },
    };
    // Node 18 has no `toSorted`/`toReversed`/`toSpliced`: the counter leaves them out there, and so
    // must the forms (code that runs on it cannot call them).
    const absent = (name: string) =>
      !(name in Array.prototype) && ["toSorted", "toReversed", "toSpliced"].includes(name);
    const before = COUNTED_SLOTS.map((s) => (s.target as Record<string | symbol, unknown>)[s.name]);
    for (const [name, form] of Object.entries(forms)) {
      if (absent(name)) continue;
      const { reads } = countWork(() => {
        const m = new Map(xs.map((x) => [x, x]));
        const s = new Set(xs);
        const ys = [...xs]; // a copy per form: `sort` reorders it in place
        return () => form(ys, m, s);
      });
      expect(reads, name).toBeGreaterThanOrEqual(n * n);
    }
    // Every patch is undone: each patched slot holds its own function again, native.
    expect(COUNTED_SLOTS.length).toBeGreaterThan(30);
    COUNTED_SLOTS.forEach((s, i) => {
      const now = (s.target as Record<string | symbol, unknown>)[s.name];
      expect(now, String(s.name)).toBe(before[i]);
      expect(String(now), String(s.name)).toContain("[native code]");
    });
    expect(String((Array.prototype as unknown as Record<string, unknown>).findLast)).toContain("[native code]");
    expect(Object.getPrototypeOf([][Symbol.iterator]()).next.toString()).toContain("[native code]");
    expect(Map.prototype.get.toString()).toContain("[native code]");
  });
});

describe("sheet text words the table; describe() never reads it", () => {
  it("renames the caption, the KIND and AREA headings and a kind word", () => {
    const words = `  sheet text {\n    outdoor_schedule "AUSSENFLÄCHEN"\n    kind "ART"\n    outdoor_area "FLÄCHE (m²)"\n    driveway "Zufahrt"\n    subtotal "ZWISCHENSUMME"\n  }\n`;
    const src = LOT.replace(`  ${WORD}\n`, `  ${WORD}\n${words}`);
    const texts = table(src, "AUSSENFLÄCHEN");
    expect(texts.slice(0, 4)).toEqual(["AUSSENFLÄCHEN", "NAME", "ART", "FLÄCHE (m²)"]);
    expect(texts).toContain("Zufahrt");
    expect(texts).toContain("ZWISCHENSUMME");
    expect(texts).not.toContain("driveway");
    expect(describePlan(src).schedule_outdoor).toEqual(describePlan(LOT).schedule_outdoor);
    expect(describePlan(src).schedule_outdoor_totals).toEqual(describePlan(LOT).schedule_outdoor_totals);
  });
});

/**
 * RM9.114 item (1), issue #1383: the legend names ground MATERIALS, not places, so a kind key and a
 * material key reach different tables (`docs/language-reference.md` § Sheet text, "The keys"). This
 * pins behaviour that already held when the reference was corrected (ruling RM-D215, reading B): it
 * was never red. A driveway is drawn in `tarmac` and a lawn in `grass`.
 */
describe("a kind key words the KIND column; the legend row takes its material's key", () => {
  const LEGEND_LOT = LOT.replace(`  ${WORD}\n`, `  ${WORD}\n  legend\n`);
  const withWords = (entries: string): string =>
    LEGEND_LOT.replace(`  ${WORD}\n`, `  ${WORD}\n  sheet text {\n${entries}  }\n`);
  /** The strings drawn after the LEGEND caption: its rows, then sheet marks no key here changes. */
  const legend = (src: string): string[] => {
    const texts = drawn(src);
    const from = texts.indexOf("LEGEND");
    expect(from).toBeGreaterThanOrEqual(0);
    return texts.slice(from + 1);
  };

  it("draws the materials in the legend and the kinds in the schedule, untranslated", () => {
    expect(legend(LEGEND_LOT)).toEqual(expect.arrayContaining(["tarmac", "grass"]));
    expect(legend(LEGEND_LOT)).not.toContain("driveway");
    expect(table(LEGEND_LOT)).toContain("driveway");
    expect(table(LEGEND_LOT)).not.toContain("tarmac");
  });

  it("translating `driveway` changes the KIND cell, not the legend row", () => {
    const src = withWords(`    driveway "Fahrgasse"\n`);
    expect(table(src)).toContain("Fahrgasse");
    expect(table(src)).not.toContain("driveway");
    expect(legend(src)).toEqual(legend(LEGEND_LOT));
  });

  it("translating `tarmac` changes the legend row, not the KIND cell", () => {
    const src = withWords(`    tarmac "Asphalt"\n`);
    expect(legend(src)).toContain("Asphalt");
    expect(legend(src)).not.toContain("tarmac");
    expect(table(src)).toEqual(table(LEGEND_LOT));
  });

  it("a kind that shares its material's word (`paving`) is one key for both tables", () => {
    const src = withWords(`    paving "Pflaster"\n`);
    expect(table(src)).toContain("Pflaster");
    expect(table(src)).not.toContain("paving");
    expect(legend(src)).toContain("Pflaster");
    expect(legend(src)).not.toContain("paving");
  });

  it("writing both translates both tables, as the reference's example says", () => {
    const src = withWords(`    driveway "Zufahrt"\n    tarmac "Asphalt"\n`);
    expect(table(src)).toContain("Zufahrt");
    expect(legend(src)).toContain("Asphalt");
    expect(table(src)).not.toContain("driveway");
    expect(legend(src)).not.toContain("tarmac");
  });
});
