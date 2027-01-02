/**
 * The authoring/transform commands — `ast`, `complete`, `fmt`, `repair`, `fix`,
 * `finish`, `suggest`. They parse/format/correct source (the syntactic `fix` and the geometric
 * `repair` are a hard boundary; see ADR 0006/0011). Split out of the former
 * monolithic `src/cli.ts` (mechanical; behavior unchanged).
 */

import { resolvePlan } from "../resolve-full.js";
import { resolve as resolvePath } from "node:path";
import {
  compile,
  lint,
  repair,
  finish,
  FINISH_STAGES,
  FINISH_STAGES_AVAILABLE,
  applyFixes,
  explainUnfixed,
  fixPassRejection,
  rankFixes,
  rerollChecked,
  astToJson,
  completion,
  refactor,
  diagnosticToJson,
  LINT_PROFILE_NAMES,
  unifiedDiff,
} from "../index.js";
import type { Diagnostic, FinishStage, FixSuggestion } from "../index.js";
// `arch ast` parses without resolving/rendering; parse() is not on the public
// surface, so the CLI reaches for it directly (as it does resolvePlan).
import { suggestResolved } from "../suggest.js";
import { parse } from "../parser.js";
import { link } from "../import.js";
import { BUILTIN_REGISTRY } from "../registry.js";
// `fmt` needs to know when the formatter refused a source (AF6); `format()` on the public
// surface returns the text alone, so the CLI reaches for the checked form directly.
import { formatChecked } from "../format.js";
import { repairErrors } from "../repair-check.js";
// The W7 `while`→`for` fix is proved OUTSIDE `compile()` (see `src/while-fix.ts`'s
// header): only `arch fix` and the MCP `fix` tool call it.
import { proveWhileFixes } from "../while-fix.js";
import {
  type Args,
  type CliIo,
  EXIT,
  baseDirOf,
  didYouMean,
  echoList,
  emitDiagnosticsHuman,
  emitJson,
  hasErrors,
  makeNodeWorld,
  writeBack,
  writeBackWorld,
  usageError,
  usageErrorFor,
  withSource,
} from "./io.js";
import { parseFixRefactor, relativeRoom, roomDiff } from "./refactor-room.js";
import { closest } from "../expr.js";
import { type GuardedSource, invalidText, readGuarded, sha256Hex, withGuardedSource } from "./source-hash.js";

/** A preview can contain decoder substitutions. Its source hash still identifies the original bytes. */
function sourceRevision(read: GuardedSource) {
  return read.lossless ? { source_hash: read.hash } : { source_hash: read.hash, lossless: false };
}

/** Keep stdout usable as source, including when a failed edit echoes its input. */
function writeSourceStdout(io: CliIo, args: Args, read: GuardedSource, text: string): void {
  if (!read.lossless && !args.quiet)
    io.stderr.write("⚠ Invalid UTF-8 in input. Source on stdout may contain replacement characters (U+FFFD).\n");
  io.stdout.write(text);
}

// ---------------------------------------------------------------------------
// ast / complete
// ---------------------------------------------------------------------------

/**
 * `ast` — parse only (no resolve/render) and print the span-bearing AST as JSON
 * (`astToJson`: scripting nodes appear as their kind, unexpanded). The parser
 * recovers, so a partial AST is emitted even on error; error diagnostics still
 * force exit 2. Human mode pretty-prints the same JSON (diagnostics → stderr).
 */
export function cmdAst(args: Args, io: CliIo): number {
  return withSource(io, args, (source) => {
    const { plan, diagnostics } = parse(source);
    const ast = plan ? astToJson(plan) : undefined;
    const errored = hasErrors(diagnostics);
    if (args.json) {
      const o: Record<string, unknown> = { ok: !errored };
      if (ast !== undefined) o.ast = ast;
      o.diagnostics = diagnostics.map((d) => diagnosticToJson(source, d));
      emitJson(io, o);
    } else {
      if (diagnostics.length) emitDiagnosticsHuman(io, source, diagnostics, args.quiet);
      if (ast !== undefined) io.stdout.write(JSON.stringify(ast, null, 2) + "\n");
    }
    return errored ? EXIT.USER : EXIT.OK;
  });
}

/**
 * `complete --at <offset>` — the core LSP `completion()` projected as data: the
 * items in scope at that source offset (UTF-16 code units, not bytes). Missing/invalid `--at` is a usage error.
 */
export function cmdComplete(args: Args, io: CliIo): number {
  if (args.at === undefined || !Number.isSafeInteger(args.at) || args.at < 0) {
    return usageError(io, "complete needs --at <offset> (a non-negative integer, in UTF-16 units)");
  }
  const offset = args.at;
  return withSource(io, args, (source) => {
    const items = completion(source, offset);
    if (args.json) {
      emitJson(io, { ok: true, items });
    } else if (!args.quiet) {
      for (const it of items) {
        io.stdout.write(`${it.label}\t${it.kind}${it.detail ? `\t${it.detail}` : ""}\n`);
      }
    }
    return EXIT.OK;
  });
}

// ---------------------------------------------------------------------------
// fmt / repair / fix / suggest
// ---------------------------------------------------------------------------

/**
 * `fmt` — print the canonical formatting, or with `--write` rewrite the input in place.
 * `--expected-hash` guards that rewrite (`src/cli/source-hash.ts`); `--json` reports
 * `source_hash`, and `written_hash` when bytes were written.
 *
 * A source with a parse error is REFUSED, never rewritten (AF6, M.8): the text comes back
 * verbatim and nothing is written, as before, but the refusal is now said — `--json` gives
 * `ok: false`, `parsed: false` and the parse `diagnostics` (every other key kept, so a reader
 * of `source_hash` still gets it), human mode one line on stderr, and the exit is 2, the
 * user-source error every other command exits with.
 */
