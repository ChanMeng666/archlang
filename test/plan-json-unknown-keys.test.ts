/** Plan JSON keys nothing reads are named by `W_JSON_UNKNOWN_KEY` (card RM9.548). */

import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import { compile, PLAN_JSON_SCHEMA, planFromJson, planToJson } from "../src/index.js";
import { UNKNOWN_KEY_LINES } from "../src/plan-json/unknown-keys.js";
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
    [doc({ north: { deg: 10, dgree: 1 } }), "/north/dgree: unknown key, ignored; did you mean `deg`?"],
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

describe("the number of lines is bounded", () => {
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
