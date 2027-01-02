/**
 * Shared CLI infrastructure — argument parsing, the {@link World}/IO seam, exit
 * codes, and the small emit/format helpers every command module reuses. Split out
 * of the former monolithic `src/cli.ts` (mechanical; behavior unchanged). Node APIs
 * and real time are allowed here — and across `src/cli/` — the one place they are.
 */

import { readFileSync, existsSync, lstatSync, mkdirSync, realpathSync, statSync, type BigIntStats } from "node:fs";
import { resolve as resolvePath, basename, dirname, isAbsolute, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { diagnosticFormatter, expectationExample } from "../diagnostics-format.js";
import { EXPORT_FORMATS, planFromJson, buildManifest, ERROR_CATALOG } from "../index.js";
import { diagnosticFix } from "../catalog-fix.js";
import type { Diagnostic, World, ExportFormat, ManifestCommand, ManifestFlag, ViewName, Theme } from "../index.js";
import type { WorldRefusal } from "../world.js";
import { VIEW_NAMES, isViewName, THEMES } from "../index.js";
import { closest } from "../expr.js";
import { echoName } from "../element-name.js";
import { clusterCut, cutBack } from "../text-metrics.js";
import { MODULE_CAP_BYTES, utf8ByteLength } from "../input-limit.js";
import { CLI_NAME } from "../manifest.js";
import { findCommand, usageLine } from "./help.js";
import type { GuardedSource } from "./source-hash.js";
import { isNamedStream, writeArtifact } from "./artifact.js";

export type Format = ExportFormat;
/** Known `-f` ids and the "svg, dxf, pdf, or png" usage phrasing, from the one table. */
export const FORMAT_IDS = new Set<string>(EXPORT_FORMATS.map((f) => f.id));
export const FORMAT_LIST = `${EXPORT_FORMATS.slice(0, -1)
  .map((f) => f.id)
  .join(", ")}, or ${EXPORT_FORMATS[EXPORT_FORMATS.length - 1]!.id}`;

/** Deterministic exit codes (documented in `--help`). `STALE` is the write-back guard's refusal
 *  (`--expected-hash`, `E_STALE_SOURCE`; `src/cli/source-hash.ts`). */
export const EXIT = { OK: 0, INTERNAL: 1, USER: 2, USAGE: 3, STALE: 4 } as const;

/**
 * The one non-exit-code a command may return: "I have installed a handle and the
 * process is now MINE — do not exit."
 *
 * Every dispatch arm of `runCli` (`src/cli/run.ts`) hands its code to `src/cli.ts`, which
 * ends the process with it — right for a one-shot command and fatal for a resident one:
 * `watch` would announce itself and then be killed by its own entry point if "returned
 * `EXIT.OK`" and "finished" were the same thing.
 *
 * This sentinel separates them at the only moment the distinction is known — inside
 * the command, right after the handle is installed — instead of leaving the caller to
 * infer it from a zero. That matters for the NEXT resident command: `finish()` in
 * `src/cli.ts` handles it for every arm at once, so a new resident command is correct
 * by returning this, and a command that forgets is *not* silently long-running — it
 * still exits, exactly as every one-shot arm does today.
 *
 * A resident command may still FAIL before it becomes resident: `watch` returns
 * `EXIT.USAGE` for a missing path. So the return type is a union, not a flag on the
 * command — the same invocation can end either way, and only the run knows which.
 */
export const RESIDENT = Symbol("resident");

/** What a command hands back: an exit code, or {@link RESIDENT} to keep the process alive. */
export type CommandResult = number | typeof RESIDENT;

/** A sink a command writes to: text, or the bytes of a binary artifact streamed with `-o -`. */
export interface CliWriter {
  write(chunk: string | Uint8Array): void;
}

/**
 * Everything a command reads from or writes to its process, as one value (`runCli`,
 * `src/cli/run.ts`). Commands write through `stdout`/`stderr` and read `-` input through
 * `readStdin`, never through `process.*`, so the whole CLI runs in-process with capturing
 * writers (`test/helpers/cli.ts`) as well as on the real process ({@link nodeIo}).
 *
 * `cwd` is the directory relative paths resolve against; Node's file system resolves them
 * against the process working directory, so the two must agree (the in-process runner changes
 * directory for a run that names another one).
 */
export interface CliIo {
  stdout: CliWriter;
  stderr: CliWriter;
  /** The whole of standard input, as bytes (the `-` input operand; read it once). */
  readStdin(): Buffer;
  cwd(): string;
  env: Readonly<Record<string, string | undefined>>;
  /** Whether a person may be reading: stdout or stderr is a terminal. Absent: no. */
  terminal?: boolean;
}

/**
 * The real process as a {@link CliIo}. Each write goes to `process.stdout`/`process.stderr` as
 * it is made (looked up per call, so a caller that swaps `process.stdout.write` still sees it);
 * with `src/cli.ts` and the `--install` banner, the only places the CLI touches the process
 * (`test/cli-io-seam.test.ts` holds the list).
 */
export function nodeIo(): CliIo {
  return {
    stdout: { write: (chunk) => void process.stdout.write(chunk) },
    stderr: { write: (chunk) => void process.stderr.write(chunk) },
    readStdin: () => readFileSync(0),
    cwd: () => process.cwd(),
    env: process.env,
    terminal: Boolean(process.stdout.isTTY || process.stderr.isTTY),
  };
}

export const HERE = dirname(fileURLToPath(import.meta.url));

export interface Args {
  _: string[];
  o?: string;
  width?: number;
  format?: string;
  write?: boolean;
  json?: boolean;
  /** `--json=brief`: (compile) the `--json` result without its `summary`. */
  jsonBrief?: boolean;
  quiet?: boolean;
  force?: boolean;
  profile?: string;
  strict?: boolean;
  /** Omit matched warnings from the listing, after all verdicts have been computed. */
  hideExpected?: boolean;
  /** `--rules`: (lint) print the effective ruleset with each number's provenance, lint nothing. */
  rules?: boolean;
  /** `-j/--jobs`: max concurrent renders for `batch`. */
  jobs?: number;
  /** `-s/--scale`: raster scale for PNG (`preview` defaults to 2). */
  scale?: number;
  /** Not a flag: `archlang.compile()` of the Python package asked, or a run just like it ({@link fromPythonCompile}). */
  python?: boolean;
  /** `--install`: auto-install a missing optional render dep, then retry. */
  install?: boolean;
  /** `--overlay <name[,name…]>` (repeatable, joined with commas): draw opt-in overlays (`circulation`, `headroom`: RM9.74's lines, `woflv`: RM9.75's table). */
  overlay?: string;
  /** `--error-svg`: on a broken plan, still emit a self-describing error-card image. */
  errorSvg?: boolean;
  /** `--keep-source`: (md) keep each rendered block's source after its image, folded. */
  keepSource?: boolean;
  /** `--in-place`: (md) update the Markdown file itself: each block keeps its source, its image above it. */
  inPlace?: boolean;
  /** `--accessible`: emit <title>/<desc>/role/aria accessibility metadata into the SVG. */
  accessible?: boolean;
  /** `--acc-id-prefix <p>`: with `--accessible`, the `<title>`/`<desc>` id prefix. */
  accIdPrefix?: string;
  /** `--annotate`: stamp each drawn element with its source span and identity (`data-span`, `data-arch-*`) in the SVG. */
  annotate?: boolean;
  /** `--ascii`: (preview) print the plan as ASCII text instead of a PNG. */
  ascii?: boolean;
  /** `--review`: (preview) render the review sheet: access graph, ringed warnings, legend, close-ups. */
  review?: boolean;
  /** `--combine-levels`: (compile/preview) every storey side by side in one picture (`src/cli/combine-levels.ts`). */
  combineLevels?: boolean;
  /** `--cols <n>`: target grid width for the `txt` / `--ascii` text renderer. */
  cols?: number;
  /** `--charset unicode|ascii`: glyph set for the text renderer (default unicode). */
  charset?: string;
  /** `--unsafe`: (fix) widen the applied-fix gate to also apply `maybe-incorrect` fixes. */
  unsafe?: boolean;
  /** `--refactor <name>`: (fix) apply one named, meaning-preserving refactoring instead of the fixes. */
  refactor?: string;
  /** `--dry-run`: (fix/finish) compute the result but never write it. */
  dryRun?: boolean;
  /** `--backup`: (fix/finish) save the original bytes to `<target>.bak` before overwriting in place. */
  backup?: boolean;
  /** `--only <sheet|furnish>`: (finish) run only this stage. */
  only?: string;
  /** `--reissue`: (finish) allow `paper`/`scale` to be replaced when the drawing does not fit them. */
  reissue?: boolean;
  /** `--expected-hash <sha256>`: (fix/finish/repair/fmt/reroll, required by edit) refuse unless the input's bytes hash to this. */
  expectedHash?: string;
  /** `--from-json`: (compile) read the input as Plan JSON (RPLAN shape), not `.arch`. */
  fromJson?: boolean;
  /** `--from <format>`: (import) the foreign format of the input file (`openplan3d`). */
  from?: string;
  /** `--graph <file>`: (validate) also check adjacency against an intended graph. */
  graph?: string;
  /** `--intent <file>`: (validate) also check the plan against a brief's intent JSON. */
  intent?: string;
  /** `--feedback`: (validate --intent) append deterministic per-violation correction prompts. */
  feedback?: boolean;
  /** `--brief <file>`: (score) the intent JSON to measure satisfaction against. */
  brief?: string;
  /** `--taste <profile>`: (score) the taste profile to score the plan under (ADR 0032). */
  taste?: string;
  /** `--stage <stage>`: (validate) report only the findings meaningful up to this authoring stage (PS7.1). */
  stage?: string;
  /** `--at <offset>`: (complete) source offset, in UTF-16 code units, to list completions at. */
  at?: number;
  /** `--room <id[,id…]>`: (describe) keep only these rooms and what touches them; (edit) the one room to change. */
  room?: string;
  /** `--zone <path[,path…]>`: (describe) keep only these declared zones' rooms. */
  zone?: string;
  /** `--select <key[,key…]>`: (describe) emit only these top-level keys of the JSON. */
  select?: string;
  /** `--facts <fact[,fact…]>`: (describe) also compute these opt-in derived facts. */
  facts?: string;
  /** `--waste <pct>`: (describe --facts quantities, takeoff) the waste percentage for `floor_area_with_waste_m2`. */
  waste?: number;
  /** `--code <CODE[,…]>`: (lint/validate) DISPLAY-filter diagnostics by code — never gating. */
  code?: string;
  /** `--severity <error|warning>`: (lint/validate) DISPLAY-filter diagnostics — never gating. */
  severity?: string;
  /** `--set NAME=value`: (impact) override a top-level `let` and compare before/after; (edit) `size.w=<mm>`. */
  set?: string;
  /** `--old <mm>`: (edit) the width written now. */
  old?: string;
  /** `--via <name>`: (edit) the top-level `let` the width reads. */
  via?: string;
  /** `--against <old.arch>`: (impact) compare the input against this older file. */
  against?: string;
  /** `--lock <id[,id…]>`: (impact/edit) ids that must not change between the sides (exit 2 if one did). */
  lock?: string;
  /** `--scale <k>` as written: (transform) the factor, read as text so no digit of it is lost. */
  factor?: string;
  /** `--level <starter|full>`: (context) the starter screen or the whole bundle. (Every other command reads `--level <n>` as `level`.) */
  contextLevel?: string;
  /** `--section <spec|workflow|cli|errors>`: (context) print one section of the bundle, not all of it. */
  section?: string;
  /** `--for <topic,…>`: (context) print these topics of the spec (AF43); `""` when no value follows the flag. */
  contextFor?: string;
  /** `--level <n>`: (compile/watch/preview/describe) narrow a multi-storey plan to one storey. */
  level?: number;
  /** `--view <iso|axon>`: (compile/preview) render the illustrative axonometric instead of the plan. */
  view?: string;
  /** `--theme <name>`: (compile/watch/batch/md/preview) draw with this named colour theme (`CompileOptions.theme`). */
  theme?: string;
  /** `--import-root <dir>`: the import root (default: working directory) alongside the entry directory. */
  importRoot?: string;
  /** `--template <name>`: (new) the shipped plan to write. */
  template?: string;
  /** `--list`: (new) print the template names instead of writing one. */
  listTemplates?: boolean;
  /** `--check-updates`: (doctor) also ask the npm registry for the latest version. */
  checkUpdates?: boolean;
  /** `--sources`: (describe) say where each element is written. */
  sources?: boolean;
  /** `--fixtures`: (manifest) print the fixture catalogue's sizes instead. */
  fixtures?: boolean;
  /** `--help`/`-h`: print the command's help instead of running it (handled in `runCli`). */
  help?: boolean;
  /** First malformed value, kept even if a later occurrence would overwrite it. Help still wins. */
  valueError?: string;
  /** Value-taking flags given more than once (the last value stands): `edit` refuses them. */
  repeatedFlags?: string[];
  /** Rejected tokens, including the `--flag=` marker for an empty number. */
  unknownFlags?: string[];
  /** First actual unknown option for spelling suggestions, excluding empty-number markers. */
  firstUnknownFlag?: string;
}

/** How a flag token is parsed: which {@link Args} field it fills, and with what. */
export interface FlagSpec {
  key: keyof Args;
  kind: "string" | "number" | "boolean";
  /** A command that reads this flag differently (`context --level starter` vs `describe --level 2`). */
  perCommand?: Record<string, { key: keyof Args; kind: "string" | "number" | "boolean" }>;
  /** A string flag that may be given more than once: each value joins the earlier ones as a
   * comma list (`--overlay headroom --overlay woflv` is `--overlay headroom,woflv`). */
  repeatable?: true;
  /** A boolean flag's written forms, `--flag=<word>`, by the command that takes them: the flag itself
   * is set, and the named field with it. Any other `=<word>` stays an unknown flag. */
  forms?: Record<string, Record<string, keyof Args>>;
}

/**
 * The one parse table: EVERY flag name and alias the CLI accepts, mapped to the
 * {@link Args} field it fills. Two invariants a drift test
 * (`test/cli-help.test.ts`) enforces both ways:
 *
 *  - every flag/alias in the manifest's command table (and its `globalFlags`) has an
 *    entry here, and every entry here is documented by the manifest;
 *  - a flag with a manifest `arg` is a value-taking (non-`boolean`) kind, and vice-versa.
 *
 * So the parser, the help renderer, `archlang manifest --json`, and `docs/cli-reference.md`
 * all describe the same CLI — an undeclared flag can no longer be silently swallowed as
 * a positional (which is how `--jsn` used to become an input filename).
 */
export const FLAG_KEYS: Record<string, FlagSpec> = {
  "--out": { key: "o", kind: "string" },
  "-o": { key: "o", kind: "string" },
  "--width": { key: "width", kind: "number" },
  "-w": { key: "width", kind: "number" },
  "--format": { key: "format", kind: "string" },
  "-f": { key: "format", kind: "string" },
  "--jobs": { key: "jobs", kind: "number" },
  "-j": { key: "jobs", kind: "number" },
  "--scale": { key: "scale", kind: "number", perCommand: { transform: { key: "factor", kind: "string" } } },
  "-s": { key: "scale", kind: "number" },
  "--cols": { key: "cols", kind: "number" },
  "--level": { key: "level", kind: "number", perCommand: { context: { key: "contextLevel", kind: "string" } } },
  "--at": { key: "at", kind: "number" },
  "--charset": { key: "charset", kind: "string" },
  "--profile": { key: "profile", kind: "string" },
  "--overlay": { key: "overlay", kind: "string", repeatable: true },
  "--old": { key: "old", kind: "string" },
  "--via": { key: "via", kind: "string" },
  "--room": { key: "room", kind: "string" },
  "--zone": { key: "zone", kind: "string" },
  "--select": { key: "select", kind: "string" },
  "--facts": { key: "facts", kind: "string" },
  "--waste": { key: "waste", kind: "number" },
  "--code": { key: "code", kind: "string" },
  "--severity": { key: "severity", kind: "string" },
  "--section": { key: "section", kind: "string" },
  "--for": { key: "contextFor", kind: "string" },
  "--set": { key: "set", kind: "string" },
  "--against": { key: "against", kind: "string" },
  "--lock": { key: "lock", kind: "string" },
  "--view": { key: "view", kind: "string" },
  "--theme": { key: "theme", kind: "string" },
  "--graph": { key: "graph", kind: "string" },
  "--intent": { key: "intent", kind: "string" },
  "--brief": { key: "brief", kind: "string" },
  "--taste": { key: "taste", kind: "string" },
  "--stage": { key: "stage", kind: "string" },
  "--only": { key: "only", kind: "string" },
  "--reissue": { key: "reissue", kind: "boolean" },
  "--expected-hash": { key: "expectedHash", kind: "string" },
  "--import-root": { key: "importRoot", kind: "string" },
  "--from-json": { key: "fromJson", kind: "boolean" },
  "--from": { key: "from", kind: "string" },
  "--feedback": { key: "feedback", kind: "boolean" },
  "--ascii": { key: "ascii", kind: "boolean" },
  "--review": { key: "review", kind: "boolean" },
  "--combine-levels": { key: "combineLevels", kind: "boolean" },
  "--install": { key: "install", kind: "boolean" },
  "--unsafe": { key: "unsafe", kind: "boolean" },
  "--dry-run": { key: "dryRun", kind: "boolean" },
  "--refactor": { key: "refactor", kind: "string" },
  "--backup": { key: "backup", kind: "boolean" },
  "--write": { key: "write", kind: "boolean" },
  "--json": { key: "json", kind: "boolean", forms: { compile: { brief: "jsonBrief" } } },
  "--quiet": { key: "quiet", kind: "boolean" },
  "-q": { key: "quiet", kind: "boolean" },
  "--force": { key: "force", kind: "boolean" },
  "--error-svg": { key: "errorSvg", kind: "boolean" },
  "--keep-source": { key: "keepSource", kind: "boolean" },
  "--in-place": { key: "inPlace", kind: "boolean" },
  "--accessible": { key: "accessible", kind: "boolean" },
  "--acc-id-prefix": { key: "accIdPrefix", kind: "string" },
  "--annotate": { key: "annotate", kind: "boolean" },
  "--hide-expected": { key: "hideExpected", kind: "boolean" },
  "--strict": { key: "strict", kind: "boolean" },
  "--fail-on-warning": { key: "strict", kind: "boolean" },
  "--rules": { key: "rules", kind: "boolean" },
  "--template": { key: "template", kind: "string" },
  "--list": { key: "listTemplates", kind: "boolean" },
  "--sources": { key: "sources", kind: "boolean" },
  "--fixtures": { key: "fixtures", kind: "boolean" },
  "--check-updates": { key: "checkUpdates", kind: "boolean" },
};

/** `--help`/`-h` is accepted by every command and handled inside {@link parseArgs}. */
export const HELP_FLAGS: readonly string[] = ["--help", "-h"];

const flagNames = (flags: readonly ManifestFlag[]): string[] =>
  flags.flatMap((f) => (f.alias ? [f.flag, f.alias] : [f.flag]));

/** The global flags every command tolerates (`--json`/`--quiet`), from the manifest. */
const GLOBAL_FLAG_NAMES: readonly string[] = flagNames(buildManifest("0.0.0").globalFlags);

/** Every flag token `command` accepts: its own flags, the global ones, help, and the
 * `--flag=<word>` forms it takes ({@link FlagSpec.forms}). */
export function allowedFlags(command: ManifestCommand): string[] {
  const names = [...new Set([...flagNames(command.flags), ...GLOBAL_FLAG_NAMES, ...HELP_FLAGS])];
  return names.flatMap((n) => [n, ...Object.keys(FLAG_KEYS[n]?.forms?.[command.name] ?? {}).map((w) => `${n}=${w}`)]);
}

/** A separate option-looking word stays an option. Show how to pass it literally instead. */
function missingValue(name: string, next: string | undefined, command?: ManifestCommand): string {
  const reason = name === "--overlay" ? "--overlay needs a name" : `${name} needs a value`;
  if (next === undefined) return reason;
  const flag = name.startsWith("--") ? name : command?.flags.find((f) => f.alias === name)?.flag;
  if (!flag) return reason;
  // Keep the example short and avoid suggesting a shell command with unquoted metacharacters.
  const example = /^[\w./-]{1,80}$/.test(next) ? next : "-name";
  return `${reason}. Write \`${flag}=${example}\` for a value that starts with \`-\``;
}

/** Render options are shared by several commands. Transform's decimal --scale is a separate key. */
function invalidValue(key: keyof Args, name: string, raw: string, value: string | number): string | undefined {
  if (typeof value === "string") {
    if (key === "charset" && raw !== "ascii" && raw !== "unicode")
      return `${name} needs ascii or unicode, got "${displayName(raw)}"`;
    // An empty path or filter can silently skip a check or hide its diagnostics.
    if (
      raw === "" &&
      ["o", "graph", "intent", "brief", "against", "section", "facts", "select", "room", "zone", "code"].includes(key)
    )
      return `${name} needs a value`;
    if (raw === "" && key === "template") return `--template needs a name (\`${CLI_NAME} new --list\` prints them all)`;
    return undefined;
  }
  if ((key === "width" || key === "scale") && (!Number.isFinite(value) || value <= 0))
    return `${name} needs a finite positive number, got "${displayName(raw)}"`;
  if ((key === "jobs" || key === "cols") && (!Number.isInteger(value) || value <= 0))
    return `${name} needs a positive integer, got "${displayName(raw)}"`;
  return undefined;
}

/**
 * Parse `argv` against {@link FLAG_KEYS}. When a `command` is given, a flag it does not
 * declare is rejected (collected into `unknownFlags`) rather than swallowed as a
 * positional; `--help`/`-h` short-circuits to `help: true` so `archlang describe --help`
 * prints help instead of failing on the missing input file.
 */
export function parseArgs(argv: string[], command?: ManifestCommand): Args {
  const allowed = command ? new Set(allowedFlags(command)) : null;
  const res: Args = { _: [] };
  const bag = res as unknown as Record<string, unknown>;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (HELP_FLAGS.includes(a)) {
      res.help = true;
      continue;
    }
    // `--flag=value` is `--flag value`, for a flag that takes one: `--level=-1`. A word that was a
    // positional stays one, and a boolean flag has no value to give, so it stays an unknown flag.
    // A form a boolean flag declares (`compile --json=brief`) is the one exception.
    const eq = a.startsWith("--") ? a.indexOf("=") : -1;
    const name = eq > 0 ? a.slice(0, eq) : a;
    const base = FLAG_KEYS[name];
    if (eq > 0 && command && allowed?.has(a)) {
      const field = base?.forms?.[command.name]?.[a.slice(eq + 1)];
      if (base && field) {
        bag[base.key] = true;
        bag[field] = true;
        continue;
      }
    }
    const spec = base && command ? (base.perCommand?.[command.name] ?? base) : base;
    if (spec && (!allowed || allowed.has(name)) && !(eq > 0 && spec.kind === "boolean")) {
      if (spec.kind === "boolean") bag[spec.key] = true;
      else {
        // Look ahead before consuming: leave options (including --help) to the next
        // iteration. A stream, a negative number or an explicit --out=--name is a value.
        const raw = eq > 0 ? a.slice(eq + 1) : argv[i + 1];
        if (raw === undefined || (eq < 0 && raw !== "-" && raw.startsWith("-") && Number.isNaN(Number(raw)))) {
          // A trailing --for already has a dedicated exit-3 response with the available topics.
          if (raw === undefined && spec.key === "contextFor") res.contextFor = "";
          else {
            res.valueError ??= missingValue(name, raw, command);
            // Direct command callers also check for an own property (e.g. --expected-hash).
            bag[spec.key] = undefined;
          }
          continue;
        }
        if (eq < 0) i++;
        // `--level=` and `--level ""`: `Number("")` is 0, which would write storey 0 unasked.
        if (spec.kind === "number" && raw.trim() === "") {
          res.valueError ??= `${name} needs a value`;
          res.unknownFlags ??= [];
          res.unknownFlags.push(`${name}=`);
          continue;
        }
        const value = spec.kind === "number" ? Number(raw) : raw;
        res.valueError ??= invalidValue(spec.key, name, raw, value);
        const prev = base?.repeatable === true ? bag[spec.key] : undefined;
        if (base?.repeatable !== true && Object.hasOwn(bag, spec.key)) {
          res.repeatedFlags ??= [];
          res.repeatedFlags.push(name);
        }
        bag[spec.key] = typeof prev === "string" ? `${prev},${raw}` : value;
      }
      continue;
    }
    // A `-`-leading token that isn't a flag this command takes is an error, never a
    // filename. Bare `-` stays the stdin sentinel. No value is consumed for it.
    if (a !== "-" && a.startsWith("-")) {
      res.unknownFlags ??= [];
      res.unknownFlags.push(a);
      res.firstUnknownFlag ??= a;
    } else res._.push(a);
  }
  return res;
}

