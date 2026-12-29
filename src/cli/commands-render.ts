/**
 * The file-producing commands — `compile`, `watch`, `preview`, `batch`, `md`. They
 * share the render/serialize core in {@link ./serialize.js}. Split out of the former
 * monolithic `src/cli.ts` (mechanical; behavior unchanged).
 */

import { readFileSync, statSync } from "node:fs";
import { resolve as resolvePath, dirname, basename } from "node:path";
import { cpus } from "node:os";
import {
  describe,
  diagnosticRule,
  diagnosticToJson,
  extractArchBlocks,
  PNG_PREVIEW_WIDTH,
  renderPngFromSvg,
  rewriteMarkdown,
  strictDiagnostics,
} from "../index.js";
import type { Diagnostic, PlanJsonDropped } from "../index.js";
import {
  applyEdits,
  inPlaceEdit,
  inPlaceImageTarget,
  isInPlaceImageTarget,
  keepSourceReplacement,
} from "../markdown.js";
import type { ArchBlock, InPlaceEdit } from "../markdown.js";
import { diagnosticsForDisplay } from "../diagnostics-format.js";
import { readGuarded, sha256Hex } from "./source-hash.js";
import { isStdoutTarget } from "./artifact.js";
import {
  type Args,
  type CliIo,
  type CommandResult,
  type Format,
  EXIT,
  FORMAT_LIST,
  RESIDENT,
  baseDirOf,
  defaultOut,
  displayName,
  echoList,
  emitDiagnosticsHuman,
  emitHiddenExpected,
  emitJson,
  endsInSeparator,
  hasErrors,
  ioError,
  storeyTarget,
  makeNodeWorld,
  outputWorld,
  parseFormat,
  readInput,
  writeOutput,
  refuseCombineLevels,
  refuseJsonDrawingFlags,
  resolveView,
  resolveTheme,
  separatorRefusal,
  sourceFromJson,
  stdoutJsonConflict,
  stdoutMultiPage,
  unknownLevel,
  usageError,
  usageErrorFor,
  formatOfOutput,
  writeBack,
} from "./io.js";
import {
  type PageSelect,
  type PerFile,
  type Rendered,
  aggregateExit,
  aggregateKind,
  collectInto,
  drawFailure,
  renderFailure,
  reportDrawFailure,
  compileToFile,
  perFileJson,
  renderArtifact,
  runPool,
  runWithInstall,
} from "./serialize.js";
// Bundle the Markdown plugins' pure info-string reader. No plugin or compiler dependency at runtime.
import { levelOf } from "../../packages/markdown/src/render.js";
import { COMBINE_MAX_LEVELS } from "./combine-levels.js";
import { buildReviewSheet, reviewMessage } from "./review.js";

/** Byte length of a rendered artifact (string or binary). */
const byteLen = (b: string | Uint8Array): number => (typeof b === "string" ? Buffer.byteLength(b) : b.length);

/** Check the explicit stream before dispatching a renderer or arming a watcher. */
function refuseSharedStdout(io: CliIo, args: Args, command: string): number | undefined {
  if (!args.json || !isStdoutTarget(args.o)) return undefined;
  if (args.o === "-") return stdoutJsonConflict(io, command);
  return usageErrorFor(
    io,
    command,
    `-o ${args.o} writes to stdout and conflicts with --json — drop --json or give \`-o <file>\``,
  );
}

/** Streamed previews and batch summaries historically omit compile diagnostics. Report
 * lost glyphs without also copying arbitrary source excerpts to these channels. */
function emitGlyphWarnings(io: CliIo, diagnostics: Diagnostic[], input?: string): void {
  for (const d of diagnostics) {
    if (d.code !== "W_GLYPH_UNSUPPORTED" && d.code !== "W_CJK_FONT_MISSING") continue;
    if (input !== undefined) io.stderr.write(`${input}: `);
    emitDiagnosticsHuman(io, "", [d]);
  }
}

/** Which page(s) a render command should produce, from `--level`. */
const pageSelect = (args: Args, whenAbsent: PageSelect): PageSelect =>
  args.level !== undefined ? { level: args.level } : whenAbsent;

/** The exit-3 usage error for `--combine-levels` on a plan with more storeys than one picture holds. */
const tooManyLevels = (io: CliIo, command: string, levels: readonly number[]): number =>
  usageErrorFor(
    io,
    command,
    `--combine-levels draws at most ${COMBINE_MAX_LEVELS} storeys in one picture, and this plan has ${levels.length}: use --level <n> for one of them, or \`compile\` without the flag for a file per level`,
  );

/** `combined` as `--json` reports it: the layout, without the captions the summary carries. */
function combinedJson(r: Rendered): Record<string, unknown> {
  if (!r.combined) return {};
  const { captions: _, ...layout } = r.combined;
  return { combined: layout };
}

/** Put each storey's drawn caption (`captions`, ascending) into a `describe()` summary. */
function applyCaptions(
  summary: { caption?: string; levels?: Array<{ caption?: string }> },
  captions: ReadonlyArray<string | undefined>,
): void {
  for (const [i, caption] of captions.entries()) {
    if (caption === undefined) continue;
    if (i === 0) summary.caption = caption;
    if (summary.levels) summary.levels[i]!.caption = caption;
  }
}

/**
 * `compile --json` with no `-o` writes NOTHING.
 *
 * `--json` says "give me the structured result on stdout" and no `-o` names no output
 * file, so there is nothing in the invocation that asks for bytes on disk — yet for
 * every release up to this one `compile` still fell back to `defaultOut()` and dropped
 * `<stem>.svg` (and one `<stem>.L<n>.svg` per storey) beside the source. That is exactly
 * the shape of a scripted "just check it compiles" loop, and it littered this repo's own
 * `examples/` with stray per-level SVGs that had to be deleted by hand before
 * `gen:example-svgs` output could be reviewed.
 *
 * The rule is deliberately uniform across every branch of `compile` — clean plan,
 * broken plan with `--error-svg`, single storey and multi-storey alike — because a
 * split rule ("no file, unless the plan is broken and --error-svg is on") would be
 * more surprising than the behaviour it replaced. Ask for a file and you get one:
 * `-o <file>` writes, `-o -` streams (and is a usage error with `--json`, unchanged).
 *
 * The JSON says so positively rather than by omission: `written: false` sits exactly
 * where `output`/`outputs` would have, `bytes` still reports the size of the render,
 * and every other key is unchanged. The bytes are NOT smuggled into the payload in
 * place of the file: this envelope reports FACTS about a render and has never carried
 * content, and an unbounded content key that appears only when no `-o` was given would
 * be a worse surprise than a flag that needs `-o`. That is a decision, and it is pinned
 * in `test/cli.test.ts` — including for `--error-svg`, the one flag whose whole purpose
 * is to produce an image, which is therefore inert in exactly this combination.
 *
 * `preview`, `batch` and `md` keep their behaviour byte-for-byte. `watch` inherits the
 * rule, because `cmdWatch` re-enters `cmdCompile` on every save — so `arch watch p.arch
 * --json` now re-reports the plan on each save instead of re-writing `p.svg`, which is
 * the same rule and not a second one.
 */
