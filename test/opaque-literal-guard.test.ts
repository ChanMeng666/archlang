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

import { existsSync, readdirSync, readFileSync } from "node:fs";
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
  "packages/archlang-3d/test/pins.ts",
  "test/analysis-meter-byte-identity.test.ts",
  "test/roof-storeys-byte-identity.test.ts",
  "test/byte-identity-baseline.ts",
  "test/double-door-byte-identity.test.ts",
  "test/height-byte-identity.test.ts",
  "test/import-module-lets.test.ts",
  "test/datum-ground-byte-identity.test.ts",
  "test/indexnow-script.test.ts",
  "test/open-crossing.test.ts",
  "test/site-street-optional-byte-identity.test.ts",
  "test/tables/dxf-before-extents.ts",
  "test/room-arc-edges.test.ts",
  "test/silent-accepts.test.ts",
  "test/wall-status-byte-identity.test.ts",
  "test/while-byte-identity-baseline.ts",
].sort();

/** Files above whose digests all live in the shared tables (`test/corpus-digests/`) now. */
const READS_SHARED = [
  "test/datum-ground-byte-identity.test.ts",
  "test/silent-accepts.test.ts",
  "test/wall-status-byte-identity.test.ts",
  "test/while-byte-identity-baseline.ts",
];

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

  it.each(["test/byte-identity-baseline.ts"])("%s holds only digests and names of examples that ship", (file) => {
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
  });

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

  it("the shared digest tables hold only digests, and the files below read them", () => {
    // Card RM9.579 moved the digests several laws read into `test/corpus-digests/`. The rule moved with
    // them: a table's opaque strings are SHA-256 values and the name it exports itself under, nothing else (a
    // plan's name carries a `.` or a `:`, or is spelled in words).
    const files = readdirSync(resolve(ROOT, "test/corpus-digests")).map((f) => `test/corpus-digests/${f}`);
    for (const file of files) {
      const opaque = opaqueLiteralsIn(file);
      expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length, file).toBeGreaterThan(0);
      expect(
        opaque.filter(
          (s) => !/^[0-9a-f]{64}$/.test(s) && !read(file).includes(`export const ${s} = digestTable("${s}"`),
        ),
        `${file}: an opaque string that is not a digest`,
      ).toEqual([]);
    }
    for (const file of READS_SHARED) expect(read(file), file).toMatch(/from "\.\/corpus-digests\/whole\.js"/);
  });

  it.each(READS_SHARED)("%s holds no opaque string but catalogued diagnostic codes", (file) => {
    // Every digest these files held is a row of a shared table now, so not even a digest is expected here.
    expect(opaqueLiteralsIn(file).filter((s) => !Object.hasOwn(ERROR_CATALOG, s))).toEqual([]);
  });

  it.each(["test/double-door-byte-identity.test.ts", "test/roof-storeys-byte-identity.test.ts"])(
    "%s holds only digests and catalogued diagnostic codes",
    (file) => {
      // A byte-identity suite whose BASELINE pins every corpus plan by path (a `.` and a `/`, so
      // no candidate) and measured SHA-256 value; its assertions name diagnostics by code. What
      // remains must be a digest or a code the error catalog defines.
      const opaque = opaqueLiteralsIn(file);
      expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
      const unexplained = opaque.filter((s) => !/^[0-9a-f]{64}$/.test(s) && !Object.hasOwn(ERROR_CATALOG, s));
      expect(unexplained, "an opaque string that is neither a digest nor a catalogued code").toEqual([]);
    },
  );

  it("test/analysis-meter-byte-identity.test.ts holds only digests and the reason a skipped check gives", () => {
    const opaque = opaqueLiteralsIn("test/analysis-meter-byte-identity.test.ts");
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    expect(opaque.filter((s) => !/^[0-9a-f]{64}$/.test(s) && s !== "enclosure-budget")).toEqual([]);
  });

  it("packages/archlang-3d/test/pins.ts holds only digests and the names of its stress plans", () => {
    // Pinned SHA-256 values of GLBs, keyed by plan: a shipped example with its `.arch` (a `.`, so no
    // candidate) or a stress plan by its fixture's name.
    const opaque = opaqueLiteralsIn("packages/archlang-3d/test/pins.ts");
    expect(opaque.filter((s) => /^[0-9a-f]{64}$/.test(s)).length).toBeGreaterThan(0);
    const unexplained = opaque.filter(
      (s) =>
        !/^[0-9a-f]{64}$/.test(s) &&
        !(
          /^[a-z0-9-]+$/.test(s) && existsSync(resolve(ROOT, "packages/archlang-3d/test/fixtures/stress", `${s}.arch`))
        ),
    );
    expect(unexplained, "an opaque string that is neither a digest nor a stress plan's name").toEqual([]);
  });

  it.each(["test/site-street-optional-byte-identity.test.ts", "test/tables/dxf-before-extents.ts"])(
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

/**
 * `.gitleaks.toml` holds one exception, for measured digest rows, and its safety is that every
 * condition must hold at once: one rule, one place, one whole-line shape. These read the pattern and
 * the path out of the file and probe them BY BEHAVIOUR, so a widened value class, a lost anchor,
 * paths or regexes alone, OR (an unknown key such as `matchCondition` falls back to it), a global
 * allowlist or a weakened rule fails here, in seconds on the PR, not a night later. A looser key,
 * indent or line end fails only where a probe has the characters it lets in: the widenings known to
 * fail are listed in `WIDENED` and each is proved to, below.
 */
type TomlValue = string | boolean | string[];
function parseGitleaksToml(text: string): { section: string; keys: Record<string, TomlValue> }[] {
  // The subset the file uses, and nothing more: a line this cannot read is a failure, never skipped.
  const out = [{ section: "", keys: {} as Record<string, TomlValue> }];
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const header = /^\[\[?([a-z.]+)\]\]?$/.exec(line);
    if (header) {
      out.push({ section: line.startsWith("[[") ? `[[${header[1]}]]` : `[${header[1]}]`, keys: {} });
      continue;
    }
    const kv = /^([A-Za-z]+) = (.+)$/.exec(line);
    if (!kv) throw new Error(`.gitleaks.toml: a line this guard cannot read: ${line}`);
    const v = kv[2]!;
    let value: TomlValue;
    if (v === "true" || v === "false") value = v === "true";
    else if (/^"[^"]*"$/.test(v)) value = v.slice(1, -1);
    else if (/^\['''[^']*'''\]$/.test(v)) value = [v.slice(4, -4)];
    else throw new Error(`.gitleaks.toml: a value this guard cannot read: ${line}`);
    out.at(-1)!.keys[kv[1]!] = value;
  }
  return out;
}

