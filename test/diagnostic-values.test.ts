/**
 * The figures a lint warning states, as data (card AF125): `values` in `lint --json`, for the
 * clearance and opening codes.
 *
 * The sentence is the oracle. {@link SENTENCES} reads each code's figures out of its message with a
 * pattern of its own, and the fields must hold exactly those, no more and no fewer: a figure changed
 * in one place alone, or measured apart from the sentence, fails here. The catalogue's declaration
 * is then held against what the codes carry.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { describe as suite, expect, it } from "vitest";
import {
  codeActions,
  compile,
  describe,
  type Diagnostic,
  diagnosticRule,
  diagnosticToJson,
  diagnosticValues,
  type DiagnosticReadingJson,
  type DiagnosticValuesJson,
  ERROR_CATALOG,
  lint,
  lintReport,
} from "../src/index.js";
import { MAX_READINGS, MAX_VALUE_ID } from "../src/lint/values-ref.js";
import { NIB, NIB_HOSTS, NIB_PLACED } from "./tables/open-crossing-plans.js";

type Figures = Omit<DiagnosticReadingJson, "other" | "side">;
type Stated = Figures & { readings?: Figures[] };
const N = String.raw`(\d+(?:\.\d+)?) mm`;
const FIELD = { measured: "measured_mm", limit: "limit_mm", residual: "residual_mm", overlap: "overlap_mm" } as const;
type Name = keyof typeof FIELD;

/** The figures `pattern` finds in `message`, its groups named in `names`, or `null`. */
function figures(message: string, pattern: string, ...names: Name[]): Figures | null {
  const m = new RegExp(pattern).exec(message);
  return m && Object.fromEntries(names.map((n, i) => [FIELD[n], Number(m[i + 1])]));
}
const first = (...xs: (Stated | null)[]): Stated => xs.find((x) => x !== null) ?? {};
const clear = (m: string) =>
  first(figures(m, `needs ${N} .*leaves ${N} \\(${N} short\\)`, "limit", "measured", "residual"));
/** An island's stools, whose sentence states no shortfall. */
const behind = (m: string) =>
  first(figures(m, `leaves ${N} behind the stools\\. You asked for ${N}`, "measured", "limit"), clear(m));
const head = (m: string) =>
  first(
    figures(m, `head is at ${N}.* down to ${N} .*\\(${N} too high\\)`, "measured", "limit", "residual"),
    figures(m, `head is at ${N}`, "measured"),
  );

