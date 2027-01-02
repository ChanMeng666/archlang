/**
 * The metadata / info commands — `manifest`, `spec`, `context`, `new`, `explain`.
 * They print the CLI's own surface (manifest), the shipped language docs (spec /
 * context), scaffold a starter plan (new), or look up an error code (explain). Split
 * out of the former monolithic `src/cli.ts` (mechanical; behavior unchanged).
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import {
  buildManifest,
  ERROR_CATALOG,
  explain,
  fixtureSizes,
  LINT_CATEGORY_MEANINGS,
  LINT_CODE_CATEGORIES,
} from "../index.js";
// The zero-dep levenshtein behind every "did you mean" hint the CLI prints.
import { closest } from "../expr.js";
import { expectationExample } from "../diagnostics-format.js";
import { maxOf } from "../many.js";
import { CLI_NAME } from "../manifest.js";
import { lookupReference, renderSignature } from "../spec-reference.js";
import { CONTEXT_LEVELS, leadExampleFromSpec, renderStarter } from "./context-starter.js";
import {
  type Args,
  type CliIo,
  EXIT,
  HERE,
  VERSION,
  emitJson,
  endsInSeparator,
  ioError,
  usageError,
  usageErrorFor,
  writeOutput,
} from "./io.js";
import { DEFAULT_TEMPLATE, listTemplates } from "./templates.js";

/** Where a piece marked as under others or off the floor sits, as `manifest --fixtures` prints it. */
const SITS_TEXT = {
  underlay: "lies under other pieces",
  hung: "hangs clear of the floor",
  overhead: "hangs above",
} as const;

/** `manifest --fixtures`: the catalogue's sizes, one line a word. */
function cmdManifestFixtures(args: Args, io: CliIo): number {
  const sizes = fixtureSizes();
  if (args.json) {
    emitJson(io, sizes);
    return EXIT.OK;
  }
  const width = maxOf(sizes.fixtures.map((f) => f.category.length));
  const lines = sizes.fixtures.map((f) => {
    const facts = [
      f.default_size ? `${f.default_size.along}x${f.default_size.depth}` : "no default size, write one",
      ...(f.front_clear !== null ? [`${f.front_clear} clear in front`] : []),
      ...(f.sits !== "floor" ? [SITS_TEXT[f.sits]] : []),
      ...(f.long_side ? [`longer ${f.long_side === "along" ? "along its back" : "from back to front"}`] : []),
      ...(f.smallest ? [`at least ${f.smallest.length} long and ${f.smallest.width} wide`] : []),
      ...(f.alias_of !== undefined ? [`same as ${f.alias_of}`] : []),
    ];
    return `${f.category.padEnd(width)}  ${facts.join(", ")}`;
  });
  const { over, up_to } = sizes.size_limits;
  io.stdout.write(
    `default size along the back x depth, in mm; a written side is over ${over} and at most ${up_to}\n${lines.join("\n")}\n`,
  );
  return EXIT.OK;
}

/** `manifest` — the whole CLI API surface as one structured document for agents. */
export function cmdManifest(args: Args, io: CliIo): number {
  if (args.fixtures) return cmdManifestFixtures(args, io);
  const m = buildManifest(VERSION);
  if (args.json) {
    emitJson(io, m);
  } else {
    const lines = [
      `${CLI_NAME} ${m.version} — ${m.commands.length} commands`,
      ...m.commands.map((c) => `  ${c.name}${c.aliases ? ` (${c.aliases.join(", ")})` : ""} — ${c.summary}`),
      `formats: ${m.formats.map((f) => f.id).join(", ")}`,
      `lint profiles: ${m.lint.profiles.join(", ")}`,
      `error codes: ${m.errorCodes.length}  ·  elements: ${m.elements.join(", ")}`,
    ];
    io.stdout.write(lines.join("\n") + "\n");
  }
  return EXIT.OK;
}

/** A minimal but complete starter plan for `archlang new`. */
const STARTER = `plan "New Plan" {
  units mm
  grid 50
  paper A4 landscape
  scale 1:50
  north up

  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }

  room id=r_main at (0,0) size 5000x4000 label "Room"

  door   at (2500,4000) width 900  wall exterior hinge left swing in
  window at (2500,0)    width 1500 wall exterior
}
`;

