/**
 * How each CLI flag is run over the hostile-input table (card RM9.580; `test/hostile-inputs-cli-*.test.ts`).
 *
 * Commands and flags are never listed here: {@link cliReaders} takes them from `buildManifest()`.
 * A command is run when its declared input is a plan (`<file.arch…`, a list of them, or a Markdown
 * document); every flag of such a command becomes a reader, and a flag whose argument is a choice
 * (`<svg|dxf|…>`) becomes one reader per choice. What this file adds is only what the manifest
 * cannot say: the value to pass for a free argument ({@link VALUES}), the other flags a flag needs
 * or its command needs to mean anything ({@link WITH}, {@link COMMAND_NEEDS}), and the pairs that cannot be run at all ({@link NOT_RUN}), each
 * with its reason. A new flag with an argument this file has no value for fails the suite.
 */

import { sha256 } from "../helpers/digest.js";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildManifest, resolvePlan } from "../../src/index.js";
import { runArch } from "../helpers/cli.js";
import { type Reader, substantial } from "../helpers/hostile-laws.js";
import { BACKENDS, firstLet } from "./hostile-subjects.js";

/** What a value may read: the plan and the directory the run happens in. */
interface Ctx {
  readonly source: string;
  readonly dir: string;
  /** The input file as written: the plan, or the Markdown document that holds it. */
  readonly text: string;
}

const firstRoom = (c: Ctx): string => {
  const r = resolvePlan(c.source);
  const ir = r.levels[0]?.ir ?? r.ir;
  return ir?.elements.find((e) => e.kind === "room")?.id ?? "a";
};
const rooms = (c: Ctx): string[] => {
  const r = resolvePlan(c.source);
  return (r.levels[0]?.ir ?? r.ir)?.elements.filter((e) => e.kind === "room").map((e) => e.id) ?? [];
};
/** A room other than the one an `edit` changes: a lock on the edited room refuses every edit. */
const lastRoom = (c: Ctx): string => rooms(c).at(-1) ?? "a";
/** The first placed component of the plan, which is what `--zone` selects; a name no plan has when there is none. */
const firstZone = (c: Ctx): string => {
  const r = resolvePlan(c.source);
  return (r.levels[0]?.ir ?? r.ir)?.instances?.[0]?.name ?? "none";
};
const file = (c: Ctx, name: string, text: string): string => {
  writeFileSync(join(c.dir, name), text);
  return name;
};

/**
 * The value for a free argument, by `flag arg` or by `arg` alone. `text: true` marks an argument
 * the caller may write at any length: the suite also passes it tens of thousands of characters
 * and holds the output to the echo law.
 */
export const VALUES: Readonly<Record<string, { value: (c: Ctx) => string; text?: true }>> = {
  "<file|->": { value: () => "-" },
  "<out.png|->": { value: () => "out.png" },
  "<out.md|->": { value: () => "-" },
  "<dir>": { value: () => "." },
  "--out <dir>": { value: () => "out" },
  "<px>": { value: () => "800" },
  "<pct>": { value: () => "10" },
  "<offset>": { value: (c) => String(Math.floor(c.source.length / 2)) },
  "--level <n>": { value: () => "1" },
  "--scale <n>": { value: () => "2" },
  "--scale <k>": { value: () => "2" },
  "--cols <n>": { value: () => "60" },
  "--jobs <n>": { value: () => "2" },
  "<sha256>": { value: (c) => sha256(c.text) },
  "<prefix>": { value: () => "p1-", text: true },
  "<graph.json>": { value: (c) => file(c, "graph.json", JSON.stringify({ [firstRoom(c)]: [] })) },
  "<intent.json>": { value: (c) => file(c, "intent.json", INTENT) },
  "<CODE[,CODE…]>": { value: () => "W_BEDROOM_NO_WINDOW,W_HABITABLE_NO_WINDOW", text: true },
  "<id[,id…]>": { value: firstRoom, text: true },
  "<id>": { value: firstRoom, text: true },
  "<path[,path…]>": { value: firstZone, text: true },
  "--lock <id[,id…]>": { value: lastRoom, text: true },
  "<key[,key…]>": { value: () => "rooms,doors,access", text: true },
  "<size.w=mm>": { value: () => "size.w=3100", text: true },
  "<mm>": { value: () => "3000", text: true },
  "<name>": { value: () => "w", text: true },
  // The plan's own first `let`: an override of a name the plan does not write is refused.
  "<NAME=value>": { value: (c) => `${firstLet(c.source)}=3100`, text: true },
  "--refactor <name>": { value: (c) => `inline-let:${firstLet(c.source)}`, text: true },
  "<old.arch>": { value: (c) => file(c, "old.arch", c.source) },
};

