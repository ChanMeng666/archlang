/** malformed Plan JSON. */

import Ajv2020 from "ajv/dist/2020.js";
import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import {
  compile,
  describe as describePlan,
  PLAN_JSON_SCHEMA,
  planFromJson,
  planJsonToArch,
  planToJson,
} from "../src/index.js";
import {
  MUTATION_KINDS,
  type MutationKind,
  applyMutations,
  mutationsArb,
  protoSnapshot,
} from "./helpers/json-mutate.js";
import { CANNOT_ROUND_TRIP } from "./tables/plan-json-gaps.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { fuzzOptions, runs as scaledRuns } from "./setup/fast-check.js";

/**
 * Malformed Plan JSON never throws (EH1.10, T-F3 / S-FZ-5).
 *
 * Start from `planToJson(<example>)` for EVERY shipped example and apply 1-3 seeded mutations
 * (`test/helpers/json-mutate.ts`: drop a key, wrong type, NaN / +-Infinity / +-1e12 / -0 / 1e-9, empty
 * array, extra key, `__proto__` / `constructor` / `prototype` keys, swap siblings, duplicate an
 * element, empty a string). Laws: (a) `planFromJson` never throws; (b) every diagnostic code is
 * catalogued, and the result is either a plan whose emitted `.arch` compiles with NO `E_PARSE`
 * (a semantic error, catalogued, may stand), or >= 1 `E_JSON_*` error that names a JSON path;
 * (c) no prototype gains an own key; (d) unmutated, every example outside `CANNOT_ROUND_TRIP`
 * round-trips to the same SVG. Since EH1.15 no throw and no `E_PARSE` is absorbed: the three
 * defects EH1.10 pinned (a non-string furniture label or title field threw; an identifier field
 * emitted unparsable source) are fixed in `planFromJson`'s validator.
 *
 * And (e), EH1.15: a hostile string (quotes, backslashes, newlines, CR, NUL, braces, `#`) in any
 * string field is either refused with a pathed diagnostic or written as a literal that parses
 * with no `E_PARSE` and reads back as the same string; in an identifier field it is refused or
 * emitted as exactly the word it is.
 */

const SEED = 20261109;
const NUM_RUNS = 400;
const EXAMPLES = exampleNames().sort();
const docs = EXAMPLES.flatMap((file) => {
  const src = readFileSync(`examples/${file}`, "utf8");
  const r = planToJson(src);
  const json = r.json ?? r.pages?.[0];
  return json ? [{ name: file, src, json, single: r.json !== undefined }] : [];
});

/** An E_JSON message names its path: `plan JSON /rooms/0/width: ...` (the root path is empty). */
const PATHED = /^plan JSON (?:\/[^\s:/]*)*:/;

/** Law (e): one string placed in one field of a small, valid plan. */
const STRING_SEED = 20261110;
const STRING_RUNS = 400;
const stringBase = (): any => ({
  version: 1,
  plan: "P",
  units: "mm",
  rooms: [{ id: "r1", x: 0, y: 0, width: 4000, height: 3000, label: "Room" }],
  walls: [
    {
      id: "w1",
      category: "exterior",
      thickness: 200,
      points: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
        { x: 4000, y: 3000 },
        { x: 0, y: 3000 },
      ],
      closed: true,
    },
  ],
  openings: [{ kind: "door", id: "d1", on: { wall: "w1", at: "50%" }, width: 900 }],
  furniture: [
    {
      category: "bed",
      id: "f1",
      x: 500,
      y: 500,
      width: 1600,
      height: 2000,
      label: "Bed",
    },
  ],
  dims: [{ from: { x: 0, y: 0 }, to: { x: 4000, y: 0 }, text: "4 m" }],
  title: {
    project: "Pr",
    drawn_by: "Me",
    date: "2026",
    number: "A-1",
    revision: "B",
  },
});
const back = (source: string): any => planToJson(source).json;
/** Every string field of the base plan: a LITERAL (printed by `q`) reads back as the same text; a
 *  WORD (printed bare where the grammar reads one identifier) reads back as the same word. */