const NO_EXAMPLES = "the examples folder of this install is missing, so there are no templates";

/** `new --list`: the names `--template` takes, each with its plan's name. */
function cmdNewList(args: Args, io: CliIo): number {
  if (args.o !== undefined || args.force || args.template !== undefined)
    return usageErrorFor(io, "new", "--list only prints the template names; drop --out, --force and --template");
  const all = listTemplates(STARTER);
  if (all === null) return ioError(io, NO_EXAMPLES, args.json);
  if (args.json) emitJson(io, { ok: true, templates: all.map(({ name, title }) => ({ name, title })) });
  else {
    const width = maxOf(all.map((t) => t.name.length));
    io.stdout.write(all.map((t) => `${t.name.padEnd(width)}  ${t.title}\n`).join(""));
  }
  return EXIT.OK;
}

/** `new`: the built-in starter, or with `--template <name>` a copy of the example of that name. */
export function cmdNew(args: Args, io: CliIo): number {
  if (args.listTemplates) return cmdNewList(args, io);
  const name = args.template ?? DEFAULT_TEMPLATE;
  if (name === DEFAULT_TEMPLATE) return writeTemplate(args, io, STARTER, "starter plan");
  const all = listTemplates(STARTER);
  if (all === null) return ioError(io, NO_EXAMPLES, args.json);
  const found = all.find((t) => t.name === name);
  if (found === undefined) {
    const hint = closest(
      name,
      all.map((t) => t.name),
    );
    const mean = hint === null ? "" : `did you mean "${hint}"? `;
    const reason = `unknown template "${name}" (${mean}\`${CLI_NAME} new --list\` prints them all)`;
    if (args.json) {
      emitJson(io, { ok: false, error: reason }, "arguments");
      return EXIT.USAGE;
    }
    return usageErrorFor(io, "new", reason);
  }
  return writeTemplate(args, io, found.source, `the ${name} template`);
}

/** Write `source` where the call asks: a new file, a `--json` string, or stdout. */
function writeTemplate(args: Args, io: CliIo, source: string, what: string): number {
  if (args.o && args.o !== "-") {
    const output = endsInSeparator(args.o) ? args.o + "plan.arch" : args.o;
    const target = resolvePath(output);
    if (existsSync(target) && !args.force) {
      return ioError(io, `${output} already exists (use --force to overwrite)`, args.json);
    }
    try {
      writeOutput(target, source);
    } catch (e) {
      return ioError(io, (e as Error).message, args.json);
    }
    if (args.json) emitJson(io, { ok: true, output: target });
    else if (!args.quiet) io.stdout.write(`✓ wrote ${what} to ${output}\n`);
    return EXIT.OK;
  }
  if (args.json) emitJson(io, { ok: true, template: source });
  else io.stdout.write(source);
  return EXIT.OK;
}

/** Locate spec.llm.md relative to this module (shipped at the package root). */
function readSpec(): string | null {
  for (const rel of ["../spec.llm.md", "../../spec.llm.md"]) {
    const p = resolvePath(HERE, rel);
    if (existsSync(p)) return readFileSync(p, "utf8");
  }
  return null;
}

export function cmdSpec(args: Args, io: CliIo): number {
  const spec = readSpec();
  if (spec === null) return ioError(io, "spec.llm.md not found", args.json);
  if (args.json) emitJson(io, { ok: true, spec });
  else io.stdout.write(spec.endsWith("\n") ? spec : spec + "\n");
  return EXIT.OK;
}

/** Locate llms-full.txt relative to this module (shipped at the package root). */
function readContext(): string | null {
  for (const rel of ["../llms-full.txt", "../../llms-full.txt"]) {
    const p = resolvePath(HERE, rel);
    if (existsSync(p)) return readFileSync(p, "utf8");
  }
  return null;
}