const jsonNamesNoFile = (args: Args): boolean => args.json === true && args.o === undefined;

type Summary = Omit<ReturnType<typeof describe>, "ok" | "diagnostics">;

/**
 * The `summary` key of a successful `compile --json`: the whole-plan `describe()`, with the
 * captions the drawings carry (`patch`). `--json=brief` leaves the key out and skips the
 * `describe()` run; every other key is the same, so a caller that wants the facts later asks
 * `archlang describe` for just the ones it needs.
 */
function summaryKey(
  io: CliIo,
  args: Args,
  source: string,
  input: string,
  patch: (summary: Summary) => void,
  combined = false,
): { summary?: Summary & { scale_true: boolean } } {
  if (args.jsonBrief) return {};
  const s = describe(source, { world: makeNodeWorld(baseDirOf(io, input)), captionAreaBasis: true });
  const { ok: _ok, diagnostics: _d, ...summary } = s;
  patch(summary);
  // The joined picture has no paper size of its own, whatever sheet its storeys are drawn on.
  return { summary: { ...summary, scale_true: !!summary.sheet && !combined } };
}

// ---------------------------------------------------------------------------
// compile
// ---------------------------------------------------------------------------

export async function cmdCompile(args: Args, io: CliIo): Promise<number> {
  const input = args._[0];
  if (!input) return usageError(io, "missing input file (use a path or `-` for stdin)");

  const format = parseFormat({ ...args, format: args.format ?? formatOfOutput(args.o) });
  if (!format) return usageError(io, `unknown format "${args.format}" (use ${FORMAT_LIST})`);
  const failureFields = { format, ...(args.strict ? { strict: true } : {}) };
  const jsonRefusal = refuseJsonDrawingFlags(io, args, format, "compile");
  if (jsonRefusal !== undefined) return jsonRefusal;
  const combineRefusal = refuseCombineLevels(io, args, format, "compile");
  if (combineRefusal !== undefined) return combineRefusal;
  const th = resolveTheme(io, args, format, "compile");
  if ("code" in th) return th.code;
  // Checked before any read: two writers for one stdout is a usage error, not a silent
  // redirect to `out.svg` (see `stdoutJsonConflict`).
  const conflict = refuseSharedStdout(io, args, "compile");
  if (conflict !== undefined) return conflict;
  // `-o dir/` names a directory; a multi-storey compile would otherwise derive `dir/.L1.svg`-style
  // names from it, so it is refused here, before anything is read or written.
  if (args.o !== undefined && args.o !== "-" && endsInSeparator(args.o))
    return ioError(io, separatorRefusal(args.o), args.json, failureFields);

  let source: string;
  try {
    source = readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json, failureFields);
  }

  // `--from-json`: the input is Plan JSON (RPLAN shape), not `.arch`. Convert it to
  // canonical `.arch` here, then fall through to the normal pipeline so every flag
  // (-f/-o/--overlay/--accessible/--error-svg/--cols/--charset) composes unchanged.
  let jsonNotes: Diagnostic[] = [];
  let jsonErrors: Diagnostic[] | undefined;
  if (args.fromJson) {
    const conv = sourceFromJson(source);
    if ("error" in conv) {
      source = conv.generated ?? source;
      if (args.errorSvg && (format === "svg" || format === "png")) {
        jsonErrors = conv.error;
      } else {
        if (args.json) {
          emitJson(io, {
            ok: false,
            ...failureFields,
            diagnostics: conv.error.map((d) => diagnosticToJson(source, d)),
            hidden_expected: args.hideExpected ? 0 : undefined,
          });
        } else {
          emitDiagnosticsHuman(io, source, conv.error, args.quiet);
          if (!args.quiet) {
            io.stderr.write("✗ plan JSON is invalid\n");
            if (args.hideExpected) emitHiddenExpected(io, 0);
          }
        }
        return EXIT.USER;
      }
    } else {
      source = conv.source;
      jsonNotes = conv.notes;
    }
  }

  // `--view iso|axon`: the illustrative axonometric. It is a WHOLE-BUILDING
  // drawing, so it collapses the per-storey fan-out to one artifact — `compile()` returns
  // no `pages` for it, and `-o <file>` therefore writes exactly the file it names rather
  // than one `<stem>.L<n>` per level. Validated here so a bad value or `-f txt` is an
  // exit-3 usage error before anything is read.
  const rv = resolveView(io, args, format, "compile");
  if ("code" in rv) return rv.code;

  // A multi-storey plan (`level` blocks) renders one artifact per storey unless `--level`
  // narrows it to one; a single-storey plan is unaffected by either.
  const select: PageSelect = args.combineLevels ? { combine: true, width: args.width } : pageSelect(args, "all");
  const world = outputWorld(baseDirOf(io, input));
  const r = await renderArtifact(source, format, args, world, select, rv.view, io, jsonErrors);
  if (r.badTarget === "tooManyLevels") return tooManyLevels(io, "compile", r.levels);
  if (r.badLevel) return unknownLevel(io, "compile", args.level!, r.levels);
  if (r.badTarget === "multiPageStdout") return stdoutMultiPage(io, "compile", r.levels);
  if (r.badTarget === "singlePageTemplate")
    return usageErrorFor(
      io,
      "compile",
      "`{level}` in -o names a storey's file, and this compile writes one drawing of no storey (no `level` blocks, or --view): name the file",
    );

  // A serialize / missing-optional-dependency failure (compile succeeded). In
  // --json it carries the catalog code + fix so the agent knows exactly what to do.
  if (r.error) return reportDrawFailure(io, r, args.json, failureFields);

  // Reported with the plan's own warnings, and as much a failure under `--strict`.
  if (jsonNotes.length > 0) r.diagnostics = [...jsonNotes, ...r.diagnostics];
  const errored = hasErrors(r.diagnostics);
  const { shown, hidden } = diagnosticsForDisplay(r.diagnostics, args.hideExpected);
  // What the artifact left out (`-f json`, PS4.11 and #366): one stderr line each, printed only
  // once the export has succeeded, and `dropped` in the `--json` envelope. Never a diagnostic: it
  // moves no exit code.
  const noted = (code: number): number => {
    if (code === EXIT.OK && !args.quiet) for (const n of r.notes ?? []) io.stderr.write(`${n}\n`);
    if (!args.json && !args.quiet && (code === EXIT.OK || code === EXIT.USER)) emitHiddenExpected(io, hidden);
    return code;
  };

  // ---- multi-storey: one sheet per level -----------------------------------------
  // A PDF or PNG may acquire a font warning during serialization, even on the last storey.
  // Check before any write, including the first sheet of a multi-storey export.
  // (A broken plan's `--error-svg` card is not an export; it is written, and the compile still fails.)
  const { pages, bytes } = args.strict && r.diagnostics.some((d) => !d.expectation) && !errored ? {} : r;
  if (pages) {
    return noted(await writePages(io, world, pages, shown, hidden, source, input, format, args, r.dropped));
  }

  const diagnostics = strictDiagnostics(shown, args.strict);
  if (bytes === undefined) {
    if (args.json) {
      const options = args.strict ? { rule: diagnosticRule } : undefined;
      emitJson(io, {
        ok: false,
        ...failureFields,
        diagnostics: diagnostics.map((d) => diagnosticToJson(source, d, options)),
        hidden_expected: hidden,
      });
    } else {
      emitDiagnosticsHuman(io, source, diagnostics, args.quiet);
      const n = diagnostics.filter((d) => d.severity === "error").length;
      if (!args.quiet) {
        const reason = n ? `${n} error${n === 1 ? "" : "s"}` : "warnings under --strict";
        io.stderr.write(`✗ compilation failed (${reason})\n`);
      }
    }
    return noted(EXIT.USER);
  }

  // `--json` with no `-o` asked for no file — see {@link jsonNamesNoFile}.
  const noWrite = jsonNamesNoFile(args);
  const out = args.o ?? defaultOut(input, format);
  // `--level 2 -o plan-{level}.svg`: the one storey still fills in the word; the plain target stays plain.
  const target = args.level !== undefined && out.includes("{level}") ? storeyTarget(out, args.level) : out;
  if (!noWrite) {
    const stop = world.checkOutput(io, args, target);
    if (stop !== undefined) return stop;
  }

  // `--error-svg` produced an error-card image for a *broken* plan: write it (so an
  // agent/embed has visual feedback) but keep the user-source exit code and report
  // the diagnostics — a broken plan never counts as a successful compile. With
  // `--json` and no `-o` the card is still *rendered* (so `bytes` is real) and still
  // not written, because no one named a place to put it.
  if (errored) {
    if (noWrite) {
      // nothing on disk: the invocation named no output file
    } else if (target === "-") {
      io.stdout.write(bytes);
    } else {
      try {
        writeOutput(target, bytes, args.o);
      } catch (e) {
        return ioError(io, (e as Error).message, args.json, failureFields);
      }
    }
    if (args.json) {
      const o: Record<string, unknown> = {
        ok: false,
        ...failureFields,
        diagnostics: diagnostics.map((d) =>
          diagnosticToJson(source, d, args.strict ? { rule: diagnosticRule } : undefined),
        ),
        hidden_expected: hidden,
      };
      if (noWrite) {
        o.written = false;
        o.bytes = byteLen(bytes);
      } else if (target !== "-") {
        o.output = resolvePath(target);
        o.bytes = byteLen(bytes);
      }
      emitJson(io, o);
    } else {
      emitDiagnosticsHuman(io, source, diagnostics, args.quiet);
      const n = diagnostics.filter((d) => d.severity === "error").length;
      if (!args.quiet && target !== "-")
        io.stderr.write(`✗ compilation failed (${n} error${n === 1 ? "" : "s"}); wrote error card → ${target}\n`);
    }
    return noted(EXIT.USER);
  }

  if (!noWrite) {
    if (target === "-") {
      io.stdout.write(bytes);
      // The artifact owns stdout. Diagnostics already include any Plan JSON notes.
      emitDiagnosticsHuman(io, source, diagnostics, args.quiet);
      return noted(EXIT.OK);
    }
    try {
      writeOutput(target, bytes, args.o);
    } catch (e) {
      return ioError(io, (e as Error).message, args.json, failureFields);
    }
  }

  const warnings = diagnostics.filter((d) => d.severity === "warning");
  if (args.json) {
    const withCaption = (summary: Summary): void => {
      if (r.combined) applyCaptions(summary, r.combined.captions);
      if (r.caption === undefined) return;
      const selected = summary.levels?.find((l) => l.level === args.level);
      if (selected) selected.caption = r.caption;
      if (selected === summary.levels?.[0]) summary.caption = r.caption;
    };
    emitJson(io, {
      ok: true,
      format,
      // `written: false` takes `output`'s slot when the invocation named no file.
      ...(noWrite ? { written: false } : { output: resolvePath(target) }),
      bytes: byteLen(bytes),
      ...combinedJson(r),
      diagnostics: warnings.map((d) => diagnosticToJson(source, d)),
      hidden_expected: hidden,
      ...(r.dropped ? { dropped: r.dropped } : {}),
      ...summaryKey(io, args, source, input, withCaption, !!r.combined),
    });
  } else {
    emitDiagnosticsHuman(io, source, warnings, args.quiet);
    const len = typeof bytes === "string" ? Buffer.byteLength(bytes) : bytes.length;
    const joined = r.combined ? `levels ${r.levels.join(", ")} in one picture, ` : "";
    if (!args.quiet)
      (isStdoutTarget(target) ? io.stderr : io.stdout).write(
        `✓ ${input} → ${target} (${joined}${len} bytes, ${format.toUpperCase()})\n`,
      );
  }
  return noted(EXIT.OK);
}