/** The package version (for `archlang manifest`), read from the shipped package.json. */
function readVersion(): string {
  for (const rel of ["../package.json", "../../package.json"]) {
    const p = resolvePath(HERE, rel);
    if (existsSync(p)) {
      try {
        return (JSON.parse(readFileSync(p, "utf8")).version as string) ?? "0.0.0";
      } catch {
        /* fall through */
      }
    }
  }
  return "0.0.0";
}
export const VERSION = readVersion();

/** Read the original bytes so a command can reject lossy decoding before it writes. */
export function readInputBytes(io: CliIo, path: string): Buffer {
  return path === "-" ? io.readStdin() : readFileSync(resolvePath(path));
}

export function decodeInput(bytes: Buffer): { source: string; lossless: boolean } {
  const source = bytes.toString("utf8");
  // A decoder substitution always produces U+FFFD, but an author can also write U+FFFD.
  // Only that case needs a round trip. Buffer keeps a leading BOM in the text.
  const lossless = !source.includes("\uFFFD") || bytes.equals(Buffer.from(source));
  return { source, lossless };
}

/** Read source from a file, or from stdin when `path` is `-`. */
export function readInput(io: CliIo, path: string): string {
  return path === "-" ? io.readStdin().toString("utf8") : readFileSync(resolvePath(path), "utf8");
}

