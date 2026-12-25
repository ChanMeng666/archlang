/**
 * `edit` — change one room's width by replacing one number, through the library's `edit()` (card AF13),
 * and hand the new source back. It never writes a file and takes no flag that would: whoever holds the
 * plan decides whether to keep the result. Once a request reaches the library, `--json` is the MCP `edit`
 * tool's answer, `source_hash` and `output_hash` included (`test/cli-edit.test.ts` compares the two case
 * by case), except that:
 *  - a plan with an `import` is refused without `diagnostics`. The library compiles without a file system,
 *    so they say that the module cannot be found, which is false of a file beside the plan;
 *  - a file that is not UTF-8 is refused as `invalid-text`, a fault of the source. MCP receives text;
 *  - no reply is refused for its size.
 * These never reach the library here:
 *  - another revision of the file is `E_STALE_SOURCE` with exit 4, as in every command that takes
 *    `--expected-hash`; it carries `written` and MCP's `reason`, but no `locks`;
 *  - an empty `--lock`, a malformed hash and an empty `--room`, `--set`, `--old` or `--via` are bad usage
 *    (exit 3), where MCP answers with the library's refusal.
 */

import { diagnosticToJson, edit, parseLockList } from "../index.js";
import type { EditRequest, EditResult } from "../index.js";
import { type Args, type CliIo, EXIT, emitDiagnosticsHuman, emitJson, hasErrors, usageErrorFor } from "./io.js";
import { readGuarded, sha256Hex } from "./source-hash.js";
import { plural } from "./summary.js";

type Refusal = Extract<EditResult, { ok: false }>;
type Report = NonNullable<Refusal["impact"]>;

/** The refusals that are the plan's fault, when raised on the file's own text; every other is the call's. */
const PLAN_REASONS: ReadonlySet<Refusal["reason"]> = new Set(["compile-error", "imports", "levels"] as const);

/** What each refusal says on stderr. `--json` gives the bare `reason`, as the MCP tool does, and the
 *  library's own `error` sentence beside `unsupported-shape`. */
const SAID: Record<Refusal["reason"], string | ((r: Refusal) => string)> = {
  "changed-draft": "the text is not the one this change was chosen from: read the plan again",
  "invalid-text": "the text is not valid UTF-8, so its positions could not be reported",
  "unsupported-field":
    "--set takes `size.w=` and the new width, e.g. `--set size.w=3200`; no other field can be edited",
  "room-id": "no single room is written with this `id=`: write a unique `id=` on the room first",
  "not-root":
    "the room is written inside a component, a loop, a branch or a zone; only one directly in the plan can be edited",
  imports: "a plan with an `import` cannot be edited: the hash of this file does not cover the imported one",
  levels: "a plan with `level` blocks cannot be edited: locks are checked on the lowest storey only",
  "unsupported-shape": (r) => r.error ?? "",
  "duplicate-clause": "a clause is written twice on the room: remove one first",
  parameter: (r) =>
    `the width reads the name \`${r.parameter ?? ""}\`: pass \`--via ${r.parameter ?? ""}\` if everything that reads it may move`,
  "via-mismatch": (r) =>
    `the width does not read the name given as --via${r.parameter ? `, but \`${r.parameter}\`` : ""}`,
  "ambiguous-parameter": "the parameter is also assigned or shadowed elsewhere, so what reads it is not certain",
  "diagnostic-limit": "the plan has more warnings than the compiler lists, so a read of the parameter could be hidden",
  "unreported-read": "the parameter also decides something the comparison has no row for",
  "unread-word": (r) => `\`${r.word ?? ""}\` is also written where nothing proves that it does not read the parameter`,
  expression:
    "the width, or the `let` it reads, is not one plain whole number written before it is used: there is no single number to replace",
  "unexpected-via": "the width is written as a number: leave out --via",
  "changed-number": "--old is not the number written now: read the plan again",
  "invalid-literal": "widths are whole millimetres above zero, in digits only",
  "out-of-range": "the width is outside the range the model can hold",
  unchanged: "the new width is the one already written",
  "grid-snapped": "a width is off the plan's `grid`, so the room would not be as wide as written",
  "compile-error": (r) => (r.side === "candidate" ? "the edited plan does not compile" : "the plan does not compile"),
  "empty-lock": "--lock names no id",
  "invalid-lock": "--lock takes written ids",
  "comparison-failed": "the plan before and after could not be compared",
  "lock-changed": "a locked element would change",
  "lock-unchecked": "a locked id could not be checked",
  "unreported-wall": (r) => `the wall "${r.wall ?? ""}" would change in a way the comparison does not report`,
  "step-limit": "the plan is too large for this check",
};

const without = (rows: readonly object[], key: string): object[] =>
  rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== key)));

/**
 * A refusal's comparison without its positions in the edited text, which the refusal withholds: a lock's
 * `after` and a keep's `span`. A removed keep's `span` stays, being measured in the file's own text.
 */
function withoutEditedSpans(report: Report): object {
  const { lock, keeps } = report;
  return {
    ...report,
    ...(keeps
      ? {
          keeps: {
            ...keeps,
            broke: without(keeps.broke, "span"),
            held: without(keeps.held, "span"),
            healed: without(keeps.healed, "span"),
            added: without(keeps.added, "span"),
          },
        }
      : {}),
    ...(lock
      ? { lock: { ...lock, violations: without(lock.violations, "after"), refused: without(lock.refused, "after") } }
      : {}),
  };
}