/**
 * Write one file per storey of a multi-storey plan: `<stem>.L<level>.<ext>`, derived from
 * the `-o` target (or the default output) so a level's sheet lands exactly where a
 * single-file compile would have put the drawing.
 *
 * The `--json` envelope reports `outputs[]` (every path, in level order) plus a `pages[]`
 * row per storey — there is no single `output`, and inventing one would be a lie. The
 * `summary` stays the whole-plan `describe()`, whose `levels[]` mirrors these pages.
 *
 * With `--json` and no `-o` nothing is written at all ({@link jsonNamesNoFile}): the
 * whole set is rendered and reported (`pages[]` keeps its `level`/`name`/`bytes`), but
 * `outputs[]` and each row's `output` are absent because no such file exists — the
 * envelope says `written: false` instead.
 */
function writePages(
  io: CliIo,
  world: ReturnType<typeof outputWorld>,
  pages: NonNullable<Awaited<ReturnType<typeof renderArtifact>>["pages"]>,
  diagnostics: Diagnostic[],
  hidden: number | undefined,
  source: string,
  input: string,
  format: Format,
  args: Args,
  dropped?: PlanJsonDropped[],
): number {
  const noWrite = jsonNamesNoFile(args);
  const base = args.o ?? defaultOut(input, format);
  // Check every concrete path before the first sheet lands on disk.
  if (!noWrite) {
    for (const p of pages) {
      const stop = world.checkOutput(io, args, storeyTarget(base, p.level));
      if (stop !== undefined) return stop;
    }
  }
  const written: Array<Record<string, unknown>> = [];
  for (const p of pages) {
    const target = storeyTarget(base, p.level);
    if (!noWrite) {
      try {
        writeOutput(target, p.bytes);
      } catch (e) {
        return ioError(io, (e as Error).message, args.json, { format, ...(args.strict ? { strict: true } : {}) });
      }
    }
    written.push({
      level: p.level,
      ...(p.name !== undefined ? { name: p.name } : {}),
      ...(noWrite ? {} : { output: resolvePath(target) }),
      bytes: byteLen(p.bytes),
    });
  }

  // Warnings are per storey (each carries its `level`), so they are reported for the whole
  // set exactly once — a page is not a separate compile.
  const warnings = diagnostics.filter((d) => d.severity === "warning");
  if (args.json) {
    const withCaptions = (summary: Summary): void =>
      applyCaptions(
        summary,
        pages.map((p) => p.caption),
      );
    emitJson(io, {
      ok: true,
      format,
      // `written: false` takes `outputs[]`'s slot when the invocation named no file.
      ...(noWrite ? { written: false } : { outputs: written.map((w) => w.output) }),
      pages: written,
      diagnostics: warnings.map((d) => diagnosticToJson(source, d)),
      hidden_expected: hidden,
      ...(dropped ? { dropped } : {}),
      ...summaryKey(io, args, source, input, withCaptions),
    });
  } else {
    emitDiagnosticsHuman(io, source, warnings, args.quiet);
    if (!args.quiet) {
      for (const w of written) {
        io.stdout.write(
          `✓ ${input} → ${w.output as string} (level ${w.level as number}, ${w.bytes as number} bytes, ${format.toUpperCase()})\n`,
        );
      }
    }
  }
  return EXIT.OK;
}