/**
 * The directory `--import-root` named for this run, set by `runCli` (`src/cli/run.ts`) before
 * the command runs and cleared after a run that does not stay resident (so every command that
 * compiles honours it without threading it through each call site); `undefined` means the
 * working directory.
 */
let importRootFlag: string | undefined;

/**
 * Set the import root from `--import-root` (EH-D7). Returns an error message when `dir` is not an
 * existing directory, so `runCli` can refuse it as a usage error before anything compiles.
 */
export function setImportRoot(dir: string | undefined): string | null {
  if (dir === undefined) {
    importRootFlag = undefined;
    return null;
  }
  try {
    if (dir !== "" && statSync(dir).isDirectory()) {
      importRootFlag = resolvePath(dir);
      return null;
    }
  } catch {
    /* fall through */
  }
  return `--import-root "${dir}" is not a directory`;
}

/**
 * `child` is `root` itself or lies under it (both absolute; case-insensitive on Windows via
 * `relative`). Only a whole `..` segment leaves the root: `..evil.arch` is a file inside it, and
 * `D:\proj2` is not under `D:\proj`.
 */
function isWithin(root: string, child: string): boolean {
  const rel = relative(root, child);
  if (rel === "") return true;
  return rel !== ".." && !rel.startsWith("../") && !rel.startsWith("..\\") && !isAbsolute(rel);
}

