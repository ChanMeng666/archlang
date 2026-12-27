/**
 * The hosted server's wording of the catalogue fixes that direct a shell.
 *
 * Both the Worker's own refusals and the CLI-only fixes returned by `explain` need
 * wording a caller without a shell can use. The CLI and stdio keep the catalogue's bytes.
 *
 * `cli` is the catalogue's fix, exactly. A fix edited in the catalogue no longer matches: the
 * mapping then returns the catalogue's own text (a refusal never throws), and a test and the
 * context generator (`scripts/gen-llms-full.ts`, which serves this table's wording as
 * `archlang://context`) fail until the row is re-worded.
 */

export const HOSTED_REFUSAL_FIXES: Readonly<Record<string, { cli: string; hosted: string }>> = {
  E_INPUT_TOO_LARGE: {
    cli: "For `link`, shorten the UTF-8 source to 1 MiB or less before compression. To compile locally without a source byte limit, run `npx -y @chanmeng666/archlang compile plan.arch`. The stdio MCP server `npx -y @chanmeng666/archlang-mcp` accepts up to 4 MiB for `compile`.",
    hosted:
      "Shorten the source. CLI `compile` has no source byte limit. Stdio MCP `compile` accepts up to 4 MiB. CLI and stdio `link` accept up to 1 MiB of uncompressed UTF-8.",
  },
  E_RATE_LIMITED: {
    cli: "Wait a minute and retry, or compile locally, where there is no limit: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`.",
    hosted: "Wait a minute and retry, or compile where there is no limit, with the CLI or the stdio MCP server.",
  },
  E_PNG_DEPENDENCY: {
    cli: "For PDF run `npm install pdfkit`. For PNG run `npm install @resvg/resvg-js`. Or re-run with `--install` to fetch the required package automatically, or render to SVG/DXF (zero-dependency).",
    hosted: 'Call `compile` with `format` "svg". The hosted server has no PNG renderer.',
  },
  W_CJK_FONT_MISSING: {
    cli: "Install the font package (`npm install @chanmeng666/archlang-font-cjk`), or render to SVG, which uses the viewer's fonts.",
    hosted: 'Call `compile` with `format` "svg" to use the viewer’s fonts for CJK labels.',
  },
  E_IMPORT_OUTSIDE_ROOT: {
    cli: "Run `archlang` from a directory that contains both the plan and the library, or pass `--import-root <dir>` naming a directory that contains them.",
    hosted:
      "Only the command line raises this. Hosted tools read no files. Include the definitions in `source` to avoid `E_IMPORT_NOT_FOUND`.",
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
