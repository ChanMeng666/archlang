/** The root `.ignore` hides every whole-file generated artifact from search, and none of its lines is dead. */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GENERATORS } from "../scripts/generators.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Files the "Generated artifacts" block hides that no GENERATORS row writes, each with its reason.
 * Every other file a pattern of that block matches must be a GENERATORS artifact.
 */
const GENERATED_ELSEWHERE: Readonly<Record<string, string>> = {
  "package-lock.json": "written by npm",
  "docs/showcase.json": "written by `npm run sync:showcase` from an archlang-showcase checkout",
  "examples/clinic.svg": "a committed SVG no generator writes (scripts/gen-example-svgs.ts header)",
};

interface Pattern {
  line: string;
  block: string;
  re: RegExp;
}

/** The `.ignore` patterns (every line that is neither blank nor a comment), with the `# ` heading above each. */
function ignorePatterns(): Pattern[] {
  const out: Pattern[] = [];
  let block = "";
  let lastWasComment = false;
  for (const raw of readFileSync(join(repo, ".ignore"), "utf8").split(/\r?\n/)) {
    const l = raw.trim();
    if (l === "") {
      lastWasComment = false;
      continue;
    }
    if (l.startsWith("#")) {
      if (!lastWasComment) block = l;
      lastWasComment = true;
      continue;
    }
    lastWasComment = false;
    out.push({ line: l, block, re: patternToRegExp(l) });
  }
  return out;
}

/**
 * One `.ignore` line → a RegExp over repo-relative paths, in the gitignore subset the file uses: a
 * trailing `/` names a directory (it matches every path under it), a leading `/` or one in the middle
 * anchors the line at the root (`/README.md` hides the root README only), a line with no other `/`
 * matches at any depth (`CHANGELOG.md` hides every changelog), `**` spans segments, `*` stays in one.
 */
function patternToRegExp(line: string): RegExp {
  const dirOnly = line.endsWith("/");
  const body = line.replace(/^\//, "").replace(/\/$/, "");
  const anchored = line.startsWith("/") || body.includes("/");
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const c = body.charAt(i);
    if (c === "*" && body.charAt(i + 1) === "*") {
      i++;
      if (body.charAt(i + 1) === "/") {
        i++;
        out += "(?:[^/]+/)*";
      } else {
        out += ".*";
      }
    } else if (c === "*") {
      out += "[^/]*";
    } else if (c === "?") {
      out += "[^/]";
    } else {
      out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  const prefix = anchored ? "^" : "^(?:[^/]+/)*";
  const suffix = dirOnly ? "/.+$" : "(?:/.+)?$";
  return new RegExp(prefix + out + suffix);
}

/** The directory a pattern cannot reach outside of: its segments before the first wildcard. */
function literalBase(line: string): string {
  const segs = line.replace(/^\//, "").replace(/\/$/, "").split("/");
  const lit: string[] = [];
  for (const s of segs) {
    if (/[*?[]/.test(s)) break;
    lit.push(s);
  }
  return lit.join("/");
}

/** Every file at or under `rel` (repo-relative), or `[]` when it does not exist. */
function filesUnder(rel: string): string[] {
  const abs = join(repo, rel);
  if (!existsSync(abs)) return [];
  if (!statSync(abs).isDirectory()) return [rel];
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${prefix}/${e.name}`;
      if (e.isDirectory()) walk(join(dir, e.name), p);
      else out.push(p);
    }
  };
  walk(abs, rel);
  return out;
}

function isPartial(g: (typeof GENERATORS)[number], a: string): boolean {
  return g.partial === true || (Array.isArray(g.partial) && g.partial.includes(a));
}

const WHOLE = GENERATORS.flatMap((g) => g.artifacts.filter((a) => !isPartial(g, a)));
const PARTIAL = GENERATORS.flatMap((g) => g.artifacts.filter((a) => isPartial(g, a)));

describe(".ignore", () => {
  const patterns = ignorePatterns();
  const generatedBlock = patterns.filter((p) => p.block.startsWith("# Generated artifacts"));

  it("uses only the pattern subset this test reads (no negation), and has a Generated artifacts block", () => {
    expect(patterns.filter((p) => p.line.startsWith("!")).map((p) => p.line)).toEqual([]);
    expect(generatedBlock.length).toBeGreaterThan(10);
  });

  it("hides every whole-file GENERATORS artifact", () => {
    const missing = WHOLE.filter((a) => !patterns.some((p) => p.re.test(a)));
    expect(missing, "add these to the Generated artifacts block of .ignore").toEqual([]);
  });

  it("keeps searchable every partial GENERATORS artifact (its hand-written part)", () => {
    expect(PARTIAL.length).toBeGreaterThan(0);
    expect(PARTIAL.filter((a) => patterns.some((p) => p.re.test(a)))).toEqual([]);
  });

  it("hides nothing in the Generated artifacts block but generated files", () => {
    const known = new Set([...WHOLE, ...Object.keys(GENERATED_ELSEWHERE)]);
    const stray: string[] = [];
    for (const p of generatedBlock) {
      for (const f of filesUnder(literalBase(p.line))) if (p.re.test(f) && !known.has(f)) stray.push(f);
    }
    expect(stray, "a generated file belongs in GENERATORS or GENERATED_ELSEWHERE; a hand-written one not here").toEqual(
      [],
    );
  });

  it("has no dead line: each pattern matches a file (git-ignored output needs no line here)", () => {
    const dead = patterns.filter((p) => !filesUnder(literalBase(p.line)).some((f) => p.re.test(f))).map((p) => p.line);
    expect(dead).toEqual([]);
  });

  it("lists every GENERATED_ELSEWHERE file, and each exists", () => {
    for (const f of Object.keys(GENERATED_ELSEWHERE)) {
      expect(existsSync(join(repo, f)), f).toBe(true);
      expect(
        generatedBlock.some((p) => p.re.test(f)),
        f,
      ).toBe(true);
    }
  });

  it("matches the gitignore semantics it claims", () => {
    const re = (l: string) => patternToRegExp(l);
    expect(re("CHANGELOG.md").test("editors/vscode/CHANGELOG.md")).toBe(true);
    expect(re("examples/**/*.svg").test("examples/a/b.svg")).toBe(true);
    expect(re("examples/**/*.svg").test("examples/b.svg")).toBe(true);
    expect(re("schemas/*.schema.json").test("schemas/x/plan.schema.json")).toBe(false);
    expect(re("integrations/").test("integrations/copilot/x.md")).toBe(true);
    expect(re("integrations/").test("integrations")).toBe(false);
    expect(re("docs/showcase.md").test("docs-site/docs/showcase.md")).toBe(false);
    // A leading `/` anchors at the root, as in gitignore: the root README, not a package's.
    expect(re("/README.md").test("README.md")).toBe(true);
    expect(re("/README.md").test("packages/mcp/README.md")).toBe(false);
    expect(re("README.md").test("packages/mcp/README.md")).toBe(true);
    expect(literalBase("examples/**/*.svg")).toBe("examples");
    expect(literalBase("CHANGELOG.md")).toBe("CHANGELOG.md");
  });
});
