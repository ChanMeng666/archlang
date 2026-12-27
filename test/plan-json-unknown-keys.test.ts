/** Plan JSON keys nothing reads are named by `W_JSON_UNKNOWN_KEY` (card RM9.548). */

import Ajv2020 from "ajv/dist/2020.js";
import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import { compile, PLAN_JSON_SCHEMA, planFromJson, planToJson } from "../src/index.js";
import { MEANT, UNKNOWN_KEY_LINES } from "../src/plan-json/unknown-keys.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { runArch } from "./helpers/cli.js";

const ROOM = { id: "a", x: 0, y: 0, width: 4000, height: 3000 };
const doc = (more: object = {}, room: object = {}): Record<string, unknown> => ({
  plan: "T",
  rooms: [{ ...ROOM, ...room }],
  walls: [],
  openings: [],
  furniture: [],
  ...more,
});
/** The messages without their common head. */
const said = (json: unknown): string[] =>
  planFromJson(json)
    .diagnostics.filter((d) => d.code === "W_JSON_UNKNOWN_KEY")
    .map((d) => {
      expect(d.severity).toBe("warning");
      expect(d.message.startsWith("plan JSON ")).toBe(true);
      return d.message.slice("plan JSON ".length);
    });

describe("a key Plan JSON does not have", () => {
  it.each([
    [
      doc({ doors: [{ x: 1 }] }),
      '/doors: unknown key, ignored; did you mean `openings`, each door a row with `"kind": "door"`?',
    ],
    [
      doc({ windows: [] }),
      '/windows: unknown key, ignored; did you mean `openings`, each window a row with `"kind": "window"`?',
    ],
    [doc({ furnitur: [] }), "/furnitur: unknown key, ignored; did you mean `furniture`?"],
    [doc({}, { name: "Kitchen" }), "/rooms/0/name: unknown key, ignored; did you mean `label`?"],
    [doc({}, { lable: "Kitchen" }), "/rooms/0/lable: unknown key, ignored; did you mean `label`?"],
    [doc({}, { use: "kitchen" }), "/rooms/0/use: unknown key, ignored; did you mean `uses`?"],
    [doc({}, { size: "4000x3000" }), "/rooms/0/size: unknown key, ignored; did you mean `width` and `height`?"],
    [doc({ title: { Project: "J" } }), "/title/Project: unknown key, ignored; did you mean `project`?"],
    // Nothing near, and a key that is only ever output is not offered (`areas` is one letter from `area`).
    [doc({ stairs: [] }), "/stairs: unknown key, ignored"],
    [doc({}, { areas: 12 }), "/rooms/0/areas: unknown key, ignored"],
    // Names an object already has are keys like any other.
    [JSON.parse('{"plan":"T","rooms":[],"__proto__":1}'), "/__proto__: unknown key, ignored"],
    [doc({ constructor: 1 }), "/constructor: unknown key, ignored"],
  ])("is named with what was meant: %j", (json, line) => {
    expect(said(json)).toEqual([line]);
  });

  it("is ignored as before: the same source and drawing as the document without it", () => {
    const plain = planFromJson(doc());
    const extra = planFromJson(doc({ doors: [{ x: 1 }] }, { name: "Kitchen" }));
    expect(extra.source).toBe(plain.source);
    expect(plain.diagnostics).toEqual([]);
    expect(compile(extra.source!).svg).toBe(compile(plain.source!).svg);
  });

  it("the warning goes once its advice is followed", () => {
    expect(said(doc({}, { name: "Kitchen" }))).toHaveLength(1);
    expect(said(doc({}, { label: "Kitchen" }))).toEqual([]);
    const walls = [
      {
        id: "w",
        points: [
          { x: 0, y: 0 },
          { x: 4000, y: 0 },
        ],
        thickness: 200,
      },
    ];
    const row = { x: 1000, y: 0, width: 900 };
    expect(said(doc({ walls, doors: [row] }))).toHaveLength(1);
    const followed = planFromJson(doc({ walls, openings: [{ kind: "door", ...row }] }));
    expect(followed.diagnostics).toEqual([]);
    expect(followed.source).toContain("door ");
  });

  it("an editor's `$schema`, output-only keys and an instance's own rows are not named", () => {
    expect(said({ $schema: PLAN_JSON_SCHEMA.$id, ...doc({ room_count: 1, edges: [{ x: 1 }] }, { area: 12 }) })).toEqual(
      [],
    );
    const place = {
      components: [{ name: "c", body: { rooms: [ROOM], walls: [], openings: [], furniture: [], doors: [] } }],
      instances: [{ name: "w", component: "c", at: { x: 0, y: 0 } }],
      rooms: [{ ...ROOM, id: "w.a", instance: "w", note: "not read" }],
    };
    // The component body is read, and its words are the root's.
    expect(said(doc(place))).toEqual([
      '/components/0/body/doors: unknown key, ignored; did you mean `openings`, each door a row with `"kind": "door"`?',
    ]);
    // A body has no name of its own to give, so `name` is not sent to the root's `plan`.
    const named = {
      ...place,
      components: [{ name: "c", body: { ...place.components[0]!.body, doors: undefined, name: "x" } }],
    };
    expect(said(JSON.parse(JSON.stringify(doc(named))))).toEqual(["/components/0/body/name: unknown key, ignored"]);
    // `instance` marks a row, not the document.
    expect(said(doc({ instance: "x", doors: [] }))).toHaveLength(2);
  });

  it("a key the validator refuses is not said twice, and the others come after the errors", () => {
    const { source, diagnostics } = planFromJson(doc({ let: 1, site: { street: "north", foo: 1 }, doors: [] }));
    expect(source).toBeUndefined();
    expect(diagnostics.map((d) => [d.code, d.message.split(":")[0]])).toEqual([
      ["E_JSON_SCHEMA", "plan JSON /let"],
      ["E_JSON_SCHEMA", "plan JSON /site/foo"],
      ["W_JSON_UNKNOWN_KEY", "plan JSON /doors"],
    ]);
  });

  it("no example's own Plan JSON has one", async () => {
    let documents = 0;
    for (const name of exampleNames()) {
      await yieldToEventLoop();
      const r = planToJson(readFileSync(`examples/${name}`, "utf8"));
      for (const json of r.pages ? r.pages.map((p) => p.json) : [r.json]) {
        if (!json) continue;
        documents++;
        expect(said(json), name).toEqual([]);
      }
    }
    expect(documents).toBeGreaterThan(30);
  }, 30_000);
});