// ---------------------------------------------------------------------------
// Bounded context — `archlang context --section <name>`.
//
// `llms-full.txt` is large (its measured size is `CONTEXT_BUNDLE_KB`, `src/context-size.ts`):
// an agent that only needs the diagnostic catalog used to pay for the spec + workflow + CLI
// reference too. The bundle is a concatenation
// (`scripts/gen-llms-full.ts` → `renderLlmsFull`), so the sections can be handed back
// one at a time by splitting on the exact rule it joins with — no second copy of the
// text, no parsing. `test/cli-context.test.ts` welds this splitter to that generator:
// it runs `renderLlmsFull()` in memory and asserts THIS split, so a change to the
// bundle's shape fails loudly instead of slicing garbage here.
// ---------------------------------------------------------------------------

/** The horizontal rule `renderLlmsFull()` joins its chunks with. */
const SECTION_SEPARATOR = "\n\n---\n\n";

/**
 * The addressable sections: the name an agent asks for → the `## ` heading the
 * generator emits for it, in generator order. The bundle splits into these four
 * plus a leading intro chunk (the banner + table of contents), which is not
 * addressable — an agent asking for a section wants the content, not the map.
 */
const SECTIONS: Readonly<Record<string, string>> = {
  spec: "## 1. Language spec",
  workflow: "## 2. Agent workflow",
  cli: "## 3. CLI reference",
  errors: "## 4. Diagnostic catalog",
};
export const SECTION_NAMES = Object.keys(SECTIONS);
/** intro + the four sections — the chunk count the split must produce. */
const SECTION_CHUNKS = SECTION_NAMES.length + 1;

/**
 * Split a rendered `llms-full.txt` into its named sections, or `null` when it does
 * not have the shape this splitter knows (wrong chunk count, or a chunk that does
 * not open with its expected heading) — the caller reports that as an IO error
 * rather than emitting a wrong slice.
 */
export function splitContext(text: string): Record<string, string> | null {
  const chunks = text.replace(/\r\n/g, "\n").split(SECTION_SEPARATOR);
  if (chunks.length !== SECTION_CHUNKS) return null;
  const out: Record<string, string> = {};
  for (const [i, name] of SECTION_NAMES.entries()) {
    const chunk = chunks[i + 1]!; // chunk 0 is the intro
    if (!chunk.startsWith(SECTIONS[name]!)) return null;
    out[name] = chunk;
  }
  return out;
}

/** `context --level starter`: the one-screen starter, rendered from the shipped spec. */
function cmdContextStarter(io: CliIo, args: Args): number {
  if (args.section !== undefined) {
    return usageError(
      io,
      "--level starter is one screen; --section picks a part of the full bundle — drop one of the two",
    );
  }
  const spec = readSpec();
  if (spec === null) return ioError(io, "spec.llm.md not found", args.json);
  const lead = leadExampleFromSpec(spec);
  if (lead === null) return ioError(io, "spec.llm.md has no ```arch example to build the starter from", args.json);
  let starter: string;
  try {
    starter = renderStarter(lead, SECTION_NAMES);
  } catch (e) {
    return ioError(io, `cannot build the starter from spec.llm.md: ${(e as Error).message}`, args.json);
  }
  if (args.json) emitJson(io, { ok: true, level: "starter", context: starter });
  else io.stdout.write(starter);
  return EXIT.OK;
}

/**
 * `context --for <topic,…>` (AF43): the named topics of the shipped spec, each once, in the order
 * named, with its typed signature where it has one (AF18, `src/spec-reference.ts`). When the only
 * distinct topics are rules and start, in either order, plain text ends with a one-time review tip.
 * JSON omits the tip. An empty, unknown or too long list is a usage error (exit 3) that lists every
 * topic and suggests a close spelling when available. Its JSON includes
 * `{ ok: false, reason, topics_available, hint, error_kind }`.
 */
