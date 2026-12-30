/** AF31: `scope` reports what a brief's check covered apart from how it scored: the denominator, what is unmet (advisory too), what was never measured, that the original brief's coverage is unknown, and what each area band reads. Score and fields unchanged. */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Intent, feedbackForResult, intentScope, validateIntent } from "../src/index.js";
import { call, connect } from "../packages/mcp/test/helpers.js";
import { runArch } from "./helpers/cli.js";

/** One bedroom, 3600 × 3520 on centrelines (12.67 m²) inside 100 mm walls: 3500 × 3420 clear, 11.97 m² net. */
const BED = `plan "P" {
  units mm
  room id=bed at (0,0) size 3600x3520 uses bedroom
  walls from rooms exterior 100 partition 100
  door on bed.bottom at center width 800
  window on bed.top width 1200
}
`;

/** living → hall → bedroom: a door joins each to the hall, none joins them. */
const HALL = `plan "P" {
  units mm
  grid 100
  room id=living at (0,0) size 4000x4000 uses living
  room id=hall right-of living size 1500x4000 uses hall
  room id=bedroom right-of hall size 3000x4000 uses bedroom
  walls from rooms exterior 200 partition 100
  door on hall.bottom at center width 900 swing into hall
  door between living and hall at center width 800
  door between hall and bedroom at center width 800
  window on living.left width 1500
  window on bedroom.right width 1200
}
`;

const scopeOf = (src: string, intent: Intent) => {
  const result = validateIntent(src, intent);
  return { result, scope: intentScope(src, intent, result) };
};

const dir = mkdtempSync(join(tmpdir(), "intent-scope-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, body: unknown): string => {
  const p = join(dir, name);
  writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body));
  return p;
};

