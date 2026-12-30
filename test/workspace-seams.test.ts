/**
 * Boundary: a workspace reaches the core (or another workspace) only through a declared package
 * name, except at the seams listed in ALLOW (`workspace-seams.allow.ts`). The root `exports` map has
 * only `.`, `./link` and `./share`, yet workspaces reach past it. This scans every workspace for a reach into
 * the core's `src/`/`dist/` or ANOTHER workspace's `src/`/`dist/` by
 *   - a relative import/export/`import(` specifier (a template literal too, constants substituted);
 *   - an alias entry (`alias: {}` in a Vite/vitest/esbuild/wrangler config, `paths` in a tsconfig),
 *     the root `vitest.config.ts` included, which every workspace's source resolves through in tests;
 *   - a tsconfig `include`/`files` entry;
 *   - a path a script builds: `new URL("../x", import.meta.url)`, `resolve(__dirname, "../x")`,
 *     `join(REPO, "packages", "mcp", "src", ...)`, `join(repo, CONST)` with literal/constant args.
 *     Paths computed at run time (`join(REPO, rel)`) cannot be seen; paths inside an alias block are
 *     reported once, as the alias.
 * Every hit must be an ALLOW row `{ file, specifier, why }`; an unlisted hit fails, and so does a row
 * with no hit (stale). Test code (`test/`, `e2e/`, `*.test.*`, `*.spec.*`, `*.e2e.*`) is not scanned:
 * it is not shipped, and reading a source under test is its job. The last test parses the table in
 * `docs/agents/workspace-seams.md` back and compares it to ALLOW row by row.
 */
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  MODULE_CAP_BYTES as MODULE_CAP_3D,
  makeNodeWorld as world3d,
  worldForInput,
} from "../packages/archlang-3d/src/world.js";
import { makeNodeWorld as coreWorld } from "../src/cli/io.js";
import { MODULE_CAP_BYTES } from "../src/input-limit.js";
import { reviewSheetAndWarnings } from "../src/cli/review.js";
import * as core from "../src/index.js";
import type { World } from "../src/index.js";
import { ALLOW, seamTable } from "./workspace-seams.allow.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The root package.json `workspaces`, a trailing `/*` expanded through the file system. */
function readWorkspaces(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { workspaces?: string[] };
  const out: string[] = [];
  for (const w of pkg.workspaces ?? []) {
    if (w.endsWith("/*")) {
      const base = w.slice(0, -2);
      for (const n of readdirSync(join(ROOT, base)).sort()) {
        if (statSync(join(ROOT, base, n)).isDirectory()) out.push(`${base}/${n}`);
      }
    } else out.push(w);
  }
  return out;
}

const WORKSPACES = readWorkspaces();
/** Root-level configs whose alias block is a seam of its own. */
const ROOT_CONFIGS = ["vitest.config.ts"];
const SKIP_DIRS = new Set([
  "node_modules",
  ".claude",
  "worktrees",
  "dist",
  "build",
  "cache",
  ".astro",
  ".wrangler",
  "coverage",
  "test-results",
  "playwright-report",
  ".vite",
]);
const TEST_DIRS = new Set(["test", "tests", "e2e", "__tests__"]);
const TEST_FILE = /\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/;
const CODE = /\.(?:[cm]?[jt]sx?|vue|astro)$/;
const CONFIG = /\.(?:[cm]?[jt]s|jsonc?)$/;
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(["'`])(\.{1,2}\/[^"'`\n]*)\1/g;

const norm = (p: string) => p.split(sep).join("/");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(name) && !TEST_DIRS.has(name)) walk(p, out);
    } else if (!TEST_FILE.test(name)) {
      out.push(p);
    }
  }
  return out;
}

/** Blank comments (keeping newlines). A `//` inside a string literal blanks the rest of its line (accepted). */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(?<!:)\/\/.*$/gm, (m) => " ".repeat(m.length));
}