export function cmdFmt(args: Args, io: CliIo): number {
  return withGuardedSource(io, args, "fmt", (read, input) => {
    const { source } = read;
    const { formatted, parsed, diagnostics, refusal: reason } = formatChecked(source, { preserveLineEndings: true });
    const changed = formatted !== source;
    const refusal = parsed ? {} : { refusal: reason, diagnostics: diagnostics.map((d) => diagnosticToJson(source, d)) };
    // Suppressed by `--quiet`, as `emitDiagnosticsHuman` is; the exit code still says it.
    const note = (): void => {
      if (parsed || args.quiet) return;
      if (reason === "readback") {
        io.stderr.write(`✗ ${input === "-" ? "stdin" : input} not formatted: ${diagnostics[0]!.message}\n`);
        return;
      }
      const n = diagnostics.filter((d) => d.severity === "error").length;
      io.stderr.write(
        `✗ ${input === "-" ? "stdin" : input} not formatted: ${n} parse error${n === 1 ? "" : "s"}, the source is unchanged (\`archlang validate\` lists them)\n`,
      );
    };
    if (args.write && input !== "-") {
      if (changed) {
        const w = writeBack({ io, args, read, target: resolvePath(input), bytes: formatted });
        if ("code" in w) return w.code;
      }
      if (args.json)
        emitJson(io, {
          ok: parsed,
          parsed,
          changed,
          output: resolvePath(input),
          source_hash: read.hash,
          ...(changed ? { written_hash: sha256Hex(formatted) } : {}),
          ...refusal,
        });
      else if (!parsed) note();
      else if (!args.quiet) io.stdout.write(`✓ ${input} formatted${changed ? "" : " (no changes)"}\n`);
    } else if (args.json) {
      emitJson(io, {
        ok: parsed,
        parsed,
        changed,
        formatted,
        ...sourceRevision(read),
        output_hash: sha256Hex(formatted),
        ...refusal,
      });
    } else {
      // The source still goes to stdout on a refusal, so `fmt a.arch > b.arch` never empties b.
      writeSourceStdout(io, args, read, formatted);
      note();
    }
    return parsed ? EXIT.OK : EXIT.USER;
  });
}

// The linker stops at the entry before readModule can record it for the
// overwrite check. Keep the cycle diagnostic and explain the refused write.
function destinationCycle(
  world: ReturnType<typeof writeBackWorld>,
  diagnostics: readonly Diagnostic[],
): string | undefined {
  if (!world.moved) return;
  const cycle = diagnostics.find((d) => d.code === "E_IMPORT_CYCLE");
  if (cycle)
    return `writing at the destination would produce E_IMPORT_CYCLE — ${cycle.message}. The output would overwrite an imported file. Choose another output path.`;
  return undefined;
}

/**
 * `repair` — the explicit source-to-source corrector (ADR 0006). Emits new `.arch`
 * source (furniture pushed out of walls) plus a change log; never edits render output.
 * Writes corrected source to `-o <file>` (or stdout); the change log goes to stderr.
 */
export function cmdRepair(args: Args, io: CliIo): number {
  return withGuardedSource(io, args, "repair", (read, input) => {
    const { source } = read;
    const inputDir = baseDirOf(io, input);
    const inputWorld = makeNodeWorld(inputDir);
    const r = repair(source, inputWorld);
    const target = args.o;
    const fileOutput = target && target !== "-";
    // Repair already spliced the input bytes, including literal CRs and local line endings.
    const text = r.source;
    const world = writeBackWorld(io, args, input, read, "output");
    // Check the proposed import chain before compiling a relocated file, even
    // for an unchanged copy. Leave link errors (including a back edge to the
    // new entry) to the compiler so they retain their source diagnostics.
    if (world.relocating) {
      const { plan } = parse(text);
      if (plan?.imports.length && !hasErrors(link(plan, world, BUILTIN_REGISTRY).diagnostics)) {
        const stop = world.checkImports();
        if (stop !== undefined) return stop;
      }
    }
    // A changed preview must pass the same check as an in-place write. An
    // unchanged JSON report still explains an unparseable input.
    const errors =
      args.json && !r.changed
        ? []
        : compile(text, { world, noCache: true }).diagnostics.filter((d) => d.severity === "error");
    if (args.json) {
      const error = errors[0];
      const output = error ? source : text;
      emitJson(io, {
        ok: !error,
        changed: !error && r.changed,
        changes: error ? [] : r.changes,
        unresolved: error ? [{ id: "plan", reason: `${error.code} — ${error.message}` }] : r.unresolved,
        source: output,
        ...sourceRevision(read),
        output_hash: sha256Hex(output),
      });
      return error ? EXIT.USER : EXIT.OK;
    }
    // A single explicit level also carries a number. Only qualify ids if the plan has another floor.
    let multi: boolean | undefined;
    const piece = ({ id, level }: { id: string; level?: number }) => {
      if (level === undefined) return id;
      multi ??= parse(source).plan?.body.some((s) => s.kind === "level" && s.level !== level) ?? false;
      return multi ? `${id} (level ${level})` : id;
    };
    const logUnresolved = () => {
      for (const u of r.unresolved) io.stderr.write(`  ⚠ ${piece(u)}: ${u.reason}\n`);
    };
    if (errors.length) {
      if (!fileOutput) writeSourceStdout(io, args, read, source);
      if (!args.quiet) {
        const inputErrors = !r.changed && !world.moved ? errors : repairErrors(source, inputWorld).errors;
        const inputError = inputErrors[0];
        if (inputError) {
          io.stderr.write(`  the input does not compile: ${inputError.code} — ${inputError.message}\n`);
        } else {
          // A renamed entry can close a cycle without any furniture move.
          const cycle = destinationCycle(world, errors);
          const step = r.changed ? `moving ${r.changes.map(piece).join(", ")}` : "writing at the destination";
          io.stderr.write(
            cycle ? `  ${cycle}\n` : `  ${step} would produce ${errors[0]!.code} — ${errors[0]!.message}\n`,
          );
        }
        emitDiagnosticsHuman(io, text, errors, args.quiet);
        logUnresolved();
      }
      return EXIT.USER;
    }
    if (fileOutput) {
      // Check the actual output identity after compilation, also for a rename.
      const stop = world.checkImports();
      if (stop !== undefined) return stop;
      const w = writeBack({ io, args, read, target, bytes: text });
      if ("code" in w) return w.code;
      if (!args.quiet)
        io.stderr.write(`✓ ${input} → ${target} (${r.changes.length} change${r.changes.length === 1 ? "" : "s"})\n`);
    } else {
      writeSourceStdout(io, args, read, text);
    }
    if (!args.quiet) {
      for (const c of r.changes) {
        // `via` says WHICH clause was rewritten — an `at` point, the `inset` of a
        // room-anchored placement, or the placement itself (which became an `at`). It is
        // worth showing for anything but the plain `at` case, because the reviewer is
        // about to read a different line than they might expect.
        const clause = c.via && c.via !== "at" && c.via !== "rotate" ? ` [${c.via}]` : "";
        const what =
          c.kind === "rotated"
            ? `rotated ${piece(c)} ${c.fromRotate ?? 0}° → ${c.toRotate ?? 0}°`
            : `moved ${piece(c)}${clause} (${c.from.x},${c.from.y}) → (${c.to.x},${c.to.y})`;
        io.stderr.write(`  ${what} — ${c.reason}\n`);
      }
      logUnresolved();
      if (!r.changed)
        io.stderr.write(
          r.unresolved.length > 0
            ? `  (no changes — ${r.unresolved.length} problem${r.unresolved.length === 1 ? "" : "s"} repair declined to guess at; see above)\n`
            : "  (no changes — nothing to repair)\n",
        );
    }
    return EXIT.OK;
  });
}