const realOrNull = (p: string): string | null => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};

/** The real path of `p`'s nearest existing ancestor (or of `p`), or `null` when none resolves. */
function nearestRealAncestor(p: string): string | null {
  for (let at = dirname(p); ; at = dirname(at)) {
    const real = realOrNull(at);
    if (real !== null) return real;
    if (dirname(at) === at) return null;
  }
}

const isArch = (p: string): boolean => /\.arch$/i.test(p);

// A zero inode carries no identity. Keep full-width device and file numbers
// for both entry aliases and the index of modules protected from overwrites.
const fileIdentity = (stat: BigIntStats) => (stat.ino === 0n ? undefined : `${stat.dev}:${stat.ino}`);

interface ModuleFile {
  text: string;
  bytes: Buffer;
  stat: BigIntStats;
}

/**
 * A real-filesystem {@link World}: imports resolve against `baseDir`; `now` is the wall clock.
 * The one spot Node APIs + real time are allowed. Tests and scripts build one with no `CliIo`, so
 * the default root is the process directory, read here (allow-listed in
 * `test/cli-io-seam.test.ts`); `runArch` keeps the process directory equal to `io.cwd()`.
 *
 * An import is ROOTED (EH-D7): it is read only when its real path (symbolic links and junctions
 * followed) lies under `root` (`--import-root`, else the working directory) or under `baseDir`
 * (the entry file's own directory), and ends in `.arch`, and only up to {@link MODULE_CAP_BYTES}.
 * A refusal is not thrown: `read` returns `null` and `refusal` names the catalogued code, which
 * the importer reports at the `import`.
 *
 * No existence oracle outside the roots: a path whose written form leaves them is refused before
 * the file system is touched. A path written inside them that a link carries out is judged on
 * real paths: the file's own when it exists, else its nearest existing ancestor's. So a missing
 * and an existing file beyond a link both read `E_IMPORT_OUTSIDE_ROOT`; only a file missing
 * INSIDE the roots is `E_IMPORT_NOT_FOUND`.
 */
export function makeNodeWorld(
  base: string | ImportBase,
  root?: string,
): World & { readModule(path: string): ModuleFile | null } {
  const { dir: baseDir, entry } = typeof base === "string" ? { dir: base } : base;
  const rootLexical = resolvePath(root ?? importRootFlag ?? process.cwd());
  // The entry file's own directory is always a root too: a plan may import what sits beside or
  // below it wherever it was started from. Each root is held as written and as its real path.
  const roots = [rootLexical, resolvePath(baseDir)].flatMap((r) => {
    const real = realOrNull(r);
    return real === null ? [] : [{ lexical: r, real }];
  });
  const refusals = new Map<string, WorldRefusal>();
  const outside = (path: string): WorldRefusal => ({
    code: "E_IMPORT_OUTSIDE_ROOT",
    message: `Imported module "${path}" is outside the import root (the working directory, or --import-root) and the plan's own directory; pass --import-root <dir> naming a directory that contains it`,
  });
  const notArch = (path: string): WorldRefusal => ({
    code: "E_IMPORT_NOT_ARCH",
    message: `Imported module "${path}" is not an .arch file`,
  });
  const inRoot = (abs: string): boolean => roots.some((r) => isWithin(r.lexical, abs) || isWithin(r.real, abs));
  const inRealRoot = (real: string): boolean => roots.some((r) => isWithin(r.real, real));
  const checkedPath = (path: string): string | WorldRefusal | null => {
    // A NUL cannot name a file; refusing it here keeps `fs` from throwing on it.
    if (path.includes("\0")) return null;
    const abs = resolvePath(baseDir, path);
    if (!inRoot(abs)) return outside(path);
    if (!isArch(abs)) return notArch(path);
    const real = realOrNull(abs);
    if (real === null) {
      const ancestor = nearestRealAncestor(abs);
      return ancestor !== null && inRealRoot(ancestor) ? null : outside(path);
    }
    if (!inRealRoot(real)) return outside(path);
    if (!isArch(real)) return notArch(path);
    return real;
  };
  const entryPath = entry === undefined ? undefined : resolvePath(baseDir, entry);
  let identity: string | undefined;
  const isEntry = (path: string): boolean => {
    if (entryPath === undefined) return false;
    // A prospective output may not exist yet. Other aliases must pass the same
    // root and extension checks as a read before we compare file identities.
    if (resolvePath(baseDir, path) === entryPath) return true;
    try {
      const real = checkedPath(path);
      if (typeof real !== "string") return false;
      identity ??= fileIdentity(statSync(entryPath, { bigint: true }));
      const candidate = statSync(real, { bigint: true });
      return identity !== undefined && identity === fileIdentity(candidate);
    } catch {
      return false;
    }
  };
  const attempt = (path: string): ModuleFile | WorldRefusal | null => {
    const real = checkedPath(path);
    if (typeof real !== "string") return real;
    const st = statSync(real, { bigint: true });
    if (!st.isFile()) return null;
    const tooLarge = (): WorldRefusal => ({
      code: "E_IMPORT_TOO_LARGE",
      message: `Imported module "${path}" is larger than ${String(MODULE_CAP_BYTES)} bytes`,
    });
    if (st.size > MODULE_CAP_BYTES) return tooLarge();
    const bytes = readFileSync(real);
    const text = bytes.toString("utf8");
    // The file may have grown since the stat.
    return utf8ByteLength(text) > MODULE_CAP_BYTES ? tooLarge() : { bytes, text, stat: st };
  };
  const readModule = (path: string): ModuleFile | null => {
    let r: ModuleFile | WorldRefusal | null;
    try {
      r = attempt(path);
    } catch {
      r = null;
    }
    if (r && "code" in r) {
      refusals.set(path, r);
      return null;
    }
    refusals.delete(path);
    return r;
  };
  return {
    ...(entry === undefined ? {} : { entry, isEntry }),
    readModule,
    read: (path) => readModule(path)?.text ?? null,
    refusal: (path: string) => refusals.get(path),
    now: () => new Date(),
  };
}

