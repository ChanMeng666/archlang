/**
 * The ArchLang MCP TOOL SET, transport-agnostic: every tool and resource the server offers,
 * registered on any `McpServer` the caller built. It reads nothing from disk and starts no
 * transport, so the stdio server (`server.ts`, the npm bin) and the hosted HTTP Worker
 * (`packages/mcp-worker`) register the same tools from this one module. What differs between
 * them is passed in: the resource texts (read from disk by the stdio server, bundled at build
 * time by the Worker), the link minter, and whether `png` can render there.
 *
 * The tool set is transport-agnostic: `server.ts` (stdio, npm) and `packages/mcp-worker` (the hosted
 * Worker, ADR 0026) both register it.
 */
import {
  applyFixes,
  applyLetOverride,
  astToJson,
  checkGraph,
  compile,
  completion,
  describe,
  DESCRIBE_FACTS,
  describeLevel,
  diagnosticToJson,
  type Diagnostic,
  ERROR_CATALOG,
  feedbackForResult,
  finish,
  type FixSuggestion,
  impact,
  inputTooLarge,
  intentFromJson,
  type IntentCheckResult,
  lint,
  LINT_PROFILE_NAMES,
  makeVirtualWorld,
  type NextInput,
  nextDiagnostic,
  PLAN_JSON_SCHEMA,
  planFromJson,
  planToJson,
  rankFixes,
  renderAscii,
  renderPng,
  repair,
  type RerollSuggestion,
  resolvePlan,
  type Scene,
  type SceneSummary,
  suggestTopology,
  TASTE_PROFILE_NAMES,
  taste,
  validateIntent,
} from "@chanmeng666/archlang";
import * as coreNamespace from "@chanmeng666/archlang";
import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getParseErrorMessage } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { type CallToolResult, ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { webcrypto } from "node:crypto";
import { z } from "zod";
import { canonicalJson } from "./canonical-json.js";
import { editRefusal } from "./edit-refusals.js";
import { jsonBytesOver } from "./json-bytes.js";
// The compiler's own bounded quote, cut between whole letters. Bundled from its source: no package export names it.
import { ECHO_NAME_MAX, echoName } from "../../../src/element-name.js";
import libraryPayloads from "./playground-libs.json" with { type: "json" };
import {
  compilePngSentence,
  fitPngWidth,
  IN_MCPB_BUNDLE,
  PNG_MAX_WIDTH,
  PNG_MIN_WIDTH,
  pngUnavailable,
  svgPageBox,
} from "./png.js";
import { replyText } from "./wording.js";

/**
 * Core exports newer than the oldest core this server may find installed, read through the
 * namespace rather than imported by name: a named import of an export the installed core lacks
 * fails the whole module at load, and the server keeps every other tool working on an older core
 * (see `loadPlanLinks` in server.ts). Each is `undefined` on such a core, and its one caller says so.
 */
/**
 * What a call that needs one of those exports says on a core without it. No version number: the
 * shim's own range floor admits the older core until the release that bumps it, so naming it
 * would point at a version that does not help.
 */
export const PNG_NEEDS_NEWER_CORE =
  "png needs an @chanmeng666/archlang that exports PNG_PREVIEW_WIDTH and isOptionalDepError; the installed core predates them: upgrade it";
export const PARSE_NEEDS_NEWER_CORE =
  "fmt and ast need an @chanmeng666/archlang that exports parse and formatChecked; the installed core predates them: upgrade it";
export const REROLL_NEEDS_NEWER_CORE =
  "reroll needs an @chanmeng666/archlang that exports rerollChecked; the installed core predates it: upgrade it";
export const SUGGEST_PROFILE_NEEDS_NEWER_CORE =
  "suggest's `profile` needs an @chanmeng666/archlang whose suggestTopology reads it; the installed core predates that: upgrade it or leave `profile` out";
export const REFERENCE_NEEDS_NEWER_CORE =
  "reference needs an @chanmeng666/archlang that exports lookupReference; the installed core predates it: upgrade it";
export const EDIT_NEEDS_NEWER_CORE =
  "edit needs an @chanmeng666/archlang that exports edit; the installed core predates it: upgrade it";
export const NARROWING_NEEDS_NEWER_CORE =
  "describe's `room`, `level` and `select` need an @chanmeng666/archlang that exports describeRooms and describeKeys; the installed core predates them: upgrade it, or leave them out for the whole plan";
export const JSON_PAGES_NEED_NEWER_CORE =
  "per-storey Plan JSON needs an @chanmeng666/archlang whose planToJson returns `pages`; the installed core projects only the lowest storey: upgrade it";

const newerCore = coreNamespace as Partial<
  Pick<typeof coreNamespace, "PNG_PREVIEW_WIDTH" | "isOptionalDepError" | "diagnosticRule" | "lintReport">
>;

/**
 * The core's `parse` and `formatChecked` (card AF25), `undefined` on a core older than them: `fmt` and
 * `ast` then say so as data. Typed off the export, as `strictLabel` below, so this module typechecks
 * against an older core's types.
 */
type ParseFn = typeof coreNamespace extends { parse: infer F }
  ? F
  : (source: string) => { plan?: unknown; diagnostics: Diagnostic[] };
// Older one-argument formatters ignore the options and keep their original output.
type FormatCheckedFn = (
  source: string,
  options: { preserveLineEndings: boolean },
) => typeof coreNamespace extends { formatChecked: (source: string) => infer R }
  ? R
  : { formatted: string; parsed: boolean; diagnostics: Diagnostic[] };
/**
 * The core's `rerollChecked` (card AF25), `undefined` on a core older than it: `reroll` then says so
 * as data. Its `diagnostics` carry a broken plan's errors from the one compile it makes.
 */
type RerollCheckedFn = typeof coreNamespace extends { rerollChecked: infer F }
  ? F
  : (source: string) => { suggestions: RerollSuggestion[]; complete: boolean; diagnostics?: Diagnostic[] };
/** Each lint code's confidence category (card AF11), `undefined` on a core older than it. */
const lintCategories = (coreNamespace as unknown as { LINT_CODE_CATEGORIES?: Readonly<Record<string, string>> })
  .LINT_CODE_CATEGORIES;
const rerollCheckedFn = (coreNamespace as unknown as { rerollChecked?: RerollCheckedFn }).rerollChecked;

/**
 * The core's `describeRooms`, `describeKeys` and `unknownDescribeKey` (card AF33), the filters
 * `archlang describe --room` and `--select` use, `undefined` on a core older than them: a narrowed
 * `describe` then says so as data. `level` asks for them too: on such a core `describeLevel` can leave
 * the lowest storey's zones, placed components or roof windows on another storey.
 */
interface NarrowingCore {
  describeRooms: (summary: SceneSummary, ids: readonly string[]) => SceneSummary;
  describeKeys: (summary: Record<string, unknown>, keys: readonly string[]) => Record<string, unknown>;
  unknownDescribeKey: (
    keys: readonly string[],
  ) => { key: string; suggestion?: string; available: readonly string[] } | undefined;
}
const narrowing = coreNamespace as unknown as Partial<NarrowingCore>;

/**
 * The core's `edit` (card AF13), `undefined` on a core older than it: the `edit` tool then says so as
 * data. Typed by hand, so this module also typechecks against a core older than it: the fields named
 * are the ones the tool reads or withholds, and every other field passes through as the core wrote it.
 */
interface EditAnswer {
  ok: boolean;
  /** Why it was refused; absent on success. */
  reason?: string;
  /** Which text `diagnostics` index into: the caller's own, or the edited one a refusal withholds. */
  side?: "parent" | "candidate";
  diagnostics?: Diagnostic[];
  /** The whole edited plan; absent on a refusal. */
  source?: string;
  /** The comparison, once one ran. Named here: its parts that carry a position in the edited text. */
  impact?: {
    lock?: { violations: object[]; refused: object[] };
    keeps?: Record<"broke" | "held" | "healed" | "added", object[]>;
  };
}
type Coverage = NonNullable<ReturnType<typeof coreNamespace.lintReport>["coverage"]>;
/** The rows of `validate`'s `skipped_checks`, from a lint report: each family that did not fully run, each reason once. */
function unrunChecks({ families }: Coverage) {
  return families.flatMap(({ family, status, skipped = [] }) => {
    if (status === "ran") return [];
    const reasons = new Map(skipped.map(({ reason, why }) => [`${reason}|${why}`, { reason, why }]));
    return [{ family, status, skipped: [...reasons.values()] }];
  });
}

type EditFn = (
  current: string,
  expected: string,
  request: { room: string; set: string; old: string; via?: string; lock?: readonly string[] },
) => EditAnswer;
const editRoom = (coreNamespace as unknown as { edit?: EditFn }).edit;
/** Copies of `rows` without the field `key`. */
const without = (rows: object[], key: string): object[] =>
  rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== key)));

/**
 * A refusal's comparison without its positions in the edited text, which the refusal withholds: a lock's
 * `after`, and a keep's `span`. A removed keep's `span` stays, being measured in the caller's own text.
 */