const MAX_FIX_PASSES = 4;

/** A deterministic rerun on the original text would repeat the same cycle. */
export function shouldPreviewNextFix(source: string, current: string, passes: number, brokenImport: boolean): boolean {
  return passes === MAX_FIX_PASSES && !brokenImport && current !== source;
}

/**
 * `arch fix` — apply the machine-applicable fix suggestions the compiler and lint
 * attach to their diagnostics (the *syntactic* corrector: off-wall openings → the
 * attachment form, out-of-range attach positions clamped, an alias-inferred room use
 * pinned with an explicit `uses`, …). A bounded fixpoint: each pass compiles + lints,
 * collects `diagnostics[].fixes`, applies them (default only `machine-applicable`;
 * `--unsafe` also applies `maybe-incorrect`), then re-checks; a pass that *increases*
 * the error count, adds an error code on an edited element or breaks a hard keep
 * is rolled back (unless `--force`). Stops on zero
 * progress or after 4 passes. Writes the result to the input file (or `-o`);
 * `--dry-run` never writes. Report style mirrors `arch repair`.
 *
 * Because the default target is the input file itself, this rewrite is the CLI's one
 * destructive act — so it is previewable and reversible: whenever the source changes, a
 * unified diff of exactly what would be written goes to stderr (human mode, `--dry-run`
 * included) and into `--json` as `diff`, and `--backup` saves the target's original bytes
 * to `<target>.bak` before overwriting (opt-in, so a plain `fix` leaves no `.bak` litter).
 */
