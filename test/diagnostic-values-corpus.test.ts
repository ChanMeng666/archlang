/**
 * Every plan of the repository and every catalogue example: a warning whose code declares `values`
 * (card AF125) carries them, each field is one the code declares, and no required one is missing.
 * What the fields hold is `diagnostic-values.test.ts`'s.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { type Diagnostic, type DiagnosticValuesJson, diagnosticValues, ERROR_CATALOG, lint } from "../src/index.js";

const SKIP = new Set(["node_modules", "dist", ".git", ".vitepress"]);
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    SKIP.has(e.name)
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : e.name.endsWith(".arch")
          ? [join(dir, e.name)]
          : [],
  );
const files = walk(".").sort();
const SHARDS = 12;

/** What is wrong with `d`'s figures against its code's declaration. */
function faults(d: Diagnostic): string[] {
  const declared = ERROR_CATALOG[d.code!]?.values;
  const v = diagnosticValues(d);
  if (!declared) return v ? [`${d.code} carries undeclared values`] : [];
  if (!v) return [`${d.code} declares values and carries none: ${d.message}`];
  const check = (o: DiagnosticValuesJson | NonNullable<DiagnosticValuesJson["readings"]>[number], at: string) => [
    ...Object.keys(o).flatMap((k) => (declared[at + k] ? [] : [`${d.code}.${at}${k} is not declared`])),
    ...Object.entries(declared).flatMap(([k, f]) =>
      f.optional || !k.startsWith(at) || k.slice(at.length).includes("[") || k.slice(at.length) in o
        ? []
        : [`${d.code}.${k} is missing`],
    ),
  ];
  return [...check(v, ""), ...(v.readings ?? []).flatMap((r) => check(r, "readings[]."))];
}

let carried = 0;
const judge = (src: string, at: string, opts: Parameters<typeof lint>[1] = {}): string[] =>
  lint(src, opts).flatMap((d) => {
    if (diagnosticValues(d)) carried++;
    return faults(d).map((f) => `${at}: ${f}`);
  });

it("every catalogue example, and its correction", { timeout: 60_000 }, () => {
  const wrap = (s: string) => (/^\s*plan\b/.test(s) ? s : `plan "P" { units mm\n${s}\n}`);
  const bad = Object.values(ERROR_CATALOG).flatMap((e) =>
    [e.example, e.fixed ?? ""].flatMap((s) => (s === "" ? [] : judge(wrap(s), e.code))),
  );
  expect(bad).toEqual([]);
});

it.each(Array.from({ length: SHARDS }, (_, i) => i + 1))(
  `every .arch file, part %i of ${SHARDS}`,
  { timeout: 60_000 },
  (part) => {
    const mine = files.filter((_, i) => i % SHARDS === part - 1);
    expect(mine.length).toBeGreaterThan(40);
    expect(mine.flatMap((f) => judge(readFileSync(f, "utf8"), f, { world: makeNodeWorld(dirname(f)) }))).toEqual([]);
  },
);

afterAll(() => expect(carried).toBeGreaterThan(200));
