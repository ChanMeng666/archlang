/**
 * The `keep` byte-identity law (ADR 0033 decision 7; PS4.3 design §7).
 *
 * **K1, weak: a plan with no `keep` is unchanged.** Every file of the examples, the eval goldens
 * and the plan corpora (`KEEP_WEAK_LAW_ROOTS`) compiles, describes (with and without
 * `--facts depends`), lints, validates and reports impact byte for byte as it did on the tree
 * before the statement existed, and its resolution spends the same evaluation steps. The baseline
 * (`./keep-byte-identity-baseline.ts`) was measured with this file's own body
 * (`test/helpers/keep-weak-law.ts`) and committed before any code landed.
 *
 * **K2, strong: an accepted keep draws nothing and moves nothing** (R8, R9, R13). Every plan of
 * the keep corpus (`test/keep-corpus/`) whose keeps are all accepted is compiled as written and
 * with each keep's bytes blanked by spaces, newlines kept, inside the test (no twin file to
 * drift): every storey's SVG and `lint()` are identical; `describe()` (with and without
 * `--facts depends`) is identical once the `keeps` key and the `W_KEEP_VIOLATED` rows are
 * removed; `compile().diagnostics` is identical once its `W_KEEP_VIOLATED` rows are removed, and
 * identical with nothing removed for a plan whose keeps all hold.
 *
 * K3, the digest table over the keep rows themselves, is `./keep-digests.test.ts`.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { KEEP_WEAK_BASELINE } from "./keep-byte-identity-baseline.js";
import { compile, describe } from "../src/index.js";
import { blankKeeps, k2Parts, keepCorpus, keepNodes } from "./helpers/keep-harness.js";
import { sha256 } from "./helpers/digest.js";
import {
  impactOutput,
  impactWithoutAdditions,
  keepWeakLawDigest,
  keepWeakLawFiles,
  keepWeakLawPayload,
  keepWeakLawSteps,
} from "./helpers/keep-weak-law.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

suite("keep · K1, the weak law: a plan with no keep is unchanged", () => {
  it("the baseline covers the corpus as it stood, and no baseline file declares a keep", () => {
    const files = new Set(keepWeakLawFiles());
    expect(KEEP_WEAK_BASELINE.length).toBeGreaterThan(250);
    for (const [f] of KEEP_WEAK_BASELINE) {
      expect(files.has(f), f).toBe(true);
      // A keep statement starts a line; a comment that mentions the word is not one.
      expect(/^\s*keep\b/m.test(readFileSync(f, "utf8")), f).toBe(false);
    }
  });

  // Synchronous for over 60 s on a slow runner: it yields after each file (`test/helpers/event-loop.ts`).
  it("every file: the same digest and the same evaluation steps", async () => {
    await settleWorkerRpc();
    const rows: ByteRow[] = [];
    for (const [f, digest, steps] of KEEP_WEAK_BASELINE) {
      rows.push([f, digest, keepWeakLawDigest(f)]);
      rows.push([`${f} (steps)`, steps, keepWeakLawSteps(f)]);
      await yieldToEventLoop();
    }
    expectByteRows(rows);
  }, 600_000);
});

// RM9.712 added `net_areas` to `impact`. The law leaves out that list and the lines that state it, and no more.
suite("keep · K1 leaves out the net areas of `impact` and nothing beside them", () => {
  type Report = Record<string, any>;
  const net = (j: Report): number => j.summary.findIndex((l: string) => l.startsWith("Net area changed, "));
  const edits: [string, (j: Report) => void][] = [
    [
      "a changed row's words",
      (j) => {
        j.changed[0].detail += " more";
      },
    ],
    [
      "a changed row's cause",
      (j) => {
        j.changed[0].root = "unexplained";
      },
    ],
    ["a changed row gone", (j) => void j.changed.pop()],
    ["a held row gone", (j) => void j.held.pop()],
    [
      "a diagnostic count",
      (j) => {
        j.diagnostics.unchanged_count += 1;
      },
    ],
    [
      "another new key",
      (j) => {
        j.also = 1;
      },
    ],
    [
      "another field of a net area",
      (j) => {
        j.net_areas[0].kind = "room";
      },
    ],
    [
      "a figure the lines do not state",
      (j) => {
        j.net_areas[0].net_area_m2.after += 1;
      },
    ],
    ["a room the lines do not name", (j) => void j.net_areas.push({ ...j.net_areas[0], name: "zz" })],
    ["the list without its lines", (j) => void j.summary.splice(net(j), 2)],
    ["the lines without the list", (j) => void delete j.net_areas],
    ["a line more in its section", (j) => void j.summary.splice(net(j) + 2, 0, "  and more")],
    ["a section before it", (j) => void j.summary.splice(net(j), 0, "More (0): none")],
    [
      "another summary line",
      (j) => {
        j.summary[0] += ".";
      },
    ],
  ];
  it.each([
    ["examples/themed.arch", "W=6100"],
    ["examples/townhouse.arch", "D=10800"],
  ])(
    "%s: its pinned row stands, and any other change moves it",
    (file, set) => {
      const pinned = KEEP_WEAK_BASELINE.find(([f]) => f === file)![1];
      const payload = keepWeakLawPayload(file);
      const out = impactOutput([file, "--json", "--set", set]);
      const tail = impactWithoutAdditions(out);
      expect(out).toContain('"net_areas"');
      expect(payload.endsWith(` ${tail}`)).toBe(true);
      const digest = (s: string) => sha256(payload.slice(0, -tail.length) + impactWithoutAdditions(s));
      expect(digest(out)).toBe(pinned);
      const nl = out.indexOf("\n") + 1;
      for (const [what, edit] of edits) {
        const j = JSON.parse(out.slice(nl));
        edit(j);
        expect(digest(`${out.slice(0, nl)}${JSON.stringify(j, null, 2)}\n`), what).not.toBe(pinned);
      }
    },
    30_000,
  );
});

/** The corpus plans whose keeps are all accepted (no `E_*`): K2's domain (R8). */
const accepted = (): [string, string][] =>
  keepCorpus().filter(([, src]) => !compile(src, { noCache: true }).diagnostics.some((d) => d.severity === "error"));

