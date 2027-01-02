/**
 * The shim on a core OLDER than its release: the server still loads, every other tool works, and
 * the calls that need something newer say so as data.
 *
 * The mock is the real core minus what this shim's release added to it: no `PNG_PREVIEW_WIDTH`,
 * no `isOptionalDepError`, no `diagnosticRule`, no reference by topic (`lookupReference`, `withSee`, AF43), no `edit` (AF13), no `describeRooms` or `describeKeys` (AF33), no `diagnosticOverprint`, no `strictDiagnostics`, no `explainUnfixed`, no `proveWhileFixes`, no `intentScope` (AF31), no `measuredKeeps` (PS4.10), a `planToJson` without
 * per-storey `pages`, and an `ERROR_CATALOG` whose entries have no `fixed`. The removed exports are present as `undefined`, which is what an ESM namespace
 * yields for an export a module lacks (vitest would otherwise throw on reading a key its mock
 * factory did not return).
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { JSON_PAGES_NEED_NEWER_CORE, PNG_NEEDS_NEWER_CORE } from "../src/server.js";
import {
  EDIT_NEEDS_NEWER_CORE,
  NARROWING_NEEDS_NEWER_CORE,
  PARSE_NEEDS_NEWER_CORE,
  REFERENCE_NEEDS_NEWER_CORE,
  REROLL_NEEDS_NEWER_CORE,
  SUGGEST_PROFILE_NEEDS_NEWER_CORE,
} from "../src/tools.js";
import { call, connect, TWO_ROOMS, TWO_STOREY } from "./helpers.js";

/** One 2.25 m² room: under the default ruleset's 4 m² floor, so `lint` warns `W_ROOM_TOO_SMALL`. */
const TINY_ROOM = `plan "Small" {
  wall exterior thickness 200 { (0,0) (1500,0) (1500,1500) (0,1500) close }
  room id=a at (0,0) size 1500x1500 label "Den"
  door id=d0 at (750,1500) width 800 wall exterior hinge left swing in
}
`;

/** Two rooms that overlap: `W_ROOM_OVERLAP`, which a newer core labels an error under `strict`. */
const OVERLAP = `plan "Overlap" {
  wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  room id=a at (0,0) size 7000x8000
  room id=b at (6000,0) size 6000x8000
}
`;

/** A WC 300 mm from the basin beside it (AF125). */
const TIGHT_WC = `plan "P" { units mm
furniture wc at (0,0) size 400x700
furniture basin at (500,0) size 600x450 }`;

/** The defect corpus's room label pinned over the WC (AL6). */
const LABEL_OVER_WC = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ),
  "utf8",
);

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  // `diagnosticOverprint` is overridden below rather than destructured: typed against a core
  // older than AL6 (a worktree's), the namespace has no such key to take out.
  const { PNG_PREVIEW_WIDTH: _w, isOptionalDepError: _d, diagnosticRule: _r, ...older } = core;
  return {
    ...older,
    PNG_PREVIEW_WIDTH: undefined,
    isOptionalDepError: undefined,
    diagnosticRule: undefined,
    parse: undefined,
    formatChecked: undefined,
    rerollChecked: undefined,
    edit: undefined,
    describeRooms: undefined,
    describeKeys: undefined,
    unknownDescribeKey: undefined,
    lookupReference: undefined,
    spelling: undefined,
    REFERENCE_TOPICS: undefined,
    MAX_REFERENCE_TOPICS: undefined,
    withSee: undefined,
    diagnosticOverprint: undefined,
    diagnosticValues: undefined,
    strictDiagnostics: undefined,
    explainUnfixed: undefined,
    proveWhileFixes: undefined,
    intentScope: undefined,
    measuredKeeps: undefined,
    // Before RM9.864 `suggestTopology` dropped `profile` without a word.
    suggestTopology: (source: string, _opts: unknown, onIncomplete?: () => void) =>
      core.suggestTopology(source, {}, onIncomplete),
    // A core before cards AF5 and AF125: no catalogue entry has `fixed` or `values`. Widened, not destructured by type:
    // typed against a core older than AF5 (a worktree's), `CatalogEntry` has no such key.
    ERROR_CATALOG: Object.fromEntries(
      Object.entries(core.ERROR_CATALOG).map(([code, e]) => {
        const { fixed: _f, values: _v, ...entry } = e as typeof e & { fixed?: string; values?: unknown };
        return [code, entry];
      }),
    ),
    planToJson: (...args: Parameters<typeof core.planToJson>) => {
      const { pages: _pages, ...projection } = core.planToJson(...args);
      return projection;
    },
  };
});