/** What each code's sentence states, read off the sentence alone. */
const SENTENCES: Record<string, (message: string) => Stated> = {
  W_WC_SIDE_CLEARANCE: (m) =>
    first(figures(m, `centreline ${N} from .*needs ${N} .*\\(${N} short\\)`, "measured", "limit", "residual")),
  W_ACCESSIBLE_WC_SIDE_WALL: (m) =>
    first(
      figures(m, `centreline ${N} from .*within ${N},.*\\(${N} too far\\)`, "measured", "limit", "residual"),
      figures(m, `needs one within ${N},`, "limit"),
    ),
  W_FURNITURE_OVER_WINDOW: (m) => first(figures(m, `stands (?:against|in front of) ${N} of`, "measured")),
  W_HOB_UNDER_WINDOW: (m) => first(figures(m, `stands under ${N} of`, "measured")),
  W_HOB_FRIDGE_GAP: (m) =>
    first(figures(m, `stands ${N} from .*needs ${N} .*\\(${N} short\\)`, "measured", "limit", "residual")),
  W_HOB_NO_LANDING: (m) => {
    const has = new RegExp(`has ${N} of worktop on one side and ${N} on the other`).exec(m)!;
    const both = new RegExp(`needs ${N} of counter abutting one side and ${N} the other`).exec(m);
    const each = new RegExp(`needs ${N} of counter abutting each side`).exec(m);
    const limits = both ? [both[1], both[2]] : each ? [each[1], each[1]] : [];
    const readings = [0, 1].map((i) => ({
      measured_mm: Number(has[i + 1]),
      ...(limits[i] === undefined ? {} : { limit_mm: Number(limits[i]) }),
    }));
    // The lesser figure decides when the shorter side misses it, and the greater otherwise.
    const lesser = readings[0]!.measured_mm < (readings[0]!.limit_mm ?? 0);
    return { ...readings[lesser ? 0 : 1], readings };
  },
  W_FURN_CLEARANCE: clear,
  W_FURN_CLEAR_FRONT: behind,
  W_SEAT_SPACING: (m) => first(figures(m, `leaves? ${N} per person\\. Allowing ${N} `, "measured", "limit")),
  W_FURN_CLEAR_SIDES: (m) => first(figures(m, `is ${N} inside it`, "overlap"), clear(m)),
  W_OPENING_LONGER_THAN_WALL: (m) => first(figures(m, `is ${N} wide, longer than its ${N} host`, "measured", "limit")),
  W_OPENING_AT_JUNCTION: (m) => {
    const limit = figures(m, `A jamb needs at least ${N}`, "limit");
    const readings = [...m.matchAll(new RegExp(`, ${N} of the opening\\)|jamb at [^—]*? is ${N} from the`, "g"))].map(
      (x): Figures => (x[1] === undefined ? { measured_mm: Number(x[2]), ...limit } : { overlap_mm: Number(x[1]) }),
    );
    const most = Math.max(...readings.map((r) => r.overlap_mm ?? 0));
    const least = Math.min(...readings.map((r) => r.measured_mm ?? Infinity));
    const worst = readings.find((r) => (limit ? r.measured_mm === least : r.overlap_mm === most));
    return { ...worst, ...(readings.length > 1 ? { readings } : {}) };
  },
  W_OPENING_PAST_WALL_END: (m) => first(figures(m, `runs ${N} past`, "residual")),
  W_OPENING_OVERLAP: (m) =>
    first(
      figures(m, `so ${N} of wall is claimed by both`, "overlap"),
      figures(m, `leaving an? ${N} pier between them, under the ${N} of a mullion`, "measured", "limit"),
    ),
  W_CONNECTOR_AMBIGUOUS: (m) => {
    const readings = [...m.matchAll(new RegExp(`\\(${N}\\)`, "g"))].map((x) => ({ measured_mm: Number(x[1]) }));
    return readings.length > 0 ? { readings } : {};
  },
  W_OPENING_ABOVE_LINING: head,
  W_OPENING_ABOVE_ROOF: head,
};
const CODES = Object.keys(SENTENCES).sort();

/** The figures alone, in the order of {@link FIELD}. */
function figuresOf({ readings, ...v }: DiagnosticValuesJson | Stated): Stated {
  const pick = (r: Figures): Figures =>
    Object.fromEntries(Object.values(FIELD).flatMap((k) => (r[k] === undefined ? [] : [[k, r[k]]])));
  return { ...pick(v), ...(readings ? { readings: readings.map(pick) } : {}) };
}

/** Every field path of a diagnostic's `values`, with its declared type. */
function fieldsOf(v: DiagnosticValuesJson): Map<string, string> {
  const out = new Map<string, string>();
  const typeOf = (k: string): string =>
    k === "readings"
      ? "list"
      : k === "readings_omitted"
        ? "count"
        : k === "side"
          ? "side"
          : k.endsWith("_mm")
            ? "mm"
            : "element";
  for (const k of Object.keys(v)) out.set(k, typeOf(k));
  for (const r of v.readings ?? []) for (const k of Object.keys(r)) out.set(`readings[].${k}`, typeOf(k));
  return out;
}

const found = (src: string, code?: string): Diagnostic[] => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => (code === undefined ? SENTENCES[d.code!] : d.code === code));
};
const one = (src: string, code: string): DiagnosticValuesJson => {
  const ds = found(src, code);
  expect(ds.map((d) => d.message)).toHaveLength(1);
  check(ds[0]!);
  return diagnosticValues(ds[0]!)!;
};

/** One diagnostic: the fields are the sentence's figures, each declared, and every required one is there. */
function check(d: Diagnostic): void {
  const v = diagnosticValues(d)!;
  expect(v, `${d.code}: ${d.message}`).toBeDefined();
  expect(figuresOf(v), d.message).toEqual(figuresOf(SENTENCES[d.code!]!(d.message)));
  for (const r of [v, ...(v.readings ?? [])])
    for (const k of Object.values(FIELD)) if (r[k] !== undefined) expect(r[k], d.message).toBeGreaterThanOrEqual(0);
  const declared = ERROR_CATALOG[d.code!]!.values!;
  const has = fieldsOf(v);
  for (const [k, type] of has) expect(declared[k]?.type, `${d.code}.${k}`).toBe(type);
  for (const [k, f] of Object.entries(declared))
    if (!f.optional && !k.includes("[")) expect([...has.keys()]).toContain(k);
  for (const [k, f] of Object.entries(declared))
    if (!f.optional && k.startsWith("readings[]."))
      for (const r of v.readings ?? [])
        expect(Object.keys(r), `${d.code}.${k}`).toContain(k.slice("readings[].".length));
}

