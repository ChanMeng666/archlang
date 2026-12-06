/**
 * A CONTENT guard for the files whose secret-scanner findings are excluded.
 *
 * **This is not an exclusion mechanism and it cannot suppress anything.** The exclusions
 * live in `.gitleaksignore`, one fingerprint per finding, and that file's header states the
 * rule they must take. This test runs in the opposite direction: it is a positive assertion
 * about what each of those files is ALLOWED to contain.
 *
 * ## Why both exist
 *
 * A gitleaks fingerprint is `<commit>:<path>:<ruleID>:<line>` — pinned to one line of one
 * blob in one commit. That is exactly the property that makes it safe: it cannot suppress a
 * future finding, not even a real secret on the next line of the same file. What it equally
 * cannot do is say anything about whether the line it excludes was benign in the first
 * place, or whether the file has since grown something that is not.
 *
 * So the scanner answers "is this string shaped like a credential", and this file answers
 * "is this string one of the few things this file is supposed to contain at all". The
 * second question is the one a scanner can never ask, because only the repository knows
 * that `test/byte-identity-baseline.ts` is a table of measured digests and nothing else.
 *
 * The IndexNow assertion earns its place twice over: no fingerprint could catch a key
 * rotated in the test but not in the published `docs-site/public/<key>.txt`, and that
 * mismatch would silently break submissions rather than fail anything.
 *
 * ## Why the file list is derived
 *
 * {@link GUARDED} is read out of `.gitleaksignore`'s fingerprints rather than retyped, so
 * excluding a finding in a new file fails HERE until someone says what that file may hold —
 * `docs/agents/iron-laws.md`: derive from the source of truth, never retype it. Paths whose
 * blob no longer exists in the working tree (the `paper/` entries, whose
 * directory moved to a separate repository) are skipped, and the skip is asserted to be
 * because the file is gone rather than because nobody wrote a rule.
 *
 * Adding a fingerprint for a live file without adding its rule below is a gap with a
 * comment on it. Add the rule; do not delete the assertion.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/error-catalog.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations; the one `.gitleaksignore` parser.
import { fingerprintPaths } from "../scripts/gate-select.mjs";

const ROOT = resolve(".");
const read = (p: string): string => readFileSync(resolve(ROOT, p), "utf8");

/** Every path named by a fingerprint in `.gitleaksignore`, deduplicated. */
function fingerprintedPaths(): string[] {
  return fingerprintPaths(read(".gitleaksignore")) as string[];
}

const GUARDED = fingerprintedPaths();

/** The paths that still exist and therefore need a content rule. */
const LIVE = GUARDED.filter((p) => existsSync(resolve(ROOT, p)));

/** A run of 16+ characters with no whitespace inside a double-quoted literal — the shape a
 *  secret scanner reacts to. Prose strings (test names, descriptions) contain spaces and
 *  are not candidates, which is what keeps this guard about data rather than about English. */
const OPAQUE_LITERAL = /"([A-Za-z0-9_\-+/=]{16,})"/g;

const opaqueLiteralsIn = (path: string): string[] => [...read(path).matchAll(OPAQUE_LITERAL)].map((m) => m[1]!);

/** The files with a rule below. Kept beside the rules so the cross-check has something to
 *  compare against; the rules themselves are the individual `it`s. */
const HAVE_RULES = [
  "test/byte-identity-baseline.ts",
  "test/double-door-byte-identity.test.ts",
  "test/height-byte-identity.test.ts",
  "test/import-module-lets.test.ts",
  "test/datum-ground-byte-identity.test.ts",
  "test/indexnow-script.test.ts",
  "test/open-crossing.test.ts",
  "test/site-street-optional-byte-identity.test.ts",
  "test/room-arc-edges.test.ts",
  "test/silent-accepts.test.ts",
  "test/wall-status-byte-identity.test.ts",
  "test/while-byte-identity-baseline.ts",
].sort();