const EDIT = (c: Ctx): Record<string, string> => ({
  "--room": firstRoom(c),
  "--set": "size.w=3100",
  "--old": "3000",
  "--expected-hash": sha256(c.text),
});
const INTENT = JSON.stringify({ roomsInclude: [{ concept: "bedroom" }] });

/**
 * What a command refuses to run without, given the flag under test: the rest of an `edit`
 * request, an offset for `complete`, a factor for `transform`, something to measure against for `score` and `impact`, the
 * other plan for `diff`.
 */
export const COMMAND_NEEDS: Readonly<Record<string, (c: Ctx, flag: string) => string[]>> = {
  edit: (c, flag) =>
    Object.entries(EDIT(c))
      .filter(([k]) => k !== flag)
      .flat(),
  complete: (c, flag) => (flag === "--at" ? [] : ["--at", String(Math.floor(c.source.length / 2))]),
  transform: (_c, flag) => (flag === "--scale" ? [] : ["--scale", "2"]),
  score: (_c, flag) => (flag === "--brief" || flag === "--taste" ? [] : ["--taste", "generic"]),
  impact: (c, flag) => (flag === "--set" || flag === "--against" ? [] : ["--against", file(c, "old.arch", c.source)]),
  // The second plan, after the first: `diff plan.arch old.arch`.
  diff: (c) => [file(c, "old.arch", c.source)],
};

/** The flags a pair needs beside it to do its work, by `command flag`. */
export const WITH: Readonly<Record<string, (c: Ctx) => string[]>> = {
  "compile --cols": () => ["--format", "txt"],
  "compile --charset": () => ["--format", "txt"],
  "compile --acc-id-prefix": () => ["--accessible"],
  "batch --acc-id-prefix": () => ["--accessible"],
  "md --acc-id-prefix": () => ["--accessible"],
  "batch --cols": () => ["--format", "txt"],
  "batch --charset": () => ["--format", "txt"],
  "preview --cols": () => ["--ascii"],
  "preview --charset": () => ["--ascii"],
  "preview --level": () => ["--ascii"],
  "preview --overlay": () => ["--ascii"],
  "preview --import-root": () => ["--ascii"],
  "preview --json": () => ["--ascii"],
  "preview --quiet": () => ["--ascii"],
  "describe --waste": () => ["--facts", "quantities"],
  "validate --feedback": (c) => ["--intent", file(c, "intent.json", INTENT)],
  "md --expected-hash": () => ["--in-place"],
};

/**
 * What a choice needs beside it, by `command flag=choice`. A PNG is drawn 400 pixels wide: at the
 * default of one pixel a millimetre a ring of 258 rooms, 70 m across, asked for a raster of 20 GB
 * and the process was aborted (card RM9.590). The largest ring of the table is 34 rooms, 27 × 30 m;
 * its longest row is the chain of 64 rooms, 192 m.
 */
export const WITH_CHOICE: Readonly<Record<string, readonly string[]>> = {
  "compile --format=png": ["--width", "400"],
  "batch --format=png": ["--width", "400"],
  "md --format=png": ["--width", "400"],
};

/** Flags that say where the result goes themselves: the run adds no `--out -` beside them. */
const OWNS_OUTPUT: ReadonlySet<string> = new Set([
  "--out",
  "--json",
  "--in-place",
  "--expected-hash",
  "--write",
  "--backup",
  "--dry-run",
]);

/** Commands and pairs that are not run, with the reason. `command` alone covers all its flags. */
export const NOT_RUN: Readonly<Record<string, string>> = {
  watch: "stays resident until a signal: it cannot return a result to compare (`test/cli-commands.test.ts` drives it)",
  "compile --install": "installs an optional renderer from the network",
  "batch --install": "installs an optional renderer from the network",
  "md --install": "installs an optional renderer from the network",
  "preview --install": "installs an optional renderer from the network",
  "compile --from-json":
    "changes what the input is: Plan JSON, not a plan (`READERS.planFromJson` reads the same plan through it)",
  "preview --review":
    "writes a PNG of the plan: the rasteriser is run through `compile --format=png` where it is installed, and this flag adds a file name to it",
  "preview --out":
    "writes a PNG of the plan: the rasteriser is run through `compile --format=png` where it is installed, and this flag adds a file name to it",
  "preview --scale": "a raster setting of the PNG `preview --out` writes, which is not run (see `preview --out`)",
  "preview --width": "a raster setting of the PNG `preview --out` writes, which is not run (see `preview --out`)",
  "preview --error-svg": "only changes the PNG of a plan that fails to compile",
  "preview --theme": "colours the PNG; the text preview refuses it",
  "preview --view": "projects the PNG; the text preview refuses it",
  "lint --rules": "prints the ruleset and refuses a plan beside it",
};

