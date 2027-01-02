/**
 * Tool-surface coverage for the MCP shim — every tool driven over the real
 * transport with a real `.arch` fixture.
 *
 * `test/server.test.ts` is the smoke test (registration, the handshake version, the
 * multi-storey `pages[]` pin). This file covers what each tool actually *returns*:
 * the params the shim adds on top of the library call (`profile`, `plan_json`,
 * `format`, `accessible`, `overlay`, `level`, `graph`) and the branchy handlers
 * (`fix`'s bounded fixpoint) that no other suite exercises.
 *
 * Read as a contract: these assertions are what an MCP host is entitled to see.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson } from "../src/canonical-json.js";
import {
  clearCache,
  compile as coreCompile,
  edit as coreEdit,
  ERROR_CATALOG,
  type FixSuggestion,
  PLAN_JSON_SCHEMA,
  PNG_PREVIEW_WIDTH,
  planToJson,
  rankFixes,
} from "@chanmeng666/archlang";
import { PNG_MAX_WIDTH, PNG_MIN_WIDTH } from "../src/png.js";
import { decodePlanHash, PLAYGROUND_ORIGIN, planLinks, playgroundLibs } from "@chanmeng666/archlang/link";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
// @ts-expect-error plain repository example outside the TypeScript program
import { startingPlan } from "../../../tools/editor-host/shared-wall.mjs";
import { PLAYGROUND_LIBRARY_REFRESH, playgroundLibraryJson } from "../../../scripts/gen-mcp-playground-libs.js";
import { runArch } from "../../../test/helpers/cli.js";
import { PINNED_ZLIB } from "../../../test/helpers/zlib-bytes.js";
import { loadPlanLinks } from "../src/server.js";
import {
  ACC_ID_PREFIX_MAX,
  AST_RESPONSE_CAP_BYTES,
  EDIT_RESPONSE_CAP_BYTES,
  registerTools,
  sha256Hex,
} from "../src/tools.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  BROKEN_KEEP,
  call,
  CLEAN,
  codes,
  connect,
  FURNITURE_IN_WALL,
  guidePlan,
  NARROW_DOOR,
  NO_DOORS,
  payload,
  TINY,
  TWO_ROOMS,
  TWO_STOREY,
  withheldPositions,
} from "./helpers.js";
import { inToolWords } from "./tool-words.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// The CLI must parse its own input even if the preceding MCP call mutated a memoized tree.
function runFreshCli(args: readonly string[]) {
  clearCache();
  return runArch(args, { cwd: REPO });
}

/**
 * `compile`'s png cases need the core's optional renderer, installed with it in this repo. When
 * it is absent the image cases skip VISIBLY, and under CI that is a failure, not a skip; the
 * absent-renderer shape is pinned unconditionally in `png.test.ts`, with the renderer mocked out.
 */
const HAS_RESVG = await import("@resvg/resvg-js").then(
  () => true,
  () => false,
);

/** SHA-256 of a string's UTF-8 bytes, by Node's own hash (not the shim's). */
const sha256 = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** A shipped plan that renders thousands of pixels wide at native size. */
const STUDIO = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../examples/studio.arch"), "utf8");

type PngContent = { content: Array<{ type: string; data?: string; mimeType?: string; text?: string }> };
const pngCall = async (client: Awaited<ReturnType<typeof connect>>, args: Record<string, unknown>) =>
  (await client.callTool({ name: "compile", arguments: args })) as PngContent;

/** The pixel size a png declares in its IHDR chunk (width at bytes 16–19, height 20–23, big-endian). */
const ihdr = (res: PngContent): { width: number; height: number } => {
  const png = Buffer.from(res.content.find((c) => c.type === "image")!.data!, "base64");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
};

/** A plan eight times taller than wide, with no sheet. */
const TALL = 'plan "Tall" {\n  room at (0,0) size 1000x8000 label "Gallery"\n}\n';

/** The defect corpus's room label pinned over the WC, the basin and the door's swing (AL6). */
const LABEL_OVER_WC = readFileSync(
  resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ),
  "utf8",
);

// ---------------------------------------------------------------------------
// lint
// ---------------------------------------------------------------------------

describe("lint tool", () => {
  it("includes spelling warnings in CLI order and clears them when corrected", async () => {
    const client = await connect();
    for (const [theme, kind, expected] of [
      ["Rendered", "grand_pianno", ["W_UNKNOWN_FURNITURE", "W_UNKNOWN_THEME"]],
      ["rendered", "grand_pianno", ["W_UNKNOWN_FURNITURE"]],
      ["Rendered", "grand_piano", ["W_UNKNOWN_THEME"]],
      ["rendered", "grand_piano", []],
    ] as const) {
      const source = `plan "宅" { theme ${theme} furniture ${kind} at (0,0) size 1500x1500 }`;
      const out = await call(client, "lint", { source });
      expect(Object.keys(out)).toEqual(["ok", "diagnostics", "source_hash"]);
      expect(out.ok).toBe(true);
      expect(codes(out)).toEqual(expected);
    }
  });

  it("returns no diagnostics for a sound plan", async () => {
    const out = await call(await connect(), "lint", { source: CLEAN });
    expect(out.ok).toBe(true);
    expect(out.diagnostics).toEqual([]);
  });

  it("surfaces a known W_* warning with its span projected to line/col", async () => {
    const out = await call(await connect(), "lint", { source: TINY });
    expect(codes(out)).toContain("W_ROOM_DISCONNECTED");
    const first = (out.diagnostics as Array<Record<string, unknown>>)[0]!;
    expect(first.severity).toBe("warning");
    // diagnosticToJson's projection is the whole point of the shim's `toJson` —
    // a host gets line/col, not a raw UTF-16 span it would have to resolve itself.
    expect(typeof first.line).toBe("number");
    expect(typeof first.col).toBe("number");
  });

  it("`profile` selects a stricter ruleset — the same source, more warnings", async () => {
    const client = await connect();
    // 800 mm clears the default 700 mm floor but not the accessibility profile's 850.
    expect(await call(client, "lint", { source: NARROW_DOOR }).then(codes)).toEqual([]);
    const strict = codes(await call(client, "lint", { source: NARROW_DOOR, profile: "accessibility-advisory" }));
    expect(strict).toContain("W_DOOR_CLEARANCE");
    expect(strict.length).toBeGreaterThan(0);
  });

  it("a warning a ruleset number drives names it in `rule`, with its provenance; others carry none (RM1.6b)", async () => {
    const client = await connect();
    const out = await call(client, "lint", { source: NARROW_DOOR, profile: "accessibility-advisory" });
    const door = (out.diagnostics as Array<Record<string, unknown>>).find((d) => d.code === "W_DOOR_CLEARANCE")!;
    expect(door.rule).toEqual({
      profile: "accessibility-advisory",
      key: "minDoorWidthMm",
      value: 850,
      units: "mm",
      from: "accessibility-advisory",
      verification: "convention",
      document: null,
      clause: null,
      edition: null,
      note: expect.any(String),
    });
    // The same key through `validate`, which reports the profile's warnings.
    const v = await call(client, "validate", { source: NARROW_DOOR, profile: "accessibility-advisory" });
    const vd = (v.diagnostics as Array<Record<string, unknown>>).find((d) => d.code === "W_DOOR_CLEARANCE")!;
    expect(vd.rule).toEqual(door.rule);
    // `W_ROOM_DISCONNECTED` reads no ruleset number.
    const tiny = (await call(client, "lint", { source: TINY })).diagnostics as Array<Record<string, unknown>>;
    const disconnected = tiny.find((d) => d.code === "W_ROOM_DISCONNECTED")!;
    expect(disconnected).not.toHaveProperty("rule");
  });

  it("a clearance warning carries its figures in `values`; a code that declares none has no such key (AF125)", async () => {
    const source = `plan "P" { units mm
furniture wc id=pan at (0,0) size 400x700
furniture basin at (500,0) size 600x450
room at (4000,0) size 900x900 }`;
    const client = await connect();
    for (const tool of ["lint", "validate"]) {
      const ds = (await call(client, tool, { source })).diagnostics as Array<Record<string, unknown>>;
      expect(ds.find((d) => d.code === "W_WC_SIDE_CLEARANCE")!.values, tool).toEqual({
        subject: { kind: "furniture", id: "pan", authored: true },
        measured_mm: 300,
        limit_mm: 400,
        residual_mm: 100,
        other: { kind: "furniture", id: "basin_2", authored: false },
      });
      const rest = ds.filter((d) => d.code === "W_ROOM_TOO_SMALL");
      expect(rest.length, tool).toBeGreaterThan(0);
      for (const d of rest) expect(d, tool).not.toHaveProperty("values");
    }
  });

  it("a `W_ANNOTATION_OVERLAP` warning says what overprints what in `overprint`; others carry none (AL6)", async () => {
    const client = await connect();
    for (const tool of ["lint", "validate"]) {
      const ds = (await call(client, tool, { source: LABEL_OVER_WC })).diagnostics as Array<Record<string, unknown>>;
      const overlap = ds.find((d) => d.code === "W_ANNOTATION_OVERLAP")!;
      expect(overlap.overprint, tool).toEqual({
        subject: { kind: "room-label", room: "r_bath", text: "Bathroom" },
        over: [
          { kind: "symbol", id: "wc_2", parts: ["name"] },
          { kind: "symbol", id: "basin_3", parts: ["name"] },
          { kind: "door-swing", id: "d_bath", parts: ["area"] },
        ],
      });
      for (const d of ds) if (d.code !== "W_ANNOTATION_OVERLAP") expect(d, tool).not.toHaveProperty("overprint");
    }
  });

  it("an unknown profile is an arguments failure naming the real ones, as the CLI refuses it (RM9.18)", async () => {
    const out = await call(await connect(), "lint", { source: NARROW_DOOR, profile: "no-such-profile" });
    expect(out).toMatchObject({ ok: false, error_kind: "arguments", diagnostics: [] });
    expect(out.error as string).toContain('unknown lint profile "no-such-profile"');
    expect(out.error as string).toContain("residential-basic");
  });

  it("a plan that does not compile is a source failure with its errors, never an empty all-clear (RM9.18)", async () => {
    const client = await connect();
    const out = await call(client, "lint", { source: 'plan "Bad" { room at (0,0) size 0x0 }' });
    expect(out).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(out)).toEqual(["E_ROOM_SIZE"]);
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "lint")?.description ?? "",
    )?.[1];
    expect(example, "lint's description carries an example call").toBeDefined();
    expect(await call(client, "lint", JSON.parse(example as string))).toMatchObject({ ok: true });
  });

  it("a plan that resolves but overruns the drawing budget still gets its warnings, as `arch lint` gives them", async () => {
    // 210 `notes` lines: over the note-line budget, an error only `compile()` raises (E_DRAWING_LIMIT).
    const notes = Array.from({ length: 210 }, (_, i) => `  notes "Note ${i}."`).join("\n");
    const source = CLEAN.replace(/\}\n$/, `${notes}\n}\n`);
    const client = await connect();
    expect(codes(await call(client, "compile", { source }))).toContain("E_DRAWING_LIMIT");
    const out = await call(client, "lint", { source });
    expect(out.ok).toBe(true);
    expect("error_kind" in out).toBe(false);
    expect(codes(out)).not.toContain("E_DRAWING_LIMIT");
  });
});

// ---------------------------------------------------------------------------
// suggest
// ---------------------------------------------------------------------------