function withoutEditedSpans(report: NonNullable<EditAnswer["impact"]>): object {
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

/** The refusals that are the plan's fault, when raised on the caller's own text; every other is the call's. */
const EDIT_PLAN_REASONS: ReadonlySet<string | undefined> = new Set(["compile-error", "imports", "levels"]);

/**
 * The core's reference by topic (card AF43), `undefined` on a core older than it: `reference` then
 * says so as data, the `archlang://reference/{topic}` resource answers with that sentence, and
 * `validate`'s `next` carries no `see`. Typed by hand rather than off the export, so this module also
 * typechecks against a core older than it.
 */
interface ReferenceCore {
  lookupReference: (
    spec: string,
    requested: readonly string[],
    whole: string,
  ) =>
    | { ok: true; topics: { topic: string; text: string; signature?: unknown }[] }
    | { ok: false; reason: string; unknown?: unknown[]; topics_available: string[]; hint: string };
  REFERENCE_TOPICS: readonly string[];
  MAX_REFERENCE_TOPICS: number;
  withSee: <T extends { code: string | null }>(item: T | null | undefined) => T | null | undefined;
}
const referenceCore = coreNamespace as unknown as Partial<ReferenceCore>;
/** The most topics one `reference` call returns, as its description states it. */
const MAX_TOPICS_TEXT = String(referenceCore.MAX_REFERENCE_TOPICS ?? "the most a call takes");
/** How a refusal from the reference names the whole spec, on this server. */
const WHOLE_SPEC = "the `archlang://spec` resource";
/** The core's `measuredKeeps`, `undefined` on a core older than it: `next` then weighs no `soft` keep. */
type MeasuredKeeps = (source: string) => NextInput["keeps"];
const measuredKeeps = (coreNamespace as unknown as { measuredKeeps?: MeasuredKeeps }).measuredKeeps;
const parseSource = (coreNamespace as unknown as { parse?: ParseFn }).parse;
const formatCheckedSource = (coreNamespace as unknown as { formatChecked?: FormatCheckedFn }).formatChecked;

/**
 * The core's `explainUnfixed` (the CLI's `fix` explanation), `undefined` on a core older than it:
 * `fix` then returns no `unfixedWarnings`. Typed off the export, as `strictLabel` below.
 */
type ExplainUnfixed = typeof coreNamespace extends { explainUnfixed: infer F }
  ? F
  : (
      diags: Diagnostic[],
      opts: { declined: Map<FixSuggestion, string>; unsafe?: boolean; stopReason?: string },
    ) => unknown[];
const explainUnfixed = (coreNamespace as unknown as { explainUnfixed?: ExplainUnfixed }).explainUnfixed;

/** The core's budget for its `while` proofs: what is left, and the loops the last call did not try for want of it. */
interface WhileProofBudget {
  left: number;
  untried: { start: number; end: number }[];
}

/**
 * The core's `proveWhileFixes` (the `while` → `for` rewrites `archlang fix` proves), `undefined` on a
 * core older than the export: `fix` then leaves each `while` its warning. Typed by hand, so this
 * module also typechecks against a core older than it.
 */
type ProveWhileFixes = (
  source: string,
  opts: { budget?: WhileProofBudget },
  original: { compile: ReturnType<typeof compile>; lint: readonly Diagnostic[] },
) => { span: { start: number; end: number }; fix: FixSuggestion }[];
const proveWhileFixes = (coreNamespace as unknown as { proveWhileFixes?: ProveWhileFixes }).proveWhileFixes;

/**
 * The core's strict labelling (`strictDiagnostics`, the CLI's `--strict`): `W_ROOM_OVERLAP` an
 * error. Read off the namespace, typed off the export rather than `Pick`ed, so the module loads and
 * typechecks on a core older than it; such a core's overlap keeps its warning label, and `strict`
 * still fails on it, as on any warning.
 */
type StrictLabel = typeof coreNamespace extends { strictDiagnostics: infer F }
  ? F
  : (diags: Diagnostic[], strict?: boolean) => Diagnostic[];
const strictLabel = (coreNamespace as unknown as { strictDiagnostics?: StrictLabel }).strictDiagnostics;

/**
 * The `overprint` option of the installed core's `diagnosticToJson` (card AL6), `unknown` on a core
 * whose options have none. Typed off the option rather than by `Pick`ing the export, so this module
 * also typechecks against a core older than the export (a worktree whose core resolves to an older
 * build), as it must load on one.
 */
type OverprintOption = NonNullable<Parameters<typeof diagnosticToJson>[2]> extends { overprint?: infer F } ? F : never;
const diagnosticOverprint = (coreNamespace as unknown as { diagnosticOverprint?: OverprintOption }).diagnosticOverprint;

/** The `values` option (card AF125), typed and read as {@link OverprintOption} is. */
type ValuesOption = NonNullable<Parameters<typeof diagnosticToJson>[2]> extends { values?: infer F } ? F : never;
const diagnosticValues = (coreNamespace as unknown as { diagnosticValues?: ValuesOption }).diagnosticValues;

/** What the `link` tool reports when the installed core cannot provide the `./link` subpath. */
export interface LinkUnavailable {
  ok: false;
  error: string;
}

// Built by scripts/gen-mcp-playground-libs.ts from the same modules as the CLI. No user files.
const playground = makeVirtualWorld(libraryPayloads);

/** The share-link minter, `@chanmeng666/archlang/link`. */
export type PlanLinksModule = typeof import("@chanmeng666/archlang/link") & { SHARE_INFLATE_CAP_BYTES: number };

/** What differs between the hosts that register this tool set. */
export interface ToolOptions {
  /** Load the link minter on first use (never at startup), or say why it cannot load. */
  loadLinks: () => Promise<PlanLinksModule | LinkUnavailable>;
  /**
   * True when `png` can never render on this host (the hosted Worker). `compile` then offers no
   * png at all: its `format` enum is {@link NO_PNG_FORMATS}, it has no `width` argument, and its
   * description names only the formats it draws, so a host never sees an option the server always
   * refuses. The registry rejects png before the handler runs and lists an unused `width`
   * in `ignored_arguments`.
   * Unset, png behaves as the npm package / bundle do.
   */
  pngUnavailable?: boolean;
  /**
   * The origin whose `GET /dxf/<payload>` answers a plan as a DXF file (the hosted Worker's own).
   * `link` then adds `dxf` to the result of a plan that compiles (see {@link dxfDownload}), and its
   * description says so and says that this one URL sends the plan to that server. Unset (the npm
   * server, which answers no URL), `link` returns and describes the two playground URLs only.
   */
  dxfOrigin?: string;
  /**
   * The most UTF-8 bytes this host accepts in one plan argument: `source`, `against`, or `plan_json`
   * as compact JSON. A longer one is refused with `E_INPUT_TOO_LARGE` before it is parsed (the hosted
   * Worker refuses it, and every other argument past the same cap, before this registry runs), and
   * `edit` refuses a new plan past it, which no later call here could check. Unset, there is no such
   * limit.
   */
  argumentCapBytes?: number;
  /** The most work this server's `fix` calls spend together proving `while` rewrites (the core's `budget`): the hosted Worker builds a server for each request. Unset, every loop is tried, as the CLI does. */
  whileProofWork?: number;
  /** `_meta` merged into `compile`'s tool definition and every `compile` result (a UI link). */
  compileMeta?: Record<string, unknown>;
  /** Rewords an `explain` entry for this host (the hosted Worker words its shell fixes without `npx`). */
  explainEntry?: <E extends { code?: string; fix?: string }>(entry: E) => E;
  /**
   * The language spec's text, which `reference` cuts into topics: the same text the host serves as
   * the `archlang://spec` resource. Unset (the capabilities generator lists tools only), `reference`
   * answers `ok:false` with `error_kind` "environment".
   */
  spec?: string;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** Wrap a value as an MCP text-content tool result (pretty JSON). */
function json(obj: unknown) {
  return { content: [{ type: "text" as const, text: replyText(obj, 2) }] };
}

/**
 * {@link json} without indentation, for a payload that grows with nesting (`ast`): pretty-printing
 * indents each line by its depth, so a source of 256 nested levels would come back a hundred times
 * larger than its compact form. `describe`, `lint`, `validate` and `impact` answer compact too
 * (AF44 step 3, RM-D290). {@link withHashFields} keeps a compact payload compact.
 */
function jsonCompact(obj: unknown) {
  return { content: [{ type: "text" as const, text: replyText(obj) }] };
}

/**
 * The most UTF-8 bytes `ast` returns for its tree (the `ast` field, compact). Past it the call is an
 * `ok:false` `source` failure naming this cap. A count of bytes, never time; the hosted Worker
 * re-exports it beside `SOURCE_CAP_BYTES` (`packages/mcp-worker/src/limits.ts`).
 */
export const AST_RESPONSE_CAP_BYTES = 4 * 1024 * 1024;

/** The most UTF-8 bytes `edit` returns (its whole compact reply): past it the answer is a refusal naming this cap. */
export const EDIT_RESPONSE_CAP_BYTES = 4 * 1024 * 1024;

/**
 * The most UTF-8 bytes of plan text the stdio server takes in one argument (RM9.159, RM-D438), checked
 * before anything is parsed: the parser builds a whole tree, and 11 MB of source took over a gigabyte
 * of memory. The same number as {@link AST_RESPONSE_CAP_BYTES}. The CLI has no such limit.
 */
export const STDIO_SOURCE_CAP_BYTES = 4 * 1024 * 1024;

/**
 * Why a call failed (card RM9.18), carried as `error_kind` on a tool's `ok:false` result, so a
 * caller can tell what to change before it calls again:
 *   - `arguments`: a call argument is wrong or missing (an undeclared `level`, `width` off png);
 *     change the call.
 *   - `source`: the plan has error diagnostics (or compile warnings that fail under `strict:true`,
 *     including lint and export warnings), or the asked-for output refuses a part of it with a
 *     catalogued diagnostic (`E_JSON_DERIVED_IN_INSTANCE`); read `diagnostics` and edit the plan
 *     or ask for another output.
 *   - `environment`: this server's install cannot do it (no png renderer, a core older than the
 *     shim); ask for another output, or call again once the install changes.
 *   - `internal`: the tool failed on input it should have handled; a bug to report.
 * Every tool is deterministic, so on an unchanged server the same call fails the same way: retrying
 * it unchanged never helps. Two failures never reach a handler and carry no `error_kind`: a call the
 * input schema refuses (the host gets the SDK's `isError` text naming the argument), and the hosted
 * server's own refusals (`E_INPUT_TOO_LARGE`, `E_RATE_LIMITED`, in `packages/mcp-worker`). An empty
 * answer is not a failure: it is `ok:true` with an empty list, and each tool's description says so.
 */
export type ErrorKind = "arguments" | "source" | "environment" | "internal";

/**
 * An `ok:false` result: `error_kind` right after `ok`, then the tool's own fields. A tool whose
 * results carry `diagnostics` passes them (`[]` when there are none), so a failure has the shape of
 * that tool's other results.
 */
function failed(kind: ErrorKind, fields: Record<string, unknown>, compact = false) {
  return (compact ? jsonCompact : json)({ ok: false, error_kind: kind, ...fields });
}

/**
 * {@link failed} as compact JSON, for the tools whose answers are compact (`describe`, `lint`,
 * `validate`, `impact`; card AF44 step 3, RM-D290). An `internal` fault ({@link guarded}) stays
 * indented, as `ast`'s does.
 */
const failedCompact = (kind: ErrorKind, fields: Record<string, unknown>) => failed(kind, fields, true);

/** Keep the reason and the first file name. A loader can also name its importer. */
function faultMessage(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  const local = /(^|[\s("'`=])(?:file:\/\/|[a-z]:[\\/]|[\\/])(?=[^\s"'`])/i.exec(message);
  if (!local) return message;
  const delimiter = local[1]!;
  const start = local.index + delimiter.length;
  const path = message.slice(start).split(/['"`\r\n]/, 1)[0]!;
  const file = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = file.lastIndexOf(".");
  const label = dot > 0 && dot < file.length - 1 ? file : "a local path";
  return message.slice(0, start) + label + (/['"`]/.test(delimiter) ? delimiter : "");
}

/**
 * A handler whose exception comes back as an `internal` failure with the message, flagged
 * `isError`, rather than as the SDK's bare error text: `compile()` returns a user-source fault as a
 * diagnostic and never throws on one, so whatever escapes is the tool's fault, not the plan's.
 */
const guarded =
  <A, R extends ToolResult>(handler: (a: A) => Promise<R>) =>
  async (a: A): Promise<R | (ReturnType<typeof json> & { isError: true })> => {
    try {
      return await handler(a);
    } catch (e) {
      const error = faultMessage(e);
      return { ...failed("internal", { error, diagnostics: [] }), isError: true };
    }
  };

/**
 * SHA-256 of `text`'s UTF-8 encoding, as lowercase hex: the `source_hash` every result of a call
 * that passed `source` carries. These tools never write a file, so there is nothing to guard here;
 * the field is the revision an agent hands to the CLI's `--expected-hash` (`src/cli/source-hash.ts`
 * in the core), which hashes a file's bytes. The two agree whenever the file is valid UTF-8 and
 * `source` is its text unchanged, a BOM (U+FEFF) and CRLF line ends included.
 *
 * Web Crypto, because this module runs on Node and in the Worker; Node 18 has no global `crypto`,
 * so there it is `node:crypto`'s `webcrypto`, loaded only then.
 */
export async function sha256Hex(text: string): Promise<string> {
  const subtle =
    (globalThis as { crypto?: { subtle?: webcrypto.SubtleCrypto } }).crypto?.subtle ??
    (await import("node:crypto")).webcrypto.subtle;
  const digest = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(text)));
  let hex = "";
  for (const b of digest) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/** A tool result: text blocks (the first is the JSON payload), and for a png an image after it. */
type ToolResult = { content: Array<{ type: string; text?: string }> };

/** What a call's hashes are taken of: `source`, and `compile`'s `plan_json`. */
type HashedInput = { source?: string; plan_json?: unknown };

/**
 * `result` with its call's hashes appended to its JSON payload (the first text block). `source_hash`:
 * the INPUT `source`'s. Then `plan_json_hash`, when the call passed `plan_json`: the hash of its
 * canonical text (`canonical-json.ts`), since an object has no bytes of its own. After them
 * `output_hash`, when the payload carries a rewritten `source` (`repair`, `fix`, `finish`): the SHA-256
 * of exactly that returned text's UTF-8, which is the revision a file has once the caller writes that
 * text to it, so the hash to pass to the CLI's `--expected-hash` next. Additive: every other key, and
 * its position, is as the handler wrote it.
 */
async function withHashFields<R extends ToolResult>(result: R, input: HashedInput): Promise<R> {
  const i = result.content.findIndex((c) => c.type === "text" && typeof c.text === "string");
  if (i < 0) return result;
  const payload = JSON.parse(result.content[i]!.text!) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  if (typeof input.source === "string") fields.source_hash = await sha256Hex(input.source);
  if (input.plan_json !== undefined) fields.plan_json_hash = await sha256Hex(canonicalJson(input.plan_json));
  if (typeof payload.source === "string") fields.output_hash = await sha256Hex(payload.source);
  // A compact payload (no newline: a pretty one always has them) stays compact, as `jsonCompact` wrote it.
  const compact = !result.content[i]!.text!.includes("\n");
  const text = JSON.stringify({ ...payload, ...fields }, null, compact ? undefined : 2);
  return { ...result, content: result.content.map((c, j) => (j === i ? { ...c, text } : c)) };
}

/** A tool handler whose every result carries the hash of each input text the call passed ({@link HashedInput}). */
const hashingSource =
  <A extends HashedInput, R extends ToolResult>(handler: (a: A) => Promise<R>) =>
  async (a: A): Promise<R> => {
    const result = await handler(a);
    return typeof a.source === "string" || a.plan_json !== undefined ? withHashFields(result, a) : result;
  };

/** Why `fix` left a `while` it made no proof for ({@link ToolOptions.whileProofWork}). */
const WHILE_NOT_TRIED =
  "proving that a `for` draws the same plan compiles the plan again, and that is past this server's work limit, which the `fix` calls of one request share: call `fix` again in a request of its own if this one made several; the command line's `fix` has no such limit";

/** The arguments that carry a plan: every tool's `source`, `compile`'s `plan_json`, `impact`'s `against`. */
type PlanInput = HashedInput & { against?: string };

/** The refusal of a plan argument over `cap` ({@link ToolOptions.argumentCapBytes}), or `undefined`. It parses nothing. */
function oversizePlan(input: PlanInput, cap: number): { argument: string; diagnostic: Diagnostic } | undefined {
  for (const argument of ["source", "against"] as const) {
    const text = input[argument];
    const diagnostic = typeof text === "string" ? inputTooLarge(text, cap, argument) : undefined;
    if (diagnostic) return { argument, diagnostic };
  }
  if (input.plan_json !== undefined && jsonBytesOver(input.plan_json, cap))
    return { argument: "plan_json", diagnostic: inputTooLarge(cap + 1, cap, "plan_json", false)! };
  return undefined;
}

/** A comma-separated argument's names, trimmed and once each, as the CLI splits `--room` and `--select`. */
const names = (v: string): string[] => [
  ...new Set(
    v
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n.length > 0),
  ),
];

export { ECHO_NAME_MAX };
/** How many of a plan's own names an error lists, so that it stays short. */
const ECHO_LIST_MAX = 20;
/** `a, b, c, … (+N more)`. */
const echoList = (items: readonly (string | number)[]): string =>
  items
    .slice(0, ECHO_LIST_MAX)
    .map((i) => echoName(String(i)))
    .join(", ") + (items.length > ECHO_LIST_MAX ? `, … (+${items.length - ECHO_LIST_MAX} more)` : "");

/** The summary lists `room` cuts by whole rows; `scope.omitted` counts the rows each lost. */
const ROOM_LISTS = ["rooms", "doors", "windows", "openings", "furniture", "schedule_fixtures"] as const;
/** The blocks `room` cuts inside, which follow those rows: `scope.narrowed` names them. */
const ROOM_BLOCKS = ["access", "circulation", "input_graph", "freedom"] as const;
/** The keys every reply has, which `scope` does not repeat. */
const DESCRIBE_ENVELOPE: readonly string[] = ["ok", "plan", "units", "diagnostics"];

/** Why `select` is refused before any work, or `undefined`: an unknown field as the CLI finds it, with every real name. */
function selectRefusal(core: NarrowingCore, keys: readonly string[], cutsStoreys: boolean): string | undefined {
  if (keys.length === 0) return "`select` names no field: give one, or several with commas";
  // `sources` is opt-in too, by an option of its own (`describe --sources`).
  const optIn: readonly string[] = [...DESCRIBE_FACTS, "sources"];
  // Before the names are read: a core older than the option does not know this one.
  if (keys.includes("sources"))
    return "`sources`, where each element is written, is an extra this tool does not compute; the command line's `describe` does";
  const bad = core.unknownDescribeKey(keys);
  if (bad) {
    // No hint towards a fact this tool would then refuse.
    const hint =
      bad.suggestion === undefined || optIn.includes(bad.suggestion) ? "" : ` (did you mean "${bad.suggestion}"?)`;
    return `unknown field "${echoName(bad.key)}"${hint} (available: ${bad.available.filter((k) => !optIn.includes(k)).join(", ")})`;
  }
  const fact = keys.find((k) => optIn.includes(k));
  if (fact !== undefined)
    return `\`${fact}\` is an extra fact this tool does not compute; the command line's \`describe\` does`;
  if (cutsStoreys && keys.includes("levels"))
    return "`levels` is every storey: leave out `room` and `level` to select it";
  return undefined;
}

/**
 * `describe` narrowed by `level`, `room` and `select` (card AF33): the CLI's selection (`describeLevel`,
 * `describeRooms` over the storey in view, then `describeKeys`), its `filtered`, `selected_level` and
 * `selected_rooms` markers, and `scope`, which names what this reply leaves out and how to get it. `ok`
 * and every diagnostic stay the whole plan's, so a fault in a wall or a neighbour of the room is never
 * lost and nothing has to be attributed to a room. Unlike the CLI's, a narrowed reply has `levels` only
 * when `select` names it: the storey in view is the top level, and the other storeys are counted.
 */
function narrowed(
  core: NarrowingCore,
  full: SceneSummary,
  { level, ids, keys }: { level?: number; ids?: readonly string[]; keys?: readonly string[] },
): { error: string } | { summary: Record<string, unknown>; markers: Record<string, unknown> } {
  const levels = full.levels ?? [];
  const numbers = levels.map((l) => l.level);
  if (level !== undefined && !numbers.includes(level))
    return {
      error:
        numbers.length === 0
          ? `no level ${level}: this plan has no \`level\` blocks, so leave \`level\` out`
          : `no level ${level} in this plan (it has ${echoList(numbers)})`,
    };
  // Without `level` the storey in view is the lowest, whose facts the top level gives.
  const inView = level ?? numbers[0];
  const storey = level === undefined ? full : describeLevel(full, level);
  let alsoOn: Record<string, number[]> | undefined;
  if (ids) {
    if (ids.length === 0) return { error: "`room` names no room: give one id, or several with commas" };
    const wanted = new Set(ids);
    const elsewhere = new Map<string, number[]>();
    for (const l of levels) {
      if (l.level === inView) continue;
      for (const r of l.rooms) {
        if (!wanted.has(r.id)) continue;
        const on = elsewhere.get(r.id);
        if (!on) elsewhere.set(r.id, [l.level]);
        else if (on[on.length - 1] !== l.level) on.push(l.level);
      }
    }
    const have = new Set(storey.rooms.map((r) => r.id));
    const unknown = ids.find((id) => !have.has(id));
    if (unknown !== undefined) {
      const on = elsewhere.get(unknown);
      const where = inView === undefined ? "in this plan" : `on level ${inView}`;
      return {
        error: on
          ? `no room "${echoName(unknown)}" ${where}; it is on level ${echoList(on)}: pass \`level\``
          : `no room "${echoName(unknown)}" ${where}${inView === undefined ? "" : " or any other level"} (it has ${have.size}: ${echoList([...have])})`,
      };
    }
    if (elsewhere.size > 0) alsoOn = Object.fromEntries(elsewhere);
  }
  const cut = ids ? core.describeRooms(storey, ids) : storey;
  const { levels: _levels, ...oneStorey } = cut;
  const withLevels = keys?.includes("levels") === true;
  const rows: Record<string, unknown> = withLevels ? { ...cut } : oneStorey;
  const summary = keys ? core.describeKeys(rows, keys) : rows;
  const inReply = Object.keys(summary);
  const lists = ROOM_LISTS.filter((k) => inReply.includes(k));
  // Rows no room can claim: a piece written without `in <room>`, a window that bounds no room.
  // One whose room was not read (`room_omitted`) is in the reply itself.
  const inNoRoom = {
    ...(lists.includes("windows")
      ? { windows: storey.windows.filter((w) => w.room === null && !w.room_omitted).length }
      : {}),
    ...(lists.includes("furniture") ? { furniture: storey.furniture.filter((f) => f.room === undefined).length } : {}),
  };
  // A block's own members the room filter passed on untouched (`access.hasEntrance`, `circulation.blocked`):
  // they are the storey's, inside a block that is otherwise the room's. A block it left alone is whole.
  const blocks = ROOM_BLOCKS.filter((k) => inReply.includes(k) && cut[k] !== null);
  const wholeMembers = (["access", "circulation", "freedom"] as const)
    .filter((k) => blocks.includes(k))
    .flatMap((k) => {
      const now = cut[k] as unknown as Record<string, unknown>;
      const before = storey[k] as unknown as Record<string, unknown>;
      return Object.keys(now)
        .filter((m) => now[m] === before[m])
        .map((m) => `${k}.${m}`);
    });
  const cutHere: readonly string[] = [...DESCRIBE_ENVELOPE, ...lists, ...blocks];
  const absent = keys?.filter((k) => !inReply.includes(k)) ?? [];
  const used = [ids && "`room`", level !== undefined && "`level`", keys && "`select`"].filter(Boolean);
  return {
    summary,
    markers: {
      ...(ids || level !== undefined ? { filtered: true } : {}),
      ...(ids ? { selected_rooms: ids } : {}),
      ...(inView !== undefined && !withLevels ? { selected_level: inView } : {}),
      scope: {
        omitted: {
          ...(levels.length > 0 && !withLevels ? { levels: levels.length - 1 } : {}),
          ...(ids ? Object.fromEntries(lists.map((k) => [k, storey[k]!.length - cut[k]!.length])) : {}),
          diagnostics: 0,
        },
        ...(keys ? { not_selected: Object.keys(rows).filter((k) => !inReply.includes(k)) } : {}),
        // Asked for, and this storey or plan has none.
        ...(absent.length > 0 ? { absent } : {}),
        ...(ids && Object.values(inNoRoom).some((n) => n > 0) ? { in_no_room: inNoRoom } : {}),
        ...(alsoOn ? { also_on_levels: alsoOn } : {}),
        ...(ids
          ? { narrowed: blocks, not_narrowed: [...inReply.filter((k) => !cutHere.includes(k)), ...wholeMembers] }
          : {}),
        unchecked: ["lint"],
        more: `The same call without ${used.join(" and ")} returns the rest. \`describe\` does not run \`lint\`, which checks clearances, blocked doorways and printed text.`,
      },
    },
  };
}

const errorCount = (ds: Diagnostic[]): number => ds.filter((d) => d.severity === "error").length;
// Older installed cores have only the original error-count and hard-keep guard.
type FixPassRejection = (
  source: string,
  applied: FixSuggestion[],
  before: Diagnostic[],
  after: Diagnostic[],
) => string | undefined;
const fixPassRejection: FixPassRejection =
  (coreNamespace as unknown as { fixPassRejection?: FixPassRejection }).fixPassRejection ??
  ((_source, _applied, before, after) => {
    const errors = errorCount(before);
    const remaining = errorCount(after);
    if (remaining > errors) return `raise the error count ${errors} → ${remaining}`;
    const keeps = before.filter((d) => d.code === "W_KEEP_VIOLATED").length;
    const now = after.filter((d) => d.code === "W_KEEP_VIOLATED").length;
    if (now > keeps) return `break a hard keep (W_KEEP_VIOLATED ${keeps} → ${now})`;
  });
const toJson = (source: string, ds: Diagnostic[]) => ds.map((d) => diagnosticToJson(source, d));

/** Keep compile's original off-wall warnings and fixes when combining reports. */
const afterCompile = (ds: Diagnostic[]) => ds.filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? ""));

/**
 * `lint` and `validate` attach each warning's ruleset number and its provenance (`rule`, card
 * RM1.6b), and each `W_ANNOTATION_OVERLAP` warning what it says is printed over what (`overprint`,
 * card AL6), and the figures a warning states (`values`, card AF125), read from the diagnostics
 * `lint()` returned in this call. On a core without one of those readers that option is empty and the
 * warnings carry no such key, as before.
 */
const WITH_RULE = {
  rule: newerCore.diagnosticRule,
  overprint: diagnosticOverprint,
  values: diagnosticValues,
};
const toJsonWithRule = (source: string, ds: Diagnostic[]) => ds.map((d) => diagnosticToJson(source, d, WITH_RULE));

/** Does the installed core's `suggestTopology` read `profile`? An older one drops the key without a word. One
 *  that reads it refuses a name that is no profile and says the search was not made. */
function suggestReadsProfile(): boolean {
  let refused = false;
  suggestTopology('plan "p" {}', { profile: "?" }, () => {
    refused = true;
  });
  return refused;
}

/**
 * A source's parse errors alone, as the CLI's `impact` checks each side before it compares them. The
 * core's public surface has no bare parse, so this asks `applyLetOverride` to override a name no plan
 * can declare: it parses the source first (the same `parse` the CLI calls) and returns its
 * error-severity parse diagnostics when that fails, or else refuses the name with `E_SET_OVERRIDE`,
 * which means the source parsed.
 */
function parseErrors(source: string): Diagnostic[] {
  const o = applyLetOverride(source, "", "0");
  return o.ok ? [] : o.diagnostics.filter((d) => d.code !== "E_SET_OVERRIDE");
}

/** The agent-facing projection of one intent violation. The predicate objects are dropped
 *  on purpose — a band's `maxM2` can be `Infinity`, which `JSON.stringify` would null. */
const violationJson = (v: IntentCheckResult["violations"][number]) => ({
  code: v.code,
  message: v.message,
  gate: v.gate,
});

/**
 * Run a raw intent object through the same gate/meter path the CLI uses. Returns pathed
 * shape errors as DATA (never a throw) when the intent JSON is malformed; otherwise the
 * checked result plus its deterministic per-violation feedback prompts.
 */
/**
 * The core's `intentScope` (card AF31), `undefined` on a core older than it: `validate`'s intent
 * block and `score` then carry no `scope`. Typed by hand rather than off the export, so this module
 * also typechecks against a core older than it.
 */
type IntentScopeFn = (source: string, intent: never, result: IntentCheckResult) => unknown;
const intentScopeFn = (coreNamespace as unknown as { intentScope?: IntentScopeFn }).intentScope;

function checkIntent(
  source: string,
  intentRaw: unknown,
): { intentErrors: string[] } | { result: IntentCheckResult; feedback: string[]; scope: () => unknown } {
  const { intent, errors } = intentFromJson(intentRaw);
  if (intent === null) return { intentErrors: errors };
  const result = validateIntent(source, intent);
  // Read only by a caller that reports it: `score` refuses a plan that does not resolve first.
  const scope = (): unknown => intentScopeFn?.(source, intent as never, result);
  return { result, feedback: feedbackForResult(result), scope };
}

type JsonDiagnostics = ReturnType<typeof diagnosticToJson>[];

/**
 * Resolve a tool's `source` | `plan_json` input to `.arch` source (or JSON error diagnostics). `notes`
 * are the warnings about the JSON itself, which compiling the source cannot raise.
 */
function resolveSource(input: {
  source?: string;
  plan_json?: unknown;
}): { source: string; notes: JsonDiagnostics } | { diagnostics: JsonDiagnostics } {
  if (input.plan_json !== undefined) {
    const { source, diagnostics } = planFromJson(input.plan_json);
    if (source === undefined || errorCount(diagnostics) > 0) return { diagnostics: toJson(source ?? "", diagnostics) };
    return {
      source,
      notes: toJson(
        source,
        diagnostics.filter((d) => d.code?.startsWith("W_JSON_")),
      ),
    };
  }
  if (typeof input.source === "string") return { source: input.source, notes: [] };
  return { diagnostics: [] };
}

/**
 * `compile`'s `format:"png"` result: the drawing as MCP image content, then the usual JSON
 * result as text. The renderer is the core's lazy optional import, reached only here, on the
 * first png call; when it is absent (always, in the `.mcpb` bundle) the call returns the
 * error as data, like every other tool, never an exception.
 */
/**
 * The `E_PNG_DEPENDENCY` diagnostic a png refusal carries, as JSON. The code is the catalogued
 * one, as the CLI reports it, but its `fix` is replaced: the catalogue's says "npm install, or
 * re-run with `--install`", and `--install` is a CLI flag no MCP call has, while in the `.mcpb`
 * bundle no install can help at all. So the fix is this build's own sentence, the same one the
 * response's `error` gives.
 */
export function pngDependencyDiagnostic(source: string, inBundle: boolean = IN_MCPB_BUNDLE) {
  const sentence = pngUnavailable(inBundle);
  const dep: Diagnostic = { severity: "error", code: "E_PNG_DEPENDENCY", message: sentence };
  return { ...diagnosticToJson(source, dep), fix: sentence };
}

async function pngResult(
  source: string,
  pageScene: Scene,
  pageSvg: string,
  meta: { level?: number; levels?: number[] },
  diagnostics: ReturnType<typeof diagnosticToJson>[],
  requestedWidth: number | undefined,
  strict: boolean | undefined,
) {
  // The catalogued code rides INSIDE `diagnostics`, as the CLI reports it; `code` repeats it at
  // the top level for a caller that reads only that.
  const unavailable = () =>
    failed("environment", {
      format: "png",
      error: pngUnavailable(),
      code: "E_PNG_DEPENDENCY",
      ...meta,
      diagnostics: [...diagnostics, pngDependencyDiagnostic(source)],
    });
  if (IN_MCPB_BUNDLE) return unavailable();
  const { PNG_PREVIEW_WIDTH, isOptionalDepError } = newerCore;
  if (PNG_PREVIEW_WIDTH === undefined || isOptionalDepError === undefined)
    return failed("environment", { format: "png", error: PNG_NEEDS_NEWER_CORE, ...meta, diagnostics });
  // A model's vision input and a host's tool-result cap both bound an image; the native render
  // is thousands of pixels wide, so png renders at the preview width unless `width` says
  // otherwise, and a tall page renders narrower so its height is bounded too.
  const width = fitPngWidth(requestedWidth ?? PNG_PREVIEW_WIDTH, svgPageBox(pageSvg));
  const warnings: Diagnostic[] = [];
  let bytes: Uint8Array;
  try {
    const level = meta.level ?? meta.levels?.[0];
    bytes = await renderPng(pageScene, {
      width,
      scale: 1,
      onDiagnostic: (d) =>
        warnings.push(level === undefined ? d : { ...d, level, message: `Level ${level}: ${d.message}` }),
    });
  } catch (e) {
    if (isOptionalDepError(e)) return unavailable();
    return failed("internal", { format: "png", error: faultMessage(e), ...meta, diagnostics });
  }
  if (strict && warnings.length)
    return failed("source", { format: "png", ...meta, diagnostics: [...diagnostics, ...toJson(source, warnings)] });
  // The size the image actually has, read from its IHDR chunk rather than restated.
  const png = Buffer.from(bytes);
  const text = replyText(
    {
      ok: true,
      format: "png",
      ...meta,
      width: png.readUInt32BE(16),
      height: png.readUInt32BE(20),
      bytes: bytes.length,
      diagnostics: [...diagnostics, ...toJson(source, warnings)],
    },
    2,
  );
  // Text first: a client that reads `content[0].text` gets the result; a host that shows images
  // still shows the second block.
  return {
    content: [
      { type: "text" as const, text },
      { type: "image" as const, data: png.toString("base64"), mimeType: "image/png" },
    ],
  };
}

/** What `link` adds on a host that serves DXF downloads ({@link ToolOptions.dxfOrigin}). */
export interface DxfDownload {
  /** The DXF file of the plan's lowest storey, or of its only one. Opening it sends the plan to that server. */
  url: string;
  /** The number of storeys, including any without a safe numeric path. */
  storeys: number;
  /** A plan with `level` blocks: its safely addressable levels, lowest first. Its file is `<origin>/dxf/L<level>/<payload>`. */
  levels?: number[];
}

/**
 * The `dxf` field of a hosted `link` result: the download URL built from the payload the `embed`
 * URL already carries (the text after `#z=`), so both name the same plan, and the storeys the
 * compile found. `pages` is `compile()`'s, absent on a plan without `level` blocks.
 */
export function dxfDownload(origin: string, embed: string, pages?: readonly { level: number }[]): DxfDownload {
  const payload = embed.slice(embed.indexOf("#z=") + "#z=".length);
  return {
    url: `${origin}/dxf/${payload}`,
    storeys: pages?.length ?? 1,
    ...(pages ? { levels: pages.map((p) => p.level).filter(Number.isSafeInteger) } : {}),
  };
}

/**
 * What the hosted `link` description adds for {@link DxfDownload}, right after it says that the two other URLs send the
 * plan to no server: this one does. The storeys and their URLs, the cache, and PDF and PNG are in the hosted `read_me`,
 * for the description's bytes (`test/tool-bytes.test.ts`). Only a host that sets {@link ToolOptions.dxfOrigin} says it:
 * the npm server has no such URL.
 */
export const LINK_DXF_SENTENCE = "Opening `dxf.url`, a DXF file, does send the plan to this server. ";

/** The formats `compile` draws on a host with no png ({@link ToolOptions.pngUnavailable}): its `format` enum there. */
export const NO_PNG_FORMATS = ["svg", "txt", "json"] as const;
/** The formats `compile` offers where png can render (the npm server): its `format` enum there. */
export const COMPILE_FORMATS = [...NO_PNG_FORMATS, "png"] as const;

/**
 * The `instructions` every host reads at `initialize`, on every session — so it stays short
 * (a test caps it at 900 characters). It is SKILL.md's loop, condensed: a test holds the
 * commands it names to the CLI manifest and to the order SKILL.md's loop names them in, so the
 * two cannot drift apart silently. It describes only this server's tools and resources: it never
 * tells the assistant to run a shell command, the CLI or npx (MCP Directory review); how to
 * install and run the CLI is the public docs' business.
 */
export const INSTRUCTIONS = [
  "ArchLang compiles `.arch` text to SVG floor plans. Before writing any `.arch`, call the reference tool with " +
    'topics ["rules", "start"]: the rules and a plan that lints clean. Fetch others only when needed (an ' +
    'element keyword such as door, or what validate\'s next names under "see"). The whole language, as a ' +
    "fallback: the `archlang://spec` resource.",
  "The loop:",
  "1. Write the plan as `.arch` source.",
  "2. `compile` it. Errors are diagnostics, usually with a span, often a fix; `fix` applies the " +
    "machine-applicable ones, edit the rest by hand.",
  "3. `describe` it; check rooms, areas and doors against the brief.",
  "4. `validate` with strict:true (parse, resolve, `lint`); fix its next item first, then every warning, then back to 2.",
  "5. `finish` once lint is clean, before export: it adds what the plan lacks and deletes nothing.",
  "Every tool, limit and export format: the `archlang://capabilities` resource.",
].join("\n");

/** The six `archlang://` context resources: [name, uri, title, description, mimeType]. */
export const RESOURCE_DEFS = [
  [
    "spec",
    "archlang://spec",
    "ArchLang language spec",
    "The whole ArchLang language on one page. Read it before writing any `.arch`.",
    "text/markdown",
  ],
  [
    "context",
    "archlang://context",
    "ArchLang full agent context",
    "The spec, the authoring workflow, the CLI reference and the error catalog in one document, for a system prompt.",
    "text/markdown",
  ],
  [
    "schema",
    "archlang://schema",
    "Plan JSON schema",
    "JSON Schema (2020-12) for the Plan-JSON object `compile` accepts as `plan_json`.",
    "application/schema+json",
  ],
  [
    "grammar",
    "archlang://grammar",
    "ArchLang GBNF grammar",
    "GBNF grammar that constrains generation to ArchLang's statement shapes; it is looser than the parser, which remains the authority.",
    "text/plain",
  ],
  [
    "intent-schema",
    "archlang://intent-schema",
    "ArchLang intent JSON schema",
    "JSON Schema (2020-12) for a brief's Intent — the shape `validate`'s `intent` and `score`'s `brief` take.",
    "application/schema+json",
  ],
  [
    "capabilities",
    "archlang://capabilities",
    "What ArchLang can and cannot do",
    "Every tool both servers serve and the ones only the hosted server adds, every CLI command, the codes `fix` resolves by applicability, the export formats, the limits, what it does not do, and the authoring loop, generated from the tool lists, the CLI manifest and the fix producers.",
    "text/markdown",
  ],
] as const;

/** A resource's name in {@link RESOURCE_DEFS}: the key its text is passed under. */
export type ResourceName = (typeof RESOURCE_DEFS)[number][0];

/** The reference-by-topic resource template (card AF43): one topic of the `archlang://spec` text. */
export const REFERENCE_TEMPLATE = "archlang://reference/{topic}";

/**
 * The text `archlang://reference/<topic>` serves for one topic of `spec`: the topic's
 * `text` as `reference` returns it (its `signature` is data, which only the tool gives), or, for a name that is not a topic (or a core without the reference), the refusal's
 * sentence with every topic and a suggestion for close matches. Never a throw: a read always gets text.
 */
export function referenceResourceText(spec: string, topic: string | string[] | undefined): string {
  const lookup = referenceCore.lookupReference;
  if (lookup === undefined) return REFERENCE_NEEDS_NEWER_CORE;
  const name = Array.isArray(topic) ? topic.join(",") : (topic ?? "");
  let decoded = name;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    /* a malformed escape is looked up as written */
  }
  const found = lookup(spec, [decoded], WHOLE_SPEC);
  return found.ok ? found.topics[0]!.text : found.hint;
}

/**
 * Register the six context resources, each serving the text the caller supplies for it, and the
 * `archlang://reference/{topic}` template over the `spec` text (not listed one by one: the
 * `reference` tool's `topics` argument and the template's completion name the topics).
 */
export function registerResources(server: McpServer, texts: Readonly<Record<ResourceName, string>>): void {
  for (const [name, uri, title, description, mimeType] of RESOURCE_DEFS) {
    const text = texts[name];
    server.registerResource(name, uri, { title, description, mimeType }, async (u) => ({
      contents: [{ uri: u.href, mimeType, text }],
    }));
  }
  const topics = referenceCore.REFERENCE_TOPICS ?? [];
  server.registerResource(
    "reference",
    new ResourceTemplate(REFERENCE_TEMPLATE, {
      list: undefined,
      complete: { topic: (value) => topics.filter((t) => t.startsWith(value.toLowerCase())) },
    }),
    {
      title: "ArchLang spec, one topic",
      description:
        "One part of the `archlang://spec` text, as the `reference` tool's `text`: a section (such as rules or start) or one statement's grammar line by its keyword (such as door or furniture). A name that is not a topic reads as the list of topics and a suggestion for close matches.",
      mimeType: "text/markdown",
    },
    async (u, { topic }) => ({
      contents: [{ uri: u.href, mimeType: "text/markdown", text: referenceResourceText(texts.spec, topic) }],
    }),
  );
}

/**
 * The MCP tool annotations every ArchLang tool carries, because each one is the same kind of
 * tool: it computes over the arguments it is given and returns text (or, for `compile` with
 * format "png", an image). None writes to the caller's environment or deletes anything
 * (`readOnlyHint`, `destructiveHint`); each result is a function of the arguments alone, so a
 * repeated call returns the same result and has no further effect (`idempotentHint`); and none
 * reaches anything outside this server (`openWorldHint`): `link` builds its URLs locally and
 * fetches nothing.
 */
export const TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/**
 * The most characters `acc_id_prefix` may hold: the core keeps this many (`accIdPrefix`,
 * `src/backends/svg.ts`) and writes the prefix into the `<title>`, `<desc>` and knock-out mask
 * ids, twice per mask, so a longer one would only make the answer larger. (Layer and hatch
 * pattern ids take no prefix.) A test holds the two numbers equal.
 */
export const ACC_ID_PREFIX_MAX = 64;

const spelling = (
  coreNamespace as {
    spelling?: (name: string, keys: readonly string[]) => { word: string } | null;
  }
).spelling;
const MAX_EXTRA_ARGUMENTS = 64;

// tools/list needs the declared shape even though the SDK must pass the raw names through.
// Only compile has two shapes. No handler, request metadata or host state enters this cache.
function wireSchema<S extends z.ZodRawShape>(declared: z.ZodObject<S>) {
  return z.looseObject({}).meta({
    ...z.toJSONSchema(declared, { target: "draft-7", io: "input" }),
    additionalProperties: undefined,
  });
}
const wireSchemas = new Map<string, ReturnType<typeof wireSchema>>();

/** Read the names before stripping unknown fields. An omitted required argument may itself be the typo.
 * The listed input schema and the value passed to the handler both come from the original shape. */
function registerCalls(server: McpServer) {
  return <S extends z.ZodRawShape>(
    name: string,
    config: {
      title: string;
      annotations: typeof TOOL_ANNOTATIONS & { title: string };
      description: string;
      inputSchema: S;
      _meta?: Record<string, unknown>;
    },
    handler: (args: z.output<z.ZodObject<S>>) => Promise<CallToolResult>,
  ) => {
    const shape = config.inputSchema;
    const keys = Object.keys(shape);
    const longest = Math.max(...keys.map((k) => k.length));
    const declared = z.object(shape);
    const variant = name === "compile" && !Object.hasOwn(shape, "width") ? "compile/no-png" : name;
    let inputSchema = wireSchemas.get(variant);
    if (!inputSchema) {
      inputSchema = wireSchema(declared);
      wireSchemas.set(variant, inputSchema);
    }
    server.registerTool(name, { ...config, inputSchema }, async (raw) => {
      const ignored: string[] = [];
      let omitted = 0;
      for (const key in raw) {
        if (!Object.hasOwn(raw, key) || Object.hasOwn(shape, key)) continue;
        // bounded work
        const full = ignored.length + omitted >= MAX_EXTRA_ARGUMENTS;
        const hint = full || key.length > longest + 2 ? undefined : spelling?.(key, keys)?.word;
        const typo =
          hint !== undefined &&
          !Object.hasOwn(raw, hint) &&
          key.charAt(0).toLowerCase() === hint.charAt(0).toLowerCase() &&
          Math.abs(key.length - hint.length) <= 2;
        if (full || typo) {
          const error = full
            ? `at most ${MAX_EXTRA_ARGUMENTS} extra arguments are allowed for ${name}`
            : `unknown argument "${echoName(key)}" for ${name} — did you mean \`${hint}\`?`;
          const result = failedCompact("arguments", {
            ...(name === "edit" ? { written: false, reason: full ? "too-many-arguments" : "unknown-argument" } : {}),
            error,
            diagnostics: [],
          });
          const input = {
            ...(Object.hasOwn(shape, "source") && typeof raw.source === "string" ? { source: raw.source } : {}),
            ...(Object.hasOwn(shape, "plan_json") ? { plan_json: raw.plan_json } : {}),
          };
          return withHashFields({ ...result, ...(config._meta ? { _meta: config._meta } : {}) }, input);
        }
        if (ignored.length < ECHO_LIST_MAX) ignored.push(echoName(key));
        else omitted++;
      }
      const args = declared.safeParse(raw);
      if (!args.success) {
        // Keep the SDK's invalid-parameter reply for wrong types and missing arguments.
        const text = new McpError(
          ErrorCode.InvalidParams,
          `Input validation error: Invalid arguments for tool ${name}: ${getParseErrorMessage(args.error)}`,
        ).message;
        return { isError: true, content: [{ type: "text", text }] };
      }
      const result = await handler(args.data);
      const first = result.content[0];
      if (!ignored.length || first?.type !== "text") return result;
      const extra = { ignored_arguments: ignored, ...(omitted ? { ignored_arguments_omitted: omitted } : {}) };
      const payload = JSON.parse(first.text);
      const report = { ...extra, ...payload };
      if (name === "edit" && jsonBytesOver(report, EDIT_RESPONSE_CAP_BYTES))
        return failedCompact("arguments", {
          ...extra,
          written: false,
          reason: payload.reason ?? "reply-too-large",
          error: `the reply is over the ${EDIT_RESPONSE_CAP_BYTES}-byte limit on an edit result: split the plan`,
          source_hash: payload.source_hash,
        });
      const text = JSON.stringify(report, null, first.text.includes("\n") ? 2 : undefined);
      return { ...result, content: [{ ...first, text }, ...result.content.slice(1)] };
    });
  };
}

/** Register every ArchLang tool on `server`. */
export function registerTools(server: McpServer, opts: ToolOptions): void {
  const register = registerCalls(server);
  // One for the server's life, so that the calls of a batch share it.
  const whileProofs: WhileProofBudget | undefined =
    opts.whileProofWork === undefined ? undefined : { left: opts.whileProofWork, untried: [] };
  /**
   * {@link hashingSource} around {@link guarded}, for every handler that takes a plan: the call's
   * hashes on every result, a fault as `internal`, and a plan argument over `opts.argumentCapBytes`
   * refused before the handler runs. `refusalFields` are what the tool promises on every refusal.
   */
  const hashingGuarded = <A extends PlanInput, R extends ToolResult>(
    handler: (a: A) => Promise<R>,
    refusalFields: Record<string, unknown> = {},
  ) =>
    hashingSource(
      guarded(async (a: A): Promise<R | ReturnType<typeof failed>> => {
        const over = opts.argumentCapBytes === undefined ? undefined : oversizePlan(a, opts.argumentCapBytes);
        if (!over) return handler(a);
        const { argument, diagnostic } = over;
        return failedCompact("arguments", {
          ...refusalFields,
          argument,
          error: diagnostic.message,
          diagnostics: toJson("", [diagnostic]),
        });
      }),
    );
  /**
   * `compile`'s handler, wrapped as every plan tool's ({@link hashingGuarded}) and, when set, with
   * `opts.compileMeta` on every result.
   */
  const withCompileMeta =
    <A extends PlanInput, R extends ToolResult>(handler: (a: A) => Promise<R>) =>
    async (a: A) => {
      const result = await hashingGuarded(handler)(a);
      return opts.compileMeta ? { ...result, _meta: opts.compileMeta } : result;
    };

  const compileInput = {
    strict: z
      .boolean()
      .optional()
      .describe(
        "Fail on unexpected warnings (compile or lint anywhere, export on rendered storeys). Return diagnostics without output.",
      ),
    source: z.string().optional().describe('ArchLang source (a `plan "…" { … }`). Provide this OR plan_json.'),
    plan_json: z
      .record(z.string(), z.any())
      .optional()
      .describe("Plan JSON (RPLAN shape) instead of `source`; converted to .arch, then compiled."),
    format: z
      .enum(COMPILE_FORMATS)
      .optional()
      .describe(
        "svg (default), txt (ASCII), json (Plan JSON, the shape `plan_json` takes) or png (an image; needs the optional renderer).",
      ),
    accessible: z.boolean().optional().describe("svg: add <title>/<desc>/role/aria accessibility metadata."),
    annotate: z
      .boolean()
      .optional()
      .describe(
        "svg: stamp each element's source span and identity (`data-span`, `data-arch-*`); with `accessible`, each is a named control.",
      ),
    acc_id_prefix: z
      .string()
      .max(ACC_ID_PREFIX_MAX)
      .optional()
      .describe("With `accessible`: prefix of the <title>, <desc> and mask ids (default `arch`)."),
    diagnostics_only: z
      .boolean()
      .optional()
      .describe("The same result without the drawing: no `output`, here or in `pages[]`."),
    overlay: z
      .enum(["circulation", "headroom", "woflv"])
      .optional()
      .describe(
        "Draw an opt-in overlay: `circulation` (walking routes and bottlenecks), `headroom` (where the clear height under a declared roof lining crosses 1 m and 2 m; a room it cannot measure gets `W_HEADROOM_NOT_DRAWN`) or `woflv` (a WoFlV AREAS table per storey: per room the floor from 2 m, 1–2 m and under 1 m under a declared roof lining and the area WoFlV §4 counts, with totals; a figure it cannot know is withheld with its reason). The drawing shows it; `txt` and `json` do not.",
      ),
    overlays: z
      .array(z.enum(["circulation", "headroom", "woflv"]))
      .optional()
      .describe("Several overlays at once (values as `overlay`); not with `overlay`."),
    level: z.number().int().optional().describe("Render only this storey; it must be declared."),
    width: z
      .number()
      .int()
      .optional()
      .describe(
        `png only (any other format refuses it): the image width in pixels, clamped to ${PNG_MIN_WIDTH}-${PNG_MAX_WIDTH}, and narrower for a tall plan so neither side exceeds ${PNG_MAX_WIDTH}; default ${newerCore.PNG_PREVIEW_WIDTH ?? "the core's preview width"}.`,
      ),
  };
  // A host that can never render png offers none: no "png" in `format`, no `width`, and the same
  // key order otherwise (assigning an existing key keeps its place). Every argument it accepts is
  // one the full shape accepts, so the handler, typed by the full shape, reads `width` and a png
  // `format` as absent there. The registry refuses png before invoking the handler and reports
  // `width` as ignored on an otherwise valid call.
  const { width: _pngWidth, ...withoutWidth } = compileInput;
  const noPngInput = {
    ...withoutWidth,
    format: z
      .enum(NO_PNG_FORMATS)
      .optional()
      .describe("svg (default), txt (ASCII) or json (Plan JSON, the shape `plan_json` takes)."),
  };
  const noPng = opts.pngUnavailable === true;
  const compileFormats = noPng
    ? 'a plain-text ASCII plan ("txt") or Plan JSON ("json")'
    : 'a plain-text ASCII plan ("txt"), Plan JSON ("json") or an image ("png")';

  register(
    "compile",
    {
      title: "Compile a floor plan to a drawing",
      annotations: { ...TOOL_ANNOTATIONS, title: "Compile a floor plan to a drawing" },
      description:
        `Compile ArchLang \`.arch\` source (or a Plan-JSON object) to an SVG floor plan, or with \`format\` to ${compileFormats}. ` +
        "Use it for the drawing; for a plan's facts without one, use `describe`, and to gate a plan before it ships, `validate`, the check that returns no drawing. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'Format "json" returns the plan as an object, with `schema` naming its JSON Schema; passed back as `plan_json` it compiles to the same drawing, except for what `dropped` in the reply lists: each clause Plan JSON does not carry, such as stairs, roofs, notes or styles. Returns the output plus diagnostics; a diagnostic usually carries a span with line/col, an E_/W_ code and often a fix, sometimes one the `fix` tool applies. Errors are data, never exceptions: read `diagnostics` and fix the source. For multiple storeys, SVG, TXT and JSON return the lowest in `output` and all in `pages[]` unless `level` selects one. A plan with nothing in it still compiles: `ok:true` with a `W_EMPTY_PLAN` warning. With `strict:true` that warning returns `ok:false`, `error_kind:"source"` and no output.' +
        (noPng ? "" : ` ${compilePngSentence()}`) +
        ' A failure this tool returns is `ok:false` with `error_kind`: "source" (the plan has error diagnostics, warnings with `strict:true`, or a placed component whose derived walls Plan JSON refuses, `E_JSON_DERIVED_IN_INSTANCE`), "arguments" (a call argument is wrong, such as a `level` the plan lacks), "environment" (this server cannot produce that format) or "internal" (a tool bug). The same call fails the same way: change the plan or the call first.',
      inputSchema: (noPng ? noPngInput : compileInput) as typeof compileInput,
      ...(opts.compileMeta ? { _meta: opts.compileMeta } : {}),
    },
    withCompileMeta(async (a) => {
      if (a.source === undefined && a.plan_json === undefined)
        return failed("arguments", { error: "pass `source` (ArchLang text) or `plan_json`", diagnostics: [] });
      if (a.source !== undefined && a.plan_json !== undefined)
        return failed("arguments", { error: "pass `source` or `plan_json`, not both", diagnostics: [] });
      const r = resolveSource(a);
      if ("diagnostics" in r) return failed("source", { diagnostics: r.diagnostics });
      const format = a.format ?? "svg";
      // `width` sizes an image; on any other format it would do nothing, so it is refused, not ignored.
      // (On a host with no png the schema has no `width`, so the registry reports it as ignored.)
      if (a.width !== undefined && format !== "png")
        return failed("arguments", {
          format,
          error: `width applies only to format "png"; drop it for format "${format}"`,
          diagnostics: [],
        });
      // The same for the two arguments that only mark up an SVG. Text already compiles annotated, so
      // `annotate` is accepted there; the id prefix needs the metadata it prefixes. The core drops
      // every character an id may not hold, so two prefixes that differ only in those (`平面图-1`,
      // `立面图-1`) would name the same ids: here such a prefix is refused, not reduced.
      if (a.annotate && format !== "svg" && format !== "txt")
        return failed("arguments", {
          format,
          error: `annotate applies only to format "svg"; drop it for format "${format}"`,
          diagnostics: [],
        });
      if (a.acc_id_prefix !== undefined) {
        const error = !a.accessible
          ? "acc_id_prefix applies only with accessible:true; pass that or drop it"
          : format !== "svg"
            ? `acc_id_prefix applies only to format "svg"; drop it for format "${format}"`
            : !/^[A-Za-z0-9_-]+$/.test(a.acc_id_prefix)
              ? "acc_id_prefix takes only ASCII letters, digits, `_` and `-`, and at least one"
              : undefined;
        if (error !== undefined) return failed("arguments", { format, error, diagnostics: [] });
      }
      // `diagnostics_only` leaves the drawing out; a png is nothing but the drawing, and its render-time
      // checks (the renderer, missing glyphs) would go unrun, so the pair is refused, not answered.
      if (a.diagnostics_only && format === "png")
        return failed("arguments", {
          format,
          error: 'diagnostics_only does not apply to format "png"; drop one of them',
          diagnostics: [],
        });
      // One overlay by `overlay`, several by `overlays`; both at once is refused, not merged.
      if (a.overlay !== undefined && a.overlays !== undefined)
        return failed("arguments", {
          format,
          error: "pass `overlay` or `overlays`, not both",
          diagnostics: [],
        });
      if (a.overlays !== undefined && a.overlays.length === 0)
        return failed("arguments", {
          format,
          error: "`overlays` is empty; name at least one overlay, or drop it",
          diagnostics: [],
        });
      if (a.accessible && (format === "txt" || format === "png"))
        return failed("arguments", {
          format,
          error: `accessible adds SVG metadata; drop it for format "${format}" or use format "svg"`,
          diagnostics: [],
        });
      if (format === "json" && (a.accessible || a.overlay !== undefined || a.overlays !== undefined)) {
        const option = a.accessible ? "accessible" : a.overlay !== undefined ? "overlay" : "overlays";
        return failed("arguments", {
          format,
          error: `${option} changes a drawing; drop it for format "json" or use format "svg"`,
          diagnostics: [],
        });
      }
      // The core's order (as the CLI's `--overlay a,b`), repeats dropped, so any listing draws the same bytes.
      const wantedOverlays = a.overlays ?? (a.overlay === undefined ? [] : [a.overlay]);
      const overlays = (["circulation", "headroom", "woflv"] as const).filter((n) => wantedOverlays.includes(n));
      const { svg, diagnostics, scene, pages } = compile(r.source, {
        noCache: true,
        // `acc_id_prefix` only refines what `accessible` emits, as the CLI's `--acc-id-prefix` does.
        ...(a.accessible ? { accessible: a.acc_id_prefix !== undefined ? { idPrefix: a.acc_id_prefix } : true } : {}),
        ...(overlays.length > 0 ? { overlays } : {}),
        // The text renderer needs `annotate` and always had it, so the argument changes nothing there.
        ...(format === "txt" || a.annotate ? { annotate: true } : {}),
      });
      // Label even a failed compile, but use the original errors to decide whether lint can run.
      const labelled = a.strict && strictLabel ? strictLabel(diagnostics, true) : diagnostics;
      const diags = [...r.notes, ...toJson(r.source, labelled)];
      if (errorCount(diagnostics) > 0 || !scene) return failed("source", { format, diagnostics: diags });
      // A `level` this plan does not declare is refused with the real set — never silently
      // answered with the ground floor, which would look like a successful render of it. Checked
      // before `strict`, as the CLI does: a wrong call argument is not a verdict on the source.
      const levelSet = pages?.map((p) => p.level) ?? [];
      const wantedPage = a.level === undefined ? undefined : pages?.find((p) => p.level === a.level);
      if (a.level !== undefined && !wantedPage)
        return failed("arguments", {
          format,
          error: `no level ${a.level} in this plan`,
          levels: levelSet,
          diagnostics: diags,
        });
      if (a.strict) {
        const findings = toJsonWithRule(r.source, afterCompile(lint(r.source)));
        if (diags.length || findings.some((d) => !("expectation" in d)))
          return failed("source", { format, diagnostics: [...diags, ...findings] });
        diags.push(...findings);
      }
      // `json` is the plan's model, not a drawing of the Scene: the same projection `plan_json`
      // reads back, one document per storey exactly as the drawing formats have one page each.
      const projection = format === "json" ? planToJson(r.source) : undefined;
      // After a clean compile only a refused projection gets here, `E_JSON_DERIVED_IN_INSTANCE`: a fact
      // of the plan that Plan JSON cannot carry, reported as the CLI's `compile -f json` reports it.
      if (projection && !projection.json) {
        const refused = projection.diagnostics.filter((d) => d.code === "E_JSON_DERIVED_IN_INSTANCE");
        if (refused.length > 0)
          return failed("source", { format, diagnostics: [...diags, ...toJson(r.source, refused)] });
        return failed("internal", { format, error: "Plan JSON projection failed", diagnostics: diags });
      }
      // A core older than this shim projects only the lowest storey (no `pages`): say so as data
      // rather than hand back the ground floor once per storey.
      if (projection && pages && !projection.pages)
        return failed("environment", {
          format,
          error: JSON_PAGES_NEED_NEWER_CORE,
          diagnostics: diags,
        });
      const schema = projection ? { schema: PLAN_JSON_SCHEMA.$id } : {};
      const render = (pageSvg: string, pageScene: typeof scene, level?: number): unknown => {
        if (projection) {
          const page = level === undefined ? undefined : projection.pages?.find((p) => p.level === level);
          return page ? page.json : projection.json;
        }
        return format === "txt" ? renderAscii(pageScene) : pageSvg;
      };
      // What the Plan JSON leaves out (#366), as `compile -f json --json` reports it: rows for one
      // storey answer only for it; absent when nothing was dropped (or the core predates the report).
      const droppedField = (level?: number): { dropped?: NonNullable<typeof projection>["dropped"] } => {
        const rows = (projection?.dropped ?? []).filter(
          (d) => level === undefined || d.level === undefined || d.level === level,
        );
        return rows.length > 0 ? { dropped: rows } : {};
      };
      // `diagnostics_only`: the same verdict and diagnostics, every drawing left out (no render, no image).
      if (a.diagnostics_only) {
        const pageList = pages?.map((p) => ({ level: p.level, ...(p.name !== undefined ? { name: p.name } : {}) }));
        return json({
          ok: true,
          format,
          ...schema,
          ...(a.level !== undefined ? { level: a.level, levels: levelSet } : pageList ? { pages: pageList } : {}),
          ...droppedField(a.level),
          diagnostics: diags,
        });
      }
      if (a.level !== undefined) {
        const levels = levelSet;
        const want = wantedPage!;
        if (format === "png")
          return pngResult(r.source, want.scene, want.svg, { level: want.level, levels }, diags, a.width, a.strict);
        return json({
          ok: true,
          format,
          ...schema,
          level: want.level,
          output: render(want.svg, want.scene, want.level),
          levels,
          ...droppedField(want.level),
          diagnostics: diags,
        });
      }
      // One image per call: a multi-storey plan draws its lowest storey and names the rest.
      if (format === "png")
        return pngResult(
          r.source,
          scene,
          svg,
          pages ? { levels: pages.map((p) => p.level) } : {},
          diags,
          a.width,
          a.strict,
        );
      return json({
        ok: true,
        format,
        ...schema,
        output: render(svg, scene),
        // Present only for a genuinely multi-storey plan, so a single-storey result is unchanged.
        ...(pages
          ? {
              pages: pages.map((p) => ({
                level: p.level,
                ...(p.name !== undefined ? { name: p.name } : {}),
                output: render(p.svg, p.scene, p.level),
              })),
            }
          : {}),
        ...droppedField(),
        diagnostics: diags,
      });
    }),
  );

  register(
    "describe",
    {
      title: "Describe a plan (facts, no render)",
      annotations: { ...TOOL_ANNOTATIONS, title: "Describe a plan (facts, no render)" },
      description:
        "Report a plan's facts without rendering, to check it against the brief. Returns rooms (`area_m2`, measured on the wall centrelines; `net_area_m2`, the floor no wall stands on, absent when it cannot be computed exactly; labels show net area, or an asterisked outline area; bbox, adjacency, use, exact shape as `floor_polygon` or `floor_circle`), doors (what each connects), windows, circulation (walk distance, bottleneck width, detour), zones, storeys (`levels[i]`, the same facts per floor) and the shafts joining them (`vertical`), the extent (`bbox`, `bbox_outer`), `freedom` (hand-authored or derived positions) and totals (`floor_area_m2` on centrelines, `net_floor_area_m2` beside it, absent when any room's net area is). " +
        "`room` keeps those rooms and what touches them, `select` those fields; every diagnostic stays, and `scope` names what was left out and how to get it. " +
        "For the drawing use `compile`, for soundness warnings `lint`, for the pass/fail gate `validate`. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'An empty plan is `ok:true` with empty lists. A plan with error diagnostics is `ok:false` with `error_kind` "source" and empty facts: fix `diagnostics` first.',
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        room: z.string().optional().describe("Room ids, e.g. `a,b`, on `level` (default: the lowest)."),
        level: z.number().optional().describe("One storey."),
        select: z.string().optional().describe("Fields to keep, e.g. `rooms,totals`."),
      },
    },
    hashingGuarded(async ({ source, room, level, select }) => {
      const refused = (error: string) => failedCompact("arguments", { error, diagnostics: [] });
      const isNarrowed = room !== undefined || level !== undefined || select !== undefined;
      const { describeRooms, describeKeys, unknownDescribeKey } = narrowing;
      const core =
        describeRooms && describeKeys && unknownDescribeKey
          ? { describeRooms, describeKeys, unknownDescribeKey }
          : undefined;
      if (isNarrowed && !core)
        return failedCompact("environment", { error: NARROWING_NEEDS_NEWER_CORE, diagnostics: [] });
      const keys = select === undefined ? undefined : names(select);
      const badSelect = core && keys && selectRefusal(core, keys, room !== undefined || level !== undefined);
      if (badSelect) return refused(badSelect);
      const s = describe(source, { captionAreaBasis: true });
      const diagnostics = toJson(source, s.diagnostics);
      if (s.ok && isNarrowed && core) {
        const cut = narrowed(core, s, { level, ids: room === undefined ? undefined : names(room), keys });
        if ("error" in cut) return refused(cut.error);
        return jsonCompact({ ...cut.summary, diagnostics, ...cut.markers });
      }
      // A failure: `error_kind` right after `ok`, then the empty facts, as before.
      if (s.ok) return jsonCompact({ ...s, diagnostics });
      const { ok: _ok, ...empty } = s;
      return failedCompact("source", { ...empty, diagnostics });
    }),
  );

  register(
    "lint",
    {
      title: "Lint architectural soundness",
      annotations: { ...TOOL_ANNOTATIONS, title: "Lint architectural soundness" },
      description:
        'List advisory architectural-soundness warnings (`W_*` codes) as data: unreachable room, windowless bedroom, too-narrow door, blocked doorway, furniture through a wall, circuitous path, and more. `profile` selects a ruleset ("residential-basic", "accessibility-advisory", …). ' +
        "Use it for the warnings alone; `validate` runs compile and lint together and says pass or fail, and `suggest` proposes the doors and windows some warnings ask for. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }", "profile": "residential-basic" }. ' +
        'Returns { ok, diagnostics, skipped_checks? }: an empty list means no warning from the checks that ran; `skipped_checks` lists the others and why. A plan that does not resolve is `ok:false` with `error_kind` "source" and its errors; an unknown `profile` is `ok:false` with `error_kind` "arguments" and the real names. The same call returns the same result, so change the plan or the call before calling again.',
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        profile: z.string().optional().describe("Advisory ruleset name (default: the built-in ruleset)."),
      },
    },
    hashingGuarded(async ({ source, profile }) => {
      // As the CLI's `lint --profile` refuses an unknown name, and `validate` here does.
      if (profile !== undefined && !LINT_PROFILE_NAMES.includes(profile))
        return failedCompact("arguments", {
          error: `unknown lint profile "${echoName(profile)}" (available: ${LINT_PROFILE_NAMES.join(", ")})`,
          diagnostics: [],
        });
      // The CLI report includes spelling warnings from resolution. Keep the compact tool
      // envelope and the original projection on cores without the report or its metadata.
      if (newerCore.lintReport && newerCore.diagnosticRule && diagnosticOverprint) {
        const { ok, diagnostics, coverage } = newerCore.lintReport(source, { profile });
        // As `validate` with `strict:true` lists them (RM9.998). Absent when every check ran.
        const skipped = coverage ? unrunChecks(coverage) : [];
        return ok
          ? jsonCompact({ ok, diagnostics, ...(skipped.length > 0 ? { skipped_checks: skipped } : {}) })
          : failedCompact("source", { diagnostics });
      }
      // `lint()` is silent on a plan that does not resolve: report the resolve errors alone, as `arch lint`
      // and `POST /check` do (`lintFindings`). Resolve, never compile: a drawing-budget error is not lint's.
      const errors = resolvePlan(source).diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) return failedCompact("source", { diagnostics: toJson(source, errors) });
      return jsonCompact({ ok: true, diagnostics: toJsonWithRule(source, lint(source, { profile })) });
    }),
  );

  register(
    "validate",
    {
      title: "Validate (parse + resolve + lint)",
      annotations: { ...TOOL_ANNOTATIONS, title: "Validate (parse + resolve + lint)" },
      description:
        'Check a plan in one pass without returning a drawing (parse, resolve and lint). `strict:true` fails on unexpected warnings and lists in `skipped_checks` what was not checked. `graph` checks `{ room: [neighbours] }` via doors, cased openings, stairs and lifts. Write `L1/hall` for a repeated id. A mismatch, shared label or connection to the same room fails the check. Use an id from `graph.ambiguous_rooms[].write`. Optional `intent` (a brief, such as { "rooms": 2, "roomsInclude": [{ "concept": "bath" }] }; its schema: `archlang://intent-schema`) is checked against the plan: a missed gating assertion (room count, existence, area, total area, windows) fails, while adjacency and reachability are advisory and only score; `intent.measures` gives figures. `profile` lints under a named ruleset as well, and its warnings are the ones reported; `taste` scores the plan under a taste profile. `next` is the one item to fix first, chosen in a fixed order (an error, a compile warning, a validity warning, a drafting warning, the brief and the graph, a broken `soft` keep, a profile-only warning, then the lowest taste score), or null when nothing is left; its `see`, when present, names the `reference` topics that teach its code. A broken hard `keep` is `W_KEEP_VIOLATED` in `diagnostics`. Returns { ok, diagnostics, graph?, intent?, next }. ' +
        "Use it as the gate before export; `lint` lists the warnings alone, `describe` the facts, and `score` measures a brief without failing. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }", "strict": true }. ' +
        '`ok:false` without `error_kind` is the verdict: the plan does not pass, and `next` names what to fix first. `ok:false` with `error_kind` "arguments" means the call was wrong and no verdict is given: a malformed intent (`intentErrors`) or an unknown profile or taste (`error`, with the real names). The same call returns the same result.',
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        strict: z.boolean().optional().describe("Fail on unexpected warnings."),
        graph: z.record(z.string(), z.array(z.string())).optional().describe("The intended room graph."),
        intent: z.record(z.string(), z.any()).optional().describe("A brief's intent JSON; gating assertions fail."),
        profile: z
          .string()
          .optional()
          .describe(
            'Advisory lint ruleset to report under ("residential-basic", "accessibility-advisory", …); default: the built-in ruleset.',
          ),
        taste: z
          .string()
          .optional()
          .describe('Taste profile that ranks `next`\'s taste tier (for example "generic"); it never fails the plan.'),
      },
    },
    hashingGuarded(async ({ source, strict, graph, intent, profile, taste: tasteProfile }) => {
      // Unknown names are refused before any work, as the CLI's `validate --profile/--taste` refuses them.
      if (profile !== undefined && !LINT_PROFILE_NAMES.includes(profile))
        return failedCompact("arguments", {
          error: `unknown lint profile "${echoName(profile)}" (available: ${LINT_PROFILE_NAMES.join(", ")})`,
          diagnostics: [],
        });
      if (tasteProfile !== undefined && !TASTE_PROFILE_NAMES.includes(tasteProfile))
        return failedCompact("arguments", {
          error: `unknown taste profile "${echoName(tasteProfile)}" (available: ${TASTE_PROFILE_NAMES.join(", ")})`,
          diagnostics: [],
        });
      const compiled = compile(source, { noCache: true });
      const diagnostics = strictLabel ? strictLabel(compiled.diagnostics, strict) : compiled.diagnostics;
      // Older cores do not have expectations or the shared validation run.
      const together = (
        coreNamespace as {
          lintForValidation?: (
            s: string,
            opts: { profile?: string; taste?: string },
          ) => {
            lint: Diagnostic[];
            profileLint?: Diagnostic[];
            taste?: ReturnType<typeof taste>;
            coverage?: unknown;
            skippedChecks?: unknown;
          };
        }
      ).lintForValidation;
      const score = errorCount(compiled.diagnostics) === 0 ? tasteProfile : undefined;
      const {
        lint: lintDiags,
        profileLint,
        taste: tasteReport,
        coverage,
        // Absent on an older core, which does not say what it skipped.
        skippedChecks,
      } = together
        ? together(source, { profile, taste: score })
        : {
            lint: afterCompile(lint(source)),
            profileLint: profile !== undefined ? afterCompile(lint(source, { profile })) : undefined,
            taste: score !== undefined ? taste(source, { profile: score }) : undefined,
          };
      const all = [...diagnostics, ...(profileLint ?? lintDiags)];
      const errs = errorCount(all);
      // A broken `hard` keep is a diagnostic already; a broken `soft` one is only in what was measured.
      const keeps = measuredKeeps?.(source);
      const nextInput: NextInput = {
        diagnostics,
        lint: lintDiags,
        ...(keeps ? { keeps } : {}),
        ...(profileLint ? { profileLint } : {}),
        ...(tasteReport ? { taste: tasteReport } : {}),
      };
      let graphReport: unknown;
      let graphOk = true;
      if (graph) {
        const gc = checkGraph(source, graph);
        nextInput.graph = gc;
        graphOk = gc.ok;
        graphReport = gc;
      }
      let intentBlock: Record<string, unknown> | undefined;
      let intentErrors: string[] | undefined;
      let intentOk = true;
      if (intent !== undefined) {
        const checked = checkIntent(source, intent);
        if ("intentErrors" in checked) {
          intentErrors = checked.intentErrors;
          intentOk = false;
        } else {
          const { result, feedback } = checked;
          const scope = checked.scope();
          nextInput.intent = result;
          intentOk = result.ok;
          intentBlock = {
            ok: result.ok,
            satisfied: result.satisfied,
            total: result.total,
            subscores: result.subscores,
            violations: result.violations.map(violationJson),
            feedback,
            // Each bound size's figure and residual, as the CLI's `measures`; what each reads is under
            // the same `path` in `scope.bases` (RM9.504). Absent without one, or on an older core.
            ...(result.measures ? { measures: result.measures } : {}),
            // AF31: what was checked, apart from the score (`validate --intent --json`'s `scope`).
            ...(scope !== undefined ? { scope } : {}),
          };
        }
      }
      const ok = errs === 0 && (!strict || all.every((d) => "expectation" in d)) && graphOk && intentOk;
      if (intentErrors) return failedCompact("arguments", { strict: strict ?? false, intentErrors, diagnostics: [] });
      return jsonCompact({
        ok,
        strict: strict ?? false,
        diagnostics: toJsonWithRule(source, all),
        ...(coverage ? { coverage } : {}),
        // As `validate --strict --json`: what a strict pass did not check (RM9.998).
        ...(strict && skippedChecks ? { skipped_checks: skippedChecks } : {}),
        ...(graph ? { graph: graphReport } : {}),
        ...(intentBlock ? { intent: intentBlock } : {}),
        // Last, as `validate --json` puts it: the item to fix first, or null, with the spec topics
        // that teach its code last inside it (`see`, card AF43) where the core has them.
        next: referenceCore.withSee ? referenceCore.withSee(nextDiagnostic(nextInput)) : nextDiagnostic(nextInput),
      });
    }),
  );

  register(
    "score",
    {
      title: "Score a plan against a brief (intent meter)",
      annotations: { ...TOOL_ANNOTATIONS, title: "Score a plan against a brief (intent meter)" },
      description:
        "Measure how much of a brief's intent JSON a plan satisfies, without gating. Returns { ok, satisfied, total, score, subscores, violations }, where `score` is satisfied/total in [0,1] (an empty intent scores 1); call it across edits to watch a plan approach the brief. The intent's shape is the `archlang://intent-schema` resource. " +
        "Use it to measure progress; `validate` with `intent` is the gate that fails a plan on a missed assertion. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }", "brief": { "rooms": 1 } }. ' +
        '`ok` is whether every gating assertion holds, a verdict. A malformed brief is `ok:false` with `error_kind` "arguments" and `intentErrors`, and a plan that does not resolve `ok:false` with `error_kind` "source" and its errors in `diagnostics`; neither is scored. The same call returns the same result, so change the plan or the brief before calling again.',
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        brief: z.record(z.string(), z.any()).describe("A brief's intent JSON, as `validate` takes."),
      },
    },
    hashingGuarded(async ({ source, brief }) => {
      const checked = checkIntent(source, brief);
      if ("intentErrors" in checked) return failed("arguments", { intentErrors: checked.intentErrors });
      // A plan that does not resolve is not scored: its rooms read as none, which would pass for a missed
      // assertion. Say why, as data.
      const errors = resolvePlan(source).diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) return failed("source", { diagnostics: toJson(source, errors) });
      const { result } = checked;
      const scope = checked.scope();
      const score = result.total === 0 ? 1 : Math.round((result.satisfied / result.total) * 10000) / 10000;
      return json({
        ok: result.ok,
        satisfied: result.satisfied,
        total: result.total,
        score,
        subscores: result.subscores,
        violations: result.violations.map(violationJson),
        // AF31: an empty brief scores 1; `scope.holds` says nothing was checked.
        ...(scope !== undefined ? { scope } : {}),
      });
    }),
  );

  register(
    "repair",
    {
      title: "Repair furniture placement",
      annotations: { ...TOOL_ANNOTATIONS, title: "Repair furniture placement" },
      description:
        "Correct furniture placement and return the corrected `.arch` source with a change log. It pushes furniture out of walls, doorways and door swings, separates overlapping pieces, moves fixtures that sit in the wrong room, and snaps floating pieces to walls. A piece it may not rewrite is listed in `unresolved` with the reason. It never adds doors or windows (that is a design choice); use `suggest` for those. " +
        "For a diagnostic's own fix (an opening off its wall, a value out of range) use `fix`; to add the furniture and sheet a plan lacks, `finish`. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'Returns { ok, changed, changes, unresolved, source }; `changed:false` with empty lists means nothing needed moving. A plan that does not resolve comes back untouched as `ok:false` with `error_kind` "source" and its `diagnostics`: fix those first. The same call returns the same result.',
      inputSchema: { source: z.string().describe("ArchLang source to correct.") },
    },
    hashingGuarded(async ({ source }) => {
      const r = repair(source);
      const fields = { changed: r.changed, changes: r.changes, unresolved: r.unresolved, source: r.source };
      // `repair()` declines a plan that does not resolve (named in `unresolved`); say why, as data.
      const errors = resolvePlan(source).diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) return failed("source", { ...fields, diagnostics: toJson(source, errors) });
      return json({ ok: true, ...fields });
    }),
  );

  register(
    "fix",
    {
      title: "Apply machine-applicable diagnostic fixes",
      annotations: { ...TOOL_ANNOTATIONS, title: "Apply machine-applicable diagnostic fixes" },
      description:
        "Apply machine-applicable compile and lint fixes as `archlang fix` does. It can attach openings, clamp positions and write inferred room uses. `unsafe:true` also applies `maybe-incorrect` fixes. Runs up to 4 passes. A pass that raises the error count, adds an error code on an edited element or breaks a hard `keep` rolls back. Returns { ok, passes, applied, skipped, source } with `stopReason` on rollback, `canContinue:true` if more remain. " +
        "Use it after `compile` reports fixable diagnostics; `repair` moves furniture, and `suggest` proposes doors and windows. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        '`passes:0` with an empty `applied` means nothing was applied: no fix was machine-applicable, or the pass was rolled back; `unfixedWarnings` then lists each warning left with its `reason`, as `archlang fix --json` does. When errors remain the result is `ok:false` with `error_kind` "source" and those errors in `diagnostics`, beside the edited `source`: they need a hand edit. The same call returns the same result.',
      inputSchema: {
        source: z.string().describe("ArchLang source to fix."),
        unsafe: z
          .boolean()
          .optional()
          .describe("Also apply `maybe-incorrect` fixes (default: machine-applicable only)."),
      },
    },
    hashingGuarded(async ({ source, unsafe }) => {
      const maxApplicability = unsafe ? ("maybe-incorrect" as const) : ("machine-applicable" as const);
      const applied: Array<{ code?: string; title: string; applicability: string }> = [];
      const skipped: Array<{ code?: string; reason: string }> = [];
      let current = source;
      let passes = 0;
      // What the CLI's `fix` explains when it applies nothing: each declined fix's reason, and a rollback.
      const declined = new Map<FixSuggestion, string>();
      let stopReason: string | undefined;
      // The last pass's diagnostics: `declined` is keyed by their fix objects.
      let last: Diagnostic[] = [];
      // Whether the last pass was kept, so `current` is a text no pass has read.
      let unread = false;
      // Every fix-bearing diagnostic, as `archlang fix` reads them: the compile diagnostics, then the
      // lint warnings (some carry a machine-applicable fix, e.g. `W_ALIAS_MATCH`). `lint()` is silent
      // on a plan that does not resolve, so that is the compile diagnostics alone. A deprecated `while`
      // gets the `for` rewrite the core proves for it, matched back onto its warning by span. One budget
      // serves every pass; once a proof did not fit it, no later pass tries another.
      const budget = whileProofs;
      if (budget) budget.untried = [];
      // The diagnostics `compile()` alone raised for the source the last pass read: what a re-check, which
      // compiles alone, is compared with (card RM9.537).
      let compiledBefore: Diagnostic[] = [];
      const diagsOf = (src: string): Diagnostic[] => {
        const compiled = compile(src, { noCache: true });
        compiledBefore = compiled.diagnostics;
        const linted = lint(src);
        const ds = [...compiled.diagnostics, ...afterCompile(linted)];
        if (!proveWhileFixes || budget?.untried.length || !ds.some((d) => d.code === "W_WHILE_DEPRECATED")) return ds;
        const proven = proveWhileFixes(src, { budget }, { compile: compiled, lint: linted });
        const fixAt = new Map(proven.map((p) => [`${p.span.start}:${p.span.end}`, p.fix]));
        return ds.map((d) => {
          const fix = d.code === "W_WHILE_DEPRECATED" && d.span && fixAt.get(`${d.span.start}:${d.span.end}`);
          return fix ? { ...d, fixes: [fix] } : d;
        });
      };
      // One selection and rollback policy for a pass and for the look past the last one, as the CLI's `propose`.
      const propose = (diagnostics: Diagnostic[]) => {
        const fixes: FixSuggestion[] = [];
        const codeOf = new Map<FixSuggestion, string | undefined>();
        for (const d of diagnostics) {
          // The `fixes` on one diagnostic are mutually-exclusive alternatives: take the top of
          // `rankFixes`, the one `archlang fix` takes, never every alternative in array order.
          const [chosen] = rankFixes(d.fixes ?? []);
          if (!chosen) continue;
          fixes.push(chosen);
          codeOf.set(chosen, d.code);
        }
        if (fixes.length === 0) return;
        const report = applyFixes(current, fixes, { maxApplicability });
        const changed = report.output !== current;
        const rejection = changed
          ? fixPassRejection(
              current,
              report.applied,
              compiledBefore,
              compile(report.output, { noCache: true }).diagnostics,
            )
          : undefined;
        return { report, codeOf, changed, rejection };
      };
      for (let pass = 0; pass < 4; pass++) {
        last = diagsOf(current);
        unread = false;
        const proposal = propose(last);
        if (!proposal) break;
        const { report, codeOf, changed, rejection } = proposal;
        // Recorded whatever the pass comes to, as the CLI does: a pass that applies nothing is when a
        // caller most needs the reason.
        for (const s of report.skipped) {
          skipped.push({ code: codeOf.get(s.suggestion), reason: s.reason });
          declined.set(s.suggestion, s.reason);
        }
        if (!changed) break; // Even an accepted edit can replace text with itself.
        if (rejection) {
          stopReason = `pass ${pass + 1} would ${rejection}; rolled back`;
          break;
        }
        const before = current;
        current = report.output;
        unread = true;
        passes++;
        for (const f of report.applied) {
          // A productive pass can also contain no-ops. Spans refer to the pre-pass text.
          const unchanged = f.edits.every(
            ({ span, newText }) => span.end - span.start === newText.length && before.startsWith(newText, span.start),
          );
          if (unchanged) continue;
          applied.push({ code: codeOf.get(f), title: f.title, applicability: f.applicability });
        }
      }
      // Unless the fourth pass was kept, `current` is what the last pass read, so its diagnostics stand, as
      // the CLI's do (a fresh compile need not return the same fix objects once a memo has evicted them).
      const final = unread ? diagsOf(current) : last;
      // As the CLI's `canContinue`: a look at what a fifth pass would do, never applied or counted. A run
      // that came back to its own input would only repeat itself.
      const next = unread && current !== source ? propose(final) : undefined;
      const canContinue = next?.changed && !next.rejection;
      const remaining = final.filter((d) => d.severity === "error");
      // As `archlang fix --json`: only when nothing applied, and only when a warning remains, compile's
      // and lint's alike.
      const explained =
        applied.length || !explainUnfixed ? [] : explainUnfixed(final, { declined, unsafe, stopReason });
      // A loop no proof was made for is not one without an edit: say so, here and in `skipped`.
      const untried = budget?.untried ?? [];
      if (untried.length > 0)
        skipped.push({
          code: "W_WHILE_DEPRECATED",
          reason: `${untried.length} not tried: ${WHILE_NOT_TRIED}`,
        });
      const unfixed = (explained as { code?: string; span?: { start: number; end: number }; reason: string }[]).map(
        (w) =>
          w.code === "W_WHILE_DEPRECATED" && untried.some((u) => u.start === w.span?.start && u.end === w.span.end)
            ? { ...w, reason: `not tried: ${WHILE_NOT_TRIED}` }
            : w,
      );
      const fields = {
        passes,
        applied,
        skipped,
        source: current,
        ...(stopReason ? { stopReason } : {}),
        ...(unfixed.length ? { unfixedWarnings: unfixed } : {}),
        ...(canContinue ? { canContinue: true } : {}),
      };
      if (remaining.length > 0) return failed("source", { ...fields, diagnostics: toJson(current, remaining) });
      return json({ ok: true, ...fields });
    }),
  );

  register(
    "finish",
    {
      title: "Finish the drawing",
      annotations: { ...TOOL_ANNOTATIONS, title: "Finish the drawing" },
      description:
        "Complete a plan for export by adding what it lacks; run it once `lint` is clean. Two stages. `furnish` puts furniture, by room use, in each rectangular room that holds none, on every storey (a furnished room is never touched, and one that lacks a piece its use or `lint` requires is named in `unresolved` with the missing pieces, not filled; placement is `against wall` / `in <room> anchor`, never absolute). `sheet` adds the sheet statements the plan lacks (`paper`, `scale`, `dims auto`, `title`, `schedule rooms`, `legend`), choosing the finest standard scale on the smallest sheet that holds the drawing. It fills only what is missing and deletes nothing; `only` runs one stage; `reissue:true` may replace `paper`/`scale` (only those) when the drawing does not fit them. Returns { ok, changed, changes, unresolved, source }; a plan that does not compile comes back untouched with `ok:false`, and every room left empty (its use has no furniture row or is unknown, or furnishing it would raise a new diagnostic) and every sheet statement left out is named in `unresolved` with the reason; a note with `scope` set (`outside-table`) asks nothing of you unless that room should hold furniture. " +
        "Use it last, once `validate` passes; `repair` corrects furniture already placed, and `compile` draws the result. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" uses living }", "only": "sheet" }. ' +
        '`changed:false` with an empty `unresolved` means nothing was missing. A plan that does not compile is `ok:false` with `error_kind` "source" and its errors in `diagnostics`. The same call returns the same result.',
      inputSchema: {
        source: z.string().describe("ArchLang source to finish."),
        only: z
          .enum(["sheet", "furnish"])
          .optional()
          .describe("Run only this stage. Default: `furnish`, then `sheet`."),
        reissue: z
          .boolean()
          .optional()
          .describe("Allow `paper` and `scale` to be replaced when the drawing does not fit the authored sheet."),
      },
    },
    hashingGuarded(async ({ source, only, reissue }) => {
      const r = finish(source, { ...(only ? { only } : {}), ...(reissue ? { reissue: true } : {}) });
      const fields = { changed: r.changed, changes: r.changes, unresolved: r.unresolved, source: r.source };
      const errors = compile(source, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) return failed("source", { ...fields, diagnostics: toJson(source, errors) });
      return json({ ok: true, ...fields });
    }),
  );

  register(
    "suggest",
    {
      title: "Suggest topology fixes (advisory)",
      annotations: { ...TOOL_ANNOTATIONS, title: "Suggest topology fixes (advisory)" },
      description:
        "Suggest ready-to-paste `door` or `window` statements. Nothing is applied. Choose one of up to three per fault. For entrances, `roomId` names the first choice's room. Each rationale names the room the door opens into. Each opening uses an authored wall id, a unique wall category or absolute `at (x, y)` coordinates. Door approaches avoid furniture. In `level` blocks, `level` gives the storey and `insertAt` the offset of its closing `}`. No outside door is offered on a storey reached only by stair or lift, or onto a lower roof. " +
        "On a flat plan, `insertAt` points to the plan's closing `}` when the last `}` is in a comment. " +
        "Use it when `lint` reports an unreachable room, no entrance, a bath reachable only through a bedroom or a windowless bedroom. `repair` moves furniture and never adds an opening. " +
        'Example: { "source": "plan \\"R\\" { wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close } room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'Returns { ok, suggestions } with `incomplete:true` if a work limit stopped the search. Otherwise an empty list means no suitable opening. Openings need walls even where `lint` warns. An invalid plan returns `ok:false`, `error_kind` "source" and errors in `diagnostics`. The same call returns the same result.',
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        profile: z.string().optional().describe("`lint` profile."),
      },
    },
    hashingGuarded(async ({ source, profile }) => {
      if (profile !== undefined && !LINT_PROFILE_NAMES.includes(profile))
        return failed("arguments", {
          error: `unknown lint profile "${echoName(profile)}" (available: ${LINT_PROFILE_NAMES.join(", ")})`,
          suggestions: [],
        });
      if (profile !== undefined && !suggestReadsProfile())
        return failed("environment", { error: SUGGEST_PROFILE_NEEDS_NEWER_CORE, suggestions: [] });
      // `suggestTopology()` is silent on a plan that does not resolve: say why, as data.
      const errors = resolvePlan(source).diagnostics.filter((d) => d.severity === "error");
      if (errors.length > 0) return failed("source", { suggestions: [], diagnostics: toJson(source, errors) });
      let incomplete: true | undefined;
      const suggestions = suggestTopology(source, { profile }, () => {
        incomplete = true;
      });
      return json({ ok: true, suggestions, ...(incomplete ? { incomplete } : {}) });
    }),
  );

  register(
    "complete",
    {
      title: "Completions at a source offset",
      annotations: { ...TOOL_ANNOTATIONS, title: "Completions at a source offset" },
      description:
        "List the completion items in scope at a source offset: keywords, element names, ids and enum values, the same items an editor's language server offers. For structured or assisted authoring. " +
        "Use it for the vocabulary in scope (mostly one keyword list; a `furniture` kind, `stair` or string narrows it, a comment empties it); the whole language is the `archlang://spec` resource, and `compile` checks the result. " +
        'Example: { "source": "plan \\"Room\\" {\\n  \\n}", "at": 16 }. ' +
        "Returns { ok:true, items } even for source that does not parse. An offset past the end answers for the end. The same call returns the same result.",
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        at: z.number().int().nonnegative().describe("Offset in UTF-16 units, not bytes."),
      },
    },
    hashingGuarded(async ({ source, at }) => json({ ok: true, items: completion(source, at) })),
  );

  register(
    "explain",
    {
      title: "Explain a diagnostic code",
      annotations: { ...TOOL_ANNOTATIONS, title: "Explain a diagnostic code" },
      description:
        "Look up an E_/W_ diagnostic code in the catalogue: what it means, why it is raised and how to resolve it, with an example that raises it and, for most codes, `fixed`, the same example corrected. Returns { ok:true, code, entry: { code, severity, message, cause, fix, example, fixed? }, category? }, the shape of the CLI's `explain --json`; `category` is a lint warning's confidence: correctness, suspicious, style or pedantic. An older core gives neither `fixed` nor `category`. The code is matched case-insensitively. " +
        "Use it for the cause and the examples; a diagnostic already carries the fix sentence, and the `fix` tool applies the machine-applicable fixes. " +
        'Example: { "code": "E_ROOM_SIZE" }. ' +
        'An unknown code is `ok:false` with `error_kind` "arguments" and the code as given, upper-cased (a long one cut short).',
      inputSchema: { code: z.string().describe("A diagnostic code, e.g. E_ROOM_SIZE or W_DOOR_CLEARANCE.") },
    },
    guarded(async ({ code }) => {
      const upper = code.toUpperCase();
      const entry = Object.hasOwn(ERROR_CATALOG, upper) ? ERROR_CATALOG[upper] : undefined;
      return entry
        ? json({
            ok: true,
            code: upper,
            entry: opts.explainEntry ? opts.explainEntry(entry) : entry,
            ...(lintCategories && Object.hasOwn(lintCategories, upper) ? { category: lintCategories[upper] } : {}),
          })
        : failed("arguments", { code: echoName(upper) });
    }),
  );

  register(
    "reference",
    {
      title: "Read the language spec by topic",
      annotations: { ...TOOL_ANNOTATIONS, title: "Read the language spec by topic" },
      description:
        "Read part of the ArchLang language spec: a section, or one statement's grammar line by its keyword. Start a plan with the topics rules and start (the rules, and a plan that lints clean); read a statement's topic when the plan needs it (door, furniture, stair, …), or the topics `validate`'s `next` names in `see`. Returns { ok:true, topics: [{ topic, text, signature? }] }, each once, in the order named, its text the spec's; `signature` (openings, furniture, stair, void, level) lists its clauses, codes and one error corrected. Each is also the `archlang://reference/{topic}` resource; the whole spec is `archlang://spec`. " +
        'Example: { "topics": ["door", "furniture"] }. ' +
        `No topic, an unknown one, or more than ${MAX_TOPICS_TEXT} is \`ok:false\` with \`error_kind\` "arguments", a \`reason\` (empty, unknown or too_many), every topic in \`topics_available\`, \`unknown[].did_you_mean\` when close, and a \`hint\`. The same call returns the same result.`,
      inputSchema: {
        topics: z
          .array(z.string())
          .optional()
          .describe(
            referenceCore.REFERENCE_TOPICS
              ? `Topic names, at most ${MAX_TOPICS_TEXT}: ${referenceCore.REFERENCE_TOPICS.join(", ")}.`
              : "Topic names.",
          ),
      },
    },
    guarded(async ({ topics }) => {
      const lookup = referenceCore.lookupReference;
      if (lookup === undefined) return failed("environment", { error: REFERENCE_NEEDS_NEWER_CORE });
      if (opts.spec === undefined)
        return failed("environment", { error: "this server was started without the spec text" });
      const found = lookup(opts.spec, topics ?? [], WHOLE_SPEC);
      if (found.ok) return json({ ok: true, topics: found.topics });
      const { ok: _ok, ...refusal } = found;
      return failed(found.reason === "layout" ? "environment" : "arguments", refusal);
    }),
  );

  register(
    "link",
    {
      title: "Share link to the rendered plan",
      annotations: { ...TOOL_ANNOTATIONS, title: "Share link to the rendered plan" },
      description:
        "Share a plan in the editor (`playground`) or an iframe (`embed`). Both URLs carry the plan after `#`, never sent to a server. " +
        (opts.dxfOrigin !== undefined ? LINK_DXF_SENTENCE : "") +
        'Above 1 MiB of UTF-8 on stdio or 64 KiB hosted: `ok:false`, E_INPUT_TOO_LARGE and no URLs (`error_kind` "arguments" on stdio, `isError` hosted). ' +
        "A plan that does not compile still gets links, and the page shows its diagnostics; `ok` says whether it compiles, and `errors` counts the errors when it does not. `bytes` is the size of the compressed plan in the URL. " +
        "Use it to show a person the plan; `compile` returns the drawing itself to you. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'Where the installed core cannot make links the result is `ok:false` with `error_kind` "environment" and `error`, and no URL. The same call returns the same result.',
      inputSchema: { source: z.string().describe("ArchLang source.") },
    },
    hashingGuarded(async ({ source }) => {
      const link = await opts.loadLinks();
      if ("error" in link) return failed("environment", { error: link.error });
      const over = inputTooLarge(source, link.SHARE_INFLATE_CAP_BYTES, "share link source");
      if (over)
        return failed("arguments", {
          argument: "source",
          error: `${over.message} bytes. Shorten the source before sharing it.`,
          diagnostics: [diagnosticToJson(source, over)],
        });
      // The download route reads no modules. Track actual reads so it never advertises
      // a file that needs a Playground library, without compiling the plan twice.
      let imported = false;
      const compiled = compile(source, {
        noCache: true,
        world: {
          read(path) {
            const payload = playground.read(path);
            if (payload === null) return null;
            imported = true;
            return link.decodePlanHash(payload);
          },
        },
      });
      const result = link.linkResult(source, compiled.diagnostics);
      if (imported)
        return json({
          ...result,
          warning:
            "This plan imports a Playground library. The hosted /svg/ and /dxf/ URLs cannot load it. Open the playground or embed link instead.",
        });
      if (opts.dxfOrigin === undefined || !result.ok || !compiled.scene) return json(result);
      return json({ ...result, dxf: dxfDownload(opts.dxfOrigin, result.embed, compiled.pages) });
    }),
  );
  register(
    "impact",
    {
      title: "What an edit changes, before you keep it",
      annotations: { ...TOOL_ANNOTATIONS, title: "What an edit changes, before you keep it" },
      description:
        "Preview changes to top-level `let`s, moved or resized elements and `why` (the chain to the edited value), what held despite changed dependencies, and diagnostics broken or healed. Each changed room gives `area_m2` { before, after, delta } (omit `before` for additions, `after` for removals) and `net_area_m2` if computable on each relevant side. `totals` gives floor area and net area if known. These are the lowest storey's; `other_storeys` has the others'. `coverage` lists storeys compared and skips (`not_read`). Give exactly one of `against` (the old plan, with `source` as the new plan) or `set` (`NAME=value` for one top-level `let` in `source`). `lock` checks written ids on the lowest storey only. `lock.ok` is false for changes to locked elements (`violations`) or ids it cannot check (`refused`). `lock.lowest_only` lists checked ids also on higher storeys, where a change leaves `lock.ok` true. Returns the CLI's `impact --json`: { ok, set?, lets, changed, held, contacts_truncated?, contacts_omitted?, unknown?, diagnostics: { broke, healed, unchanged_count, unchanged_errors? }, keeps?, lock?, totals?, roofs?, roof_windows?, roofs_omitted?, other_storeys?, net_areas? (rooms not in `changed` whose net area changed with their walls), coverage, summary }. " +
        "Use it before keeping an edit, with `lock` on what must stay; `describe` gives one plan's facts, and `validate` gates the result. " +
        'Example: { "source": "plan \\"Room\\" {\\n  let W = 4000\\n  room id=r1 at (0,0) size W x 3000 label \\"Room\\"\\n}", "set": "W=4500", "lock": ["r1"] }. ' +
        '`ok` requires both plans to resolve and any lock to pass. Lock failure alone has no `error_kind`. No change gives empty lists. A side that does not parse is `ok:false` with `error_kind` "source", `argument` naming which of `source` and `against` it is, and its errors in `diagnostics`. A side that parses but does not resolve is `ok:false` with `error_kind` "source", the report (`diagnostics` then holds errors only: no warning is compared), and `unresolved`: each such side as { argument, diagnostics } with its errors on the text of that argument. A `set` value that breaks a plan which resolves without it is `error_kind` "arguments", with `unresolved` [{ argument: "set", diagnostics }] whose errors carry no span (the edited text is not returned). With `set`, every `after` span (`lock.violations[].after`) indexes into that edited text, not `source`. No files are read, so a plan with `import` does not resolve (`E_IMPORT_NOT_FOUND`). Neither or both of `against` and `set`, a malformed `set`, a `set` name that is not one top-level `let` or a value that is not a number (`E_SET_OVERRIDE`), and an empty `lock` are `ok:false` with `error_kind` "arguments" and `error`. The same call returns the same result: change the plan or the call first.',
      inputSchema: {
        source: z.string().describe("ArchLang source: the plan after the edit, or the plan `set` edits."),
        against: z.string().optional().describe("ArchLang source of the plan before the edit. Give this OR `set`."),
        set: z
          .string()
          .optional()
          .describe(
            "`NAME=value`: compare `source` with itself after one top-level `let` is set to a number (e.g. `W=4500`, `W=4.5m`). Give this OR `against`.",
          ),
        lock: z
          .array(z.string())
          .optional()
          .describe('Ids that must not change between the two sides (e.g. ["entry", "w1"]).'),
      },
    },
    hashingGuarded(async ({ source, against, set, lock }) => {
      // As the CLI's `impact`: exactly one of `--against` and `--set`, a well-formed `NAME=value`, and a
      // lock that names at least one id.
      if ((against === undefined) === (set === undefined))
        return failedCompact("arguments", {
          error: "impact needs exactly one of `against` and `set`",
          diagnostics: [],
        });
      let setName = "";
      let setValue = "";
      if (set !== undefined) {
        const eq = set.indexOf("=");
        setName = eq > 0 ? set.slice(0, eq).trim() : "";
        setValue = eq > 0 ? set.slice(eq + 1).trim() : "";
        if (setName === "" || setValue === "")
          return failedCompact("arguments", {
            error: `set takes NAME=value (e.g. W=4500), got "${echoName(set)}"`,
            diagnostics: [],
          });
      }
      // As the CLI's `--lock a,b` reads its list: trimmed, empty entries dropped, each id once.
      const locked =
        lock !== undefined ? [...new Set(lock.map((id) => id.trim()))].filter((id) => id !== "") : undefined;
      if (locked && locked.length === 0)
        return failedCompact("arguments", { error: 'lock names no id (e.g. ["entry", "w1"])', diagnostics: [] });
      let before = source;
      let after = source;
      let setField: { name: string; before: string; after: string } | undefined;
      if (set !== undefined) {
        const o = applyLetOverride(source, setName, setValue);
        if (!o.ok) {
          // A refused override is the call's fault; anything else it returns is `source`'s parse errors.
          const refused = o.diagnostics.some((d) => d.code === "E_SET_OVERRIDE");
          const diagnostics = toJson(source, o.diagnostics);
          return refused
            ? failedCompact("arguments", { error: o.diagnostics[0]!.message, diagnostics })
            : failedCompact("source", { argument: "source", diagnostics });
        }
        after = o.source;
        setField = { name: o.name, before: o.before, after: o.after };
      } else before = against!;
      // A side that does not parse cannot be compared: its parse errors, as the CLI reports them, named
      // by the argument they index into. (Resolve errors stay in the report's `diagnostics.broke`.)
      for (const [argument, side] of [
        ["against", before],
        ["source", after],
      ] as const) {
        if (argument === "against" && against === undefined) continue;
        const errors = parseErrors(side);
        if (errors.length > 0) return failedCompact("source", { argument, diagnostics: toJson(side, errors) });
      }
      const report = impact(before, after, locked ? { lock: locked } : {});
      const { ok, ...rest } = report;
      const fields = { ...(setField ? { set: setField } : {}), ...rest };
      if (ok) return jsonCompact({ ok: report.lock?.ok ?? true, ...fields });
      // A side that does not resolve: its errors, with spans, named by the argument whose text they index
      // into. The report alone lists only what differs between the sides, so an error both share (an
      // `import` no side can read here, a `set` on a plan that already fails) would otherwise go unsaid.
      const errorsOf = (side: string) => resolvePlan(side).diagnostics.filter((d) => d.severity === "error");
      if (against !== undefined) {
        const unresolved = (
          [
            ["against", before],
            ["source", after],
          ] as const
        ).flatMap(([argument, side]) => {
          const errors = errorsOf(side);
          return errors.length > 0 ? [{ argument, diagnostics: toJson(side, errors) }] : [];
        });
        return failedCompact("source", { ...fields, unresolved });
      }
      // With `set`: a `source` that fails already is the plan's fault, reported on `source`'s own text.
      const own = errorsOf(source);
      if (own.length > 0)
        return failedCompact("source", {
          ...fields,
          unresolved: [{ argument: "source", diagnostics: toJson(source, own) }],
        });
      // A `source` that resolves and fails only with the value set is the call's: the edited text is not
      // returned, so its errors carry no span or fix that would point into a text the caller lacks.
      const broken = errorsOf(after).map((d) => ({ code: d.code, severity: d.severity, message: d.message }));
      return failedCompact("arguments", { ...fields, unresolved: [{ argument: "set", diagnostics: broken }] });
    }),
  );
  register(
    "edit",
    {
      title: "Change one room's width, checked",
      annotations: { ...TOOL_ANNOTATIONS, title: "Change one room's width, checked" },
      description:
        "Change one room's width by replacing one number in `source`: only a rectangle with its own `at` and `size`; a broken `keep` won't stop it: read `impact.keeps`. Widths are whole mm between wall centrelines, so a clear width is smaller by half of each side wall. If the width is a name, pass it as `via`: its `let` changes, and all that reads it can move. An edit that changes a `lock` id, or cannot check it, is refused; a room's lock covers its outline, not what is in it. " +
        "Use it for one settled width; `impact` previews other edits, `validate` gates the result. " +
        'Example: { "source": "plan \\"A\\" {\\n  room id=a at (0,0) size 3000x3000\\n}", "expected_hash": "3cbd65c3be833794eb7e9f4ead89a23dc9d0aec8893cb512f84bb83b6d6496d9", "room": "a", "set": "size.w=3200", "old": "3000" }. ' +
        "Returns { ok, source, output_hash, impact, locks, … }; nothing is written, so save `source` yourself. A refusal is `ok:false` with `error_kind` and a `reason`, no new text: on `changed-draft` read the plan again, on `parameter` pass the name it gives as `via`, and never drop a lock without asking. A plan with `import` or `level` is refused. The same call returns the same result.",
      inputSchema: {
        source: z.string().describe("ArchLang source."),
        expected_hash: z
          .string()
          .describe("The `source_hash` a tool returned for the text you chose this change from."),
        room: z.string().describe("The room's written `id=`."),
        set: z.string().describe("`size.w=` and the new width, e.g. `size.w=3200`."),
        old: z.string().describe("The width written now, e.g. `3000`."),
        via: z.string().optional().describe("The `let` the width reads."),
        lock: z.array(z.string()).optional().describe("Written ids that must not change."),
      },
    },
    hashingGuarded(
      async ({ source, expected_hash, room, set, old, via, lock }) => {
        if (!editRoom)
          return failedCompact("environment", {
            written: false,
            reason: "needs-newer-core",
            error: EDIT_NEEDS_NEWER_CORE,
          });
        const request = { room, set, old, ...(via !== undefined ? { via } : {}), ...(lock ? { lock } : {}) };
        // The caller holds a hash, not the text it names. On a match `source` is that text; on a mismatch
        // the core is handed some other text, so the refusal, its lock columns included, is the core's own.
        const matches = expected_hash.toLowerCase() === (await sha256Hex(source));
        const answer = editRoom(source, matches ? source : source === "" ? " " : "", request);
        const { ok, side, diagnostics, ...rest } = answer;
        const tooLarge = (reason: string, error: string) =>
          failedCompact("arguments", { written: false, reason, error });
        const fields = {
          ...rest,
          ...(ok ? {} : { error: editRefusal(rest.reason, { ...rest, side }) }),
          ...(!ok && rest.impact ? { impact: withoutEditedSpans(rest.impact) } : {}),
          ...(side !== undefined ? { side } : {}),
          // The edited text is not returned with a refusal, so its errors carry no span or fix that
          // would point into a text the caller lacks (as `impact` with `set`).
          ...(diagnostics
            ? {
                diagnostics:
                  side === "candidate"
                    ? diagnostics.map((d) => ({ code: d.code, severity: d.severity, message: d.message }))
                    : toJson(source, diagnostics),
              }
            : {}),
        };
        const cap = opts.argumentCapBytes;
        if (ok && cap !== undefined && new TextEncoder().encode(rest.source).byteLength > cap)
          return tooLarge("source-too-large", `the edited plan is over the ${cap}-byte limit on an argument here`);
        // Counted with the two hashes `hashingGuarded` adds, and never serialized past the cap.
        const hash = "0".repeat(64);
        const whole = {
          ok,
          ...(ok ? { output_hash: hash } : { error_kind: "arguments" }),
          ...fields,
          source_hash: hash,
        };
        if (jsonBytesOver(whole, EDIT_RESPONSE_CAP_BYTES))
          return tooLarge(
            answer.reason ?? "reply-too-large",
            `the reply is over the ${EDIT_RESPONSE_CAP_BYTES}-byte limit on an edit result: split the plan`,
          );
        if (ok) return jsonCompact({ ok, ...fields });
        return failedCompact(
          side === "parent" && EDIT_PLAN_REASONS.has(answer.reason) ? "source" : "arguments",
          fields,
        );
      },
      { written: false, reason: "source-too-large" },
    ),
  );
  register(
    "reroll",
    {
      title: "Offer loops for repeated statements",
      annotations: { ...TOOL_ANNOTATIONS, title: "Offer loops for repeated statements" },
      description:
        "Find runs of three or more consecutive statements that differ only by a constant step in their numbers (three windows 3000 mm apart, a row of equal rooms) and offer, for each, a `for` loop proven to draw the same plan, as `archlang reroll --json` does; nothing is applied. A run is skipped when its statements carry an `id=`, differ in a label or other text, or hold a comment, and a loop whose proof fails is not offered. Each suggestion is { span: { start, end }, replacement, count, loopVar, tokensBefore, tokensAfter }: replace `source` from `span.start` to `span.end` (string indices, UTF-16 code units, as JavaScript counts them) with `replacement`; `count` is how many statements it replaces and `tokensBefore`/`tokensAfter` the token counts before and after. Every span indexes the original `source`, and the list does not follow the source (the plan body's runs come before those inside component bodies): to apply several, sort them by `span.start`, highest first, and apply them in that order; each is proven on its own, so `compile` the result. " +
        "Use it to shorten a plan once it compiles; `fix` applies diagnostic fixes, and `compile` confirms the edited plan. " +
        'Example: { "source": "plan \\"Row\\" {\\n  room at (0,0) size 3000x3000\\n  room at (3000,0) size 3000x3000\\n  room at (6000,0) size 3000x3000\\n}" }. ' +
        'Returns { ok, complete, suggestions }. `complete:false` means the step budget (a count of evaluation steps, never a time) ran out before every candidate was tried: `suggestions` holds those proven before it did, and they stand, but the rest were never tried (the plan body is tried first, so runs inside component bodies are the first left untried), so an empty list then does not mean nothing can be rolled. With `complete:true`, `ok:true` and an empty list mean no run this tool can prove equivalent. A plan with error diagnostics is `ok:false` with `error_kind` "source", `complete`, an empty `suggestions` and its errors in `diagnostics`, never an empty all-clear, as `archlang reroll --json` answers: nothing is offered against a broken plan. Nothing here reads files, so a plan that uses `import` does not compile (`E_IMPORT_NOT_FOUND`). A core without `rerollChecked` answers `ok:false` with `error_kind` "environment". The same call returns the same result.',
      inputSchema: { source: z.string().describe("ArchLang source.") },
    },
    hashingGuarded(async ({ source }) => {
      if (!rerollCheckedFn) return failed("environment", { error: REROLL_NEEDS_NEWER_CORE, suggestions: [] });
      // One compile, under compile's own budgets (the proofs run within the reroll budget): a plan with
      // any error diagnostic comes back with them, and nothing is offered against it; say why, as data.
      const checked: { suggestions: RerollSuggestion[]; complete: boolean; diagnostics?: Diagnostic[] } =
        rerollCheckedFn(source);
      if (checked.diagnostics?.length)
        return failed("source", {
          complete: checked.complete,
          suggestions: [],
          diagnostics: toJson(source, checked.diagnostics),
        });
      return json({ ok: true, complete: checked.complete, suggestions: checked.suggestions });
    }),
  );
  register(
    "fmt",
    {
      title: "Format a plan canonically",
      annotations: { ...TOOL_ANNOTATIONS, title: "Format a plan canonically" },
      description:
        "Format like `fmt --json` (width 80, comments and number spellings kept). Returns `formatted`, `changed` and `output_hash` (SHA-256). " +
        "Use it to tidy a plan before you keep it. Use `repair`, `fix` or `finish` to change its content. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'Over 4 MiB of UTF-8 on stdio or 64 KiB hosted: `ok:false`, E_INPUT_TOO_LARGE, no `parsed` or `formatted` (`error_kind` "arguments" on stdio, `isError` hosted). ' +
        'On formatter refusal, `ok` and `parsed` are false, `error_kind` is "source", `formatted` holds the unchanged input and `diagnostics` explains why. The `refusal` field is "parse" for invalid input or "readback" when formatting would change how the plan is read. Older compilers may omit this field.',
      inputSchema: { source: z.string().describe("ArchLang source.") },
    },
    hashingGuarded(async ({ source }) => {
      const formatChecked = formatCheckedSource;
      if (!formatChecked) return failed("environment", { error: PARSE_NEEDS_NEWER_CORE, diagnostics: [] });
      const result = formatChecked(source, { preserveLineEndings: true });
      const { formatted, parsed, diagnostics } = result;
      const body = {
        parsed,
        changed: formatted !== source,
        formatted,
        output_hash: await sha256Hex(formatted),
        // Older cores can report diagnostics without a refusal reason.
        ...(!parsed && "refusal" in result ? { refusal: result.refusal } : {}),
        ...(parsed ? {} : { diagnostics: toJson(source, diagnostics) }),
      };
      return parsed ? json({ ok: true, ...body }) : failed("source", body);
    }),
  );
  register(
    "ast",
    {
      title: "The plan's syntax tree",
      annotations: { ...TOOL_ANNOTATIONS, title: "The plan's syntax tree" },
      description:
        'Parse `source` without resolving or drawing it and return its syntax tree as JSON, every node with its `span`. Scripting (`for`, `if`, `let`, components) appears as the statements written, unexpanded. Returns the same JSON as the CLI\'s `ast --json`: { ok, ast?, diagnostics }. The parser recovers, so `ast` is present on a source with errors too, with the errors in `diagnostics`. A tree over 4 MiB of JSON is refused (`ok:false`, `error_kind` "source", no `ast`), a limit the CLI does not have. ' +
        "Use it to locate what a statement is and where it sits; `describe` gives the resolved plan's facts. " +
        'Example: { "source": "plan \\"Room\\" { room at (0,0) size 4000x3000 label \\"Room\\" }" }. ' +
        'A source with parse errors is `ok:false` with `error_kind` "source". The same call returns the same result, so edit the plan before calling again.',
      inputSchema: { source: z.string().describe("ArchLang source.") },
    },
    hashingGuarded(async ({ source }) => {
      const parse = parseSource;
      if (!parse) return failed("environment", { error: PARSE_NEEDS_NEWER_CORE, diagnostics: [] });
      const { plan, diagnostics } = parse(source);
      const fields = {
        ...(plan ? { ast: astToJson(plan as Parameters<typeof astToJson>[0]) } : {}),
        diagnostics: toJson(source, diagnostics),
      };
      // The tree is compact JSON, and its bytes are counted here: a source at the input cap can nest deep
      // enough that its tree is far larger than itself. The count stops past the cap, never serializing
      // an over-cap tree, so the refusal cannot say by how much.
      if (fields.ast !== undefined && jsonBytesOver(fields.ast, AST_RESPONSE_CAP_BYTES))
        return failed(
          "source",
          {
            error: `the syntax tree is over the ${AST_RESPONSE_CAP_BYTES}-byte limit on an ast result: split the plan`,
            diagnostics: fields.diagnostics,
          },
          true,
        );
      return errorCount(diagnostics) > 0 ? failed("source", fields, true) : jsonCompact({ ok: true, ...fields });
    }),
  );
}