/**
 * `watch` — the one RESIDENT command: it installs a handle and then owns the process
 * until a signal ends it. Everything else in this CLI is one-shot.
 *
 * It returns {@link RESIDENT} rather than `EXIT.OK` because the dispatcher cannot tell
 * those apart from a number: `process.exit(await cmdWatch(args))` on an `EXIT.OK` would
 * kill the watcher the instant it was installed.
 *
 * Two behaviours here are deliberate, not incidental:
 *
 * - **A failing first compile does not stop the watch.** `cmdCompile`'s exit code is
 *   discarded on purpose: fixing the file and re-saving is the entire point of `watch`,
 *   so a syntax error must leave you watching, not at a shell prompt. The diagnostics
 *   are already on stderr by the time it returns.
 * - **A failing RE-compile does not stop it either.** The listener's promise is caught
 *   here, because an unhandled rejection is a hard process exit in Node ≥ 15 — one
 *   unwritable output (an editor holding the file, a `-o` on a full disk) would
 *   otherwise take down a watcher that is supposed to survive exactly that and let you
 *   save again.
 *
 * Termination is Node's default signal handling, unmodified: SIGINT (the advertised
 * Ctrl+C) and SIGTERM both end the process promptly, and no handler is installed that
 * could swallow either.
 */
export async function cmdWatch(args: Args, io: CliIo): Promise<CommandResult> {
  const input = args._[0];
  // Still a usage error, and still exits 3 — `-` cannot be re-read on every save, and
  // becoming resident over a path that does not exist would watch nothing forever.
  if (!input || input === "-") return usageError(io, "watch needs a file path");
  // A theme `cmdCompile` would refuse is refused here too: its exit code is discarded below, so a
  // bad `--theme` would otherwise leave a watcher running that can never draw.
  // So is a drawing flag `cmdCompile` would refuse for this format (`--annotate` with `-f pdf`).
  const wf = parseFormat({ ...args, format: args.format ?? formatOfOutput(args.o) });
  if (!wf) return usageErrorFor(io, "watch", `unknown format "${displayName(args.format ?? "")}" (use ${FORMAT_LIST})`);
  const conflict = refuseSharedStdout(io, args, "watch");
  if (conflict !== undefined) return conflict;
  if (args.o !== undefined && endsInSeparator(args.o))
    return usageErrorFor(io, "watch", separatorRefusal(displayName(args.o)));
  const refusal = refuseJsonDrawingFlags(io, args, wf, "watch");
  if (refusal !== undefined) return refusal;
  if (args.theme !== undefined) {
    const th = resolveTheme(io, args, wf, "watch");
    if ("code" in th) return th.code;
  }
  await cmdCompile(args, io);
  // ARM THE WATCHER BEFORE ANNOUNCING IT. A save landing between the banner and the
  // watcher's baseline `stat` is folded into that baseline and never produces a change
  // event — silently, and only for the first save. The banner is what a human (and this
  // project's own end-to-end test) treats as "ready", so it must not be printed until the
  // baseline exists: edit fast enough after a premature banner and your first save is
  // ignored.
  //
  // `watchPath` takes that baseline synchronously, inside the call. Node's `fs.watchFile`
  // did NOT, although an earlier fix here assumed it did: it queues its first `stat` on
  // the libuv threadpool and returns, so the banner below could still be printed before
  // the baseline was taken — see `watchPath`.
  //
  // Reproduced deterministically by widening the window: a 1.5 s delay inserted here made
  // `test/cli-commands.test.ts`'s watch case fail every time, and so did keeping the libuv
  // threadpool busy for 1.5 s across a `watchFile` call. `test/watch-arming.test.ts`
  // pins the ordering and the synchronous baseline, so the window cannot be reopened.
  watchPath(resolvePath(input), 300, () => {
    // Nothing reads a re-compile's exit code — the process's own code is decided by the
    // signal that ends it — so the failure is reported and the watch continues.
    void cmdCompile(args, io).catch((e: unknown) => {
      io.stderr.write(`✗ recompile failed: ${e instanceof Error ? e.message : String(e)}\n`);
    });
  });
  if (!args.quiet) io.stderr.write(`watching ${input} … (Ctrl+C to stop)\n`);
  return RESIDENT;
}

/** The two things a watch needs from its environment — injected so a test can drive the interleaving. */
export interface WatchIO {
  /** A fingerprint of the file's current state, or `undefined` when it cannot be stat'ed. */
  stat: (path: string) => string | undefined;
  /** Run `tick` every `ms` until the returned function is called. */
  every: (ms: number, tick: () => void) => () => void;
}

