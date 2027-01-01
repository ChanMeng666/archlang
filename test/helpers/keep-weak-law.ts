/**
 * The weak `keep` law's measurement (ADR 0033 decision 7, PS4.3 design §7 K1), importable without
 * vitest: one digest body, run by the test (`./keep-byte-identity.test.ts`) and by the baseline
 * generator that measured `./keep-byte-identity-baseline.ts` on the tree BEFORE the `keep`
 * statement existed. Two callers, one body, no lookalike (`./byte-identity-digest.ts`).
 *
 * The payload is every surface a keep could leak into, per file, joined by a single space:
 *
 *  1. {@link allStoreysDiagnosticsPayload}: every storey's SVG, `describe()`, `lint()` and
 *     `compile().diagnostics` with its order;
 *  2. `describe(…, { facts: ["depends"] })`;
 *  3. `validate --json`, the real CLI command in-process, with its exit code;
 *  4. `impact --json --against <the file itself>`, and, when the file binds a top-level numeric
 *     `let`, `impact --json --set <name>=<value + 100>`, each with its exit code.
 *
 * PS4.5 added facts after the baseline was taken, and the generator may run only on the tree
 * before keep code existed, so the baseline is not re-taken: the payload removes exactly those
 * additive facts instead (as `validate`'s `summary` is removed): `describe`'s
 * `depends.elements[].contacts` ({@link withoutContacts}) and `impact`'s contact `held` steps
 * with the rows and summary lines they make ({@link withoutContactHeld}). RM9.46's areas and
 * RM9.308's roof report are removed the same way ({@link withoutImpactAreas}, {@link withoutImpactRoofs}),
 * as are RM9.504's other storeys ({@link withoutImpactStoreys}), RM9.381's coverage (`./impact-coverage.ts`), RM9.197's refusal kind ({@link withoutErrorKind})
 * and RM9.712's net areas ({@link withoutImpactNetAreas}).
 *
 * Beside the digest, the resolver's evaluation-step count of the whole resolution (every storey),
 * which a keep-free plan must not move either.
 */

import { resolveAll } from "../../src/resolve-full.js";
import { sha256 } from "./digest.js";
import { withoutCoverage } from "./impact-coverage.js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { cmdImpact, cmdValidate } from "../../src/cli/commands-analyze.js";
import { type CliIo, nodeIo, parseArgs } from "../../src/cli/io.js";
import { link } from "../../src/import.js";
import { compile, describe, lint } from "../../src/index.js";
import { evaluationSteps } from "../../src/ir/side-table-reads.js";
import { parse } from "../../src/parser.js";
import { BUILTIN_REGISTRY } from "../../src/registry.js";
import type { World } from "../../src/world.js";
import { validateDigestView } from "./validate-json-run.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";

const API: CompilerApi = { compile, describe, lint };

/** The directories the law covers: the examples, the eval goldens and the plan corpora. */
export const KEEP_WEAK_LAW_ROOTS = [
  "examples",
  "eval/goldens",
  "test/defect-corpus",
  "test/taste-corpus",
  "test/plans/plan-soundness/audits/first-contact-plans",
  "test/plans/plan-soundness/repro",
] as const;

/** Every `.arch` file under {@link KEEP_WEAK_LAW_ROOTS} (`examples/` top level only: `examples/lib`
 *  holds modules the examples import), forward-slash paths from the repository root, sorted. */
export function keepWeakLawFiles(): string[] {
  const walk = (dir: string, deep: boolean): string[] =>
    readdirSync(dir)
      .sort()
      .flatMap((f) => {
        const p = `${dir}/${f}`;
        if (statSync(p).isDirectory()) return deep ? walk(p, deep) : [];
        return f.endsWith(".arch") ? [p] : [];
      });
  return KEEP_WEAK_LAW_ROOTS.flatMap((r) => walk(r, r !== "examples"));
}

