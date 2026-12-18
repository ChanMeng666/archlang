/** validate --json · next is purely additive; validate · next tiers through the CLI. */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runValidate, validateJsonFiles } from "./helpers/validate-json-run.js";
import { runArch } from "./helpers/cli.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/**
 * `validate` gains `next` (plan-soundness PS5.3).
 *
 * - **The additivity law.** Over every shipped example and every defect-corpus file, and under
 *   plain `--json`, `--strict`, `--intent` and `--profile`+`--taste`, the output with `next` is the
 *   output of the SAME build with `nextDiagnostic` stubbed out (`vi.mock`, so the key is absent),
 *   plus one `next` key appended last, byte for byte, with the same exit code. It needs no stored
 *   baseline, so a new corpus file or lint code cannot turn it red.
 *
 *   Against `main` itself the law was reproduced once, before this change merged: `validate --json`
 *   and `--json --strict` over the then 348 runs (34 examples, 140 corpus files) on
 *   `main@b1f06577`, SHA-256 and exit code, were 348/348 byte-identical once the key was stripped
 *   (by this PR and again by the red team). The pin was then deleted (PR #246 round 1): a stored
 *   golden goes red whenever the corpus grows.
 * - **The flags.** `--profile` and `--taste` take the names `lint --profile` and
 *   `score --taste` take (an unknown name exits 3), feed `next` its profile and taste tiers, and
 *   never change an exit code; `next` is last with `--intent` too; display filters never move
 *   it; the human `next (<tier>):` line is on stderr, and `--quiet` drops it.
 */

const stub = vi.hoisted(() => ({ off: false, record: false, seen: [] as Array<{ taste?: unknown }> }));
vi.mock("../src/next.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/next.js")>();
  return {
    ...real,
    nextDiagnostic: (input: Parameters<typeof real.nextDiagnostic>[0]) => {
      if (stub.record) stub.seen.push(input);
      return stub.off ? undefined : real.nextDiagnostic(input);
    },
  };
});

/** `stdout` minus the trailing `"next"` key, byte for byte; throws if `next` is not the last key. */
function stripNext(stdout: string): string {
  const at = stdout.lastIndexOf('\n  "next": ');
  if (at < 1 || stdout[at - 1] !== ",") throw new Error(`no trailing next key in:\n${stdout}`);
  const keys = Object.keys(JSON.parse(stdout) as object);
  if (keys[keys.length - 1] !== "next") throw new Error(`next is not the last key: ${keys.join(", ")}`);
  return `${stdout.slice(0, at - 1)}\n}\n`;
}

/** Run with `nextDiagnostic` stubbed out: the command exactly as it was without `next`. */
function withoutNext(argv: string[]): { exit: number; stdout: string } {
  stub.off = true;
  try {
    return runValidate(argv);
  } finally {
    stub.off = false;
  }
}

/** A `validate --json` report's codes without the RM1.4 snap warnings, which the compile channel
 *  lists before every lint finding: the lint findings, in their order. */
const lintCodes = (out: { diagnostics: { code: string }[] }): string[] =>
  out.diagnostics.map((d) => d.code).filter((c) => c !== "W_GRID_SNAPPED");

