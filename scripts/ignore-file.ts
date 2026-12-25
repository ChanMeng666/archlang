/**
 * The root `.ignore` (what search skips) read as patterns, and the lines it lacks for the generated files.
 * `scripts/gen-generated-artifacts.ts` stops with those lines, ready to paste, when a new generated file has
 * none; `test/ignore-generators.test.ts` holds the file to the same reading.
 */

/** The heading of the block that lists the generated files. */
export const GENERATED_BLOCK = "# Generated artifacts";

export interface Pattern {
  line: string;
  block: string;
  re: RegExp;
}

/** The patterns of an `.ignore` text (every line that is neither blank nor a comment), with the `# ` heading above each. */
export function ignorePatterns(text: string): Pattern[] {
  const out: Pattern[] = [];
  let block = "";
  let lastWasComment = false;
  for (const raw of text.split(/\r?\n/)) {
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
export function patternToRegExp(line: string): RegExp {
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

/** The files of `artifacts` that no line of an `.ignore` text hides, each as the line that would hide it alone. */
export function missingIgnoreLines(text: string, artifacts: readonly string[]): string[] {
  const patterns = ignorePatterns(text);
  // A path with no `/` matches at any depth, so a root file is anchored: `/README.md` hides no package's.
  return artifacts.filter((a) => !patterns.some((p) => p.re.test(a))).map((a) => (a.includes("/") ? a : `/${a}`));
}