function worldFor(file: string): World {
  const dir = dirname(resolvePath(file));
  return {
    read: (p) => {
      try {
        return readFileSync(resolvePath(dir, p), "utf8");
      } catch {
        return null;
      }
    },
    now: () => new Date(0),
  };
}
/** Run a CLI command in-process; its exit code and everything it wrote to stdout (`stripSummary`: minus the `summary` and `stage` keys, for `validate`, whose pins predate them). */
/** Run a CLI command in-process; its exit code and everything it wrote to stdout. */
function runCli(
  cmd: (a: ReturnType<typeof parseArgs>, io: CliIo) => number,
  argv: string[],
  stripSummary = false,
): string {
  let stdout = "";
  const write = process.stdout.write.bind(process.stdout);
  const writeErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdout += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    const exit = cmd(parseArgs(argv), nodeIo());
    return `${exit}\n${stripSummary ? validateDigestView(stdout) : stdout}`;
  } finally {
    process.stdout.write = write;
    process.stderr.write = writeErr;
  }
}

/** The first top-level numeric `let` of a source, as `name=value+100`, or undefined. */
export function firstLetBump(src: string): string | undefined {
  const m = /^ {2}let ([A-Za-z_][A-Za-z0-9_]*) = (\d+)\s*$/m.exec(src);
  return m ? `${m[1]}=${Number(m[2]) + 100}` : undefined;
}

/**
 * PS4.5's additive facts, removed so the baseline (taken before any keep code, so never re-taken)
 * still measures everything else: every `depends.elements[].contacts` and `depends.contacts_truncated`
 * (top level and per storey). Both are present only when non-empty or true, so this removes
 * nothing else.
 */
export function withoutContacts<T>(summary: T): T {
  type Deps = { elements?: Array<Record<string, unknown>>; contacts_truncated?: true };
  const strip = (deps: Deps | undefined): void => {
    if (deps) delete deps.contacts_truncated;
    for (const row of deps?.elements ?? []) delete row.contacts;
  };
  const copy = structuredClone(summary) as { depends?: Deps; levels?: Array<{ depends?: Deps }> };
  strip(copy.depends);
  for (const l of copy.levels ?? []) strip(l.depends);
  return copy as T;
}

/** A held row's line with contact clauses (`src/impact.ts`'s `heldPhrase`): the element (an
 *  authored wall or a piece, `<kind> <id>`), the clauses, then the other steps' tail if any. */
const CONTACT_LINE =
  /^( {2}\S+ \S+) stayed at [xy] -?[0-9.]+ while .+? moved to [xy] -?[0-9.]+ \([0-9.]+ mm\)((?:; what it depends on changed: .*)?)$/;
/** The note `impact` prints under Held when the before side's contact search was cut. */
const TRUNCATED_LINE = "  (contacts truncated on the before side: too many room edges; held may be incomplete)";

/**
 * `impact --json` less PS4.5's additive `held` content, as it printed before contacts existed:
 * every `via: "contact"` step, a held row left with none, the contact clauses of the summary
 * (a row's line without them, or no line when nothing else is left), `contacts_truncated` and
 * its note, and the `Held (n)` head recounted. A report that is not JSON (a usage error) or has
 * no contact content comes back byte for byte.
 */
export function withoutContactHeld(stdout: string): string {
  const nl = stdout.indexOf("\n");
  const exit = stdout.slice(0, nl + 1);
  const body = stdout.slice(nl + 1);
  let j: { held?: Array<{ because: Array<{ via: string }> }>; contacts_truncated?: true; summary?: string[] };
  try {
    j = JSON.parse(body);
  } catch {
    return stdout;
  }
  const contact = j.held?.some((h) => h.because.some((s) => s.via === "contact")) === true;
  if (!contact && j.contacts_truncated === undefined) return stdout;
  const held = (j.held ?? [])
    .map((h) => ({ ...h, because: h.because.filter((s) => s.via !== "contact") }))
    .filter((h) => h.because.length > 0);
  j.held = held;
  delete j.contacts_truncated;
  j.summary = (j.summary ?? []).flatMap((l) => {
    if (l === TRUNCATED_LINE) return [];
    if (/^Held \(\d+\):/.test(l)) return [`Held (${held.length})${held.length === 0 ? ": none" : ":"}`];
    const m = CONTACT_LINE.exec(l);
    if (!m) return [l];
    return m[2] ? [`${m[1]} stayed${m[2]}`] : [];
  });
  return `${exit}${JSON.stringify(j, null, 2)}\n`;
}