/** Choices that need what a default install lacks, by `command flag=choice`. */
export const NOT_RUN_CHOICES: Readonly<Record<string, string>> = {
  ...(BACKENDS.pdf
    ? {}
    : {
        "compile --format=pdf": "the PDF backend's optional dependency (`pdfkit`) is not installed here",
        "batch --format=pdf": "the PDF backend's optional dependency (`pdfkit`) is not installed here",
      }),
  ...(BACKENDS.png
    ? {}
    : {
        "compile --format=png": "the PNG backend's optional dependency (`@resvg/resvg-js`) is not installed here",
        "batch --format=png": "the PNG backend's optional dependency (`@resvg/resvg-js`) is not installed here",
        "md --format=png": "the PNG backend's optional dependency (`@resvg/resvg-js`) is not installed here",
      }),
};

export interface CliReader {
  /** `cli <command> <flag>[=choice]`. */
  readonly name: string;
  readonly command: string;
  readonly flag: string;
  /** The reader: writes the plan to a fresh directory, runs the command there, returns what it printed and wrote. */
  readonly read: Reader;
  /** For a free-text argument: the same run with the argument replaced by `text`. */
  readonly readWith?: (source: string, text: string) => Promise<unknown>;
}

interface ManifestFlag {
  flag: string;
  arg?: string;
}

/** How a command takes the plan, from its declared input; undefined when it takes none. */
function inputOf(input: string): "plan" | "markdown" | undefined {
  if (input.startsWith("<file.arch") || input.startsWith("<a.arch")) return "plan";
  if (input.startsWith("<doc.md")) return "markdown";
  return undefined;
}

/** The choices of `<a|b|c>` or `<a|b|c>[,…]`, or nothing for a free argument. */
export function choicesOf(arg: string): string[] | undefined {
  const m = /^<([a-z0-9_.-]+(?:\|[a-z0-9_.:-]+)+)(?:\[,…\])?>(?:\[,…\])?$/.exec(arg);
  if (!m) return undefined;
  const parts = m[1]!.split("|");
  // `<file|->` and its kind are a path or stdout, not a choice.
  return parts.includes("-") ? undefined : parts;
}

/** A run that wrote no file reads the plan's storeys to choose where the drawing goes. */
const storeysOf = (source: string): number => resolvePlan(source).levels.length;

/** A text with the run's own directory taken out, written with either slash. */
function tidyText(text: string, dir: string): string {
  const forward = dir.split("\\").join("/");
  const out = text.split(dir).join("<dir>");
  return forward === dir ? out : out.split(forward).join("<dir>");
}

/**
 * Output with the run's own directory taken out, so two runs in two directories compare equal.
 * JSON is parsed first and each string in it tidied: in JSON text a Windows path is written with
 * every backslash doubled, where the directory's name as the test has it is not found. A path the
 * CLI printed with forward slashes is found too.
 */
export function tidyOutput(text: string, dir: string): unknown {
  const tidy = (t: string): string => tidyText(t, dir);
  const deep = (v: unknown): unknown => {
    if (typeof v === "string") return tidy(v);
    if (Array.isArray(v)) return v.map(deep);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [tidy(k), deep(x)]));
    return v;
  };
  try {
    return deep(JSON.parse(text));
  } catch {
    // Not JSON: the text itself is the result.
    return tidy(text);
  }
}

const CODE = /\b[EW]_[A-Z0-9_]+\b/;

/**
 * Commands whose exit 2 on a plan that draws is their own answer, given in words and not as a
 * diagnostic code, each with those words. Every other command that ends with exit 2 on such a
 * plan and names no code has lost the reason ({@link crashOf}).
 */
export const ANSWERS_IN_WORDS: Readonly<Record<string, string>> = {
  edit: "refuses an edit that does not fit the plan and says which way: `not edited (changed-number)`, `(unexpected-via)`",
  "fix --refactor":
    "refuses a refactoring the plan has no name for and says why: `not refactored (unknown-name)`, `(rebound)`",
  transform:
    "refuses a plan whose scaled text is not the plan times the factor and says which way: `not scaled (not-uniform)`, `(mixed-use)`",
  "validate --graph": "a verdict: `graph mismatch`, with each connection that differs",
};