/** Imports are keyed relative to the entry directory. Stdin has no file identity. */
export interface ImportBase {
  dir: string;
  entry?: string;
}

export function baseDirOf(io: CliIo, input: string): ImportBase {
  if (input === "-") return { dir: io.cwd() };
  const path = resolvePath(input);
  return { dir: dirname(path), entry: basename(path) };
}

/** Bound the name a human note or a usage error echoes, before quoting or joining it. */
export const displayName = (name: string): string => echoName(name, 80);

/** The MCP vocabulary. A completed verdict (validate, score, a working link or a failed impact
 * lock on resolved plans) can be false without refusing the call. Ordinary refusals are source
 * errors unless the caller says otherwise.
 * Append the key only to the envelope, preserving the order of all existing fields. */
export type ErrorKind = "arguments" | "source" | "environment" | "internal";

export function emitJson(io: CliIo, obj: unknown, failure: ErrorKind | "verdict" = "source"): void {
  const value = failure !== "verdict" && isRecord(obj) && obj.ok === false ? { ...obj, error_kind: failure } : obj;
  io.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

/**
 * The catalog's one-line remedy for a diagnostic, rendered in `formatDiagnostic`'s
 * `= help:` style — or `""` when the code is uncatalogued (or carries no fix), so a
 * bare `= fix:` line is never printed. JSON mode already carries this field
 * (`diagnosticToJson`); this is the human-mode parity so a reader of stderr does not
 * have to run `archlang explain <CODE>` to learn the remedy.
 */
function catalogFixLine(d: Diagnostic): string {
  // A diagnostic that names a cause says to fix that root first, as its JSON `fix` does (RM9.4).
  const fix = diagnosticFix(d, (code) => (code ? ERROR_CATALOG[code]?.fix : undefined));
  return fix ? `\n  = fix: ${fix}` : "";
}

/** Print snippets and catalog fixes. Collect at most one pasteable example for lint's footer. */
export function emitDiagnosticsHuman(
  io: CliIo,
  source: string,
  diags: Diagnostic[],
  quiet?: boolean,
  suggestExpectation = false,
): string | undefined {
  if (quiet || !diags.length) return;
  const format = diagnosticFormatter(source);
  let example: string | undefined;
  for (const d of diags) {
    io.stderr.write(`${format(d)}${catalogFixLine(d)}\n\n`);
    if (suggestExpectation && d.severity === "warning" && !d.expectation && d.code)
      example ??= expectationExample(d.code, d);
  }
  return example;
}

/** Count even a zero so a caller can tell that the display option took effect. */
export function emitHiddenExpected(io: CliIo, count: number | undefined): void {
  if (count !== undefined) io.stderr.write(`${count} expected warning${count === 1 ? "" : "s"} hidden.\n`);
}

export const hasErrors = (diags: Diagnostic[]): boolean => diags.some((d) => d.severity === "error");

/** A plain (non-array) object — used to sniff the `--graph` / Plan-JSON shapes. */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Convert Plan-JSON text (`--from-json`) to canonical `.arch` source. On a JSON
 * syntax error or a shape/kind problem, returns the error diagnostics (with the
 * partially-generated source, when any, so line/col projection still works);
 * on success returns the `.arch` string the compile pipeline then consumes, and in `notes` the
 * warnings about the JSON itself, which compiling that string cannot raise.
 */
export function sourceFromJson(
  jsonText: string,
): { source: string; notes: Diagnostic[] } | { error: Diagnostic[]; generated?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    return { error: [{ severity: "error", code: "E_JSON_SCHEMA", message: `invalid JSON: ${(e as Error).message}` }] };
  }
  const { source, diagnostics } = planFromJson(parsed);
  if (source === undefined || hasErrors(diagnostics)) return { error: diagnostics, generated: source };
  return { source, notes: diagnostics.filter((d) => d.code?.startsWith("W_JSON_")) };
}

export function defaultOut(input: string, format: Format): string {
  if (input === "-") return `out.${format}`;
  return resolvePath(input).replace(/\.arch$/i, "") + "." + format;
}

/**
 * The per-storey output path for a multi-storey plan: `<stem>.L<level>.<ext>` — `plan.svg`
 * becomes `plan.L1.svg`, `plan.L-1.svg` for a basement. Derived from whatever target the
 * caller gave (`-o` or the default), so `-o out/house.svg` writes `out/house.L1.svg` and a
 * level's file always sits where a single-file compile would have.
 */
export function levelTarget(target: string, level: number): string {
  const i = target.lastIndexOf(".");
  const slash = Math.max(target.lastIndexOf("/"), target.lastIndexOf("\\"));
  // No extension (or the only dot is in a directory name) → just append the suffix.
  if (i <= slash) return `${target}.L${level}`;
  return `${target.slice(0, i)}.L${level}${target.slice(i)}`;
}

/** A `-o` target that names its storey by itself: `{level}` stands for the number. */
const LEVEL_TOKEN = "{level}";

/**
 * Where one storey lands: `{level}` in the target is the storey's number, and a target without it
 * takes the {@link levelTarget} suffix. Kept apart from `levelTarget`, which the playground's file
 * name is held in lockstep with: a browser download has no target to carry the word.
 */
export function storeyTarget(target: string, level: number): string {
  return target.includes(LEVEL_TOKEN) ? target.replaceAll(LEVEL_TOKEN, String(level)) : levelTarget(target, level);
}

/**
 * `-o -` streams ONE artifact, but a multi-storey plan renders one per storey — so the two
 * only compose with `--level <n>`. Same doctrine as {@link stdoutJsonConflict}: refuse
 * loudly (exit 3) instead of silently picking a page or writing files nobody asked for.
 */
export function stdoutMultiPage(io: CliIo, command: string, levels: readonly number[]): number {
  return usageErrorFor(
    io,
    command,
    `\`-o -\` streams a single drawing, but this plan has ${levels.length} levels (${levels.join(", ")}) and renders one file per level — ` +
      `add \`--level <n>\` to stream one storey, or give \`-o <file>\` to write <stem>.L<level> files`,
  );
}

/** How many candidates a usage error may echo before it stops being bounded itself. */
const ECHO_CAP = 20;

/** ` (did you mean "x"?)`, or `""` when nothing is close enough. */
export function didYouMean(name: string, candidates: readonly string[]): string {
  const c = closest(name, [...candidates]);
  return c === null ? "" : ` (did you mean "${c}"?)`;
}

/** `a, b, c, … (+N more)` — an error message that lists options must stay small. */
export function echoList(items: readonly (string | number)[]): string {
  const shown = items.slice(0, ECHO_CAP);
  const more = items.length - shown.length;
  return `${shown.join(", ")}${more > 0 ? `, … (+${more} more)` : ""}`;
}

/**
 * Whether `archlang.compile()` of the Python package started this run. The package sets
 * `ARCHLANG_PYTHON_ENTRY` for its `archlang` command too, whose user types flags, so the arguments must be
 * exactly the ones `compile()` passes, with no terminal on either output (`short-names/pypi/src/archlang/_run.py`).
 * That user can still type exactly those with both outputs redirected, which nothing here tells apart.
 */
export function fromPythonCompile(argv: readonly string[], io: CliIo): boolean {
  if (!io.env.ARCHLANG_PYTHON_ENTRY || io.terminal) return false;
  const [cmd, input, out, target, level, ...rest] = argv;
  if (cmd !== "compile" || input !== "-" || out !== "-o" || target !== "-" || rest.length > 0) return false;
  return level === undefined || /^--level=-?\d+$/.test(level);
}