/**
 * `impact --json` less RM9.46's additive areas, as it printed before them: `totals`, and each
 * changed row's `area_m2` and `net_area_m2` (deleted in place, so every other key keeps its
 * order). The text `summary` never carried them. A report that is not JSON or has none of them
 * comes back byte for byte.
 */
export function withoutImpactAreas(stdout: string): string {
  const nl = stdout.indexOf("\n");
  const exit = stdout.slice(0, nl + 1);
  const body = stdout.slice(nl + 1);
  let j: { totals?: unknown; changed?: Array<{ area_m2?: unknown; net_area_m2?: unknown }> };
  try {
    j = JSON.parse(body);
  } catch {
    return stdout;
  }
  const rows = (j.changed ?? []).filter((c) => c.area_m2 !== undefined || c.net_area_m2 !== undefined);
  if (j.totals === undefined && rows.length === 0) return stdout;
  delete j.totals;
  for (const c of rows) {
    delete c.area_m2;
    delete c.net_area_m2;
  }
  return `${exit}${JSON.stringify(j, null, 2)}\n`;
}

/**
 * `impact --json` less RM9.308's additive roof report, as it printed before it: the keys `roofs`
 * and `roof_windows` (each present only with a row), and the summary's `Roofs on other storeys (n)`
 * head with exactly its n rows. A lowest-storey roof's own `changed` row is not touched, so a
 * change of it would still move the digest. A report that is not JSON or has neither key comes
 * back byte for byte.
 */
export function withoutImpactRoofs(stdout: string): string {
  const nl = stdout.indexOf("\n");
  const exit = stdout.slice(0, nl + 1);
  const body = stdout.slice(nl + 1);
  let j: { roofs?: unknown; roof_windows?: unknown; summary?: string[] };
  try {
    j = JSON.parse(body);
  } catch {
    return stdout;
  }
  if (j.roofs === undefined && j.roof_windows === undefined) return stdout;
  delete j.roofs;
  delete j.roof_windows;
  const summary = j.summary ?? [];
  const at = summary.findIndex((l) => /^Roofs on other storeys \(\d+\):$/.test(l));
  if (at >= 0) summary.splice(at, 1 + Number(/\d+/.exec(summary[at]!)![0]));
  return `${exit}${JSON.stringify(j, null, 2)}\n`;
}

/**
 * `impact --json` less RM9.504's additive `other_storeys`, as it printed before it: the key (present
 * only with an entry), and the summary's `Changed`, `Held` and `Unknown dependencies` sections that
 * name a level. The lowest storey's own rows and sections are not touched. A report that is not JSON or
 * has no such key comes back byte for byte.
 */
export function withoutImpactStoreys(stdout: string): string {
  const nl = stdout.indexOf("\n");
  let j: { other_storeys?: unknown; summary?: string[] };
  try {
    j = JSON.parse(stdout.slice(nl + 1));
  } catch {
    return stdout;
  }
  if (j.other_storeys === undefined) return stdout;
  delete j.other_storeys;
  let skip = false;
  j.summary = (j.summary ?? []).filter((l) => {
    if (!l.startsWith("  ")) skip = /^(Changed|Held|Unknown dependencies) on level -?\d+ \(\d+\):/.test(l);
    return !skip;
  });
  return `${stdout.slice(0, nl + 1)}${JSON.stringify(j, null, 2)}\n`;
}

type NetArea = { name: string; id: string; net_area_m2: { before: number; after: number; delta: number } };

/**
 * `impact --json` less RM9.712's additive `net_areas`, as it printed before it: the key, here and on each
 * `other_storeys` entry, and the summary section that states exactly those rows. The section is rebuilt
 * from the key and removed only where every line is the same, and a key with any other field stays: what
 * the addition does not account for still moves the digest. Runs before {@link withoutImpactStoreys},
 * which drops the storeys that say which sections theirs are. A report that is not JSON or has no such
 * key comes back byte for byte.
 */