const DRAWS = new Map<string, boolean>();
/** Does the source compile? Once a source: the answer does not depend on the run. */
const draws = (source: string): boolean => {
  let known = DRAWS.get(source);
  if (known === undefined) {
    known = !resolvePlan(source).diagnostics.some((d) => d.severity === "error");
    DRAWS.set(source, known);
  }
  return known;
};

/**
 * Why a finished run is a failure of the CLI and not an answer, or `undefined` when it is an answer.
 *
 * `runArch` throws what the CLI did not catch, but the CLI catches a renderer's exception itself
 * (`renderArtifact`, `src/cli/serialize.ts`) and reports it as a failed run. So three things are a
 * crash here. Exit 1, the CLI's internal-error status, which no row of the table may earn. A JSON
 * reply whose `error_kind` is `internal`. And exit 2, "your plan is wrong", on a plan that draws,
 * with no diagnostic code anywhere in the output: `preview` reports a renderer's exception that
 * way, having dropped its message (`src/cli/commands-render.ts`, card RM9.590). The commands of
 * {@link ANSWERS_IN_WORDS} are the exception to the third.
 * `--quiet` prints nothing by design, so there the status is all there is: 0 or 2.
 */
export function crashOf(
  r: { status: number | null | undefined; stdout: unknown; stderr: string },
  command: string,
  flag: string,
  drawable: boolean,
): string | undefined {
  const said = `stdout ${JSON.stringify(r.stdout)?.slice(0, 200)} stderr ${JSON.stringify(r.stderr.slice(0, 300))}`;
  if (r.status === 1) return `exit 1, the CLI's internal-error status: ${said}`;
  const internal = (v: unknown): boolean =>
    Array.isArray(v)
      ? v.some(internal)
      : v !== null &&
        typeof v === "object" &&
        ((v as { error_kind?: unknown }).error_kind === "internal" || Object.values(v).some(internal));
  if (internal(r.stdout)) return `a reply with error_kind "internal": ${said}`;
  if (flag === "--quiet")
    return r.status === 0 || r.status === 2 ? undefined : `--quiet ended with status ${r.status}: ${said}`;
  if (
    r.status === 2 &&
    drawable &&
    !(command in ANSWERS_IN_WORDS) &&
    !(`${command} ${flag}` in ANSWERS_IN_WORDS) &&
    !CODE.test(JSON.stringify(r.stdout) ?? "") &&
    !CODE.test(r.stderr)
  )
    return `exit 2 on a plan that draws, and no diagnostic named: ${said}`;
  return undefined;
}

/**
 * One run of a command over a plan, in a directory of its own that is removed afterwards (a suite
 * makes thousands of these). An exception the CLI does not catch is thrown, and so is a run that
 * {@link crashOf} reads as a crash, so the "never throws" law sees both.
 */