const nodeWatchIO: WatchIO = {
  stat: (path) => {
    try {
      // The fields of libuv's own comparison that a save can move, at nanosecond
      // precision: a same-size save in the same millisecond still moves `mtimeNs` or
      // `ctimeNs`, and an editor's write-and-rename save moves `ino`.
      const s = statSync(path, { bigint: true });
      return `${s.dev}:${s.ino}:${s.mode}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;
    } catch {
      return undefined;
    }
  },
  every: (ms, tick) => {
    const t = setInterval(tick, ms);
    return () => clearInterval(t);
  },
};

/**
 * Call `onChange` whenever `path` changes, polling every `intervalMs`; returns a stop function.
 *
 * The BASELINE IS TAKEN SYNCHRONOUSLY, before this returns, so "the watcher is armed" is
 * true the moment the call is. That is the whole reason this exists instead of
 * `fs.watchFile`: libuv's `uv_fs_poll_start` queues its first `stat` on the threadpool and
 * returns, and that first result becomes the baseline whenever it lands. A save made after
 * `watchFile` returned but before that `stat` ran was folded into the baseline and never
 * reported — on Node 22, a save in the same tick as the call was missed 47 times in 50 —
 * and under CPU contention the `stat` could land after a caller had already seen the banner
 * and saved.
 *
 * A disappearing or reappearing file is a change too (the recompile then reports it), as it
 * was under `watchFile`.
 */
export function watchPath(
  path: string,
  intervalMs: number,
  onChange: () => void,
  io: WatchIO = nodeWatchIO,
): () => void {
  let last = io.stat(path);
  return io.every(intervalMs, () => {
    const now = io.stat(path);
    if (now === last) return;
    last = now;
    onChange();
  });
}

// ---------------------------------------------------------------------------
// preview / batch / md
// ---------------------------------------------------------------------------

/**
 * `preview` — render a PNG an agent can *look at*. PNG-first, default `scale 2`
 * for legibility. Zero-install where the optional `@resvg/resvg-js` binary is
 * present (a normal `npm i`/`npx` installs it); otherwise the failure carries the
 * `E_PNG_DEPENDENCY` code + fix, and `--install` fetches it and retries.
 */
/**
 * `preview --ascii` — the text preview. Compiles to the `txt` backend and prints
 * the plan to stdout (human) or as an `ascii` field (`--json`), following the same
 * result shape as the PNG preview. Zero dependency: an agent gets a legible plan
 * with no raster binary at all.
 */
async function cmdPreviewAscii(io: CliIo, args: Args, input: string): Promise<number> {
  const format: Format = "txt";
  // `--ascii` IS the txt backend, so `--view` is refused here for the same reason
  // `-f txt` is: a projection has no plan for the ASCII room pass to read.
  const rv = resolveView(io, args, format, "preview");
  if ("code" in rv) return rv.code;
  const th = resolveTheme(io, args, format, "preview");
  if ("code" in th) return th.code;
  let source: string;
  try {
    source = readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json, { format });
  }
  const r = await renderArtifact(source, format, args, baseDirOf(io, input), pageSelect(args, "first"), undefined, io);
  if (r.badLevel) return unknownLevel(io, "preview", args.level!, r.levels);
  // The plan compiled and the text renderer failed: its own message, never "your plan is wrong".
  if (r.error) return reportDrawFailure(io, r, args.json, { format });
  if (r.bytes === undefined) {
    if (args.json)
      emitJson(io, { ok: false, format, diagnostics: r.diagnostics.map((d) => diagnosticToJson(source, d)) });
    else {
      emitDiagnosticsHuman(io, source, r.diagnostics, args.quiet);
      if (!args.quiet) io.stderr.write("✗ compilation failed\n");
    }
    return EXIT.USER;
  }
  const ascii = typeof r.bytes === "string" ? r.bytes : Buffer.from(r.bytes).toString("utf8");
  const warnings = r.diagnostics.filter((d) => d.severity === "warning");
  if (args.json) {
    emitJson(io, { ok: true, format, ascii, diagnostics: warnings.map((d) => diagnosticToJson(source, d)) });
  } else {
    io.stdout.write(ascii);
  }
  return EXIT.OK;
}

export async function cmdPreview(args: Args, io: CliIo, preread?: string): Promise<number> {
  const input = args._[0];
  if (!input) return usageError(io, "preview needs an input file (use a path or `-` for stdin)");
  const combineRefusal = refuseCombineLevels(io, args, "png", "preview");
  if (combineRefusal !== undefined) return combineRefusal;
  const conflict = refuseSharedStdout(io, args, "preview");
  if (conflict !== undefined) return conflict;

  if (args.review) {
    // The review sheet draws its own overlay and is a raster of the PLAN, so each of these
    // has nothing to mean beside it: refused rather than silently ignored.
    const clash = args.ascii
      ? "--ascii"
      : args.view !== undefined
        ? "--view"
        : args.overlay !== undefined
          ? "--overlay"
          : args.theme !== undefined
            ? "--theme"
            : undefined;
    if (clash)
      return usageErrorFor(
        io,
        "preview",
        `--review cannot be combined with ${clash} — the review sheet is a PNG of the plan with its own access-graph overlay`,
      );
    return cmdPreviewReview(io, args, input);
  }
  // `--ascii`: a zero-install text preview an agent can read straight from stdout,
  // no raster dependency. Reuses the same `renderAscii` backend as `-f txt`.
  if (args.ascii) return cmdPreviewAscii(io, args, input);

  const format: Format = "png";
  const rv = resolveView(io, args, format, "preview");
  if ("code" in rv) return rv.code;
  const th = resolveTheme(io, args, format, "preview");
  if ("code" in th) return th.code;
  // Read before the default below: the joined picture has a default width of its own.
  const select: PageSelect = args.combineLevels ? { combine: true, width: args.width } : pageSelect(args, "first");
  // Target a sensible on-screen size by default: the native render is high-res
  // (thousands of px), so render the page at PNG_PREVIEW_WIDTH px wide unless the caller set
  // an explicit width/scale. That keeps the PNG legible *and* small enough for an
  // agent's vision to ingest without heavy downscaling.
  if (args.width === undefined && (args.scale === undefined || !(args.scale > 0))) args.width = PNG_PREVIEW_WIDTH;
  if (args.scale === undefined || !(args.scale > 0)) args.scale = 1;

  let source: string;
  try {
    // `--review` hands over the source it already read: stdin cannot be read twice.
    source = preread ?? readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json, { format });
  }

  // Multi-storey: preview the storey `--level` names, else the lowest (page 1). With
  // `--view` there is one page — the whole building — so `--level` has nothing to narrow.
  const world = outputWorld(baseDirOf(io, input));
  const r = await renderArtifact(source, format, args, world, select, rv.view, io);
  if (r.badTarget === "tooManyLevels") return tooManyLevels(io, "preview", r.levels);
  if (r.badLevel) return unknownLevel(io, "preview", args.level!, r.levels);

  if (r.error) return reportDrawFailure(io, r, args.json, { format });

  if (r.bytes === undefined) {
    if (args.json)
      emitJson(io, { ok: false, format, diagnostics: r.diagnostics.map((d) => diagnosticToJson(source, d)) });
    else {
      emitDiagnosticsHuman(io, source, r.diagnostics, args.quiet);
      if (!args.quiet) io.stderr.write("✗ compilation failed\n");
    }
    return EXIT.USER;
  }

  const errored = hasErrors(r.diagnostics);

  const target = args.o ?? defaultOut(input, format);
  const stop = world.checkOutput(io, args, target);
  if (stop !== undefined) return stop;

  // `--error-svg`: rasterized error-card PNG for a broken plan — write it, but keep
  // the user-source exit code and report the diagnostics.
  if (errored) {
    if (target === "-") {
      io.stdout.write(r.bytes);
    } else {
      try {
        writeOutput(target, r.bytes, args.o);
      } catch (e) {
        return ioError(io, (e as Error).message, args.json, { format });
      }
    }
    if (args.json) {
      const o: Record<string, unknown> = {
        ok: false,
        format,
        diagnostics: r.diagnostics.map((d) => diagnosticToJson(source, d)),
      };
      if (target !== "-") {
        o.output = resolvePath(target);
        o.bytes = typeof r.bytes === "string" ? Buffer.byteLength(r.bytes) : r.bytes.length;
      }
      emitJson(io, o);
    } else {
      emitDiagnosticsHuman(io, source, r.diagnostics, args.quiet);
      if (!args.quiet && target !== "-") io.stderr.write(`✗ compilation failed; wrote error card → ${target}\n`);
    }
    return EXIT.USER;
  }

  if (target === "-") {
    io.stdout.write(r.bytes);
    if (!args.quiet) emitGlyphWarnings(io, r.diagnostics);
    return EXIT.OK;
  }
  try {
    writeOutput(target, r.bytes, args.o);
  } catch (e) {
    return ioError(io, (e as Error).message, args.json, { format });
  }

  const bytes = typeof r.bytes === "string" ? Buffer.byteLength(r.bytes) : r.bytes.length;
  const warnings = r.diagnostics.filter((d) => d.severity === "warning");
  if (args.json) {
    emitJson(io, {
      ok: true,
      format,
      output: resolvePath(target),
      bytes,
      width: r.combined?.png_width ?? args.width ?? null,
      scale: args.scale,
      ...combinedJson(r),
      diagnostics: warnings.map((d) => diagnosticToJson(source, d)),
    });
  } else {
    emitDiagnosticsHuman(io, source, warnings, args.quiet);
    const px = r.combined?.png_width ?? args.width;
    const joined = r.combined ? `levels ${r.levels.join(", ")} in one picture, ` : "";
    if (!args.quiet)
      (isStdoutTarget(target) ? io.stderr : io.stdout).write(
        `✓ ${input} → ${target} (${joined}${bytes} bytes, PNG${px ? ` ${px}px` : ""}@${args.scale}x)\n`,
      );
  }
  return EXIT.OK;
}

/**
 * `preview --review` (plan-soundness PS5.4): the review sheet ({@link buildReviewSheet}) as a
 * PNG — the plan with its access graph, every warned element ringed and numbered, the legend
 * and the close-up strip. It consumes `compile()` and `lint()` and feeds neither; the plain
 * `preview` path above is untouched. A broken plan takes `preview`'s own failure path (with
 * `--error-svg`, its error card). Default output `<name>.review.png`, beside the plain preview.
 */
async function cmdPreviewReview(io: CliIo, args: Args, input: string): Promise<number> {
  const format: Format = "png";
  let source: string;
  try {
    source = readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json, { format });
  }
  const world = outputWorld(baseDirOf(io, input));
  const width = args.width !== undefined && args.width > 0 ? args.width : undefined;
  const sheet = buildReviewSheet(source, {
    world,
    ...(args.level !== undefined ? { level: args.level } : {}),
    ...(width !== undefined ? { width } : {}),
  });
  const target = args.o ?? defaultOut(input, format).replace(/\.png$/, ".review.png");
  if ("kind" in sheet) {
    if (sheet.kind === "badLevel") return unknownLevel(io, "preview", args.level!, sheet.levels);
    // A broken plan: exactly what `preview` does with it (diagnostics, exit 2, the error card).
    return cmdPreview({ ...args, review: false, o: target }, io, source);
  }
  const stop = world.checkOutput(io, args, target);
  if (stop !== undefined) return stop;
  const scale = args.scale !== undefined && args.scale > 0 ? args.scale : 1;
  const warnings: Diagnostic[] = [];
  const onDiagnostic = collectInto(warnings, sheet.level);
  let bytes: Uint8Array;
  try {
    bytes = await runWithInstall(
      io,
      () => renderPngFromSvg(sheet.svg, { scale, onDiagnostic }),
      "@resvg/resvg-js",
      args,
    );
  } catch (e) {
    return reportDrawFailure(io, drawFailure(e), args.json, { format });
  }
  if (target === "-") {
    io.stdout.write(bytes);
    if (!args.quiet) emitGlyphWarnings(io, warnings);
    return EXIT.OK;
  }
  try {
    writeOutput(target, bytes, args.o);
  } catch (e) {
    return ioError(io, (e as Error).message, args.json, { format });
  }
  // What plain `preview` reports: compile()'s warnings (every storey), then the render's own.
  const reported = [...sheet.diagnostics, ...warnings].filter((d) => d.severity === "warning");
  if (!args.json) emitDiagnosticsHuman(io, source, reported, args.quiet);
  let ringed = 0;
  for (const m of sheet.marks) {
    if (m.ringed.length) ringed++;
    if (!args.json && !args.quiet && m.expectation) io.stderr.write(`#${m.n} [${m.code}] ${reviewMessage(m)}\n`);
  }
  if (args.json) {
    emitJson(io, {
      ok: true,
      format,
      review: true,
      output: resolvePath(target),
      bytes: bytes.length,
      width: width ?? null,
      scale,
      ...(sheet.level !== undefined ? { level: sheet.level } : {}),
      rings: ringed,
      marks: sheet.marks,
      crops: sheet.crops,
      cropsOmitted: sheet.cropsOmitted,
      diagnostics: reported.map((d) => diagnosticToJson(source, d)),
    });
  } else if (!args.quiet) {
    (isStdoutTarget(target) ? io.stderr : io.stdout).write(
      `✓ ${input} → ${target} (review sheet: ${sheet.marks.length} flagged, ${ringed} ringed, ${sheet.crops.length} close-up${sheet.crops.length === 1 ? "" : "s"}; ${bytes.length} bytes)\n`,
    );
  }
  return EXIT.OK;
}

/**
 * `batch` — render many `.arch` files in one call, concurrently. Stable array
 * JSON shape (`{ ok, results: [...] }`) so an agent can render design variants and
 * read every outcome at once. `-o <dir>` directs outputs into a directory; `-j`
 * caps concurrency (default: CPU count).
 */
export async function cmdBatch(args: Args, io: CliIo): Promise<number> {
  const inputs = args._;
  if (inputs.length === 0) return usageError(io, "batch needs at least one input file");
  const format = parseFormat(args);
  if (!format) return usageError(io, `unknown format "${args.format}" (use ${FORMAT_LIST})`);
  const jsonRefusal = refuseJsonDrawingFlags(io, args, format, "batch");
  if (jsonRefusal !== undefined) return jsonRefusal;
  const th = resolveTheme(io, args, format, "batch");
  if ("code" in th) return th.code;
  // `batch -o` is an output DIRECTORY and `batch` writes one file per input, so there is
  // no single stream `-` could mean — with or without `--json`. It used to be dropped on
  // the floor (outputs landing next to each input, unannounced); say so instead.
  if (args.o === "-")
    return usageErrorFor(
      io,
      "batch",
      "`-o -` is not a batch target: -o takes an output DIRECTORY and batch writes one file per input — give a directory, or omit -o to write alongside each input",
    );

  const outDir = args.o;
  const targetFor = (input: string): string =>
    outDir ? resolvePath(outDir, basename(input).replace(/\.arch$/i, "") + "." + format) : defaultOut(input, format);

  // Two inputs that name one output file (`a/plan.arch` and `b/plan.arch` under one `-o`,
  // or one input given twice) used to be written in turn, the last silently replacing the
  // rest. Refuse before anything is written. Paths are compared without case, because on
  // a case-insensitive filesystem (Windows, macOS) `Plan.svg` and `plan.svg` are one file,
  // and the answer must not depend on where the batch runs.
  const claimed = new Map<string, string>();
  for (const input of inputs) {
    const target = resolvePath(targetFor(input));
    const key = target.toLowerCase();
    const first = claimed.get(key);
    if (first !== undefined)
      return usageErrorFor(
        io,
        "batch",
        `${first} and ${input} would both write ${target}, and the second would replace the first — rename one of them, or render them in separate batch runs with different -o directories`,
      );
    claimed.set(key, input);
  }

  const jobs = args.jobs && args.jobs > 0 ? args.jobs : Math.min(cpus().length, inputs.length);
  const results = await runPool(
    inputs.map((input) => () => compileToFile(io, input, format, args, targetFor(input))),
    jobs,
  );

  const exit = aggregateExit(results);
  if (args.json) {
    emitJson(io, { ok: exit === EXIT.OK, results: results.map(perFileJson) }, aggregateKind(results, exit));
  } else if (!args.quiet) {
    for (const r of results) {
      if (format === "png" || format === "pdf") emitGlyphWarnings(io, r.diagnostics, r.input);
      if (r.ok) io.stdout.write(`✓ ${r.input} → ${r.output} (${r.bytes} bytes, ${format.toUpperCase()})\n`);
      else {
        const card = r.output ? `; wrote error card → ${r.output}` : "";
        io.stderr.write(`✗ ${r.input}: ${r.error ?? "compilation failed"}${card}\n`);
      }
    }
  }
  // What `-f json` left out, as `compile` says it: one stderr line each, never a diagnostic.
  if (!args.quiet) for (const r of results) if (r.ok) for (const n of r.notes ?? []) io.stderr.write(`${n}\n`);
  return exit;
}

/** The original opener carries all the flags. ArchBlock.info historically holds only the language. */
async function renderBlock(
  md: string,
  b: ArchBlock,
  format: "svg" | "png",
  args: Args,
  world: ReturnType<typeof outputWorld>,
  io: CliIo,
): Promise<Rendered> {
  const start = b.range[0];
  const level = levelOf([md.slice(start, md.indexOf("\n", start))]);
  // Match the plugins' exact spelling, including negative storeys. An impossible selection lets
  // compile errors take precedence and never renders the lowest storey for an invalid flag.
  const n = Number(level);
  const valid = Number.isInteger(n) && String(n) === level;
  const page = level === undefined ? "first" : { level: valid ? n : NaN };
  const r = await renderArtifact(b.source, format, args, world, page, undefined, io);
  if (!r.badLevel) return r;
  const error = !valid
    ? "level= needs a whole storey number, for example level=2"
    : r.levels.length
      ? `level="${level}" is not a storey of this plan (its levels are ${echoList(r.levels)})`
      : `level="${level}" cannot be drawn because this plan has no level blocks`;
  if (!args.json) io.stderr.write(`error: block ${b.index + 1}: ${error}\n`);
  return { ...r, error };
}

/** Alt text for an embedded block's image link. */
function blockAlt(index: number): string {
  return `Floor plan ${index + 1}`;
}

/**
 * `md` — render every ` ```arch ` block in a Markdown file to an image and rewrite
 * each block to an image link (mermaid-cli's markdown mode). Images are written
 * next to the output `.md` as `<name>-<n>.<ext>`. A block that fails to render is
 * left untouched in the output.
 */
export async function cmdMd(args: Args, io: CliIo): Promise<number> {
  const input = args._[0];
  if (!input) return usageError(io, "md needs a Markdown file");
  // Route through the one shared `-f` parser (so an unknown id gets the same
  // full-format-list error every other command gives), then narrow to the subset
  // `md` can actually embed as an image link.
  const format = parseFormat(args);
  if (!format) return usageError(io, `unknown format "${args.format}" (use ${FORMAT_LIST})`);
  if (format !== "svg" && format !== "png") return usageError(io, `md supports -f svg or png (got "${format}")`);
  const drawingRefusal = refuseJsonDrawingFlags(io, args, format, "md");
  if (drawingRefusal !== undefined) return drawingRefusal;
  const th = resolveTheme(io, args, format, "md");
  if ("code" in th) return th.code;
  const conflict = refuseSharedStdout(io, args, "md");
  if (conflict !== undefined) return conflict;
  if (args.inPlace) return mdInPlace(args, io, input, format);
  if (args.expectedHash !== undefined || Object.hasOwn(args, "expectedHash"))
    return usageErrorFor(io, "md", "--expected-hash guards the file --in-place rewrites; add --in-place");

  let md: string;
  try {
    md = readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json);
  }

  // Output target: default `<name>.out.md` (`-o -` streams it, and cannot be combined
  // with `--json` — rejected above).
  const target = args.o ?? (input === "-" ? "out.md" : resolvePath(input).replace(/\.md$/i, "") + ".out.md");
  // Resolving drops a trailing separator, so `-o dir/` is refused before any image is written.
  if (target !== "-" && endsInSeparator(target)) return ioError(io, separatorRefusal(target), args.json);
  const outAbs = target === "-" ? resolvePath("out.md") : resolvePath(target);
  const outDir = dirname(outAbs);
  const outBase = basename(outAbs).replace(/\.[^.]+$/, "");
  const world = outputWorld(baseDirOf(io, input));

  const blocks = extractArchBlocks(md);
  const replacements: Array<string | undefined> = [];
  const images: PerFile[] = [];

  for (const b of blocks) {
    const imgName = `${outBase}-${b.index + 1}.${format}`;
    const r = await renderBlock(md, b, format, args, world, io);
    const stop = world.checkOutput(io, args, target);
    if (stop !== undefined) return stop;
    if (r.error || r.bytes === undefined) {
      images.push({
        input: `block ${b.index + 1}`,
        ok: false,
        format,
        error: r.error,
        errorCode: r.errorCode,
        renderFailure: r.badLevel ? "arguments" : renderFailure(r),
        diagnostics: r.diagnostics,
        source: b.source,
      });
      replacements[b.index] = undefined; // leave the failing block in place
      continue;
    }
    const imageStop = world.checkOutput(io, args, resolvePath(outDir, imgName));
    if (imageStop !== undefined) return imageStop;
    try {
      writeOutput(resolvePath(outDir, imgName), r.bytes);
    } catch (e) {
      images.push({
        input: `block ${b.index + 1}`,
        ok: false,
        format,
        error: (e as Error).message,
        diagnostics: r.diagnostics,
        source: b.source,
      });
      replacements[b.index] = undefined;
      continue;
    }
    const bytes = typeof r.bytes === "string" ? Buffer.byteLength(r.bytes) : r.bytes.length;
    // With `--error-svg`, a broken block still produced bytes (an error card): the
    // image is written and the block rewritten to it, but `ok` reflects that the
    // block errored, so the aggregate exit code stays a user-source error.
    images.push({
      input: `block ${b.index + 1}`,
      ok: !hasErrors(r.diagnostics),
      format,
      output: resolvePath(outDir, imgName),
      bytes,
      diagnostics: r.diagnostics,
      source: b.source,
    });
    const image = `![${blockAlt(b.index)}](${inPlaceImageTarget(outBase, b.index + 1, format)})`;
    replacements[b.index] = args.keepSource ? keepSourceReplacement(md, b, image) : image;
  }

  const rewritten = rewriteMarkdown(md, blocks, replacements);
  if (target === "-") {
    io.stdout.write(rewritten);
  } else {
    try {
      writeOutput(outAbs, rewritten, args.o);
    } catch (e) {
      return ioError(io, (e as Error).message, args.json);
    }
  }

  const exit = aggregateExit(images);
  if (args.json) {
    emitJson(
      io,
      {
        ok: exit === EXIT.OK,
        output: target === "-" ? null : outAbs,
        blocks: blocks.length,
        images: images.map(perFileJson),
      },
      aggregateKind(images, exit),
    );
  } else if (!args.quiet) {
    const rendered = images.filter((i) => i.ok).length;
    (isStdoutTarget(target) ? io.stderr : io.stdout).write(
      `✓ ${input} → ${target} (${blocks.length} block${blocks.length === 1 ? "" : "s"}, ${rendered} rendered)\n`,
    );
  }
  return exit;
}