/** A row of each kind the aliases are written in, complete but for the key a sample adds. */
const PTS = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
];
const SQUARE = { x: 0, y: 0, width: 4000, height: 3000 };
const ROWS: Record<string, Record<string, unknown>> = {
  plan: { plan: "T" },
  rooms: SQUARE,
  walls: { category: "exterior", points: PTS, thickness: 200 },
  openings: { kind: "door", x: 1000, y: 0, width: 900 },
  furniture: { category: "bed", ...SQUARE, width: 1500, height: 2000 },
  dims: { from: { x: 0, y: 0 }, to: { x: 4000, y: 0 }, offset: 500 },
  columns: { ...SQUARE, width: 300, height: 300 },
  outdoor: { kind: "patio", ...SQUARE },
};
/** `without` these keys, the row is written `wrong` for `right`, which prints `says`. `right` holds the keys the hint names. */
type Sample = {
  without?: string[];
  row?: object;
  wrong: Record<string, unknown>;
  right: Record<string, unknown>;
  says: string;
};
const AT = { without: ["x", "y"], right: { x: 700, y: 800 }, says: "at (700,800)" };
const SIZE = { without: ["width", "height"], right: { width: 1600, height: 1700 }, says: "size 1600x1700" };
const W = { without: ["width"], wrong: { w: 1600 }, right: { width: 1600 }, says: "size 1600x" };
const tall = (key: string): Sample => ({
  without: ["height"],
  wrong: { [key]: 1700 },
  right: { height: 1700 },
  says: "x1700",
});
const at = (key: string): Sample => ({ ...AT, wrong: { [key]: { x: 700, y: 800 } } });
const size: Sample = { ...SIZE, wrong: { size: "1600x1700" } };
const line = (key: string): Sample => ({
  without: ["points"],
  wrong: { [key]: PTS[0] },
  right: { points: PTS },
  says: "(4000,0)",
});
const place = (wrong: Sample["wrong"], right: Sample["right"], says: string): Sample => ({
  without: ["x", "y"],
  wrong,
  right,
  says,
});
const word = (from: string, to: string, value: string, says: string): Sample => ({
  without: [to],
  wrong: { [from]: value },
  right: { [to]: value },
  says,
});
const door = { openings: [ROWS.openings] };
const glass = { openings: [{ ...ROWS.openings, kind: "window" }] };
const SAMPLES: Record<string, Record<string, Sample>> = {
  plan: {
    door: { wrong: { door: [{}] }, right: door, says: "door " },
    doors: { wrong: { doors: [{}] }, right: door, says: "door " },
    window: { wrong: { window: [{}] }, right: glass, says: "window " },
    windows: { wrong: { windows: [{}] }, right: glass, says: "window " },
    name: word("name", "plan", "House", 'plan "House"'),
    fixtures: { wrong: { fixtures: [{}] }, right: { furniture: [ROWS.furniture] }, says: "furniture bed" },
    dimensions: { wrong: { dimensions: [{}] }, right: { dims: [ROWS.dims] }, says: "dim " },
  },
  rooms: {
    name: word("name", "label", "Den", 'label "Den"'),
    title: word("title", "label", "Den", 'label "Den"'),
    type: word("type", "room_type", "Kitchen", "uses kitchen"),
    kind: word("kind", "room_type", "Kitchen", "uses kitchen"),
    points: { without: Object.keys(SQUARE), wrong: { points: PTS }, right: { polygon: PTS }, says: "polygon" },
    at: at("at"),
    position: at("position"),
    size,
    w: W,
    h: tall("h"),
    depth: tall("depth"),
  },
  walls: {
    from: line("from"),
    to: line("to"),
    start: line("start"),
    end: line("end"),
    type: word("type", "category", "partition", "wall partition"),
    kind: word("kind", "category", "partition", "wall partition"),
    width: { without: ["thickness"], wrong: { width: 150 }, right: { thickness: 150 }, says: "thickness 150" },
    thick: { without: ["thickness"], wrong: { thick: 150 }, right: { thickness: 150 }, says: "thickness 150" },
  },
  openings: {
    type: word("type", "kind", "window", "window "),
    side: { wrong: { side: "right" }, right: { hinge: "right" }, says: "hinge right" },
    at: place({ at: "50%" }, { on: { wall: "exterior", at: "50%" } }, "on exterior at 50%"),
    position: place({ position: "50%" }, { on: { wall: "exterior", at: "50%" } }, "on exterior at 50%"),
    between: place({ between: ["a", "b"] }, { relation: { between: ["a", "b"], at: "center" } }, "between a and b"),
    edge: place({ edge: "a.top" }, { relation: { edge: "a.top", at: "center" } }, "on a.top"),
    w: { without: ["width"], wrong: { w: 1100 }, right: { width: 1100 }, says: "width 1100" },
  },
  furniture: {
    type: word("type", "category", "desk", "furniture desk"),
    kind: word("kind", "category", "desk", "furniture desk"),
    name: { row: { category: "crate" }, ...word("name", "label", "Box", 'label "Box"') },
    at: at("at"),
    position: at("position"),
    size,
    w: W,
    h: tall("h"),
    depth: tall("depth"),
    rotation: { wrong: { rotation: 90 }, right: { rotate: 90 }, says: "rotate 90" },
  },
  dims: {
    start: { without: ["from"], wrong: { start: { x: 9, y: 0 } }, right: { from: { x: 9, y: 0 } }, says: "(9,0)" },
    end: { without: ["to"], wrong: { end: { x: 9, y: 0 } }, right: { to: { x: 9, y: 0 } }, says: "(9,0)" },
    label: word("label", "text", "clear", '"clear"'),
  },
  columns: { at: at("at"), size, w: W, h: tall("h"), depth: tall("depth") },
  outdoor: {
    type: word("type", "kind", "deck", "deck"),
    name: word("name", "label", "Yard", 'label "Yard"'),
    points: { without: Object.keys(SQUARE), wrong: { points: PTS }, right: { polygon: PTS }, says: "polygon" },
    w: W,
    h: tall("h"),
    depth: tall("depth"),
  },
};
/** The document a sample's row stands in; the rooms and walls openings need are there too. */
const inDoc = (family: string, row: Record<string, unknown>): Record<string, unknown> => {
  const base = {
    plan: "T",
    rooms: [
      { id: "a", ...SQUARE },
      { id: "b", ...SQUARE, x: 4000 },
    ],
    walls: [],
    walls_from_rooms: { exterior: 200, partition: 100 },
    openings: [],
    furniture: [],
  };
  if (family === "plan") return { ...base, plan: undefined, ...row };
  if (family === "rooms") return { ...base, rooms: [row], walls_from_rooms: undefined };
  return { ...base, [family]: [row] };
};
const hintOf = (family: string, key: string, row: Record<string, unknown>): string | undefined =>
  said(JSON.parse(JSON.stringify(inDoc(family, row))))
    .find((l) => l.startsWith(family === "plan" ? `/${key}:` : `/${family}/0/${key}:`))
    ?.split("did you mean ")[1];