/** The lines both outcomes share: what became of each lock, every read of the parameter, what moved. */
function comparison(r: EditResult): string[] {
  const lines: string[] = [];
  if (r.locks.requested) {
    for (const column of ["unchanged", "changed", "unchecked"] as const) {
      const ids = r.locks[column];
      if (ids.length) lines.push(`  locked, ${column}: ${ids.join(", ")}`);
    }
  }
  const via = r.ok ? r.target.via : r.parameter;
  // A statement that reads it twice is listed once.
  const reads = (r.reads ?? []).map(
    (read) => `  ${via ?? "the parameter"} is read on line ${read.line} (${read.kind})`,
  );
  for (const line of new Set(reads)) lines.push(line);
  for (const line of r.impact?.summary ?? []) lines.push(`  ${line}`);
  return lines;
}

/**
 * How many hard keeps the edit touched and leaves broken. They do not stop it. A keep that reads the
 * parameter is refused before this, so none is ever listed as added or under two grades.
 */
const brokenKeeps = (r: EditResult): number => (r.impact?.keeps?.broke ?? []).filter((k) => k.grade === "hard").length;

/** `edit <file.arch>`: exit 0 with the new source, 2 on a refusal, 3 on bad usage, 4 on a changed file. */
export function cmdEdit(args: Args, io: CliIo): number {
  const usage = (message: string): number => usageErrorFor(io, "edit", message);
  const input = args._[0];
  if (!input) return usage("missing input file");
  if (args._.length > 1) return usage(`edit takes one file, got also "${args._[1]}"`);
  if (input === "-") return usage("edit takes a file, not stdin: --expected-hash names a revision of a file");
  // Everywhere else the last of two values stands. Here that would edit by a value nobody chose.
  if (args.repeatedFlags) return usage(`${args.repeatedFlags[0]} is given more than once`);
  const { room, set, old, via } = args;
  if (!room) return usage("edit needs --room <id>, the id written on the room");
  if (!set) return usage("edit needs --set size.w=<mm>, the new width");
  if (!old) return usage("edit needs --old <mm>, the width written now");
  // A flag with no value after it is an own `undefined`: refused, never read as absent.
  if (!via && Object.hasOwn(args, "via")) return usage("--via needs the name of a top-level `let`");
  if (!Object.hasOwn(args, "expectedHash"))
    return usage(
      "edit needs --expected-hash <sha256>, the `source_hash` that `archlang fmt <file> --json` gave for the text this change was chosen from",
    );
  const lock = Object.hasOwn(args, "lock") ? parseLockList(args.lock ?? "") : undefined;
  if (lock?.length === 0) return usage("--lock takes ids separated by commas (e.g. --lock entry,w1)");

  const read = readGuarded(io, args, "edit", input, { written: false, reason: "changed-draft" });
  if ("code" in read) return read.code;
  const { source, hash } = read;
  const request: EditRequest = { room, set, old, ...(via ? { via } : {}), ...(lock ? { lock } : {}) };
  // Bytes that are not UTF-8 decode to a text that no longer hashes to the file, and a new source made from
  // it would differ from the file in more than the number. The library refuses such a text as a string with
  // an unpaired surrogate, so the refusal, its lock columns included, is the library's own.
  const lossless = sha256Hex(source) === hash;
  const text = lossless ? source : "\uD800";
  const r = edit(text, text, request);

  if (r.ok) {
    const outputHash = sha256Hex(r.source);
    if (args.json) {
      emitJson(io, { ...r, source_hash: hash, output_hash: outputHash });
      return EXIT.OK;
    }
    io.stdout.write(r.source);
    const name = r.target.via === undefined ? "" : ` through \`${r.target.via}\``;
    const broken = brokenKeeps(r);
    const keeps = broken === 0 ? "" : `; ${plural(broken, "hard keep")} broken`;
    const head = `${broken === 0 ? "✓" : "⚠"} ${room}: ${r.before_mm} → ${r.after_mm} mm between wall centrelines${name}${keeps}; ${input} is not written`;
    if (args.quiet) {
      // The exit code is 0 all the same, so this line is the only sign of it.
      if (broken > 0) io.stderr.write(`${head}\n`);
    } else {
      io.stderr.write(`${[head, ...comparison(r), `  sha256 of the new source: ${outputHash}`].join("\n")}\n`);
    }
    return EXIT.OK;
  }

  const { ok, side, impact, diagnostics: raised, ...rest } = r;
  // The library reads no file, so on a plan with an `import` it reports the module as not found.
  const diagnostics = r.reason === "imports" ? undefined : raised;
  if (args.json) {
    const plan = !lossless || (side === "parent" && PLAN_REASONS.has(r.reason));
    emitJson(
      io,
      {
        ok,
        ...rest,
        ...(impact ? { impact: withoutEditedSpans(impact) } : {}),
        ...(side !== undefined ? { side } : {}),
        // The edited text is not handed back, so its errors carry no span or fix that would point into it.
        ...(diagnostics
          ? {
              diagnostics:
                side === "candidate"
                  ? diagnostics.map((d) => ({ code: d.code, severity: d.severity, message: d.message }))
                  : diagnostics.map((d) => diagnosticToJson(source, d)),
            }
          : {}),
        source_hash: hash,
      },
      plan ? "source" : "arguments",
    );
  } else if (!args.quiet) {
    const said = SAID[r.reason];
    const at = r.line === undefined ? "" : side === "candidate" ? "" : `:${r.line}`;
    io.stderr.write(
      `${[`✗ ${input}${at} not edited (${r.reason}): ${typeof said === "string" ? said : said(r)}`, ...comparison(r)].join("\n")}\n`,
    );
    // A refusal for another reason may list the plan's warnings: only an error explains one.
    const errors = (diagnostics ?? []).filter((d) => d.severity === "error");
    if (side === "candidate") for (const d of errors) io.stderr.write(`  ${d.code ?? "error"}: ${d.message}\n`);
    else if (hasErrors(errors)) emitDiagnosticsHuman(io, source, errors, args.quiet);
  }
  return EXIT.USER;
}