const plan = (body: string) => `plan "P" {\n  units mm\n  grid 1\n${body}\n}`;
const SHELL = "wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
/** A window in the gable wall of an attic, over the roof of the storey below it (`lint-opening-head-carried.test.ts`). */
const attic = (from: number, head: number, lining = "") =>
  plan(`level 1 height 2500 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000
    roof overhang 400 wall main ridge x pitch 45 eaves 1000${lining}
  }
  level 2 {
    wall id=gw exterior thickness 400 { (0,0) (0,7000) }
    room id=attic at (0,1300) size 9000x4400
    window id=wa at (0,${from + 300}) width 600 sill 100 head ${head}
  }`);

/** Plans whose sentence takes each of a code's forms. */
const FORMS: [name: string, code: string, src: string, want: object][] = [
  [
    "the floor behind an island's stools, with no shortfall stated",
    "W_FURN_CLEAR_FRONT",
    plan(`furniture island id=isl at (0,0) size 2400x900 seating bottom stools 2 overhang 300 clear behind 900
  furniture sofa id=s at (0,1800) size 2400x900`),
    {
      subject: { kind: "furniture", id: "isl", authored: true },
      measured_mm: 500,
      limit_mm: 900,
      other: { kind: "furniture", id: "s", authored: true },
    },
  ],
  [
    "an accessible WC with no side wall at all",
    "W_ACCESSIBLE_WC_SIDE_WALL",
    plan(`wall id=w exterior thickness 200 { (0,0) (30000,0) (30000,5000) (0,5000) close }
  room id=r at (0,0) size 30000x5000 label "Accessible WC" uses wc
  furniture wc id=pan against wall w segment 0 offset 15000 in r`),
    { subject: { kind: "furniture", id: "pan", authored: true }, limit_mm: 500 },
  ],
  [
    "a jamb short of a tee on both sides: the shorter nib leads",
    "W_OPENING_AT_JUNCTION",
    plan(`${SHELL}
  wall id=p partition thickness 100 { (3000,0) (3000,5000) }
  wall id=q partition thickness 100 { (4000,0) (4000,5000) }
  door id=d at (3510,0) width 840 wall s`),
    {
      subject: { kind: "door", id: "d", authored: true },
      measured_mm: 20,
      other: { kind: "wall", id: "q", authored: true },
      readings: [
        { measured_mm: 40, other: { id: "p" } },
        { measured_mm: 20, other: { id: "q" } },
      ],
    },
  ],
  [
    "two walls inside one opening",
    "W_OPENING_AT_JUNCTION",
    plan(`${SHELL}
  wall id=p partition thickness 100 { (3000,0) (3000,5000) }
  wall id=q partition thickness 150 { (4000,0) (4000,5000) }
  opening id=o at (3500,0) width 2400 wall s`),
    { overlap_mm: 150, other: { id: "q" }, readings: [{ overlap_mm: 100 }, { overlap_mm: 150 }] },
  ],
  [
    "a pier thinner than a mullion",
    "W_OPENING_OVERLAP",
    plan(`${SHELL}
  window id=a at (2000,0) width 1000 wall s
  window id=b at (3020,0) width 1000 wall s`),
    {
      subject: { kind: "window", id: "b", authored: true },
      measured_mm: 20,
      other: { kind: "window", id: "a", authored: true },
    },
  ],
  [
    "under a millimetre past the end: the sentence states no figure",
    "W_OPENING_PAST_WALL_END",
    `plan "P" {
  grid 0
  wall id=w exterior thickness 300 { (700,-300) (3298.0762,1200) }
  door id=o at (1414, 113) width 1650
}`,
    { subject: { id: "o" }, other: { kind: "wall", id: "w", authored: true } },
  ],
  [
    "a declared corner",
    "W_FURN_CLEAR_SIDES",
    plan(`room id=r at (0,0) size 6000x5000
  furniture double_bed id=bed at (2250,150) size 1500x2000 clear front 750 clear sides 750 clear corners
  furniture chair id=c at (3800,2200) size 450x450`),
    { subject: { id: "bed" }, overlap_mm: 700, other: { kind: "furniture", id: "c", authored: true } },
  ],
  [
    "a head above the roof of the storey below",
    "W_OPENING_ABOVE_ROOF",
    attic(2000, 1400),
    { subject: { kind: "window", id: "wa", authored: true }, measured_mm: 1400, limit_mm: 700, residual_mm: 700 },
  ],
  [
    "a head where that roof is under this floor: its height is not stated",
    "W_OPENING_ABOVE_ROOF",
    attic(1200, 1400),
    { subject: { id: "wa" }, measured_mm: 1400 },
  ],
  [
    "the same under a lining",
    "W_OPENING_ABOVE_LINING",
    attic(1200, 1400, " ceiling 1000"),
    { subject: { id: "wa" }, measured_mm: 1400 },
  ],
];