describe("scope, apart from the score (AF31)", () => {
  it("an empty brief checks nothing: it still scores 1, but nothing holds and coverage is unknown", () => {
    const { result, scope } = scopeOf(BED, {});
    expect([result.ok, result.satisfied, result.total]).toEqual([true, 0, 0]);
    expect(scope).toEqual({
      checked: 0,
      satisfied: 0,
      holds: false,
      unmet: [],
      unmeasured: [],
      coverage: "unknown",
      bases: [],
    });
  });

  it("a brief mapped in part: what was checked holds, but coverage of the original stays unknown", () => {
    // The brief also asked for a desk and a quiet room; neither became an assertion.
    const { scope } = scopeOf(BED, { roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] });
    expect([scope.checked, scope.satisfied, scope.holds, scope.coverage]).toEqual([2, 2, true, "unknown"]);
  });

  it("an advisory miss leaves `ok` true, but not `holds`, and is listed as unmet with gate false", () => {
    const intent: Intent = {
      roomsInclude: [{ concept: "bedroom" }, { concept: "living-room" }],
      adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "the bedroom off the living room" },
    };
    const { result, scope } = scopeOf(HALL, intent);
    expect(result.ok).toBe(true);
    expect([scope.checked, scope.satisfied, scope.holds]).toEqual([3, 2, false]);
    expect(scope.unmet).toEqual([{ path: "/adjacency", code: "E_INTENT_NOT_ADJACENT", gate: false }]);
  });

  it("11.97 m² net against a 12 m² minimum: the centreline band passes, the net reading does not", () => {
    const intent: Intent = {
      roomsInclude: [{ concept: "bedroom", areaM2: { min: 12, source: "a bedroom of at least 12 m² net" } }],
    };
    const { result, scope } = scopeOf(BED, intent);
    // The verdict and `areaM2`'s centreline reading are what they were.
    expect([result.ok, result.satisfied, result.total]).toEqual([true, 2, 2]);
    expect(scope.bases).toEqual([
      {
        path: "/roomsInclude/0/areaM2",
        reads: "the room's floor to its wall centrelines (the exact figure `area_m2` prints rounded), not net_area_m2",
        net: [{ room: "bed", net_m2: 11.97, verdict: "outside" }],
        needs: 1,
      },
    ]);
    // The same number on another basis is not "met": nothing unmet, yet it does not hold.
    expect([scope.unmet, scope.holds]).toEqual([[], false]);
  });

  it("a net figure printed equal to a bound is undetermined, never credited", () => {
    // 4100 × 3100 on centrelines inside 100 mm walls: exactly 4000 × 3000 clear, 12.00 m².
    const src = BED.replace("size 3600x3520", "size 4100x3100");
    const intent: Intent = { roomsInclude: [{ concept: "bedroom", areaM2: { min: 12, source: "12 m²" } }] };
    expect(scopeOf(src, intent).scope.bases[0]!.net).toEqual([{ room: "bed", net_m2: 12, verdict: "undetermined" }]);
  });

  it("a bound within the print's rounding is undetermined too, either side", () => {
    const at = (min: number) =>
      scopeOf(BED, { roomsInclude: [{ concept: "bedroom", areaM2: { min, source: "x" } }] }).scope.bases[0]!.net![0]!
        .verdict;
    expect([at(11.966), at(11.974), at(11.96), at(11.98)]).toEqual([
      "undetermined",
      "undetermined",
      "within",
      "outside",
    ]);
  });

  it("an undetermined net figure proves nothing: `holds` stays false", () => {
    const { scope } = scopeOf(BED, { roomsInclude: [{ concept: "bedroom", areaM2: { min: 11.97, source: "x" } }] });
    expect([scope.unmet, scope.bases[0]!.net![0]!.verdict, scope.holds]).toEqual([[], "undetermined", false]);
  });

  it("a band met on both bases holds", () => {
    const { scope } = scopeOf(BED, { roomsInclude: [{ concept: "bedroom", areaM2: { min: 11, source: "11 m²" } }] });
    expect([scope.bases[0]!.net![0]!.verdict, scope.holds]).toEqual(["within", true]);
  });

  it("a band that needs one room holds when one of two reads within net", () => {
    const two = BED.replace(
      "  walls from rooms",
      "  room id=small right-of bed size 3000x3520 uses bedroom\n  window on small.top width 1200\n  walls from rooms",
    ).replace(
      "door on bed.bottom at center width 800",
      "door on bed.bottom at center width 800\n  door between bed and small at center width 800",
    );
    const { result, scope } = scopeOf(two, {
      roomsInclude: [{ concept: "bedroom", count: { min: 1 }, areaM2: { min: 11, source: "one of at least 11 m²" } }],
    });
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(scope.bases[0]!.net!.map((n) => [n.room, n.verdict])).toEqual([
      ["bed", "within"],
      ["small", "outside"],
    ]);
    expect([scope.bases[0]!.needs, scope.holds]).toEqual([1, true]);
  });

  it("a total band read net: 11.97 m² against at least 12 m² does not hold", () => {
    const { result, scope } = scopeOf(BED, { totalAreaM2: { min: 12, source: "at least 12 m² net" } });
    expect([result.ok, scope.unmet]).toEqual([true, []]);
    expect(scope.bases[0]!.net_total).toEqual({ net_m2: 11.97, verdict: "outside" });
    expect(scope.holds).toBe(false);
  });

  it("does not award a zero or near-match room count on a rejected plan", () => {
    for (const source of ['plan "P" { room id=a at (0,0) size 0x3000 }', 'plan "P" { room']) {
      for (const rooms of [0, 1, 4]) {
        const { result, scope } = scopeOf(source, { rooms });
        expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
        expect(result).toMatchObject({ ok: false, satisfied: 0, total: 1, subscores: { rooms: 0 } });
        expect(scope).toMatchObject({
          holds: false,
          unmet: [{ path: "/rooms", code: "E_INTENT_UNMEASURED", gate: true }],
          unmeasured: ["/rooms"],
        });
        expect(feedbackForResult(result)[0]).toContain("Resolve the plan errors");
      }
    }
    const empty = scopeOf('plan "P" { wall partition thickness 100 { (0,0) (2000,0) } }', { rooms: 0 });
    expect(empty.result).toMatchObject({ ok: true, satisfied: 1, total: 1, subscores: { rooms: 1 } });
    expect(empty.scope.unmeasured).toEqual([]);
  });

  it("unresolved rooms cannot earn credit for zero matching rooms, windows or fixtures", () => {
    const brief = {
      roomsInclude: [
        {
          concept: "bathroom",
          count: { min: 0, max: 0 },
          areaM2: { min: 4, source: "4 m²" },
          windows: { min: 0, max: 0 },
          fixtures: [{ category: "wc", max: 0 }],
        },
      ],
    };
    const paths = [
      "/roomsInclude/0",
      "/roomsInclude/0/areaM2",
      "/roomsInclude/0/windows",
      "/roomsInclude/0/fixtures/0",
    ];
    for (const source of ['plan "P" { room', 'plan "P" { room at (0,0) size 0x3000 }']) {
      const { result, scope } = scopeOf(source, brief);
      expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
      expect(result).toMatchObject({ ok: false, satisfied: 0, total: 4, subscores: { labels: 0, area: 0 } });
      expect(scope.unmeasured).toEqual(paths);
      expect(scope.unmet).toEqual(paths.map((path) => ({ path, code: "E_INTENT_UNMEASURED", gate: true })));
      for (const hint of feedbackForResult(result)) expect(hint).toContain("Resolve the plan errors");
    }
    const resolved = scopeOf(BED, brief);
    expect(resolved.result).toMatchObject({ ok: true, satisfied: 4, total: 4 });
    expect(resolved.scope.unmeasured).toEqual([]);
  });

  it("a plan that does not compile never holds, even where a max-only band passes on nothing", () => {
    const broken = BED.replace("size 3600x3520", "size 3600x");
    const { result, scope } = scopeOf(broken, { totalAreaM2: { max: 100, source: "under 100 m²" } });
    expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect([scope.checked, scope.holds]).toEqual([1, false]);
  });

  it("an unmet band keeps its own code beside an infeasible brief, and a room never measured is listed", () => {
    const intent: Intent = {
      roomsInclude: [{ concept: "bedroom", areaM2: { min: 20, source: "20 m²" } }],
      totalAreaM2: { max: 10, source: "at most 10 m²" },
      roomDimensions: [{ room: "nursery", widthMm: { min: 2000, source: "2 m wide" } }],
    };
    const { result, scope } = scopeOf(BED, intent);
    expect(result.violations[0]!.code).toBe("E_INTENT_INFEASIBLE");
    expect(scope.unmet.map((u) => [u.path, u.code])).toEqual([
      ["/roomsInclude/0/areaM2", "E_INTENT_ROOM_AREA"],
      ["/totalAreaM2", "E_INTENT_TOTAL_AREA"],
      ["/roomDimensions/0/widthMm", "E_INTENT_UNMEASURED"],
    ]);
    expect(scope.unmeasured).toEqual(["/roomDimensions/0/widthMm"]);
  });

  it("a size band says it reads centrelines, not the clear span", () => {
    const intent: Intent = { roomDimensions: [{ room: "bed", widthMm: { min: 3600, source: "3.6 m wide" } }] };
    expect(scopeOf(BED, intent).scope.bases.map((b) => b.reads)).toEqual([
      "the room's size on wall centrelines, not its clear span",
    ]);
  });
});

