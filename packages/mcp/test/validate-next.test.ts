/**
 * The MCP `validate` tool returns `next` (plan-soundness PS5.3a, card RM5.1): the one item to fix
 * first, chosen in `NEXT_TIERS` order, with the `profile` and `taste` arguments the CLI's
 * `validate --profile/--taste` takes.
 *
 * - Fixtures here reach the tiers `error`, `validity`, `intent` (a missed brief, and a graph
 *   mismatch), `profile` and `taste`, and a clean plan gives `null`. The `warning` and `drafting`
 *   tiers have no fixture here: the tool hands `nextDiagnostic` the compile diagnostics and the
 *   default lint run whole, and the core's `test/next.test.ts` covers those two tiers.
 * - `next` is the payload's last key (before `source_hash`, which every result carries), as it is
 *   the last key of `validate --json`.
 * - For every case above it equals the CLI's `next` (deep equality of the parsed JSON): the same
 *   plan and flags through `archlang validate --json` (a child process, as `tools.test.ts` runs the
 *   CLI) give the same item.
 * - A broken `soft` keep is the same `next` item on both (`W_KEEP_VIOLATED`, tier `intent`; PS4.10),
 *   and a broken `hard` one is a `W_KEEP_VIOLATED` diagnostic, which `strict` counts.
 * - Unknown profile names are refused as data, before any work, and the echoed name is bounded.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LINT_PROFILE_NAMES, NEXT_TIERS, TASTE_PROFILE_NAMES } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { ECHO_NAME_MAX } from "../src/tools.js";
import { runArch } from "../../../test/helpers/cli.js";
import { call, CLEAN, connect, NARROW_DOOR, TINY, TWO_ROOMS } from "./helpers.js";
import { replyText } from "../src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** [case, source, CLI flags (a `*.json` operand is written to a temp file), MCP arguments, expected tier]. */
const CASES: Array<[string, string, string[], Record<string, unknown>, string | null]> = [
  ["a parse error", 'plan "P" {', [], {}, "error"],
  ["a validity warning", TINY, [], {}, "validity"],
  ["a missed brief", CLEAN, ["--intent", "brief.json"], { intent: { rooms: 3 } }, "intent"],
  ["a graph mismatch", TWO_ROOMS, ["--graph", "graph.json"], { graph: { a: [], b: [] } }, "intent"],
  [
    "a profile-only warning",
    NARROW_DOOR,
    ["--profile", "accessibility-advisory"],
    { profile: "accessibility-advisory" },
    "profile",
  ],
  ["a taste score below 1", CLEAN, ["--taste", "generic"], { taste: "generic" }, "taste"],
  ["nothing left", CLEAN, [], {}, null],
];
const FILES: Record<string, unknown> = { "brief.json": { rooms: 3 }, "graph.json": { a: [], b: [] } };

/** {@link TWO_ROOMS} with a `soft` keep it breaks: bedroom `b` is 3000 mm across, not 3800. */
const SOFT_KEEP_BROKEN = TWO_ROOMS.replace(/\n\}\n$/, "\n  keep min clear b 3800 soft\n}\n");

/** `archlang validate <plan> --json <flags>`'s `next`, run as a child process in a temp directory. */
function cliNext(dir: string, source: string, flags: string[]): unknown {
  const plan = join(dir, "plan.arch");
  writeFileSync(plan, source, "utf8");
  const argv = flags.map((f) => (f in FILES ? join(dir, f) : f));
  const cli = spawnSync(
    process.execPath,
    ["--import", "tsx", join(REPO, "src", "cli.ts"), "validate", plan, "--json", ...argv],
    { cwd: REPO, encoding: "utf8" },
  );
  expect(cli.stdout, cli.stderr).not.toBe("");
  return JSON.parse(cli.stdout).next;
}