const STRING_FIELDS: Array<{
  name: string;
  kind: "literal" | "word" | "position";
  set: (doc: any, s: string) => void;
  /** Absent for a position, which reads back as the coordinate it resolves to, not its text. */
  read?: (source: string) => unknown;
}> = [
  {
    name: "plan",
    kind: "literal",
    set: (d, s) => (d.plan = s),
    read: (src) => back(src).plan,
  },
  ...(["project", "drawn_by", "date", "number", "revision"] as const).map((k) => ({
    name: `title.${k}`,
    kind: "literal" as const,
    set: (d: any, s: string) => (d.title[k] = s),
    read: (src: string) => back(src).title?.[k],
  })),
  {
    name: "rooms/0/label",
    kind: "literal",
    set: (d, s) => (d.rooms[0].label = s),
    read: (src) => describePlan(src).rooms[0]?.label,
  },
  {
    name: "furniture/0/label",
    kind: "literal",
    set: (d, s) => (d.furniture[0].label = s),
    read: (src) => describePlan(src).furniture[0]?.label,
  },
  {
    name: "dims/0/text",
    kind: "literal",
    set: (d, s) => (d.dims[0].text = s),
    read: (src) => back(src).dims?.[0]?.text,
  },
  {
    name: "rooms/0/id",
    kind: "word",
    set: (d, s) => (d.rooms[0].id = s),
    read: (src) => describePlan(src).rooms[0]?.id,
  },
  {
    name: "furniture/0/category",
    kind: "word",
    set: (d, s) => (d.furniture[0].category = s),
    read: (src) => describePlan(src).furniture[0]?.category,
  },
  {
    name: "furniture/0/id",
    kind: "word",
    set: (d, s) => (d.furniture[0].id = s),
    read: (src) => describePlan(src).furniture[0]?.id,
  },
  {
    // The door stands `on` the wall by id, so a renamed wall renames that reference too, or the
    // plan carries `E_ATTACH_WALL_REF` and `planToJson` returns no walls to read (EH1.20, defect 2).
    // An empty id is no id at all, so the door keeps naming `w1` and the read is skipped below.
    name: "walls/0/id",
    kind: "word",
    set: (d, s) => {
      d.walls[0].id = s;
      if (s !== "") d.openings[0].on.wall = s;
    },
    read: (src) => back(src)?.walls?.[0]?.id,
  },
  {
    name: "walls/0/category",
    kind: "word",
    set: (d, s) => (d.walls[0].category = s),
    read: (src) => back(src).walls[0]?.category,
  },
  {
    name: "openings/0/id",
    kind: "word",
    set: (d, s) => (d.openings[0].id = s),
    read: (src) => back(src).openings[0]?.id,
  },
  {
    name: "openings/0/on/at",
    kind: "position",
    set: (d, s) => (d.openings[0].on.at = s),
  },
];
/** Strings dense in the characters that end a literal or a word, mixed with ordinary ones. */
const hostileString = fc.string({
  unit: fc.oneof(
    fc.constantFrom('"', "\\", "\n", "\r", "\0", "}", "{", "#", " ", "\t", "=", ".", "-", "%", "1"),
    fc.constantFrom("a", "b", "Z", "_"),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }),
  ),
  maxLength: 12,
});