export async function cmdFix(args: Args, io: CliIo): Promise<number> {
  const input = args._[0];
  if (!input) return usageError(io, "fix needs an input file (use a path or `-` for stdin)");
  if (Object.hasOwn(args, "refactor")) return fixRefactor(args, io, input);
  const read = readGuarded(io, args, "fix", input);
  if ("code" in read) return read.code;
  const { source } = read;

  const world = makeNodeWorld(baseDirOf(io, input));
  const maxApplicability = args.unsafe ? ("maybe-incorrect" as const) : ("machine-applicable" as const);

  // Every fix-bearing diagnostic for a source: compile-stage (resolve) diagnostics plus
  // the architectural-soundness lint warnings (some of which now carry a machine-applicable
  // fix, e.g. W_ALIAS_MATCH). lint() is silent on an unresolvable plan, so this is exactly
  // compile's diagnostics whenever there is a fatal error.
  // The diagnostics `compile()` alone raised for the source the last pass read: what a pass's re-check,
  // which compiles alone, is compared with (card RM9.537).
  let compiledBefore: Diagnostic[] = [];
  const compilePass = (src: string) => compile(src, { noCache: true, world });
  const diagsOf = (src: string, compiled = compilePass(src)): Diagnostic[] => {
    compiledBefore = compiled.diagnostics;
    const linted = lint(src, { world });
    const ds = [
      ...compiled.diagnostics,
      ...linted.filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? "")),
    ];
    // `fix` (here and in the MCP tool) proves a `while`→`for` rewrite, never `compile()` itself (see
    // `src/while-fix.ts`'s header), so this is where a `W_WHILE_DEPRECATED`
    // diagnostic gains a `fixes` array, matched back onto it by span. `compiled`/`linted`
    // are handed straight to `proveWhileFixes` as its ORIGINAL — both were computed with
    // this exact `src`/`world`, `noCache: true`, so it skips recomputing either itself.
    if (!ds.some((d) => d.code === "W_WHILE_DEPRECATED" && d.file === undefined)) return ds;
    const proven = proveWhileFixes(src, { world }, { compile: compiled, lint: linted });
    if (proven.length === 0) return ds;
    return ds.map((d) => {
      if (d.code !== "W_WHILE_DEPRECATED" || d.file !== undefined || !d.span) return d;
      const p = proven.find((x) => x.span.start === d.span!.start && x.span.end === d.span!.end);
      return p ? { ...d, fixes: [p.fix] } : d;
    });
  };

  const applied: Array<{ code?: string; title: string; applicability: string }> = [];
  const skipped: Array<{ code?: string; reason: string }> = [];
  const changeLog: string[] = [];
  let current = source;
  let passes = 0;
  let stopReason: string | undefined;
  let lastDiags: Diagnostic[] = [];
  const declined = new Map<FixSuggestion, string>();

  // Use the same selection, edit checks and rollback policy for a pass and for the final hint.
  const propose = (diagnostics: Diagnostic[]) => {
    const fixes: FixSuggestion[] = [];
    const codeOf = new Map<FixSuggestion, string | undefined>();
    for (const d of diagnostics) {
      // The `fixes` on one diagnostic are mutually-exclusive alternatives — take the
      // single top-ranked one (rankFixes is the identity on today's singleton arrays,
      // so this is byte-identical until a producer emits real alternatives).
      const [chosen] = rankFixes(d.fixes ?? []);
      if (!chosen) continue;
      fixes.push(chosen);
      codeOf.set(chosen, d.code);
    }
    if (fixes.length === 0) return;

    const report = applyFixes(current, fixes, { maxApplicability });
    const changed = report.output !== current;
    const after = changed ? compilePass(report.output).diagnostics : undefined;
    const rejection = after && !args.force && fixPassRejection(current, report.applied, compiledBefore, after);
    return { report, codeOf, changed, rejection };
  };

  for (let pass = 0; pass < MAX_FIX_PASSES; pass++) {
    lastDiags = diagsOf(current);
    const proposal = propose(lastDiags);
    if (!proposal) break;
    const { report, codeOf, changed, rejection } = proposal;
    // Record WHY a suggestion was declined before deciding whether the pass made progress.
    // A pass where every fix is skipped is precisely the case an author most needs the
    // reason for — "this fix belongs to imported module X, edit that file" — and reporting
    // it only on a productive pass swallowed it exactly then.
    for (const s of report.skipped) {
      skipped.push({ code: codeOf.get(s.suggestion), reason: s.reason });
      declined.set(s.suggestion, s.reason);
    }
    if (!changed) break; // Even an accepted edit can replace text with itself.
    if (rejection) {
      stopReason = `pass ${pass + 1} would ${rejection}; rolled back (use --force to keep it)`;
      break;
    }

    const before = current;
    current = report.output;
    passes++;
    for (const f of report.applied) {
      // A productive pass can also contain no-ops. Spans refer to the pre-pass text.
      const unchanged = f.edits.every(
        ({ span, newText }) => span.end - span.start === newText.length && before.startsWith(newText, span.start),
      );
      if (unchanged) continue;
      applied.push({ code: codeOf.get(f), title: f.title, applicability: f.applicability });
      changeLog.push(`applied ${codeOf.get(f) ? `[${codeOf.get(f)}] ` : ""}${f.title}`);
    }
  }

  // Residue: distinct codes of remaining problems the loop could not clear (errors,
  // or diagnostics that still carry a fix it declined to auto-apply).
  // A fix can introduce a new import (e.g. correcting `impor`). Pair the reads
  // of the accepted text only, including for a preview, before any backup.
  let finalDiags = lastDiags;
  let brokenImport = false;
  let cycle: string | undefined;
  if (current !== source) {
    const output = writeBackWorld(io, args, input, read, "output");
    const compiled = compile(current, { noCache: true, world: output });
    // fix can normally write partial progress. A broken import prevents
    // verifying a move, but still belongs in fix's own unresolved list.
    cycle = destinationCycle(output, compiled.diagnostics);
    brokenImport =
      cycle !== undefined ||
      (output.relocating &&
        compiled.diagnostics.some((d) => d.severity === "error" && d.code?.startsWith("E_IMPORT_")));
    if (!brokenImport) {
      const stop = output.checkImports();
      if (stop !== undefined) return stop;
    }
    finalDiags = diagsOf(current, compiled);
  }
  // Inspect only. Never commit or count a proposed edit beyond the pass limit.
  const next = shouldPreviewNextFix(source, current, passes, brokenImport) ? propose(finalDiags) : undefined;
  const canContinue = next?.changed && !next.rejection;
  const unfixedWarnings = applied.length
    ? []
    : explainUnfixed(finalDiags, { declined, unsafe: !!args.unsafe, stopReason });
  const unresolved = [
    ...new Set(
      finalDiags.filter((d) => d.severity === "error" || d.fixes?.length).flatMap((d) => (d.code ? [d.code] : [])),
    ),
  ];
  const ok = finalDiags.every((d) => d.severity !== "error");

  // Write the result (default: back to the input; `-o` redirects; `--dry-run` never
  // writes). Stdin input with no `-o` streams to stdout.
  const target = args.o ?? (input === "-" ? "-" : input);
  const changed = current !== source;
  const wrote = changed && !brokenImport && !args.dryRun && !(target === "-" && args.json);
  // The exact bytes the write would produce, as a patch — the preview an agent needs to
  // decide whether to accept an in-place rewrite. Empty when nothing changed.
  const diff = changed
    ? unifiedDiff(source, current, `a/${input === "-" ? "stdin" : input}`, `b/${target === "-" ? "stdout" : target}`)
    : "";

  // `--expected-hash` re-check, `--backup` (a real file that already exists), then the write.
  let backup: string | undefined;
  if (wrote && target !== "-") {
    const w = writeBack({ io, args, read, target, bytes: current, backup: args.backup });
    if ("code" in w) return w.code;
    backup = w.backup;
  }

  if (args.json) {
    // Append-only: `wrote`/`target` say whether (and where) bytes landed, `backup` names
    // the saved original, `diff` carries the patch. The four are omitted-when-absent only
    // for `backup`/`diff`, which have no meaningful empty value.
    const out: Record<string, unknown> = { ok, passes, applied, skipped, unresolved, wrote, target };
    if (backup) out.backup = backup;
    if (diff) out.diff = diff;
    // The revision handles (`src/cli/source-hash.ts`): what was read, and what landed in the target.
    Object.assign(out, sourceRevision(read));
    if (wrote && target !== "-") out.written_hash = sha256Hex(current);
    // The fixed text's own revision (what `diff` produces): `written_hash` when it was written here.
    out.output_hash = sha256Hex(current);
    if (stopReason) out.stopReason = stopReason;
    if (cycle) out.error = cycle;
    if (unfixedWarnings.length) out.unfixedWarnings = unfixedWarnings;
    if (canContinue) out.canContinue = true;
    emitJson(io, out);
  } else {
    if (target === "-" && !args.dryRun) writeSourceStdout(io, args, read, current);
    if (!args.quiet) {
      if (diff) io.stderr.write(diff);
      for (const c of changeLog) io.stderr.write(`  ${c}\n`);
      for (const s of skipped) io.stderr.write(`  skipped${s.code ? ` [${s.code}]` : ""}: ${s.reason}\n`);
      if (stopReason) io.stderr.write(`  ⚠ ${stopReason}\n`);
      if (backup) io.stderr.write(`  backup: ${backup}\n`);
      if (applied.length === 0) {
        io.stderr.write("  (no fixes applied)\n");
        for (const w of unfixedWarnings)
          io.stderr.write(`  [${w.code}] ${w.file ? w.file + ": " : ""}${w.message} — ${w.reason}\n`);
      } else if (args.dryRun) io.stderr.write("  (dry run — nothing written)\n");
      else if (wrote && target !== "-")
        io.stderr.write(
          `✓ ${input} → ${target} (${applied.length} fix${applied.length === 1 ? "" : "es"}, ${passes} pass${passes === 1 ? "" : "es"})\n`,
        );
      if (cycle) io.stderr.write(`  ${cycle}\n`);
      else if (brokenImport) io.stderr.write("  nothing written: an import does not resolve\n");
      if (unresolved.length) io.stderr.write(`  unresolved: ${unresolved.join(", ")}\n`);
      if (canContinue) io.stderr.write("  more fixes are available — run fix again on the result\n");
    }
  }
  return ok ? EXIT.OK : EXIT.USER;
}

