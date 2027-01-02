/**
 * The two-way check between the numbered limits of `docs/passed-check.md` and the plans under `test/claims/`
 * (card AF121). `l4.arch` shows limit `L4`. Its first line is `# ` and the limit's sentence, word for word. Its
 * second line is `# expect: ` and one or more of these, separated by `; `:
 *
 *   ran <family>                     the rule family's coverage on the plan, or `partial` or `skipped` where such a
 *                                    plan gets that by design
 *   <CODE> on <id>                   the code is reported on the line that declares `id=<id>`
 *   <CODE> on <id> under <profile>   the same, under that lint profile
 *   describe <path> = <json>         the fact at that dotted path has that value
 *
 * The codes are the whole report: under the default rules, and under each profile the line names, the plan's
 * warnings are the ones written there and no others. So a new check that reaches a limit's plan shows up here.
 */
import { compile, describe, lint, lintWithCoverage, type LintOptions } from "../../src/index.js";
import { LINT_RULES } from "../../src/lint.js";

/** The limits on the page, by number. A number used twice is an error of the page. */
export function pageLimits(page: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of page.split("\n")) {
    const m = /^- \*\*(L\d+)\*\* (.+)$/.exec(line);
    if (!m) continue;
    if (out.has(m[1]!)) throw new Error(`${m[1]} stands on the page twice`);
    out.set(m[1]!, m[2]!);
  }
  return out;
}

const CODE = /^([EW]_[A-Z_]+) on (\w+)(?: under ([a-z-]+))?$/;
const DEFAULT = "the default rules";

/** Every warning of the plan under `profile`, as `<CODE> on <id>` (or the line, where it has no id), sorted. */
function report(source: string, profile: string): string[] {
  const opts = profile === DEFAULT ? {} : { profile: profile as LintOptions["profile"] };
  return [...compile(source).diagnostics, ...lint(source, opts)]
    .map((d) => {
      const at = d.span?.start ?? 0;
      const line = source.slice(source.lastIndexOf("\n", at - 1) + 1).split("\n")[0]!;
      return `${d.code} on ${/\bid=(\w+)/.exec(line)?.[1] ?? `"${line.trim()}"`}`;
    })
    .sort();
}

/** What of `a` is not in `b`, each copy counted. */
const without = (a: readonly string[], b: readonly string[]): string[] => {
  const left = [...b];
  return a.filter((x) => {
    const i = left.indexOf(x);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
};

/** What does not hold of a plan's expectation. */
function unmet(clauses: readonly string[], source: string): string[] {
  const out: string[] = [];
  const named = new Map<string, string[]>([[DEFAULT, []]]);
  for (const clause of clauses) {
    const code = CODE.exec(clause);
    const family = /^(ran|partial|skipped) ([a-z]+)$/.exec(clause);
    const fact = /^describe ([\w.]+) = (.+)$/.exec(clause);
    if (code) {
      const profile = code[3] ?? DEFAULT;
      named.set(profile, [...(named.get(profile) ?? []), `${code[1]} on ${code[2]}`]);
    } else if (family) {
      const got = lintWithCoverage(source).coverage?.families.find((f) => f.family === family[2])?.status;
      if (!LINT_RULES.some((r) => r.family === family[2])) out.push(`no rule family is called ${family[2]}`);
      else if (got !== family[1]) out.push(`the ${family[2]} family's coverage is ${got}, not ${family[1]}`);
    } else if (fact) {
      const at = fact[1]!
        .split(".")
        .reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], describe(source));
      if (JSON.stringify(at) !== fact[2]) out.push(`${fact[1]} is ${JSON.stringify(at)}, not ${fact[2]}`);
    } else out.push(`"${clause}" is not an expectation this test reads`);
  }
  for (const [profile, want] of named) {
    const got = report(source, profile);
    for (const extra of without(got, want)) out.push(`${extra} is now reported under ${profile}`);
    for (const lost of without(want, got)) out.push(`${lost} is not reported under ${profile}`);
  }
  return out;
}

/**
 * What is wrong with the numbers: every one from L1 to L`issued` is on the page or in `retired`, never both, and
 * none above it is in use. So a limit taken off the page leaves its number behind, and the number is not reused.
 */
export function numberProblems(
  limits: ReadonlyMap<string, string>,
  issued: number,
  retired: Readonly<Record<string, string>>,
): string[] {
  const out: string[] = [];
  const numbers = Array.from({ length: issued }, (_, i) => `L${i + 1}`);
  for (const id of numbers) {
    if (limits.has(id) && id in retired)
      out.push(`${id}: retired (${retired[id]}), so give the new limit L${issued + 1}`);
    if (!limits.has(id) && !(id in retired))
      out.push(`${id}: gone from the page, so add it to RETIRED with the reason`);
  }
  for (const id of [...limits.keys(), ...Object.keys(retired)])
    if (!numbers.includes(id)) out.push(`${id}: a new number, so raise ISSUED to the highest one given out`);
  return out;
}

/**
 * Everything wrong between the page's `limits`, the `cases` (number to source) and the `exempt` table (number to
 * the reason no plan can show the limit).
 */
export function claimProblems(
  limits: ReadonlyMap<string, string>,
  cases: ReadonlyMap<string, string>,
  exempt: Readonly<Record<string, string>>,
): string[] {
  const out: string[] = [];
  for (const id of limits.keys()) {
    if (!cases.has(id) && !(id in exempt))
      out.push(
        `${id}: the page states it, but there is no test/claims/${id.toLowerCase()}.arch and no reason in the exempt table`,
      );
    if (cases.has(id) && id in exempt) out.push(`${id}: it has a plan, so take it off the exempt table`);
  }
  for (const id of Object.keys(exempt)) if (!limits.has(id)) out.push(`${id}: exempt, but not on the page`);
  for (const [id, source] of cases) {
    const file = `test/claims/${id.toLowerCase()}.arch`;
    const [first = "", second = ""] = source.split("\n");
    const sentence = limits.get(id);
    if (sentence === undefined) {
      out.push(`${id}: ${file} shows a limit that is not on the page`);
      continue;
    }
    if (first !== `# ${sentence}`) {
      out.push(`${id}: the first line of ${file} is not the page's sentence, word for word`);
      continue;
    }
    if (!second.startsWith("# expect: ")) {
      out.push(`${id}: the second line of ${file} is not \`# expect: …\``);
      continue;
    }
    const errors = compile(source).errors;
    if (errors.length) {
      out.push(`${id}: ${file} does not compile: ${errors[0]!.message}`);
      continue;
    }
    for (const why of unmet(second.slice("# expect: ".length).split("; "), source))
      out.push(
        `${id}: ${why}. If ArchLang now checks what the sentence says it does not, the limit is gone: delete ${file} ` +
          `and the ${id} line of scripts/templates/passed-check.md together, run \`npm run gen:passed-check\`, and add ` +
          `${id} to RETIRED in test/claims.test.ts. If the sentence is still true, change the plan or its second line`,
      );
  }
  return out;
}