/** A repo-relative path that lands in a `src/` or `dist/` of the core or a workspace, else null. */
function seamTarget(rel: string): { owner: string } | null {
  if (/^(?:src|dist)(?:\/|$)/.test(rel)) return { owner: "." };
  for (const ws of WORKSPACES) if (rel.startsWith(`${ws}/src/`) || rel.startsWith(`${ws}/dist/`)) return { owner: ws };
  return null;
}

const wsOf = (rel: string) => WORKSPACES.find((w) => rel.startsWith(`${w}/`)) ?? ".";
const lineAt = (text: string, index: number | undefined) => text.slice(0, index).split("\n").length;

interface Hit {
  file: string;
  line: number;
  specifier: string;
}

/** `const NAME = "literal"` (exported or not) in a file, to resolve `${NAME}` and bare-identifier args. */
function constants(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(["'])([^"'\n]*)\2/g))
    out.set(m[1] ?? "", m[3] ?? "");
  return out;
}

/** Substitute `${NAME}` from known constants; null while one stays unresolved. */
function fill(s: string, consts: Map<string, string>): string | null {
  const r = s.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (all, n: string) => consts.get(n) ?? all);
  return r.includes("${") ? null : r;
}

function importHits(abs: string, rel: string, text: string, consts: Map<string, string>): Hit[] {
  const hits: Hit[] = [];
  for (const m of text.matchAll(SPECIFIER)) {
    const spec = fill(m[2] ?? "", consts);
    if (spec === null) continue;
    const target = seamTarget(norm(relative(ROOT, resolve(dirname(abs), spec))));
    if (!target || target.owner === wsOf(rel)) continue;
    hits.push({ file: rel, line: lineAt(text, m.index), specifier: m[2] ?? "" });
  }
  return hits;
}

/** The text of the `{ ... }` block opening at `open` (a `{` index), brace-balanced, strings aware. */
function block(text: string, open: number): string {
  let depth = 0;
  let quote = "";
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

const ENTRY = /^\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))\s*:\s*(.*)$/;
const PATHISH = /(?:^|[^\w])(?:src|dist)(?:\/|["'`])/;
const ALIAS_OPENER = /(?:\balias|"paths")["']?\s*:\s*\{/g;

function aliasHits(rel: string, text: string): Hit[] {
  const hits: Hit[] = [];
  for (const o of text.matchAll(ALIAS_OPENER)) {
    const kind = o[0].includes("paths") ? "paths" : "alias";
    const open = (o.index ?? 0) + o[0].length - 1;
    const base = lineAt(text, open);
    // Drop the opening brace, so an entry on the opener's own line (`alias: { k: v },`) parses.
    block(text, open)
      .slice(1)
      .split("\n")
      .forEach((ln, i) => {
        const m = ENTRY.exec(ln.replace(/\}\s*,?\s*$/, ""));
        if (!m) return;
        const key = m[1] ?? m[2] ?? m[3];
        if (key === "alias" || key === "paths") return;
        let value = m[4] ?? "";
        // `alias: { k: someVar }`: look the variable up (`const someVar = join(..., "dist", ...)`).
        const ident = /^([A-Za-z_$][\w$]*)\s*,?\s*$/.exec(value.trim())?.[1];
        if (ident) value = new RegExp(`(?:const|let|var)\\s+${ident}\\s*=([^;\\n]*)`).exec(text)?.[1] ?? value;
        // A bare `"dist"` path segment (join(REPO, "dist", "index.js")) counts as dist/.
        if (PATHISH.test(value) || /["'](?:src|dist)["']/.test(value)) {
          hits.push({ file: rel, line: base + i, specifier: `${kind} ${key}` });
        }
      });
  }
  return hits;
}

/** `include`/`files` string entries of a tsconfig that land in another workspace's (or the core's) src/dist. */
function includeHits(abs: string, rel: string, text: string): Hit[] {
  const hits: Hit[] = [];
  for (const m of text.matchAll(/"(?:include|files)"\s*:\s*\[([^\]]*)\]/g)) {
    for (const e of (m[1] ?? "").matchAll(/"([^"]+)"/g)) {
      const entry = e[1] ?? "";
      const target = seamTarget(norm(relative(ROOT, resolve(dirname(abs), entry))));
      if (!target || target.owner === wsOf(rel)) continue;
      hits.push({ file: rel, line: lineAt(text, (m.index ?? 0) + (e.index ?? 0)), specifier: `include ${entry}` });
    }
  }
  return hits;
}

const STR = String.raw`(?:"[^"\n]*"|'[^'\n]*'|\x60[^\x60\n]*\x60|[A-Za-z_$][\w$]*)`;
const PATH_CALL = new RegExp(String.raw`\b(new URL|resolve|join)\(\s*(${STR}(?:\s*,\s*${STR})*)`, "g");
const ROOT_IDENT = /^(?:REPO|repo|ROOT|root)$/;
const DIR_IDENT = /^(?:__dirname|HERE|here)$/;

/** Paths a script builds from literals: new URL(rel, import.meta.url), resolve(__dirname, rel), join(REPO, ...). */
function pathHits(abs: string, rel: string, text: string, consts: Map<string, string>): Hit[] {
  const hits: Hit[] = [];
  // An alias block already reports its paths, as the alias.
  let masked = text;
  for (const o of text.matchAll(ALIAS_OPENER)) {
    const open = (o.index ?? 0) + o[0].length - 1;
    const b = block(text, open);
    masked = masked.slice(0, open) + b.replace(/[^\n]/g, " ") + masked.slice(open + b.length);
  }
  for (const m of masked.matchAll(PATH_CALL)) {
    const fn = m[1];
    const args = (m[2] ?? "").split(/\s*,\s*/);
    const lit = (a: string): string | null => {
      if (/^["'`]/.test(a)) return fill(a.slice(1, -1), consts);
      return consts.get(a) ?? null;
    };
    let from: string;
    let rest: string[];
    if (fn === "new URL") {
      if (!/import\.meta\.url/.test(masked.slice(m.index, (m.index ?? 0) + (m[0]?.length ?? 0) + 60))) continue;
      from = dirname(abs);
      rest = args.slice(0, 1).map((a) => lit(a) ?? "\0");
    } else if (args[0] !== undefined && DIR_IDENT.test(args[0])) {
      from = dirname(abs);
      rest = args.slice(1).map((a) => lit(a) ?? "\0");
    } else if (fn === "join" && args[0] !== undefined && ROOT_IDENT.test(args[0])) {
      from = ROOT;
      rest = args.slice(1).map((a) => lit(a) ?? "\0");
    } else continue;
    if (rest.length === 0 || rest.some((r) => r.includes("\0"))) continue;
    const target = norm(relative(ROOT, fn === "new URL" ? resolve(from, rest[0] ?? "") : resolve(from, ...rest)));
    const seam = seamTarget(target);
    if (!seam || seam.owner === wsOf(rel)) continue;
    hits.push({ file: rel, line: lineAt(text, m.index), specifier: `path ${target}` });
  }
  return hits;
}

function scanFile(abs: string, includeCode: boolean): Hit[] {
  const rel = norm(relative(ROOT, abs));
  const text = stripComments(readFileSync(abs, "utf8"));
  const hits: Hit[] = [];
  if (includeCode && CODE.test(abs)) {
    const consts = constants(text);
    hits.push(...importHits(abs, rel, text, consts), ...pathHits(abs, rel, text, consts));
  }
  if (CONFIG.test(abs) && /alias|"paths"/.test(text)) hits.push(...aliasHits(rel, text));
  if (/tsconfig[^/]*\.json$/.test(abs)) hits.push(...includeHits(abs, rel, text));
  return hits;
}

function scan(): Hit[] {
  const all: Hit[] = [];
  for (const ws of WORKSPACES) for (const abs of walk(join(ROOT, ws))) all.push(...scanFile(abs, true));
  for (const f of ROOT_CONFIGS) all.push(...scanFile(join(ROOT, f), false));
  return all.sort((a, b) => (a.file + a.specifier).localeCompare(b.file + b.specifier) || a.line - b.line);
}

const key = (s: { file: string; specifier: string }) => `${s.file}  ${s.specifier}`;

describe("workspace seams are an allow-list", () => {
  const hits = scan();

  it("reads the workspaces from the root package.json", () => {
    expect(WORKSPACES).toContain("packages/mcp-worker");
    expect(WORKSPACES).toContain("playground");
    expect(hits.length).toBeGreaterThan(10);
  });

  it("every hit is an ALLOW row", () => {
    const allowed = new Set(ALLOW.map(key));
    const unlisted = [...new Map(hits.filter((h) => !allowed.has(key(h))).map((h) => [key(h), h])).values()];
    expect(
      unlisted.map((h) => `${h.file}:${h.line} ${h.specifier}`),
      "a workspace reached the core's (or another workspace's) src/ or dist/ outside the package exports.\n" +
        "Import by package name, or add a row {file, specifier, why} to ALLOW in test/workspace-seams.allow.ts " +
        "and run `npm run gen:workspace-seams`:",
    ).toEqual([]);
  });

  it("every ALLOW row still has a hit (no stale rows)", () => {
    const seen = new Set(hits.map(key));
    const stale = ALLOW.filter((s) => !seen.has(key(s))).map(key);
    expect(stale, "ALLOW rows with no matching hit; delete them:").toEqual([]);
  });

  it("ALLOW has no duplicate rows, a reason on each, and no table-breaking pipe", () => {
    expect(new Set(ALLOW.map(key)).size).toBe(ALLOW.length);
    expect(ALLOW.filter((s) => s.why.trim().length < 20).map(key)).toEqual([]);
    expect(ALLOW.filter((s) => `${s.file}${s.specifier}${s.why}`.includes("|")).map(key)).toEqual([]);
  });

  it("workspace-seams.md's seam table is ALLOW, row for row", () => {
    const doc = readFileSync(join(ROOT, "docs/agents/workspace-seams.md"), "utf8");
    const at = doc.indexOf("## Seams between workspaces and the core");
    expect(
      at,
      "docs/agents/workspace-seams.md lacks the 'Seams between workspaces and the core' section",
    ).toBeGreaterThan(-1);
    const section = doc.slice(at).split(/\n## /)[0] ?? "";
    const rows = section.split("\n").filter((l) => l.startsWith("| "));
    expect(rows.join("\n"), "regenerate: npm run gen:workspace-seams").toBe(seamTable());
  });
});

/**
 * A second `makeNodeWorld` (a `World` over the file system) is a second import-read policy, so
 * there are exactly two and they agree: the core CLI's (`src/cli/io.ts`) and the 3D package's
 * (`packages/archlang-3d/src/world.ts`), a copy because the core's is not a public export and the
 * package reads the core only through those (ADR 0031). The copy is held to the original by what
 * it does: one case table runs through both, every case reads the same text or is refused with the
 * same code (or neither reads it), each case's outcome is pinned so a shared regression fails too,
 * and the caps are equal. A new copy fails until it is rooted and joins the table.
 */
const CORE_WORLD = "src/cli/io.ts";
const LOCKSTEP_WORLD = "packages/archlang-3d/src/world.ts";

describe("every makeNodeWorld is rooted, and the two agree", () => {
  const declares = walk(ROOT)
    .map((f) => relative(ROOT, f).split(sep).join("/"))
    .filter((f) => /\.(ts|mts|js|mjs)$/.test(f))
    .filter((f) =>
      /\b(?:function|(?:export\s+)?(?:const|let|var))\s+makeNodeWorld\b/.test(readFileSync(join(ROOT, f), "utf8")),
    )
    .sort();

  it("the core CLI's and the 3D package's lockstep copy are the only ones", () => {
    expect(
      declares,
      "a makeNodeWorld outside src/cli/io.ts and packages/archlang-3d/src/world.ts: use one of them, or root it and add it to the lockstep table",
    ).toEqual([CORE_WORLD, LOCKSTEP_WORLD].sort());
  });

  it("the 3D package's World reads and refuses exactly what the core CLI's does", () => {
    expect(MODULE_CAP_3D, "packages/archlang-3d/src/world.ts MODULE_CAP_BYTES").toBe(MODULE_CAP_BYTES);
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), "arch-world-lockstep-")));
    const root = join(tmp, "root");
    const plans = join(root, "plans");
    const lib = join(root, "lib");
    // A plan directory OUTSIDE the explicit root: its own directory is a root too.
    const outside = join(tmp, "outside", "plans");
    mkdirSync(plans, { recursive: true });
    mkdirSync(lib, { recursive: true });
    mkdirSync(outside, { recursive: true });
    mkdirSync(join(tmp, "root2"), { recursive: true });
    const LIB = 'plan "lib" {}\n';
    writeFileSync(join(tmp, "secret.arch"), "secret\n");
    writeFileSync(join(tmp, "root2", "x.arch"), LIB);
    writeFileSync(join(tmp, "outside", "other.arch"), LIB);
    writeFileSync(join(outside, "sib.arch"), LIB);
    writeFileSync(join(plans, "beside.arch"), LIB);
    writeFileSync(join(lib, "box.arch"), LIB);
    writeFileSync(join(lib, "BOX2.ARCH"), LIB);
    writeFileSync(join(lib, "notes.txt"), LIB);
    writeFileSync(join(lib, "..evil.arch"), LIB);
    writeFileSync(join(lib, "huge.arch"), "#".repeat(MODULE_CAP_BYTES + 1));
    mkdirSync(join(lib, "dir.arch"));
    let linked = true;
    try {
      symlinkSync(tmp, join(lib, "escape"), process.platform === "win32" ? "junction" : "dir");
    } catch (e) {
      linked = false;
      const why = `workspace-seams: this runner cannot create a directory link: ${(e as Error).message}`;
      if (process.env.CI) expect.fail(why);
      console.warn(`${why}; the lockstep table runs without its two link cases`);
    }
    const abs = (p: string) => join(tmp, p).replace(/\\/g, "/");
    // A file inside the working directory (the default root) and outside every tmp directory.
    const inCwd = join(process.cwd(), "examples", "studio.arch").replace(/\\/g, "/");
    type Row = { from: "plans" | "outside"; root: "root" | "default"; spec: string; want: string };
    // Each row: the plan's directory, the explicit root (`root`) or none (`default`: the working
    // directory), the spec as an `import` names it, and the outcome BOTH Worlds must give: `text`,
    // a refusal code, or `E_IMPORT_NOT_FOUND` for a plain `null` with no refusal (the core reports
    // that code). Every code a World can refuse with has a row; a code either World starts to
    // return fails here only when a row reaches it, so the last assertion below also requires one
    // row per refusal code written in either World's source.
    const R = (spec: string, want: string): Row => ({ from: "plans", root: "root", spec, want });
    const rows: Row[] = [
      R("../lib/box.arch", "text"),
      R("../lib/BOX2.ARCH", "text"),
      R("../lib/..evil.arch", "text"),
      R("beside.arch", "text"),
      R("../lib/missing.arch", "E_IMPORT_NOT_FOUND"),
      R("../lib/nodir/missing.arch", "E_IMPORT_NOT_FOUND"),
      R("../lib/dir.arch", "E_IMPORT_NOT_FOUND"),
      R("bad\0.arch", "E_IMPORT_NOT_FOUND"),
      R("../lib/notes.txt", "E_IMPORT_NOT_ARCH"),
      R("../lib/huge.arch", "E_IMPORT_TOO_LARGE"),
      R("../../secret.arch", "E_IMPORT_OUTSIDE_ROOT"),
      R("../../root2/x.arch", "E_IMPORT_OUTSIDE_ROOT"),
      R("../../missing.arch", "E_IMPORT_OUTSIDE_ROOT"),
      R(abs("secret.arch"), "E_IMPORT_OUTSIDE_ROOT"),
      R(abs("root/lib/box.arch"), "text"),
      // The plan's own directory is a root even outside the explicit one.
      { from: "outside", root: "root", spec: "sib.arch", want: "text" },
      { from: "outside", root: "root", spec: "../../root/lib/box.arch", want: "text" },
      { from: "outside", root: "root", spec: "../other.arch", want: "E_IMPORT_OUTSIDE_ROOT" },
      // No explicit root: the working directory is the root, beside the plan's own directory.
      { from: "plans", root: "default", spec: "beside.arch", want: "text" },
      { from: "plans", root: "default", spec: "../lib/box.arch", want: "E_IMPORT_OUTSIDE_ROOT" },
      { from: "plans", root: "default", spec: inCwd, want: "text" },
      ...(linked
        ? [
            R("../lib/escape/secret.arch", "E_IMPORT_OUTSIDE_ROOT"),
            R("../lib/escape/missing.arch", "E_IMPORT_OUTSIDE_ROOT"),
          ]
        : []),
    ];
    try {
      const outcome = (w: World, spec: string): string => {
        if (w.read(spec) !== null) return "text";
        return w.refusal?.(spec)?.code ?? "E_IMPORT_NOT_FOUND";
      };
      const worlds = (r: Row): [World, World] => {
        const base = r.from === "plans" ? plans : outside;
        return r.root === "root" ? [coreWorld(base, root), world3d(base, root)] : [coreWorld(base), world3d(base)];
      };
      const got = rows.map((r) => {
        const [core, d3] = worlds(r);
        return { ...r, core: outcome(core, r.spec), d3: outcome(d3, r.spec) };
      });
      expect(
        got
          .filter((g) => g.core !== g.d3)
          .map(({ from, root: r, spec, core, d3 }) => ({ from, root: r, spec, core, d3 })),
        "packages/archlang-3d/src/world.ts disagrees with src/cli/io.ts makeNodeWorld",
      ).toEqual([]);
      expect(got.map((g) => [g.from, g.root, g.spec, g.core])).toEqual(
        rows.map((r) => [r.from, r.root, r.spec, r.want]),
      );
      // File inputs must identify the entry even when an import spells it differently.
      // BOX2.ARCH has the same bytes but is a separate file. Aliases must obey the read policy.
      const input = join(lib, "box.arch");
      linkSync(input, join(lib, "alias.arch"));
      linkSync(input, join(lib, "alias.txt"));
      linkSync(input, join(root, "outside.arch"));
      const aliases: [string, boolean, string][] = [
        ["box.arch", true, "text"],
        ["../lib/box.arch", true, "text"],
        ["alias.arch", true, "text"],
        ["BOX2.ARCH", false, "text"],
        ["alias.txt", false, "E_IMPORT_NOT_ARCH"],
        ["../outside.arch", false, "E_IMPORT_OUTSIDE_ROOT"],
        ["missing.arch", false, "E_IMPORT_NOT_FOUND"],
      ];
      if (linked) aliases.push(["escape/root/lib/box.arch", true, "text"]);
      for (const w of [coreWorld(lib), worldForInput("-")]) {
        expect(w.entry).toBeUndefined();
        expect(w.isEntry).toBeUndefined();
      }
      for (const w of [coreWorld({ dir: lib, entry: "box.arch" }), worldForInput(input)]) {
        expect(w.entry).toBe("box.arch");
        expect(aliases.map(([spec]) => [spec, w.isEntry?.(spec), outcome(w, spec)])).toEqual(aliases);
      }
      // One row per refusal code, read from each World's source (the core's: its makeNodeWorld only).
      const io = readFileSync(join(ROOT, CORE_WORLD), "utf8");
      const at = io.indexOf("export function makeNodeWorld");
      expect(at, "src/cli/io.ts: makeNodeWorld not found").toBeGreaterThan(-1);
      const coreBody = io.slice(at, io.indexOf("\n}\n", at));
      const codesIn = (text: string) => [...text.matchAll(/"(E_[A-Z_]+)"/g)].map((m) => m[1] ?? "");
      const written = new Set([...codesIn(coreBody), ...codesIn(readFileSync(join(ROOT, LOCKSTEP_WORLD), "utf8"))]);
      written.add("E_IMPORT_NOT_FOUND");
      expect(written.size).toBeGreaterThanOrEqual(4);
      const wanted = new Set(rows.map((r) => r.want));
      expect(
        [...written].filter((c) => !wanted.has(c)),
        "a refusal code with no lockstep row",
      ).toEqual([]);
    } finally {
      if (linked) {
        try {
          unlinkSync(join(lib, "escape"));
        } catch {
          rmdirSync(join(lib, "escape"));
        }
      }
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

it("numbers review marks by first expansion of each file, then by source within it", () => {
  const room = "room id=r at (0,0) size 1000x1000 uses bedroom";
  const plan = (body: string) => `plan "P" {\n${body}\n}`;
  const calls = "place z() as left at (0,0)\nplace a() as right at (0,0)";
  const main = plan(`import "a.arch" as a\nimport "z.arch" as z\n${calls}`);
  // The first warning raised is the overlap in a.arch, but z.arch was placed first.
  for (const prefix of ["", "# padding\n"]) {
    const world = core.makeVirtualWorld({ "a.arch": plan(room), "z.arch": plan(prefix + room) });
    const result = reviewSheetAndWarnings(main, { world });
    if ("kind" in result) throw new Error(result.kind);
    const { marks } = result.sheet;
    expect(marks.map((m) => [m.n, m.file, m.code])).toEqual([
      [1, "z.arch", "W_BEDROOM_NO_WINDOW"],
      [2, "z.arch", "W_ROOM_DISCONNECTED"],
      [3, "z.arch", "W_ROOM_TOO_SMALL"],
      [4, "a.arch", "W_BEDROOM_NO_WINDOW"],
      [5, "a.arch", "W_ROOM_DISCONNECTED"],
      [6, "a.arch", "W_ROOM_OVERLAP"],
      [7, "a.arch", "W_ROOM_TOO_SMALL"],
      [8, undefined, "W_NO_ENTRANCE"],
    ]);
    expect(marks[0]!.span).toEqual([11 + prefix.length, 11 + prefix.length + room.length]);
    expect(marks[3]!.span).toEqual([11, 11 + room.length]);
    expect(marks[5]!.ringed.map((r) => r.id)).toEqual(["right.r", "left.r"]);
    expect(result.warnings.map((d) => [d.file, d.code])).toEqual(marks.map((m) => [m.file, m.code]));
  }
  const inline = plan(`component a() { ${room} }\ncomponent z() { ${room} }\n${calls}`);
  const result = reviewSheetAndWarnings(inline);
  if ("kind" in result) throw new Error(result.kind);
  const disconnected = result.sheet.marks.filter((m) => m.code === "W_ROOM_DISCONNECTED");
  expect(disconnected.map((m) => m.ringed[0]?.id)).toEqual(["right.r", "left.r"]);
});

it("matches an overlap note to its own file when the diagnostic has no private owner", () => {
  const name = "x".repeat(250);
  const room = (id: string, x: number) => `room id=${id} at (${x},0) size 4000x3000 label "${name}${id}"`;
  const source = `plan "P" {\n${room("a", 0)}\n${room("b", 3000)}\nimport "c.arch" as c\nplace c() as t at (9000,0)\n}`;
  const world = core.makeVirtualWorld({ "c.arch": `plan "C" {\n${room("c", 0)}\n}` });
  const plain = core.compile(source, { world, noCache: true });
  const note = plain.diagnostics.find((d) => d.code === "W_ROOM_OVERLAP")?.relatedSpans?.[0];
  expect(note?.span).toEqual({ start: 11, end: 11 + room("c", 0).length });
  // Re-read the real diagnostics without the WeakMap keyed by the original span objects.
  const spy = vi
    .spyOn(core, "compile")
    .mockReturnValueOnce({ ...plain, diagnostics: structuredClone(plain.diagnostics) });
  try {
    const result = reviewSheetAndWarnings(source, { world });
    if ("kind" in result) throw new Error(result.kind);
    const imported = result.sheet.marks.find((m) => m.file === "c.arch");
    expect(imported?.span).toEqual([11, 11 + room("c", 0).length]);
    const overlap = result.sheet.marks.find((m) => m.code === "W_ROOM_OVERLAP");
    expect(overlap?.ringed.map((r) => r.id)).toEqual(["b", "a"]);
  } finally {
    spy.mockRestore();
  }
});