suite("a field is the sentence's own figure", () => {
  it("the codes of the clearance and opening families declare fields, and no other code does", () => {
    const declaring = Object.values(ERROR_CATALOG).filter((e) => e.values !== undefined);
    expect(declaring.map((e) => e.code).sort()).toEqual(CODES);
    for (const e of declaring) expect(e.values!.subject, e.code).toMatchObject({ type: "element" });
  });

  const wrapped = (code: string) => {
    const { example } = ERROR_CATALOG[code]!;
    return /^\s*plan\b/.test(example) ? example : `plan "P" { units mm\n${example}\n}`;
  };
  it.each(CODES)("%s: on its catalogue example", (code) => {
    const ds = found(wrapped(code), code);
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) check(d);
  });

  it.each(FORMS)("%s", (_, code, src, want) => {
    expect(one(src, code)).toMatchObject(want);
  });

  it("a declared optional field is carried by some plan here, and some plan leaves it out", () => {
    const seen = new Map(CODES.map((c) => [c, [] as Map<string, string>[]]));
    for (const src of [...CODES.map(wrapped), ...FORMS.map((f) => f[2])])
      for (const d of found(src)) seen.get(d.code!)!.push(fieldsOf(diagnosticValues(d)!));
    for (const code of CODES)
      for (const [k, f] of Object.entries(ERROR_CATALOG[code]!.values!)) {
        if (k === "readings_omitted") continue; // Its own test, below.
        const n = seen.get(code)!.filter((has) => has.has(k)).length;
        expect(n, `${code}.${k} is never carried`).toBeGreaterThan(0);
        // A ruleset with no landing figure, and an ambiguous point with no spans, need plans of their own.
        const own = code === "W_HOB_NO_LANDING" || code === "W_CONNECTOR_AMBIGUOUS";
        if (f.optional && !own) expect(n, `${code}.${k} is always carried`).toBeLessThan(seen.get(code)!.length);
      }
  });

  it("a ruleset with the lesser landing figure alone asks it of each side, and both readings hold it", () => {
    const src = wrapped("W_HOB_NO_LANDING");
    const [d] = lint(src, { ruleset: { hobLandingLongMm: null } }).filter((x) => x.code === "W_HOB_NO_LANDING");
    expect(d!.message).toContain("needs 305 mm of counter abutting each side");
    check(d!);
    expect(diagnosticValues(d!)!.readings!.map((r) => r.limit_mm)).toEqual([305, 305]);
  });

  it("a ruleset with the greater landing figure alone asks it of one side, the longer", () => {
    const src = wrapped("W_HOB_NO_LANDING");
    const [d] = lint(src, { ruleset: { hobLandingMm: null } }).filter((x) => x.code === "W_HOB_NO_LANDING");
    expect(d!.message).toContain("needs 381 mm of counter abutting one side to land");
    expect(diagnosticValues(d!)!).toMatchObject({
      limit_mm: 381,
      readings: [{ measured_mm: 0 }, { measured_mm: 0, limit_mm: 381 }],
    });
    expect(diagnosticValues(d!)!.readings![0]).not.toHaveProperty("limit_mm");
  });

  it("two walls that meet the host on one line are said once, and read once", () => {
    const src = (second: string) =>
      plan(`wall id=m partition thickness 100 { (0,3000) (8000,3000) }
  wall id=u partition thickness 100 { (4000,0) (4000,3000) }
  ${second}
  door id=d on m at 4000 width 900`);
    for (const both of ["wall id=v partition thickness 100 { (4000,6000) (4000,3000) }", ""]) {
      const v = one(src(both), "W_OPENING_AT_JUNCTION");
      expect(v).toMatchObject({ overlap_mm: 100, other: { kind: "wall", id: "u" } });
      expect(v).not.toHaveProperty("readings");
    }
  });

  it("a door on a stair landing is measured from the floor, and its limit is no `head` to write", () => {
    // The stair and the roof of `door-landing-checks.test.ts`: the landing stands 1084.615 mm up.
    const src = `plan "F" {
  units mm
  height 2350
  wall id=n exterior thickness 300 { (6850,150) (12150,150) (12150,6450) (6850,6450) close }
  room id=r at (7000,300) size 5000x6000
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width 1010 wall n on st6.landing swing inward head 2010
  roof overhang 300 ridge x pitch 30 eaves 3000
}`;
    const v = one(src, "W_OPENING_ABOVE_ROOF");
    expect(v).toMatchObject({ measured_mm: 3095, limit_mm: 3000, residual_mm: 95 });
    expect(found(src, "W_OPENING_ABOVE_ROOF")[0]!.hints![0]).toContain("Write `head 1915` or less");
    const { measured_mm, limit_mm } = ERROR_CATALOG.W_OPENING_ABOVE_ROOF!.values!;
    expect(measured_mm!.meaning).toContain("on a stair landing the height of the landing too");
    expect(limit_mm!.meaning).toContain("Not a value to write as `head`");
  });

  it("over the clearance and opening plans of the defect corpus", { timeout: 60_000 }, () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) =>
        statSync(`${dir}/${f}`).isDirectory()
          ? walk(`${dir}/${f}`)
          : /^(?!.*\.clean).*\.arch$/.test(f)
            ? [`${dir}/${f}`]
            : [],
      );
    const files = [...walk("test/defect-corpus/clearances"), ...walk("test/defect-corpus/openings-ignore-walls")];
    const count = new Map<string, number>();
    for (const f of files)
      for (const d of lint(readFileSync(f, "utf8"))) {
        if (SENTENCES[d.code!]) check(d);
        else expect(diagnosticValues(d), d.code).toBeUndefined();
        if (SENTENCES[d.code!]) count.set(d.code!, (count.get(d.code!) ?? 0) + 1);
      }
    expect(count.size).toBeGreaterThanOrEqual(8);
    expect([...count.values()].reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(25);
  });
});