describe("malformed Plan JSON", () => {
  it("projects the whole corpus, multi-storey examples included", () => {
    expect(docs.length).toBeGreaterThanOrEqual(30);
    expect(docs.some((d) => /^\s*level\b/m.test(d.src))).toBe(true);
  });

  const histogram = new Map<MutationKind, number>();

  /** The laws over one document; returns a failure string or undefined. */
  function check(doc: unknown): string | undefined {
    const before = protoSnapshot();
    let r: ReturnType<typeof planFromJson>;
    try {
      r = planFromJson(doc);
    } catch (e) {
      return `planFromJson threw: ${(e as Error)?.stack ?? e}`;
    }
    if (protoSnapshot() !== before) return "a prototype gained an own key";
    const uncatalogued = r.diagnostics.filter((d) => !d.code || !(d.code in ERROR_CATALOG));
    if (uncatalogued.length > 0) return `uncatalogued diagnostic: ${JSON.stringify(uncatalogued[0])}`;
    const jsonErrors = r.diagnostics.filter((d) => d.severity === "error" && d.code?.startsWith("E_JSON"));
    if (jsonErrors.length > 0) {
      const unpathed = jsonErrors.filter((d) => !PATHED.test(d.message));
      if (unpathed.length > 0) return `E_JSON diagnostic without a path: ${unpathed[0]?.code} ${unpathed[0]?.message}`;
      return undefined;
    }
    if (r.source === undefined) return `no source and no E_JSON error: ${JSON.stringify(r.diagnostics.slice(0, 2))}`;
    try {
      // A mutated plan may be semantically invalid (a furniture item with no size, a dangling room
      // reference): the compiler says so with a catalogued diagnostic. What planFromJson must never do
      // is emit text the parser cannot read, so a syntax-level error on the emitted source is a defect.
      const cd = compile(r.source).diagnostics;
      const bad = cd.filter((d) => !d.code || !(d.code in ERROR_CATALOG) || d.code === "E_PARSE");
      if (bad.length > 0) return `emitted source: ${bad[0]?.code} ${bad[0]?.message}\n${r.source.slice(0, 400)}`;
    } catch (e) {
      return `compile threw on the emitted source: ${(e as Error)?.stack ?? e}`;
    }
    if (protoSnapshot() !== before) return "a prototype gained an own key (compile)";
    return undefined;
  }

  it(`laws (a)-(c) hold under 1-3 mutations (seed ${SEED}, ${NUM_RUNS} runs)`, fuzzOptions(60_000), async () => {
    let runs = 0;
    let changed = 0;
    await fc.assert(
      fc.asyncProperty(fc.nat(docs.length - 1), mutationsArb(1, 3), async (di, ms) => {
        await yieldToEventLoop();
        const doc = docs[di]!;
        const { value, applied, kinds } = applyMutations(doc.json, ms);
        runs++;
        if (!isDeepStrictEqual(value, doc.json)) changed++;
        for (const k of kinds) histogram.set(k, (histogram.get(k) ?? 0) + 1);
        const bad = check(value);
        if (bad) throw new Error(`${doc.name}: ${applied.join("; ")}\n${bad}`);
      }),
      { seed: SEED, numRuns: scaledRuns(NUM_RUNS) },
    );
    console.info(`plan-json-malformed mutation histogram: ${JSON.stringify(Object.fromEntries(histogram))}`);
    console.info(`plan-json-malformed documents changed: ${changed}/${runs}`);
    expect(changed / runs).toBeGreaterThanOrEqual(0.9);
    expect(histogram.size).toBe(MUTATION_KINDS.length);
  });

  it("EH1.15 (was EH1.10 defect 1): a non-string furniture label returns a pathed E_JSON_SCHEMA, not a throw", () => {
    const j: any = JSON.parse(JSON.stringify(docs.find((d) => (d.json as any).furniture?.length)?.json));
    j.furniture[0].label = 7;
    const r = planFromJson(j);
    const d = r.diagnostics.find((x) => x.code === "E_JSON_SCHEMA");
    expect(d?.message).toMatch(/^plan JSON \/furniture\/0\/label:/);
  });

  it("EH1.15 (was EH1.10 defect 2): a non-string title field returns a pathed E_JSON_SCHEMA, not a throw", () => {
    const j: any = JSON.parse(JSON.stringify(docs.find((d) => (d.json as any).title)?.json));
    j.title.date = { a: 1 };
    const r = planFromJson(j);
    const d = r.diagnostics.find((x) => x.code === "E_JSON_SCHEMA");
    expect(d?.message).toMatch(/^plan JSON \/title\/date:/);
  });

  it("EH1.15 (was EH1.10 defect 3): an empty furniture category is refused with a pathed E_JSON_SCHEMA, not emitted as unparsable source", () => {
    const j: any = JSON.parse(JSON.stringify(docs.find((d) => (d.json as any).furniture?.length)?.json));
    j.furniture[0].category = "";
    const r = planFromJson(j);
    expect(r.diagnostics.some((x) => x.code === "E_PARSE")).toBe(false);
    expect(r.diagnostics.find((x) => x.code === "E_JSON_SCHEMA")?.message).toMatch(
      /^plan JSON \/furniture\/0\/category:/,
    );
  });

  it("EH1.15 (was EH1.10 defect 3b): a numeric opening id is refused with a pathed E_JSON_SCHEMA, not emitted as unparsable source", () => {
    const j: any = JSON.parse(JSON.stringify(docs.find((d) => (d.json as any).openings?.length)?.json));
    j.openings[0].id = 1000;
    const r = planFromJson(j);
    expect(r.diagnostics.some((x) => x.code === "E_PARSE")).toBe(false);
    expect(r.diagnostics.find((x) => x.code === "E_JSON_SCHEMA")?.message).toMatch(/^plan JSON \/openings\/0\/id:/);
  });

  it("EH1.20 defect 1: a negative furniture width is refused with a pathed E_JSON_SCHEMA, not emitted as `size -1000000000000x400`", () => {
    // The nightly's counterexample (FC_SCALE=10, seed 20261109): [0,[{"kind":"special-number","pick":96862,"aux":13}]].
    const doc = docs.find((d) => d.name === "accessible.arch")!;
    const { value, applied } = applyMutations(doc.json, [{ kind: "special-number", pick: 96862, aux: 13 } as any]);
    expect(applied).toEqual(["special-number -1000000000000 @ /furniture/1/width"]);
    expect(check(value)).toBeUndefined();
    const r = planFromJson(value);
    expect(r.source).toBeUndefined();
    expect(r.diagnostics.map((d) => [d.code, d.message.split(":")[0]])).toEqual([
      ["E_JSON_SCHEMA", "plan JSON /furniture/1/width"],
    ]);
    // Every magnitude the emitter prints is held the same way; `-0` prints `0` and is the compiler's to refuse.
    for (const [set, path] of [
      [(d: any) => (d.rooms[0].width = -1), "/rooms/0/width"],
      [(d: any) => (d.rooms[0].height = -1), "/rooms/0/height"],
      [(d: any) => (d.walls[0].thickness = -1), "/walls/0/thickness"],
      [(d: any) => (d.openings[0].width = -1), "/openings/0/width"],
      [(d: any) => (d.furniture[0].height = -1), "/furniture/0/height"],
      [(d: any) => (d.columns = [{ x: 0, y: 0, width: -1, height: 300 }]), "/columns/0/width"],
      [(d: any) => (d.north = { deg: -30 }), "/north/deg"],
    ] as const) {
      const d = stringBase();
      set(d);
      expect(
        planFromJson(d).diagnostics.map((x) => [x.code, x.message.split(":")[0]]),
        path,
      ).toEqual([["E_JSON_SCHEMA", `plan JSON ${path}`]]);
    }
    const zero = stringBase();
    zero.furniture[0].width = -0;
    const z = planFromJson(zero);
    expect(z.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(z.source).toContain("size 0x2000");
    expect(compile(z.source!).diagnostics.filter((d) => d.code === "E_PARSE")).toEqual([]);
  });

  it('EH1.20 defect 2: a wall renamed "a" (and the door on it) round-trips its id', () => {
    const field = STRING_FIELDS.find((f) => f.name === "walls/0/id")!;
    const doc = stringBase();
    field.set(doc, "a");
    expect(doc.openings[0].on.wall).toBe("a");
    const r = planFromJson(doc);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(r.source!).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(field.read!(r.source!)).toBe("a");
  });

  it("EH1.24: a dotted declared id is refused with a pathed E_JSON_SCHEMA, not the parser's E_DOTTED_DECL", () => {
    // Found behind defect 2 at FC_SCALE=10: `furniture/0/id = "a.A"`. A dotted id is a flattened
    // `place` row's; the parser refuses it on purpose, so the validator refuses it first.
    const doc = stringBase();
    doc.furniture[0].id = "a.A";
    const r = planFromJson(doc);
    const errors = r.diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
    expect(errors[0]?.message).toMatch(/^plan JSON \/furniture\/0\/id: /);
    expect(r.source).toBeUndefined();

    // A reflected dotted piece keeps its more specific door's code, and only that one.
    const mirrored = stringBase();
    mirrored.furniture[0].id = "a.A";
    mirrored.furniture[0].mirror = true;
    const m = planFromJson(mirrored).diagnostics.filter((d) => d.severity === "error");
    expect(m.map((d) => d.code)).toEqual(["E_JSON_MIRROR"]);
  });

  it(
    `law (e): a hostile string in any string field is refused or round-trips (seed ${STRING_SEED}, ${STRING_RUNS} runs)`,
    fuzzOptions(30_000),
    () => {
      const tally = { refused: 0, literal: 0, word: 0, position: 0 };
      fc.assert(
        fc.property(fc.constantFrom(...STRING_FIELDS), hostileString, (field, s) => {
          const doc = stringBase();
          field.set(doc, s);
          const where = `${field.name} = ${JSON.stringify(s)}`;
          let r: ReturnType<typeof planFromJson>;
          try {
            r = planFromJson(doc);
          } catch (e) {
            throw new Error(`${where}: planFromJson threw: ${(e as Error)?.stack ?? e}`);
          }
          const errors = r.diagnostics.filter((d) => d.severity === "error");
          if (errors.length > 0) {
            // Refused: only pathed E_JSON_* errors, never a parse error on generated text.
            for (const d of errors)
              expect(d.code?.startsWith("E_JSON") && PATHED.test(d.message), `${where}: ${d.code} ${d.message}`).toBe(
                true,
              );
            tally.refused++;
            return;
          }
          const source = r.source!;
          const parseErrors = compile(source).diagnostics.filter((d) => d.code === "E_PARSE");
          expect(parseErrors, `${where}\n${source}`).toEqual([]);
          // An empty `id` is documented as no id at all (an automatic one takes its place).
          if (field.read && !(field.kind === "word" && s === ""))
            expect(field.read(source), `${where}\n${source}`).toBe(s);
          tally[field.kind]++;
        }),
        { seed: STRING_SEED, numRuns: scaledRuns(STRING_RUNS) },
      );
      console.info(`plan-json-malformed law (e): ${JSON.stringify(tally)}`);
      // Every half ran: hostile strings were refused, and literals, words and positions were each
      // written and read back.
      expect(tally.refused).toBeGreaterThan(0);
      expect(tally.literal).toBeGreaterThan(0);
      expect(tally.word).toBeGreaterThan(0);
      expect(tally.position).toBeGreaterThan(0);
    },
  );

  it("law (e) by example: a string that tries to leave its literal or its word stays put", () => {
    const inject = 'x" } room id=evil at (0,0) size 1x1 label "y\n# z \\';
    for (const field of STRING_FIELDS) {
      const doc = stringBase();
      field.set(doc, inject);
      const r = planFromJson(doc);
      const errors = r.diagnostics.filter((d) => d.severity === "error");
      if (field.kind === "literal" && field.read) {
        expect(errors, field.name).toEqual([]);
        expect(field.read(r.source!), field.name).toBe(inject);
        expect(
          describePlan(r.source!).rooms.map((x) => x.id),
          field.name,
        ).toEqual(["r1"]);
      } else {
        // One refusal at the field's own path, first; a renamed wall is refused again where the
        // door names it (`/openings/0/on/wall`).
        expect([...new Set(errors.map((d) => d.code))], field.name).toEqual(["E_JSON_SCHEMA"]);
        expect(errors[0]!.message.startsWith(`plan JSON /${field.name}:`), field.name).toBe(true);
        for (const d of errors) expect(d.message, field.name).toMatch(PATHED);
      }
    }
  });

  it("EH1.15: a tiny number is printed without an exponent; a bad `north`, `grid` or `on` is a pathed refusal", () => {
    const tiny = stringBase();
    tiny.furniture[0].x = 1e-9;
    const r = planFromJson(tiny);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.source).toContain("at (0.000000001,500)");
    expect(compile(r.source!).diagnostics.filter((d) => d.code === "E_PARSE")).toEqual([]);
    for (const [key, value, path] of [
      ["north", 5, "/north"],
      ["north", { deg: "x" }, "/north"],
      ["grid", Number.NaN, "/grid"],
    ] as const) {
      const doc = stringBase();
      doc[key] = value;
      expect(
        planFromJson(doc).diagnostics.map((d) => d.message.split(":")[0]),
        String(value),
      ).toEqual([`plan JSON ${path}`]);
    }
    const on = stringBase();
    on.openings[0].on = { wall: 7, at: "50% width 1" };
    expect(planFromJson(on).diagnostics.map((d) => d.message.split(":")[0])).toEqual([
      "plan JSON /openings/0/on/wall",
      "plan JSON /openings/0/on/at",
      "plan JSON /openings/0", // and so it has no placement
    ]);
  });

  it("EH1.15: 64 KiB of empty rooms returns at most 500 validation diagnostics and one E_DIAGNOSTIC_LIMIT", () => {
    const rows = Math.floor((64 * 1024 - '{"rooms":[]}'.length + 1) / 3);
    const text = `{"rooms":[${Array.from({ length: rows }, () => "{}").join(",")}]}`;
    expect(text.length).toBeLessThanOrEqual(64 * 1024);
    const r = planFromJson(JSON.parse(text));
    console.info(`plan-json-malformed cap probe: ${rows} rows, ${r.diagnostics.length} diagnostics`);
    expect(r.diagnostics.length).toBeLessThanOrEqual(501);
    expect(r.diagnostics.at(-1)?.code).toBe("E_DIAGNOSTIC_LIMIT");
    expect(r.diagnostics.at(-1)?.severity).toBe("error");
    const ordinary = r.diagnostics.slice(0, -1);
    expect(ordinary.length).toBe(500);
    expect(ordinary.every((d) => d.code === "E_JSON_SCHEMA" && PATHED.test(d.message))).toBe(true);
    // Below the cap nothing changes: the same document cut to 10 rows reports every field, no marker.
    const small = planFromJson({ rooms: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}] }).diagnostics;
    expect(small.some((d) => d.code === "E_DIAGNOSTIC_LIMIT")).toBe(false);
    expect(small.length).toBe(40);
  });

  it("hostile roots: non-objects and empty containers", () => {
    for (const v of [undefined, null, 0, Number.NaN, "x", true, [], {}, [{}], { rooms: null }, { rooms: {} }]) {
      expect(check(v), String(JSON.stringify(v))).toBeUndefined();
    }
  });

  it("law (d): every example outside CANNOT_ROUND_TRIP round-trips exactly", () => {
    const roundTrippers = docs.filter((d) => d.single && !(d.name in CANNOT_ROUND_TRIP));
    expect(roundTrippers.length).toBeGreaterThanOrEqual(4);
    for (const { name, src, json } of roundTrippers) {
      const r = planFromJson(json);
      expect(
        r.diagnostics.filter((d) => d.severity === "error"),
        name,
      ).toEqual([]);
      expect(compile(r.source ?? "").svg, name).toBe(compile(src).svg);
    }
  });
});