describe("following a hint leaves a plan that compiles and says what was meant", () => {
  const all = Object.entries(MEANT).flatMap(([family, words]) =>
    Object.keys(words).map((key) => [family, key] as const),
  );

  it("every alias has a sample", () => {
    const sampled = Object.entries(SAMPLES).flatMap(([family, s]) => Object.keys(s).map((key) => [family, key]));
    expect(sampled.sort()).toEqual([...all].map((x) => [...x]).sort());
  });

  it.each(all)("%s: `%s`", (family, key) => {
    const { without = [], row: own, wrong, right, says } = SAMPLES[family]![key]!;
    const row: Record<string, unknown> = { ...ROWS[family], ...own };
    for (const k of without) delete row[k];
    const hint = hintOf(family, key, { ...row, ...wrong });
    for (const k of Object.keys(right)) expect(hint, "the hint names what the sample writes").toContain(`\`${k}\``);
    const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(inDoc(family, { ...row, ...right }))));
    expect(diagnostics).toEqual([]);
    expect(source).toContain(says);
    expect(compile(source!).errors).toEqual([]);
  });

  it.each(all)("%s: `%s` never sends its value over one the row already has", (family, key) => {
    const { row: own, wrong, right } = SAMPLES[family]![key]!;
    const hint = hintOf(family, key, { ...ROWS[family], ...own, ...right, ...wrong });
    // A list or an object can take more, and the two sides of a rectangle stay named together.
    const more = Object.values(right).some((v) => typeof v === "object") || key === "size" || key === "depth";
    // With `kind` written, `type` is the kind of door or window, which this row does not have yet.
    if (family === "openings" && key === "type") expect(hint).toBeUndefined();
    else expect(hint === undefined, String(hint)).toBe(!more);
  });

  it.each([
    [{ kind: "door", type: "sliding" }, { type: "`door_kind`?" }, { kind: "door", door_kind: "sliding" }],
    [{ kind: "window", type: "casement" }, { type: "`window_kind`?" }, { kind: "window", window_kind: "casement" }],
    [{ kind: "door", side: "left" }, { side: "`hinge`?" }, { kind: "door", hinge: "left" }],
    // A panel has no hinge, whether its kind is written right or wrong yet; a hinge has no window but these two kinds'.
    [
      { kind: "door", type: "sliding", side: "left" },
      { type: "`door_kind`?", side: "`slide`?" },
      { kind: "door", door_kind: "sliding", slide: "left" },
    ],
    [
      { kind: "window", type: "casement", side: "left" },
      { type: "`window_kind`?", side: "`hinge`?" },
      { kind: "window", window_kind: "casement", hinge: "left" },
    ],
    // Nothing takes these, so nothing is offered.
    [{ kind: "window", side: "left" }, { side: undefined }, { kind: "window" }],
    [{ kind: "opening", side: "left", type: "arch" }, { side: undefined, type: undefined }, { kind: "opening" }],
    [{ kind: "door", door_kind: "garage", side: "left" }, { side: undefined }, { kind: "door", door_kind: "garage" }],
    [{ kind: "door", type: "door" }, { type: undefined }, { kind: "door" }],
  ])("an opening's `type` and `side` go by what it is: %j", (wrong, hints, right) => {
    const place = { x: 1000, y: 0, width: 1000 };
    for (const [key, hint] of Object.entries(hints)) expect(hintOf("openings", key, { ...place, ...wrong })).toBe(hint);
    const { source, diagnostics } = planFromJson(inDoc("openings", { ...place, ...right }));
    expect(diagnostics).toEqual([]);
    expect(compile(source!).errors).toEqual([]);
  });

  const valid = new Ajv2020({ strict: false }).compile(PLAN_JSON_SCHEMA);
  it("still offers hinge if neither kind nor type is present", () => {
    const place = { x: 1000, y: 0, width: 900 };
    const before = inDoc("openings", { ...place, side: "left" });
    expect(valid(before)).toBe(false);
    expect(said(before)).toEqual(["/openings/0/side: unknown key, ignored; did you mean `hinge`?"]);
    const after = inDoc("openings", { ...place, kind: "door", hinge: "left" });
    expect(valid(after)).toBe(true);
    const { source, diagnostics } = planFromJson(after);
    expect(diagnostics).toEqual([]);
    expect(compile(source!).svg).toContain("<svg");
  });

  it.each([
    [{ type: "window" }, undefined],
    [{ type: "window", window_kind: "casement" }, "hinge"],
    [{ type: "door" }, "hinge"],
    [{ type: "door", door_kind: "sliding" }, "slide"],
    [{ type: "opening" }, undefined],
  ] as const)("applies all proposed renames together for %j", (opening, sideKey) => {
    for (const side of ["left", "right"]) {
      const row: Record<string, unknown> = { ...opening, side, x: 1000, y: 0, width: 900 };
      const before = inDoc("openings", row);
      expect(valid(before)).toBe(false);
      const lines = said(before);
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        const match = /^\/openings\/0\/(type|side): unknown key, ignored(?:; did you mean `(\w+)`\?)?$/.exec(line);
        expect(match).not.toBeNull();
        const key = match![1]!;
        const to = match![2];
        expect(to).toBe(key === "type" ? "kind" : sideKey);
        if (to) row[to] = row[key];
        delete row[key];
      }
      const after = inDoc("openings", row);
      expect(valid(after)).toBe(true);
      const { source, diagnostics } = planFromJson(after);
      expect(diagnostics).toEqual([]);
      expect(compile(source!).errors).toEqual([]);
      if (sideKey) expect(source).toContain(`${sideKey} ${side}`);
      else expect(source).not.toMatch(/\b(hinge|slide)\b/);
    }
  });

  it("a near spelling of a key the row has is named without a hint", () => {
    expect(said(doc({}, { label: "Den", lable: "Kitchen" }))).toEqual(["/rooms/0/lable: unknown key, ignored"]);
  });

  it("rows whose hints differ are not told as one", () => {
    const at = { x: 1, y: 0, width: 900 };
    const openings = [
      { ...at, kind: "door", type: "sliding" },
      { ...at, kind: "window", type: "fixed" },
      { ...at, kind: "door", type: "pocket" },
    ];
    expect(said(doc({ openings }))).toEqual([
      "/openings/0/type: unknown key, ignored (and on 1 more row); did you mean `door_kind`?",
      "/openings/1/type: unknown key, ignored; did you mean `window_kind`?",
    ]);
  });
});