/**
 * A storey problem of `archlang.compile()`: exit 3, as on the command line. Without a terminal, the package's
 * `archlang compile - -o -` with its output redirected (a CI step) looks the same ({@link fromPythonCompile}), so
 * the message and the usage give both spellings.
 */
export function pythonLevelError(io: CliIo, want: number | undefined, levels: readonly number[]): number {
  const have = echoList(levels);
  const spelled = (n: number | undefined): string => `\`level=${n}\` in Python, \`--level ${n}\` on the command line`;
  const msg =
    want === undefined
      ? `this plan has ${levels.length} levels (${have}), and one SVG holds one storey — name the one to draw: ${spelled(levels[0])}`
      : levels.length === 0
        ? `level ${want} was asked for (${spelled(want)}), but this plan declares no \`level\` blocks (it is single-storey) — leave it out`
        : `unknown level ${want} (plan has ${have}) — name one of them: ${spelled(levels[0])}`;
  const code = usageErrorFor(io, "compile", msg);
  io.stderr.write("usage in Python: archlang.compile(source, *, level=None, timeout=None)\n");
  return code;
}

/** The exit-3 usage error for a `--level <n>` that the plan does not declare. */
export function unknownLevel(io: CliIo, command: string, want: number, levels: readonly number[]): number {
  if (levels.length === 0) {
    return usageErrorFor(
      io,
      command,
      `--level ${want} was given but this plan declares no \`level\` blocks (it is single-storey) — drop --level`,
    );
  }
  return usageErrorFor(io, command, `unknown --level ${want} (plan has ${levels.join(", ")})`);
}

/** Parse + validate the `-f` format, or `null` if it's not a known format. */
/**
 * The format an output path names, for `compile` with no `-f`: otherwise `-o plan.pdf` writes SVG
 * bytes under a `.pdf` name and reports success. An unknown extension names none (the default).
 */
export function formatOfOutput(out: string | undefined): Format | undefined {
  const ext = out?.match(/\.([a-z]+)$/i)?.[1]?.toLowerCase();
  return ext && FORMAT_IDS.has(ext) ? (ext as Format) : undefined;
}

export function parseFormat(args: Args): Format | null {
  const fmt = (args.format ?? "svg").toLowerCase();
  return FORMAT_IDS.has(fmt) ? (fmt as Format) : null;
}

/** The overlays `--overlay` can name, in the order `compile()` is handed them. */
export const OVERLAY_NAMES = ["circulation", "headroom", "woflv"] as const;
export type OverlayName = (typeof OVERLAY_NAMES)[number];

/**
 * `--overlay a,b` (or the flag given more than once) as the list `compile()` takes, in
 * {@link OVERLAY_NAMES} order with repeats dropped; or the usage error for an empty value or an
 * unknown name. Like `--facts`, a name the CLI does not know is refused, never ignored: a
 * misspelt overlay that drew nothing would read as a plan with nothing to show.
 */
export function parseOverlays(value: string): { overlays: OverlayName[] } | { error: string } {
  // An empty piece (`--overlay woflv --overlay`, `woflv,`) is a name left out, refused like a
  // value left out altogether rather than dropped.
  const names = value.split(",").map((s) => s.trim());
  const available = OVERLAY_NAMES.join(", ");
  if (names.includes("")) return { error: `--overlay needs a name (available: ${available})` };
  for (const n of names) {
    if (!(OVERLAY_NAMES as readonly string[]).includes(n)) {
      const hint = closest(n, [...OVERLAY_NAMES]);
      const mean = hint === null ? "" : ` (did you mean "${hint}"?)`;
      return { error: `unknown --overlay name "${n}"${mean} (available: ${available})` };
    }
  }
  return { overlays: OVERLAY_NAMES.filter((n) => names.includes(n)) };
}
/**
 * Resolve `--view <iso|axon>`, or say precisely why it cannot be honoured.
 *
 * Five refusals, every one an exit-3 usage error rather than a silent fallback to the
 * plan — a flag that quietly does nothing is how a user comes to believe they are looking
 * at a drawing they are not:
 *
 *  - an unrecognised value, with a did-you-mean, exactly as an unknown verb is treated;
 *  - `-f txt`, because the ASCII backend reads a plan (it identifies a room as a polygon
 *    on the `floor` pass) and would print a meaningless grid from a projection;
 *  - `-f json`, because Plan JSON is the plan's model rather than a drawing, so a view has
 *    nothing to change in it and would hand back the plan as though it were the view;
 *  - `--level`, because the view is ONE drawing of the whole building and has no per-storey
 *    page to narrow to. This one has to be refused *here* and not left to the render path:
 *    a view returns no `pages`, so the generic handler saw an empty level list and told the
 *    author that a plan with two `level` blocks "declares no `level` blocks (it is
 *    single-storey)" — a confident wrong answer about their own source, which is worse
 *    than any silence;
 *  - `--overlay`, because an overlay is a MEASUREMENT drawn on a plan — routes and
 *    bottleneck markers, or headroom lines — and the whole contract of this view is that
 *    nothing measured reaches it. `toIso` does not draw one, so accepting the flag would ignore it.
 *
 * **Deprecated**: a valid `--view` prints a one-line notice on stderr (never stdout); `--quiet` silences it.
 *
 * Returns `{ view: undefined }` when the flag is absent, which is every existing call.
 */
export function resolveView(
  io: CliIo,
  args: Args,
  format: Format,
  command: string,
): { view?: ViewName } | { code: number } {
  if (args.view === undefined) return {};
  const name = args.view;
  if (!isViewName(name)) {
    const hint = closest(name, [...VIEW_NAMES]);
    return {
      code: usageErrorFor(
        io,
        command,
        `unknown view "${name}" — expected one of: ${VIEW_NAMES.join(", ")}` +
          (hint === null ? "" : ` (did you mean "${hint}"?)`),
      ),
    };
  }
  if (format === "txt") {
    return {
      code: usageErrorFor(
        io,
        command,
        "--view cannot be combined with -f txt — the ASCII backend draws a PLAN, not a projection (use svg, pdf, png or dxf)",
      ),
    };
  }
  if (format === "json") {
    return {
      code: usageErrorFor(
        io,
        command,
        "--view cannot be combined with -f json — Plan JSON is the plan's model, not a drawing of it (drop --view)",
      ),
    };
  }
  if (args.level !== undefined) {
    return {
      code: usageErrorFor(
        io,
        command,
        `--view draws ONE picture of the whole building, with every storey stacked, so --level ${args.level} has nothing to narrow — drop one of the two (\`--level\` alone renders that storey's PLAN)`,
      ),
    };
  }
  if (args.overlay !== undefined) {
    const parsed = parseOverlays(args.overlay);
    const shown = "overlays" in parsed ? parsed.overlays.join(",") : args.overlay;
    return {
      code: usageErrorFor(
        io,
        command,
        `--view cannot be combined with --overlay ${shown} — an overlay draws a measurement on the floor plan (circulation routes and bottlenecks, headroom lines, or the woflv table), and a projection draws nothing measured`,
      ),
    };
  }
  if (args.annotate) {
    return {
      code: usageErrorFor(
        io,
        command,
        "--view cannot be combined with --annotate — it stamps each element of the floor plan with its source span and identity, and a projection draws no such element (drop one of the two)",
      ),
    };
  }
  if (!args.quiet)
    io.stderr.write("note: --view is deprecated — illustrative only; removed in 2.0 (ArchLang draws plans)\n");
  return { view: name };
}

/**
 * `--theme <name>`: the named colour theme as `CompileOptions.theme`, or the exit-3 usage error that
 * says why not. The names are the keys of `THEMES`, read, never retyped, so a theme added to the
 * core is accepted here with no edit. An unknown name lists them, with a did-you-mean.
 *
 * Refused, not ignored, where the output carries no theme colour (the same reason `--view` and
 * `refuseJsonDrawingFlags` give): `-f json` is the plan's model, `-f txt` / `--ascii` draws
 * characters, `-f dxf` colours by fixed AIA layer. Absent flag: `{}`, so the compile options (and
 * every byte) are what they were.
 */