let dir: string;
const brief = (): string => join(dir, "brief.json");
const cleanPlan = (): string => join(dir, "clean.arch");
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "arch-next-"));
  // Nine rooms asked for, fewer in the plan: a gating intent violation.
  writeFileSync(brief(), JSON.stringify({ rooms: 9 }));
  // Lint-clean under the default ruleset; `accessibility-advisory` raises W_DOOR_CLEARANCE (an
  // 800 mm door under its 850 mm minimum); taste scores its daylight below 1.
  writeFileSync(
    cleanPlan(),
    `plan "Studio" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=r at (0,0) size 8000x5000 label "Studio" uses living
  door at (4000,5000) width 800 wall shell
  window at (4000,0) width 1500 wall shell
}
`,
  );
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("validate --json · next is purely additive", () => {
  const variants = (): string[][] => [
    ["--json"],
    ["--json", "--strict"],
    ["--json", "--intent", brief()],
    ["--json", "--profile", "accessibility-advisory", "--taste", "generic"],
  ];

  it("the stub really removes the key (the law is not vacuous)", () => {
    expect(withoutNext([cleanPlan(), "--json"]).stdout).not.toMatch(/"next"/);
    expect(withoutNext([cleanPlan(), "--json", "--intent", brief()]).stdout).not.toMatch(/"next"/);
    expect(runValidate([cleanPlan(), "--json"]).stdout).toMatch(/\n {2}"next": null\n\}\n$/);
  });

  // Synchronous for over 60 s on a slow runner: it yields after each file (`test/helpers/event-loop.ts`).
  it("every file and variant: the output minus next is the output without next, same exit code", async () => {
    await settleWorkerRpc();
    const files = validateJsonFiles();
    expect(files.length).toBeGreaterThan(150);
    const moved: string[] = [];
    let runs = 0;
    for (const f of files) {
      for (const v of variants()) {
        const a = runValidate([f, ...v]);
        const b = withoutNext([f, ...v]);
        runs++;
        if (a.exit !== b.exit || stripNext(a.stdout) !== b.stdout) moved.push(`${f} ${v.join(" ")}`);
      }
      await yieldToEventLoop();
    }
    expect(runs).toBe(files.length * 4);
    expect(moved).toEqual([]);
  }, 600_000);
});

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}
function cli(args: string[], input?: string): Promise<Run> {
  return runArch(["validate", ...args], { input });
}

// A validity warning (W_ROOM_VIA_PRIVATE) first in emission order.
const BAD = "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch";

