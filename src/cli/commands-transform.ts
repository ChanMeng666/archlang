/**
 * `transform <file.arch> --scale <k>`: scale a whole plan in one command (card RM9.7).
 * The rewrite is `scaleSource` (`./transform.ts`); this command reads the file under `--expected-hash`,
 * compiles both texts, compares them as `impact()` does and writes the result the way `fix` and `finish`
 * do: in place by default, with a diff on stderr, `--dry-run`, `--backup` and `-o`.
 *
 * It refuses, writing nothing (exit 2), when the plan or the result does not compile, when the result
 * is not the plan times the factor storey by storey (`compareScaled`, `./transform-check.ts`: that
 * check reads the two compiled plans, never which numbers were rewritten), and when a hard `keep`
 * newly fails, including one activated by a branch change. The `impact` report is in every answer that got as far as the
 * comparison, a refusal included.
 */

import { compile, diagnosticToJson, resolvePlan, unifiedDiff } from "../index.js";
import { hardKeepChanges } from "../fix-pass.js";
import { impactOf } from "../impact.js";
import type { ImpactDiagnostic, ImpactReport } from "../index.js";
import {
  type Args,
  type CliIo,
  EXIT,
  emitDiagnosticsHuman,
  emitJson,
  usageErrorFor,
  writeBack,
  writeBackWorld,
} from "./io.js";
import { readGuarded, sha256Hex } from "./source-hash.js";
import { pushAll, spliceAll } from "../many.js";
import { plural } from "./summary.js";
import { parseScale, scaleSource, type TransformDraft } from "./transform.js";
import { type CheckRefusal, type CheckRefusalReason, compareScaled } from "./transform-check.js";

type Refused = "compile-error" | "keep-broken" | CheckRefusalReason;

/** The most rows `broke` and `healed` each list here: a scaled plan parts or meets pairs of elements, and a
 *  row for each pair outgrows the plan. `impact` and `diff` list them all. */
const MAX_DIAGNOSTICS_LISTED = 50;

type Listed = Omit<ImpactReport, "diagnostics"> & {
  diagnostics: ImpactReport["diagnostics"] & { broke_omitted?: number; healed_omitted?: number };
};

/** The report with at most {@link MAX_DIAGNOSTICS_LISTED} rows under `broke` and `healed`, the errors first
 *  and otherwise in the report's own order, and how many more there are. The summary's rows follow: each is
 *  one line under its heading, which keeps the whole count. A list that fits is left as it is. */
function listed(report: ImpactReport): Listed {
  const diagnostics: Listed["diagnostics"] = { ...report.diagnostics };
  const summary = [...report.summary];
  for (const [key, title] of [
    ["broke", "Broke"],
    ["healed", "Healed"],
  ] as const) {
    const all = report.diagnostics[key];
    const more = all.length - MAX_DIAGNOSTICS_LISTED;
    if (more <= 0) continue;
    const at = summary.indexOf(`${title} (${all.length}):`) + 1;
    const rows = all.map((d, i): [ImpactDiagnostic, string] => [d, summary[at + i]!]);
    const first = [
      ...rows.filter(([d]) => d.severity === "error"),
      ...rows.filter(([d]) => d.severity !== "error"),
    ].slice(0, MAX_DIAGNOSTICS_LISTED);
    diagnostics[key] = first.map(([d]) => d);
    diagnostics[`${key}_omitted`] = more;
    spliceAll(summary, at, all.length, [...first.map(([, line]) => line), `  and ${more} more`]);
  }
  return { ...report, diagnostics, summary };
}