describe("suggest tool", () => {
  it("returns ready-to-paste statements as DATA for a plan with no openings", async () => {
    const out = await call(await connect(), "suggest", { source: NO_DOORS });
    expect(out.ok).toBe(true);
    const suggestions = out.suggestions as Array<{
      problem: string;
      code: string;
      roomId?: string;
      candidates: Array<{ insertText: string; rationale: string }>;
    }>;
    expect(suggestions.map((s) => s.code)).toEqual(expect.arrayContaining(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"]));
    for (const s of suggestions) {
      expect(s.candidates.length).toBeGreaterThan(0);
      for (const c of s.candidates) {
        // Advisory, never applied (ADR 0005): each candidate is source text plus a reason.
        expect(c.insertText).toMatch(/^(door|window|opening) on /);
        expect(c.rationale.length).toBeGreaterThan(0);
      }
    }
    // The suggestions are advisory only — the source is not rewritten for us.
    expect(out.source).toBeUndefined();
  });

  it("a plan that does not compile is a source failure, never an empty all-clear; the example gets an entrance (RM9.18)", async () => {
    const client = await connect();
    const out = await call(client, "suggest", { source: 'plan "Bad" { room at (0,0) size 0x0 }' });
    expect(out).toMatchObject({ ok: false, error_kind: "source", suggestions: [] });
    expect(codes(out)).toEqual(["E_ROOM_SIZE"]);
    const description = (await client.listTools()).tools.find((t) => t.name === "suggest")?.description ?? "";
    expect(description).toContain("On a flat plan");
    const example = /Example: (\{.*?\})\. /.exec(description)?.[1];
    expect(example, "suggest's description carries an example call").toBeDefined();
    const answer = await call(client, "suggest", JSON.parse(example as string));
    expect(answer.ok).toBe(true);
    // A walled room with no door: an entrance, ready to paste.
    const found = answer.suggestions as Array<{ code: string }>;
    expect(found.map((x) => x.code)).toContain("W_NO_ENTRANCE");
    const { source } = JSON.parse(example as string) as { source: string };
    const commented = await call(client, "suggest", { source: source + " # }" });
    expect(commented.suggestions).toMatchObject([{ code: "W_NO_ENTRANCE", insertAt: source.lastIndexOf("}") }]);
  });

  it("returns an empty list for a plan with nothing to suggest", async () => {
    const out = await call(await connect(), "suggest", { source: CLEAN });
    expect(out.suggestions).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// complete
// ---------------------------------------------------------------------------

describe("complete tool", () => {
  it("returns scoped items at an offset inside a plan body", async () => {
    const out = await call(await connect(), "complete", { source: CLEAN, at: CLEAN.indexOf("room id=r1") });
    expect(out.ok).toBe(true);
    const items = out.items as Array<{ label: string; kind: string }>;
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(typeof i.label).toBe("string");
    expect(items.map((i) => i.label)).toContain("room");
  });

  it("offers nothing in a comment, and only variables and functions in a label's `{…}` (RM9.561)", async () => {
    const source = 'plan "P" {\n  # note \n  let w = 3000\n  room at (0,0) size w x w label "{w}"\n}';
    const client = await connect();
    expect((await call(client, "complete", { source, at: source.indexOf("note") + 5 })).items).toEqual([]);
    const { items } = await call(client, "complete", { source, at: source.indexOf('"{') + 2 });
    expect(new Set((items as Array<{ kind: string }>).map((i) => i.kind))).toEqual(new Set(["function", "variable"]));
  });

  it("a degenerate offset past the end of the source still answers structurally", async () => {
    const client = await connect();
    for (const at of [0, CLEAN.length, CLEAN.length + 100_000]) {
      const out = await call(client, "complete", { source: CLEAN, at });
      expect(out.ok).toBe(true);
      expect(Array.isArray(out.items)).toBe(true);
    }
  });

  it("the example in its description is a valid call that offers the statement keywords (RM9.18)", async () => {
    const client = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "complete")?.description ?? "",
    )?.[1];
    expect(example, "complete's description carries an example call").toBeDefined();
    const out = await call(client, "complete", JSON.parse(example as string));
    expect(out.ok).toBe(true);
    expect((out.items as Array<{ label: string }>).map((i) => i.label)).toContain("room");
  });

  it("counts its offset in UTF-16 units, as its schema says, not UTF-8 bytes (RM9.186)", async () => {
    const client = await connect();
    const tool = (await client.listTools()).tools.find((t) => t.name === "complete");
    const at = (tool!.inputSchema.properties as Record<string, { description?: string }>).at?.description;
    expect(at).toMatch(/UTF-16 units, not bytes/);
    expect(tool?.description).not.toMatch(/byte/i);
    const before = 'plan "住宅🏠" {\n  furniture ';
    const source = `${before}sofa at (0,0) size 1800x800\n  room at (0,0) size 5000x4000 label "Room"\n}\n`;
    const labels = async (offset: number): Promise<string[]> =>
      ((await call(client, "complete", { source, at: offset })).items as Array<{ label: string }>).map((i) => i.label);
    expect(await labels(before.length)).toContain("sofa");
    expect(await labels(Buffer.byteLength(before, "utf8"))).not.toContain("sofa");
  });

  it("completes against an unparseable source without throwing", async () => {
    const out = await call(await connect(), "complete", { source: 'plan "X" { room at (', at: 20 });
    expect(out.ok).toBe(true);
    expect(Array.isArray(out.items)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// explain
// ---------------------------------------------------------------------------

describe("explain tool", () => {
  it("returns the catalogue entry, the example and its fixed pair, as `explain --json` does", async () => {
    const out = await call(await connect(), "explain", { code: "e_room_size" });
    expect(out.ok).toBe(true);
    expect(out.code).toBe("E_ROOM_SIZE");
    const entry = out.entry as Record<string, string>;
    expect(entry).toEqual(ERROR_CATALOG.E_ROOM_SIZE);
    expect(entry.severity).toBe("error");
    for (const k of ["message", "cause", "fix", "example", "fixed"]) expect(entry[k], k).toBeTruthy();
    // The pair itself (the fixed half compiles without the code) is the core's test,
    // test/error-catalog-examples.test.ts; here it is enough that the tool carries both halves.
    expect(entry.fixed).not.toBe(entry.example);
  });

  it("an unknown code is data, never an exception", async () => {
    const client = await connect();
    expect(await call(client, "explain", { code: "E_NOPE" })).toEqual({
      ok: false,
      error_kind: "arguments",
      code: "E_NOPE",
    });
    // A name the prototype chain carries is not an entry either.
    expect(await call(client, "explain", { code: "constructor" })).toEqual({
      ok: false,
      error_kind: "arguments",
      code: "CONSTRUCTOR",
    });
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "explain")?.description ?? "",
    )?.[1];
    expect(example, "explain's description carries an example call").toBeDefined();
    expect(await call(client, "explain", JSON.parse(example as string))).toMatchObject({
      ok: true,
      code: "E_ROOM_SIZE",
    });
  });

  it("a malformed argument is an error result", async () => {
    const result = (await (await connect()).callTool({ name: "explain", arguments: { code: 42 } })) as {
      isError?: boolean;
    };
    expect(result.isError).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// repair
// ---------------------------------------------------------------------------

describe("repair tool", () => {
  it("pushes furniture out of a wall and reports the change log + new source", async () => {
    const out = await call(await connect(), "repair", { source: FURNITURE_IN_WALL });
    expect(out.ok).toBe(true);
    expect(out.changed).toBe(true);
    const changes = out.changes as Array<{ id: string; kind: string; from: unknown; to: unknown; reason: string }>;
    expect(changes.length).toBeGreaterThan(0);
    expect(changes[0]!.kind).toBe("moved");
    expect(changes[0]!.reason).toMatch(/wall/);
    // The corrected source is returned, never applied for us — and it clears the fault.
    const repaired = out.source as string;
    expect(repaired).not.toBe(FURNITURE_IN_WALL);
    const after = await call(await connect(), "lint", { source: repaired });
    expect(codes(after)).not.toContain("W_FURNITURE_WALL_COLLISION");
    expect(out.unresolved).toEqual([]);
  });

  it("a plan that does not compile is a source failure, untouched, with its errors (RM9.18)", async () => {
    const client = await connect();
    const bad = 'plan "Bad" { room at (0,0) size 0x0 }';
    const out = await call(client, "repair", { source: bad });
    expect(out).toMatchObject({ ok: false, error_kind: "source", changed: false, changes: [], source: bad });
    expect(codes(out)).toEqual(["E_ROOM_SIZE"]);
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "repair")?.description ?? "",
    )?.[1];
    expect(example, "repair's description carries an example call").toBeDefined();
    expect(await call(client, "repair", JSON.parse(example as string))).toMatchObject({ ok: true, changed: false });
  });

  it("leaves a sound plan untouched (`changed:false`, byte-identical source)", async () => {
    const out = await call(await connect(), "repair", { source: CLEAN });
    expect(out.changed).toBe(false);
    expect(out.source).toBe(CLEAN);
    expect(out.changes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// finish
// ---------------------------------------------------------------------------

describe("finish tool", () => {
  it("adds the sheet statements the plan lacks and returns the change log + new source", async () => {
    const out = await call(await connect(), "finish", { source: CLEAN });
    expect(out.ok).toBe(true);
    expect(out.changed).toBe(true);
    const changes = out.changes as Array<{ stage: string; kind: string; statement: string; text: string }>;
    expect(changes.every((c) => c.kind === "added")).toBe(true);
    expect(changes.map((c) => c.statement)).toContain("paper");
    const finished = out.source as string;
    expect(finished).toContain("paper A");
    // The result is returned, never applied for us — and it is a clean, fitted sheet.
    const after = await call(await connect(), "validate", { source: finished });
    expect(after.ok).toBe(true);
    expect(codes(after)).not.toContain("W_SCALE_OVERFLOW");
    expect(codes(after)).not.toContain("W_DRAWING_OVERFLOW");
  });

  it("is a fixpoint: finishing the result changes nothing (`changed:false`, byte-identical)", async () => {
    const client = await connect();
    const once = (await call(client, "finish", { source: CLEAN })).source as string;
    const twice = await call(client, "finish", { source: once });
    expect(twice.changed).toBe(false);
    expect(twice.source).toBe(once);
    expect(twice.changes).toEqual([]);
  });

  it("`reissue` replaces a paper the drawing does not fit; without it the sheet is kept", async () => {
    const client = await connect();
    const tight = CLEAN.replace("{\n", "{\n  paper A4\n  scale 1:5\n");
    expect(tight).not.toBe(CLEAN);
    const kept = await call(client, "finish", { source: tight, only: "sheet" });
    expect(kept.changed).toBe(false);
    expect(kept.source).toBe(tight);
    const why = (kept.unresolved as Array<{ reason: string }>).map((u) => u.reason).join("\n");
    // The argument this tool takes, never the CLI's flag (RM9.933).
    expect(why).toContain("`reissue: true`");
    expect(why).not.toMatch(/--[a-z]/);
    const reissued = await call(client, "finish", { source: tight, reissue: true });
    expect(reissued.changed).toBe(true);
    expect((reissued.changes as Array<{ kind: string }>).some((c) => c.kind === "replaced")).toBe(true);
  });

  it("`only` runs one stage: `furnish` writes furniture and no sheet statement, `sheet` the reverse", async () => {
    const client = await connect();
    const empty = `plan "Empty" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4200,0) (4200,3600) (0,3600) close }
  room id=r at (0,0) size 4200x3600 label "Bedroom" uses bedroom
  door id=d on w at 85% width 900 swing in
}
`;
    const furnished = await call(client, "finish", { source: empty, only: "furnish" });
    const fc = furnished.changes as Array<{ stage: string; statement: string; room?: string }>;
    expect(furnished.changed).toBe(true);
    expect(fc.every((c) => c.stage === "furnish" && c.statement === "furniture" && c.room === "r")).toBe(true);
    expect(furnished.source as string).toContain("furniture bed in r anchor");
    expect(furnished.source as string).not.toContain("paper");
    const sheeted = await call(client, "finish", { source: empty, only: "sheet" });
    expect((sheeted.changes as Array<{ stage: string }>).every((c) => c.stage === "sheet")).toBe(true);
    expect(sheeted.source as string).not.toContain("furniture");
    const both = await call(client, "finish", { source: empty });
    const stages = (both.changes as Array<{ stage: string }>).map((c) => c.stage);
    expect(stages.lastIndexOf("furnish")).toBeLessThan(stages.indexOf("sheet"));
    expect(stages).toContain("furnish");
    const bad = await client.callTool({ name: "finish", arguments: { source: empty, only: "roof" } });
    expect(bad.isError).toBe(true);
  });

  it("names a room left empty for its use, with `ok:true` and `changed:false`", async () => {
    const hall = `plan "Hall" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4200,0) (4200,3600) (0,3600) close }
  room id=r at (0,0) size 4200x3600 label "Hall" uses hall
  door id=d on w at 85% width 900 swing in
}
`;
    const out = await call(await connect(), "finish", { source: hall, only: "furnish" });
    expect(out).toMatchObject({ ok: true, changed: false, changes: [], source: hall });
    const notes = out.unresolved as Array<{ room?: string; reason: string; scope?: string }>;
    expect(notes.map((u) => u.room)).toEqual(["r"]);
    expect(notes[0]!.scope).toBe("outside-table");
    expect(notes[0]!.reason).toContain("its use `hall` has no row");
  });

  it("a plan that does not compile comes back untouched with `ok:false`", async () => {
    const broken = 'plan "X" {\n  room at (0,0) size\n}\n';
    const client = await connect();
    const out = await call(client, "finish", { source: broken });
    expect(out.ok).toBe(false);
    expect(out.error_kind).toBe("source"); // RM9.18: with its errors, for a hand edit
    expect(codes(out).length).toBeGreaterThan(0);
    expect(out.changed).toBe(false);
    expect(out.source).toBe(broken);
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "finish")?.description ?? "",
    )?.[1];
    expect(example, "finish's description carries an example call").toBeDefined();
    expect(await call(client, "finish", JSON.parse(example as string))).toMatchObject({ ok: true, changed: true });
  });
});

// ---------------------------------------------------------------------------
// fix — all four branches of the bounded fixpoint
// ---------------------------------------------------------------------------

/** A door declared 1200 mm clear of the shell: it names the one wall there is, so the
 *  off-wall fix is `machine-applicable` and the fixpoint converges on it. */
const OFF_WALL = `plan "Off" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r1 at (0,0) size 5000x4000 label "Living" uses living
  door id=d1 at (2000,5200) width 900 wall exterior hinge left swing in
}
`;

/** A door equidistant from two parallel partitions: `nearestWall` ties, so the fix
 *  downgrades to `maybe-incorrect` — applied only on the `unsafe` path. */
const AMBIGUOUS = `plan "Tie" {
  wall id=wa partition thickness 100 { (0,0) (4000,0) }
  wall id=wb partition thickness 100 { (0,2000) (4000,2000) }
  room id=r1 at (0,0) size 4000x2000 label "Living" uses living
  door id=d1 at (2000,1000) width 900 hinge left swing in
}
`;

/** A zero-width door: its only fix is `has-placeholders` (`width <positive-number>`),
 *  a tier `applyFixes` NEVER applies — so the fixpoint has nothing to do. */
const PLACEHOLDER_ONLY = `plan "Ph" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r1 at (0,0) size 5000x4000 label "Living" uses living
  door id=d1 at (2000,4000) width 0 wall exterior hinge left swing in
}
`;

/**
 * A door written 25 mm past a meeting wall (card SR.17): `E_OPENING_NIB` carries two
 * `maybe-incorrect` moves over one span, nearer first (`at 2050`, 525 mm away, then `at 950`,
 * 575 mm away), and `rankFixes` keeps that order (RM9.1095) though the second is the shorter edit.
 */
const NIB_TWO_WAYS = `plan "nib-two-ways" {
  units mm
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  walls from rooms exterior 200 partition 100
  wall id=t partition thickness 100 { (4000,1500) (7000,1500) }
  door between a and b at 1525 from start width 800
}
`;

/** With the original regression input the door fix is safe, but deleting the first chair
 * would invalidate `facing chair_3`. Even unsafe mode should never propose that deletion. */
const NUMBERED_CHAIRS = `plan "Roll" {
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Living" uses living
  door id=d1 at (2000,4700) width 900 wall shell
  furniture dining_table at (3500,1000) size 2000x2000
  furniture chair at (4275,1050) size 450x450
  furniture chair at (975,600) size 450x450
  furniture tv_unit at (600,2600) size 1200x400 facing chair_3
}
`;

/** Swapping the bed to its catalogue footprint moves its right edge from x=2500 to
 * x=2000, left of the TV's centre at x=2250. The unsafe pass must roll back both
 * that swap and the off-wall door's otherwise safe move. */
const ROLLBACK = `plan "Roll" {
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Living" uses living
  door id=d1 at (2000,4700) width 900 wall shell
  furniture id=b bed at (500,600) size 2000x1500
  furniture tv_unit at (1650,3000) size 1200x400 facing b
}
`;

/**
 * The wall nearest the off-wall door is `id=exterior`, which is also the category of the second wall, so
 * `on exterior at …` would match two walls and raise `E_ATTACH_WALL_REF`. No fix is offered (RM9.637).
 */
const BLOCKED_OFF_WALL = `plan "Roll" {
  wall id=exterior exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  wall exterior thickness 200 { (8000,0) (12000,0) }
  room id=r1 at (0,0) size 5000x4000 label "Living" uses living
  door id=d1 at (2000,5200) width 900 hinge left swing in
}
`;

describe("fix tool (bounded fixpoint)", () => {
  it("(i) converges on machine-applicable fixes and re-validates clean", async () => {
    const client = await connect();
    expect(codes(await call(client, "compile", { source: OFF_WALL }))).toContain("W_DOOR_OFF_WALL");

    const out = await call(client, "fix", { source: OFF_WALL });
    expect(out.ok).toBe(true);
    expect(out.passes).toBe(1);
    const applied = out.applied as Array<{ code?: string; title: string; applicability: string }>;
    expect(applied).toHaveLength(1);
    expect(applied[0]!.code).toBe("W_DOOR_OFF_WALL");
    expect(applied[0]!.applicability).toBe("machine-applicable");
    // The rewrite is the attachment form, and the warning it fixed is gone.
    const fixed = out.source as string;
    expect(fixed).toContain("on exterior_1 at ");
    expect(codes(await call(client, "compile", { source: fixed }))).not.toContain("W_DOOR_OFF_WALL");
    // Idempotent: a second pass over the output finds nothing left to do.
    const again = await call(client, "fix", { source: fixed });
    expect(again.passes).toBe(0);
    expect(again.source).toBe(fixed);
  });

  it("(ii) reports a structured no-op when nothing is machine-applicable", async () => {
    const client = await connect();
    // A sound plan: no fix-bearing diagnostics at all.
    const clean = await call(client, "fix", { source: CLEAN });
    expect(clean).toMatchObject({ ok: true, passes: 0, applied: [], skipped: [], source: CLEAN });

    // A plan whose ONLY fix is `has-placeholders` — offered, never applied.
    const placeholder = await call(client, "fix", { source: PLACEHOLDER_ONLY });
    expect(placeholder.ok).toBe(false); // E_DOOR_WIDTH survives, honestly reported
    expect(placeholder.error_kind).toBe("source"); // RM9.18: the surviving error, for a hand edit
    expect(codes(placeholder)).toEqual(["E_DOOR_WIDTH"]);
    expect(placeholder.passes).toBe(0);
    expect(placeholder.applied).toEqual([]);
    expect(placeholder.source).toBe(PLACEHOLDER_ONLY);
  });

  it("the example in its description is a structured no-op (RM9.18)", async () => {
    const client = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "fix")?.description ?? "",
    )?.[1];
    expect(example, "fix's description carries an example call").toBeDefined();
    expect(await call(client, "fix", JSON.parse(example as string))).toMatchObject({
      ok: true,
      passes: 0,
      applied: [],
    });
  });

  it("(iii) `unsafe` widens the gate to the maybe-incorrect tier", async () => {
    const client = await connect();
    const safe = await call(client, "fix", { source: AMBIGUOUS });
    expect(safe.passes).toBe(0);
    expect(safe.applied).toEqual([]);
    expect(safe.source).toBe(AMBIGUOUS);

    const unsafe = await call(client, "fix", { source: AMBIGUOUS, unsafe: true });
    expect(unsafe.passes).toBe(1);
    const applied = unsafe.applied as Array<{ applicability: string }>;
    expect(applied).toHaveLength(1);
    expect(applied[0]!.applicability).toBe("maybe-incorrect");
    expect(unsafe.source).not.toBe(AMBIGUOUS);
    expect(unsafe.source as string).toContain("on wa at 50%");
  });

  it("(v) of two alternatives on one diagnostic, applies the one `archlang fix --unsafe` takes (SR.17)", async () => {
    const client = await connect();
    // Precondition, read off the `compile` tool: one diagnostic, two alternatives, and
    // `rankFixes` takes the nearer one, which is not the shorter edit.
    type JsonFix = Omit<FixSuggestion, "edits"> & { edits: Array<{ span: [number, number]; newText: string }> };
    const diags = (
      (await call(client, "compile", { source: NIB_TWO_WAYS })).diagnostics as Array<{
        code?: string;
        fixes?: JsonFix[];
      }>
    ).filter((d) => d.code === "E_OPENING_NIB");
    expect(diags).toHaveLength(1);
    const fixes = (diags[0]!.fixes ?? []).map(
      (f): FixSuggestion => ({
        ...f,
        edits: f.edits.map((e) => ({ span: { start: e.span[0], end: e.span[1] }, newText: e.newText })),
      }),
    );
    const texts = (fs: FixSuggestion[]) => fs.map((f) => f.edits.map((e) => e.newText).join());
    expect(texts(fixes)).toEqual(["at 2050 from start", "at 950 from start"]);
    expect(texts(rankFixes(fixes))).toEqual(["at 2050 from start", "at 950 from start"]);
    // The control: ranked by the edit alone, as any other fix is, the farther one would come first.
    expect(texts(rankFixes(fixes.map((f) => ({ ...f, fixId: "other" }))))[0]).toBe("at 950 from start");

    const out = await call(client, "fix", { source: NIB_TWO_WAYS, unsafe: true });
    const dir = mkdtempSync(join(tmpdir(), "mcp-fix-ranked-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, NIB_TWO_WAYS, "utf8");
      const cli = await runFreshCli(["fix", file, "--unsafe", "--dry-run", "--json"]);
      expect(cli.stdout, cli.stderr).not.toBe("");
      const arch = JSON.parse(cli.stdout) as Record<string, unknown>;
      // Both clear the error: the CLI exits 0 and both say `ok`.
      expect(cli.status, cli.stderr).toBe(0);
      expect([out.ok, arch.ok]).toEqual([true, true]);
      // The same fix, the same nothing-skipped, the same edited source.
      expect(out.applied).toEqual(arch.applied);
      expect(out.skipped).toEqual(arch.skipped);
      expect(out.skipped).toEqual([]);
      expect(out.output_hash).toBe(arch.output_hash);
      expect(out.source as string).toContain("door between a and b at 2050 from start width 800");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("keeps a later facing target while fixing the door, even with unsafe enabled", async () => {
    const client = await connect();
    const out = await call(client, "fix", { source: NUMBERED_CHAIRS, unsafe: true });
    expect(out).toMatchObject({
      ok: true,
      passes: 1,
      applied: [{ code: "W_DOOR_OFF_WALL", applicability: "machine-applicable" }],
    });
    expect(out.source).toContain("furniture chair at (4275,1050)");
    expect(out.source).toContain("facing chair_3");
    const fixed = await call(client, "compile", { source: out.source });
    expect(fixed.ok).toBe(true);
    expect(codes(fixed)).not.toContain("W_DOOR_OFF_WALL");
    const broken = NUMBERED_CHAIRS.replace("  furniture chair at (4275,1050) size 450x450\n", "");
    expect(codes(await call(client, "compile", { source: broken }))).toContain("E_FACING_TARGET");
  });

  it("(iv) rolls back a pass that would RAISE the error count", async () => {
    const client = await connect();
    // Precondition: the plan has fixes and zero errors…
    const before = await call(client, "compile", { source: ROLLBACK });
    expect(before.ok).toBe(true);
    const diags = before.diagnostics as Array<{ code?: string; severity: string; fix?: unknown }>;
    expect(diags.some((d) => d.code === "W_DOOR_OFF_WALL")).toBe(true);
    expect(diags.every((d) => d.severity !== "error")).toBe(true);

    // The door alone is safe. Only the unsafe pass also swaps the bed dimensions.
    const safe = await call(client, "fix", { source: ROLLBACK });
    expect(safe).toMatchObject({
      ok: true,
      passes: 1,
      applied: [{ code: "W_DOOR_OFF_WALL", applicability: "machine-applicable" }],
    });
    expect(codes(await call(client, "compile", { source: safe.source }))).not.toContain("W_DOOR_OFF_WALL");

    // Adding the size swap would introduce an error, so the guard reverts the whole pass.
    const out = await call(client, "fix", { source: ROLLBACK, unsafe: true });
    expect(out.passes).toBe(0);
    expect(out.applied).toEqual([]);
    expect(out.source).toBe(ROLLBACK); // byte-identical: nothing was written
    expect(out.ok).toBe(true); // the UNCHANGED source is still error-free

    // Proof the guard is what saved us: applying that same fix by hand errors.
    const wouldBe = ROLLBACK.replace("2000x1500", "1500x2000");
    const broken = await call(client, "compile", { source: wouldBe });
    expect(broken.ok).toBe(false);
    expect(codes(broken)).toContain("E_FACING_MISS");
  });

  it("(iv b) offers no move onto a wall name that would match two walls (RM9.637)", async () => {
    const client = await connect();
    const out = await call(client, "fix", { source: BLOCKED_OFF_WALL });
    expect(out).toMatchObject({ ok: true, passes: 0, applied: [], source: BLOCKED_OFF_WALL });
    expect(out.unfixedWarnings).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        message: 'Door "d1" does not lie on any wall',
        reason: "hint only: The wall name is ambiguous.",
      }),
    );
    // The move it does not offer is the one that errs.
    const moved = BLOCKED_OFF_WALL.replace("at (2000,5200)", "on exterior at 66.667%");
    expect(codes(await call(client, "compile", { source: moved }))).toContain("E_ATTACH_WALL_REF");
  });

  it("(vii) applies a lint warning's machine-applicable fix, as `archlang fix` does (RM9.126 (7))", async () => {
    // A room whose use is read from an alias ("Powder" → wc): `W_ALIAS_MATCH` is a lint warning, not a
    // compile diagnostic, and its fix writes the use out.
    const ALIAS = `plan "t" {
  units mm
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "Powder"
  door id=d on exterior at 20% width 900
}
`;
    const client = await connect();
    const out = await call(client, "fix", { source: ALIAS });
    expect(out).toMatchObject({ ok: true, passes: 1 });
    expect((out.applied as Array<{ code?: string }>).map((a) => a.code)).toEqual(["W_ALIAS_MATCH"]);
    expect(out.source as string).toContain('label "Powder" uses wc');
    const dir = mkdtempSync(join(tmpdir(), "mcp-fix-lint-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, ALIAS, "utf8");
      const cli = await runFreshCli(["fix", file, "--dry-run", "--json"]);
      expect(cli.stdout, cli.stderr).not.toBe("");
      const arch = JSON.parse(cli.stdout) as Record<string, unknown>;
      // The same fix, the same nothing-skipped, the same edited source.
      expect(out.applied).toEqual(arch.applied);
      expect(out.skipped).toEqual(arch.skipped);
      expect(out.output_hash).toBe(arch.output_hash);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("(vi) with nothing applied, explains each warning it left as `archlang fix --json` does (RM9.94)", async () => {
    const client = await connect();
    const out = await call(client, "fix", { source: AMBIGUOUS });
    expect(out.applied).toEqual([]);
    type Unfixed = { code?: string; message: string; reason: string };
    const unfixed = out.unfixedWarnings as Unfixed[];
    expect(unfixed).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        reason: expect.stringContaining("needs review (`unsafe:true`): "),
      }),
    );
    const dir = mkdtempSync(join(tmpdir(), "mcp-fix-unfixed-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, AMBIGUOUS, "utf8");
      const cli = await runFreshCli(["fix", file, "--dry-run", "--json"]);
      expect(cli.stdout, cli.stderr).not.toBe("");
      // Compile's warnings and lint's alike, as the CLI lists them (RM9.126 (7); until then this tool
      // listed the compile diagnostics alone).
      const arch = (JSON.parse(cli.stdout) as { unfixedWarnings: Unfixed[] }).unfixedWarnings;
      expect(unfixed).toEqual(inToolWords(arch));
      expect(unfixed.map((w) => w.code)).toContain("W_ROOM_DISCONNECTED");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // A run that applies a fix explains nothing, as the CLI's does not.
    expect(await call(client, "fix", { source: AMBIGUOUS, unsafe: true })).not.toHaveProperty("unfixedWarnings");
    // A rolled-back pass is the reason its admissible fix was not applied.
    expect(await call(client, "fix", { source: ROLLBACK, unsafe: true })).toMatchObject({
      unfixedWarnings: expect.arrayContaining([
        expect.objectContaining({
          code: "W_DOOR_OFF_WALL",
          reason: "pass 1 would raise the error count 0 → 1; rolled back",
        }),
      ]),
    });
  }, 30000);
});

// ---------------------------------------------------------------------------
// compile — the shim's own input/output shaping
// ---------------------------------------------------------------------------

describe("compile tool", () => {
  it.runIf(HAS_RESVG)("strict withholds the image on a PNG-only glyph warning", async () => {
    const source = CLEAN.replace('label "Living"', 'label "ห้องครัว"');
    const client = await connect();
    const result = await pngCall(client, { source, format: "png", strict: true });
    expect(result.content.map((block) => block.type)).toEqual(["text"]);
    expect(payload(result)).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(payload(result))).toEqual(["W_GLYPH_UNSUPPORTED"]);
  });
  it("strict keeps the compiler's warning once per unhosted door and the independent lint findings", async () => {
    const client = await connect();
    const source = `plan "Door" {
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Living" uses living
  door id=d at (3000,4000) width 900 wall nosuch
}`;
    const code = "W_DOOR_OFF_WALL";
    const plain = await call(client, "compile", { source });
    expect(codes(plain)).toEqual([code]);
    expect(codes(await call(client, "lint", { source }))).toContain(code);
    const strict = await call(client, "compile", { source, strict: true });
    expect(strict).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(strict)).toContain("W_NO_ENTRANCE");
    expect((strict.diagnostics as { code: string }[]).filter((d) => d.code === code)).toEqual(plain.diagnostics);
  });

  it("strict refuses new output on compile and lint warnings, while clean output is identical", async () => {
    const client = await connect();
    for (const [source, code] of [
      [TINY, "W_ROOM_DISCONNECTED"],
      ['plan "Empty" {}', "W_EMPTY_PLAN"],
    ] as const) {
      const plain = await call(client, "compile", { source });
      expect(plain.ok).toBe(true);
      expect(await call(client, "compile", { source, strict: false })).toEqual(plain);
      for (const format of ["svg", "txt", "json", "png"]) {
        const result = await pngCall(client, { source, format, strict: true });
        const out = payload(result);
        expect(out).toMatchObject({ ok: false, format, error_kind: "source" });
        expect(codes(out)).toContain(code);
        expect(out).not.toHaveProperty("output");
        expect(out).not.toHaveProperty("pages");
        expect(result.content.map((block) => block.type)).toEqual(["text"]);
      }
    }
    const plain = await call(client, "compile", { source: CLEAN });
    expect(plain.ok).toBe(true);
    expect(await call(client, "compile", { source: CLEAN, strict: true })).toEqual(plain);
  });
  it("a level the plan lacks is refused before strict reads the source, as the CLI orders it", async () => {
    const client = await connect();
    for (const strict of [false, true]) {
      const out = await call(client, "compile", { source: TINY, level: 9, strict });
      expect(out).toMatchObject({ ok: false, error_kind: "arguments", error: "no level 9 in this plan" });
    }
    // With a valid argument the same strict call still reports the source.
    expect(await call(client, "compile", { source: TINY, strict: true })).toMatchObject({
      ok: false,
      error_kind: "source",
    });
  });
  it("accepts `plan_json` instead of `source`", async () => {
    const out = await call(await connect(), "compile", {
      plan_json: {
        plan: "FromJson",
        rooms: [{ id: "r1", x: 0, y: 0, width: 4000, height: 3000, label: "Living" }],
        walls: [],
        openings: [],
        furniture: [],
      },
    });
    expect(out.ok).toBe(true);
    expect(out.output as string).toContain("<svg");
    expect(out.output as string).toContain("Living");
  });

  it("refuses `source` and `plan_json` together: it drew one and dropped the other (RM9.548)", async () => {
    const out = await call(await connect(), "compile", { source: CLEAN, plan_json: planToJson(TWO_ROOMS).json });
    expect(out).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: "pass `source` or `plan_json`, not both",
      diagnostics: [],
    });
    expect(out.output).toBeUndefined();
  });

  it("names a `plan_json` key nothing reads, on success, under strict and beside an error (RM9.548)", async () => {
    const client = await connect();
    const plan = planToJson(CLEAN).json as unknown as Record<string, unknown>;
    const plain = await call(client, "compile", { plan_json: plan });
    const extra = { ...plan, doors: [{ x: 1 }] };
    const out = await call(client, "compile", { plan_json: extra });
    expect(out.ok).toBe(true);
    expect(out.output).toBe(plain.output);
    const [first, ...rest] = out.diagnostics as Array<{ code: string; message: string }>;
    expect(first).toMatchObject({ code: "W_JSON_UNKNOWN_KEY", severity: "warning" });
    expect(first!.message).toContain("plan JSON /doors: unknown key, ignored; did you mean `openings`");
    expect(rest).toEqual(plain.diagnostics);
    const strict = await call(client, "compile", { plan_json: extra, strict: true });
    expect(strict).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(strict)[0]).toBe("W_JSON_UNKNOWN_KEY");
    const broken = await call(client, "compile", { plan_json: { ...extra, rooms: [{ x: 0 }] } });
    expect(broken.ok).toBe(false);
    expect(codes(broken)).toContain("E_JSON_SCHEMA");
    expect(codes(broken).at(-1)).toBe("W_JSON_UNKNOWN_KEY");
  });

  it("returns Plan-JSON schema errors as diagnostics, never a throw", async () => {
    const out = await call(await connect(), "compile", {
      plan_json: { plan: "Bad", rooms: [{ x: 0, y: 0 }], walls: [], openings: [], furniture: [] },
    });
    expect(out.ok).toBe(false);
    expect(codes(out)).toContain("E_JSON_SCHEMA");
    expect(out.output).toBeUndefined();
  });

  it('format:"txt" renders the zero-dependency ASCII plan, not SVG', async () => {
    const out = await call(await connect(), "compile", { source: TWO_ROOMS, format: "txt" });
    expect(out.ok).toBe(true);
    expect(out.format).toBe("txt");
    const text = out.output as string;
    expect(text).not.toContain("<svg");
    expect(text).toContain("\n");
    // The box-drawing characters are the ASCII backend's signature.
    expect(text).toMatch(/[┼─│]/);
  });

  it("accessible:true adds <title>/role=img and leaves the default byte-identical", async () => {
    const client = await connect();
    const plain = await call(client, "compile", { source: TWO_ROOMS });
    const acc = await call(client, "compile", { source: TWO_ROOMS, accessible: true });
    expect(acc.output as string).toContain("<title");
    expect(acc.output as string).toContain('role="img"');
    // ADR 0009's derived-accessibility law: the DEFAULT output must not shift.
    expect(plain.output as string).not.toContain('role="img"');
    const again = await call(client, "compile", { source: TWO_ROOMS });
    expect(again.output).toBe(plain.output);
  });

  // Backlog A.6: the operable drawing was library-only. Each case is the core's own bytes for the
  // same options, so the arguments are a passthrough and not a second model.
  it("annotate with accessible makes each element a named control, as the library does", async () => {
    const client = await connect();
    const out = (await call(client, "compile", { source: TWO_ROOMS, accessible: true, annotate: true })).output;
    expect(out).toBe(coreCompile(TWO_ROOMS, { noCache: true, accessible: true, annotate: true }).svg);
    const svg = out as string;
    expect(svg.split('role="button"').length).toBe(svg.split("data-arch-primary").length);
    expect(svg).toContain('role="button" tabindex="-1" aria-label="Room ');
    // Without `annotate` there is no control, and without `accessible` there is an anchor but no role.
    expect((await call(client, "compile", { source: TWO_ROOMS, accessible: true })).output).not.toContain("data-arch");
    const anchors = (await call(client, "compile", { source: TWO_ROOMS, annotate: true })).output as string;
    expect(anchors).toBe(coreCompile(TWO_ROOMS, { noCache: true, annotate: true }).svg);
    expect(anchors).toContain("data-arch-primary");
    expect(anchors).not.toContain("role=");
  });

  it("acc_id_prefix names the title and description ids", async () => {
    const client = await connect();
    const args = { source: TWO_ROOMS, accessible: true, annotate: true, acc_id_prefix: "plan-7" };
    const out = (await call(client, "compile", args)).output as string;
    expect(out).toBe(coreCompile(TWO_ROOMS, { noCache: true, annotate: true, accessible: { idPrefix: "plan-7" } }).svg);
    expect(out).toContain('aria-labelledby="plan-7-title plan-7-desc"');
  });

  it("refuses, as it refuses width, an annotate or acc_id_prefix that would do nothing", async () => {
    const client = await connect();
    const refused = async (args: Record<string, unknown>, error: string) => {
      const out = await call(client, "compile", { source: TWO_ROOMS, ...args });
      expect(out, JSON.stringify(args)).toMatchObject({ ok: false, error_kind: "arguments", error, diagnostics: [] });
      expect(out.output).toBeUndefined();
    };
    await refused(
      { format: "json", annotate: true },
      'annotate applies only to format "svg"; drop it for format "json"',
    );
    await refused({ format: "png", annotate: true }, 'annotate applies only to format "svg"; drop it for format "png"');
    await refused({ acc_id_prefix: "plan-7" }, "acc_id_prefix applies only with accessible:true; pass that or drop it");
    await refused(
      { accessible: true, format: "txt", acc_id_prefix: "plan-7" },
      'acc_id_prefix applies only to format "svg"; drop it for format "txt"',
    );
    // No id-safe character: the core would fall back to `arch`, and two drawings told apart by
    // such prefixes would share every id.
    await refused(
      { accessible: true, acc_id_prefix: "平面图" },
      "acc_id_prefix takes only ASCII letters, digits, `_` and `-`, and at least one",
    );
    // …and so would `平面图-1` and `立面图-1`, both reduced to `-1`; and `plan 7` to `plan7`,
    // the id another drawing may already have. A prefix is taken whole or not at all.
    for (const acc_id_prefix of ["平面图-1", "立面图-1", "plan 7", ""])
      await refused(
        { accessible: true, acc_id_prefix },
        "acc_id_prefix takes only ASCII letters, digits, `_` and `-`, and at least one",
      );
  });

  it("acc_id_prefix is at most the 64 characters the core keeps", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const schema = tools.find((t) => t.name === "compile")?.inputSchema as {
      properties: Record<string, { maxLength?: number }>;
    };
    expect(schema.properties.acc_id_prefix?.maxLength).toBe(ACC_ID_PREFIX_MAX);
    const at = "p".repeat(ACC_ID_PREFIX_MAX);
    const out = (await call(client, "compile", { source: TWO_ROOMS, accessible: true, acc_id_prefix: at }))
      .output as string;
    expect(out).toContain(`aria-labelledby="${at}-title ${at}-desc"`);
    // One more is refused by the schema, before anything compiles.
    const over = await client.callTool({
      name: "compile",
      arguments: { source: TWO_ROOMS, accessible: true, acc_id_prefix: `${at}p` },
    });
    expect(over.isError).toBe(true);
    // The core's own limit is the same number: a longer prefix draws exactly what its first 64 do.
    const long = coreCompile(TWO_ROOMS, { noCache: true, accessible: { idPrefix: "p".repeat(65_000) } }).svg;
    expect(long).toBe(coreCompile(TWO_ROOMS, { noCache: true, accessible: { idPrefix: at } }).svg);
  });

  it("rejects drawing options on Plan JSON and accepts the suggested SVG call", async () => {
    const client = await connect();
    const source = 'plan "p" {room at (0,0) size 3000x4000}';
    for (const option of [{ accessible: true }, { overlay: "circulation" }, { overlays: ["headroom", "woflv"] }]) {
      const refused = await call(client, "compile", { source, format: "json", ...option });
      expect(refused).toMatchObject({ ok: false, error_kind: "arguments", diagnostics: [] });
      expect(refused.error).toContain(Object.keys(option)[0]!);
      expect(refused.error).toContain('"svg"');
      expect(refused).not.toHaveProperty("output");
      expect(await call(client, "compile", { source, format: "svg", ...option })).toMatchObject({ ok: true });
    }
    for (const args of [{}, { accessible: false }])
      expect(await call(client, "compile", { source, format: "json", ...args })).toMatchObject({
        ok: true,
        output: planToJson(source).json,
      });
  });

  it("annotate changes nothing for txt, which always compiled with it", async () => {
    const client = await connect();
    const plain = (await call(client, "compile", { source: TWO_ROOMS, format: "txt" })).output as string;
    expect((await call(client, "compile", { source: TWO_ROOMS, format: "txt", annotate: true })).output).toBe(plain);
    expect(plain.length).toBeGreaterThan(50);
  });

  it("overlay:'circulation' draws an opt-in overlay and leaves the default alone", async () => {
    const client = await connect();
    const plain = (await call(client, "compile", { source: TWO_ROOMS })).output as string;
    const overlaid = (await call(client, "compile", { source: TWO_ROOMS, overlay: "circulation" })).output as string;
    expect(overlaid).not.toBe(plain);
    expect(overlaid.length).toBeGreaterThan(plain.length);
    expect(overlaid).toContain("<svg");
  });

  it("overlay:'headroom' draws the clear-height lines under a roof lining, as the CLI's --overlay headroom (RM9.143)", async () => {
    const client = await connect();
    const LOFT = `plan "Loft" {
  wall exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=r at (-100,-100) size 6200x4200 label "Loft"
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;
    const plain = await call(client, "compile", { source: LOFT });
    const lines = await call(client, "compile", { source: LOFT, overlay: "headroom" });
    expect(lines.ok).toBe(true);
    expect(lines.output).not.toBe(plain.output);
    expect(lines.output as string).toContain("1.00 m");
    expect(plain.output as string).not.toContain("1.00 m");
    const dir = mkdtempSync(join(tmpdir(), "mcp-headroom-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, LOFT, "utf8");
      const cli = await runFreshCli(["compile", file, "--overlay", "headroom", "-o", "-"]);
      expect(cli.status, cli.stderr).toBe(0);
      expect(lines.output).toBe(cli.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("overlay:'woflv' draws the WoFlV AREAS table, as the CLI's --overlay woflv (RM9.160)", async () => {
    const client = await connect();
    const LOFT = `plan "Loft" {
  wall exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=r at (-100,-100) size 6200x4200 label "Loft"
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;
    const plain = await call(client, "compile", { source: LOFT });
    const table = await call(client, "compile", { source: LOFT, overlay: "woflv" });
    expect(table.ok).toBe(true);
    expect(table.output).not.toBe(plain.output);
    expect(table.output as string).toContain("WoFlV AREAS");
    expect(table.output as string).toContain("A-AREA-WOFL");
    expect(plain.output as string).not.toContain("WoFlV AREAS");
    const dir = mkdtempSync(join(tmpdir(), "mcp-woflv-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, LOFT, "utf8");
      const cli = await runFreshCli(["compile", file, "--overlay", "woflv", "-o", "-"]);
      expect(cli.status, cli.stderr).toBe(0);
      expect(table.output).toBe(cli.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("overlays:[...] draws several overlays, byte-identical to the CLI's --overlay list (RM9.203)", async () => {
    const client = await connect();
    const LOFT = `plan "Loft" {
  wall exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=r at (-100,-100) size 6200x4200 label "Loft"
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;
    const both = await call(client, "compile", { source: LOFT, overlays: ["woflv", "headroom", "woflv"] });
    expect(both.ok).toBe(true);
    expect(both.output as string).toContain("WoFlV AREAS");
    const one = await call(client, "compile", { source: LOFT, overlay: "woflv" });
    expect(both.output).not.toBe(one.output);
    const headroomOnly = await call(client, "compile", { source: LOFT, overlay: "headroom" });
    expect(both.output).not.toBe(headroomOnly.output);
    const empty = await call(client, "compile", { source: LOFT, overlays: [] });
    expect(empty.ok).toBe(false);
    expect(empty.error_kind).toBe("arguments");
    const single = await call(client, "compile", { source: LOFT, overlays: ["woflv"] });
    expect(single.output).toBe(one.output);
    const dir = mkdtempSync(join(tmpdir(), "mcp-overlays-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, LOFT, "utf8");
      const cli = await runFreshCli(["compile", file, "--overlay", "headroom,woflv", "-o", "-"]);
      expect(cli.status, cli.stderr).toBe(0);
      expect(both.output).toBe(cli.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const clash = await call(client, "compile", { source: LOFT, overlay: "woflv", overlays: ["headroom"] });
    expect(clash.ok).toBe(false);
    expect(clash.error_kind).toBe("arguments");
  }, 30000);

  it("a multi-storey plan renders every storey in `pages[]` in the chosen format", async () => {
    // The `pages[]`/`level` contract is pinned in server.test.ts for SVG; this covers
    // the interaction the shim adds — `format` applies to every page, not just `output`.
    const out = await call(await connect(), "compile", { source: TWO_STOREY, format: "txt" });
    const pages = out.pages as Array<{ level: number; name?: string; output: string }>;
    expect(pages).toHaveLength(2);
    for (const p of pages) expect(p.output).not.toContain("<svg");
    expect(out.output).toBe(pages[0]!.output);
  });

  it("`level` selects one storey in the chosen format and reports the real level set", async () => {
    const out = await call(await connect(), "compile", { source: TWO_STOREY, format: "txt", level: 2 });
    expect(out.ok).toBe(true);
    expect(out.level).toBe(2);
    expect(out.levels).toEqual([1, 2]);
    expect(out.output as string).not.toContain("<svg");
  });

  it('format:"json" returns the Plan JSON as an object, named by the schema id and version', async () => {
    const client = await connect();
    const out = await call(client, "compile", { source: TWO_ROOMS, format: "json" });
    expect(out.ok).toBe(true);
    expect(out.format).toBe("json");
    expect(out.schema).toBe(PLAN_JSON_SCHEMA.$id);
    const plan = out.output as Record<string, unknown>;
    expect(typeof plan).toBe("object");
    expect(plan.version).toBe(PLAN_JSON_SCHEMA.properties.version.const);
    expect(plan).toEqual(planToJson(TWO_ROOMS).json);
    // It is the object `plan_json` takes: passed back, it compiles to the same drawing.
    const back = await call(client, "compile", { plan_json: plan });
    const direct = await call(client, "compile", { source: TWO_ROOMS });
    expect(back.ok).toBe(true);
    expect(back.output).toBe(direct.output);
  });

  it('format:"json" reports what Plan JSON leaves out as `dropped`, absent when nothing was (#366)', async () => {
    const client = await connect();
    const LOSSY = `plan "a legend" {
  units mm
  legend
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
}`;
    const want = planToJson(LOSSY).dropped;
    expect(want?.length).toBeGreaterThan(0);
    const out = await call(client, "compile", { source: LOSSY, format: "json" });
    expect(out.ok).toBe(true);
    expect(out.dropped).toEqual(want);
    expect(out.output).toEqual(planToJson(LOSSY).json);
    // The control names every id: an unnamed wall or window is reported as `auto id` (core RM3.1).
    const NAMED = `plan "Named" {
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Living" uses living
  door id=d0 at (1500,4000) width 900 wall exterior hinge left swing in
}`;
    expect(planToJson(NAMED).dropped).toBeUndefined();
    const control = await call(client, "compile", { source: NAMED, format: "json" });
    expect("dropped" in control).toBe(false);
    const svg = await call(client, "compile", { source: LOSSY });
    expect("dropped" in svg).toBe(false);
  });

  it('format:"json" carries an arc and the paper, and has nothing to report for them', async () => {
    const client = await connect();
    const ARC = `plan "arc round trip" {
  units mm
  paper A4 landscape
  scale 1:50
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) arc (0,4000) radius 4000 cw (0,0) close }
}`;
    const out = await call(client, "compile", { source: ARC, format: "json" });
    expect(out.ok).toBe(true);
    expect("dropped" in out).toBe(false);
    expect(out.output).toEqual(planToJson(ARC).json);
    const doc = out.output as { paper: unknown; walls: Array<{ points: unknown[] }> };
    expect(doc.paper).toEqual({ size: "A4", orientation: "landscape" });
    expect(doc.walls[0]?.points[3]).toEqual({ x: 0, y: 4000, arc: { radius: 4000, dir: "cw" } });
  });

  it('format:"json" projects every storey into `pages[]`, and `level` picks one', async () => {
    const client = await connect();
    const { pages: want } = planToJson(TWO_STOREY);
    const all = await call(client, "compile", { source: TWO_STOREY, format: "json" });
    const pages = all.pages as Array<{ level: number; output: unknown }>;
    expect(pages.map((p) => p.level)).toEqual([1, 2]);
    expect(pages.map((p) => p.output)).toEqual(want?.map((p) => p.json));
    expect(all.output).toEqual(pages[0]!.output);
    const two = await call(client, "compile", { source: TWO_STOREY, format: "json", level: 2 });
    expect(two.level).toBe(2);
    expect(two.output).toEqual(want?.[1]?.json);
  });

  it.runIf(HAS_RESVG)('format:"png" returns the usual result as text first, then MCP image content', async () => {
    const res = await pngCall(await connect(), { source: TWO_ROOMS, format: "png" });
    expect(res.content.map((c) => c.type)).toEqual(["text", "image"]);
    const image = res.content[1]!;
    expect(image.mimeType).toBe("image/png");
    const bytes = Buffer.from(image.data!, "base64");
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // A client that reads `content[0].text` (as the bundle prover does) gets the JSON result.
    expect(JSON.parse(res.content[0]!.text!)).toMatchObject({ ok: true, format: "png", bytes: bytes.length });
  });
  it.runIf(HAS_RESVG)('format:"png" draws one storey: the lowest, or `level`, and names the set', async () => {
    const client = await connect();
    const low = await pngCall(client, { source: TWO_STOREY, format: "png" });
    const two = await pngCall(client, { source: TWO_STOREY, format: "png", level: 2 });
    expect(payload(low).levels).toEqual([1, 2]);
    expect(payload(two)).toMatchObject({ ok: true, level: 2, levels: [1, 2] });
    expect(low.content[1]!.data).not.toBe(two.content[1]!.data);
  });
  it.runIf(HAS_RESVG)("studio renders at exactly the preview width, not its native thousands of pixels", async () => {
    // examples/studio.arch renders 9648 px wide natively: over a vision model's per-side
    // limit and, at ~4.5 MB of base64, over typical host result caps.
    const res = await pngCall(await connect(), { source: STUDIO, format: "png" });
    expect(ihdr(res).width).toBe(PNG_PREVIEW_WIDTH);
    // The reported size is the image's own.
    expect({ width: payload(res).width, height: payload(res).height }).toEqual(ihdr(res));
  });
  it.runIf(HAS_RESVG)("`width` sets the png width exactly, clamped to the allowed range", async () => {
    const client = await connect();
    const small = await pngCall(client, { source: STUDIO, format: "png", width: 10 });
    expect(ihdr(small).width).toBe(PNG_MIN_WIDTH);
    expect(payload(small).width).toBe(PNG_MIN_WIDTH);
    const mid = await pngCall(client, { source: STUDIO, format: "png", width: 1000 });
    expect(ihdr(mid).width).toBe(1000);
    // Studio is a little taller than wide, so at the top of the range its HEIGHT is the side the
    // bound holds: at it to the pixel, with the width narrowed to match.
    const big = await pngCall(client, { source: STUDIO, format: "png", width: 100_000 });
    const { width, height } = ihdr(big);
    expect(height).toBeGreaterThan(width);
    expect(height).toBeLessThanOrEqual(PNG_MAX_WIDTH);
    expect(height).toBeGreaterThanOrEqual(PNG_MAX_WIDTH - 1);
    expect({ width: payload(big).width, height: payload(big).height }).toEqual({ width, height });
  });
  it.runIf(HAS_RESVG)("a tall plan is bounded on its LONG side, at the default and at the maximum", async () => {
    const client = await connect();
    for (const args of [{}, { width: PNG_MAX_WIDTH }]) {
      const { width, height } = ihdr(await pngCall(client, { source: TALL, format: "png", ...args }));
      const at = JSON.stringify(args);
      expect(height, at).toBeGreaterThan(2 * width);
      expect(height, at).toBeLessThanOrEqual(PNG_MAX_WIDTH);
      expect(height, at).toBeGreaterThanOrEqual(PNG_MAX_WIDTH - 1);
    }
  });
  it("`width` with any format but png is refused as data, not ignored", async () => {
    const client = await connect();
    for (const format of ["svg", "txt", "json"]) {
      const out = await call(client, "compile", { source: TWO_ROOMS, format, width: 800 });
      expect(out, format).toMatchObject({ ok: false, error_kind: "arguments", format });
      expect(out.error as string).toContain('width applies only to format "png"');
      expect(out.output).toBeUndefined();
    }
  });
  it.runIf(!HAS_RESVG)("[renderer absent] png is refused as data: the CI install must have it", async () => {
    expect(process.env.CI, "@resvg/resvg-js is missing under CI").toBeFalsy();
    const out = await call(await connect(), "compile", { source: TWO_ROOMS, format: "png" });
    expect(out).toMatchObject({ ok: false, error_kind: "environment", format: "png", code: "E_PNG_DEPENDENCY" });
  });
});

describe("compile tool: what a failure says (RM9.18)", () => {
  it("names the kind of failure: source, arguments, never a bare ok:false", async () => {
    const client = await connect();
    const broken = await call(client, "compile", { source: 'plan "Bad" { room at (0,0) size 0x0 }' });
    expect(broken).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(broken).length).toBeGreaterThan(0);
    const badJson = await call(client, "compile", {
      plan_json: { plan: "Bad", rooms: [{ x: 0, y: 0 }], walls: [], openings: [], furniture: [] },
    });
    expect(badJson).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(badJson)).toContain("E_JSON_SCHEMA");
    const nothing = await call(client, "compile", {});
    expect(nothing).toMatchObject({ ok: false, error_kind: "arguments", diagnostics: [] });
    expect(nothing.error as string).toContain("`source`");
    const noLevel = await call(client, "compile", { source: TWO_STOREY, level: 7 });
    expect(noLevel).toMatchObject({ ok: false, error_kind: "arguments", levels: [1, 2] });
  });

  it("a plan Plan JSON cannot carry is a source fact with its diagnostic, not an internal failure", async () => {
    // A nested `place` of a component that derives its walls: Plan JSON carries one body per
    // component and refuses it (`E_JSON_DERIVED_IN_INSTANCE`), as the CLI's `compile -f json` does.
    const derives = "    room id=a at (0,0) size 4000x3000\n    walls from rooms exterior 200 partition 100\n";
    const source = `plan "Nested" {\n  units mm\n  component inner() {\n${derives}  }\n  component outer() {\n    place inner() as i at (0,0)\n  }\n  place outer() as o at (0,0)\n}\n`;
    const client = await connect();
    expect((await call(client, "compile", { source })).ok).toBe(true);
    const out = await call(client, "compile", { source, format: "json" });
    expect(out).toMatchObject({ ok: false, error_kind: "source", format: "json" });
    expect(codes(out)).toEqual(["E_JSON_DERIVED_IN_INSTANCE"]);
    // Located in the caller's source: the derived-walls line of the inner component.
    expect((out.diagnostics as Array<Record<string, unknown>>)[0]).toMatchObject({ line: 5, col: 5 });
    expect(out.error).toBeUndefined();
  });

  it("the example in its description compiles", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const description = tools.find((t) => t.name === "compile")?.description ?? "";
    expect(description).toContain(
      'With `strict:true` that warning returns `ok:false`, `error_kind:"source"` and no output.',
    );
    const example = /Example: (\{.*?\})\. /.exec(description)?.[1];
    expect(example, "compile's description carries an example call").toBeDefined();
    const out = await call(client, "compile", JSON.parse(example as string));
    expect(out).toMatchObject({ ok: true, format: "svg" });
  });
});

describe("describe tool: what a failure says (RM9.18)", () => {
  it("a plan with errors is a source failure with empty facts; an empty plan is ok with empty lists", async () => {
    const client = await connect();
    const broken = await call(client, "describe", { source: 'plan "Bad" { room at (0,0) size 0x0 }' });
    expect(Object.keys(broken).slice(0, 2)).toEqual(["ok", "error_kind"]);
    expect(broken).toMatchObject({ ok: false, error_kind: "source", rooms: [] });
    expect(codes(broken)).toContain("E_ROOM_SIZE");
    const empty = await call(client, "describe", { source: 'plan "E" { }' });
    expect(empty).toMatchObject({ ok: true, rooms: [], doors: [] });
    expect("error_kind" in empty).toBe(false);
  });

  it("the example in its description describes a one-room plan", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const description = tools.find((t) => t.name === "describe")?.description ?? "";
    const example = /Example: (\{.*?\})\. /.exec(description)?.[1];
    expect(example, "describe's description carries an example call").toBeDefined();
    const out = await call(client, "describe", JSON.parse(example as string));
    expect(out).toMatchObject({ ok: true, totals: { rooms: 1 } });
  });
});

// ---------------------------------------------------------------------------
// validate — the `graph` projection
// ---------------------------------------------------------------------------

describe("validate tool", () => {
  it("retains a predicted warning without failing strict validate or compile", async () => {
    const client = await connect();
    const source =
      'plan "A" { expect W_ROOM_TOO_SMALL reason "Store" room id=a at (0,0) size 1500x2000 walls from rooms exterior 100 partition 100 door on a.bottom at center width 800 }';
    const listed = (await client.listTools()).tools;
    expect(listed.find((t) => t.name === "validate")?.description).toContain("fails on unexpected warnings");
    for (const name of ["compile", "validate"]) {
      const strict = listed.find((t) => t.name === name)?.inputSchema.properties?.strict;
      expect(strict).toMatchObject({ description: expect.stringContaining("unexpected warnings") });
    }
    for (const tool of ["validate", "compile"]) {
      expect(await call(client, tool, { source, strict: true })).toMatchObject({
        ok: true,
        diagnostics: [{ code: "W_ROOM_TOO_SMALL", expectation: { span: [11, 49] } }],
      });
      expect(await call(client, tool, { source: source.replace("1500", "4000"), strict: true })).toMatchObject({
        ok: false,
        diagnostics: [{ code: "W_EXPECT_UNFULFILLED" }],
      });
    }
  });

  it("`graph` passes when the intended adjacency matches the interior doors", async () => {
    const out = await call(await connect(), "validate", { source: TWO_ROOMS, graph: { a: ["b"], b: ["a"] } });
    expect(out.ok).toBe(true);
    expect(out.graph).toEqual({
      ok: true,
      missing_rooms: [],
      missing_connections: [],
      extra_connections: [],
    });
  });

  it("rejects a shared label on one storey and accepts the ids documented in tools/list", async () => {
    const client = await connect();
    const help = (await client.listTools()).tools.find((t) => t.name === "validate")?.description;
    expect(help).toContain("graph.ambiguous_rooms[].write");
    const source = TWO_ROOMS.replace('label "Bedroom"', 'label "LIVING"');
    const out = await call(client, "validate", { source, graph: { Living: ["b"] } });
    expect(out.ok).toBe(false);
    expect(out.graph).toEqual({
      ok: false,
      missing_rooms: [],
      ambiguous_rooms: [{ name: "Living", write: ["a", "b"] }],
      missing_connections: [],
      extra_connections: [["a", "b"]],
    });
    const fixed = await call(client, "validate", { source, graph: { a: ["b"] } });
    expect(fixed.ok).toBe(true);
    expect(fixed.graph).toEqual({ ok: true, missing_rooms: [], missing_connections: [], extra_connections: [] });
  });

  it("gives the spellings of a room id two storeys use, and reads them back (RM9.549)", async () => {
    const client = await connect();
    const room = "{ room id=a at (0,0) size 3000x3000 }";
    const source = `plan "P" { level 0 ${room} level 1 ${room} }`;
    const out = await call(client, "validate", { source, graph: { a: [] } });
    expect(out.ok).toBe(false);
    expect(out.graph).toEqual({
      ok: false,
      missing_rooms: [],
      ambiguous_rooms: [{ name: "a", write: ["L0/a", "L1/a"] }],
      missing_connections: [],
      extra_connections: [],
    });
    const again = await call(client, "validate", { source, graph: { "L0/a": [], "L1/a": [] } });
    expect(again.graph).toEqual({ ok: true, missing_rooms: [], missing_connections: [], extra_connections: [] });
  });

  it("`graph` names rooms the plan does not have and fails the gate", async () => {
    const out = await call(await connect(), "validate", { source: TWO_ROOMS, graph: { a: ["b", "c"], z: [] } });
    expect(out.ok).toBe(false);
    const graph = out.graph as { ok: boolean; missing_rooms: string[] };
    expect(graph.ok).toBe(false);
    expect(graph.missing_rooms.sort()).toEqual(["c", "z"]);
  });

  it("`graph` reports a door the intended graph does not ask for", async () => {
    const out = await call(await connect(), "validate", { source: TWO_ROOMS, graph: { a: [], b: [] } });
    expect(out.ok).toBe(false);
    const graph = out.graph as { ok: boolean; extra_connections: unknown[] };
    expect(graph.ok).toBe(false);
    expect(graph.extra_connections.length).toBeGreaterThan(0);
  });

  it("a graph failure fails validate even though no diagnostic did", async () => {
    const client = await connect();
    const plain = await call(client, "validate", { source: TWO_ROOMS });
    expect(plain.ok).toBe(true);
    expect(plain.graph).toBeUndefined(); // absent unless asked for

    const gated = await call(client, "validate", { source: TWO_ROOMS, graph: { a: [], b: [] } });
    // Same diagnostics, different verdict: `ok` folds in the graph check.
    expect(gated.diagnostics).toEqual(plain.diagnostics);
    expect(gated.ok).toBe(false);
  });

  it("a failed gate is a verdict, without error_kind, as is the example in its description (RM9.18)", async () => {
    const client = await connect();
    const verdict = await call(client, "validate", { source: 'plan "Bad" { room at (0,0) size 0x0 }' });
    expect(verdict.ok).toBe(false);
    expect("error_kind" in verdict).toBe(false);
    expect(verdict.next).not.toBeNull();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "validate")?.description ?? "",
    )?.[1];
    expect(example, "validate's description carries an example call").toBeDefined();
    // A shell-less room: strict fails it on its warnings, a verdict with `next`, not a wrong call.
    const out = await call(client, "validate", JSON.parse(example as string));
    expect(out).toMatchObject({ ok: false, strict: true });
    expect("error_kind" in out).toBe(false);
  });

  it("strict:true makes an advisory warning fail the gate", async () => {
    const client = await connect();
    expect((await call(client, "validate", { source: TINY })).ok).toBe(true);
    const strict = await call(client, "validate", { source: TINY, strict: true });
    expect(strict.ok).toBe(false);
    expect(strict.strict).toBe(true);
    expect(codes(strict)).toContain("W_ROOM_DISCONNECTED");
  });
});

// ---------------------------------------------------------------------------
// link
// ---------------------------------------------------------------------------

/** The `#z=` payload of a minted URL (the playground link carries `&edit` after it). */
const payloadOf = (url: unknown): string => /^#z=([A-Za-z0-9_-]+)/.exec(new URL(url as string).hash)?.[1] ?? "";

describe("link tool", () => {
  it("bundles exactly the CLI Playground modules and resolves only those modules", async () => {
    const refresh = PLAYGROUND_LIBRARY_REFRESH;
    const packed = readFileSync(new URL("../src/playground-libs.json", import.meta.url), "utf8");
    const generated = playgroundLibraryJson();
    // CI pins the compressed bytes. System zlib can encode the same module differently.
    if (PINNED_ZLIB) expect(packed, refresh).toBe(generated);
    const originals = playgroundLibs();
    for (const archive of [packed, generated]) {
      const payloads = JSON.parse(archive) as Record<string, string>;
      const modules = Object.fromEntries(Object.entries(payloads).map(([path, z]) => [path, decodePlanHash(z)]));
      expect(modules, refresh).toEqual(originals);
    }
    const client = await connect();
    const source = 'plan "p" { import "lib/bathrooms.arch": bathroom }';
    expect(await call(client, "link", { source })).toEqual({
      ok: true,
      ...planLinks(source),
      warning: expect.stringMatching(/Playground library.*\/svg\/.*\/dxf\//),
      source_hash: sha256(source),
    });
    const missing = source.replace("bathrooms", "missing");
    expect(await call(client, "link", { source: missing })).toMatchObject({
      ok: false,
      errors: 1,
      ...planLinks(missing),
    });
    expect(codes(await call(client, "compile", { source }))).toContain("E_IMPORT_NOT_FOUND");
  });

  it.each(["p", "宅"])("checks the uncompressed UTF-8 size for %s before minting either URL", async (name) => {
    const client = await connect();
    const plan = `plan "${name}" {}`;
    const source = plan + " ".repeat(1_048_576 - Buffer.byteLength(plan));
    const at = await call(client, "link", { source });
    expect(at.ok).toBe(true);
    for (const key of ["playground", "embed"]) expect(decodePlanHash(payloadOf(at[key]))).toBe(source);
    const over = await call(client, "link", { source: source + " " });
    expect(over).toMatchObject({ ok: false, error_kind: "arguments", argument: "source" });
    expect(over.error).toMatch(/1048577.*1048576/);
    expect(over.diagnostics).toEqual([
      {
        severity: "error",
        code: "E_INPUT_TOO_LARGE",
        message: expect.stringMatching(/1048577.*1048576/),
        fix: inToolWords(ERROR_CATALOG.E_INPUT_TOO_LARGE!).fix,
      },
    ]);
    expect(over).not.toHaveProperty("playground");
    expect(over).not.toHaveProperty("embed");
  });

  it("returns the playground and embed URLs, both carrying the plan in the fragment", async () => {
    const client = await connect();
    const out = await call(client, "link", { source: CLEAN });
    // `source_hash` (card CR5) is appended to every result of a call that passed `source`; the
    // URLs themselves still carry nothing but the plan.
    expect(Object.keys(out)).toEqual(["ok", "playground", "embed", "bytes", "source_hash"]);
    expect(out.ok).toBe(true);
    const playground = new URL(out.playground as string);
    const embed = new URL(out.embed as string);
    expect(playground.origin).toBe(PLAYGROUND_ORIGIN);
    expect(playground.pathname).toBe("/");
    expect(embed.origin).toBe(PLAYGROUND_ORIGIN);
    expect(embed.pathname).toBe("/embed.html");
    // Nothing but the plan: no query string, one `#z=` fragment, the same payload in both. The
    // playground link adds the `&edit` flag that opens the editor; the embed only draws.
    expect(playground.search).toBe("");
    expect(embed.search).toBe("");
    expect(playground.hash).toMatch(/^#z=[A-Za-z0-9_-]+&edit$/);
    expect(embed.hash).toMatch(/^#z=[A-Za-z0-9_-]+$/);
    expect(playground.hash).toBe(`${embed.hash}&edit`);
    expect(decodePlanHash(payloadOf(out.playground))).toBe(CLEAN);
    expect(out.bytes).toBe(Buffer.from(payloadOf(out.playground), "base64url").length);
  });

  it("mints the same bytes as `archlang link` (one encoder)", async () => {
    const client = await connect();
    expect(await call(client, "link", { source: TWO_STOREY })).toEqual({
      ok: true,
      ...planLinks(TWO_STOREY),
      source_hash: sha256(TWO_STOREY),
    });
  });

  it("still links a plan that does not compile, and says so: ok:false with the error count", async () => {
    const client = await connect();
    const broken = 'plan "X" {\n  romo at (0,0)\n}\n';
    const out = await call(client, "link", { source: broken });
    expect(out).toEqual({ ok: false, errors: 1, ...planLinks(broken), source_hash: sha256(broken) });
    expect(decodePlanHash(payloadOf(out.embed))).toBe(broken);
  });

  it("a host whose core cannot make links says so as an environment failure; the example links (RM9.18)", async () => {
    const server = new McpServer({ name: "archlang-test", version: "0.0.0" });
    registerTools(server, { loadLinks: async () => ({ ok: false, error: "no ./link here" }) });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "archlang-mcp-test", version: "0.0.0" });
    await client.connect(clientTransport);
    const out = await call(client, "link", { source: TINY });
    expect(out).toMatchObject({ ok: false, error_kind: "environment", error: "no ./link here" });
    expect(out.playground).toBeUndefined();
    const real = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await real.listTools()).tools.find((t) => t.name === "link")?.description ?? "",
    )?.[1];
    expect(example, "link's description carries an example call").toBeDefined();
    expect(await call(real, "link", JSON.parse(example as string))).toMatchObject({ ok: true });
  });

  it("an installed core without the ./link export is reported as data, not a dead server", async () => {
    // What Node throws for `import("@chanmeng666/archlang/link")` against core 1.42.1.
    const missing = Object.assign(new Error("Package subpath './link' is not defined by \"exports\""), {
      code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
    });
    const out = await loadPlanLinks(() => Promise.reject(missing));
    expect(out).toEqual({
      ok: false,
      error: `link needs @chanmeng666/archlang >= ${pkg.dependencies["@chanmeng666/archlang"].replace(/^\^/, "")}; the installed core has no ./link export`,
    });
    // A core that exports `./link` but lost the file is a broken install, not an old core.
    const lost = Object.assign(
      new Error("Cannot find module '/x/node_modules/@chanmeng666/archlang/dist/cli/link.js'"),
      {
        code: "ERR_MODULE_NOT_FOUND",
      },
    );
    const broken = await loadPlanLinks(() => Promise.reject(lost));
    expect(broken).toEqual({
      ok: false,
      error: "link could not load @chanmeng666/archlang/link; the core install looks incomplete, reinstall it",
    });
    // Any other failure is a bug, and is not dressed up as a version problem.
    await expect(loadPlanLinks(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    // The real import resolves (here: the source tree, through the test alias).
    expect("planLinks" in (await loadPlanLinks())).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// source_hash (card CR5)
// ---------------------------------------------------------------------------

describe("source_hash", () => {
  it("every tool that takes `source` returns it, appended last, on success and on refusal", async () => {
    const client = await connect();
    const h = sha256(CLEAN);
    const calls: Array<[string, Record<string, unknown>]> = [
      ["compile", { source: CLEAN }],
      ["compile", { source: CLEAN, format: "txt" }],
      ["compile", { source: CLEAN, width: 100 }], // refused: width is png-only
      ["compile", { source: CLEAN, level: 7 }], // refused: no such level
      ["describe", { source: CLEAN }],
      ["lint", { source: CLEAN }],
      ["validate", { source: CLEAN, strict: true }],
      ["validate", { source: CLEAN, intent: { rooms: "many" } }], // a malformed intent
      ["score", { source: CLEAN, brief: {} }],
      ["repair", { source: CLEAN }],
      ["fix", { source: CLEAN }],
      ["finish", { source: CLEAN }],
      ["suggest", { source: CLEAN }],
      ["complete", { source: CLEAN, at: 0 }],
      ["link", { source: CLEAN }],
      ["impact", { source: CLEAN, against: CLEAN }],
      ["impact", { source: CLEAN }], // refused: neither `against` nor `set`
      ["edit", { source: CLEAN, expected_hash: h, room: "r1", set: "size.w=5100", old: "5000" }],
      ["edit", { source: CLEAN, expected_hash: h, room: "r1", set: "size.w=5100", old: "4999" }], // refused
      ["reroll", { source: CLEAN }],
      ["fmt", { source: CLEAN }],
      ["ast", { source: CLEAN }],
    ];
    for (const [name, args] of calls) {
      const out = await call(client, name, args);
      expect(out.source_hash, name).toBe(h);
      // A result that returns a rewritten `source` also ends with its `output_hash`.
      const tail = typeof out.source === "string" ? ["source_hash", "output_hash"] : ["source_hash"];
      expect(Object.keys(out).slice(-tail.length), name).toEqual(tail);
    }
    // The calls above cover every tool whose input schema takes `source`, derived from the server.
    const { tools } = await client.listTools();
    const takesSource = tools
      .filter((t) => Object.hasOwn((t.inputSchema.properties as object | undefined) ?? {}, "source"))
      .map((t) => t.name);
    expect([...new Set(calls.map(([n]) => n))].sort()).toEqual(takesSource.sort());
  });

  it("repair, fix and finish add output_hash: the returned text's hash, which the CLI reads back once it is written", async () => {
    const client = await connect();
    const dir = mkdtempSync(join(tmpdir(), "mcp-out-hash-"));
    try {
      for (const [name, source] of [
        ["repair", FURNITURE_IN_WALL],
        ["fix", OFF_WALL],
        ["finish", CLEAN],
      ] as const) {
        const out = await call(client, name, { source });
        expect(out.source, name).not.toBe(source); // each one really rewrites its fixture
        expect(out.source_hash, name).toBe(sha256(source)); // still the INPUT
        expect(out.output_hash, name).toBe(sha256(out.source as string));
        // The chain: write the returned `source` to a file; the CLI's revision of that file is
        // `output_hash`, the value to pass to `--expected-hash` next.
        const file = join(dir, `${name}.arch`);
        writeFileSync(file, out.source as string, "utf8");
        const cli = await runFreshCli(["fmt", file, "--json"]);
        expect(cli.status, cli.stderr).toBe(0);
        expect(JSON.parse(cli.stdout).source_hash, name).toBe(out.output_hash);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it("is absent when the call passed no `source` (compile from plan_json)", async () => {
    const client = await connect();
    const out = await call(client, "compile", { plan_json: planToJson(TWO_ROOMS).json });
    expect(out.ok).toBe(true);
    expect("source_hash" in out).toBe(false);
  });

  it("a plan_json call ends with plan_json_hash, of its canonical text, on success and on refusal (RM9.163)", async () => {
    const client = await connect();
    const plan = planToJson(TWO_ROOMS).json as unknown as Record<string, unknown>;
    const h = sha256(canonicalJson(plan));
    // The same object with its keys in another order, as a host that re-serialises the arguments sends it.
    const shuffled = Object.fromEntries(Object.entries(plan).reverse());
    expect(JSON.stringify(shuffled)).not.toBe(JSON.stringify(plan));
    for (const args of [
      { plan_json: plan },
      { plan_json: shuffled },
      { plan_json: plan, format: "json" },
      { plan_json: plan, diagnostics_only: true },
      { plan_json: plan, level: 7 }, // refused: no such level
    ]) {
      const out = await call(client, "compile", args);
      expect(out.plan_json_hash, JSON.stringify(args).slice(-40)).toBe(h);
      expect(Object.keys(out).at(-1)).toBe("plan_json_hash");
    }
    const bad = { plan: "Bad", rooms: [{ x: 0, y: 0 }], walls: [], openings: [], furniture: [] };
    const refused = await call(client, "compile", { plan_json: bad });
    expect(refused).toMatchObject({ ok: false, plan_json_hash: sha256(canonicalJson(bad)) });
    // Both inputs (refused): a hash of each. A source call alone has no plan_json_hash.
    const both = await call(client, "compile", { source: CLEAN, plan_json: plan });
    expect(both).toMatchObject({ source_hash: sha256(CLEAN), plan_json_hash: h });
    expect("plan_json_hash" in (await call(client, "compile", { source: CLEAN }))).toBe(false);
  });

  it("adds one key and changes nothing else, compact or pretty", async () => {
    const client = await connect();
    const res = (await client.callTool({ name: "describe", arguments: { source: STUDIO } })) as {
      content: Array<{ text: string }>;
    };
    const text = res.content[0]!.text;
    const { source_hash, ...rest } = JSON.parse(text) as Record<string, unknown>;
    expect(source_hash).toBe(sha256(STUDIO));
    // `describe` answers compact JSON (AF44 step 3): the hash is the last key, nothing else moves.
    const before = JSON.stringify(rest);
    expect(text).toBe(`${before.slice(0, -1)},"source_hash":"${sha256(STUDIO)}"}`);
    // A pretty-printed answer (`compile`'s) gains the key as one more line, and stays pretty.
    const pretty = (await client.callTool({ name: "compile", arguments: { source: STUDIO, format: "txt" } })) as {
      content: Array<{ text: string }>;
    };
    const { source_hash: h2, ...rest2 } = JSON.parse(pretty.content[0]!.text) as Record<string, unknown>;
    expect(h2).toBe(sha256(STUDIO));
    const before2 = JSON.stringify(rest2, null, 2);
    expect(pretty.content[0]!.text).toBe(`${before2.slice(0, -2)},\n  "source_hash": "${sha256(STUDIO)}"\n}`);
  });

  it("equals the CLI's source_hash for the same bytes: LF, CRLF and a UTF-8 BOM", async () => {
    const client = await connect();
    const dir = mkdtempSync(join(tmpdir(), "mcp-hash-"));
    try {
      const crlf = CLEAN.replaceAll("\n", "\r\n");
      const variants: Record<string, Buffer> = {
        lf: Buffer.from(CLEAN, "utf8"),
        crlf: Buffer.from(crlf, "utf8"),
        bom: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(crlf, "utf8")]),
      };
      const seen = new Set<string>();
      for (const [name, bytes] of Object.entries(variants)) {
        const file = join(dir, `${name}.arch`);
        writeFileSync(file, bytes);
        const cli = await runFreshCli(["fmt", file, "--json"]);
        // `fmt --json` reports `source_hash` for any file (EH1.18's parity contract, kept by AF6).
        // The BOM variant parses too: the lexer reads past a leading U+FEFF (RM9.168).
        const j = JSON.parse(cli.stdout) as { ok: boolean; parsed: boolean; source_hash: string };
        expect(cli.status, `${name}: ${cli.stderr}`).toBe(0);
        expect([j.ok, j.parsed], name).toEqual([true, true]);
        const cliHash = j.source_hash;
        expect(cliHash, name).toBe(createHash("sha256").update(bytes).digest("hex"));
        // What a host sends is the file's text: its bytes decoded as UTF-8, a BOM kept as U+FEFF.
        const text = bytes.toString("utf8");
        expect((await call(client, "describe", { source: text })).source_hash, name).toBe(cliHash);
        expect(await sha256Hex(text), name).toBe(cliHash);
        seen.add(cliHash);
      }
      // The line ends and the BOM are part of what is hashed: three variants, three hashes.
      expect(seen.size).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

// ---------------------------------------------------------------------------
// related spans (card AF1): the shim's `toJson` is the core's `diagnosticToJson`
// ---------------------------------------------------------------------------

describe("related spans reach a host", () => {
  const DUP =
    'plan "D" {\n  room id=a at (0,0) size 3000x3000 label "A"\n  room id=a at (3000,0) size 3000x3000 label "B"\n}\n';
  const FIRST = { message: "first declared here", line: 2, col: 3, span: [13, 56] };

  it("compile and validate return a duplicate id's first declaration as `related`", async () => {
    const client = await connect();
    for (const tool of ["compile", "validate"]) {
      const out = await call(client, tool, { source: DUP });
      const dup = (out.diagnostics as Array<Record<string, unknown>>).find((d) => d.code === "E_DUP_ID");
      expect(dup?.related, tool).toEqual([FIRST]);
    }
  });

  it("a placed instance's warning names `instance` and `component`, and the `place` as a related span", async () => {
    const src = `plan "P" {
  grid 100
  component nook() {
    wall id=w exterior thickness 200 { (0,0) (2000,0) (2000,2000) (0,2000) close }
    room id=n at (0,0) size 2000x2000
    door id=d at (1000,1500) width 800
  }
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  place nook() as n1 at (0,0)
}
`;
    const out = await call(await connect(), "validate", { source: src });
    const off = (out.diagnostics as Array<Record<string, unknown>>).find((d) => d.code === "W_DOOR_OFF_WALL");
    expect(off).toMatchObject({ instance: "n1", component: "nook" });
    const related = off!.related as Array<{ message: string; line: number }>;
    expect(related.map((r) => r.message)).toEqual(['nearest wall "w" is here', 'in instance "n1" placed here']);
    expect(related[1]!.line).toBe(9);
  });

  it("a diagnostic without related spans carries no `related` key", async () => {
    const out = await call(await connect(), "lint", { source: TINY });
    expect((out.diagnostics as unknown[]).length).toBeGreaterThan(0);
    for (const d of out.diagnostics as Array<Record<string, unknown>>) {
      expect(Object.keys(d)).not.toContain("related");
      expect(Object.keys(d)).not.toContain("instance");
    }
  });
});

describe("impact tool (AF25)", () => {
  /** A plan whose width is one top-level `let`: `set: "W=4500"` widens the room and its shell. */
  const WIDE = `plan "Wide" {
  let W = 4000
  wall exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close }
  room id=r1 at (0,0) size W x 3000 label "Room" uses living
  door id=d1 at (1000,3000) width 900 wall exterior hinge left swing in
}
`;

  /** `archlang impact <file> …args --json` on `source`, `against` written beside it. */
  async function cliImpact(source: string, args: string[], against?: string) {
    const dir = mkdtempSync(join(tmpdir(), "mcp-impact-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, source, "utf8");
      if (against !== undefined) writeFileSync(join(dir, "old.arch"), against, "utf8");
      const extra = against !== undefined ? ["--against", join(dir, "old.arch")] : [];
      const cli = await runFreshCli(["impact", file, ...extra, ...args, "--json"]);
      return { status: cli.status, out: JSON.parse(cli.stdout) as unknown };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** A tool payload without the fields only the MCP result carries. */
  const asCli = (out: Record<string, unknown>) => {
    const { source_hash: _h, argument: _a, ...rest } = out;
    return rest;
  };

  it("`set` returns the CLI's report: lets, what moved and why, areas, totals, and the lock verdict", async () => {
    const out = await call(await connect(), "impact", { source: WIDE, set: "W=4500", lock: ["d1", "r1"] });
    const cli = await cliImpact(WIDE, ["--set", "W=4500", "--lock", "d1,r1"]);
    expect(cli.status).toBe(2); // the CLI's gate: a locked element changed
    expect(asCli(out)).toEqual(cli.out);
    expect(out).toMatchObject({ ok: false, set: { name: "W", before: "4000", after: "4500" } });
    expect(out.error_kind).toBeUndefined();
    const room = (out.changed as Array<Record<string, unknown>>).find((c) => c.id === "r1");
    expect(room?.area_m2).toEqual({ before: 12, after: 13.5, delta: 1.5 });
    expect((out.lock as { ok: boolean; violations: Array<{ id: string }> }).ok).toBe(false);
    expect((out.lock as { violations: Array<{ id: string }> }).violations.map((v) => v.id)).toEqual(["r1"]);
    expect(out.source_hash).toBe(sha256(WIDE));
  }, 30000);

  it("a lock reads the placement rule as the CLI does, at the same spot", async () => {
    const door = (pos: string) =>
      `plan "P" {\nroom id=a at (0,0) size 4000x4000\nroom id=b at (4000,0) size 4000x4000\nwalls from rooms exterior 200 partition 100\ndoor id=k between a and b ${pos} width 900\n}`;
    const [was, now] = [door("at center"), door("at 2000 from start")];
    const client = await connect();
    const out = await call(client, "impact", { source: now, against: was, lock: ["k"] });
    expect(asCli(out)).toEqual((await cliImpact(now, ["--lock", "k"], was)).out);
    expect(out).toMatchObject({ ok: false, lock: { ok: false, violations: [{ id: "k", change: "changed" }] } });
    const back = await call(client, "impact", { source: was, against: was, lock: ["k"] });
    expect(back).toMatchObject({ ok: true, lock: { ok: true } });
  }, 30000);

  it("`against` returns the CLI's report, and an unchanged plan is ok with empty lists", async () => {
    const client = await connect();
    const edited = TWO_ROOMS.replace('size 3000x4000 label "Bedroom"', 'size 3000x4500 label "Bedroom"');
    const out = await call(client, "impact", { source: edited, against: TWO_ROOMS });
    expect(asCli(out)).toEqual((await cliImpact(edited, [], TWO_ROOMS)).out);
    expect((out.changed as Array<{ id?: string }>).map((c) => c.id)).toContain("b");
    const same = await call(client, "impact", { source: TWO_ROOMS, against: TWO_ROOMS });
    expect(same).toMatchObject({ ok: true, lets: [], changed: [], held: [] });
  }, 30000);

  it("names the kind of failure: arguments for the call, source with the side for a plan that does not parse", async () => {
    const client = await connect();
    for (const args of [
      { source: WIDE },
      { source: WIDE, against: WIDE, set: "W=1" },
      { source: WIDE, set: "W" },
      { source: WIDE, set: "W=wide" },
      { source: WIDE, set: "X=4500" },
      { source: WIDE, against: WIDE, lock: [" ", ""] },
    ])
      expect(await call(client, "impact", args), JSON.stringify(args)).toMatchObject({
        ok: false,
        error_kind: "arguments",
      });
    const refused = await call(client, "impact", { source: WIDE, set: "X=4500" });
    expect(codes(refused)).toEqual(["E_SET_OVERRIDE"]);
    expect(typeof refused.error).toBe("string");
    // A lock id is taken whole, never split on a comma as the CLI's `--lock a,b` text is.
    const comma = await call(client, "impact", { source: WIDE, against: WIDE, lock: ["d1,r1"] });
    expect((comma.lock as { locked: string[] }).locked).toEqual(["d1,r1"]);
    expect(comma).toMatchObject({ ok: false, lock: { ok: false } });
    expect(comma).not.toHaveProperty("error_kind");
    const held = await call(client, "impact", { source: WIDE, against: WIDE, lock: ["d1"] });
    expect(held).toMatchObject({ ok: true, lock: { ok: true } });
    const broken = 'plan "B" {\n  room at (0,0) size 4000x\n}\n';
    const before = await call(client, "impact", { source: WIDE, against: broken });
    expect(before).toMatchObject({ ok: false, error_kind: "source", argument: "against" });
    expect(codes(before)).toContain("E_PARSE");
    expect(asCli(before)).toEqual(inToolWords((await cliImpact(WIDE, [], broken)).out));
    const after = await call(client, "impact", { source: broken, against: WIDE });
    expect(after).toMatchObject({ ok: false, error_kind: "source", argument: "source" });
    const setBroken = await call(client, "impact", { source: broken, set: "W=1" });
    expect(setBroken).toMatchObject({ ok: false, error_kind: "source", argument: "source" });
  }, 30000);

  it("a side that parses but does not resolve is a source failure carrying the report", async () => {
    const bad = 'plan "Bad" {\n  room at (0,0) size 0x0\n}\n';
    const out = await call(await connect(), "impact", { source: bad, against: TINY });
    expect(out).toMatchObject({ ok: false, error_kind: "source", changed: [] });
    const broke = (out.diagnostics as { broke: Array<{ code: string }> }).broke.map((d) => d.code);
    expect(broke).toContain("E_ROOM_SIZE");
    const { unresolved, ...report } = out;
    expect(asCli(report)).toEqual((await cliImpact(bad, [], TINY)).out);
    expect(unresolved).toEqual([
      { argument: "source", diagnostics: [expect.objectContaining({ code: "E_ROOM_SIZE" })] },
    ]);
  }, 30000);

  it("an error both sides share, which the report counts but does not list, is named in `unresolved`", async () => {
    const client = await connect();
    const failing = 'plan "A" {\n  let W = 4000\n  room at (0,0) size W x 0\n}\n';
    const out = await call(client, "impact", { source: failing, set: "W=4500" });
    expect(out).toMatchObject({ ok: false, error_kind: "source", diagnostics: { broke: [], unchanged_count: 1 } });
    // Reported once, on `source`'s own text: the span indexes into what the caller holds.
    const own = (out.unresolved as Array<{ argument: string; diagnostics: Array<{ code: string; span: number[] }> }>)!;
    expect(own.map((u) => [u.argument, u.diagnostics.map((d) => d.code)])).toEqual([["source", ["E_ROOM_SIZE"]]]);
    const span = own[0]!.diagnostics[0]!.span;
    expect(failing.slice(span[0], span[1])).toContain("room");
    // A value that breaks a plan which resolves without it is the call's fault, with no span into the
    // edited text the caller does not have.
    const zero = await call(client, "impact", { source: WIDE, set: "W=0" });
    expect(zero).toMatchObject({ ok: false, error_kind: "arguments" });
    const set = zero.unresolved as Array<{ argument: string; diagnostics: Array<Record<string, unknown>> }>;
    expect(set.map((u) => u.argument)).toEqual(["set"]);
    expect(set[0]!.diagnostics.length).toBeGreaterThan(0);
    for (const d of set[0]!.diagnostics) expect(Object.keys(d).sort()).toEqual(["code", "message", "severity"]);
    // Nothing reads files here: a plan that imports does not resolve, and says why.
    const imports = readFileSync(join(REPO, "examples", "imports.arch"), "utf8");
    const imp = await call(client, "impact", { source: imports, against: imports });
    expect(imp).toMatchObject({ ok: false, error_kind: "source" });
    const codesOf = (imp.unresolved as Array<{ diagnostics: Array<{ code: string }> }>).flatMap((u) =>
      u.diagnostics.map((d) => d.code),
    );
    expect(codesOf).toContain("E_IMPORT_NOT_FOUND");
  }, 30000);

  it("the example in its description runs: the room resized, so its lock fails", async () => {
    const client = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "impact")?.description ?? "",
    )?.[1];
    expect(example, "impact's description carries an example call").toBeDefined();
    const out = await call(client, "impact", JSON.parse(example as string));
    expect(out).toMatchObject({ ok: false, lock: { ok: false } });
  });
});

describe("edit tool (AF13)", () => {
  const SKETCH = guidePlan();
  const REQUEST = { room: "r_hall", set: "size.w=3200", old: "3000", via: "split" };
  /** The call for a change chosen from `chosen` (the text itself unless given). */
  const args = (source: string, more: Record<string, unknown> = {}, chosen = source) => ({
    source,
    expected_hash: sha256(chosen),
    ...more,
  });
  const PATCH = ["source", "output_hash", "span", "span_unit", "replacement", "old", "target"];
  const refused = (out: Record<string, unknown>, reason: string, error_kind = "arguments") => {
    expect(out, reason).toMatchObject({ ok: false, error_kind, written: false, reason });
    for (const key of PATCH) expect(out, reason).not.toHaveProperty(key);
    expect(withheldPositions(out), `${reason}: positions in the withheld text`).toEqual([]);
  };
  const widths = async (client: Client, source: string) =>
    Object.fromEntries(
      ((await call(client, "describe", { source })).rooms as Array<{ id: string; bbox: { w: number } }>).map((r) => [
        r.id,
        r.bbox.w,
      ]),
    );

  it("widens the guide's entry: the bath gives way, the living room and window hold", async () => {
    const client = await connect();
    const lock = ["r_main", "w_main"];
    const out = await call(client, "edit", args(SKETCH, { ...REQUEST, lock }));
    expect(out).toMatchObject({
      ok: true,
      written: false,
      target: { room: "r_hall", field: "size.w", via: "split" },
      span_unit: "utf8-byte",
      old: "3000",
      replacement: "3200",
      before_mm: 3000,
      after_mm: 3200,
      locks: { requested: true, checked: true, unchanged: lock, changed: [], unchecked: [] },
      source_hash: sha256(SKETCH),
    });
    expect(out.error_kind).toBeUndefined();
    const source = out.source as string;
    expect(source).toBe(SKETCH.replace("let split = 3000", "let split = 3200"));
    expect(out.output_hash).toBe(sha256(source));
    // Measured by the other tools, on the two texts alone.
    expect(await widths(client, SKETCH)).toEqual({ r_main: 5400, r_hall: 3000, r_bath: 2400 });
    expect(await widths(client, source)).toEqual({ r_main: 5400, r_hall: 3200, r_bath: 2200 });
    const { source_hash: _h, ...report } = await call(client, "impact", { source, against: SKETCH, lock });
    expect(out.impact).toEqual(report);
    // The next edit starts from the hash this one returned.
    const back = await call(client, "edit", {
      ...{ ...REQUEST, source, set: "size.w=3000", old: "3200" },
      expected_hash: out.output_hash,
    });
    expect(back.source).toBe(SKETCH);
  });

  it("sorts the locks into unchanged, changed and unchecked, and returns no text when any is not unchanged", async () => {
    const client = await connect();
    const good = { ...REQUEST, lock: ["r_main", "w_main"] };
    const first = await client.callTool({ name: "edit", arguments: args(SKETCH, good) });
    const all = await call(client, "edit", args(SKETCH, { ...REQUEST, lock: ["r_main", "d_front", "door_2"] }));
    refused(all, "lock-changed");
    expect(all.locks).toEqual({
      requested: true,
      checked: true,
      unchanged: ["r_main"],
      changed: ["d_front"],
      unchecked: ["door_2"],
    });
    const unchecked = await call(client, "edit", args(SKETCH, { ...REQUEST, lock: ["r_main", "door_2"] }));
    refused(unchecked, "lock-unchecked");
    const whole = await call(client, "edit", args(SKETCH, { ...REQUEST, lock: ["r_hall"] }));
    refused(whole, "lock-changed");
    expect((whole.locks as { changed: string[] }).changed).toEqual(["r_hall"]);
    // A refusal spends nothing: the first call again, on the same server, gives the same bytes.
    expect(await client.callTool({ name: "edit", arguments: args(SKETCH, good) })).toEqual(first);
  });

  it("a shared wall and its door may move with the entrance and windows locked, never with the whole room locked", async () => {
    const client = await connect();
    const slide = { room: "living", set: "size.w=4050", old: "4300", via: "wall_x" };
    const plan = startingPlan();
    const fixed = ["entry", "west", "east"];
    const out = await call(client, "edit", args(plan, { ...slide, lock: fixed }));
    expect(out).toMatchObject({ ok: true, locks: { unchanged: fixed, changed: [], unchecked: [] } });
    expect(await widths(client, out.source as string)).toEqual({ living: 4050, study: 3950 });
    const whole = await call(client, "edit", args(plan, { ...slide, lock: [...fixed, "living"] }));
    refused(whole, "lock-changed");
    expect(whole.locks).toMatchObject({ unchanged: fixed, changed: ["living"] });
  });

  it("refuses an expired number, and another draft even where the number is the same", async () => {
    const client = await connect();
    const lock = ["r_main"];
    const stale = await call(client, "edit", args(SKETCH, { ...REQUEST, old: "2900", lock }));
    refused(stale, "changed-number");
    expect(stale.locks).toEqual({ requested: true, checked: false, unchanged: [], changed: [], unchecked: lock });
    for (const now of [`# 换稿 🏠\r\n${SKETCH}`, `\uFEFF${SKETCH}`, SKETCH.replaceAll("\n", "\r\n"), ""]) {
      const out = await call(client, "edit", args(now, { ...REQUEST, lock }, SKETCH));
      refused(out, "changed-draft");
      expect(out.locks).toEqual(stale.locks);
      expect(out.source_hash).toBe(sha256(now));
    }
    // A hash is compared, not trusted for its form: upper case names the same text, anything else none.
    const upper = await call(client, "edit", { ...args(SKETCH, REQUEST), expected_hash: sha256(SKETCH).toUpperCase() });
    expect(upper.ok).toBe(true);
    for (const expected_hash of ["", "3000", `sha256:${sha256(SKETCH)}`, sha256(SKETCH).slice(0, 12)])
      refused(await call(client, "edit", { source: SKETCH, ...REQUEST, expected_hash }), "changed-draft");
    // Two texts that differ in an unpaired surrogate have one UTF-8 hash, so neither is accepted.
    const lone = `# \uD800\n${SKETCH}`;
    const twin = `# \uFFFD\n${SKETCH}`;
    expect(await sha256Hex(lone)).toBe(await sha256Hex(twin));
    refused(await call(client, "edit", { ...REQUEST, source: lone, expected_hash: sha256(twin) }), "invalid-text");
  });

  it("the replaced range counts the UTF-8 bytes of the text as sent, a BOM and CRLF included", async () => {
    const client = await connect();
    const source = `\uFEFF# 换稿 🏠 3000\r\n${SKETCH.replaceAll("\n", "\r\n")}`;
    const out = await call(client, "edit", args(source, REQUEST));
    const { start, end } = out.span as { start: number; end: number };
    const bytes = Buffer.from(source, "utf8");
    expect(bytes.subarray(start, end).toString()).toBe("3000");
    const spliced = Buffer.concat([bytes.subarray(0, start), Buffer.from("3200"), bytes.subarray(end)]);
    expect(Buffer.from(out.source as string, "utf8").equals(spliced)).toBe(true);
    expect(out.output_hash).toBe(createHash("sha256").update(spliced).digest("hex"));
  });

  it("names whose fault a refusal is, with spans only into the text the caller holds", async () => {
    const client = await connect();
    const plain = { room: "a", set: "size.w=3200", old: "3000" };
    const A = "room id=a at (0,0) size 3000x3000";
    const of = (body: string, more = {}) => call(client, "edit", args(`plan "A" {\n${body}\n}`, { ...plain, ...more }));
    const broken = await of(`${A}\nroom id=b at (5000,0) size 0x0`);
    refused(broken, "compile-error", "source");
    expect(codes(broken)).toContain("E_ROOM_SIZE");
    expect((broken.diagnostics as Array<{ span?: unknown }>)[0]!.span).toBeDefined();
    refused(await of(`level 1 "G" { ${A} }`), "levels", "source");
    refused(await of(`import "x.arch": sofa\n${A}`), "imports", "source");
    // The edited plan fails where this one compiles: the call's fault, and no position in a text not returned.
    const tight =
      "room id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100";
    const failed = await of(tight);
    refused(failed, "compile-error");
    expect(failed.side).toBe("candidate");
    expect(failed.diagnostics).not.toEqual([]);
    for (const d of failed.diagnostics as object[])
      expect(Object.keys(d).sort()).toEqual(["code", "message", "severity"]);
    // A width read from a name: the refusal gives the name to pass back.
    const { via, ...bare } = REQUEST;
    const named = await call(client, "edit", args(SKETCH, bare));
    refused(named, "parameter");
    expect(named.parameter).toBe(via);
    refused(await of(A, { room: "b" }), "room-id");
    refused(await of(A, { set: "size.h=3200" }), "unsupported-field");
    refused(await of(A, { set: "size.w=3000" }), "unchanged");
    refused(await of(A, { set: "size.w=3.2m" }), "invalid-literal");
    refused(await of(A, { set: "size.w=99999999999" }), "out-of-range");
    refused(await of(`grid 100\n${A}`, { set: "size.w=3201" }), "grid-snapped");
    refused(await of(A, { lock: [] }), "empty-lock");
  });

  it("an argument that is missing or of the wrong type is refused by the schema", async () => {
    const client = await connect();
    const good = args(SKETCH, REQUEST);
    const { expected_hash: _h, ...noHash } = good;
    for (const bad of [noHash, { ...good, old: 3000 }, { ...good, lock: "r_main" }, { ...good, lock: [1] }])
      expect((await client.callTool({ name: "edit", arguments: bad })).isError).toBe(true);
  });

  it("a reply over the byte cap is refused whole, keeping the reason it was refused for", async () => {
    const client = await connect();
    // One id of 1.2 million characters: a refused lock's report repeats it past the cap.
    const lock = ["x".repeat(1_200_000)];
    const out = await call(client, "edit", args(SKETCH, { ...REQUEST, lock }));
    refused(out, "lock-unchecked");
    expect(out.error).toContain(String(EDIT_RESPONSE_CAP_BYTES));
    expect(out).not.toHaveProperty("impact");
    expect(JSON.stringify(out).length).toBeLessThan(500);
  }, 30_000);

  it("a successful reply over the byte cap is refused whole", async () => {
    const client = await connect();
    // Each room hangs off the one before, so widening the first moves them all, and each row's `why` names
    // several rooms of the chain. Long ids make that pass the cap with few rooms.
    const chain = (rooms: number) => {
      const id = (i: number) => `r${i}${"x".repeat(900)}`;
      let body = `room id=${id(0)} at (0,0) size 3000x900\n`;
      for (let i = 1; i < rooms; i++) body += `room id=${id(i)} right-of ${id(i - 1)} size 900x900\n`;
      return args(`plan "Chain" {\n${body}}\n`, { room: id(0), set: "size.w=3200", old: "3000" });
    };
    expect((await call(client, "edit", chain(40))).ok).toBe(true);
    const out = await call(client, "edit", chain(140));
    refused(out, "reply-too-large");
    expect(out.error).toContain(String(EDIT_RESPONSE_CAP_BYTES));
    expect(out).not.toHaveProperty("impact");
  }, 30_000);

  it("a `keep` the edit breaks, or a new warning, does not refuse it: `impact` lists both", async () => {
    const client = await connect();
    const out = await call(client, "edit", args(BROKEN_KEEP, { room: "a", set: "size.w=1000", old: "3000" }));
    expect(out).toMatchObject({ ok: true, source: BROKEN_KEEP.replace("3000x", "1000x") });
    const { keeps, diagnostics } = out.impact as {
      keeps: { broke: object[] };
      diagnostics: { broke: Array<{ code: string }> };
    };
    expect(keeps.broke).toEqual([
      expect.objectContaining({
        keep: "fixed a.right at 3000",
        grade: "hard",
        residual_mm: { before: 0, after: -2000 },
      }),
    ]);
    expect(diagnostics.broke.map((d) => d.code)).toContain("W_ROOM_TOO_SMALL");
    // The gate the description names does fail on it.
    const gate = await call(client, "validate", { source: out.source, strict: true });
    expect(gate.ok).toBe(false);
    expect(codes(gate)).toContain("W_KEEP_VIOLATED");
  });

  it("a refusal's comparison gives no position in the text it withholds", async () => {
    const client = await connect();
    // 900 to 1000 is a digit longer, so every later statement stands elsewhere in the edited text.
    const source = `plan "Shift" {
  let W = 900
  room id=a at (0,0) size W x 3000
  room at (5000,0) size 1000x1000
  room id=b at (W,0) size 2000x3000
  keep fixed a.right at 900
  keep fixed a.left at 0
  keep fixed b.left at 1000
}
`;
    const request = { room: "a", set: "size.w=1000", old: "900", via: "W" };
    const out = await call(client, "edit", args(source, { ...request, lock: ["b", "room_2"] }));
    refused(out, "lock-changed");
    type Row = Record<string, unknown> & { before?: { span: [number, number] } };
    const { lock, keeps } = out.impact as {
      lock: Record<"violations" | "refused", Row[]>;
      keeps: Record<"broke" | "held" | "healed" | "added", Row[]>;
    };
    expect([lock.violations.map((v) => v.id), lock.refused.map((v) => v.id)]).toEqual([["b"], ["room_2"]]);
    expect([keeps.broke.length, keeps.held.length, keeps.healed.length]).toEqual([1, 1, 1]);
    for (const row of [...lock.violations, ...lock.refused]) {
      expect(row).not.toHaveProperty("after");
      // What stays is measured in the caller's own text.
      expect(source.slice(...row.before!.span)).toMatch(/^room .*size \d+x\d+$/);
    }
    for (const row of Object.values(keeps).flat()) expect(row).not.toHaveProperty("span");
    // An accepted edit returns the text, so its report keeps every position, each true in that text.
    const { source: next, impact } = await call(client, "edit", args(source, request));
    const span = (impact as { keeps: { broke: Array<{ span: [number, number] }> } }).keeps.broke[0]!.span;
    expect((next as string).slice(...span)).toBe("keep fixed a.right at 900");
    // The check `refused` makes does see them: the core's own answer, before the tool strips it, fails it.
    const raw = coreEdit(source, source, { ...request, lock: ["b", "room_2"] });
    expect(withheldPositions({ ...raw })).toEqual([
      "impact.keeps.broke[].span[]",
      "impact.keeps.healed[].span[]",
      "impact.keeps.held[].span[]",
      "impact.lock.refused[].after.span[]",
      "impact.lock.violations[].after.span[]",
    ]);
  });

  it("the check on refusals takes a field it does not know for a position", () => {
    const span = [3, 9];
    // The caller's own text, and measures.
    const fine = {
      line: 3,
      reads: [{ line: 3, span: { start: 3, end: 9 } }],
      diagnostics: [{ line: 1, col: 2, span, related: [{ line: 1, col: 2, span }], fixes: [{ edits: [{ span }] }] }],
    };
    const keeps = { removed: [{ occurrence: 1, span }], unchanged_count: 2 };
    expect(withheldPositions({ side: "parent", ...fine, impact: { keeps } })).toEqual([]);
    // The same errors are positions in the edited text when that is the text they are about.
    expect(withheldPositions({ side: "candidate", ...fine })).toEqual([
      "diagnostics[].col",
      "diagnostics[].fixes[].edits[].span[]",
      "diagnostics[].line",
      "diagnostics[].related[].col",
      "diagnostics[].related[].line",
      "diagnostics[].related[].span[]",
      "diagnostics[].span[]",
    ]);
    const added = { next: { at: 41 }, impact: { changed: [{ where: span }], summary: ["ok", "see line 4, column 2"] } };
    expect(withheldPositions(added)).toEqual(["impact.changed[].where[]", "impact.summary[]", "next.at"]);
    // Where a broken text expected something is an offset in that text. How far a contact moved, how many
    // steps a chain leaves out and a storey's number are measures (RM9.458).
    const hint = { diagnostics: [{ expectedAt: 12 }] };
    expect(withheldPositions({ side: "parent", ...hint })).toEqual([]);
    expect(withheldPositions({ side: "candidate", ...hint })).toEqual(["diagnostics[].expectedAt"]);
    const contact = { room: "a", edge: "right", axis: "x", stayed_mm: 4000, moved_to_mm: 4500, gap_mm: 500 };
    const impact = {
      changed: [{ omitted: { steps: 7 } }],
      held: [{ because: [{ contact }] }],
      roofs: [{ level: 2 }],
      coverage: { storeys: { before: [1, 2], after: [1, 2] } },
    };
    expect(withheldPositions({ impact })).toEqual([]);
  });

  it("its description sends the reader to `impact.keeps`, and the README names the two refusals it left out (RM9.483)", async () => {
    const text = (await (await connect()).listTools()).tools.find((t) => t.name === "edit")?.description ?? "";
    expect(text).toMatch(/a broken `keep` won't stop it: read `impact\.keeps`/);
    const readme = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../README.md"), "utf8");
    const row = readme.split(/\r?\n/).find((l) => l.startsWith("| `edit` |")) ?? "";
    expect(row).toMatch(/does not compile before or after the edit \(`compile-error`\)/);
    // A fault in the named room itself has its own reason, and the list is of examples (RM9.458).
    expect(row).toMatch(/because of the named room itself \(`room-id`, `not-root` or `duplicate-clause`\)/);
    expect(row).toMatch(/for example when .* These are examples, not the full list: read the `reason`\./);
    expect(row).toMatch(/hosted server also refuses .*\(`source-too-large`\)/);
  });

  it("the example in its description runs, and answers compact JSON", async () => {
    const client = await connect();
    const text = (await client.listTools()).tools.find((t) => t.name === "edit")?.description ?? "";
    const example = JSON.parse(/Example: (\{.*?\})\. /.exec(text)![1]!) as { source: string };
    const out = await call(client, "edit", example);
    expect(out).toMatchObject({ ok: true, locks: { requested: false } });
    expect(out.source).toBe(example.source.replace("3000x", "3200x"));
    for (const more of [{}, { old: "1" }, { expected_hash: "" }]) {
      const reply = (await client.callTool({ name: "edit", arguments: { ...example, ...more } })) as {
        content: Array<{ text: string }>;
      };
      expect(reply.content[0]!.text).toBe(JSON.stringify(JSON.parse(reply.content[0]!.text)));
    }
  });
});

describe("reroll tool (AF25)", () => {
  /** Three windows 3000 mm apart: one run `reroll` rolls into a `for` loop. */
  const ROW = `plan "Row" {
  wall exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=r1 at (0,0) size 9000x4000 label "Hall"
  window at (1500,0) width 1200 wall exterior
  window at (4500,0) width 1200 wall exterior
  window at (7500,0) width 1200 wall exterior
}
`;

  it("returns the CLI's suggestions, and the loop compiles to the same drawing", async () => {
    const client = await connect();
    const out = await call(client, "reroll", { source: ROW });
    const dir = mkdtempSync(join(tmpdir(), "mcp-reroll-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, ROW, "utf8");
      const cli = await runFreshCli(["reroll", file, "--json"]);
      expect(cli.status, cli.stderr).toBe(0);
      // Every key matches the CLI's report, `complete` included: both come from the core's `rerollChecked`.
      expect(out).toEqual(JSON.parse(cli.stdout));
      expect(out.complete).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const [s] = out.suggestions as Array<{ span: { start: number; end: number }; replacement: string; count: number }>;
    expect(s).toMatchObject({ count: 3, loopVar: "i" });
    const rolled = ROW.slice(0, s!.span.start) + s!.replacement + ROW.slice(s!.span.end);
    const before = await call(client, "compile", { source: ROW });
    const after = await call(client, "compile", { source: rolled });
    expect(after.output).toBe(before.output);
  }, 30000);

  it("an empty list on a plan with no run; a broken plan is a source failure, never an all-clear", async () => {
    const client = await connect();
    expect(await call(client, "reroll", { source: CLEAN })).toMatchObject({
      ok: true,
      complete: true,
      suggestions: [],
    });
    const bad = await call(client, "reroll", { source: 'plan "B" { room at (0,0) size 0x0 }' });
    expect(bad).toMatchObject({ ok: false, error_kind: "source", complete: true, suggestions: [] });
    expect(codes(bad)).toEqual(["E_ROOM_SIZE"]);
    // The CLI gives the same conclusion on the same plan (RM9.179): exit 2, the same envelope.
    const dir = mkdtempSync(join(tmpdir(), "mcp-reroll-bad-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, 'plan "B" { room at (0,0) size 0x0 }', "utf8");
      const cli = await runFreshCli(["reroll", file, "--json"]);
      expect(cli.status, cli.stderr).toBe(2);
      expect(bad).toEqual(JSON.parse(cli.stdout));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);

  it("a plan past the core's budget is complete:false, as the core says", async () => {
    // The 64 KiB plan of three-window runs `test/reroll-budget.test.ts` runs out the budget on.
    const lines: string[] = [];
    let len = 0;
    for (let k = 0; len < 64 * 1024; k++) {
      const row = Math.floor(k / 8);
      const x0 = (k % 8) * 4000;
      const y = row * 2000;
      const g: string[] = [];
      if (k % 8 === 0) g.push(`  wall id=w${row} exterior thickness 200 { (0,${y}) (32000,${y}) }`);
      for (let i = 0; i < 3; i++) g.push(`  window at (${x0 + 500 + i * 1000},${y}) width 600 wall w${row}`);
      g.push(`  window id=s${k} at (${x0 + 3500},${y}) width 600 wall w${row}`);
      for (const l of g) len += l.length + 1;
      lines.push(...g);
    }
    const src = `plan "Windows" {\n  units mm\n${lines.join("\n")}\n}\n`;
    const out = await call(await connect(), "reroll", { source: src });
    expect(out).toMatchObject({ ok: true, complete: false });
    expect((out.suggestions as unknown[]).length).toBeLessThanOrEqual(2);
  }, 120000);

  it("the example in its description rolls three rooms into one loop", async () => {
    const client = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "reroll")?.description ?? "",
    )?.[1];
    expect(example, "reroll's description carries an example call").toBeDefined();
    const out = await call(client, "reroll", JSON.parse(example as string));
    expect(out).toMatchObject({ ok: true, complete: true, suggestions: [{ count: 3 }] });
    const description = (await client.listTools()).tools.find((t) => t.name === "reroll")?.description ?? "";
    expect(description, "says what complete:false means").toMatch(/complete:false.*budget.*ran out/);
    // The list puts the plan body's runs before component bodies', so it is not in source order.
    expect(description, "says how to order several").toMatch(/sort them by `span\.start`, highest first/);
    expect(description).not.toMatch(/in source order/);
  }, 30000);
});

describe("fmt and ast tools (AF25)", () => {
  /** `archlang <cmd> <file> --json` on `source`: its exit status and parsed stdout. */
  async function cli(cmd: "fmt" | "ast", source: string) {
    const dir = mkdtempSync(join(tmpdir(), "mcp-fmt-ast-"));
    try {
      const file = join(dir, "plan.arch");
      writeFileSync(file, source, "utf8");
      const r = await runFreshCli([cmd, file, "--json"]);
      return { status: r.status, out: JSON.parse(r.stdout) as Record<string, unknown> };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  /** A tool payload without the fields only the MCP result carries. */
  const asCli = (out: Record<string, unknown>, cliOut: Record<string, unknown>) => {
    const rest = { ...out };
    if (!("error_kind" in cliOut)) delete rest.error_kind;
    // The CLI's `ast` carries no hash; its `fmt` does, and must equal the tool's.
    if (!("source_hash" in cliOut)) delete rest.source_hash;
    return rest;
  };
  const UGLY = 'plan "Ugly" {   room id=a at (0,0)   size 4000x3000 label "Room"   }\n';
  const BROKEN = 'plan "B" {\n  room at (0,0) size 4000x\n}\n';

  it("fmt returns the CLI's report: the formatted text, changed, and its hash", async () => {
    const client = await connect();
    const out = await call(client, "fmt", { source: UGLY });
    const c = await cli("fmt", UGLY);
    expect(c.status).toBe(0);
    expect(asCli(out, c.out)).toEqual(inToolWords(c.out));
    expect(out).toMatchObject({ ok: true, parsed: true, changed: true });
    expect(out.error_kind).toBeUndefined();
    expect(out.output_hash).toBe(sha256(out.formatted as string));
    expect(out.source_hash).toBe(sha256(UGLY));
    // Canonical text is a fixpoint: nothing changes the second time.
    const again = await call(client, "fmt", { source: out.formatted as string });
    expect(again).toMatchObject({ ok: true, changed: false, formatted: out.formatted });
  }, 30000);

  it("fmt refuses a source that does not parse, as the CLI does: unchanged text, the errors, error_kind source", async () => {
    const out = await call(await connect(), "fmt", { source: BROKEN });
    const c = await cli("fmt", BROKEN);
    expect(c.status).toBe(2);
    expect(asCli(out, c.out)).toEqual(inToolWords(c.out));
    expect(out).toMatchObject({ ok: false, parsed: false, changed: false, formatted: BROKEN, error_kind: "source" });
    expect(codes(out)).toContain("E_PARSE");
  }, 30000);

  it("ast returns the CLI's span-bearing tree, and still a tree (with the errors) for a broken source", async () => {
    const client = await connect();
    const out = await call(client, "ast", { source: UGLY });
    const c = await cli("ast", UGLY);
    expect(c.status).toBe(0);
    expect(asCli(out, c.out)).toEqual(inToolWords(c.out));
    expect(out).toMatchObject({ ok: true });
    expect(JSON.stringify(out.ast)).toContain('"span"');
    const bad = await call(client, "ast", { source: BROKEN });
    const cb = await cli("ast", BROKEN);
    expect(cb.status).toBe(2);
    expect(asCli(bad, cb.out)).toEqual(inToolWords(cb.out));
    expect(bad).toMatchObject({ ok: false, error_kind: "source" });
    expect(codes(bad)).toContain("E_PARSE");
  }, 30000);

  it("ast is compact JSON, and a deeply nested source at the input cap stays under the response cap or is refused by name", async () => {
    const client = await connect();
    const cap = 64 * 1024;
    const probes: Record<string, string> = {
      list: `${`let b = ${"[".repeat(250)}1${"]".repeat(250)}\n`.repeat(Math.floor(cap / 510))}`,
      sum: `${`let b = ${"1+".repeat(250)}1\n`.repeat(Math.floor(cap / 510))}`,
      nestedIf: `${"if true { ".repeat(120)}${"}".repeat(120)}\n`,
    };
    for (const [name, source] of Object.entries(probes)) {
      expect(Buffer.byteLength(source), name).toBeLessThanOrEqual(cap);
      const r = await client.callTool({ name: "ast", arguments: { source } });
      const text = (r.content as Array<{ text: string }>)[0]!.text;
      expect(text, name).not.toContain("\n");
      expect(Buffer.byteLength(text), name).toBeLessThanOrEqual(AST_RESPONSE_CAP_BYTES + 4096);
      const out = JSON.parse(text) as Record<string, unknown>;
      if (out.ok === false && out.error_kind === "source" && typeof out.error === "string")
        expect(out.error, name).toContain(String(AST_RESPONSE_CAP_BYTES));
    }
    // A tree over the cap is refused, naming the cap, with no tree.
    const huge = `${"let b = [1,2,3,4,5,6,7,8,9]\n".repeat(2200)}`;
    const over = await call(client, "ast", { source: huge.repeat(30) });
    expect(over.ok === false ? over.error_kind : "ok").toBe("source");
    expect(over.error).toContain(String(AST_RESPONSE_CAP_BYTES));
    expect(over.ast).toBeUndefined();
    // Another tool's answer stays indented (`repair`'s; `describe` answers compact too, AF44 step 3).
    const d = (await client.callTool({ name: "repair", arguments: { source: TWO_ROOMS } })).content as Array<{
      text: string;
    }>;
    expect(d[0]!.text).toContain("\n  ");
  }, 60000);

  it("a malformed argument is the SDK's error result, never a thrown exception", async () => {
    const client = await connect();
    for (const name of ["fmt", "ast"])
      for (const args of [{}, { source: 5 }, { source: null }]) {
        const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
        expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      }
  });
});

describe("compile tool: diagnostics_only (AF44)", () => {
  /** The same call's result with the drawing taken out: no `output`, and `pages[]` without theirs. */
  const withoutDrawing = (out: Record<string, unknown>): Record<string, unknown> => {
    const { output: _output, ...rest } = out;
    const pages = rest.pages as Array<Record<string, unknown>> | undefined;
    return pages ? { ...rest, pages: pages.map(({ output: _o, ...p }) => p) } : rest;
  };
  /** A plan whose clean compile carries a warning, so a branch that dropped diagnostics would show. */
  const EMPTY = 'plan "E" { }';
  /** What Plan JSON leaves out (`dropped`), on one storey and on two. */
  const LOSSY = `plan "a legend" {
  units mm
  legend
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
}`;

  it("answers exactly the default result without the drawing, in every format and shape", async () => {
    const client = await connect();
    const cases: Record<string, unknown>[] = [
      { source: EMPTY },
      { source: NARROW_DOOR },
      { source: TWO_STOREY },
      { source: TWO_STOREY, level: 2 },
      { source: EMPTY, format: "txt" },
      { source: TWO_STOREY, format: "txt" },
      { source: LOSSY, format: "json" },
      { source: TWO_STOREY, format: "json", level: 1 },
      { plan_json: planToJson(CLEAN).json as unknown as Record<string, unknown> },
    ];
    for (const args of cases) {
      const full = await call(client, "compile", args);
      const bare = await call(client, "compile", { ...args, diagnostics_only: true });
      expect(full.ok, JSON.stringify(args)).toBe(true);
      expect(full.output, "the default answer still draws").toBeDefined();
      expect("output" in bare).toBe(false);
      expect(bare, JSON.stringify(args)).toEqual(withoutDrawing(full));
      expect(Object.keys(bare)).toEqual(Object.keys(withoutDrawing(full)));
      expect(await call(client, "compile", { ...args, diagnostics_only: false })).toEqual(full);
    }
    // The controls: these cases carry what a careless branch could drop.
    expect(codes(await call(client, "compile", { source: EMPTY, diagnostics_only: true }))).toEqual(["W_EMPTY_PLAN"]);
    const lossy = await call(client, "compile", { source: LOSSY, format: "json", diagnostics_only: true });
    expect(lossy.dropped).toEqual(expect.any(Array));
    expect(lossy.schema).toEqual(expect.any(String));
    expect(await call(client, "compile", { source: TWO_STOREY, level: 2, diagnostics_only: true })).toMatchObject({
      level: 2,
      levels: [1, 2],
    });
  });

  it("keeps the failures: a level the plan lacks, a strict warning, a source error", async () => {
    const client = await connect();
    for (const args of [
      { source: TWO_STOREY, level: 9 },
      { source: TINY, strict: true },
      { source: 'plan "Bad" { room at (0,0) size 0x0 }' },
    ]) {
      const full = await call(client, "compile", args);
      expect(full.ok, JSON.stringify(args)).toBe(false);
      expect(await call(client, "compile", { ...args, diagnostics_only: true })).toEqual(full);
    }
  });

  it("refuses format png, whose answer is the drawing", async () => {
    const client = await connect();
    const out = await call(client, "compile", { source: TINY, format: "png", diagnostics_only: true });
    expect(out).toMatchObject({ ok: false, error_kind: "arguments", format: "png" });
    expect(String(out.error)).toMatch(/diagnostics_only does not apply to format "png"/);
  });

  it("its description names validate as the check that returns no drawing", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const compile = tools.find((t) => t.name === "compile");
    expect(compile?.description).toContain("`validate`, the check that returns no drawing");
    expect(Object.keys(compile?.inputSchema.properties ?? {})).toContain("diagnostics_only");
  });
});

describe("describe, lint, validate and impact answer compact JSON (AF44 step 3)", () => {
  const compactText = async (client: Awaited<ReturnType<typeof connect>>, name: string, args: object) => {
    const res = (await client.callTool({ name, arguments: args as Record<string, unknown> })) as {
      content: Array<{ text: string }>;
    };
    return res.content[0]!.text;
  };

  const LET_PLAN = 'plan "L" {\n  let W = 4000\n  room id=r1 at (0,0) size W x 3000 label "Room"\n}';

  it("every answer, success or failure, is its value's compact JSON; compile stays pretty", async () => {
    const client = await connect();
    const broken = 'plan "Bad" { room at (0,0) size 0x0 }';
    const calls: [string, object][] = [
      ["describe", { source: CLEAN }],
      ["describe", { source: broken }],
      ["lint", { source: NARROW_DOOR }],
      ["lint", { source: CLEAN, profile: "no-such-profile" }],
      ["validate", { source: TINY, strict: true }],
      ["validate", { source: CLEAN, intent: { rooms: "x" } }],
      ["impact", { source: CLEAN, against: NARROW_DOOR }],
      ["impact", { source: CLEAN }],
      // The other answer paths: a resolve error, unknown names, and each impact refusal.
      ["lint", { source: 'plan "R" {\n  door between a and b width 900\n}' }],
      ["validate", { source: CLEAN, profile: "no-such-profile" }],
      ["validate", { source: CLEAN, taste: "no-such-taste" }],
      ["impact", { source: LET_PLAN, set: "W" }],
      ["impact", { source: LET_PLAN, set: "W=4500", lock: [] }],
      ["impact", { source: LET_PLAN, set: "W=0" }],
      ["impact", { source: LET_PLAN, set: "NOPE=1" }],
      ["impact", { source: 'plan "P" { room', against: CLEAN }],
      ["impact", { source: CLEAN, against: 'plan "P" { room at (0,0) size 0x0 }' }],
    ];
    for (const [name, args] of calls) {
      const text = await compactText(client, name, args);
      expect(text, `${name} ${JSON.stringify(args)}`).toBe(JSON.stringify(JSON.parse(text)));
      expect(text).not.toContain("\n");
    }
    const compiled = await compactText(client, "compile", { source: CLEAN, format: "txt" });
    expect(compiled).toBe(JSON.stringify(JSON.parse(compiled), null, 2));
  });
});
