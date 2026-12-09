/** The root `.ignore` hides every whole-file generated artifact from search, and none of its lines is dead. */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GENERATORS } from "../scripts/generators.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The `.ignore` patterns: every line that is neither blank nor a comment. */
function ignorePatterns(): string[] {
  return readFileSync(join(repo, ".ignore"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
}

/**
 * One `.ignore` line → a RegExp over repo-relative paths, in the gitignore subset the file uses: a
 * trailing `/` names a directory (it matches every path under it), a line with no other `/` matches
 * at any depth (`CHANGELOG.md` hides every changelog), `**` spans segments, `*` stays in one.
 */
function patternToRegExp(line: string): RegExp {
  const dirOnly = line.endsWith("/");
  const body = line.replace(/^\//, "").replace(/\/$/, "");
  const anchored = line.replace(/\/$/, "").includes("/");
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const c = body.charAt(i);
    if (c === "*" && body[i + 1] === "*") {
      i++;
      if (body[i + 1] === "/") {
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

function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter(Boolean)
    .map((p) => p.replace(/\\/g, "/"));
}

/** Every artifact a generator writes whole (a `partial` one is partly hand-written, so it stays searchable). */
function wholeArtifacts(): string[] {
  const out: string[] = [];
  for (const g of GENERATORS) {
    for (const a of g.artifacts) {
      const partial = g.partial === true || (Array.isArray(g.partial) && g.partial.includes(a));
      if (!partial) out.push(a);
    }
  }
  return out;
}

describe(".ignore", () => {
  const patterns = ignorePatterns().map((line) => ({ line, re: patternToRegExp(line) }));

  it("uses only the pattern subset this test reads (no negation)", () => {
    expect(patterns.filter((p) => p.line.startsWith("!")).map((p) => p.line)).toEqual([]);
  });

  it("hides every whole-file GENERATORS artifact", () => {
    const missing = wholeArtifacts().filter((a) => !patterns.some((p) => p.re.test(a)));
    expect(missing, "add these to the Generated artifacts block of .ignore").toEqual([]);
  });

  it("keeps searchable every partial GENERATORS artifact (its hand-written part)", () => {
    const partial = GENERATORS.flatMap((g) =>
      g.artifacts.filter((a) => g.partial === true || (Array.isArray(g.partial) && g.partial.includes(a))),
    );
    expect(partial.length).toBeGreaterThan(0);
    const hidden = partial.filter((a) => patterns.some((p) => p.re.test(a)));
    expect(hidden).toEqual([]);
  });

  it("has no dead line: each pattern matches a tracked file (git-ignored output needs no line here)", () => {
    const files = trackedFiles();
    expect(files.length).toBeGreaterThan(100);
    const dead = patterns.filter((p) => !files.some((f) => p.re.test(f))).map((p) => p.line);
    expect(dead).toEqual([]);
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
  });
});