/**
 * `arch fix --refactor <name>`: one named refactoring (card AF16) through `fix`'s write path, so
 * `--dry-run`, `-o`, `--backup` and `--expected-hash` mean what they mean there. A relative room
 * changes only its placement and two counts in `describe().freedom`. A refusal writes nothing,
 * says which output moved and where, and exits 2 (3 when the request itself cannot be read).
 */
function fixRefactor(args: Args, io: CliIo, input: string): number {
  // Give usage errors the same precedence in previews and writes.
  for (const flag of ["unsafe", "force"] as const)
    if (args[flag]) return usageErrorFor(io, "fix", `--${flag} chooses among fixes; --refactor applies none`);
  const request = parseFixRefactor(args.refactor ?? "");
  if ("error" in request) return usageErrorFor(io, "fix", `--refactor: ${request.error}`);
  const target = args.o ?? input;
  if (request.kind === "relative-room") {
    if (args._.length !== 1) return usageErrorFor(io, "fix", "relative-room takes exactly one input file");
    if (target === "-" && args.backup)
      return usageErrorFor(io, "fix", "--backup needs a file to back up, but the target is stdout");
  }
  const read = readGuarded(io, args, "fix", input);
  if ("code" in read) return read.code;
  if (request.kind === "relative-room" && !read.lossless) return invalidText(io, args, input, read.hash);
  const world = writeBackWorld(io, args, input, read);
  const { source } = read;
  const r =
    request.kind === "relative-room"
      ? relativeRoom(source, request.name, { world })
      : refactor(source, request, { world });
  const label = args.refactor ?? "";

  if (!r.ok) {
    if (args.json) {
      const { diagnostics, ...rest } = r;
      emitJson(
        io,
        {
          ...rest,
          refactor: label,
          wrote: false,
          // The rewritten text is not handed back, so its errors carry no position into it.
          ...(diagnostics
            ? {
                diagnostics:
                  r.side === "after"
                    ? diagnostics.map((d) => ({ code: d.code, severity: d.severity, message: d.message }))
                    : diagnostics.map((d) => diagnosticToJson(source, d)),
              }
            : {}),
          ...sourceRevision(read),
        },
        r.reason === "compile-error" && r.side === "before" ? "source" : "arguments",
      );
    } else if (!args.quiet) {
      io.stderr.write(`✗ ${input} not refactored (${r.reason}): ${r.message}\n`);
      for (const o of r.occurrences ?? []) io.stderr.write(`  written at ${o.line}:${o.col ?? 1}\n`);
      if (r.side === "after")
        for (const d of r.diagnostics ?? []) io.stderr.write(`  ${d.code ?? "error"}: ${d.message}\n`);
      else if (r.diagnostics?.length) emitDiagnosticsHuman(io, source, r.diagnostics, args.quiet);
    }
    return EXIT.USER;
  }

  const stop = world.checkImports();
  if (stop !== undefined) return stop;
  // With JSON on stdout and no file target the caller receives only the diff.
  const wrote = !args.dryRun && !(r.kind === "relative-room" && target === "-" && args.json);
  const from = `a/${input === "-" ? "stdin" : input}`;
  const to = `b/${target === "-" ? "stdout" : target}`;
  const diff =
    r.kind === "relative-room" ? roomDiff(source, r.edits[0]!, from, to) : unifiedDiff(source, r.source, from, to);
  let backup: string | undefined;
  if (wrote && target !== "-") {
    const w = writeBack({ io, args, read, target, bytes: r.source, backup: args.backup });
    if ("code" in w) return w.code;
    backup = w.backup;
  }
  const what =
    r.kind === "inline-let"
      ? `inlined \`${r.name}\` at ${r.replaced} read${r.replaced === 1 ? "" : "s"}`
      : r.kind === "relative-room"
        ? `placed \`${r.name}\` using \`${r.edits[0]!.text}\``
        : `named ${r.replaced} number${r.replaced === 1 ? "" : "s"} \`${r.name}\``;
  if (args.json) {
    const out: Record<string, unknown> = {
      ok: true,
      refactor: label,
      kind: r.kind,
      name: r.name,
      replaced: r.replaced,
      pages: r.pages,
      ...(r.mentions ? { mentions: r.mentions } : {}),
      ...(r.wrapped ? { wrapped: true } : {}),
      wrote,
      target,
    };
    if (backup) out.backup = backup;
    out.diff = diff;
    Object.assign(out, sourceRevision(read));
    if (wrote && target !== "-") out.written_hash = sha256Hex(r.source);
    out.output_hash = sha256Hex(r.source);
    emitJson(io, out);
  } else {
    if (target === "-" && wrote) writeSourceStdout(io, args, read, r.source);
    if (!args.quiet) {
      io.stderr.write(diff);
      const proof =
        r.kind === "relative-room"
          ? "SVG and lint() identical, only placement and its two counts changed in describe().freedom"
          : `${r.pages} page${r.pages === 1 ? "" : "s"}, describe() and lint() identical`;
      io.stderr.write(`  ${what}; ${proof}\n`);
      if (r.mentions)
        io.stderr.write(
          `  a comment still names \`${r.name}\` on line ${r.mentions.slice(0, 5).join(", ")}${r.mentions.length > 5 ? ` and ${r.mentions.length - 5} more` : ""} of the text read; kept as written\n`,
        );
      if (backup) io.stderr.write(`  backup: ${backup}\n`);
      if (args.dryRun) io.stderr.write("  (dry run — nothing written)\n");
      else if (target !== "-") io.stderr.write(`✓ ${input} → ${target} (${label})\n`);
    }
  }
  return EXIT.OK;
}