describe("the CLI carries it last, and refuses what it cannot map", () => {
  it("score --brief: an empty brief still scores 1, and `scope` follows the fields it always had", async () => {
    const r = await runArch(["score", file("bed.arch", BED), "--brief", file("empty.json", {}), "--json"]);
    const out = JSON.parse(r.stdout) as Record<string, any>;
    expect(r.status).toBe(0);
    expect(Object.keys(out)).toEqual(["ok", "satisfied", "total", "score", "subscores", "violations", "scope"]);
    expect([out.score, out.scope.holds, out.scope.checked]).toEqual([1, false, 0]);
  }, 60_000);

  it("validate --intent: `scope` is the intent block's last key; the exit code is unchanged", async () => {
    const intent = { roomsInclude: [{ concept: "bedroom", areaM2: { min: 12, source: "12 m² net" } }] };
    const r = await runArch(["validate", file("bed2.arch", BED), "--intent", file("net.json", intent), "--json"]);
    const out = JSON.parse(r.stdout) as Record<string, any>;
    expect(r.status).toBe(0);
    expect(Object.keys(out.intent)).toEqual(["ok", "satisfied", "total", "subscores", "violations", "scope"]);
    expect(out.intent.scope.bases[0].net).toEqual([{ room: "bed", net_m2: 11.97, verdict: "outside" }]);
  }, 60_000);

  it("an unknown field is refused, so it is never counted as checked", async () => {
    const brief = file("unknown.json", { roomsInclude: [{ concept: "bedroom" }], colour: "blue" });
    const r = await runArch(["validate", file("bed3.arch", BED), "--intent", brief, "--json"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("/colour: unknown key");
  }, 60_000);
});

describe("brief verdicts in the API, CLI and MCP", () => {
  let client: Awaited<ReturnType<typeof connect>>;
  beforeAll(async () => {
    client = await connect();
  });
  afterAll(async () => {
    await client.close();
  });

  /** Compare the agent-facing verdicts with the public API, including each correction and its path. */
  async function validateEverywhere(source: string, intent: Intent) {
    const { result, scope } = scopeOf(source, intent);
    const { ok, satisfied, total, subscores, violations } = result;
    const expected = {
      ok,
      satisfied,
      total,
      subscores,
      violations: violations.map(({ code, message, gate }) => ({ code, message, gate })),
      feedback: feedbackForResult(result),
      scope,
    };
    const args = ["validate", "-", "--intent", file("brief.json", intent), "--feedback", "--json"];
    const cli = await runArch(args, { input: source });
    expect(cli.status, cli.stderr).toBe(ok ? 0 : 2);
    expect(JSON.parse(cli.stdout)).toMatchObject({ ok, intent: expected });
    expect(await call(client, "validate", { source, intent })).toMatchObject({ ok, intent: expected });
    return { result, scope, feedback: expected.feedback };
  }

  it("a zero room maximum still forbids a hall excused by the total room count", async () => {
    const ban = { concept: "hall", count: { max: 0 } };
    const brief = { rooms: 2, roomsInclude: [ban] };
    const { result, scope, feedback } = await validateEverywhere(HALL, brief);
    expect(result).toMatchObject({ ok: false, satisfied: 1, total: 2 });
    expect(result.assertions.map((a) => a.pass)).toEqual([true, false]);
    expect(scope.unmet).toEqual([{ path: "/roomsInclude/0", code: "E_INTENT_ROOM_MISSING", gate: true }]);
    expect(feedback).toEqual([expect.stringMatching(/1 room too many.*found 1.*Reduce the matching count to 0/)]);
    expect(validateIntent(BED, { ...brief, rooms: 1 }).ok).toBe(true);
    expect(validateIntent(HALL, { rooms: 2, roomsInclude: [{ concept: "bedroom" }] }).ok).toBe(true);

    // A room credited to a required concept cannot also count against an overlapping one.
    for (const [label, required, excluded] of [
      ["Bathroom", "bathroom", "wc"],
      ["Hall", "hall", "corridor"],
    ] as const) {
      const source = `plan "P" { room at (0,0) size 3000x4000 label "${label}" }`;
      const include = { concept: required };
      const exclude = { concept: excluded, count: { max: 0 } };
      for (const roomsInclude of [
        [include, exclude],
        [exclude, include],
      ]) {
        for (const count of [{}, { rooms: 1 }]) {
          const checked = validateIntent(source, { ...count, roomsInclude });
          expect(checked).toMatchObject({ ok: true, violations: [] });
          expect(checked.satisfied).toBe("rooms" in count ? 3 : 2);
        }
      }
    }
  }, 60_000);

  it("a zero window maximum stays satisfied after the last window is removed", async () => {
    const brief = { roomsInclude: [{ concept: "bedroom", windows: { max: 0 } }] };
    const bare = BED.replace("  window on bed.top width 1200\n", "");
    const before = await validateEverywhere(BED, brief);
    expect(before.result.violations).toMatchObject([{ code: "E_INTENT_NO_WINDOW", gate: true }]);
    expect(before.feedback).toEqual([expect.stringMatching(/^Remove every window.*needed 0–0/)]);
    const after = await validateEverywhere(bare, brief);
    expect(after.result).toMatchObject({ ok: true, satisfied: 2, total: 2, violations: [] });
    expect(after.feedback).toEqual([]);

    const windows = (max: number, facing: "N" | "S") => ({
      roomsInclude: [{ concept: "bedroom", windows: { max, facing } }],
    });
    expect(validateIntent(BED, windows(0, "S")).ok).toBe(true);
    expect(validateIntent(BED, windows(0, "N")).ok).toBe(false);
    expect(validateIntent(BED, windows(1, "N")).ok).toBe(true);
    expect(feedbackForResult(validateIntent(bare, windows(1, "N")))).toEqual([
      expect.stringMatching(/^Add a window facing N/),
    ]);
  }, 60_000);

  it("a rejected plan leaves adjacency and reachability unmeasured and advisory", async () => {
    const brief = { adjacency: { requiredEdges: { hall: ["bedroom"] }, source: "brief" }, reachable: true };
    const paths = ["/adjacency", "/reachable"];
    for (const source of ['plan "P" { room', 'plan "P" { room at (0,0) size 0x3000 }']) {
      const { result, scope, feedback } = await validateEverywhere(source, brief);
      expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
      expect(result).toMatchObject({ ok: false, satisfied: 0, total: 2, subscores: { adjacency: 0 } });
      expect(validateIntent(source, {}).subscores.adjacency).toBeNull();
      expect(result.assertions.map((a) => [a.pass, a.unread, a.contact])).toEqual([
        [false, true, undefined],
        [false, true, undefined],
      ]);
      expect(scope.unmeasured).toEqual(paths);
      expect(scope.unmet).toEqual(paths.map((path) => ({ path, code: "E_INTENT_UNMEASURED", gate: false })));
      expect(feedback).toEqual(paths.map(() => expect.stringMatching(/^Resolve the plan errors/)));
    }
    expect(validateIntent(HALL, brief)).toMatchObject({ ok: true, satisfied: 2, subscores: { adjacency: 1 } });
    const closed = HALL.replace("  door between hall and bedroom at center width 800\n", "");
    const miss = validateIntent(closed, brief);
    expect(miss).toMatchObject({ ok: true, satisfied: 0, subscores: { adjacency: 0 } });
    expect(miss.violations.map((v) => v.code)).toEqual(["E_INTENT_NOT_ADJACENT", "E_INTENT_UNREACHABLE"]);
  }, 60_000);
});
