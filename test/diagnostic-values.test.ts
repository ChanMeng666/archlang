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

type Figures = Omit<DiagnosticReadingJson, "other">;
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
    const readings = [0, 1].map((i) => ({
      measured_mm: Number(has[i + 1]),
      ...(both ? { limit_mm: Number(both[i + 1]) } : {}),
    }));
    // The lesser figure decides when the shorter side misses it, and the greater otherwise.
    const lesser = readings[0]!.measured_mm < (readings[0]!.limit_mm ?? 0);
    return { ...readings[lesser ? 0 : 1], readings };
  },
  W_FURN_CLEARANCE: clear,
  W_FURN_CLEAR_FRONT: clear,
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
    k === "readings" ? "list" : k === "readings_omitted" ? "count" : k.endsWith("_mm") ? "mm" : "element";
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

  it("a ruleset with one landing figure: the other side's reading has no limit", () => {
    const src = wrapped("W_HOB_NO_LANDING");
    const [d] = lint(src, { ruleset: { hobLandingLongMm: null } }).filter((x) => x.code === "W_HOB_NO_LANDING");
    const v = diagnosticValues(d!)!;
    expect(v.readings!.map((r) => "limit_mm" in r)).toEqual([true, false]);
    expect(d!.message).toContain(`${v.limit_mm} mm`);
    expect(v.measured_mm).toBe(v.readings![0]!.measured_mm);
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