export function resolveTheme(
  io: CliIo,
  args: Args,
  format: Format,
  command: string,
): { theme?: Partial<Theme> } | { code: number } {
  if (args.theme === undefined) return {};
  const name = args.theme;
  const names = Object.keys(THEMES);
  if (!Object.hasOwn(THEMES, name)) {
    const hint = closest(name, names);
    return {
      code: usageErrorFor(
        io,
        command,
        `unknown theme "${name}" — expected one of: ${names.join(", ")}` +
          (hint === null ? "" : ` (did you mean "${hint}"?)`),
      ),
    };
  }
  if (format === "json" || format === "txt" || format === "dxf") {
    const why =
      format === "json"
        ? "Plan JSON is the plan's model, not a drawing of it"
        : format === "txt"
          ? "the text renderer draws characters, not colours"
          : "DXF colours its entities by fixed layer, not by theme";
    return {
      code: usageErrorFor(io, command, `--theme cannot be combined with -f ${format} — ${why} (use svg, pdf or png)`),
    };
  }
  return { theme: THEMES[name]! };
}

/**
 * `-f json` with a flag that only changes a DRAWING: an exit-3 usage error, for the reason
 * {@link resolveView} gives — a flag that quietly does nothing is how a user comes to believe
 * the output carries something it does not. Plan JSON is the plan's model, so a page width, a
 * raster scale, accessibility markup or a diagnostic overlay has nothing in it to change.
 * Returns the exit code to stop with, or `undefined` to go on.
 */
export function refuseJsonDrawingFlags(io: CliIo, args: Args, format: Format, command: string): number | undefined {
  if (args.accessible && format !== "svg" && format !== "json")
    return usageErrorFor(
      io,
      command,
      `--accessible cannot be combined with -f ${format} — it adds SVG metadata (drop it or use -f svg)`,
    );
  // `--annotate` stamps attributes onto SVG elements. Text already compiles with it (the flag
  // moves nothing there); a pdf, png or dxf has nowhere to carry them, so the flag would do nothing.
  if (args.annotate && format !== "json" && format !== "svg" && format !== "txt")
    return usageErrorFor(
      io,
      command,
      `--annotate cannot be combined with -f ${format} — it stamps attributes onto the SVG's elements, and a ${format} carries none (drop it)`,
    );
  if (format !== "json") return undefined;
  const given = [
    args.accessible ? "--accessible" : undefined,
    args.annotate ? "--annotate" : undefined,
    args.overlay !== undefined ? "--overlay" : undefined,
    args.width !== undefined ? "--width" : undefined,
    args.scale !== undefined ? "--scale" : undefined,
  ].filter((f): f is string => f !== undefined);
  if (given.length === 0) return undefined;
  return usageErrorFor(
    io,
    command,
    `${given.join(", ")} cannot be combined with -f json — ${given.length === 1 ? "it changes" : "they change"} a drawing, and Plan JSON is the plan's model, not a drawing of it (drop ${given.length === 1 ? "it" : "them"})`,
  );
}

/**
 * `--combine-levels` with something it cannot mean: exit 3, for the reason {@link resolveView}
 * gives. It joins the storeys' drawings into one SVG or PNG, so another format, one chosen storey,
 * a `{level}` file name or a different picture (`--view`, `--review`, `--ascii`) contradicts it.
 * Returns the exit code to stop with, or `undefined` to go on.
 */
export function refuseCombineLevels(io: CliIo, args: Args, format: Format, command: string): number | undefined {
  if (!args.combineLevels) return undefined;
  const clash = args.ascii
    ? "--ascii"
    : args.review
      ? "--review"
      : args.view !== undefined
        ? "--view"
        : args.level !== undefined
          ? "--level"
          : args.o?.includes(LEVEL_TOKEN)
            ? `${LEVEL_TOKEN} in -o`
            : format !== "svg" && format !== "png"
              ? `-f ${format}`
              : undefined;
  if (clash === undefined) return undefined;
  return usageErrorFor(
    io,
    command,
    `--combine-levels cannot be combined with ${clash}: it draws every storey's plan in one ${command === "preview" ? "PNG" : "SVG or PNG"} file`,
  );
}

/** Default an omitted `--charset` to Unicode after argument validation. */
export const asciiCharset = (args: Args): "unicode" | "ascii" => (args.charset === "ascii" ? "ascii" : "unicode");

export function usageError(io: CliIo, msg: string): number {
  io.stderr.write(`error: ${msg}\n`);
  return EXIT.USAGE;
}

/**
 * The exit-3 shape `runCli` uses for a rejected flag: `error: <msg>` followed by the
 * manifest-derived `usage:` echo and the `--help` pointer. Exported so a command that
 * rejects a flag *combination* (which `runCli` cannot see, because it is not an unknown
 * token) reports it in exactly the same way — one usage-error path, not two.
 */
export function usageErrorFor(io: CliIo, command: string, msg: string): number {
  const code = usageError(io, msg);
  const c = findCommand(buildManifest(VERSION), command);
  if (c) io.stderr.write(`usage: ${usageLine(c)}   (try \`${CLI_NAME} ${c.name} --help\`)\n`);
  return code;
}

/**
 * `-o -` streams the artifact to stdout; `--json` puts its result envelope there. Both
 * at once is unresolvable — and quietly redirecting the artifact to a default filename
 * (what `compile`/`preview`/`md` used to do) writes a file the caller never asked for
 * and never hears about. So it is a loud usage error (exit 3) instead: silent misuse is
 * exactly what the self-describing CLI surface exists to prevent.
 */
export function stdoutJsonConflict(io: CliIo, command: string): number {
  const remedy = command === "repair" ? "drop --json or omit -o" : "drop --json or give `-o <file>`";
  return usageErrorFor(
    io,
    command,
    `\`-o -\` (stream to stdout) conflicts with --json (the JSON envelope owns stdout) — ${remedy}`,
  );
}

/** Does `target` end in a path separator (`dir/`, and `dir\` on Windows)? Resolving it drops the
 *  separator, so `-o dir/` would write a FILE named `dir`. */
export function endsInSeparator(target: string): boolean {
  return target.endsWith("/") || (sep === "\\" && target.endsWith("\\"));
}

/** The one line for an output file path that names a directory, by its trailing separator. */
export const separatorRefusal = (target: string): string =>
  `cannot write ${target}: it ends in a path separator, so it names a directory, and -o names a file`;

/**
 * Create the directory an output file goes in, as `batch -o <dir>` always has, so a
 * `-o some/new/dir/x.svg` writes instead of failing with a raw `ENOENT`. Called only
 * once there is something to write, so a plan that does not compile leaves no empty
 * directory behind. Returns the one-line reason when the file cannot be written there: the
 * path ends in a separator (checked before anything is created), the directory cannot exist
 * (a file already stands on its path, the same wording `batch` reports), or a directory
 * already stands where the file would go (a raw `EISDIR` otherwise).
 */
export function ensureOutputDir(target: string): string | undefined {
  if (endsInSeparator(target)) return separatorRefusal(target);
  const path = resolvePath(target);
  const dir = dirname(path);
  try {
    mkdirSync(dir, { recursive: true });
  } catch (e) {
    return `cannot create the output directory ${dir}: ${(e as Error).message}`;
  }
  let isDir = false;
  try {
    isDir = statSync(path).isDirectory();
  } catch {
    // nothing stands there yet: the usual case
  }
  if (isDir) return `cannot write ${path}: it is a directory, and the output is a file — name a file inside it`;
  return undefined;
}

/**
 * Write a `-o` output file, creating its directory first ({@link ensureOutputDir}). Pass the
 * user's own `-o` argument as `named` where the target is that argument (not a derived path).
 * Throws an `Error` whose message is the one line to report; every caller already
 * turns a write failure into {@link ioError}.
 */
export function writeOutput(target: string, data: string | Uint8Array, named?: string): void {
  const why = ensureOutputDir(target);
  if (why !== undefined) throw new Error(why);
  const path = resolvePath(target);
  // `named` is the `-o` argument as typed. Only when the target IS that argument, unresolved and
  // exactly `/dev/stdout`, `/dev/stderr` or `/dev/fd/<n>`, is its link opened (src/cli/artifact.ts).
  // On Windows the resolved path never equals it, so the exception does not arise there.
  const stream = named !== undefined && isNamedStream(named) && path === named;
  writeArtifact(path, data, stream);
}