describe(".gitleaks.toml: one exception, for digest rows, scoped by rule AND place AND whole line", () => {
  const sections = parseGitleaksToml(read(".gitleaks.toml"));

  it("keeps every default rule, adds none, and holds no global allowlist", () => {
    expect(sections.map((s) => s.section)).toEqual(["", "[extend]", "[[rules]]", "[[rules.allowlists]]"]);
    expect(Object.keys(sections[0]!.keys)).toEqual(["title"]);
    expect(sections[1]!.keys).toEqual({ useDefault: true });
    // An id only: the rule is the default one, regex, entropy and keywords untouched.
    expect(sections[2]!.keys).toEqual({ id: "generic-api-key" });
  });

  const allow = sections[3]!.keys;
  it("its allowlist needs a path AND a line, and nothing else can satisfy it", () => {
    expect(Object.keys(allow).sort()).toEqual(["condition", "description", "paths", "regexTarget", "regexes"]);
    expect(allow.condition).toBe("AND");
    expect(allow.regexTarget).toBe("line");
    expect(allow.paths).toHaveLength(1);
    expect(allow.regexes).toHaveLength(1);
  });

  // Both patterns use only syntax RE2 and JavaScript read alike, so the JS reading below is gitleaks'.
  const place = new RegExp((allow.paths as string[])[0]!);
  const line = new RegExp((allow.regexes as string[])[0]!);
  // gitleaks 8.24.3's "line" starts at the previous line's newline (none on a fragment's first line)
  // and keeps a CRLF's `\r`; a git patch line arrives without its `+`. (A last line with no newline after
  // it starts at byte 0 of the file instead, so it is reported: `.gitleaks.toml`.) Every value is built here, so
  // this file holds no digest-shaped literal.
  const hex = "ab".repeat(32);
  const forms = (row: string) => [row, `\n${row}`, `\n  ${row}`, `\n  ${row},`, `\n\t${row},\r`];
  const exempt = (path: string, text: string) => place.test(path) && line.test(text);

  it("exempts the corpus's own row forms in a top-level test file", () => {
    for (const key of [
      "accessible",
      "examples/accessible.arch",
      "eval/goldens/accessible-bath.arch",
      "access-exit-approach",
    ]) {
      for (const text of forms(`["${key}", "${hex}"]`)) {
        expect(exempt("test/a-law.test.ts", text), JSON.stringify(text)).toBe(true);
      }
    }
  });

  const row = (key: string, value: string) => `\n  ["${key}", "${value}"],`;
  /** Lines the scan must still report, each one step away from an exempt row. */
  const REPORTED = [
    row("accessible", hex.toUpperCase()),
    row("accessible", hex.slice(1)),
    row("accessible", `${hex}a`),
    row("accessible", `${hex.slice(1)}z`), // 64 of [0-9a-z], a letter past f
    row("examples/studio.arch", hex), // a key without `access`
    row("x-accessible-token", hex), // `access` not at the start of the name
    row("lint/accessible.arch", hex), // a prefix other than examples/ or eval/goldens/
    // A name with a character no corpus plan has: a credential's own name first of all.
    ...["access_token", "access.token", "access token", "access:key", "accessKey", "access/key", "access$"].map((k) =>
      row(k, hex),
    ),
    ...["accent-wall", "acc", "acces", "Accessible"].map((k) => row(k, hex)), // short of `access`
    ...["accessible.json", "accessible.arch.arch", "accessible.archive"].map((k) => row(k, hex)),
    `\n  x = ["accessible", "${hex}"],`, // something before the `[`
    `\n  ["accessible", "${hex}"], // a note`, // something after the `]`
    `\n  ["accessible", "${hex}"]],`,
    `\n  ["accessible","${hex}"],`, // no space between the two, or more than one
    `\n  ["accessible",  "${hex}"],`,
    `\n  fetch(u, { headers: ["accessible", "${hex}"] });`, // a pair inside a call
    `\nconst accessible = "${hex}";`,
    `\n  ["accessible", "${hex}"],\n  ["accessible", "${hex}"],`, // two lines are not one row
    // An indent of anything but blanks and tabs, or a second newline before the row.
    ...["\n\n  ", "\n\v", "\n\f", "\n\r", "\n\u00a0"].map((lead) => `${lead}["accessible", "${hex}"],`),
    // After the row: anything but one comma and a CRLF's `\r`.
    ...[",,", ", ", ",\t", ";", ",\n", ",\r\r", ",\r\n"].map((end) => `\n  ["accessible", "${hex}"]${end}`),
  ];

  it("reports everything else: other values, keys, surroundings and places", () => {
    for (const text of REPORTED) expect(exempt("test/a-law.test.ts", text), JSON.stringify(text)).toBe(false);
    for (const path of ["test/sub/x.ts", "src/x.ts", "scripts/x.mjs", "docs/x.md", "test/x.json", "x/test/y.ts"]) {
      expect(exempt(path, row("accessible", hex)), path).toBe(false);
    }
  });

  /** One way each to loosen the pattern: the text replaced, and what it becomes. */
  const WIDENED: [string, string][] = [
    ["access[a-z0-9-]*", "access[\\w.-]*"],
    ["access[a-z0-9-]*", "access[\\w-]*"],
    ["access[a-z0-9-]*", 'access[^"]*'],
    ["access[a-z0-9-]*", "access.*"],
    ["access[a-z0-9-]*", "access[A-Za-z0-9-]*"],
    ["access[a-z0-9-]*", "access[a-z0-9/-]*"],
    ["access[a-z0-9-]*", "acc[a-z0-9-]*"],
    ["access[a-z0-9-]*", "[a-z0-9-]*"],
    ["(?:\\.arch)?", "(?:\\.\\w+)?"],
    ["(?:\\.arch)?", "(?:\\.arch)*"],
    ['", "', '", *"'],
    ["[0-9a-f]{64}", "[0-9a-fA-F]{64}"],
    ["[0-9a-f]{64}", "[0-9a-z]{64}"],
    ["[0-9a-f]{64}", "[0-9a-f]+"],
    ["^\\n?", "\\n?"],
    ["^\\n?", "^\\n*"],
    ["[ \\t]*", "\\s*"],
    ["[ \\t]*", ".*"],
    ["\\],?", "\\],*"],
    ["\\],?", "\\][,;]?"],
    ["\\r?$", "\\r*$"],
    ["\\r?$", "\\s*$"],
    ["\\r?$", "[ \\t]*\\r?$"],
    ["\\r?$", ".*$"],
    ["\\r?$", ""],
  ];
  it.each(WIDENED)("a pattern with `%s` loosened to `%s` hides a line above", (from, to) => {
    expect(line.source.split(from), "the text is in the pattern once").toHaveLength(2);
    const loose = new RegExp(line.source.replace(from, () => to));
    expect(REPORTED.filter((text) => loose.test(text))).not.toEqual([]);
  });

  /** The lines of `text` that hold an exempt row with a comment after it: the nightly scan reports each one. */
  const commentedRows = (text: string): number[] =>
    text.split(/\r?\n/).flatMap((l, i) => {
      const alone = l.replace(/\s*\/[/*].*$/, "");
      return alone !== l && line.test(`\n${alone}`) ? [i + 1] : [];
    });

  it("no `access…` digest row in a top-level test file has a comment after it", () => {
    // Proof that the reading finds one: each way to write the comment, with and without the comma.
    for (const key of ["accessible", "examples/accessible.arch", "eval/goldens/accessible-bath.arch"]) {
      const alone = `  ["${key}", "${hex}"]`;
      for (const end of [", // was ab12", ",// was ab12", " // was ab12", ", /* was ab12 */"]) {
        expect(commentedRows(`[\n${alone}${end}\n]`), `${key}${end}`).toEqual([2]);
      }
      expect(commentedRows(`[\n  // was ab12\n${alone},\n]`), key).toEqual([]);
    }
    const files = readdirSync(resolve(ROOT, "test")).filter((n) => place.test(`test/${n}`));
    expect(files).toContain("byte-identity-baseline.ts");
    expect(
      files.flatMap((f) => commentedRows(read(`test/${f}`)).map((n) => `test/${f}:${n}`)),
      "the nightly secret scan reads these rows as keys: move each comment to its own line above the row",
    ).toEqual([]);
  });

  it("every row the exception admits in a top-level test file names a corpus plan that exists", () => {
    // The scanner cannot know which names are plans; the repository can. A row it admits must key a
    // real plan, so a credential spelt as a digest row under an invented name fails here.
    let admitted = 0;
    for (const f of readdirSync(resolve(ROOT, "test")).filter((n) => place.test(`test/${n}`))) {
      for (const text of read(`test/${f}`).split("\n")) {
        if (!line.test(`\n${text}`)) continue;
        admitted++;
        const name = /\["([^"]+)"/.exec(text)![1]!;
        const plans = name.endsWith(".arch") ? [name] : [`examples/${name}.arch`, `eval/goldens/${name}.arch`];
        expect(
          plans.some((p) => existsSync(resolve(ROOT, p))),
          `test/${f}: ${name}`,
        ).toBe(true);
      }
    }
    expect(admitted).toBeGreaterThan(0);
  });
});