/**
 * `arch finish` — furnish the rooms that hold no furniture (ADR 0025), then add the sheet
 * statements a plan lacks (`paper`, `scale`, `dims auto`, `title`, `schedule rooms`,
 * `legend`; ADR 0024): explicit transforms, and nothing a `compile` ever does on its own. It
 * fills what is missing and deletes nothing; `--reissue` lets it replace `paper`/`scale`
 * (only those) when the drawing does not fit them. `--only` runs one stage.
 *
 * The write conventions are `arch fix`'s, because this is the same destructive act: the
 * default target is the input file itself, so a unified diff of exactly what would be
 * written goes to stderr (and into `--json` as `diff`), `--dry-run` never writes, and
 * `--backup` saves the original to `<target>.bak`. A plan that does not compile is
 * returned untouched with exit 2. A stage name this version does not run is refused
 * (exit 3): a flag that quietly did nothing would read as "nothing to do".
 */
export function cmdFinish(args: Args, io: CliIo): number {
  const input = args._[0];
  if (!input) return usageError(io, "finish needs an input file (use a path or `-` for stdin)");
  let only: FinishStage | undefined;
  if (args.only !== undefined) {
    const stage = FINISH_STAGES.find((s) => s === args.only);
    if (!stage) {
      const hint = closest(String(args.only), [...FINISH_STAGES]);
      return usageErrorFor(
        io,
        "finish",
        `unknown stage "${args.only}" for --only — expected one of: ${FINISH_STAGES.join(", ")}` +
          (hint ? ` (did you mean "${hint}"?)` : ""),
      );
    }
    if (!FINISH_STAGES_AVAILABLE.includes(stage))
      return usageErrorFor(
        io,
        "finish",
        `--only ${stage} is not available yet — this version implements: ${FINISH_STAGES_AVAILABLE.join(", ")}`,
      );
    only = stage;
  }
  const read = readGuarded(io, args, "finish", input);
  if ("code" in read) return read.code;
  const { source } = read;

  const world = makeNodeWorld(baseDirOf(io, input));
  const r = finish(source, { world, ...(only ? { only } : {}), ...(args.reissue ? { reissue: true } : {}) });
  // A reason names the library's option: say the flag here.
  for (const u of [...r.changes, ...r.unresolved])
    if (u.stage === "sheet") u.reason = u.reason.replace("`reissue: true`", "`--reissue`");
  // A clean finish leaves -o untouched. Only compare imports for an actual change,
  // including previews, using the compile that supplies the input diagnostics.
  const output = r.changed ? writeBackWorld(io, args, input, read, "output") : undefined;
  const errors = compile(source, { noCache: true, world: output ?? world }).diagnostics.filter(
    (d) => d.severity === "error",
  );
  const ok = errors.length === 0;
  if (ok) {
    const stop = output?.checkImports();
    if (stop !== undefined) return stop;
  }

  const target = args.o ?? (input === "-" ? "-" : input);
  const cycle = output && destinationCycle(output, errors);
  const wrote = ok && r.changed && !args.dryRun && !(target === "-" && args.json);
  const diff = r.changed
    ? unifiedDiff(source, r.source, `a/${input === "-" ? "stdin" : input}`, `b/${target === "-" ? "stdout" : target}`)
    : "";

  // `--expected-hash` re-check, `--backup` (a real file that already exists), then the write.
  let backup: string | undefined;
  if (wrote && target !== "-") {
    const w = writeBack({ io, args, read, target, bytes: r.source, backup: args.backup });
    if ("code" in w) return w.code;
    backup = w.backup;
  }

  if (args.json) {
    // `wrote`/`target`/`backup`/`diff` as in `arch fix`; `source` as in `arch repair`, so a
    // caller on stdin (or previewing with `--dry-run`) has the result without a second call.
    const out: Record<string, unknown> = {
      ok,
      changed: r.changed,
      changes: r.changes,
      unresolved: r.unresolved,
      wrote,
      target,
    };
    if (cycle) out.error = cycle;
    if (!ok) out.diagnostics = errors.map((d) => diagnosticToJson(source, d));
    if (backup) out.backup = backup;
    if (diff) out.diff = diff;
    out.source = r.source;
    Object.assign(out, sourceRevision(read));
    if (wrote && target !== "-") out.written_hash = sha256Hex(r.source);
    // `source`'s own revision, for a caller that writes it: `written_hash` when it was written here.
    out.output_hash = sha256Hex(r.source);
    emitJson(io, out);
  } else {
    if (cycle && !args.quiet) io.stderr.write(`  ${cycle}\n`);
    if (!ok) emitDiagnosticsHuman(io, source, errors, args.quiet);
    if (target === "-" && !args.dryRun) writeSourceStdout(io, args, read, r.source);
    if (!args.quiet) {
      if (diff) io.stderr.write(diff);
      for (const c of r.changes)
        io.stderr.write(`  ${c.kind} ${c.from ? `${c.from} → ` : ""}${c.text} — ${c.reason}\n`);
      for (const u of r.unresolved) io.stderr.write(`  ⚠ ${u.statement ? `${u.statement}: ` : ""}${u.reason}\n`);
      if (backup) io.stderr.write(`  backup: ${backup}\n`);
      if (!r.changed) io.stderr.write("  (no changes)\n");
      else if (args.dryRun) io.stderr.write("  (dry run — nothing written)\n");
      else if (wrote && target !== "-")
        io.stderr.write(`✓ ${input} → ${target} (${r.changes.length} statement${r.changes.length === 1 ? "" : "s"})\n`);
    }
  }
  return ok ? EXIT.OK : EXIT.USER;
}