describe("every gitleaks-excluded file is guarded for what it may CONTAIN", () => {
  it("every live excluded path has a content rule, and every absent one is genuinely gone", () => {
    expect(GUARDED.length).toBeGreaterThan(0);
    expect(LIVE).toEqual(HAVE_RULES);
    // The remainder must be absent because the blob left the tree, not because a rule is
    // missing — `paper/` moved to a separate repository.
    for (const p of GUARDED.filter((x) => !LIVE.includes(x))) {
      expect(existsSync(resolve(ROOT, p)), `${p} exists but has no content rule`).toBe(false);
    }
  });

  it.each(["test/byte-identity-baseline.ts", "test/while-byte-identity-baseline.ts"])(
    "%s holds only digests and names of examples that ship",
    (file) => {
      // A pure data file: measured SHA-256 values keyed by example name. Tying the names to
      // real plans makes this a little stronger than a shape check. Any other long unbroken
      // string — a token, a key, a base64 blob — fails here.
      const opaque = opaqueLiteralsIn(file);
      expect(opaque.length).toBeGreaterThan(0);
      const unexplained = opaque.filter((s) => {
        if (/^[0-9a-f]{64}$/.test(s)) return false;
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)) return true;
        return !existsSync(resolve(ROOT, "examples", `${s}.arch`));
      });
      expect(unexplained, "an opaque string that is neither a digest nor a shipped example name").toEqual([]);
    },
  );

  it("test/import-module-lets.test.ts holds only digests and the names of corpus directories", () => {
    // A test file whose closing byte-identity table pins every corpus plan, eval goldens
    // included. Its plan paths carry a `.` and so are no candidates; what remains must be a
    // measured SHA-256 value or a directory this repository has (the corpus roots it walks).
    const opaque = opaqueLiteralsIn("test/import-module-lets.test.ts");
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    const unexplained = opaque.filter(
      (s) => !/^[0-9a-f]{64}$/.test(s) && !(/^[a-z0-9/-]+$/.test(s) && existsSync(resolve(ROOT, s))),
    );
    expect(unexplained, "an opaque string that is neither a digest nor a corpus directory").toEqual([]);
  });

  it.each([
    "test/double-door-byte-identity.test.ts",
    "test/silent-accepts.test.ts",
    "test/wall-status-byte-identity.test.ts",
  ])("%s holds only digests and catalogued diagnostic codes", (file) => {
    // A byte-identity suite whose BASELINE pins every corpus plan by path (a `.` and a `/`, so
    // no candidate) and measured SHA-256 value; its assertions name diagnostics by code. What
    // remains must be a digest or a code the error catalog defines.
    const opaque = opaqueLiteralsIn(file);
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    const unexplained = opaque.filter((s) => !/^[0-9a-f]{64}$/.test(s) && !Object.hasOwn(ERROR_CATALOG, s));
    expect(unexplained, "an opaque string that is neither a digest nor a catalogued code").toEqual([]);
  });

  it.each(["test/datum-ground-byte-identity.test.ts", "test/site-street-optional-byte-identity.test.ts"])(
    "%s holds only digests",
    (file) => {
      // A byte-identity law whose BASELINE pins corpus plans by path (a `.` and a `/`, so no
      // candidate) and measured SHA-256 value, and whose assertions name nothing opaque. Every
      // candidate must therefore be a digest: the tightest rule a digest table admits.
      const opaque = opaqueLiteralsIn(file);
      expect(opaque.length).toBeGreaterThan(0);
      expect(
        opaque.filter((s) => !/^[0-9a-f]{64}$/.test(s)),
        "an opaque string that is not a digest",
      ).toEqual([]);
    },
  );

  it("test/room-arc-edges.test.ts holds only digests, catalogued codes and the intent module's own words", () => {
    // ARC2's laws: a byte-identity BASELINE keyed by corpus path (a `.` and a `/`, so no candidate)
    // with measured SHA-256 values, assertions naming diagnostics by code, and one intent check
    // that names its violation kind and its JSON pointer. A non-digest, non-code string must be
    // made only of words `src/intent.ts` itself spells (a pointer's numeric index aside).
    const intent = read("src/intent.ts");
    const opaque = opaqueLiteralsIn("test/room-arc-edges.test.ts");
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    const intentWords = (s: string) =>
      s
        .split("/")
        .filter(Boolean)
        .every((w) => /^\d+$/.test(w) || intent.includes(`"${w}"`) || new RegExp(`\\b${w}\\b`).test(intent));
    const unexplained = opaque.filter(
      (s) => !/^[0-9a-f]{64}$/.test(s) && !Object.hasOwn(ERROR_CATALOG, s) && !intentWords(s),
    );
    expect(unexplained, "an opaque string that is neither a digest, a catalogued code nor intent's own word").toEqual(
      [],
    );
  });

  it("test/open-crossing.test.ts holds only digests and the names of its long fixture rows", () => {
    // Plan paths carry a `.` and so are no candidates; what remains is a measured SHA-256 value
    // or one of the hyphenated row names below, spelled here so a new string has to be explained.
    const rows = ["door-on-narrowed", "three-open-north", "three-open-thick"];
    const opaque = opaqueLiteralsIn("test/open-crossing.test.ts");
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    const unexplained = opaque.filter((s) => !/^[0-9a-f]{64}$/.test(s) && !rows.includes(s));
    expect(unexplained, "an opaque string that is neither a digest nor a fixture row's name").toEqual([]);
  });

  it("test/height-byte-identity.test.ts holds no opaque string at all", () => {
    // Its tables moved to `byte-identity-baseline.ts`; it is excluded only because the
    // FULL-HISTORY scan still meets the old blob. The live file should therefore hold
    // nothing opaque whatsoever, which is the tightest rule available.
    expect(opaqueLiteralsIn("test/height-byte-identity.test.ts")).toEqual([]);
  });

  it("test/indexnow-script.test.ts holds exactly one opaque string: the PUBLISHED key", () => {
    const opaque = [...new Set(opaqueLiteralsIn("test/indexnow-script.test.ts"))];
    expect(opaque).toHaveLength(1);
    const key = opaque[0]!;
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    // …and it is public, which is the entire reason its finding is excluded. The proof is
    // that the repository serves it: IndexNow accepts a submission only when `<key>.txt` is
    // fetchable at the domain root. No fingerprint could check this, and a rotation done in
    // one place only would break submissions silently rather than fail anything.
    const published = `docs-site/public/${key}.txt`;
    expect(
      existsSync(resolve(ROOT, published)),
      "the key in the test is not the one published at the domain root",
    ).toBe(true);
    expect(read(published).trim()).toBe(key);
  });
});