describe("the shim on a core older than its release", () => {
  it("loads, and the tools that need nothing newer still work", async () => {
    const client = await connect();
    expect((await client.listTools()).tools.map((t) => t.name)).toContain("compile");
    expect((await call(client, "compile", { source: TWO_ROOMS })).ok).toBe(true);
    expect((await call(client, "describe", { source: TWO_ROOMS })).ok).toBe(true);
  });

  it("lint and validate still report their warnings, with no `rule` (RM1.6b)", async () => {
    const client = await connect();
    for (const tool of ["lint", "validate"]) {
      const ds = (await call(client, tool, { source: TINY_ROOM })).diagnostics as Array<Record<string, unknown>>;
      expect(ds.map((d) => d.code)).toContain("W_ROOM_TOO_SMALL");
      for (const d of ds) expect(d).not.toHaveProperty("rule");
    }
  });

  it("lint and validate still report `W_ANNOTATION_OVERLAP`, with no `overprint` (AL6)", async () => {
    const client = await connect();
    for (const tool of ["lint", "validate"]) {
      const ds = (await call(client, tool, { source: LABEL_OVER_WC })).diagnostics as Array<Record<string, unknown>>;
      expect(ds.map((d) => d.code)).toContain("W_ANNOTATION_OVERLAP");
      for (const d of ds) expect(d).not.toHaveProperty("overprint");
    }
  });

  it("lint and validate still report a side clearance, with no `values` (AF125)", async () => {
    const client = await connect();
    for (const tool of ["lint", "validate"]) {
      const ds = (await call(client, tool, { source: TIGHT_WC })).diagnostics as Array<Record<string, unknown>>;
      expect(ds.map((d) => d.code)).toContain("W_WC_SIDE_CLEARANCE");
      for (const d of ds) expect(d).not.toHaveProperty("values");
    }
  });

  it("validate and score still check a brief, with no `scope` (AF31)", async () => {
    const client = await connect();
    const scored = await call(client, "score", { source: TWO_ROOMS, brief: {} });
    expect([scored.ok, scored.score, "scope" in scored]).toEqual([true, 1, false]);
    const checked = await call(client, "validate", { source: TWO_ROOMS, intent: {} });
    expect("scope" in (checked.intent as Record<string, unknown>)).toBe(false);
  });

  it("fix still answers, and leaves a `while` the older core cannot prove (RM9.137)", async () => {
    const source =
      'plan "P" {\n  let i = 0\n  while i < 3 {\n    column at (i * 600, 0) size 300x300\n    i = i + 1\n  }\n}\n';
    expect(await call(await connect(), "fix", { source })).toMatchObject({ ok: true, passes: 0, applied: [], source });
  });

  it("png says it needs a newer core, as data, and names no version", async () => {
    const out = await call(await connect(), "compile", { source: TWO_ROOMS, format: "png" });
    expect(out).toMatchObject({ ok: false, error_kind: "environment", format: "png", error: PNG_NEEDS_NEWER_CORE });
    expect(PNG_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("fmt and ast say they need a newer core, as data, and name no version", async () => {
    const client = await connect();
    for (const name of ["fmt", "ast"])
      expect(await call(client, name, { source: TWO_ROOMS }), name).toMatchObject({
        ok: false,
        error_kind: "environment",
        error: PARSE_NEEDS_NEWER_CORE,
      });
    expect(PARSE_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("edit says it needs a newer core, as data, and names no version", async () => {
    const args = { source: TWO_ROOMS, expected_hash: "", room: "a", set: "size.w=3100", old: "3000" };
    const out = await call(await connect(), "edit", args);
    // Its description promises a `reason` on every refusal, this one included (RM9.483).
    expect(out).toMatchObject({
      ok: false,
      error_kind: "environment",
      written: false,
      reason: "needs-newer-core",
      error: EDIT_NEEDS_NEWER_CORE,
    });
    expect(out).not.toHaveProperty("source");
    expect(EDIT_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("a narrowed describe says it needs a newer core; the whole one still works (AF33)", async () => {
    const client = await connect();
    // `level` too: this core's `describeLevel` can leave the lowest storey's zones on another.
    for (const narrow of [{ room: "a" }, { level: 2 }, { select: "rooms" }])
      expect(await call(client, "describe", { source: TWO_STOREY, ...narrow })).toMatchObject({
        ok: false,
        error_kind: "environment",
        error: NARROWING_NEEDS_NEWER_CORE,
      });
    expect(NARROWING_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("reroll says it needs a newer core, as data, and names no version", async () => {
    expect(await call(await connect(), "reroll", { source: TWO_ROOMS })).toMatchObject({
      ok: false,
      error_kind: "environment",
      error: REROLL_NEEDS_NEWER_CORE,
      suggestions: [],
    });
    expect(REROLL_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("suggest refuses a `profile` the core would ignore, and works without one (RM9.864)", async () => {
    const client = await connect();
    expect(await call(client, "suggest", { source: TWO_ROOMS, profile: "residential-basic" })).toMatchObject({
      ok: false,
      error_kind: "environment",
      error: SUGGEST_PROFILE_NEEDS_NEWER_CORE,
      suggestions: [],
    });
    expect(SUGGEST_PROFILE_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
    expect((await call(client, "suggest", { source: TWO_ROOMS })).ok).toBe(true);
  });

  it("reference says it needs a newer core, as data, and validate's next has no `see` (AF43)", async () => {
    const client = await connect();
    expect(await call(client, "reference", { topics: ["door"] })).toEqual({
      ok: false,
      error_kind: "environment",
      error: REFERENCE_NEEDS_NEWER_CORE,
    });
    expect(REFERENCE_NEEDS_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
    const read = await client.readResource({ uri: "archlang://reference/door" });
    expect((read.contents[0] as { text?: string }).text).toBe(REFERENCE_NEEDS_NEWER_CORE);
    const next = (await call(client, "validate", { source: TINY_ROOM })).next as Record<string, unknown>;
    expect(next.code).toBe("W_ROOM_TOO_SMALL");
    expect(next).not.toHaveProperty("see");
  });

  it("json refuses a multi-storey projection as data; a single storey is unaffected", async () => {
    const client = await connect();
    const multi = await call(client, "compile", { source: TWO_STOREY, format: "json" });
    expect(multi).toMatchObject({ ok: false, error_kind: "environment", error: JSON_PAGES_NEED_NEWER_CORE });
    expect(JSON_PAGES_NEED_NEWER_CORE).not.toMatch(/\d+\.\d+\.\d+/);
    expect((await call(client, "compile", { source: TWO_ROOMS, format: "json" })).ok).toBe(true);
  });

  it("validate strict:true still fails on a room overlap, labelled a warning (RM9.99)", async () => {
    const out = await call(await connect(), "validate", { source: OVERLAP, strict: true });
    expect(out).toMatchObject({ ok: false, strict: true });
    const ds = out.diagnostics as Array<{ code?: string; severity: string }>;
    expect(ds.filter((d) => d.code === "W_ROOM_OVERLAP").map((d) => d.severity)).toEqual(["warning"]);
  });

  it("fix still answers a run that applied nothing, with no `unfixedWarnings` (RM9.94)", async () => {
    // A door equidistant from two walls: its compile warning's fix is `maybe-incorrect`, so nothing applies.
    const source = `plan "Tie" {
  wall id=wa partition thickness 100 { (0,0) (4000,0) }
  wall id=wb partition thickness 100 { (0,2000) (4000,2000) }
  door id=d1 at (2000,1000) width 900
}
`;
    const out = await call(await connect(), "fix", { source });
    expect(out).toMatchObject({ ok: true, passes: 0, applied: [] });
    expect(out).not.toHaveProperty("unfixedWarnings");
  });

  it("explain still answers, with the entry the core has and no `fixed` (AF5)", async () => {
    const out = await call(await connect(), "explain", { code: "E_ROOM_SIZE" });
    expect(out).toMatchObject({ ok: true, code: "E_ROOM_SIZE" });
    const entry = out.entry as Record<string, unknown>;
    expect(typeof entry.example).toBe("string");
    expect("fixed" in entry).toBe(false);
  });
});

it("lists extra arguments when the core has no spelling helper", async () => {
  const client = await connect();
  const out = await call(client, "validate", { source: TWO_ROOMS, strcit: true, task: "unused" });
  expect(out).toMatchObject({ ok: true, ignored_arguments: ["strcit", "task"] });
  expect(out).not.toHaveProperty("error_kind");
});