function cmdContextFor(io: CliIo, args: Args, wanted: string): number {
  if (args.section !== undefined || args.contextLevel !== undefined) {
    return usageError(io, "--for picks topics of the spec; --section and --level pick other views — drop one of them");
  }
  // A missing --for value needs only the topic table. Refuse before reading the spec.
  const spec = wanted === "" ? "" : readSpec();
  if (spec === null) return ioError(io, "spec.llm.md not found", args.json);
  const found = lookupReference(spec, wanted.split(","), `\`${CLI_NAME} spec\``);
  if (!found.ok) {
    if (found.reason === "layout") return ioError(io, found.hint, args.json);
    if (wanted === "") found.hint = `--for needs a value: ${found.hint}`;
    if (args.json) {
      emitJson(io, found, "arguments");
      return EXIT.USAGE;
    }
    return usageError(io, found.hint);
  }
  if (args.json) emitJson(io, { ok: true, topics: found.topics });
  else {
    io.stdout.write(
      found.topics
        .flatMap((t) => [t.text, ...(t.signature ? [renderSignature(t.topic, t.signature)] : [])])
        .map((text) => `${text.replace(/\n+$/, "")}\n`)
        .join("\n"),
    );
    if (found.topics.length === 2 && found.topics.every(({ topic }) => topic === "rules" || topic === "start")) {
      io.stdout.write(
        "\nFor multi-storey or residential plans, consider running " +
          `\`${CLI_NAME} score --taste generic plan.arch --json\` once after \`lint\` is clean and before delivery, ` +
          "and report its advice; it never gates, so do not iterate on it.\n",
      );
    }
  }
  return EXIT.OK;
}

export function cmdContext(args: Args, io: CliIo): number {
  if (args.contextFor !== undefined) return cmdContextFor(io, args, args.contextFor);
  const level = args.contextLevel;
  if (level !== undefined) {
    if (level === "") return usageError(io, `--level needs a value: ${CONTEXT_LEVELS.join(" or ")}`);
    if (!(CONTEXT_LEVELS as readonly string[]).includes(level)) {
      const hint = closest(level, [...CONTEXT_LEVELS]);
      return usageError(
        io,
        `unknown level "${level}" — expected one of: ${CONTEXT_LEVELS.join(", ")}` +
          (hint === null ? "" : ` (did you mean "${hint}"?)`),
      );
    }
    if (level === "starter") return cmdContextStarter(io, args);
  }
  const context = readContext();
  if (context === null) return ioError(io, "llms-full.txt not found", args.json);

  const name = args.section;
  if (name === undefined) {
    if (args.json) emitJson(io, { ok: true, context });
    else io.stdout.write(context.endsWith("\n") ? context : context + "\n");
    return EXIT.OK;
  }

  if (!SECTION_NAMES.includes(name)) {
    const hint = closest(name, SECTION_NAMES);
    return usageError(
      io,
      `unknown section "${name}" — expected one of: ${SECTION_NAMES.join(", ")}` +
        (hint === null ? "" : ` (did you mean "${hint}"?)`),
    );
  }
  const sections = splitContext(context);
  if (sections === null) {
    return ioError(
      io,
      "llms-full.txt does not have the expected section layout — regenerate it with `npm run gen:llms`",
      args.json,
    );
  }
  const section = sections[name]!;
  if (args.json) emitJson(io, { ok: true, section: name, context: section });
  else io.stdout.write(section.endsWith("\n") ? section : section + "\n");
  return EXIT.OK;
}

export function cmdExplain(args: Args, io: CliIo): number {
  const code = args._[0];
  if (!code) return usageError(io, `missing error code (e.g. ${CLI_NAME} explain E_ROOM_SIZE)`);
  const upper = code.toUpperCase();
  const entry = ERROR_CATALOG[upper];
  if (!entry) {
    if (args.json) emitJson(io, { ok: false, code: upper }, "arguments");
    else io.stderr.write(`error: unknown error code "${code}"\n`);
    return EXIT.USAGE;
  }
  // A lint code's confidence category (ruling RM-D60, card AF11): metadata `lint()` never carries.
  const category = Object.hasOwn(LINT_CODE_CATEGORIES, upper) ? LINT_CODE_CATEGORIES[upper] : undefined;
  if (args.json) emitJson(io, { ok: true, code: upper, entry, ...(category ? { category } : {}) });
  else {
    const note = category ? `\n\nCategory:\n  ${category}: ${LINT_CATEGORY_MEANINGS[category]}` : "";
    const expectation =
      entry.severity === "warning" ? `\n\n${expectationExample(upper) ?? "This warning cannot be expected."}` : "";
    io.stdout.write((explain(upper) ?? "") + note + expectation + "\n");
  }
  return EXIT.OK;
}