describe("the number of lines is bounded", () => {
  it("the last line counts keys, not the rows that repeat them", () => {
    const many = Object.fromEntries(Array.from({ length: UNKNOWN_KEY_LINES + 3 }, (_, i) => [`zz${i}`, 1]));
    const rooms = Array.from({ length: 50 }, (_, i) => ({ ...ROOM, id: `r${i}`, ...many }));
    expect(said(doc({ rooms })).at(-1)).toBe(": 3 more unknown keys, ignored and not listed");
  });

  it("one line for a key however many rows repeat it", () => {
    const rooms = Array.from({ length: 5000 }, (_, i) => ({ ...ROOM, id: `r${i}`, name: "x", colour: "red" }));
    expect(said(doc({ rooms }))).toEqual([
      "/rooms/0/name: unknown key, ignored (and on 4999 more rows); did you mean `label`?",
      "/rooms/0/colour: unknown key, ignored (and on 4999 more rows)",
    ]);
  });

  it(`${UNKNOWN_KEY_LINES} keys are named and one line counts the rest`, () => {
    const many = Object.fromEntries(Array.from({ length: 100_000 }, (_, i) => [`zz${i}`, 1]));
    const lines = said(doc(many));
    expect(lines).toHaveLength(UNKNOWN_KEY_LINES + 1);
    expect(lines.at(-1)).toBe(`: ${100_000 - UNKNOWN_KEY_LINES} more unknown keys, ignored and not listed`);
    expect(said(doc(Object.fromEntries(Object.entries(many).slice(0, UNKNOWN_KEY_LINES))))).toHaveLength(
      UNKNOWN_KEY_LINES,
    );
  }, 30_000);

  it("a long or many-lined key is quoted short and on one line", () => {
    const [line] = said(doc({ [`a\n"${"x".repeat(100_000)}`]: 1 }));
    expect(line!.length).toBeLessThan(120);
    expect(line).not.toContain("\n");
  });

  it("a character that would hide or turn the line is escaped", () => {
    expect(said(doc({ "a\u0085\u009f\u2028\u2029\u202e\u2066\u200fé": 1 }))).toEqual([
      "/a\\u0085\\u009f\\u2028\\u2029\\u202e\\u2066\\u200fé: unknown key, ignored",
    ]);
  });

  it("the errors keep their cap, and a full list of them leaves no room for a warning", () => {
    const { diagnostics } = planFromJson(doc({ rooms: Array.from({ length: 5000 }, () => ({ name: "x" })) }));
    expect(diagnostics).toHaveLength(MAX_DIAGNOSTICS + 1);
    expect(diagnostics.at(-1)!.code).toBe("E_DIAGNOSTIC_LIMIT");
  });
});

describe("archlang compile --from-json", () => {
  const text = JSON.stringify(doc({ doors: [] }));
  it("reports the key with the plan's own warnings, and fails on it under --strict", async () => {
    const r = await runArch(["compile", "-", "--from-json", "--json"], { input: text });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).diagnostics[0]).toMatchObject({ code: "W_JSON_UNKNOWN_KEY", severity: "warning" });
    const strict = await runArch(["compile", "-", "--from-json", "--strict", "--json"], { input: text });
    expect(strict.status).toBe(2);
    expect(JSON.parse(strict.stdout).diagnostics[0].code).toBe("W_JSON_UNKNOWN_KEY");
    // The drawing alone on stdout: the key is still named, on stderr.
    const piped = await runArch(["compile", "-", "--from-json", "-o", "-"], { input: text });
    expect(piped.stdout).not.toContain("W_JSON_UNKNOWN_KEY");
    expect(piped.stderr).toContain("W_JSON_UNKNOWN_KEY");
    const clean = await runArch(["compile", "-", "--from-json", "--json"], { input: JSON.stringify(doc()) });
    expect(clean.stdout).not.toContain("W_JSON_UNKNOWN_KEY");
  }, 30_000);
});
