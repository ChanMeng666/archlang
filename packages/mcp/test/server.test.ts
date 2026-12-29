import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import serverJson from "../server.json" with { type: "json" };
import { SHIM_VERSION } from "../src/server.js";
// The transport harness + the shared `.arch` fixtures live in ./helpers.ts, so the
// tool-coverage, resource, lockstep and fuzz suites all drive one server the same way.
import { connect, payload, TINY, TWO_STOREY } from "./helpers.js";

describe("archlang mcp server", () => {
  it("exposes the wrapping tools and resources", async () => {
    const client = await connect();
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(
      [
        "ast",
        "compile",
        "complete",
        "describe",
        "edit",
        "explain",
        "finish",
        "fix",
        "fmt",
        "impact",
        "link",
        "lint",
        "reference",
        "repair",
        "reroll",
        "score",
        "suggest",
        "validate",
      ].sort(),
    );
    // The registry description is hand-written and capped at 100 characters by the 2025-12-11
    // server schema, too short to name every tool and also say "floor plan" (GS-D6), so it says
    // what the server is for. The tool-name lockstep is held against the package README instead,
    // whose tool table has room: every registered tool has its own row there.
    expect(serverJson.description.toLowerCase()).toContain("floor plan");
    expect(serverJson.description.length).toBeLessThanOrEqual(100);
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8").toLowerCase();
    for (const tool of tools) expect(readme, `README.md has no row for "${tool}"`).toContain(`| \`${tool}\` |`);
    const resources = (await client.listResources()).resources.map((r) => r.uri).sort();
    expect(resources).toEqual([
      "archlang://capabilities",
      "archlang://context",
      "archlang://grammar",
      "archlang://intent-schema",
      "archlang://schema",
      "archlang://spec",
    ]);
  });

  it("every tool states all four MCP annotations as explicit booleans plus title: read-only, idempotent, closed-world", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    for (const t of tools) {
      // OpenAI's directory review wants explicit booleans for readOnly/destructive/openWorld
      // and Claude's Connectors Directory requires annotations.title
      expect(t.annotations).toBeDefined();
      expect(t.annotations, t.name).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: expect.any(String),
      });
      // The title must match the tool's top-level title
      expect(t.annotations!.title, t.name).toBe(t.title);
    }
  });

  it("impact documents a successful lock that checked only the lower of two rooms with the same id", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const text = tools.find((t) => t.name === "impact")?.description ?? "";
    const source = `plan "Two" {
  level 1 { room id=r at (0,0) size 4000x3000 }
  level 2 { room id=r at (0,0) size 3500x3000 }
}`;
    const args = { source, against: source.replace("3500", "4000"), lock: ["r"] };
    const out = payload(await client.callTool({ name: "impact", arguments: args }));
    expect(out.lock).toMatchObject({ ok: true, checked: true, lowest_only: ["r"] });
    expect(text).toContain("lock.lowest_only");
    expect(text).toContain("lock.ok");
  });

  it("the describe tool's description names both room areas, each a real key of its output", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const text = tools.find((t) => t.name === "describe")?.description ?? "";
    // centreline and net figures, per room and in totals, and that the net one can be absent
    for (const key of ["area_m2", "net_area_m2", "floor_area_m2", "net_floor_area_m2"]) {
      expect(text, key).toContain(`\`${key}\``);
    }
    expect(text).toMatch(/centreline/);
    expect(text).toMatch(/absent when/);
    expect(text).toMatch(/`area_m2`, measured on the wall centrelines/);
    expect(text).toMatch(/`net_area_m2`, the floor no wall stands on, absent when it cannot be computed exactly/);
    expect(text).toMatch(/net_floor_area_m2` beside it, absent when any room.s net area is/);
    // the names are the ones `describe` actually returns, not prose that drifted from it
    const walled = `plan "W" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "Room"
}
`;
    const out = payload(await client.callTool({ name: "describe", arguments: { source: walled } }));
    const room = (out.rooms as { area_m2: number; net_area_m2: number }[])[0];
    expect(room).toHaveProperty("area_m2");
    expect(room).toHaveProperty("net_area_m2");
    expect(out.totals).toHaveProperty("floor_area_m2");
    expect(out.totals).toHaveProperty("net_floor_area_m2");
    expect(room?.net_area_m2).toBeLessThan(room?.area_m2 ?? 0);
    expect(out.caption).toContain("Room (10.64 m² net)");
    const outline = payload(await client.callTool({ name: "describe", arguments: { source: TINY } }));
    // The wall-free room has no deduction (net default, owner ruling 2026-12-11).
    expect(outline.caption).toContain("Room (12 m²)");
  });

  it("compile returns SVG + diagnostics for a valid plan", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "compile", arguments: { source: TINY, format: "svg" } }));
    expect(out.ok).toBe(true);
    expect(out.format).toBe("svg");
    expect(typeof out.output).toBe("string");
    expect(out.output as string).toContain("<svg");
    expect(Array.isArray(out.diagnostics)).toBe(true);
  });

  it("compile reports errors as data (never throws) for a broken plan", async () => {
    const client = await connect();
    const out = payload(
      await client.callTool({ name: "compile", arguments: { source: 'plan "X" { room at (0,0) }' } }),
    );
    expect(out.ok).toBe(false);
    expect((out.diagnostics as unknown[]).length).toBeGreaterThan(0);
  });

  it("introduces itself with its REAL version, not a hardcoded literal", async () => {
    const client = await connect();
    // The handshake version was frozen at "0.2.0" through 0.2.1–0.2.2; deriving it from
    // package.json is what keeps it honest, so pin it to the package rather than to a string.
    expect(SHIM_VERSION).toBe(pkg.version);
    expect(client.getServerVersion()?.version).toBe(pkg.version);
  });

  it("compile returns every storey of a multi-storey plan, not just the ground floor", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "compile", arguments: { source: TWO_STOREY } }));
    expect(out.ok).toBe(true);
    const pages = out.pages as Array<{ level: number; name?: string; output: string }>;
    expect(pages.map((p) => p.level)).toEqual([1, 2]);
    expect(pages.map((p) => p.name)).toEqual(["Ground floor", "First floor"]);
    // `output` stays the lowest storey, so a level-unaware caller is unaffected.
    expect(out.output).toBe(pages[0]?.output);
    // Each storey is its own drawing: the upper floor is not a copy of the ground floor.
    expect(pages[1]?.output).not.toBe(pages[0]?.output);
  });

  it("compile --level renders one storey, and refuses one the plan lacks", async () => {
    const client = await connect();
    const one = payload(await client.callTool({ name: "compile", arguments: { source: TWO_STOREY, level: 2 } }));
    expect(one.ok).toBe(true);
    expect(one.level).toBe(2);
    expect(one.pages).toBeUndefined();
    const bad = payload(await client.callTool({ name: "compile", arguments: { source: TWO_STOREY, level: 7 } }));
    expect(bad.ok).toBe(false);
    expect(bad.levels).toEqual([1, 2]);
    expect(bad.output).toBeUndefined();
  });

  it("a single-storey compile carries no pages key", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "compile", arguments: { source: TINY } }));
    expect(out.ok).toBe(true);
    expect(out.pages).toBeUndefined();
  });

  it("describe returns rooms and totals", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "describe", arguments: { source: TINY } }));
    expect(out.ok).toBe(true);
    expect((out.rooms as unknown[]).length).toBe(1);
  });

  it("validate accepts an intent and passes a satisfied brief", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "validate", arguments: { source: TINY, intent: { rooms: 1 } } }));
    expect(out.ok).toBe(true);
    const intent = out.intent as Record<string, unknown>;
    expect(intent.ok).toBe(true);
    expect(intent.satisfied).toBe(intent.total);
    expect(Array.isArray(intent.feedback)).toBe(true);
  });

  it("validate returns each bound size's figure, its residual and what it reads", async () => {
    const client = await connect();
    const source = `plan "W" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "Room"
}
`;
    const intent = {
      roomDimensions: [
        {
          room: "r",
          widthMm: { min: 4000, source: "4 m on centrelines" },
          clearSpanMm: { min: 2900, source: "2.9 m clear" },
        },
        { room: "gone", clearSpanMm: { min: 1000, source: "1 m clear" } },
      ],
    };
    const out = payload(await client.callTool({ name: "validate", arguments: { source, intent } }));
    const got = out.intent as { measures: Record<string, unknown>[]; scope: { bases: Record<string, unknown>[] } };
    expect(got.measures).toMatchObject([
      { path: "/roomDimensions/0/widthMm", unit: "mm", measured: [4000], residual: [0], pass: true },
      { path: "/roomDimensions/0/clearSpanMm", unit: "mm", measured: [2800], residual: [-100], pass: false },
      { path: "/roomDimensions/1/clearSpanMm", reason: "room-not-found", pass: false },
    ]);
    expect(got.measures[2]).not.toHaveProperty("measured");
    // Each figure's basis stands under the same path.
    const bases = new Map(got.scope.bases.map((b) => [b.path, b.reads]));
    expect(bases.get("/roomDimensions/0/clearSpanMm")).toContain("between wall faces");
    expect(bases.get("/roomDimensions/0/widthMm")).toContain("centreline");
    // Nothing bound, no key.
    const plain = payload(await client.callTool({ name: "validate", arguments: { source, intent: { rooms: 1 } } }));
    expect("measures" in (plain.intent as object)).toBe(false);
  });

  it("validate fails when a gating intent assertion is missed", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "validate", arguments: { source: TINY, intent: { rooms: 3 } } }));
    expect(out.ok).toBe(false);
    const intent = out.intent as Record<string, unknown>;
    expect(intent.ok).toBe(false);
    const violations = intent.violations as Array<{ code: string; gate: boolean }>;
    expect(violations.some((v) => v.code === "E_INTENT_ROOM_COUNT" && v.gate === true)).toBe(true);
  });

  it("validate reports an impossible brief first, as E_INTENT_INFEASIBLE with its arithmetic", async () => {
    const client = await connect();
    const intent = {
      roomsInclude: [
        { concept: "bedroom", count: { min: 3 }, areaM2: { min: 12, source: "three bedrooms of at least 12 m²" } },
      ],
      totalAreaM2: { max: 30, source: "at most 30 m² in all" },
    };
    const out = payload(await client.callTool({ name: "validate", arguments: { source: TINY, intent } }));
    expect(out.ok).toBe(false);
    const block = out.intent as {
      violations: Array<{ code: string; message: string; gate: boolean }>;
      feedback: string[];
    };
    expect(block.violations[0]).toEqual({
      code: "E_INTENT_INFEASIBLE",
      message:
        'intent /roomsInclude/0/areaM2 + /roomsInclude/0/count + /totalAreaM2: no plan with non-overlapping rooms can meet these numbers together: 3 "bedroom" × at least 12 m² = 36 m² of rooms, above the total floor area of at most 30 m² (/totalAreaM2)',
      gate: true,
    });
    expect(block.feedback[0]).toMatch(/^Relax one of: /);
    expect(block.feedback[0]).not.toContain("counting each room for one entry");

    const mixed = {
      roomsInclude: ["bedroom", "kitchen"].map((concept) => ({ concept, areaM2: { min: 4, source: concept } })),
      totalAreaM2: { max: 4, source: "4 m² in all" },
    };
    const source = 'plan "P" { room at (0,0) size 2000x2000 label "Bedroom Kitchen" }';
    const reply = payload(await client.callTool({ name: "validate", arguments: { source, intent: mixed } }));
    const both = reply.intent as typeof block;
    expect(both.violations[0]?.code).toBe("E_INTENT_INFEASIBLE");
    expect(both.violations[0]?.message).toContain("counting each room for one entry");
    expect(both.feedback[0]).toContain("counting each room for one entry");
  });

  it("validate returns intentErrors (data) for a malformed intent", async () => {
    const client = await connect();
    const out = payload(
      await client.callTool({ name: "validate", arguments: { source: TINY, intent: { rooms: 2.5 } } }),
    );
    expect(out).toMatchObject({ ok: false, error_kind: "arguments" });
    expect((out.intentErrors as unknown[]).length).toBeGreaterThan(0);
    expect(out.intent).toBeUndefined();
  });

  it("score meters a brief without gating", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "score", arguments: { source: TINY, brief: { rooms: 3 } } }));
    // A missed gating assertion → ok:false, but score still reports a fraction in [0,1].
    expect(out.ok).toBe(false);
    expect(typeof out.score).toBe("number");
    expect(out.score as number).toBeGreaterThanOrEqual(0);
    expect(out.score as number).toBeLessThanOrEqual(1);
    expect(out.total).toBe(1);
  });

  it("validate and score end with `scope`: an empty brief checks nothing, so nothing holds (AF31)", async () => {
    const client = await connect();
    const scored = payload(await client.callTool({ name: "score", arguments: { source: TINY, brief: {} } }));
    // `source_hash` is the guard's, appended after the tool's own keys.
    expect(Object.keys(scored).filter((k) => k !== "source_hash")).toEqual([
      "ok",
      "satisfied",
      "total",
      "score",
      "subscores",
      "violations",
      "scope",
    ]);
    expect([scored.score, (scored.scope as Record<string, unknown>).holds]).toEqual([1, false]);
    const checked = payload(await client.callTool({ name: "validate", arguments: { source: TINY, intent: {} } }));
    const block = checked.intent as Record<string, unknown>;
    expect(Object.keys(block).at(-1)).toBe("scope");
    expect(block.scope).toMatchObject({ checked: 0, holds: false, coverage: "unknown" });
  });

  it("score returns intentErrors (data) for a malformed brief", async () => {
    const client = await connect();
    const out = payload(await client.callTool({ name: "score", arguments: { source: TINY, brief: { rooms: 2.5 } } }));
    expect(out).toMatchObject({ ok: false, error_kind: "arguments" });
    expect(out.score).toBeUndefined();
    expect((out.intentErrors as unknown[]).length).toBeGreaterThan(0);
  });

  it("score's description example scores a one-room plan against a one-room brief (RM9.18)", async () => {
    const client = await connect();
    const example = /Example: (\{.*?\})\. /.exec(
      (await client.listTools()).tools.find((t) => t.name === "score")?.description ?? "",
    )?.[1];
    expect(example, "score's description carries an example call").toBeDefined();
    const out = payload(await client.callTool({ name: "score", arguments: JSON.parse(example as string) }));
    expect(out).toMatchObject({ ok: true, satisfied: 1, total: 1, score: 1 });
  });

  it("score refuses a plan that does not resolve as a source failure, not a missed assertion (RM9.18)", async () => {
    const client = await connect();
    const bad = 'plan "Bad" { room at (0,0) size 0x0 }';
    const out = payload(await client.callTool({ name: "score", arguments: { source: bad, brief: { rooms: 1 } } }));
    expect(out).toMatchObject({ ok: false, error_kind: "source" });
    expect((out.diagnostics as Array<{ code: string }>).map((d) => d.code)).toEqual(["E_ROOM_SIZE"]);
    expect(out.score).toBeUndefined();
  });

  it("serves the language spec resource", async () => {
    const client = await connect();
    const res = await client.readResource({ uri: "archlang://spec" });
    const text = (res.contents[0] as { text?: string }).text ?? "";
    expect(text.length).toBeGreaterThan(100);
  });

  it("serves the intent JSON schema resource", async () => {
    const client = await connect();
    const res = await client.readResource({ uri: "archlang://intent-schema" });
    const text = (res.contents[0] as { text?: string }).text ?? "";
    expect(text).toContain("roomsInclude");
    expect(() => JSON.parse(text)).not.toThrow();
  });
});
