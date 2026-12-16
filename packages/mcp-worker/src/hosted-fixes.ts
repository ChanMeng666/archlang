/**
 * The hosted server's wording of the catalogue fixes that direct a shell.
 *
 * The catalogue's `E_INPUT_TOO_LARGE` and `E_RATE_LIMITED` fixes name `npx` commands: right for
 * `archlang explain` and every CLI diagnostic, wrong for a caller of the hosted server, who has
 * no shell to run them in. Those two codes are the only ones the hosted server raises itself, and
 * `explain` there reads the same catalogue. The catalogue and the CLI keep their own bytes; the
 * hosted surface maps them through this table. The stdio server keeps the catalogue's wording: it
 * runs on a machine that has a shell.
 *
 * `cli` is the catalogue's fix, exactly. A fix edited in the catalogue no longer matches: the
 * mapping then returns the catalogue's own text (a refusal never throws), and a test and the
 * context generator (`scripts/gen-llms-full.ts`, which serves this table's wording as
 * `archlang://context`) fail until the row is re-worded.
 */

export const HOSTED_REFUSAL_FIXES: Readonly<Record<string, { cli: string; hosted: string }>> = {
  E_INPUT_TOO_LARGE: {
    cli: "Compile it locally, where there is no cap: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`. Or send a smaller plan.",
    hosted: "Compile it where there is no cap, with the CLI or the stdio MCP server, or send a smaller plan.",
  },
  E_RATE_LIMITED: {
    cli: "Wait a minute and retry, or compile locally, where there is no limit: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`.",
    hosted: "Wait a minute and retry, or compile where there is no limit, with the CLI or the stdio MCP server.",
  },
};

/** `fix` as the hosted server states it for `code`; the catalogue's own when it moved from the table's `cli`. */
export function hostedFix(code: string | undefined, fix: string): string {
  const row = code !== undefined && Object.hasOwn(HOSTED_REFUSAL_FIXES, code) ? HOSTED_REFUSAL_FIXES[code] : undefined;
  if (!row) return fix;
  return row.cli === fix ? row.hosted : fix;
}

/** A diagnostic's JSON with its `fix` (when it has one) worded for the hosted server. Returns the input when nothing changes. */
export function hostedDiagnostic<T extends { code?: string; fix?: string }>(d: T): T {
  if (d.fix === undefined) return d;
  const fix = hostedFix(d.code, d.fix);
  return fix === d.fix ? d : { ...d, fix };
}

/** An `explain` catalogue entry with its `fix` worded for the hosted server. Returns the input when nothing changes. */
export function hostedEntry<T extends { code?: string; fix?: string }>(entry: T): T {
  return hostedDiagnostic(entry);
}
