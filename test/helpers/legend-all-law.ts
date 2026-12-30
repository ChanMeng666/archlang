/**
 * The body of the `legend all` byte-identity law (card SR7.34), importable without vitest, so the
 * baseline was measured against `main`'s `src/` by this very code and not a lookalike
 * (`test/helpers/byte-identity-digest.ts` says why that matters).
 *
 * The payload: every page's SVG, `compile().diagnostics`, `describe()`, and `lint()` in the default
 * and the accessibility-advisory profile. A plan's `legend all` twin is its source with ` all`
 * written after its one `legend`, so every UTF-16 offset past that word is 4 more; {@link legendLawDigest}
 * maps each span back across the insertion, so the twin's payload can equal the original's byte
 * for byte.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { sha256 } from "./digest.js";
import type { World } from "../../src/world.js";

/** What the law reads, handed in so an older tree can be measured. */
export interface LegendLawApi {
  compile(
    src: string,
    opts: Record<string, unknown>,
  ): { svg?: string; pages?: { svg: string }[]; diagnostics: unknown };
  describe(src: string, opts: Record<string, unknown>): unknown;
  lint(src: string, opts: Record<string, unknown>): unknown;
}

/** One row: a plan as shipped, and the directory its `import`s resolve from. */
export interface LegendLawRow {
  name: string;
  src: string;
  dir: string;
}

/** A plain `legend` statement on a line of its own: `legend`, optionally a comment. */
const LEGEND_LINE = /^[ \t]*legend(?=[ \t]*(?:#[^\n]*)?\r?$)/gm;

/** The UTF-16 offset just past the plan's one `legend` word, or null when it writes none or several. */
export function legendWordEnd(src: string): number | null {
  const hits = [...src.matchAll(LEGEND_LINE)];
  return hits.length === 1 ? hits[0]!.index! + hits[0]![0].length : null;
}

/** The plan's `legend all` twin: ` all` written after its one `legend`. */
export function legendAllTwin(src: string): string {
  const at = legendWordEnd(src);
  if (at === null) throw new Error("the plan writes no single plain `legend`");
  return `${src.slice(0, at)} all${src.slice(at)}`;
}

const INSERTED = " all".length;

/** Map every `{ start, end }` span of a twin back across the ` all` inserted at `at`. */
function unshift(value: unknown, at: number): unknown {
  if (Array.isArray(value)) return value.map((v) => unshift(v, at));
  if (value === null || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length === 2 && typeof o.start === "number" && typeof o.end === "number") {
    const back = (n: number) => (n >= at + INSERTED ? n - INSERTED : n >= at ? at : n);
    return { start: back(o.start), end: back(o.end) };
  }
  return Object.fromEntries(keys.map((k) => [k, unshift(o[k], at)]));
}

/**
 * SHA-256 over the payload. `twinAt`, the offset ` all` was inserted at, maps the twin's spans back;
 * absent, the payload is the plan's own.
 */
export function legendLawDigest(api: LegendLawApi, src: string, world: World | undefined, twinAt?: number): string {
  const opts = { noCache: true, ...(world ? { world } : {}) };
  const out = api.compile(src, opts);
  const svgs = out.pages && out.pages.length > 0 ? out.pages.map((p) => p.svg) : [out.svg ?? ""];
  const facts = [
    out.diagnostics,
    api.describe(src, opts),
    api.lint(src, opts),
    api.lint(src, { ...opts, profile: "accessibility-advisory" }),
  ].map((v) => JSON.stringify(twinAt === undefined ? v : unshift(v, twinAt)));
  return sha256([...svgs, ...facts].join("\u0000"));
}

function walk(dir: string, keep: (name: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p, keep) : keep(name) ? [p] : [];
    });
}

/**
 * The shipped plans: every `.arch` file of `examples/` (the showcase set included), in path order,
 * named by their path from `root`. The agent gallery's plans are no part of the pinned corpus
 * (`test/agent-gallery.test.ts`), so no row reads them.
 */
export function legendLawRows(root: string): LegendLawRow[] {
  return walk(join(root, "examples"), (n) => n.endsWith(".arch")).map((f) => ({
    name: f.slice(root.length + 1).replace(/\\/g, "/"),
    src: readFileSync(f, "utf8"),
    dir: dirname(f),
  }));
}