/**
 * A relocated sibling may sit outside the caller's import root. Only test it for
 * equality with bytes the input World already allowed. No text from this path
 * can reach the linker, and a mismatch retains the ordinary root refusal.
 */
function matchingCopy(file: string, expected: Buffer): BigIntStats | undefined {
  try {
    const real = realOrNull(file);
    if (!real || !isArch(file) || !isArch(real)) return;
    const stat = statSync(real, { bigint: true });
    if (stat.isFile() && stat.size === BigInt(expected.length) && readFileSync(real).equals(expected)) return stat;
  } catch {
    // An unreadable copy cannot establish equality.
  }
  return undefined;
}

// Keep both the distinguishing directory and the filename. Never echo module contents.
export const showImportPath = (path: string) => {
  const tail = cutBack(path, path.length - 80);
  // One long letter can hold both cuts: then nothing is left out.
  const whole = path.length <= 160 || clusterCut(path, 80) >= tail;
  return (whole ? path : displayName(path) + path.slice(tail)).replaceAll(/\p{Cc}/gu, "?");
};

function existingOutput(file: string): BigIntStats | undefined {
  try {
    return lstatSync(resolvePath(file), { bigint: true });
  } catch {
    return undefined; // A new file is normal. The writer handles output path errors.
  }
}

function refuseImportWrite(io: CliIo, args: Args, target: string, error: string, hash?: string): number {
  if (args.json)
    emitJson(
      io,
      { ok: false, wrote: false, reason: "import-changed", error, target: showImportPath(target), source_hash: hash },
      "environment",
    );
  else if (!args.quiet) io.stderr.write(`error: ${error}\n`);
  return EXIT.USER;
}

/**
 * Index the modules the linker actually reads, including nested ones. Store only
 * their names by exact file identity. A drawing may have several output paths
 * known only after compilation, and any one can be a hard link to a module.
 * The entry itself is not an import, so an in-place edit is still allowed.
 */
export function outputWorld(base: string | ImportBase) {
  const original = makeNodeWorld(base);
  const imports = new Map<string, string>();
  const remember = (path: string, stat: BigIntStats) => {
    const key = fileIdentity(stat);
    if (key !== undefined) imports.set(key, path);
  };
  const readModule = (path: string) => {
    const file = original.readModule(path);
    if (file) remember(path, file.stat);
    return file;
  };
  const overwrite = (target: string): string | undefined => {
    if (imports.size === 0 || target === "-") return;
    const stat = existingOutput(target);
    const key = stat && fileIdentity(stat);
    const path = key && imports.get(key);
    if (path !== undefined)
      return `Writing ${showImportPath(target)} would overwrite an imported file: ${JSON.stringify(showImportPath(path))}. Choose another output path.`;
    return undefined;
  };
  return {
    ...original,
    readModule,
    read: (path: string) => readModule(path)?.text ?? null,
    remember,
    overwrite,
    checkOutput(io: CliIo, args: Args, target: string) {
      const error = overwrite(target);
      return error ? refuseImportWrite(io, args, target, error) : undefined;
    },
  };
}

/**
 * Also compare relocated modules using the linker's canonical paths. Matching
 * bytes imply the same next edges. Never follow edges from a substitute module.
 * Check the result even for a preview, before any backup.
 */
export function writeBackWorld(
  io: CliIo,
  args: Args,
  input: string,
  read: GuardedSource,
  phase: "input" | "output" = "input",
): World & { moved: boolean; relocating: boolean; checkImports(): number | undefined } {
  const from = baseDirOf(io, input);
  const original = outputWorld(from);
  const target = args.o ?? input;
  const unchanged = () => ({ ...original, moved: false, relocating: false, checkImports: () => undefined });
  if (target === "-") return unchanged();
  const out = existingOutput(target);
  // Devices and explicit streams have no plan directory to resolve imports from.
  if (out?.isCharacterDevice() || out?.isBlockDevice() || (isNamedStream(target) && resolvePath(target) === target))
    return unchanged();

  const to = baseDirOf(io, target);
  const relocating = to.dir !== from.dir;
  const moved = relocating || to.entry !== from.entry;
  const output = moved ? makeNodeWorld(to) : original;
  let error: string | undefined;
  let checked = false;
  return {
    ...original,
    // The parent is checked under its own name. For a proposed write the
    // linker's entry and aliases belong to the destination, even on a rename.
    // Only source-side reads supply module contents to the compiler.
    ...(phase === "output" ? { entry: output.entry, isEntry: output.isEntry } : {}),
    moved,
    relocating,
    read(path: string): string | null {
      if (!relocating || checked || error) return original.read(path);
      const before = original.readModule(path);
      if (!before) return null; // Let the command report the original import diagnostic.
      const after = output.readModule(path);
      const refusal = output.refusal?.(path);
      const destStat =
        after?.stat ??
        (refusal?.code === "E_IMPORT_OUTSIDE_ROOT" ? matchingCopy(resolvePath(to.dir, path), before.bytes) : undefined);
      let why: string;
      if (!destStat) {
        const detail = refusal
          ? " — " + refusal.message.replace(`"${path}"`, () => JSON.stringify(showImportPath(path)))
          : "";
        why = `writing at the destination would produce ${refusal?.code ?? "E_IMPORT_NOT_FOUND"}${detail}`;
      } else {
        original.remember(path, destStat);
        if (!after || before.bytes.equals(after.bytes)) return before.text;
        why = "the destination file has different content";
      }
      error =
        `For import ${JSON.stringify(showImportPath(path))}, ${why}. ` +
        `The path resolves to ${showImportPath(resolvePath(from.dir, path))} from the input and ${showImportPath(resolvePath(to.dir, path))} from the destination. ` +
        "Write beside the input or copy the imported files to the destination with the same relative paths. Nothing was written.";
      return before.text;
    },
    checkImports() {
      checked = true;
      const collision =
        original.overwrite(target) ?? (out && args.backup ? original.overwrite(`${target}.bak`) : undefined);
      const reason = collision ?? error;
      if (reason) return refuseImportWrite(io, args, target, reason, read.hash);
      return undefined;
    },
  };
}

/**
 * The one write-back sequence of the authoring commands (`fmt --write`, `repair -o`, `fix`, `finish`,
 * `suggest --write`): re-check the input is unchanged BEFORE the first byte (`--expected-hash`),
 * then, when `backup` is set and the target already exists, save it to `<target>.bak`, then write.
 * Returns `{ code }` when the command must stop with that exit code (stale source, IO error), else
 * `{ backup }` (the `.bak` path as given, when one was written).
 */
export function writeBack(o: {
  io: CliIo;
  args: { json?: boolean };
  read: Pick<GuardedSource, "recheck">;
  target: string;
  bytes: string;
  backup?: boolean;
}): { code: number } | { backup?: string } {
  const stop = o.read.recheck();
  if (stop !== undefined) return { code: stop };
  let backup: string | undefined;
  if (o.backup) {
    const path = resolvePath(o.target);
    if (existsSync(path)) {
      try {
        writeOutput(`${path}.bak`, readFileSync(path));
        backup = `${o.target}.bak`;
      } catch (e) {
        return { code: ioError(o.io, (e as Error).message, o.args.json) };
      }
    }
  }
  try {
    writeOutput(o.target, o.bytes);
  } catch (e) {
    return { code: ioError(o.io, (e as Error).message, o.args.json) };
  }
  return backup === undefined ? {} : { backup };
}

export function ioError(
  io: CliIo,
  msg: string,
  json?: boolean,
  extra?: Record<string, unknown>,
  kind: ErrorKind = "environment",
): number {
  if (json) emitJson(io, { ok: false, error: msg, ...extra }, kind);
  else io.stderr.write(`error: ${msg}\n`);
  return EXIT.INTERNAL;
}

/** Read source for a command from a file (or stdin `-`), then run `run`; the shared
 *  entry ladder for the single-source commands (describe/lint/fmt/…). */
export function withSource(io: CliIo, args: Args, run: (source: string, input: string) => number): number {
  const input = args._[0];
  if (!input) return usageError(io, "missing input file (use a path or `-` for stdin)");
  let source: string;
  try {
    source = readInput(io, input);
  } catch {
    return ioError(io, `cannot read ${input}`, args.json);
  }
  return run(source, input);
}