suite("which elements a diagnostic names", () => {
  const PAIR = (wc: string, basin: string) =>
    plan(`furniture wc ${wc} at (0,0) size 400x700\n  furniture basin ${basin} at (500,0) size 600x450`);

  it("says which ids the author wrote", () => {
    expect(one(PAIR("id=pan", ""), "W_WC_SIDE_CLEARANCE")).toMatchObject({
      subject: { kind: "furniture", id: "pan", authored: true },
      other: { kind: "furniture", id: "basin_2", authored: false },
    });
  });

  it("names a wall, a column and a cased opening the same way, written or not", () => {
    const wall = (id: string) =>
      plan(`wall ${id} partition thickness 100 { (0,-500) (0,2000) }
  furniture wc at (150,0) size 400x700`);
    expect(one(wall("id=side"), "W_WC_SIDE_CLEARANCE").other).toEqual({ kind: "wall", id: "side", authored: true });
    expect(one(wall(""), "W_WC_SIDE_CLEARANCE").other).toMatchObject({ kind: "wall", authored: false });
    const column = (id: string) =>
      plan(`column ${id} at (500,0) size 300x300
  furniture wc at (0,0) size 400x700`);
    expect(one(column("id=post"), "W_WC_SIDE_CLEARANCE").other).toEqual({ kind: "column", id: "post", authored: true });
    expect(one(column(""), "W_WC_SIDE_CLEARANCE").other).toMatchObject({ kind: "column", authored: false });
    const opening = (id: string) =>
      plan(`${SHELL}
  opening ${id} at (100,0) width 900 wall s
  window at (1000,0) width 1000 wall s`);
    for (const [id, authored] of [
      ["id=way", true],
      ["", false],
    ] as const) {
      const [d] = found(opening(id), "W_OPENING_OVERLAP");
      const v = diagnosticValues(d!)!;
      expect([v.subject, v.other]).toContainEqual(expect.objectContaining({ kind: "opening", authored }));
    }
  });

  it("says which side: the piece's own left and right however it is turned, and the doorway's sides", () => {
    const bed = (turn: string) =>
      plan(`component k() {
    furniture bed id=b at (0,0) size 1500x2000 clear sides 500
    furniture wardrobe id=w at (1700,0) size 600x1800
  }
  place k() as a at (5000,5000) ${turn}`);
    const sides = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"].map((turn) => {
      const v = one(bed(turn), "W_FURN_CLEAR_SIDES");
      expect(v.measured_mm, turn).toBe(200);
      return v.side;
    });
    expect(sides).toEqual(Array(6).fill(sides[0]));
    const named = (side: string) =>
      lint(bed("").replace("clear sides", `clear ${side}`)).some((d) => d.code === "W_FURN_CLEAR_SIDES");
    expect([named("left"), named("right")]).toEqual([sides[0] === "left", sides[0] === "right"]);
    const v = diagnosticValues(
      found(`plan "P" { units mm\n${ERROR_CATALOG.W_CONNECTOR_AMBIGUOUS!.example}\n}`, "W_CONNECTOR_AMBIGUOUS")[0]!,
    )!;
    expect(v.readings!.map((r) => r.side)).toEqual(["inner", "inner"]);
    const inner = plan(`wall id=m partition thickness 100 { (0,3000) (8000,3000) }
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 4000x3000
  room id=c at (0,3000) size 4000x3000
  room id=e at (4000,3000) size 4000x3000
  door id=d on m at 4000 width 900`);
    const between = found(inner, "W_CONNECTOR_AMBIGUOUS");
    expect(between.length).toBeGreaterThan(0);
    for (const d of between)
      expect(diagnosticValues(d)!.readings!.map((r) => r.side)).toEqual(["one", "one", "other", "other"]);
  });

  it("tells a door's swing from the door, and an open boundary from a wall", () => {
    const swing = plan(`${SHELL}
  door id=d at (2000,0) width 900 wall s hinge left swing in
  furniture wardrobe id=w at (1500,1200) size 1200x600 rotate 180 clear front 600`);
    expect(one(swing, "W_FURN_CLEAR_FRONT").other).toEqual({ kind: "door", id: "d", authored: true, part: "swing" });
    const ds = [NIB_PLACED, ...Object.values(NIB), ...Object.values(NIB_HOSTS)].flatMap((src) =>
      lint(src).filter((d) => d.code === "W_OPENING_AT_JUNCTION" && /open boundary/.test(d.message)),
    );
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) {
      check(d);
      const v = diagnosticValues(d)!;
      const others = (v.readings ?? [v]).map((r) => r.other);
      expect(others).toContainEqual({ kind: "open-boundary", authored: false });
    }
  });

  it("names a stool an island's `seating` places as a stool of the island", () => {
    const src = (id: string) =>
      plan(`furniture island ${id} at (0,0) size 2400x900 seating bottom stools 2 overhang 300
  furniture wardrobe id=w at (-900,1100) size 600x600 rotate 270 clear front 900`);
    const [d] = found(src("id=isl"), "W_FURN_CLEAR_FRONT");
    expect(d!.message).toContain("but the stool leaves 700 mm (200 mm short)");
    check(d!);
    expect(diagnosticValues(d!)!.other).toEqual({ kind: "furniture", id: "isl", authored: true, part: "stool" });
    expect(one(src(""), "W_FURN_CLEAR_FRONT").other).toMatchObject({ authored: false, part: "stool" });
  });

  it("reads each thing behind an island's stools, and a side too short for them", () => {
    const behind = (thing: string) =>
      one(
        plan(`furniture island id=isl at (0,0) size 2400x900 seating bottom stools 2 overhang 300 clear behind 900
  ${thing}`),
        "W_FURN_CLEAR_FRONT",
      );
    const subject = { kind: "furniture", id: "isl", authored: true };
    for (const [thing, other] of [
      ["wall id=p partition thickness 100 { (-500,1800) (3000,1800) }", { kind: "wall", id: "p", authored: true }],
      ["column id=c at (400,1800) size 400x400", { kind: "column", id: "c", authored: true }],
      [
        `wall id=p partition thickness 100 { (-500,2500) (3000,2500) }
  door id=d on p at 1200 width 900 swing out`,
        { kind: "door", id: "d", authored: true, part: "swing" },
      ],
    ] as const) {
      const v = behind(thing);
      expect(v).toMatchObject({ subject, limit_mm: 900, other });
      expect(v).not.toHaveProperty("residual_mm");
    }
    const near = plan("furniture island id=isl at (0,0) size 1799x900 seating bottom stools 3 overhang 300");
    // 599.67 mm a person is printed below the 600 it misses.
    expect(one(near, "W_SEAT_SPACING")).toEqual({ subject, measured_mm: 599, limit_mm: 600 });
  });

  it("a figure rounded up to its limit still comes from a limit missed", () => {
    const src = `plan "P" {
  units mm
  grid 0
  ${SHELL}
  wall id=p partition thickness 100 { (3000,0) (3000,5000) }
  door id=d at (3599.6,0) width 900 wall s
}`;
    expect(one(src, "W_OPENING_AT_JUNCTION")).toMatchObject({ measured_mm: 100, limit_mm: 100 });
  });

  it("an id is the one `describe()` lists: in instances placed twice, mirrored and turned, on each level", () => {
    const body = `component bath() {
    furniture wc id=pan at (0,0) size 400x700
    furniture basin at (500,0) size 600x450
  }
  place bath() as a at (0,0)
  place bath() as b at (4000,0) mirror x
  place bath() as c at (8000,0) rotate 90`;
    const ds = found(plan(body), "W_WC_SIDE_CLEARANCE");
    for (const d of ds) check(d);
    expect(ds.map((d) => diagnosticValues(d)!.subject)).toEqual(
      ["a.pan", "b.pan", "c.pan"].map((id) => ({ kind: "furniture", id, authored: true })),
    );
    const listed = new Set(describe(plan(body))!.furniture.map((f) => f.id));
    for (const d of ds) expect(listed).toContain(diagnosticValues(d)!.other!.id);

    const two = plan(
      [1, 2].map((n) => `level ${n} {\n ${PAIR(`id=pan${n}`, "").split("\n").slice(3, -1).join("\n")}\n }`).join("\n"),
    );
    const up = found(two, "W_WC_SIDE_CLEARANCE");
    expect(up.map((d) => [d.level, diagnosticValues(d)!.subject.id])).toEqual([
      [1, "pan1"],
      [2, "pan2"],
    ]);
  });

  it("the message holds no id it did not hold before: an authored id stays in the fields and the hints", () => {
    const [d] = found(PAIR("id=pan_zq", "id=basin_zq"), "W_WC_SIDE_CLEARANCE");
    expect(d!.message).not.toContain("_zq");
    expect(diagnosticValues(d!)!.subject.id).toBe("pan_zq");
  });

  it("leaves out an id too long to quote, and lists at most 16 readings", () => {
    const long = "x".repeat(MAX_VALUE_ID + 1);
    expect(one(PAIR(`id=${long}`, ""), "W_WC_SIDE_CLEARANCE").subject).toEqual({
      kind: "furniture",
      id_omitted: true,
      authored: true,
    });
    const tees = Array.from(
      { length: MAX_READINGS + 3 },
      (_, i) => `wall partition thickness 50 { (${300 * (i + 1)},0) (${300 * (i + 1)},900) }`,
    );
    const src = plan(
      `wall id=s exterior thickness 200 { (0,0) (9000,0) }\n${tees.join("\n")}\nopening at (3000,0) width 5900 wall s`,
    );
    const [d] = found(src, "W_OPENING_AT_JUNCTION");
    const v = diagnosticValues(d!)!;
    expect(v.readings).toHaveLength(MAX_READINGS);
    expect(v.readings_omitted).toBe(3);
  });
});