describe("Plan JSON fields read before emission", () => {
  const valid = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
  const empty = { plan: "p", rooms: [], walls: [], furniture: [], openings: [] };
  const points = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 3000 },
  ];
  const bed = { category: "bed", x: 200, y: 200 };
  const piece = (fields: object) => ({ ...empty, furniture: [{ ...bed, ...fields }] });
  const opening = (fields: object) => ({
    ...empty,
    walls: [{ points }],
    openings: [{ x: 2000, y: 0, width: 900, ...fields }],
  });
  const readerRefusal = (doc: unknown, ...paths: string[]) => {
    const { source, diagnostics } = planJsonToArch(doc);
    expect(source).toBeUndefined();
    expect(diagnostics.map((d) => [d.code, d.message.split(":")[0]])).toEqual(
      paths.map((path) => ["E_JSON_SCHEMA", `plan JSON ${path}`]),
    );
  };
  const refused = (doc: unknown, ...paths: string[]) => {
    expect(valid(doc)).toBe(false);
    readerRefusal(doc, ...paths);
  };
  const read = (doc: unknown, schemaAccepts = true): string => {
    expect(valid(doc)).toBe(schemaAccepts);
    const { source, diagnostics } = planFromJson(doc);
    expect(diagnostics).toEqual([]);
    expect(source).toBeDefined();
    return source!;
  };

  // Removing precisely the named fields is the proposed repair. Compare real drawings, including the host.
  const ignored = (doc: unknown, fixed: unknown, paths: string[], schemaAccepts = true) => {
    expect(valid(doc)).toBe(schemaAccepts);
    const { source, diagnostics } = planFromJson(doc);
    expect(diagnostics.map((d) => [d.code, d.severity, d.message.split(":")[0]])).toEqual(
      paths.map((path) => ["W_JSON_IGNORED_FIELD", "warning", `plan JSON ${path}`]),
    );
    for (const d of diagnostics) {
      expect(d.message).toContain("ignored");
      expect(d.message).toMatch(/[Rr]emove/);
    }
    const drawn = compile(source!);
    expect(drawn.errors).toEqual([]);
    expect(drawn.svg).toContain("<svg");
    expect(drawn.svg).toBe(compile(read(fixed)).svg);
    return drawn;
  };

  const wall = (flags: object) => ({ ...empty, walls: [{ points, ...flags }] });
  const unplaced = { x: undefined, y: undefined };
  const inRoom = (flags: object) => ({
    ...empty,
    rooms: [{ id: "r", x: 0, y: 0, width: 4000, height: 3000 }],
    furniture: [{ ...bed, room: "r", ...flags }],
  });
  it("treats null options as absent, retaining required fields, unknown keys and the input object", () => {
    for (const [doc, clean] of [
      [wall({ closed: null, category: null }), wall({})],
      [inRoom({ centered: null, rotate: null, mirror: null, width: null, height: null }), inRoom({})],
      [opening({ kind: "door", door_kind: null, slide: null, open: null }), opening({ kind: "door" })],
      [opening({ kind: "window", window_kind: null, hinge: null }), opening({ kind: "window" })],
    ] as const) {
      const before = JSON.stringify(doc);
      expect(read(doc, false)).toBe(read(clean));
      expect(JSON.stringify(doc)).toBe(before);
    }
    refused(opening({ kind: "window", width: null }), "/openings/0/width");
    const extra = piece({ colour: null });
    expect(valid(extra)).toBe(false);
    expect(planFromJson(extra).diagnostics.map((d) => d.code)).toEqual(["W_JSON_UNKNOWN_KEY"]);
  });

  it.each([0, "true", "false"])("refuses %j even with usable coordinates", (value) => {
    refused(wall({ closed: value }), "/walls/0/closed");
    refused(inRoom({ centered: value }), "/furniture/0/centered");
  });

  it("closes a wall or centres a bed only for a true flag", () => {
    for (const flag of [undefined, false, true]) {
      const w = read(wall(flag === undefined ? {} : { closed: flag }));
      const placed = inRoom(flag === undefined ? {} : { centered: flag });
      // Centred, the bed leaves its (200,200), and that is said.
      if (flag) ignored(placed, inRoom({ centered: true, ...unplaced }), ["/furniture/0/x"]);
      const f = flag ? planFromJson(placed).source! : read(placed);
      expect(w).toContain(flag ? "(4000,3000) close }" : "(4000,3000) }");
      expect(f).toContain(flag ? "bed in r centered" : "bed at (200,200) in r");
      expect(compile(w).errors).toEqual([]);
      expect(compile(f).errors).toEqual([]);
    }
  });

  it("warns on the single dimension it ignores and draws the catalogue size", () => {
    for (const width of [1234, 1500]) {
      const bed = ignored(piece({ width }), piece({}), ["/furniture/0/width"]);
      expect(bed.scene?.bounds).toMatchObject({ minX: 200, maxX: 1700 });
    }
    ignored(piece({ height: 1234 }), piece({}), ["/furniture/0/height"]);
    refused(piece({ width: "1234" }), "/furniture/0/width");
    const pair = read(piece({ width: 1234, height: 2000 }));
    expect(pair).toContain("size 1234x2000");
    expect(compile(pair).scene?.bounds).toMatchObject({ minX: 200, maxX: 1434 });
    const omitted = read(piece({}));
    expect(omitted).not.toContain(" size ");
    expect(compile(omitted).scene?.bounds).toMatchObject({ minX: 200, maxX: 1700 });
  });

  it.each(["window", "opening"])("draws a %s with warnings for unused door clauses", (kind) => {
    const fixed = opening({ kind });
    const clauses = { door_kind: "sliding", slide: "left", open: 0 };
    for (const [key, value] of Object.entries(clauses)) {
      ignored(opening({ kind, [key]: value }), fixed, [`/openings/0/${key}`]);
      refused(opening({ kind, [key]: false }), `/openings/0/${key}`);
    }
    ignored(opening({ kind, ...clauses }), fixed, ["/openings/0/door_kind", "/openings/0/slide", "/openings/0/open"]);
    refused(opening({ kind, slide: "sideways" }), "/openings/0/slide");
  });

  it("names unused leaf and hatch options without suppressing used ones", () => {
    const leaf = { hinge: "left", swing: "out" };
    ignored(opening({ kind: "opening", ...leaf }), opening({ kind: "opening" }), [
      "/openings/0/hinge",
      "/openings/0/swing",
    ]);
    ignored(opening({ kind: "window", swing: "in" }), opening({ kind: "window" }), ["/openings/0/swing"]);
    expect(read(opening({ kind: "door", ...leaf }))).toContain("hinge left swing out");
    refused(opening({ kind: "opening", hinge: false }), "/openings/0/hinge");
    const hatch = { material_scale: 2, material_angle: 30 };
    for (const material of [undefined, "poche"])
      ignored(wall({ material, ...hatch }), wall({ material }), ["/walls/0/material_scale", "/walls/0/material_angle"]);
    expect(read(wall({ material: "brick", ...hatch }))).toContain("material brick scale 2 angle 30");
    refused(wall({ material_scale: "2" }), "/walls/0/material_scale");
  });

  it("distinguishes a competing placement from a resolved footprint", () => {
    const anchor = { anchor: "top-left", flush: true, inset: 0 };
    const unused = ["/furniture/0/anchor", "/furniture/0/flush", "/furniture/0/inset"];
    ignored(piece(anchor), piece({}), unused);
    ignored(inRoom({ centered: true, ...anchor }), inRoom({ centered: true, ...unplaced }), [
      ...unused,
      "/furniture/0/x",
    ]);
    ignored(inRoom(anchor), inRoom({ ...anchor, ...unplaced }), ["/furniture/0/x"]);
    expect(planFromJson(inRoom(anchor)).source).toContain("in r anchor top-left flush inset 0");
    ignored(piece({ centered: true, segment: 1, side: "left", offset: 0 }), piece({}), [
      "/furniture/0/centered",
      "/furniture/0/segment",
      "/furniture/0/side",
      "/furniture/0/offset",
    ]);
    const edge = { against_edge: "r.right", offset: 1500 };
    ignored(inRoom({ ...edge, against_wall: "w", segment_select: "north" }), inRoom({ ...edge, ...unplaced }), [
      "/furniture/0/against_wall",
      "/furniture/0/segment_select",
      "/furniture/0/x",
    ]);
    ignored(inRoom({ ...edge, room: "other" }), inRoom({ ...edge, ...unplaced }), [
      "/furniture/0/room",
      "/furniture/0/x",
    ]);
    read(piece({ centered: false, flush: false }));
    ignored(inRoom({ centered: true, y: undefined }), inRoom({ centered: true, x: undefined, y: undefined }), [
      "/furniture/0/x",
    ]);
    ignored({ ...piece({}), grid: -1 }, piece({}), ["/grid"]);
    read({ ...piece({}), grid: 0 });
  });

  it.each(["rooms", "outdoor"])("recognises a polygon's complete exported bounds in %s", (key) => {
    const row = { polygon: points, ...(key === "outdoor" ? { kind: "patio" } : {}) };
    const doc = (extra: object) => ({ ...empty, [key]: [{ ...row, ...extra }] });
    const bounds = { x: 0, y: 0, width: 4000, height: 3000 };
    read(doc(bounds));
    for (const [field, n] of Object.entries(bounds)) ignored(doc({ [field]: n }), doc({}), [`/${key}/0/${field}`]);
  });

  it("warns only for the changed fields of an exported L-shaped room's extent", () => {
    const src = 'plan "L" { room id=r polygon (0,0) (4000,0) (4000,1000) (2000,1000) (2000,3000) (0,3000) }';
    const json = planToJson(src).json!;
    const room = json.rooms[0]!;
    expect(room).toMatchObject({ x: 0, y: 0, width: 4000, height: 3000 });
    const doc = (extra: object) => ({ ...json, rooms: [{ ...room, ...extra }] });
    for (const key of ["x", "y", "width", "height"] as const)
      ignored(doc({ [key]: room[key] + 1000 }), json, [`/rooms/0/${key}`]);
    ignored(doc({ x: -1, height: 2999, arcs: Array(6).fill(null) }), json, ["/rooms/0/x", "/rooms/0/height"]);
    read(doc({ width: 4000.0005 }));
    // A curved edge can reach beyond its vertices. The export includes its true extremes.
    const bay = readFileSync("test/floor-unassigned/bay-bungalow-arc-living.arch", "utf8");
    const curved = planToJson(bay).json!;
    const arc = curved.rooms.find((r) => r.arcs?.some(Boolean))!;
    expect(arc).toBeDefined();
    const at = curved.rooms.indexOf(arc);
    const wider = { ...curved, rooms: curved.rooms.map((r) => (r === arc ? { ...r, width: r.width + 1000 } : r)) };
    ignored(wider, curved, [`/rooms/${at}/x`]);
  });

  it("reports conflicting opening attachments and room classifications", () => {
    const door = { kind: "door", width: 900, on: { wall: "w", at: "1000" } };
    const attached = { ...wall({ id: "w" }), openings: [door] };
    read({ ...attached, openings: [{ ...door, wall: "w" }] });
    // The point beside an `on` is compared with where the clause puts it, in one note (RM9.995).
    ignored({ ...attached, openings: [{ ...door, x: 20, y: 30, wall: "other" }] }, attached, [
      "/openings/0/wall",
      "/openings/0/x",
    ]);
    const room = { id: "r", x: 0, y: 0, width: 4000, height: 3000, uses: ["bedroom"] };
    const plan = { ...empty, rooms: [room], walls_from_rooms: { exterior: 200, partition: 100 } };
    const win = { kind: "window", width: 900, relation: { edge: "r.top" }, x: 2000, y: 0 };
    ignored({ ...plan, openings: [{ ...win, on: door.on }] }, { ...plan, openings: [win] }, ["/openings/0/on"]);
    ignored({ ...plan, rooms: [{ ...room, room_type: "Kitchen" }] }, plan, ["/rooms/0/room_type"]);
    read({ ...plan, rooms: [{ ...room, room_type: "MasterRoom" }] });
  });

  it("waits for a valid kind and door_kind before judging the sliding clauses", () => {
    for (const fields of [
      {},
      { kind: "dorr" },
      { kind: "door", door_kind: "slidig" },
      { kind: "window", door_kind: "?" },
    ]) {
      const doc = opening({ ...fields, slide: "left", open: 0 });
      expect(valid(doc)).toBe(false);
      const { source, diagnostics } = planFromJson(doc);
      expect(source).toBeUndefined();
      const key = "door_kind" in fields ? "door_kind" : "kind";
      expect(diagnostics.map((d) => d.message.split(":")[0])).toEqual([`plan JSON /openings/0/${key}`]);
    }
  });

  it("counts repeated fields once per reason and keeps the first path", () => {
    const doc = opening({ kind: "window", open: 0 });
    doc.openings = Array(5000).fill(doc.openings[0]);
    expect(valid(doc)).toBe(true);
    const { source, diagnostics } = planJsonToArch(doc);
    expect(source).toBeDefined();
    expect(diagnostics).toEqual([
      {
        severity: "warning",
        code: "W_JSON_IGNORED_FIELD",
        message: expect.stringMatching(/^plan JSON \/openings\/0\/open: .*4999 more rows/),
      },
    ]);
    expect(JSON.stringify(diagnostics).length).toBeLessThan(300);
  });

  it("bounds echoed values and unknown field names even at 60,000 characters", () => {
    const name = "a".repeat(60_000);
    const body = { rooms: [], furniture: [], openings: [], walls: [] };
    const component = { name, body };
    const instance = { name, component: name, at: { x: 0, y: 0 } };
    const doc = {
      ...opening({ kind: "bad\n" + name }),
      paper: { size: "A4", [name]: 1 },
      components: [component, component],
      instances: [instance, instance],
      furniture: [{ ...bed, mirror: true, id: `a.${name}` }],
    };
    expect(valid(doc)).toBe(false);
    const { diagnostics } = planJsonToArch(doc);
    expect(diagnostics).toHaveLength(5);
    for (const d of diagnostics) {
      expect(d.message).toContain("…");
      expect(d.message).not.toContain("\n");
      expect(d.message.length).toBeLessThan(350);
    }
  });

  it("reserves slide and open for sliding panels and keeps window hinges", () => {
    for (const fields of [{}, { door_kind: "hinged" }, { door_kind: "garage" }, { door_kind: "double" }]) {
      const doc = opening({ kind: "door", ...fields, slide: "left", open: 0 });
      expect(valid(doc)).toBe(true);
      readerRefusal(doc, "/openings/0/slide", "/openings/0/open");
    }
    for (const door_kind of ["sliding", "barn", "bifold", "pocket", "glazed_sliding"]) {
      const src = read(opening({ kind: "door", door_kind, slide: "right", open: 0 }));
      expect(src).toContain("slide right open 0");
      expect(compile(src).errors).toEqual([]);
    }
    for (const window_kind of ["casement", "tilt_turn"]) {
      const src = read(opening({ kind: "window", window_kind, hinge: "left" }));
      expect(src).toContain("hinge left");
      expect(compile(src).errors).toEqual([]);
    }
  });

  it("normalizes quarter-turns as the compiler does and rejects other angles", () => {
    for (const rotate of [45, -91, "90"]) refused(piece({ rotate }), "/furniture/0/rotate");
    for (const [rotate, turn] of [
      [0, 0],
      [90, 90],
      [180, 180],
      [270, 270],
      [360, 0],
      [-90, 270],
      [450, 90],
    ] as const) {
      const src = read(piece({ rotate }), rotate === turn);
      expect(src).toContain(` rotate ${turn}\n`);
      const direct = compile(`plan "p" {\n  units mm\n  furniture bed at (200,200) rotate ${rotate}\n}\n`);
      expect(direct.svg).toContain("<svg");
      expect(compile(src).svg).toBe(direct.svg);
    }
  });

  const tv = { category: "tv_unit", id: "tv", x: 500, y: 3000 };
  const wallBed = (fields: object) => ({
    ...wall({ id: "w" }),
    furniture: [{ ...bed, against_wall: "w", segment: 1, side: "right", ...fields }],
  });
  const edgeBed = (fields: object) => inRoom({ against_edge: "r.right", ...fields });
  const facing = (fields: object) => ({ ...empty, furniture: [{ ...bed, facing: "tv", ...fields }, tv] });
  const size = { width: 1500, height: 2000 };

  // `turn` is what the placement comes to: the bed's head is at the wall, and the wall's right side faces out of
  // the room (270), the edge's into it (90). At a wall or an edge the bed also leaves its (200,200).
  it.each([
    ["against_wall", wallBed, 270, true],
    ["against_edge", edgeBed, 90, true],
    ["facing", facing, 0, false],
  ] as const)("distinguishes resolved turns from unused rotate values in %s", (_placement, doc, turn, leaves) => {
    const at = leaves ? ["/furniture/0/x"] : [];
    const clean = (fields: object) => doc(leaves ? { ...fields, ...unplaced } : fields);
    for (const rotate of [0, 90, 180, 270]) {
      const other = [...at, ...(rotate === turn ? [] : ["/furniture/0/rotate"])];
      // A quarter-turn at a wall un-swaps the footprint, so the size is the other way round.
      const written = leaves && rotate % 180 === 90 ? { width: size.height, height: size.width } : size;
      if (other.length) ignored(doc({ ...size, rotate }), clean(written), other);
      expect(
        compile(other.length ? planFromJson(doc({ ...size, rotate })).source! : read(doc({ ...size, rotate }))).errors,
      ).toEqual([]);
      ignored(doc({ rotate }), clean({}), ["/furniture/0/rotate", ...at]);
    }
    for (const rotate of [45, 360, 450, -90]) {
      for (const fields of [{}, size]) {
        ignored(doc({ ...fields, rotate }), clean(fields), ["/furniture/0/rotate", ...at], false);
      }
    }
    refused(doc({ rotate: "90" }), "/furniture/0/rotate");
  });

  it("uses quarter-turns to recover the wall-relative size even without coordinates", () => {
    for (const doc of [wallBed, edgeBed]) {
      const withoutAt = (fields: object) => {
        const { x: _x, y: _y, ...row } = doc({ width: 2000, height: 1500, ...fields }).furniture[0]!;
        return { ...doc({}), furniture: [row] };
      };
      for (const rotate of [90, 270]) {
        const src = read(withoutAt({ rotate }));
        expect(src).toContain("size 1500x2000");
        expect(compile(src).errors).toEqual([]);
      }
      for (const rotate of [0, 180]) {
        ignored(withoutAt({ rotate }), withoutAt({}), ["/furniture/0/rotate"]);
      }
    }
  });

  it("points at the handwritten turn even when an exported turn comes first", () => {
    const mixed = (fields: object) => ({
      ...empty,
      furniture: [
        { ...bed, ...size, y: 4200, facing: "tv", rotate: 180 },
        { ...bed, x: 2600, facing: "second", ...fields },
        tv,
        { ...tv, id: "second", x: 2900 },
      ],
    });
    ignored(mixed({ rotate: 45 }), mixed({}), ["/furniture/1/rotate"], false);
  });

  it("checks the lift range on input and leaves comparison with the head to the compiler", () => {
    const lift = (lift_high: number) =>
      opening({ kind: "door", door_kind: "garage", head: 2100, lift: "high", lift_high });
    for (const h of [0, 100001]) refused(lift(h), "/openings/0/lift_high");
    expect(compile(read(lift(1))).errors).toEqual([]);
    for (const h of [2100, 100000]) {
      const src = read(lift(h));
      expect(src).toContain(`lift high ${h} head 2100`);
      expect(compile(src).diagnostics.map((d) => d.code)).toContain("E_DOOR_LIFT");
    }
  });

  it("needs a nonempty id prefix before the category id", () => {
    for (const prefix of [{}, { id: "" }]) {
      for (const [doc, path] of [
        [wall({ category: "id", ...prefix }), "/walls/0/category"],
        [piece({ category: "id", ...prefix }), "/furniture/0/category"],
      ] as const) {
        expect(valid(doc)).toBe(true);
        readerRefusal(doc, path);
      }
    }
    const prefix = { category: "id", id: "x" };
    const w = read(wall(prefix));
    const f = read(piece({ ...prefix, width: 1200, height: 2000 }));
    expect(w).toContain("wall id=x id thickness");
    expect(f).toContain("furniture id=x id at");
    expect(compile(w).errors).toEqual([]);
    expect(compile(f).errors).toEqual([]);
  });

  it("input validation", () => {
    for (const value of [JSON.parse('{"toString":0}'), Object.create(null)]) {
      for (const key of ["window_kind", "kind", "door_kind", "lift"]) {
        const doc = opening({ kind: key === "window_kind" ? "window" : "door", hinge: "left", [key]: value });
        expect(valid(doc)).toBe(false);
        const result = planFromJson(doc);
        expect(result.source).toBeUndefined();
        expect(result.diagnostics.map((d) => [d.code, d.message.split(":")[0]])).toContainEqual([
          key === "kind" ? "E_JSON_KIND" : "E_JSON_SCHEMA",
          `plan JSON /openings/0/${key}`,
        ]);
      }
    }
  });
});
