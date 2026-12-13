/**
 * The id scanner behind `test/id-registry.test.ts` and its registry, `docs/agents/ids.md`.
 *
 * An id is the first token of a line of a scanned source, after an optional heading mark, table pipe,
 * list bullet, bold marks or a backtick: an upper-case prefix of one to six letters, an optional
 * separator, then a number. The separator gives the form:
 *
 * - none: a card (a bare `D<n>` is a ruling, `EMB.<n>` a card) (`RM4.2`, `SR7.66`, `AL6b`);
 * - `.`: a backlog item (`SR.27`, `U.2a`);
 * - `-D`: a ruling (`RM-D143`, `SR-D10`);
 * - `-F`: a finding (`PS-F1`).
 *
 * Sources: `docs/backlog.md`, every `.md` under `docs/plans` outside a `research/` folder and without a
 * `<!-- GENERATED` marker in its first lines (a generated index only mirrors a card list), and the test
 * lines of `test/INDEX.md` (the token after the file name, an optional `Card ` skipped).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export type IdForm = "card" | "backlog" | "ruling" | "finding";

/** Words that read like an id and are not one: a hash name, a charset, a table label, a WCAG topic and a
 *  building-regulations category (`M4(2)`). */
export const NOT_IDS = new Set(["SHA", "UTF", "Row", "A11y", "M4"]);

const ID_RE =
  /^(?:#{1,6}\s+|\|\s*|[-*]\s+)?\**`?([A-Z][A-Za-z]{0,5})(?:-([A-Z])|(\.))?(\d+[a-z]?(?:\.\d+[a-z]?)*)(?![A-Za-z0-9])/;

export interface Hit {
  prefix: string;
  form: IdForm | `unknown(-${string})`;
  id: string;
}

/** The id a line starts with, or undefined. */
/** Dotted ids that are cards (a card list in `cards.md`), not backlog items. */
const DOTTED_CARDS = new Set(["EMB"]);

/** The id a line starts with, or undefined. */
export function idOfLine(line: string): Hit | undefined {
  const m = ID_RE.exec(line);
  if (!m) return undefined;
  const prefix = m[1] ?? "";
  const letter = m[2];
  const dot = m[3];
  const num = m[4] ?? "";
  if (NOT_IDS.has(prefix) || NOT_IDS.has(prefix + num)) return undefined;
  const form =
    letter === "D"
      ? "ruling"
      : letter === "F"
        ? "finding"
        : letter
          ? (`unknown(-${letter})` as const)
          : prefix === "D" && !dot
            ? "ruling" // a bare `D<n>` is a programme-local ruling
            : dot && !DOTTED_CARDS.has(prefix)
              ? "backlog"
              : "card";
  return { prefix, form, id: `${prefix}${letter ? `-${letter}` : (dot ?? "")}${num}` };
}

const isGenerated = (p: string) => readFileSync(p, "utf8").slice(0, 400).includes("<!-- GENERATED");

/** The `.md` files the walk skipped for a `<!-- GENERATED` marker, repository-relative. The test asserts
 *  each is an output of `scripts/generators.ts`, so a hand-written file cannot hide behind the marker. */
export function skippedGenerated(root: string): string[] {
  const out: string[] = [];
  walkMd(join(root, "docs/plans").replace(/\\/g, "/"), [], out);
  return out.map((f) => f.replace(`${root.replace(/\\/g, "/")}/`, ""));
}

function walkMd(dir: string, out: string[], skipped: string[] = []): void {
  for (const f of readdirSync(dir).sort()) {
    const p = `${dir}/${f}`;
    if (statSync(p).isDirectory()) {
      if (f !== "research") walkMd(p, out, skipped);
    } else if (f.endsWith(".md")) (isGenerated(p) ? skipped : out).push(p);
  }
}

/** The scanned sources, repository-relative with forward slashes. */
export function scanFiles(root: string): string[] {
  const out = ["docs/backlog.md"];
  walkMd(join(root, "docs/plans").replace(/\\/g, "/"), out);
  return out.map((f) => f.replace(`${root.replace(/\\/g, "/")}/`, "")).concat("test/INDEX.md");
}

/** `form:prefix` of every id seen, with the first file and id that showed it. */
export function scanIds(root: string): Map<string, { file: string; id: string; count: number }> {
  const seen = new Map<string, { file: string; id: string; count: number }>();
  for (const f of scanFiles(root)) {
    const isIndex = f === "test/INDEX.md";
    for (const raw of readFileSync(join(root, f), "utf8").split(/\r?\n/)) {
      let line = raw;
      if (isIndex) {
        const m = /^- `test\/[^`]+` — (?:Card )?(.*)$/.exec(raw);
        if (!m) continue;
        line = m[1] ?? "";
      }
      const hit = idOfLine(line);
      if (!hit) continue;
      const key = `${hit.form}:${hit.prefix}`;
      const e = seen.get(key);
      if (e) e.count++;
      else seen.set(key, { file: f, id: hit.id, count: 1 });
    }
  }
  return seen;
}

const SECTIONS: Record<string, IdForm> = {
  "Card ids": "card",
  "Backlog ids": "backlog",
  "Ruling ids": "ruling",
  "Finding ids": "finding",
};

export interface Registered {
  key: string;
  homes: string[];
}

/** The registry rows of `ids.md`: under `## Card ids`, `## Backlog ids`, `## Ruling ids` and
 *  `## Finding ids`, a row `| \`PFX\` | meaning | home |`. */
export function parseRegistry(md: string): Registered[] {
  const rows: Registered[] = [];
  let form: IdForm | undefined;
  for (const line of md.split(/\r?\n/)) {
    const h = /^## (.+?)\s*$/.exec(line);
    if (h) {
      form = SECTIONS[h[1] ?? ""];
      continue;
    }
    if (!form) continue;
    const cells = line.split("|").map((c) => c.trim());
    const m = /^`([A-Z][A-Za-z]{0,5})`$/.exec(cells[1] ?? "");
    if (!m || cells.length < 5) continue;
    rows.push({ key: `${form}:${m[1]}`, homes: [...(cells[3] ?? "").matchAll(/`([^`]+)`/g)].map((x) => x[1] ?? "") });
  }
  return rows;
}

export const homeExists = (root: string, home: string) => existsSync(join(root, home));