/** One SVG string per page of a `compile()` result (a single-storey result's
 *  own `svg` is its one page) — the unit a byte-for-byte re-verify compares. */
function compiledPages(source: string, world: ReturnType<typeof makeNodeWorld>): string[] | null {
  const r = compile(source, { noCache: true, world });
  if (r.errors.length > 0) return null;
  return r.pages ? r.pages.map((p) => p.svg) : [r.svg];
}

/**
 * `arch reroll` — offer a proven-equivalent `for` loop for a run of ≥3
 * consecutive statements in arithmetic progression (Szalinski-style; see
 * `src/reroll.ts`). Each suggestion is already twin-compiled and byte-checked
 * in isolation before it reaches here; `--write` applies every non-overlapping
 * one through `applyFixes` and re-verifies the COMBINED result — not just that
 * it compiles clean, but that its compiled SVG (every page) is BYTE-IDENTICAL
 * to the original's — before writing, belt and braces on top of the
 * per-suggestion proof, never a substitute for it. Never rewrites silently
 * (ADR 0005): with no `--write`, this only prints what it found.
 *
 * A plan with an error diagnostic is refused: `ok:false`, its `diagnostics` and `error_kind: "source"`, exit 2.
 *
 * JSON shape is `{ ok, wrote, target, applied, skipped, complete }` for `--write` (the
 * `wrote`/`target` names match `arch fix`'s; `applied`/`skipped` are COUNTS
 * here, not arrays — a reroll suggestion has no diagnostic code to report per
 * item), and `{ ok, suggestions, complete }` without it (`complete` is `rerollChecked()`'s: `false` when the work budget ran out first) (see `docs/cli-reference.md`).
 * Unlike `arch fix`, this has no `--dry-run` or `--backup`: every suggestion
 * is already proven byte-for-byte equivalent before it is offered, so there
 * is no partial/uncertain result worth previewing, and a failed re-verify
 * writes nothing at all (the same "prove, then possibly write" shape a
 * preview would add nothing to).
 */