suite("keep · K2, the strong law: an accepted keep draws nothing and moves nothing", () => {
  it("the corpus covers every form, every grade and every refusal, and K2 is not vacuous", () => {
    const all = keepCorpus();
    expect(all.length).toBeGreaterThanOrEqual(12);
    const forms = new Set<string>();
    const grades = new Set<string>();
    const codes = new Set<string>();
    for (const [, src] of all) {
      for (const k of keepNodes(src)) {
        forms.add(k.form);
        grades.add(k.grade ?? "hard");
      }
      for (const d of compile(src, { noCache: true }).diagnostics) if (d.code?.includes("KEEP")) codes.add(d.code);
    }
    expect([...forms].sort()).toEqual(["align", "equal", "fixed", "min-clear", "offset", "on-axis", "stacked"]);
    expect([...grades].sort()).toEqual(["advisory", "hard", "soft"]);
    expect([...codes].sort()).toEqual([
      "E_KEEP_LIMIT",
      "E_KEEP_MEASURE",
      "E_KEEP_PLACEMENT",
      "E_KEEP_SELF",
      "E_KEEP_TARGET",
      "E_KEEP_VALUE",
      "W_KEEP_VIOLATED",
    ]);
    expect(accepted().length).toBeGreaterThanOrEqual(9);
  });

  for (const [name, src] of accepted()) {
    it(name, () => {
      const blank = blankKeeps(src);
      expect(blank.length).toBe(src.length);
      expect(keepNodes(blank)).toEqual([]);
      // Every occurrence is blanked, nested ones included: the corpus has no comments, so each
      // `keep` word is a statement, and none survives.
      expect(src.match(/\bkeep\b/g)?.length).toBe(keepNodes(src).length);
      expect(blank.match(/\bkeep\b/g) ?? []).toEqual([]);
      const a = k2Parts(src, true);
      const b = k2Parts(blank, false);
      expect(a.svg).toBe(b.svg);
      expect(a.lint).toBe(b.lint);
      expect(a.describe).toBe(b.describe);
      expect(a.describeDepends).toBe(b.describeDepends);
      expect(a.diagnostics).toBe(b.diagnostics);
      const allHold = (describe(src).keeps ?? []).every((k) => k.holds);
      if (allHold) expect(k2Parts(src, false).diagnostics).toBe(b.diagnostics);
    });
  }
});
