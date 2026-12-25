/**
 * `transform <file.arch> --scale <k> [--keep <id,…>]`: scale a whole plan in one command (card RM9.7).
 * The rewrite is `scaleSource` (`./transform.ts`); this command reads the file under `--expected-hash`,
 * compiles both texts, compares them with `impact()` and writes the result the way `fix` and `finish`
 * do: in place by default, with a diff on stderr, `--dry-run`, `--backup` and `-o`.
 *
 * It refuses, writing nothing (exit 2), when the plan or the result does not compile, when the result
 * is not the plan times the factor storey by storey (`compareScaled`, `./transform-check.ts`: that
 * check reads the two compiled plans, never which numbers were rewritten), when a `--keep` changes, and
 * when a hard `keep` that held is broken. The `impact` report is in every answer that got as far as the
 * comparison, a refusal included.
 */

import { compile, diagnosticToJson, impact, parseLockList, unifiedDiff } from "../index.js";
import type { ImpactReport } from "../index.js";
import {
  type Args,
  baseDirOf,
  type CliIo,
  EXIT,
  emitDiagnosticsHuman,
  emitJson,
  makeNodeWorld,
  usageErrorFor,
  writeBack,
} from "./io.js";
import { readGuarded, sha256Hex } from "./source-hash.js";
import { pushAll } from "../many.js";
import { plural } from "./summary.js";
import { parseScale, scaleSource, type TransformDraft } from "./transform.js";
import { type CheckRefusal, type CheckRefusalReason, compareScaled } from "./transform-check.js";

type Refused = "invalid-text" | "compile-error" | "keep-broken" | CheckRefusalReason;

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
  const keep = Object.hasOwn(args, "keep") ? parseLockList(args.keep ?? "") : [];
  if (Object.hasOwn(args, "keep") && keep.length === 0)
    return usage(
      "--keep takes ids separated by commas: a top-level `let` or a written `id=` (e.g. --keep CORRIDOR,bath)",
    );

  const read = readGuarded(io, args, "transform", input);
  if ("code" in read) return read.code;
  const { source, hash } = read;
  const k = Number(factor);

  const refuse = (
    reason: Refused | Exclude<ReturnType<typeof scaleSource>, TransformDraft>["reason"],
    error: string,
    more: {
      line?: number;
      report?: ImpactReport;
      lines?: string[];
      kind?: "source" | "arguments";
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
          keep,
          ...(more.report ? { impact: more.report } : {}),
          source_hash: hash,
        },
        more.kind ?? "source",
      );
    else if (!args.quiet) {
      const at = more.line === undefined ? "" : `:${more.line}`;
      io.stderr.write(`${[`✗ ${input}${at} not scaled (${reason}): ${error}`, ...(more.lines ?? [])].join("\n")}\n`);
    }
    return EXIT.USER;
  };

  if (sha256Hex(source) !== hash)
    return refuse("invalid-text", "the text is not valid UTF-8, so its numbers could not be rewritten");
  const world = makeNodeWorld(baseDirOf(io, input));
  const errors = compile(source, { noCache: true, world }).diagnostics.filter((d) => d.severity === "error");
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

  const draft = scaleSource(source, factor, keep);
  if (!draft.ok)
    return refuse(draft.reason, draft.error, {
      ...(draft.line !== undefined ? { line: draft.line } : {}),
      kind: draft.reason.startsWith("keep") ? "arguments" : "source",
    });

  const report = impact(source, draft.source, { world });
  const summary = report.summary.map((line) => `  ${line}`);
  const broke = report.diagnostics.broke;
  const newErrors = broke.filter((d) => d.severity === "error");
  if (!report.ok || newErrors.length > 0)
    return refuse(
      "compile-error",
      `the scaled plan does not compile (${plural(newErrors.length, "error")}): a size that stays no longer fits where the plan shrank or grew`,
      { report, lines: newErrors.map((d) => `  ${d.code}: ${d.message}`) },
    );
  // The two plans, storey by storey: whatever was rewritten, the drawing is the old one times the factor or nothing is written.
  // With --keep, what is compared is the plan scaled whole: every number this result rewrites, that one
  // rewrites the same way, and what it leaves is what --keep names.
  let whole = draft.source;
  if (keep.length > 0) {
    const all = scaleSource(source, factor, []);
    const same = (c: { line: number; col: number; to: string }): string => `${c.line}:${c.col}:${c.to}`;
    const rewritten = new Set(all.ok ? all.changes.map(same) : []);
    if (!all.ok || draft.changes.some((c) => !rewritten.has(same(c))))
      return refuse(
        "comparison-failed",
        `with --keep, the plan scaled whole is what is compared with the plan, and ${all.ok ? "it does not rewrite the same numbers" : `it cannot be made (${all.error})`}`,
        { report },
      );
    whole = all.source;
  }
  const compared = compareScaled(source, whole, k, { world });
  // What is written is what is compared: with --keep that is this text, in which the kept values stay.
  const written =
    compared.ok && keep.length > 0
      ? compareScaled(source, draft.source, k, { world, keepIds: draft.kept_elements, keepLets: draft.lets.kept })
      : compared;
  if (!compared.ok || !written.ok) {
    const { reason, error, ok: _ok, ...where } = (compared.ok ? written : compared) as CheckRefusal;
    return refuse(
      reason,
      keep.length > 0 && !compared.ok
        ? `with --keep, the plan scaled whole is compared with the plan first, and it is refused: ${error}`
        : error,
      { report, where, kind: reason.startsWith("keep") ? "arguments" : "source" },
    );
  }
  const notCompared = [...compared.not_compared];
  for (const n of written.not_compared) if (!notCompared.some((m) => m.what === n.what)) notCompared.push(n);
  const brokenKeeps = (report.keeps?.broke ?? []).filter((keepRow) => keepRow.grade === "hard");
  if (brokenKeeps.length > 0)
    return refuse(
      "keep-broken",
      `${plural(brokenKeeps.length, "hard `keep`")} would break: a \`keep\`'s numbers are never rewritten, so change the keep or the factor`,
      { report, lines: summary },
    );

  const target = args.o ?? (input === "-" ? "-" : input);
  const changed = draft.source !== source;
  const wrote = changed && !args.dryRun;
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
    const { ok, source: text, kept_elements: _kept, ...rest } = draft;
    emitJson(io, {
      ok,
      changed,
      wrote,
      target,
      ...(backup ? { backup } : {}),
      scale: factor,
      keep,
      ...rest,
      geometry: {
        storeys: compared.storeys,
        compared: compared.compared,
        max_error_mm: compared.max_error_mm,
        tolerance_mm: compared.tolerance_mm,
        off_grid_tolerance_mm: compared.off_grid_tolerance_mm,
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
    `  compared with the plan: ${plural(compared.compared, "element")} on ${plural(compared.storeys, "storey")}${keep.length > 0 ? ", scaled whole" : ""}, every coordinate within ${compared.max_error_mm} mm of the old one × ${factor} (allowed: ${compared.tolerance_mm} mm${compared.off_grid_tolerance_mm === compared.tolerance_mm ? "" : `, ${compared.off_grid_tolerance_mm} mm for a thing written off the grid`})`,
  );
  if (keep.length > 0)
    lines.push(
      "  the text written, with what --keep names left as it was: sizes that stay, texts, kept values, shared edges and overlaps compared",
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
    ["kept by --keep", lets.kept],
    ["read by nothing that scales or stays", lets.unread],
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
