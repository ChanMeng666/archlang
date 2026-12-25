/**
 * `transform <file.arch> --scale <k> [--keep <id,…>]`: scale a whole plan in one command (card RM9.7).
 * The rewrite is `scaleSource` (`./transform.ts`); this command reads the file under `--expected-hash`,
 * compiles both texts, compares them with `impact()` and writes the result the way `fix` and `finish`
 * do: in place by default, with a diff on stderr, `--dry-run`, `--backup` and `-o`.
 *
 * It refuses, writing nothing (exit 2), when the plan or the result does not compile, when a hard
 * `keep` that held is broken, when an element named by `--keep` changes, and, with no `--keep` and no
 * rounding, when a room's outline is not the old one times the factor. The `impact` report is in every
 * answer that got as far as the comparison, a refusal included.
 */

import { compile, describe, diagnosticToJson, impact, parseLockList, unifiedDiff } from "../index.js";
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

type Refused =
  | "invalid-text"
  | "compile-error"
  | "keep-broken"
  | "keep-changed"
  | "keep-unknown"
  | "not-uniform"
  | "comparison-failed";

/** The first room whose box is not the old one times `k`, when nothing was rounded and nothing kept. */
function unevenRoom(
  before: string,
  after: string,
  k: number,
  world: ReturnType<typeof makeNodeWorld>,
): string | undefined {
  const boxes = (text: string): Map<string, { x: number; y: number; w: number; h: number }> =>
    new Map(describe(text, { world }).rooms.map((r) => [r.id, r.bbox]));
  const [a, b] = [boxes(before), boxes(after)];
  for (const [id, box] of a) {
    const now = b.get(id);
    if (!now) return id;
    for (const key of ["x", "y", "w", "h"] as const) if (Math.abs(now[key] - box[key] * k) > 0.5) return id;
  }
  return undefined;
}

/** `transform <file.arch> --scale <k>`: exit 0 with the scaled source, 2 on a refusal, 3 on bad usage, 4 on a changed file. */
export function cmdTransform(args: Args, io: CliIo): number {
  const usage = (message: string): number => usageErrorFor(io, "transform", message);
  const input = args._[0];
  if (!input) return usage("missing input file (use a path or `-` for stdin)");
  if (args._.length > 1) return usage(`transform takes one file, got also "${args._[1]}"`);
  if (args.repeatedFlags) return usage(`${args.repeatedFlags[0]} is given more than once`);
  if (args.scale === undefined)
    return usage("transform needs --scale <k>, the factor every length is multiplied by (e.g. --scale 0.9)");
  const factor = String(args.scale);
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
    more: { line?: number; report?: ImpactReport; lines?: string[]; kind?: "source" | "arguments" } = {},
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

  const report = impact(source, draft.source, {
    world,
    ...(draft.kept_elements.length > 0 ? { lock: draft.kept_elements } : {}),
  });
  const summary = report.summary.map((line) => `  ${line}`);
  const broke = report.diagnostics.broke;
  const newErrors = broke.filter((d) => d.severity === "error");
  if (!report.ok || newErrors.length > 0)
    return refuse(
      "compile-error",
      `the scaled plan does not compile (${plural(newErrors.length, "error")}): a size that stays no longer fits where the plan shrank or grew`,
      { report, lines: newErrors.map((d) => `  ${d.code}: ${d.message}`) },
    );
  if (report.lock && !report.lock.ok) {
    const { violations, refused } = report.lock;
    const lines = [...violations, ...refused].map((v) => `  ${v.id}: ${v.message}`);
    return violations.length > 0 || refused.length === 0
      ? refuse(
          "keep-changed",
          `an element named by --keep would change: ${violations.map((v) => v.id).join(", ") || "the comparison did not finish"}`,
          { report, lines, kind: "arguments" },
        )
      : refuse(
          "keep-unknown",
          `--keep names an element that cannot be checked: ${refused.map((v) => v.id).join(", ")}`,
          { report, lines, kind: "arguments" },
        );
  }
  const brokenKeeps = (report.keeps?.broke ?? []).filter((keepRow) => keepRow.grade === "hard");
  if (brokenKeeps.length > 0)
    return refuse(
      "keep-broken",
      `${plural(brokenKeeps.length, "hard `keep`")} would break: a \`keep\`'s numbers are never rewritten, so change the keep or the factor`,
      { report, lines: summary },
    );
  if (keep.length === 0 && draft.numbers.rounded === 0) {
    const room = unevenRoom(source, draft.source, k, world);
    if (room !== undefined)
      return refuse(
        "not-uniform",
        `room "${room}" would not be its old outline times ${factor}: a number it depends on stays, or is written where this command does not read it`,
        { report, lines: summary },
      );
  }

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
  if (numbers.rounded > 0)
    lines.push(
      `  ${plural(numbers.rounded, "number")} rounded to ${numbers.snap_mm} mm (by up to ${numbers.max_rounding_mm} mm): the plan is not exactly × ${factor}`,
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