/**
 * `md --in-place` (card EMB.15): update the Markdown file itself, so a README keeps its ` ```arch `
 * blocks and shows each plan above its block. Every block is folded under its image the way
 * `--keep-source` folds it; a block already folded (by an earlier run or by hand) keeps its fold
 * and only its image line is written again (`inPlaceEdit`, `src/markdown.ts`). Images are
 * `<name>-<n>.<ext>` next to the file, named by the block's position and never by its content.
 *
 * A second run with no source change writes nothing: an image is written only when its bytes
 * differ from the file already there, and the Markdown only when its text changed. A file whose
 * every line ends in CRLF is edited as LF text and written back with CRLF, so the lines a run adds
 * match the file's own. A block that fails to render stays as it is (with `--error-svg` its image
 * is the error card). The write goes through the in-place guard (`src/cli/source-hash.ts`):
 * every block is rendered first, then `--expected-hash` is checked again just before the first
 * image is written (a file stale by then is refused with nothing written) and once more before
 * the Markdown (a file changed in between keeps its Markdown; images already written stay). An
 * image that cannot be written drops its block's edit and ends the run with exit 1, so the
 * Markdown never links a missing or stale image. A file that is not valid UTF-8 is refused (writing it back as text would replace its
 * undecodable bytes). Image link targets are percent-encoded where CommonMark needs it, so
 * `plan(1).md` still links its images (`inPlaceImageTarget`).
 */
