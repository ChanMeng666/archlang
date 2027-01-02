/**
 * The two-way check between the numbered limits of `docs/passed-check.md` and the plans under `test/claims/`
 * (card AF121). `l4.arch` shows limit `L4`. Its first line is `# ` and the limit's sentence, word for word. Its
 * second line is `# expect: ` and one or more of these, separated by `; `:
 *
 *   silent <family>              no code of that rule family is reported, and its coverage is `ran`
 *   silent <family> <status>     the same, where the family is `partial` or `skipped` on such a plan by design
 *   <CODE>                       lint reports the code
 *   <CODE> only on <id>          lint reports the code once, on the line that declares that element
 *   <CODE> under <profile>       lint reports the code under that profile
 *   describe <path> = <json>     the fact at that dotted path has that value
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

/** Why one clause of a plan's expectation does not hold, or `undefined` when it does. */
function unmet(clause: string, source: string): string | undefined {
  const silent = /^silent ([a-z]+)(?: (partial|skipped))?$/.exec(clause);
  if (silent) {
    const [, family, status = "ran"] = silent;
    const codes = new Set<string>(LINT_RULES.filter((r) => r.family === family).flatMap((r) => [...r.codes]));
    if (codes.size === 0) return `no rule family is called ${family}`;
    const { diagnostics, coverage } = lintWithCoverage(source);
    const raised = diagnostics.map((d) => d.code ?? "").filter((c) => codes.has(c));
    if (raised.length) return `the ${family} family now reports ${raised.join(", ")}`;
    const got = coverage?.families.find((f) => f.family === family)?.status;
    return got === status ? undefined : `the ${family} family's coverage is ${got}, not ${status}`;
  }
  const code = /^([EW]_[A-Z_]+)(?: under ([a-z-]+))?$/.exec(clause);
  if (code) {
    const profile = code[2] as LintOptions["profile"];
    const raised = lint(source, profile ? { profile } : {}).map((d) => d.code);
    return raised.includes(code[1]) ? undefined : `${clause} is not reported`;
  }
  const only = /^([EW]_[A-Z_]+) only on (\w+)$/.exec(clause);
  if (only) {
    const at = lint(source)
      .filter((d) => d.code === only[1])
      .map((d) =>
        source
          .slice(source.lastIndexOf("\n", d.span!.start) + 1)
          .split("\n")[0]!
          .trim(),
      );
    return at.length === 1 && at[0]!.includes(`id=${only[2]} `)
      ? undefined
      : `${only[1]} is reported ${at.length} times, not once on ${only[2]}`;
  }
  const fact = /^describe ([\w.]+) = (.+)$/.exec(clause);
  if (fact) {
    const at = fact[1]!
      .split(".")
      .reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], describe(source));
    return JSON.stringify(at) === fact[2] ? undefined : `${fact[1]} is ${JSON.stringify(at)}, not ${fact[2]}`;
  }
  return `"${clause}" is not an expectation this test reads`;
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
    for (const clause of second.slice("# expect: ".length).split("; ")) {
      const why = unmet(clause, source);
      if (why)
        out.push(
          `${id}: ${why}. If ArchLang now checks this, the limit is gone: delete ${file} and the ${id} line of ` +
            "scripts/templates/passed-check.md together, run `npm run gen:passed-check`, and do not use the number again",
        );
    }
  }
  return out;
}