async function run(
  command: string,
  flag: string,
  kind: "plan" | "markdown",
  source: string,
  args: (c: Ctx) => string[],
): Promise<unknown> {
  const dir = mkdtempSync(join(tmpdir(), "archlang-hostile-"));
  try {
    const text = kind === "plan" ? source : `# Plan\n\n\`\`\`arch\n${source}\`\`\`\n`;
    const c: Ctx = { source, dir, text };
    const input = kind === "plan" ? "plan.arch" : "doc.md";
    writeFileSync(join(dir, input), text);
    const argv = [command, input, ...args(c)];
    const given = new Set(readdirSync(dir));
    const r = await runArch(argv, { cwd: dir, uncaught: "throw" });
    const stdout = tidyOutput(r.stdout, dir);
    const stderr = tidyText(r.stderr, dir);
    const crash = crashOf({ status: r.status, stdout, stderr: r.stderr }, command, flag, draws(source));
    if (crash) throw new Error(`\`${command} ${flag}\` crashed: ${crash}`);
    const files: Record<string, unknown> = {};
    const walk = (rel: string): void => {
      for (const name of readdirSync(join(dir, rel)).sort()) {
        const path = rel ? `${rel}/${name}` : name;
        if (!rel && given.has(name) && name !== input) continue;
        if (statSync(join(dir, path)).isDirectory()) {
          walk(path);
          continue;
        }
        const bytes = readFileSync(join(dir, path));
        const written = bytes.toString("utf8");
        if (path === input && written === text) continue;
        // A PDF or a PNG is not text: it is compared by every byte (`plain`, hostile-laws.ts).
        files[path] = Buffer.from(written, "utf8").equals(bytes) ? tidyOutput(written, dir) : new Uint8Array(bytes);
      }
    };
    walk("");
    return { status: r.status, stdout, stderr, files };
  } finally {
    // Windows may still hold a file the run has just closed: retry instead of failing the row.
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

/**
 * Did a run do its work: status 0, and something printed or written? A usage error and a refusal
 * are neither. What a successful run says on stderr counts: `--dry-run` prints its diff there.
 */
export const cliFruitful = (v: unknown): boolean => {
  const r = v as { status?: unknown; stdout?: unknown; stderr?: unknown; files?: unknown };
  return r.status === 0 && (substantial(r.stdout) || substantial(r.files) || substantial(r.stderr));
};

/** Every reader the manifest gives, and every pair left out with its reason. */
export function cliReaders(): { readers: CliReader[]; notRun: { pair: string; why: string }[]; noValue: string[] } {
  const readers: CliReader[] = [];
  const notRun: { pair: string; why: string }[] = [];
  const noValue: string[] = [];
  for (const cmd of buildManifest("0.0.0").commands) {
    const kind = inputOf(cmd.input);
    if (!kind) {
      notRun.push({ pair: cmd.name, why: `its input is ${JSON.stringify(cmd.input)}: it reads no plan` });
      continue;
    }
    if (NOT_RUN[cmd.name]) {
      notRun.push({ pair: cmd.name, why: NOT_RUN[cmd.name]! });
      continue;
    }
    for (const f of cmd.flags as readonly ManifestFlag[]) {
      const pair = `${cmd.name} ${f.flag}`;
      if (NOT_RUN[pair]) {
        notRun.push({ pair, why: NOT_RUN[pair]! });
        continue;
      }
      const beside = (c: Ctx): string[] => [
        ...(COMMAND_NEEDS[cmd.name]?.(c, f.flag) ?? []),
        ...(WITH[pair]?.(c) ?? []),
      ];
      const add = (name: string, value: ((c: Ctx) => string) | undefined, text: boolean): void => {
        const args = (c: Ctx, forced?: string): string[] => [
          ...beside(c),
          ...(WITH_CHOICE[name.slice("cli ".length)] ?? []),
          f.flag,
          ...(value ? [forced ?? value(c)] : []),
          // Results go to stdout unless the flag under test says where they go.
          ...(cmd.flags.some((x: ManifestFlag) => x.flag === "--out") &&
          !OWNS_OUTPUT.has(f.flag) &&
          cmd.name !== "batch" &&
          cmd.name !== "preview"
            ? // `-o -` streams one drawing: a plan of several storeys is refused there, so it is written to files.
              ["--out", cmd.name === "compile" && storeysOf(c.source) > 1 ? "drawing" : "-"]
            : []),
        ];
        readers.push({
          name,
          command: cmd.name,
          flag: f.flag,
          read: (source) => run(cmd.name, f.flag, kind, source, (c) => args(c)),
          ...(text
            ? { readWith: (source: string, long: string) => run(cmd.name, f.flag, kind, source, (c) => args(c, long)) }
            : {}),
        });
      };
      if (f.arg === undefined) add(`cli ${pair}`, undefined, false);
      else {
        const choices = choicesOf(f.arg);
        if (choices)
          for (const choice of choices) {
            const why = NOT_RUN_CHOICES[`${pair}=${choice}`];
            if (why) notRun.push({ pair: `${pair}=${choice}`, why });
            else add(`cli ${pair}=${choice}`, () => choice, false);
          }
        else {
          const v = VALUES[`${f.flag} ${f.arg}`] ?? VALUES[f.arg];
          if (!v) noValue.push(`${pair} ${f.arg}`);
          else add(`cli ${pair}`, v.value, v.text === true);
        }
      }
    }
  }
  return { readers, notRun, noValue };
}

/** Every `of`-th reader from `part`, by name, with the long-argument runs that belong to them. */
export function cliPart(
  part: number,
  of: number,
): { readers: Record<string, Reader>; withText: Record<string, (source: string, text: string) => Promise<unknown>> } {
  // Shifted by one each round, so a command whose flags repeat every `of` readers is still spread over the parts.
  const mine = cliReaders().readers.filter((_, i) => (i + Math.floor(i / of)) % of === part);
  return {
    readers: Object.fromEntries(mine.map((r) => [r.name, r.read])),
    withText: Object.fromEntries(mine.flatMap((r) => (r.readWith ? [[r.name, r.readWith] as const] : []))),
  };
}

/** Readers that answer no row of the table with a result (`SuiteOptions.barren`), each with the reason. */
export const BARREN: Readonly<Record<string, string>> = Object.fromEntries(
  ["validate", "score", "lint", "complete", "reroll", "impact", "diff"].map((command) => [
    `cli ${command} --quiet`,
    "prints nothing by design: with `--quiet` the exit status is the whole answer, so there is no result to call non-empty",
  ]),
);