describe("validate · next tiers through the CLI", () => {
  it("error: a parse error is next, exit 2", async () => {
    const r = await cli(["-", "--json"], 'plan "x" { units mm room id=a at (0,0) size 0x }');
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).next).toMatchObject({ tier: "error", code: "E_PARSE" });
  });

  it("warning: a compile-channel warning is next", async () => {
    const r = await cli(["-", "--json"], 'plan "x" { units mm }');
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).next).toMatchObject({ tier: "warning", code: "W_EMPTY_PLAN" });
  });

  it("validity: the first validity warning, with its span", () => {
    const out = JSON.parse(runValidate([BAD, "--json"]).stdout);
    expect(out.next).toMatchObject({ tier: "validity", code: "W_ROOM_VIA_PRIVATE" });
    expect(out.next.span).toEqual(out.diagnostics.find((d: { code: string }) => d.code === "W_ROOM_VIA_PRIVATE").span);
  });

  it("PS7.7: the row-6 townhouse's next is a stair code, not its WC door's swing, with and without --stage openings", () => {
    const plan = "test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-rerun-row6/5-townhouse.arch";
    for (const argv of [
      [plan, "--json"],
      [plan, "--json", "--stage", "openings"],
    ]) {
      const out = JSON.parse(runValidate(argv).stdout);
      const codes = out.diagnostics.map((d: { code: string }) => d.code);
      // The audit's finding still stands: the swing is the first lint code in emission order, the
      // stair codes after it. CO.1: the plan's sizeless `against` pieces under `grid 100` raise
      // `W_GRID_SNAPPED` at resolve, listed before every lint code; it is tier `info` (last), so
      // `next` is still the stair code.
      expect(codes[0], argv.join(" ")).toBe("W_GRID_SNAPPED");
      expect(lintCodes(out)[0], argv.join(" ")).toBe("W_SWING_OBSTRUCTED");
      expect(codes, argv.join(" ")).toContain("W_STAIR_NO_LANDING");
      expect(out.next, argv.join(" ")).toMatchObject({ tier: "validity", code: "W_STAIR_SIDE_ENTRY" });
    }
  });

  // The PS7.8 re-measure's arm-1 plans (`audits/2026-10-27-first-contact-rerun-ps78.md`).
  it("PS7.10: the arm-1 house's next is its rooms-stage garage code, which no fixtures finding precedes", () => {
    // Since PS2.70 (#307) judges a garage's depth, the 4500 mm garage comes first in emission order;
    // it does not yield, so the house no longer exercises PS7.10 (the cafe below does).
    const plan = "test/plans/plan-soundness/audits/first-contact-plans/2026-10-27-rerun-arm1/2-house.arch";
    const out = JSON.parse(runValidate([plan, "--json"]).stdout);
    // RM1.4: the plan writes `walls from rooms exterior 250` under `grid 100`, so it raises
    // `W_GRID_SNAPPED`, listed first; it is tier `info` (last), so `next` is still the garage code.
    expect(out.diagnostics[0].code).toBe("W_GRID_SNAPPED");
    expect(lintCodes(out).slice(0, 2)).toEqual(["W_GARAGE_TOO_NARROW", "W_FURNITURE_OVERLAP"]);
    expect(out.next).toMatchObject({ tier: "validity", code: "W_GARAGE_TOO_NARROW" });
  });

  it("PS7.10: the walls-first cafe's next is the WC door's swing, not the furniture overlap emitted first", () => {
    const plan = "test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-walls-first/4-cafe.arch";
    for (const stage of [[], ["--stage", "fixtures"], ["--stage", "drafting"]]) {
      const argv = [plan, "--json", ...stage];
      const out = JSON.parse(runValidate(argv).stdout);
      expect(out.diagnostics[0].code, argv.join(" ")).toBe("W_FURNITURE_OVERLAP");
      expect(out.next, argv.join(" ")).toMatchObject({ tier: "validity", code: "W_SWING_OBSTRUCTED" });
    }
  });

  it("PS7.10: the arm-1 townhouse's next is a stair code, not the missing hob emitted first", () => {
    const plan = "test/plans/plan-soundness/audits/first-contact-plans/2026-10-27-rerun-arm1/5-townhouse.arch";
    for (const stage of [[], ["--stage", "fixtures"], ["--stage", "drafting"]]) {
      const argv = [plan, "--json", ...stage];
      const out = JSON.parse(runValidate(argv).stdout);
      // RM1.4: four `W_GRID_SNAPPED` come first in the list, and rank last (tier `info`).
      expect(lintCodes(out)[0], argv.join(" ")).toBe("W_ROOM_MISSING_DEFINING");
      expect(out.next, argv.join(" ")).toMatchObject({ tier: "validity", code: "W_STAIR_NO_LANDING" });
    }
  });

  it("nothing: null, and no human next line", async () => {
    expect(JSON.parse(runValidate([cleanPlan(), "--json"]).stdout).next).toBeNull();
    const h = await cli([cleanPlan()]);
    expect(h.status).toBe(0);
    expect(h.stderr).not.toMatch(/next \(/);
  });

  it("--profile: the profile's own warning is next; the diagnostics are the profile's, as lint --profile", () => {
    const r = runValidate([cleanPlan(), "--json", "--profile", "accessibility-advisory"]);
    expect(r.exit).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.next).toMatchObject({ tier: "profile", code: "W_DOOR_CLEARANCE" });
    expect(out.next.message).toMatch(/850 mm/);
    expect(out.diagnostics.map((d: { code: string }) => d.code)).toContain("W_DOOR_CLEARANCE");
    // --strict gates on them, exactly as `lint --profile --strict` does.
    expect(runValidate([cleanPlan(), "--json", "--strict", "--profile", "accessibility-advisory"]).exit).toBe(2);
  });

  it("--profile: a default warning is next in the profile run's words (the text the diagnostics show)", () => {
    const f = "test/defect-corpus/clearances/bench-across-opening.arch";
    const plain = JSON.parse(runValidate([f, "--json"]).stdout).next;
    const out = JSON.parse(runValidate([f, "--json", "--profile", "accessibility-advisory"]).stdout);
    expect(out.next).toMatchObject({ tier: "validity", code: plain.code });
    // The bench in the cased opening is `W_DOORWAY_BLOCKED`'s first since PS2.11e (that rule runs
    // before the path rule): its approach is 450 mm under the profile and 300 mm by default.
    expect(plain.code).toBe("W_DOORWAY_BLOCKED");
    expect(out.next.message).toMatch(/450 mm/);
    expect(plain.message).not.toMatch(/450 mm/);
    const shown = out.diagnostics.find((d: { code: string; span: number[] }) => d.code === out.next.code);
    expect(out.next.message).toBe(shown.message);
    expect(out.next.span).toEqual(shown.span);
  });

  it("--taste: the lowest-scoring criterion is next; never gates", () => {
    const r = runValidate([cleanPlan(), "--json", "--taste", "generic"]);
    expect(r.exit).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.ok).toBe(true);
    expect(out.next).toMatchObject({ tier: "taste", code: expect.stringMatching(/^A_/) });
    expect(out.next.hint).toMatch(/ scored 0\.\d+ under generic \(source: /);
    // A higher tier still wins with --taste given.
    expect(JSON.parse(runValidate([BAD, "--json", "--taste", "generic"]).stdout).next.tier).toBe("validity");
  });

  it("--strict --taste: the overlap is labelled an error, and the plan is still scored (RM9.99)", async () => {
    // `--strict` relabels `W_ROOM_OVERLAP` an error; the taste gate reads the diagnostics as
    // compiled, where it is a warning. `next` ranks the overlap first, so the score is read where
    // the command hands it to `nextDiagnostic`.
    const input = `plan "Overlap" {
  wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  room id=a at (0,0) size 7000x8000 label "Living"
  room id=b at (6000,0) size 6000x8000 label "Bedroom"
  door id=d at (3000,0) width 900 wall exterior hinge left swing in
}
`;
    stub.seen.length = 0;
    stub.record = true;
    let r: Run;
    try {
      r = await cli(["-", "--strict", "--taste", "generic", "--json"], input);
    } finally {
      stub.record = false;
    }
    expect(r.status).toBe(2);
    const out = JSON.parse(r.stdout);
    expect(out.diagnostics).toContainEqual(expect.objectContaining({ code: "W_ROOM_OVERLAP", severity: "error" }));
    expect(out.next).toMatchObject({ tier: "error", code: "W_ROOM_OVERLAP" });
    expect(stub.seen).toHaveLength(1);
    expect(stub.seen[0]!.taste).toMatchObject({ profile: "generic" });
  });

  it("--intent: a gating violation is next, and next is still the last key", () => {
    const r = runValidate([cleanPlan(), "--json", "--intent", brief()]);
    expect(r.exit).toBe(2);
    const out = JSON.parse(r.stdout);
    expect(Object.keys(out)).toEqual(["summary", "ok", "strict", "diagnostics", "intent", "next"]);
    expect(out.next).toMatchObject({ tier: "intent", code: "E_INTENT_ROOM_COUNT" });
  });

  it("a display filter narrows the diagnostics, never next", () => {
    const all = JSON.parse(runValidate([BAD, "--json"]).stdout).next;
    const filtered = JSON.parse(runValidate([BAD, "--json", "--severity", "error"]).stdout);
    expect(filtered.diagnostics).toEqual([]);
    expect(filtered.next).toEqual(all);
  });

  it("unknown profile names are bad usage (exit 3) with a did-you-mean", async () => {
    const p = await cli([cleanPlan(), "--profile", "acessibility-advisory"]);
    expect(p.status).toBe(3);
    expect(p.stderr).toMatch(
      /unknown lint profile "acessibility-advisory" \(did you mean "accessibility-advisory"\?\)/,
    );
    const t = await cli([cleanPlan(), "--taste", "generik"]);
    expect(t.status).toBe(3);
    expect(t.stderr).toMatch(/unknown taste profile "generik" \(did you mean "generic"\?\)/);
  });

  it("human mode: one next line on stderr (plus its help line); --quiet drops it", async () => {
    const h = await cli([BAD]);
    expect(h.status).toBe(0);
    const lines = h.stderr.split("\n").filter((l) => l.startsWith("next ("));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^next \(validity\): W_ROOM_VIA_PRIVATE at \d+:\d+: /);
    expect(h.stdout).not.toMatch(/next/);
    expect((await cli([BAD, "--quiet"])).stderr).not.toMatch(/next \(/);
  });
});