export function cmdReroll(args: Args, io: CliIo): number {
  return withGuardedSource(io, args, "reroll", (read, input) => {
    const { source } = read;
    // The fs World, like `compile` gets — so a plan with `import`s can still
    // be proven (the proof obligation resolves the same modules `compile`
    // would).
    const world = makeNodeWorld(baseDirOf(io, input));
    const { suggestions, complete, diagnostics } = rerollChecked(source, { world });
    const budgetNote = () =>
      io.stderr.write("  ⚠ reroll stopped at its work budget: later candidates were not tried (complete: false)\n");

    // A plan with an error diagnostic is refused, never answered with an all-clear (RM9.179, as the
    // MCP `reroll` does, RM-D270): `ok:false`, the errors in `diagnostics`, exit 2.
    if (diagnostics?.length) {
      if (args.json) {
        const refusal = {
          ok: false,
          complete,
          diagnostics: diagnostics.map((d) => diagnosticToJson(source, d)),
          ...sourceRevision(read),
        };
        emitJson(
          io,
          args.write && input !== "-"
            ? { ...refusal, wrote: false, target: resolvePath(input), applied: 0, skipped: 0 }
            : { ...refusal, suggestions: [] },
        );
      } else if (!args.quiet) {
        const n = diagnostics.filter((d) => d.severity === "error").length;
        io.stderr.write(
          `✗ ${input === "-" ? "stdin" : input} not rerolled: ${n} error${n === 1 ? "" : "s"}, nothing is offered against a broken plan (\`archlang validate\` lists them)\n`,
        );
      }
      return EXIT.USER;
    }

    if (args.write && input !== "-") {
      const fixes: FixSuggestion[] = suggestions.map((s) => ({
        title: `re-roll ${s.count} statements into a \`for ${s.loopVar}\` loop`,
        applicability: "machine-applicable",
        edits: [{ span: s.span, newText: s.replacement }],
      }));
      const report = applyFixes(source, fixes, { maxApplicability: "machine-applicable" });
      const changed = report.output !== source;
      // Belt and braces: each suggestion's own proof already checked its edit
      // in isolation; re-verify the COMBINED result renders BYTE-IDENTICAL SVG
      // to the original before writing it — not merely "still compiles".
      const beforePages = changed ? compiledPages(source, world) : null;
      const afterPages = changed ? compiledPages(report.output, world) : null;
      const verified =
        !changed ||
        (beforePages !== null &&
          afterPages !== null &&
          beforePages.length === afterPages.length &&
          beforePages.every((svg, i) => svg === afterPages![i]));

      if (changed && verified) {
        const w = writeBack({ io, args, read, target: resolvePath(input), bytes: report.output });
        if ("code" in w) return w.code;
      }

      const wrote = changed && verified;
      if (args.json) {
        emitJson(
          io,
          {
            ok: verified,
            wrote,
            target: resolvePath(input),
            applied: verified ? report.applied.length : 0,
            skipped: report.skipped.length,
            complete,
            source_hash: read.hash,
            ...(wrote ? { written_hash: sha256Hex(report.output) } : {}),
          },
          "internal",
        );
      } else if (!args.quiet) {
        if (!complete) budgetNote();
        if (!verified) io.stderr.write("  ⚠ combined result failed re-verification — nothing written\n");
        else if (!wrote) io.stdout.write(`${input}: no reroll suggestions\n`);
        else
          io.stdout.write(
            `✓ ${input} rerolled (${report.applied.length} loop${report.applied.length === 1 ? "" : "s"})\n`,
          );
      }
      return verified ? EXIT.OK : EXIT.INTERNAL;
    }

    if (args.json) {
      emitJson(io, { ok: true, suggestions, complete, ...sourceRevision(read) });
    } else if (!args.quiet) {
      if (!complete) budgetNote();
      if (suggestions.length === 0) io.stdout.write("no reroll suggestions\n");
      for (const s of suggestions) {
        io.stdout.write(
          `[${s.span.start},${s.span.end}) ${s.count} statements → for ${s.loopVar} ` +
            `(tokens ${s.tokensBefore} → ${s.tokensAfter})\n${s.replacement}\n\n`,
        );
      }
    }
    return EXIT.OK;
  });
}

/**
 * `arch suggest` — advisory topology suggestions as data (never applied; ADR 0005).
 * For a room with no path back, a building with no entrance, a bath reachable only
 * through a bedroom, or a windowless bedroom, prints ready-to-paste `door`/`window`
 * statements (furniture-aware, each referencing its wall by a stable ref — an authored
 * id or a unique category — or absolute coordinates) plus a rationale, and under it each
 * warning that pasting the statement would add, then each standing one that would read differently.
 */
export function cmdSuggest(args: Args, io: CliIo): number {
  if (args.profile !== undefined && !LINT_PROFILE_NAMES.includes(args.profile)) {
    return usageError(
      io,
      `unknown lint profile "${args.profile}"${didYouMean(args.profile, LINT_PROFILE_NAMES)} (available: ${echoList(LINT_PROFILE_NAMES)})`,
    );
  }
  return withSource(io, args, (source, input) => {
    const opts = { world: makeNodeWorld(baseDirOf(io, input)) };
    const resolved = resolvePlan(source, opts);
    if (args.json && !resolved.ir) {
      const errors = resolved.diagnostics.filter((d) => d.severity === "error");
      emitJson(io, { ok: false, suggestions: [], diagnostics: errors.map((d) => diagnosticToJson(source, d)) });
      // Advisory, as before. A caller distinguishes a refusal from an empty answer by ok.
      return EXIT.OK;
    }
    const { suggestions, incomplete } = suggestResolved(source, resolved, { ...opts, profile: args.profile });
    if (args.json) {
      emitJson(io, { ok: true, suggestions, incomplete });
      return EXIT.OK;
    }
    if (incomplete)
      io.stderr.write(
        "suggest: search incomplete because a work limit was reached. Openings not listed may still exist.\n",
      );
    if (suggestions.length === 0) {
      if (!args.quiet && !incomplete) io.stdout.write("No suitable opening was found.\n");
      return EXIT.OK;
    }
    const lines: string[] = [];
    for (const s of suggestions) {
      lines.push(`${s.code}: ${s.problem}${s.level !== undefined ? ` (level ${s.level})` : ""}`);
      for (const c of s.candidates) {
        lines.push(`  ${c.insertText}\n    → ${c.rationale}`);
        for (const w of c.warnings ?? []) {
          const where = w.level !== undefined ? ` (level ${w.level})` : "";
          lines.push(`    ! adds ${w.code}${where}: ${w.message}`);
        }
        for (const w of c.standingWarnings ?? []) {
          const where = w.level !== undefined ? ` (level ${w.level})` : "";
          lines.push(`    ~ standing ${w.code}${where} now reads: ${w.message}`);
        }
      }
    }
    io.stdout.write(lines.join("\n") + "\n");
    return EXIT.OK;
  });
}