suite("beside the diagnostic, never on it", () => {
  const SRC = plan(`furniture wc id=pan at (0,0) size 400x700
  furniture basin at (500,0) size 600x450`);
  const CODE = "W_WC_SIDE_CLEARANCE";

  it("lint() returns the same keys, and the two-argument projection has none", () => {
    const ds = lint(SRC);
    expect(JSON.stringify(ds)).not.toMatch(/"values"|_mm"/);
    for (const d of ds) {
      const plain = diagnosticToJson(SRC, d);
      const { values, ...rest } = diagnosticToJson(SRC, d, { rule: diagnosticRule, values: diagnosticValues });
      const { rule: _r, ...bare } = rest;
      expect(JSON.stringify(bare)).toBe(JSON.stringify(plain));
      expect(values).toEqual(diagnosticValues(d));
    }
    const json = diagnosticToJson(SRC, found(SRC, CODE)[0]!, { rule: diagnosticRule, values: diagnosticValues });
    expect(Object.keys(json).slice(-2)).toEqual(["rule", "values"]);
  });

  it("a copy or a clone has none", () => {
    const [d] = found(SRC, CODE);
    expect(diagnosticValues(d!)).toBeDefined();
    expect(diagnosticValues({ ...d! })).toBeUndefined();
    expect(diagnosticValues(structuredClone(d!))).toBeUndefined();
  });

  it("lintReport carries them, and a code action does when its caller asks", () => {
    const row = lintReport(SRC).diagnostics.find((d) => d.code === CODE)!;
    expect(row.values).toMatchObject({ measured_mm: 300, limit_mm: 400, residual_mm: 100 });
    const fixable = { ...found(SRC, CODE)[0]! };
    const range = { start: 0, end: SRC.length };
    const fix = {
      title: "t",
      applicability: "maybe-incorrect",
      edits: [{ span: fixable.span!, newText: "" }],
    } as const;
    const d = { ...fixable, fixes: [fix] } as unknown as Diagnostic;
    const values = { subject: { kind: "furniture", id: "pan", authored: true } };
    expect(codeActions(SRC, range, [d])[0]!.diagnostic).not.toHaveProperty("values");
    expect(codeActions(SRC, range, [d], { values: () => values })[0]!.diagnostic.values).toEqual(values);
  });
});

suite("no site raises a declaring code without its figures", () => {
  /** The object literals in `file` whose `code` is one that declares fields, and whether each is handed to `citeValues`. */
  function sites(name: string, text: string): { at: string; cited: boolean }[] {
    const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
    const out: { at: string; cited: boolean }[] = [];
    const called = (n: ts.Node): n is ts.CallExpression =>
      ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "citeValues";
    /** The node is an argument of the call, or the variable it is given to is, in the same block or one inside it. */
    const cited = (n: ts.Node): boolean => {
      for (let up = n; up.parent; up = up.parent) {
        if (called(up.parent) && up.parent.arguments[0] === up) return true;
        if (ts.isVariableDeclaration(up.parent) && ts.isIdentifier(up.parent.name)) {
          const own = up.parent.name.text;
          let hit = false;
          const look = (x: ts.Node): void => {
            const arg = called(x) ? x.arguments[0] : undefined;
            if (arg && ts.isIdentifier(arg) && arg.text === own) hit = true;
            ts.forEachChild(x, look);
          };
          look(up.parent.parent.parent.parent);
          return hit;
        }
      }
      return false;
    };
    const walk = (n: ts.Node): void => {
      if (ts.isShorthandPropertyAssignment(n) && n.name.text === "code") {
        const line = file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1;
        out.push({ at: `${name}:${line} (not a literal)`, cited: false });
      }
      if (ts.isPropertyAssignment(n) && n.name.getText(file) === "code") {
        const line = file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1;
        const code = ts.isAsExpression(n.initializer) ? n.initializer.expression : n.initializer;
        // A code that is not written out could be any code, so it may not be one here.
        if (!ts.isStringLiteral(code)) out.push({ at: `${name}:${line} (not a literal)`, cited: false });
        else if (SENTENCES[code.text]) out.push({ at: `${name}:${line} ${code.text}`, cited: cited(n) });
      }
      ts.forEachChild(n, walk);
    };
    walk(file);
    return out;
  }

  it("in every rule, whether or not a plan here reaches it", () => {
    const dir = "src/lint/rules";
    const all = readdirSync(dir).flatMap((f) => sites(f, readFileSync(`${dir}/${f}`, "utf8")));
    expect(all.filter((s) => !s.cited).map((s) => s.at)).toEqual([]);
    // Every declaring code is raised at a site this read.
    for (const code of CODES)
      expect(
        all.some((s) => s.at.endsWith(code)),
        code,
      ).toBe(true);
  });

  it("the reader sees a site without them, in a spread and after a cited one", () => {
    const one = `{ severity: "warning", code: "W_WC_SIDE_CLEARANCE", message: "" }`;
    const read = (text: string) => sites("x.ts", text).map((s) => s.cited);
    expect(read(`function f() { const a: D = ${one}; out.push(citeValues(a, v)); out.push(${one}); }`)).toEqual([
      true,
      false,
    ]);
    expect(read(`out.push({ ...(x ? { code: "W_FURN_CLEAR_FRONT" } : { code: "W_FURN_CLEAR_SIDES" }) });`)).toEqual([
      false,
      false,
    ]);
    expect(read(`out.push(citeValues(cite(r, "k", ${one}), v));`)).toEqual([true]);
    expect(read(`function f() { { const a = ${one}; out.push(a); } { const a = ${one}; citeValues(a, v); } }`)).toEqual(
      [false, true],
    );
    expect(read(`out.push({ code: CODE });`)).toEqual([false]);
    expect(read(`out.push({ severity, code, message });`)).toEqual([false]);
  });
});