async function mdInPlace(args: Args, io: CliIo, input: string, format: "svg" | "png"): Promise<number> {
  if (input === "-") return usageErrorFor(io, "md", "--in-place rewrites a file by path, and stdin (`-`) is not one");
  if (args.o !== undefined) return usageErrorFor(io, "md", "--in-place writes the input file itself; drop -o");
  const read = readGuarded(io, args, "md", input);
  if ("code" in read) return read.code;

  // The file is written back as text, so a file that is not valid UTF-8 would have every
  // undecodable byte replaced: refuse it before anything is written.
  if (sha256Hex(read.source) !== read.hash)
    return ioError(
      io,
      `${input} is not valid UTF-8; md --in-place rewrites only UTF-8 files, and nothing was written`,
      args.json,
    );
  const crlf = read.source.includes("\r\n") && !/(^|[^\r])\n/.test(read.source);
  const md = crlf ? read.source.replace(/\r\n/g, "\n") : read.source;
  const mdAbs = resolvePath(input);
  const dir = dirname(mdAbs);
  const base = basename(mdAbs).replace(/\.[^.]+$/, "");
  const world = outputWorld(baseDirOf(io, input));
  const isOwnImage = (target: string): boolean => isInPlaceImageTarget(base, target);

  const blocks = extractArchBlocks(md);
  const edits: InPlaceEdit[] = [];
  const images: PerFile[] = [];
  const pending: Array<{ abs: string; bytes: Buffer; index: number; edit: InPlaceEdit }> = [];

  // Render every block first; nothing is written until the file is checked unchanged.
  for (const b of blocks) {
    const imgAbs = resolvePath(dir, `${base}-${b.index + 1}.${format}`);
    const r = await renderBlock(md, b, format, args, world, io);
    if (r.error || r.bytes === undefined) {
      images.push({
        input: `block ${b.index + 1}`,
        ok: false,
        format,
        error: r.error,
        errorCode: r.errorCode,
        renderFailure: r.badLevel ? "arguments" : renderFailure(r),
        diagnostics: r.diagnostics,
        source: b.source,
      });
      continue; // the block, and any image it already has, stay as they are
    }
    const bytes = typeof r.bytes === "string" ? Buffer.from(r.bytes, "utf8") : Buffer.from(r.bytes);
    let same = false;
    try {
      same = readFileSync(imgAbs).equals(bytes);
    } catch {
      same = false; // no image yet
    }
    const edit = inPlaceEdit(md, b, inPlaceImageTarget(base, b.index + 1, format), blockAlt(b.index), isOwnImage);
    edits.push(edit);
    if (!same) pending.push({ abs: imgAbs, bytes, index: images.length, edit });
    images.push({
      input: `block ${b.index + 1}`,
      ok: !hasErrors(r.diagnostics),
      format,
      output: imgAbs,
      bytes: bytes.length,
      diagnostics: r.diagnostics,
      source: b.source,
    });
  }

  // With `--expected-hash`, the file must still be the revision it names before the first image
  // is written (and `writeBack` checks again before the Markdown).
  if (pending.length > 0 || applyEdits(md, edits) !== md) {
    const stop = read.recheck();
    if (stop !== undefined) return stop;
  }
  const updated: string[] = [];
  const failed = new Set<InPlaceEdit>();
  for (const p of pending) {
    const stop = world.checkOutput(io, args, p.abs);
    if (stop !== undefined) return stop;
    try {
      writeOutput(p.abs, p.bytes);
      updated.push(p.abs);
    } catch (e) {
      // The image was not written: its block's edit is dropped too, so the Markdown never links
      // an image that is missing or stale, and the run ends as an IO error.
      failed.add(p.edit);
      const row = images[p.index]!;
      images[p.index] = { ...row, ok: false, output: undefined, bytes: undefined, error: (e as Error).message };
    }
  }
  const rewritten = applyEdits(
    md,
    edits.filter((e) => !failed.has(e)),
  );
  const changed = rewritten !== md;
  let writtenHash: string | undefined;
  if (changed) {
    const out = crlf ? rewritten.replace(/\n/g, "\r\n") : rewritten;
    const w = writeBack({ io, args, read, target: input, bytes: out });
    if ("code" in w) return w.code;
    writtenHash = sha256Hex(out);
  }

  const exit = failed.size > 0 ? EXIT.INTERNAL : aggregateExit(images);
  if (args.json) {
    emitJson(
      io,
      {
        ok: exit === EXIT.OK,
        output: mdAbs,
        blocks: blocks.length,
        changed,
        updated_images: updated,
        source_hash: read.hash,
        ...(writtenHash === undefined ? {} : { written_hash: writtenHash }),
        images: images.map(perFileJson),
      },
      aggregateKind(images, exit),
    );
  } else if (!args.quiet) {
    const rendered = images.filter((i) => i.ok).length;
    const what =
      changed || updated.length > 0 ? `${updated.length} image${updated.length === 1 ? "" : "s"} updated` : "unchanged";
    io.stdout.write(
      `✓ ${input} (${blocks.length} block${blocks.length === 1 ? "" : "s"}, ${rendered} rendered, ${what})\n`,
    );
  }
  return exit;
}
