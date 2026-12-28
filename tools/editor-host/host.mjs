// A plan editor's host, kept honest: tell "cannot draw", "drawn but not checked" and "checked, no
// findings" apart from the public `compile()` and `lint()` alone.
//
//   node host.mjs [--no-check] [--locale en|es|zh] rev1.arch rev2.arch …
//
// Each file is the next revision of one document. Imports only the package root,
// `@chanmeng666/archlang`, and Node's own modules.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile as publicCompile, lint as publicLint } from "@chanmeng666/archlang";

/**
 * What the host can say about one revision. A closed set, decided from each diagnostic's
 * `severity` and from whether a step ran; never from a message's words.
 *
 * - `cannot-draw`: the compiler drew nothing (an error, or no SVG at all).
 * - `unchecked`: drawn, but the check did not run (unavailable, or it failed part way).
 * - `needs-attention`: drawn and checked, and the compiler or the check said something.
 * - `clean`: drawn and checked, and neither said anything.
 */
export const STATES = Object.freeze(["cannot-draw", "unchecked", "needs-attention", "clean"]);

/**
 * A diagnostic as the host keeps it: the whole object as returned (code, severity, byte span, and
 * `level`, `file`, `relatedSpans`, `hints` and `fixes` when present), tagged with the step that
 * returned it.
 */
function keep(stage, d) {
  return { stage, ...structuredClone(d) };
}

/**
 * Where a diagnostic points, as the host lists it. `file` set means the span is in that imported
 * file, not in the editor's buffer; `level` tells apart the same span reported once per storey.
 */
function locate({ stage, code, severity, span, level, file }) {
  return { stage, code: code ?? null, severity, span: span ?? null, level: level ?? null, file: file ?? null };
}

/**
 * Run one revision through the compiler and the check. Never throws on a plan: a broken or empty
 * plan, a check that throws, or an injected compiler that throws, each give a record with its
 * source kept verbatim, so the author can copy it out.
 *
 * `opts.lint` is the check: `null` means the host has none to run (it is unavailable here).
 * `opts.compile` and `opts.lint` default to the package's own; a test passes others.
 */
export function runRevision(revision, source, opts = {}) {
  const compile = opts.compile ?? publicCompile;
  const check = opts.lint === undefined ? publicLint : opts.lint;
  const record = { revision, source, compile: null, drawing: null, check: null };

  let result;
  try {
    result = compile(source);
  } catch (e) {
    // compile() returns its errors; this is only for a host that wraps or loads it and fails.
    record.compile = { ran: false, failure: String(e), diagnostics: [] };
  }
  if (result) {
    record.compile = { ran: true, diagnostics: result.diagnostics.map((d) => keep("compile", d)) };
  }
  const compileErrors = record.compile.diagnostics.some((d) => d.severity === "error");
  const svg = result && !compileErrors ? result.svg : "";
  record.drawing = svg ? { drawn: true, svg } : { drawn: false, svg: null };

  if (!record.drawing.drawn) {
    // lint() returns [] for a plan that does not resolve: that empty list is not a pass.
    record.check = { ran: false, reason: record.compile.ran ? "not-drawn" : "compiler-failed", diagnostics: null };
  } else if (check === null) {
    record.check = { ran: false, reason: "unavailable", diagnostics: null };
  } else {
    try {
      record.check = { ran: true, reason: null, diagnostics: check(source).map((d) => keep("lint", d)) };
    } catch (e) {
      record.check = { ran: false, reason: "failed", failure: String(e), diagnostics: null };
    }
  }
  record.verdict = verdict(record);
  return record;
}

/** Standalone lint repeats compile's door warnings. Keep the raw channels intact, and each door once. */
export function combinedDiagnostics(compiled, checked) {
  return [...compiled, ...(checked ?? []).filter((d) => d.code !== "W_DOOR_OFF_WALL")];
}

/** The three answers a host owes its author, and the state that sums them up. */
function verdict(record) {
  const canDisplay = record.drawing.drawn;
  const checkComplete = record.check.ran;
  // A compile warning (W_EMPTY_PLAN on an empty plan) stays, whatever the check returns.
  const toHandle = combinedDiagnostics(record.compile.diagnostics, record.check.diagnostics).map(locate);
  const state = !canDisplay
    ? "cannot-draw"
    : !checkComplete
      ? "unchecked"
      : toHandle.length > 0
        ? "needs-attention"
        : "clean";
  return { state, canDisplay, checkComplete, toHandle };
}

/**
 * What the editor shows after `records` (oldest first): the latest revision's state and source,
 * and a drawing. When the latest cannot be drawn, the last drawing stays on screen as a reference,
 * marked with the revision it came from and `current: false`; it never stands in for the new one.
 */
export function viewOf(records) {
  const latest = records.at(-1);
  const drawnFrom = [...records].reverse().find((r) => r.drawing.drawn);
  return {
    revision: latest.revision,
    state: latest.verdict.state,
    source: latest.source,
    drawing: drawnFrom
      ? { svg: drawnFrom.drawing.svg, fromRevision: drawnFrom.revision, current: drawnFrom === latest }
      : null,
    toHandle: latest.verdict.toHandle,
  };
}

/** The host's own words for each state. Switching language changes these and nothing else. */
export const LABELS = Object.freeze({
  en: {
    "cannot-draw": "Cannot draw this revision",
    unchecked: "Drawn, not checked",
    "needs-attention": "Drawn and checked, with notes",
    clean: "Drawn and checked, no notes",
    reference: "showing revision {n} for reference",
  },
  es: {
    "cannot-draw": "No se puede dibujar esta revisión",
    unchecked: "Dibujado, sin comprobar",
    "needs-attention": "Dibujado y comprobado, con avisos",
    clean: "Dibujado y comprobado, sin avisos",
    reference: "se muestra la revisión {n} como referencia",
  },
  zh: {
    "cannot-draw": "这一版画不出",
    unchecked: "已出图，未检查",
    "needs-attention": "已出图并检查，有提示",
    clean: "已出图并检查，无提示",
    reference: "仅供参考：显示第 {n} 版",
  },
});

/** One line for a view, in the host's language: its state, the drawing shown, and the codes. */
export function present(view, locale = "en") {
  const words = LABELS[locale] ?? LABELS.en;
  const parts = [`r${view.revision}`, words[view.state]];
  if (view.drawing && !view.drawing.current)
    parts.push(words.reference.replace("{n}", String(view.drawing.fromRevision)));
  const codes = view.toHandle.map((d) => {
    const where = `${d.file ? `${d.file}:` : ""}${d.span ? `${d.span.start}-${d.span.end}` : "-"}`;
    return `${d.code ?? d.severity}@${where}${d.level === null ? "" : `/L${d.level}`}`;
  });
  if (codes.length > 0) parts.push(codes.join(" "));
  return parts.join(" · ");
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  let lint;
  let locale = "en";
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--no-check") lint = null;
    else if (args[i] === "--locale") locale = args[++i];
    else files.push(args[i]);
  }
  if (!Object.hasOwn(LABELS, locale)) {
    err(`unknown --locale ${locale ?? "(none)"}: one of ${Object.keys(LABELS).join(", ")}\n`);
    return 2;
  }
  if (files.length === 0) {
    err("usage: node host.mjs [--no-check] [--locale en|es|zh] <rev1.arch> [rev2.arch …]\n");
    return 2;
  }
  const records = [];
  for (const file of files) {
    records.push(runRevision(records.length + 1, readFileSync(file, "utf8"), { lint }));
    out(`${present(viewOf(records), locale)}\n`);
  }
  return records.at(-1).verdict.state === "clean" ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
