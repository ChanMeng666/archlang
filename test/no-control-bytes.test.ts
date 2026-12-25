/** No tracked Markdown file contains a stray control byte, and every tracked path is legal on Windows. */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No tracked Markdown file holds a C0 control byte other than tab, newline, form feed and carriage
 * return. A record written through a shell heredoc or `node -e` loses its backslashes, and a Windows
 * path's `\2…` became a control byte in a handoff (#335); nothing rendered it, so nothing noticed.
 * The file list is `git ls-files`, never a directory walk, so an untracked scratch file is not read.
 *
 * The same list's paths must check out on Windows: a records-only push to `main` skips the Windows
 * leg (ci.yml header), and a records file is the likeliest to carry a name typed by hand. This suite
 * runs in every Node 22 shard set, so on a full run, on a records-only push and in a record-only PR's
 * docs leg (ci.yml lists it there).
 */

const ROOT = join(__dirname, "..");
// biome-ignore lint/suspicious/noControlCharactersInRegex: finding control characters is this test's purpose
const CONTROL = /[\x01-\x08\x0b\x0e-\x1f]/g;

/** `file:line:col U+00XX` for every control byte in `text`. */
function controlBytes(file: string, text: string): string[] {
  const hits: string[] = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(CONTROL)) {
      const code = (m[0] as string).charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
      hits.push(`${file}:${i + 1}:${(m.index ?? 0) + 1} U+${code}`);
    }
  });
  return hits;
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: a control character in a path is what this rule finds
const ILLEGAL_CHAR = /[<>:"|?*\\\x00-\x1f]/;
/** A device name, alone or before any extension (`nul`, `NUL.txt`, `com1.tar.gz`), spaces before the dot included (`con .md`). */
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$) *(\.|$)/i;

/**
 * `path: why` for every path component Windows cannot create (a character from `< > : " | ? * \`
 * or a control character, a trailing dot or space, a reserved device name with or without an
 * extension), and for every two names, files or directories alike, that differ only by case.
 */
function unportablePaths(paths: string[]): string[] {
  const hits: string[] = [];
  const seen = new Map<string, string>();
  const clash = (name: string) => {
    // Without the slash: on Windows a file and a directory share one namespace.
    const key = name.toLowerCase().replace(/\/$/, "");
    const first = seen.get(key);
    if (first === undefined) seen.set(key, name);
    else if (first !== name) hits.push(`${name}: differs only by case from ${first}`);
  };
  for (const path of paths) {
    const parts = path.split("/");
    for (const part of parts) {
      if (ILLEGAL_CHAR.test(part)) hits.push(`${path}: "${part}" holds a character Windows forbids`);
      if (/[. ]$/.test(part)) hits.push(`${path}: "${part}" ends in a dot or space`);
      if (DEVICE.test(part)) hits.push(`${path}: "${part}" is a reserved device name`);
    }
    for (let i = 1; i < parts.length; i++) clash(`${parts.slice(0, i).join("/")}/`);
    clash(path);
  }
  return [...new Set(hits)];
}

const tracked = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
    .split("\0")
    .filter(Boolean);

describe("no control bytes in tracked Markdown", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "*.md"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

  it("reads the tracked Markdown files", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain("AGENTS.md");
  });

  it("positive control: a planted byte is named by file, line and column", () => {
    expect(controlBytes("x.md", "ok\nD:\\a\x02b\n")).toEqual(["x.md:2:5 U+0002"]);
    expect(controlBytes("x.md", "tab\there\r\nff\f")).toEqual([]);
  });

  it("every tracked *.md is free of them", () => {
    const hits = files.flatMap((f) => controlBytes(f, readFileSync(join(ROOT, f), "utf8")));
    expect(hits, `control bytes (rewrite the text with the Write/Edit tools):\n${hits.join("\n")}`).toEqual([]);
  });
});

describe("every tracked path checks out on Windows", () => {
  it("positive control: each planted name is refused, and its legal neighbours are not", () => {
    const bad = [
      "docs/a<b.md",
      "docs/a>b.md",
      "docs/a:b.md",
      'docs/a"b.md',
      "docs/a|b.md",
      "docs/a?b.md",
      "docs/a*b.md",
      "docs/a\\b.md",
      "docs/a\x01b.md",
      "docs/a\tb.md",
      "docs/note.",
      "docs/note ",
      "docs. /x.md",
      "con",
      "docs/NUL.md",
      "docs/aux.tar.gz",
      "prn/x.md",
      "docs/com1",
      "docs/LPT9.txt",
      "docs/con .md",
      "docs/NUL  .tar.gz",
      "aux .d/x.md",
      "docs/CONIN$",
      "docs/conout$.txt",
    ];
    for (const p of bad) expect(unportablePaths([p]), JSON.stringify(p)).toHaveLength(1);
    expect(
      unportablePaths([
        "docs/console.md",
        "docs/com10.md",
        "docs/lpt0.md",
        "docs/nul-test.md",
        "docs/.claude",
        "a b.md",
        "docs/con man.md",
        "docs/conin.md",
        "docs/conin$x.md",
      ]),
    ).toEqual([]);
  });

  it("positive control: two paths, or two directories, that differ only by case clash", () => {
    expect(unportablePaths(["docs/Readme.md", "docs/README.md"])).toEqual([
      "docs/README.md: differs only by case from docs/Readme.md",
    ]);
    expect(unportablePaths(["Docs/a.md", "docs/b.md"])).toEqual(["docs/: differs only by case from Docs/"]);
    expect(unportablePaths(["docs/a.md", "docs/b.md", "docs/a.md"])).toEqual([]);
  });

  it("positive control: a file and a directory that differ only by case clash, in either order", () => {
    expect(unportablePaths(["Readme", "readme/x.md"])).toEqual(["readme/: differs only by case from Readme"]);
    expect(unportablePaths(["docs/A/x.md", "docs/a"])).toEqual(["docs/a: differs only by case from docs/A/"]);
    expect(unportablePaths(["Readme.md", "readme/x.md", "docs/readme/x.md"])).toEqual([]);
  });

  it("no tracked path is illegal on Windows or clashes by case", () => {
    const files = tracked();
    expect(files.length).toBeGreaterThan(1000);
    const hits = unportablePaths(files);
    expect(hits, `paths that cannot check out on Windows:\n${hits.join("\n")}`).toEqual([]);
  });
});