export function withoutImpactNetAreas(stdout: string): string {
  const nl = stdout.indexOf("\n");
  type Storey = { level?: number; net_areas?: NetArea[] };
  let j: Storey & { other_storeys?: Storey[]; summary?: string[] };
  try {
    j = JSON.parse(stdout.slice(nl + 1));
  } catch {
    return stdout;
  }
  let removed = false;
  for (const storey of [j, ...(j.other_storeys ?? [])]) {
    const rows = storey.net_areas;
    if (!rows) continue;
    const plain = rows.map(({ name, id, net_area_m2: { before, after, delta } }) => ({
      name,
      id,
      net_area_m2: { before, after, delta },
    }));
    if (JSON.stringify(plain) !== JSON.stringify(rows)) continue;
    const lines = [
      `Net area changed${storey === j ? "" : ` on level ${storey.level}`}, outline the same (${rows.length}):`,
      ...rows.map(({ name, net_area_m2: { before, after, delta } }) => {
        return `  room ${name} ${before} m² → ${after} m² (${delta > 0 ? "+" : ""}${delta} m²)`;
      }),
    ];
    const at = (j.summary ?? []).indexOf(lines[0]!);
    if (at < 0 || lines.some((l, i) => j.summary![at + i] !== l)) continue;
    // A line more in the section would pass to the one before it, which may be left out whole.
    if (j.summary![at + lines.length]?.startsWith("  ")) continue;
    j.summary!.splice(at, lines.length);
    delete storey.net_areas;
    removed = true;
  }
  return removed ? `${stdout.slice(0, nl + 1)}${JSON.stringify(j, null, 2)}\n` : stdout;
}

/** {@link withoutCoverage} (RM9.381) on `impact --json`'s output; not JSON comes back as it is. */
function withoutImpactCoverage(stdout: string): string {
  const nl = stdout.indexOf("\n");
  try {
    const j = JSON.parse(stdout.slice(nl + 1)) as { summary?: string[] };
    return "coverage" in j ? `${stdout.slice(0, nl + 1)}${JSON.stringify(withoutCoverage(j), null, 2)}\n` : stdout;
  } catch {
    return stdout;
  }
}

/** Only a refused `impact --json` gained a top-level `error_kind` in RM9.197. Keep the exit line. */
function withoutErrorKind(stdout: string): string {
  const nl = stdout.indexOf("\n");
  try {
    const j = JSON.parse(stdout.slice(nl + 1)) as { ok?: boolean; error_kind?: string };
    if (j.ok !== false || !("error_kind" in j)) return stdout;
    delete j.error_kind;
    return `${stdout.slice(0, nl + 1)}${JSON.stringify(j, null, 2)}\n`;
  } catch {
    return stdout;
  }
}

/** `impact`'s output less every fact added since the baseline. */
export function impactWithoutAdditions(stdout: string): string {
  const report = withoutImpactNetAreas(withoutImpactCoverage(withoutErrorKind(stdout)));
  return withoutImpactRoofs(withoutImpactAreas(withoutContactHeld(withoutImpactStoreys(report))));
}

/** What `impact` prints for `argv`, its exit code on the first line. */
export const impactOutput = (argv: string[]): string => runCli(cmdImpact, argv);

const impactPayload = (argv: string[]): string => impactWithoutAdditions(impactOutput(argv));

/** The weak law's payload for one file (see the header). */
export function keepWeakLawPayload(file: string): string {
  const src = readFileSync(file, "utf8");
  const world = worldFor(file);
  const bump = firstLetBump(src);
  return [
    allStoreysDiagnosticsPayload(API, src, { world }),
    JSON.stringify(withoutContacts(describe(src, { world, facts: ["depends"] }))),
    runCli(cmdValidate, [file, "--json"], true),
    impactPayload([file, "--json", "--against", file]),
    bump !== undefined ? impactPayload([file, "--json", "--set", bump]) : "",
  ].join(" ");
}

/** SHA-256 of {@link keepWeakLawPayload}. */
export function keepWeakLawDigest(file: string): string {
  return sha256(keepWeakLawPayload(file));
}

/** The evaluation steps one file's whole resolution spends (every storey). */
export function keepWeakLawSteps(file: string): number {
  const src = readFileSync(file, "utf8");
  const world = worldFor(file);
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const linked = link(ast, world, BUILTIN_REGISTRY);
  return evaluationSteps(resolveAll(linked.plan, BUILTIN_REGISTRY, world));
}