/** Run `body` with a fresh temp directory holding {@link FILES}, removed afterwards. */
async function inTempDir(body: (dir: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "mcp-validate-next-"));
  try {
    for (const [name, json] of Object.entries(FILES)) writeFileSync(join(dir, name), JSON.stringify(json));
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("validate · next", () => {
  it.each(CASES)("%s: tier as expected, last key, and a tier NEXT_TIERS names", async (_, source, __, args, tier) => {
    const out = await call(await connect(), "validate", { source, ...args });
    const next = out.next as { tier: string } | null;
    expect(next === null ? null : next.tier).toBe(tier);
    if (next !== null) expect(NEXT_TIERS as readonly string[]).toContain(next.tier);
    expect(Object.keys(out).slice(-2)).toEqual(["next", "source_hash"]);
  });

  it("equals the CLI's next for the same plan and flags", async () => {
    const client = await connect();
    await inTempDir(async (dir) => {
      for (const [label, source, flags, args] of CASES) {
        const mcp = await call(client, "validate", { source, ...args });
        expect(mcp.next, label).toEqual(inToolWords(cliNext(dir, source, flags)));
      }
    });
  }, 120_000);

  it("says with `strict` what was not checked, as the CLI does, and nothing without it (RM9.998)", async () => {
    const source = `plan "S" {
  site { street south hemisphere north }
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2900) (0,2900) close }
  room id=a at (0,0) size 3000x2900 label "Bedroom" uses bedroom
}`;
    const client = await connect();
    for (const profile of [undefined, "cn-residential-advisory", "uk-residential-advisory"]) {
      const flags = ["-", "--json", "--strict", ...(profile ? ["--profile", profile] : [])];
      const cli = JSON.parse((await runArch(["validate", ...flags], { input: source })).stdout);
      const mcp = await call(client, "validate", { source, strict: true, profile });
      expect(cli.skipped_checks.length, profile).toBeGreaterThan(0);
      expect(mcp.skipped_checks, profile).toEqual(cli.skipped_checks);
    }
    expect(await call(client, "validate", { source })).not.toHaveProperty("skipped_checks");
  }, 30000);

  it("a broken soft keep is the CLI's next and the tool's alike (PS4.10)", async () => {
    await inTempDir(async (dir) => {
      const cli = cliNext(dir, SOFT_KEEP_BROKEN, []) as { tier: string; code: string } | null;
      expect(cli).toMatchObject({ tier: "intent", code: "W_KEEP_VIOLATED" });
      const mcp = await call(await connect(), "validate", { source: SOFT_KEEP_BROKEN, strict: true });
      expect(mcp.next).toEqual(cli);
      expect(mcp).toMatchObject({ ok: true, diagnostics: [] });
    });
  }, 30000);

  it("a broken hard keep is a W_KEEP_VIOLATED diagnostic and next, and fails strict; one that holds says nothing", async () => {
    const client = await connect();
    const hard = SOFT_KEEP_BROKEN.replace(" soft", "");
    const out = await call(client, "validate", { source: hard, strict: true });
    expect((out.diagnostics as { code: string }[]).map((d) => d.code)).toEqual(["W_KEEP_VIOLATED"]);
    expect(out).toMatchObject({ ok: false, next: { tier: "warning", code: "W_KEEP_VIOLATED" } });
    const held = await call(client, "validate", { source: hard.replace("3800", "2000"), strict: true });
    expect(held).toMatchObject({ ok: true, diagnostics: [], next: null });
  });

  it("refuses an unknown lint or taste profile as data, naming the real ones", async () => {
    const client = await connect();
    const lint = await call(client, "validate", { source: CLEAN, profile: "no-such" });
    expect(lint).toMatchObject({ ok: false, error_kind: "arguments" });
    expect(lint.error).toContain('unknown lint profile "no-such"');
    for (const p of LINT_PROFILE_NAMES) expect(lint.error).toContain(p);
    const taste = await call(client, "validate", { source: CLEAN, taste: "no-such" });
    expect(taste).toMatchObject({ ok: false, error_kind: "arguments" });
    expect(taste.error).toContain('unknown taste profile "no-such"');
    for (const p of TASTE_PROFILE_NAMES) expect(taste.error).toContain(p);
  });

  it("echoes at most ECHO_NAME_MAX characters of a refused name", async () => {
    const client = await connect();
    const long = "x".repeat(ECHO_NAME_MAX * 5);
    for (const key of ["profile", "taste"]) {
      const out = await call(client, "validate", { source: CLEAN, [key]: long });
      const error = String(out.error);
      expect(error, key).toContain(`"${"x".repeat(ECHO_NAME_MAX)}…"`);
      expect(error, key).not.toContain("x".repeat(ECHO_NAME_MAX + 1));
    }
  });

  it("reports the profile's warnings under `profile`, and they count toward strict", async () => {
    const client = await connect();
    const plain = await call(client, "validate", { source: NARROW_DOOR, strict: true });
    const profiled = await call(client, "validate", {
      source: NARROW_DOOR,
      strict: true,
      profile: "accessibility-advisory",
    });
    expect(plain.ok).toBe(true);
    expect(profiled.ok).toBe(false);
    const codes = (profiled.diagnostics as Array<{ code?: string }>).map((d) => d.code);
    expect(codes).toContain("W_DOOR_CLEARANCE");
  });
});