/** `transform <file.arch> --scale <k>`: exit 0 with the scaled source, 2 on a refusal, 3 on bad usage, 4 on a changed file. */
export function cmdTransform(args: Args, io: CliIo): number {
  const usage = (message: string): number => usageErrorFor(io, "transform", message);
  const input = args._[0];
  if (!input) return usage("missing input file (use a path or `-` for stdin)");
  if (args._.length > 1) return usage(`transform takes one file, got also "${args._[1]}"`);
  if (args.repeatedFlags) return usage(`${args.repeatedFlags[0]} is given more than once`);
  if (args.factor === undefined || args.factor === "")
    return usage("transform needs --scale <k>, the factor every length is multiplied by (e.g. --scale 0.9)");
  const factor = args.factor;
  const parsedScale = parseScale(factor);
  if ("ok" in parsedScale) return usage(parsedScale.error);

  const read = readGuarded(io, args, "transform", input);
  if ("code" in read) return read.code;
  const { source, hash } = read;
  const k = Number(factor);

  const refuse = (
    reason: Refused | Exclude<ReturnType<typeof scaleSource>, TransformDraft>["reason"],
    error: string,
    more: {
      line?: number;
      report?: Listed;
      lines?: string[];
      where?: { level?: number; id?: string; off_mm?: number };
    } = {},
  ): number => {
    if (args.json)
      emitJson(
        io,
        {
          ok: false,
          wrote: false,
          reason,
          error,
          ...(more.line !== undefined ? { line: more.line } : {}),
          ...more.where,
          scale: factor,
          ...(more.report ? { impact: more.report } : {}),
          source_hash: hash,
        },
        "source",
      );
    else if (!args.quiet) {
      const at = more.line === undefined ? "" : `:${more.line}`;
      io.stderr.write(`${[`✗ ${input}${at} not scaled (${reason}): ${error}`, ...(more.lines ?? [])].join("\n")}\n`);
    }
    return EXIT.USER;
  };

  const world = writeBackWorld(io, args, input, read);
  const before = compile(source, { noCache: true, world }).diagnostics;
  const errors = before.filter((d) => d.severity === "error");
  if (errors.length > 0) {
    if (args.json)
      emitJson(io, {
        ok: false,
        wrote: false,
        reason: "compile-error",
        side: "parent",
        error: "the plan does not compile",
        diagnostics: errors.map((d) => diagnosticToJson(source, d)),
        source_hash: hash,
      });
    else emitDiagnosticsHuman(io, source, errors, args.quiet);
    return EXIT.USER;
  }

  const stop = world.checkImports();
  if (stop !== undefined) return stop;
  const draft = scaleSource(source, factor);
  if (!draft.ok) return refuse(draft.reason, draft.error, draft.line !== undefined ? { line: draft.line } : {});

  // The two plans, storey by storey: whatever was rewritten, the drawing is the old one times the factor or nothing
  // is written. Once it says so, every element of the report is the one of its own place in the plan (RM9.897).
  const compared = compareScaled(source, draft.source, k, { world });
  const full = impactOf(source, draft.source, { world, numbersOnly: compared.ok });
  const broke = full.diagnostics.broke;
  const report = listed(full);
  const summary = report.summary.map((line) => `  ${line}`);
  const newErrors = broke.filter((d) => d.severity === "error");
  if (!report.ok || newErrors.length > 0)
    return refuse(
      "compile-error",
      `the scaled plan does not compile (${plural(newErrors.length, "error")}): a size that stays no longer fits where the plan shrank or grew`,
      {
        report,
        lines: [
          ...newErrors.slice(0, MAX_DIAGNOSTICS_LISTED).map((d) => `  ${d.code}: ${d.message}`),
          ...(newErrors.length > MAX_DIAGNOSTICS_LISTED
            ? [`  and ${newErrors.length - MAX_DIAGNOSTICS_LISTED} more`]
            : []),
        ],
      },
    );
  if (!compared.ok) {
    const { reason, error, ok: _ok, ...where } = compared as CheckRefusal;
    return refuse(reason, error, { report, where });
  }
  const notCompared = compared.not_compared;
  // A changed residual can put an old failure in broke, and added includes
  // both successes and failures. Read the verdicts, never guess from the sign.
  const brokenKeeps =
    report.keeps?.broke.length || report.keeps?.added.length
      ? hardKeepChanges(before, resolvePlan(draft.source, { world }).diagnostics, source, []).broken
      : 0;
  if (brokenKeeps > 0)
    return refuse(
      "keep-broken",
      `${plural(brokenKeeps, "hard `keep`")} would break: a \`keep\`'s numbers are never rewritten, so change the keep or the factor`,
      { report, lines: summary },
    );

  const target = args.o ?? (input === "-" ? "-" : input);
  const changed = draft.source !== source;
  const wrote = changed && !args.dryRun && !(target === "-" && args.json);
  const diff = changed
    ? unifiedDiff(
        source,
        draft.source,
        `a/${input === "-" ? "stdin" : input}`,
        `b/${target === "-" ? "stdout" : target}`,
      )
    : "";
  let backup: string | undefined;
  if (wrote && target !== "-") {
    const w = writeBack({ io, args, read, target, bytes: draft.source, backup: args.backup });
    if ("code" in w) return w.code;
    backup = w.backup;
  }
  const warnings = broke.filter((d) => d.severity !== "error");
  if (args.json) {
    const { ok, source: text, ...rest } = draft;
    emitJson(io, {
      ok,
      changed,
      wrote,
      target,
      ...(backup ? { backup } : {}),
      scale: factor,
      ...rest,
      geometry: {
        storeys: compared.storeys,
        compared: compared.compared,
        max_error_mm: compared.max_error_mm,
        tolerance_mm: compared.tolerance_mm,
        off_grid_tolerance_mm: compared.off_grid_tolerance_mm,
        wider: compared.wider,
        not_compared: notCompared,
      },
      impact: report,
      ...(diff ? { diff } : {}),
      source: text,
      source_hash: hash,
      ...(wrote && target !== "-" ? { written_hash: sha256Hex(text) } : {}),
      output_hash: sha256Hex(text),
    });
    return EXIT.OK;
  }
  if (target === "-" && !args.dryRun) io.stdout.write(draft.source);
  const { numbers, lets } = draft;
  const head =
    `${warnings.length === 0 ? "✓" : "⚠"} ${input} × ${factor}: ${plural(numbers.scaled, "number")} rewritten, ` +
    `${numbers.fixed} left as written` +
    (numbers.kept > 0 ? `, ${numbers.kept} kept` : "") +
    (warnings.length > 0 ? `; ${plural(warnings.length, "new warning")}` : "");
  if (args.quiet) {
    if (warnings.length > 0) io.stderr.write(`${head}\n`);
    return EXIT.OK;
  }
  if (diff) io.stderr.write(diff);
  const lines = [head];
  lines.push(
    `  compared with the plan: ${plural(compared.compared, "element")} on ${plural(compared.storeys, "storey")}, every coordinate${compared.wider.length > 0 ? " but those below" : ""} within ${compared.max_error_mm} mm of the old one × ${factor} (allowed: ${compared.tolerance_mm} mm${compared.off_grid_tolerance_mm === compared.tolerance_mm ? "" : `, ${compared.off_grid_tolerance_mm} mm for a thing written off the grid`})`,
  );
  for (const n of compared.wider)
    lines.push(
      `  farther off: ${n.what} (${n.count}), up to ${n.max_error_mm} mm (allowed: ${n.tolerance_mm} mm): ${n.why}`,
    );
  for (const n of notCompared) lines.push(`  not compared: ${n.what} (${n.count}): ${n.why}`);
  if (draft.unchecked.length > 0)
    lines.push(
      `  ${plural(draft.unchecked.length, "number")} rewritten where nothing is compiled (a component never placed, a branch never taken), so compared with nothing: line ${[...new Set(draft.unchecked.map((u) => u.line))].join(", ")}`,
    );
  if (numbers.rounded > 0)
    lines.push(
      `  ${plural(numbers.rounded, "number")} rounded, each to the fineness it was written with (${numbers.grid_mm > 0 ? `the ${numbers.grid_mm} mm grid, ` : ""}a whole mm, or its decimals)`,
    );
  if (draft.texts.length > 0)
    lines.push(
      `  ${plural(draft.texts.length, "text")} with a number left as written: ${draft.texts
        .slice(0, 5)
        .map((t) => `line ${t.line} ${t.text}`)
        .join(", ")}${draft.texts.length > 5 ? ", …" : ""}`,
    );
  for (const [said, names] of [
    ["scaled where written", lets.scaled],
    ["left as written (a size that stays)", lets.fixed],
    ["read by nothing that scales or stays", lets.unread],
    ["following the scale with no number rewritten in its declaration", lets.follows],
  ] as const)
    if (names.length > 0) lines.push(`  let ${said}: ${names.join(", ")}`);
  pushAll(lines, summary);
  if (backup) lines.push(`  backup: ${backup}`);
  if (!changed) lines.push("  (no changes)");
  else if (args.dryRun) lines.push("  (dry run — nothing written)");
  else if (target !== "-") lines.push(`  written: ${target}`);
  lines.push(`  sha256 of the new source: ${sha256Hex(draft.source)}`);
  io.stderr.write(`${lines.join("\n")}\n`);
  return EXIT.OK;
}
