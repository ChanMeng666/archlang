/**
 * CLI capability manifest — the whole `archlang` API surface as one structured
 * document, so an AI agent can discover commands, flags, formats, elements, lint
 * profiles, error codes, and fixture categories in a single `archlang manifest --json`
 * call instead of parsing `--help`/`SKILL.md` prose.
 *
 * Pure: it assembles values that already exist as exports (`KEYWORDS`,
 * `ERROR_CODES`, `LINT_PROFILES`, `FIXTURE_CATEGORIES`) — there is **no new source
 * of truth** here except the command/flag table, which a drift test
 * (`test/cli-manifest.test.ts`) keeps in sync with the CLI's command dispatch.
 *
 * It is the CLI contract; a new output format is a row in `EXPORT_FORMATS` plus a `case` in
 * `serialize()` (`src/cli/serialize.ts`), which `tsc` demands.
 */

import { PNG_PREVIEW_WIDTH } from "./backends/png-defaults.js";
import { CONTEXT_BUNDLE_KB } from "./context-size.js";
import { CONTEXT_LEVELS, STARTER_MAX_UNITS } from "./context-levels.js";
import { MAX_REFERENCE_TOPICS } from "./spec-slice.js";
import { SPEC_SECTION_TOPICS } from "./spec-topics.js";
import { KEYWORDS } from "./grammar/tokens.js";
import { THEMES } from "./theme.js";

// The command name lives in a leaf module so diagnostics can name it without importing this
// file (which imports `lint.ts`); re-exported here for every existing importer.
import { CLI_NAME } from "./command-name.js";
import { pure } from "./pure.js";
export { CLI_NAME };

/**
 * The export formats the CLI can emit — the single source for `-f` validation
 * (cli.ts `parseFormat`), the capability manifest, and the CLI serializer
 * dispatch. Adding a format = one row here + one serializer line in cli.ts.
 * `json` is the one row that is not a drawing: it writes the Plan JSON (`planToJson`,
 * one document per storey) that `compile --from-json` reads back.
 * Deliberately NOT a public registry seam like elements/themes/hatches: formats
 * drag optional native deps and CLI flags with them, which a registry cannot
 * abstract cleanly (see AGENTS.md).
 */
export const EXPORT_FORMATS = [
  { id: "svg", zeroDep: true },
  { id: "dxf", zeroDep: true },
  { id: "txt", zeroDep: true },
  { id: "json", zeroDep: true },
  { id: "pdf", zeroDep: false, optionalDep: "pdfkit" },
  { id: "png", zeroDep: false, optionalDep: "@resvg/resvg-js" },
] as const;

/** A format id the CLI accepts for `-f`. */
export type ExportFormat = (typeof EXPORT_FORMATS)[number]["id"];
import { ERROR_CODES, ERROR_CATALOG } from "./error-catalog.js";
import { LINT_PROFILE_NAMES, LINT_PROFILES, DEFAULT_RULESET } from "./lint.js";
import { TASTE_PROFILE_NAMES } from "./taste/index.js";
import { AUTHORING_STAGES } from "./stages.js";
import { FIXTURE_CATEGORIES } from "./elements/fixtures-glyphs.js";
import { DESCRIBE_FACTS, MAX_WASTE_PCT } from "./describe.js";
import { FINISH_STAGE_ORDER, FINISH_STAGES, FINISH_STAGES_AVAILABLE } from "./finish.js";
import { DOOR_HEAD, MAX_HEIGHT, STOREY_HEIGHT, WINDOW_HEAD, WINDOW_SILL } from "./datum.js";
import { CASED_OPENING_HEAD } from "./datum-heads.js";

export interface ManifestFlag {
  flag: string;
  alias?: string;
  /** Placeholder for a flag that takes a value (e.g. `<file>`), else omitted. */
  arg?: string;
  description: string;
}

/**
 * A copy-pasteable invocation. `cmd` always starts with `archlang ` and its verb is the
 * command's `name` or one of its `aliases` (a test enforces both); `note` says what
 * the call does. Agent-oriented on purpose: prefer `--json`, stdin `-`, and `-o -`.
 */
export interface ManifestExample {
  cmd: string;
  note: string;
}

export interface ManifestCommand {
  name: string;
  aliases?: string[];
  summary: string;
  /**
   * EXACTLY the flags this command honors — the CLI's flag parser rejects anything
   * else, so a flag a `cmd*` function reads must be listed here or it stops working.
   * Global flags (`--json`/`--quiet`) are repeated per command when the command
   * actually honors them (`manifest`/`spec`/`context`/`explain` ignore `--quiet`).
   */
  flags: ManifestFlag[];
  /** Accepted input (e.g. `<file.arch|->`), or `none`. */
  input: string;
  /** Where output goes (stdout, a file, etc.). */
  output: string;
  /** At least one worked invocation (see {@link ManifestExample}). */
  examples: readonly ManifestExample[];
}

export interface Manifest {
  name: "arch";
  /**
   * The command to type, `archlang`. `name` stays `"arch"` for existing readers, but a command
   * built from it runs coreutils on Linux, macOS and Git Bash; build commands from `invoke`.
   */
  invoke: typeof CLI_NAME;
  version: string;
  description: string;
  exitCodes: Record<string, string>;
  globalFlags: ManifestFlag[];
  commands: ManifestCommand[];
  formats: Array<{ id: string; zeroDep: boolean; optionalDep?: string }>;
  elements: readonly string[];
  keywords: typeof KEYWORDS;
  fixtureCategories: readonly string[];
  lint: {
    profiles: readonly string[];
    defaultRuleset: typeof DEFAULT_RULESET;
    profileOverrides: Record<string, Partial<typeof DEFAULT_RULESET>>;
  };
  errorCodes: Array<{ code: string; severity: "error" | "warning" }>;
  /**
   * The vertical datum's DEFAULTS in millimetres, so a consumer reads them once
   * from the compiler rather than hard-coding six numbers that would then drift.
   *
   * They are here, in the manifest, rather than in `describe()` for a reason worth
   * keeping: `describe()` reports what a PLAN is, and a default is a property of the
   * LANGUAGE. A summary can omit heights or include defaults alongside a ground level.
   */
  datum: {
    /** Floor-to-floor height of a storey when the plan declares none. */
    storeyHeight: number;
    /** Head height of a door leaf when the statement declares none. */
    doorHead: number;
    /** Sill height of a window when the statement declares none. */
    windowSill: number;
    /** Head height of a window when the statement declares none. */
    windowHead: number;
    /** Head height of a cased opening in a default-height storey — the RULE is "as tall
     *  as the host wall", and this is what that evaluates to when the wall is default. */
    casedOpeningHead: number;
    /** The largest height any clause may name; anything above is `E_HEIGHT_RANGE`. */
    maxHeight: number;
  };
}

const JSON_FLAG: ManifestFlag = { flag: "--json", description: "structured result on stdout, messages on stderr" };
const PREVIEW_JSON_FLAG: ManifestFlag = {
  ...JSON_FLAG,
  description: `${JSON_FLAG.description}. Previews report \`lossless: false\` if decoding replaced invalid UTF-8`,
};
const STREAM_WARNING = "Invalid UTF-8 produces a warning on stderr when streaming source to stdout";
const QUIET_FLAG: ManifestFlag = { flag: "--quiet", alias: "-q", description: "suppress human messages on stderr" };
/**
 * The write-back revision guard every command that rewrites a `.arch` file takes
 * (`src/cli/source-hash.ts`). Its `--json` result reports `source_hash` (and `written_hash` after
 * a write) with or without the flag, so the value to pass comes from the
 * previous call. `md` reports it only with `--in-place`, and a command without this flag reports none.
 */
const EXPECTED_HASH_FLAG: ManifestFlag = {
  flag: "--expected-hash",
  arg: "<sha256>",
  description:
    "refuse with E_STALE_SOURCE (exit 4) unless the input file's bytes hash to this SHA-256 (`source_hash` in this command's --json result; `md` gives it with --in-place). Checked after usage validation (also with --dry-run and -o) and again just before writing. This narrows the race window without locking the file",
};
/**
 * The import root (EH-D7): the CLI's file-system World reads an `import` only from under this
 * directory. Every command that compiles a file with its imports declares it; it is applied once
 * for the process (`setImportRoot`, `src/cli/io.ts`), so the commands share one behaviour.
 */
const IMPORT_ROOT_FLAG: ManifestFlag = {
  flag: "--import-root",
  arg: "<dir>",
  description:
    "read `import`ed .arch files up to 1 MiB under this directory (default: working directory) or the entry directory (working directory for stdin). Paths outside both roots, other extensions and larger files are refused",
};
/**
 * `-o/--out` is deliberately overloaded across commands (kept for backward compat):
 * a FILE for compile/watch/preview/md/repair/fix/new, a DIRECTORY for batch. Each
 * command therefore declares its own `--out` with its real semantics rather than
 * sharing one vague description.
 */
const OUT_FLAG: ManifestFlag = {
  flag: "--out",
  alias: "-o",
  arg: "<file|->",
  description:
    "output file, or '-' for stdout; a missing directory is created (default: the input path with the format's extension)",
};
const FMT_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--format",
  alias: "-f",
  arg: `<${EXPORT_FORMATS.map((f) => f.id).join("|")}>`,
  description: "output format (default: the -o extension, else svg); json writes the Plan JSON that --from-json reads",
}));
const SCALE_FLAG: ManifestFlag = {
  flag: "--scale",
  alias: "-s",
  arg: "<n>",
  description: "raster scale for the PNG backend (ignored by the non-raster formats)",
};
const COLS_FLAG: ManifestFlag = {
  flag: "--cols",
  arg: "<n>",
  description: "text renderer (-f txt / preview --ascii) grid width in characters (default 80)",
};
const CHARSET_FLAG: ManifestFlag = {
  flag: "--charset",
  arg: "<unicode|ascii>",
  description: "text renderer glyph set (default unicode)",
};
const WIDTH_FLAG: ManifestFlag = {
  flag: "--width",
  alias: "-w",
  arg: "<px>",
  description: "page width hint in pixels",
};
const OVERLAY_FLAG: ManifestFlag = {
  flag: "--overlay",
  arg: "<circulation|headroom|woflv>[,…]",
  description:
    "draw opt-in overlays, as a comma list or the flag repeated: circulation walks + bottleneck markers, headroom (the 1.00/2.00 m clear-height lines under a roof lining, layer A-CLNG-HGHT, and the ridge of a gable roof, lining or not, layer A-ROOF), woflv (the WoFlV AREAS table of describe --facts woflv, layer A-AREA-WOFL); an unknown name is a usage error; default output is unchanged",
};
const ERROR_SVG_FLAG: ManifestFlag = {
  flag: "--error-svg",
  description:
    "on a broken plan, still emit a self-describing error-card image listing the diagnostics (exit code stays 2)",
};
/**
 * `compile` and `watch` declare the same flag with one clause the others do not need.
 *
 * The card is an artifact like any other, so it follows `compile`'s one file rule: it is
 * written when something names a file, and `--json` with no `-o` names none. The bytes
 * are NOT smuggled into the payload instead — the `--json` envelope reports facts about
 * a render (`ok`, `bytes`, `diagnostics`, `summary`) and has never carried content, and
 * making the broken-plan case the sole exception would trade one surprise for a worse
 * one: an unbounded, error-only key in a deliberately bounded envelope. So the flag does
 * nothing visible in that one combination, and says so here rather than surprising a
 * reader. `-o <file>` (or `-o -` without `--json`) gets the image, as it always did.
 *
 * `preview` and `md` keep the plain description: neither changed, and for them the
 * sentence would be false.
 */
const ERROR_SVG_FLAG_COMPILE: ManifestFlag = {
  flag: "--error-svg",
  description:
    "on a broken plan, still emit a self-describing error-card image listing the diagnostics (exit code stays 2); it is an output like any other, so with --json and no -o nothing is written and the card is not in the payload — pass -o <file> to get the image",
};
const ACCESSIBLE_FLAG: ManifestFlag = {
  flag: "--accessible",
  description:
    'SVG only: emit <title>/<desc>/role/aria accessibility metadata into the SVG (the <desc> is the describe() caption with each element id said in words, such as "the door to Hall"); default output is unchanged',
};
const ACC_ID_PREFIX_FLAG: ManifestFlag = {
  flag: "--acc-id-prefix",
  arg: "<prefix>",
  description:
    "with --accessible, prefix the <title>, <desc> and hatch knock-out mask ids (default arch, giving arch-title/arch-desc). Separate storey pages reuse the prefix. Only the first 64 ASCII letters, digits, _ and - are kept. An empty result becomes arch. Give each inline drawing a prefix that stays distinct after cleaning. Ignored without --accessible.",
};
/**
 * `CompileOptions.annotate` on the CLI (backlog A.7). The text renderer already compiles with it
 * (`renderArtifact`), so for `-f txt` the flag reaches an option that is on anyway and the output
 * cannot move.
 */
const ANNOTATE_FLAG: ManifestFlag = {
  flag: "--annotate",
  description:
    'stamp each drawn SVG element with its source span (UTF-16 code units) and identity (data-span, data-arch-id/-kind/-label, data-arch-primary on its primary shape). With --accessible, each primary shape becomes a named control (role=button, tabindex=-1, aria-label) and drawn labels are hidden from assistive tech. The room button reads the clear dimensions printed by dims auto rooms clear. Automatic chains read each length ("Dimension 3400 millimetres") without naming its span. Refused with -f pdf, png, dxf or json and with --view. Default output is unchanged. The -f txt format already compiles this way.',
};
const FROM_JSON_FLAG: ManifestFlag = {
  flag: "--from-json",
  description: "read the input as Plan JSON (RPLAN shape) instead of .arch, convert it, then compile",
};
const GRAPH_FLAG: ManifestFlag = {
  flag: "--graph",
  arg: "<graph.json>",
  description:
    "also check which rooms the plan joins, by a door or a cased opening or, between storeys, a stair or lift, against an intended graph (bare dict or {input_graph:{…}}); write L1/hall for a repeated id. A mismatch, a shared label or a connection back to the same room fails the check (exit 2). Use an id from graph.ambiguous_rooms[].write or remove the self-connection listed in graph.self_connections",
};
const AT_FLAG: ManifestFlag = {
  flag: "--at",
  arg: "<offset>",
  description: "source offset to list completions at, in UTF-16 units, not bytes (required)",
};
const INTENT_FLAG: ManifestFlag = {
  flag: "--intent",
  arg: "<intent.json>",
  description:
    "gate the plan against a brief's intent JSON; a failing gating assertion (room count/existence/area/dimensions, total or gross area, fixture counts, windows, or one of these that cannot be measured) → exit 2. Adjacency/reachability score but never gate. Composes with --graph.",
};
const FEEDBACK_FLAG: ManifestFlag = {
  flag: "--feedback",
  description: "with --intent, append a deterministic per-violation correction prompt (advisory data, never applied)",
};
const BRIEF_FLAG: ManifestFlag = {
  flag: "--brief",
  arg: "<intent.json>",
  description: "the intent JSON to measure satisfaction against (this or --taste)",
};
const TASTE_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--taste",
  arg: `<${TASTE_PROFILE_NAMES.join("|")}>`,
  description:
    "score taste instead (ADR 0032): sourced criteria in [0,1], capped at 0.5 while a validity lint warning stands; never gates (not with --brief)",
}));

/**
 * `--level <n>` — the multi-storey selector. A plan with `level` blocks compiles to
 * ONE FILE PER STOREY (`<stem>.L<level>.<ext>`); this narrows the call to a single storey,
 * which is also the only way to stream a multi-storey plan to stdout (`-o -`).
 */
const LEVEL_FLAG: ManifestFlag = {
  flag: "--level",
  arg: "<n>",
  description:
    "render only this storey of a multi-storey plan (level blocks) to the plain -o target, instead of one <stem>.L<level>.<ext> file per level; {level} in -o names each storey's file (no `level` blocks: exit 3)",
};

/**
 * `--combine-levels` (RM9.346), on `compile` and `preview`: the two commands that draw a plan to look
 * at. `output` is what the command writes: `preview` draws a PNG only. `refused` ends the sentence that names what it is refused with (`refuseCombineLevels`,
 * `src/cli/io.ts`); 24 is `COMBINE_MAX_LEVELS` (`src/cli/combine-levels.ts`), held by its test.
 */
const combineLevelsFlag = (output: string, refused: string): ManifestFlag => ({
  flag: "--combine-levels",
  description: `draw every storey of a multi-storey plan in ${output}, each under its title at one scale (at most 24 storeys): a preview, not a sheet. A plan with no \`level\` blocks is drawn as without the flag; not with ${refused}`,
});

const INSTALL_FLAG: ManifestFlag = {
  flag: "--install",
  description: "auto-install the optional dep for the chosen format if missing (PNG/PDF)",
};

/**
 * The narrowing flags — bounded, high-signal output. On a large plan an agent
 * used to have to pull EVERY room / diagnostic into its context and filter client-side;
 * these do it at the source. `--code`/`--severity` are DISPLAY filters only: the exit
 * code and `ok` are always computed from the unfiltered diagnostic set, so narrowing
 * what you read can never change what gates (see `report` in cli/commands-analyze.ts).
 */
const ROOM_FLAG: ManifestFlag = {
  flag: "--room",
  arg: "<id[,id…]>",
  description:
    "keep only these rooms; doors/windows/openings/furniture narrow to the ones touching them (plan-level facts — bbox, totals, caption — stay whole-plan)",
};
/**
 * `--zone <path[,path…]>` — read one wing/department of a zoned plan. A DISPLAY
 * filter over the rooms the zone DECLARES (nested zones roll up), so it narrows exactly
 * what `--room` would with that zone's member list typed out by hand.
 */
const ZONE_FLAG: ManifestFlag = {
  flag: "--zone",
  arg: "<path[,path…]>",
  description:
    "keep only the rooms declared in these `zone` blocks (nested zones roll up; paths are dotted, e.g. west.galleries) — a DISPLAY filter: `ok` and the exit code still weigh the whole plan",
};
/**
 * `--facts <fact[,fact…]>` — opt-in DERIVED facts `describe()` computes only on request, so
 * the default payload stays byte-identical. The names are `DESCRIBE_FACTS`, never retyped.
 */
const FACTS_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--facts",
  arg: `<${DESCRIBE_FACTS.join("|")}[,…]>`,
  description:
    "also compute these opt-in facts: `symmetry` (the plan's symmetry group per layer — shell, rooms, full — and its repeated rooms), `syntax` (space-syntax depth, mean depth, RA, integration and control on the access graph), `depends` (per element, the ids it derives from and the `let`/parameter names it reads) and `clearances` (what each clearance rule measured, per storey under the default ruleset: a WC's sides, a tall unit's and a hob's cover of a window, a hob's nearest tall unit, a doorway's clear width and approach, a stair's run and landings; and the front clearance the catalogue lists for each piece of furniture, and which pieces it marks as lying under others or hanging) and `quantities` (per storey, geometry only: wall length per category on the centreline and on the faces, room perimeters on the centreline and net, the net floor area, door and window counts by kind and width, wall face areas when the plan authors heights) and `stairs` (per storey, each stair's drawn treads and risers per flight, the risers across each landing and a winder's going on the walking line, the riser on the storey height when the plan authors heights, and in `under_roof` the clear height at the head and along the footprint of a stair that arrives under a sloped roof, or `clear_height_omitted` if the slab above prevents measurement) and `headroom` (per storey, each room's floor between finished faces under a declared roof lining by clear height — from 2 m, 1–2 m, under 1 m — the lines between those bands and any floor no lining covers, or why the room is not measured) and `woflv` (per storey, the same bands per room and the area WoFlV §4 counts of them — from 2 m in full, 1–2 m half — with column totals, withheld with the reason where the room's use, a deduction or its coverage is not known) and `walls` (per storey, every wall as drawn, one row a wall in the order of `heights.walls[]`: its centreline points, thickness, category and status, and on a piece `walls from rooms` derived, the `derived_walls[]` name it is a piece of and its ring or its two rooms; a run `open between` voids over its whole clear span is a row too, marked `open.whole`, though no wall is built there; an empty list on a storey with no wall) and `provenance` (per storey and element, how its position was written: at written numbers, computed from names or room edges, relative to another element, or derived; the loop, component and placed instance around it; and each room written at numbers that stands exactly where a relation would put it, with the clause to write) and `egress` (for the whole building, rooms point into `nodes` for compulsory crossings and `steps` for the shortest route and any pair that shares no door, opening or flight; a balcony, a roof deck or an enclosed courtyard is not the outside, a lift is not walked, nothing inside a room is read, and nothing is measured against a code); absent by default",
}));
/** `--waste <pct>`: a parameter the author passes, never a default (preview-and-remodel D9). */
const WASTE_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--waste",
  arg: "<pct>",
  description: `with the \`quantities\` fact, also report \`floor_area_with_waste_m2\` = the net floor area × (1 + pct/100), pct from 0 to ${MAX_WASTE_PCT}; absent unless given`,
}));
const SELECT_FLAG: ManifestFlag = {
  flag: "--select",
  arg: "<key[,key…]>",
  description:
    "emit only these top-level keys of the --json object (rooms, doors, totals, access, circulation, freedom, …); the ok/plan/units/diagnostics envelope is always kept",
};
const CODE_FLAG: ManifestFlag = {
  flag: "--code",
  arg: "<CODE[,CODE…]>",
  description:
    "show only diagnostics with these codes — a DISPLAY filter: the exit code and `ok` still come from the unfiltered set",
};
const SEVERITY_FLAG: ManifestFlag = {
  flag: "--severity",
  arg: "<error|warning>",
  description: "show only diagnostics of this severity — a DISPLAY filter, like --code (never changes the exit code)",
};
const SECTION_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--section",
  arg: "<spec|workflow|cli|errors>",
  description: `print only one section of the bundle instead of all ${CONTEXT_BUNDLE_KB.total} KB of it (spec = the language, ${CONTEXT_BUNDLE_KB.spec} KB; workflow = the agent loop, ${CONTEXT_BUNDLE_KB.workflow} KB; cli = every command, ${CONTEXT_BUNDLE_KB.cli} KB; errors = the diagnostic catalog, ${CONTEXT_BUNDLE_KB.errors} KB)`,
}));

const CONTEXT_LEVEL_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--level",
  arg: `<${CONTEXT_LEVELS.join("|")}>`,
  description: `starter = one screen (at most ${STARTER_MAX_UNITS} characters) for a small model: the lead example, the statements a plan needs, the loop and five errors with their fixes; full = the whole ${CONTEXT_BUNDLE_KB.total} KB bundle (default, unchanged)`,
}));

/** `context --for <topic,…>` (AF43): parts of the spec by topic, named from the generated topic table. */
const CONTEXT_FOR_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--for",
  arg: "<topic,…>",
  description: `print up to ${MAX_REFERENCE_TOPICS} comma-separated spec topics by section (${SPEC_SECTION_TOPICS.map(([t]) => t).join(", ")}) or element keyword (door, furniture, …). Openings, furniture, stairs and storeys include typed signatures. For rules,start alone, plain text adds a final score --taste tip. JSON omits it. Unknown names list all topics and suggest close matches.`,
}));

/**
 * `--view <iso|axon>` — DEPRECATED (removed in 2.0, ADR 0021): render an ILLUSTRATIVE axonometric instead of the plan.
 *
 * On `compile` and `preview` only, and deliberately not on `watch` or `batch`: this is a
 * picture to look at once, not a drawing to iterate on. It is not an export FORMAT — every
 * raster and vector format still applies. Four combinations are refused with exit 3 rather
 * than silently ignored, and `resolveView` (`src/cli/io.ts`) states why each one is: an
 * unknown value, `-f txt`/`--ascii`, `--level` and `--overlay`.
 */
const VIEW_FLAG: ManifestFlag = {
  flag: "--view",
  arg: "<iso|axon>",
  description:
    "DEPRECATED (removed in 2.0; ArchLang draws plans) — render an illustrative axonometric of the building instead of the plan (iso = true isometric, axon = the 30/60 plan oblique) — a picture, never a measured drawing: no scale, no title block, no dimensions, and `describe`/`lint` are unaffected",
};

/**
 * `--theme <name>`: a named colour theme as `CompileOptions.theme` (`resolveTheme`, `src/cli/io.ts`).
 * The names are the keys of `THEMES`, read here, so a theme added there shows in `--help` with no
 * edit. The option wins over the source's `theme` directive key by key (`planTheme`,
 * `src/scene-build.ts`); a key the named theme does not set keeps the source's value.
 */
const THEME_FLAG: ManifestFlag = /* @__PURE__ */ pure(() => ({
  flag: "--theme",
  arg: `<${Object.keys(THEMES).join("|")}>`,
  description:
    "draw with this named colour theme instead of the plan's own: it wins over the source's `theme` statement, `theme from`, `style` blocks and a single `furniture` colour (which `rendered` replaces with its material tints) for every key it sets, and a key it leaves unset (a `lineWeight`, a `font`) keeps the source's value; default: the plan's theme, else the built-in one. Refused (exit 3) with -f json, -f txt and -f dxf, which carry no theme colours",
}));

/**
 * Render flags shared by `compile` and `watch`, which re-enters `cmdCompile` on every save.
 * `--view` stays in {@link COMPILE_ONLY_FLAGS}: a watcher re-renders the plan being edited,
 * while an axonometric is a separate illustration. `--strict` gates an export; a watcher
 * keeps drawing the work in progress so the author can see and correct its warnings.
 */
const COMPILE_FLAGS: ManifestFlag[] = [
  OUT_FLAG,
  FMT_FLAG,
  LEVEL_FLAG,
  WIDTH_FLAG,
  SCALE_FLAG,
  COLS_FLAG,
  CHARSET_FLAG,
  OVERLAY_FLAG,
  THEME_FLAG,
  ERROR_SVG_FLAG_COMPILE,
  ACCESSIBLE_FLAG,
  ACC_ID_PREFIX_FLAG,
  ANNOTATE_FLAG,
  FROM_JSON_FLAG,
  INSTALL_FLAG,
  IMPORT_ROOT_FLAG,
  JSON_FLAG,
  QUIET_FLAG,
];

const HIDE_EXPECTED_FLAG: ManifestFlag = {
  flag: "--hide-expected",
  description:
    "omit warnings matched by expect and count them (--json: hidden_expected). Totals and exit status stay the same",
};
const STRICT_FLAG: ManifestFlag = {
  flag: "--strict",
  alias: "--fail-on-warning",
  description: "unexpected warnings fail too (exit 2)",
};
const COMPILE_ONLY_FLAGS: ManifestFlag[] = /* @__PURE__ */ pure(() => [
  ...COMPILE_FLAGS.map((f) => {
    if (f === ACC_ID_PREFIX_FLAG)
      return {
        ...f,
        description: `${f.description} With --accessible and --combine-levels, every id inside a storey's SVG includes both the level number and the drawing prefix.`,
      };
    if (f === JSON_FLAG)
      return {
        ...f,
        description: `${f.description}; --json=brief (with the equals sign) leaves out \`summary\`, the plan's facts`,
      };
    return f;
  }),
  combineLevelsFlag("one SVG or PNG", "--level, --view or another format"),
  VIEW_FLAG,
  {
    ...HIDE_EXPECTED_FLAG,
    description: `${HIDE_EXPECTED_FLAG.description}. Only --strict runs lint during compilation`,
  },
  {
    ...STRICT_FLAG,
    description:
      "check compile and lint warnings across the whole plan and export warnings on the storeys it renders; an unexpected warning exits 2 before writing; a plan with compile errors still writes its --error-svg card",
  },
]);

/**
 * The command table. Keys MUST cover exactly the verbs the CLI's `main()`
 * dispatch handles (the manifest drift test enforces it both ways), and each
 * command's `flags` must be EXACTLY the flags its `cmd*` function honors — the
 * two are checked against each other, and an undeclared flag is rejected at parse.
 */
const COMMANDS: ManifestCommand[] = /* @__PURE__ */ pure(() => [
  {
    name: "compile",
    summary: "render a plan to SVG/DXF/TXT/PDF/PNG, or to Plan JSON",
    flags: COMPILE_ONLY_FLAGS,
    input: "<file.arch|-> (Plan JSON with --from-json)",
    output:
      "file (or stdout with -o -) — with --json and no -o nothing is written. summary.scale_true says whether the plan has a physical sheet scale",
    examples: [
      {
        cmd: "archlang compile plan.arch -o plan.svg --json",
        note: "render to the named file; structured result on stdout",
      },
      {
        cmd: "archlang compile plan.arch -o plan.svg --json=brief",
        note: "the same without `summary`: did it compile, what was written, the diagnostics",
      },
      {
        cmd: "archlang compile plan.arch --json",
        note: "check it compiles and WRITE NOTHING (no -o names a file) — reports written:false, bytes, diagnostics, summary",
      },
      { cmd: "archlang compile plan.arch", note: "render SVG next to the input (plan.svg)" },
      {
        cmd: "archlang compile plan.arch --strict -o plan.svg",
        note: "write the drawing only if no errors or unexpected warnings remain",
      },
      { cmd: "archlang compile - -o - < plan.arch", note: "compile source from stdin straight to SVG on stdout" },
      {
        cmd: "archlang compile plan.arch -f json -o plan.json",
        note: "export the Plan JSON; `archlang compile plan.json --from-json` renders it back",
      },
      {
        cmd: "archlang compile plan.arch -f png -o plan.png --install --json",
        note: "rasterize to PNG, fetching the optional renderer if it is missing",
      },
      {
        cmd: "archlang compile house.arch -o house.svg --json",
        note: "a multi-storey plan writes one sheet per level (house.L1.svg, house.L2.svg …) and reports outputs[]",
      },
      {
        cmd: 'archlang compile house.arch -o "storey-{level}.svg"',
        note: "name each storey's file yourself: storey-1.svg, storey-2.svg …",
      },
      {
        cmd: "archlang compile house.arch --level 2 -o upper.svg",
        note: "render just the upper storey of a multi-storey plan to one file",
      },
      {
        cmd: "archlang compile house.arch --combine-levels -o house.svg",
        note: "every storey in one SVG, side by side at one scale, instead of a file per level",
      },
      {
        cmd: "archlang compile plan.arch --theme rendered -o plan.svg",
        note: "draw with the `rendered` colour theme without writing `theme rendered` into the source; the flag wins over the source's own `theme` and `style` blocks",
      },
      {
        cmd: "archlang compile house.arch --view iso -o house-iso.svg",
        note: "an illustrative isometric of the whole building (every storey in ONE drawing, so no per-level fan-out)",
      },
    ],
  },
  {
    name: "batch",
    summary: "render many .arch files in one call, concurrently",
    flags: [
      {
        flag: "--out",
        alias: "-o",
        arg: "<dir>",
        description:
          "output DIRECTORY for every rendered file, created if missing; two inputs that would write one file (same name) are refused (default: alongside each input)",
      },
      {
        ...FMT_FLAG,
        description:
          "output format (default svg regardless of the -o directory name). json writes the Plan JSON that --from-json reads",
      },
      { flag: "--jobs", alias: "-j", arg: "<n>", description: "max concurrent renders (default: CPU count)" },
      WIDTH_FLAG,
      SCALE_FLAG,
      COLS_FLAG,
      CHARSET_FLAG,
      OVERLAY_FLAG,
      THEME_FLAG,
      ERROR_SVG_FLAG,
      ACCESSIBLE_FLAG,
      ACC_ID_PREFIX_FLAG,
      ANNOTATE_FLAG,
      INSTALL_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<a.arch> <b.arch> …",
    output: "one file per input; --json gives a results[] array",
    examples: [
      {
        cmd: "archlang batch a.arch b.arch c.arch -o out/ --json",
        note: "render design variants concurrently; one result row per input",
      },
      {
        cmd: "archlang batch plans/*.arch -f dxf -j 4 --json",
        note: "export a whole directory to DXF, 4 renders at a time",
      },
    ],
  },
  {
    name: "md",
    aliases: ["markdown"],
    summary:
      "render Markdown arch fences as image links, drawing the lowest storey by default. Put level=2 on a fence to select a declared storey. A missing level, including level=1 on a plan without level blocks, is an error (exit 3)",
    flags: [
      {
        flag: "--out",
        alias: "-o",
        arg: "<out.md|->",
        description:
          "rewritten Markdown file, or '-' for stdout (default: <name>.out.md). Invalid UTF-8 returns invalid-text (exit 2) before writing Markdown or images",
      },
      { flag: "--format", alias: "-f", arg: "<svg|png>", description: "image format for the blocks (default svg)" },
      {
        flag: "--keep-source",
        description: "keep each rendered block's source after its image, folded in a <details> element",
      },
      {
        flag: "--in-place",
        description:
          "update the file itself: each block stays, folded, under its image (<name>-<n>.<ext>); a rerun changes only images whose plan changed",
      },
      EXPECTED_HASH_FLAG,
      WIDTH_FLAG,
      SCALE_FLAG,
      OVERLAY_FLAG,
      THEME_FLAG,
      ERROR_SVG_FLAG,
      ACCESSIBLE_FLAG,
      ACC_ID_PREFIX_FLAG,
      ANNOTATE_FLAG,
      INSTALL_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<doc.md>",
    output: "out.md + one image per block",
    examples: [
      {
        cmd: "archlang md README.md -o README.out.md --json",
        note: "render the fenced arch blocks to SVGs and rewrite them to image links",
      },
      {
        cmd: "archlang md doc.md -f png --error-svg --json",
        note: "PNG images; a broken block still yields an error card",
      },
      {
        cmd: "archlang md doc.md --keep-source",
        note: "each image followed by its source, folded, so readers can copy the plan",
      },
      {
        cmd: "archlang md README.md --in-place",
        note: "show each plan in the README itself, its source kept below; rerun after editing a block",
      },
    ],
  },
  {
    name: "preview",
    summary: "render a PNG you can look at (zero-install where the optional binary is present)",
    flags: [
      {
        flag: "--out",
        alias: "-o",
        arg: "<out.png|->",
        description: "output PNG file, or '-' for stdout (default: <name>.png)",
      },
      {
        ...SCALE_FLAG,
        description: `raster scale (default 1; without -w/-s the page auto-targets ~${PNG_PREVIEW_WIDTH}px wide for legibility)`,
      },
      WIDTH_FLAG,
      { flag: "--ascii", description: "print a zero-dependency ASCII text plan to stdout instead of a PNG" },
      {
        flag: "--review",
        description:
          "render a REVIEW SHEET (<name>.review.png) with the access graph, numbered rings for compile and default lint warnings, a legend and fixed-scale close-ups of the first 24 flagged openings and pieces of furniture in mark order. One mark per warning. Ambiguous copies are listed without rings. --json adds marks[] (original message, span, ringed elements and, on a match, expectation.span and the raw excerpt in expectation.reason), crops[] and cropsOmitted[]. Boxes in plan mm. One storey per sheet (--level). Incompatible with --ascii, --view and --overlay",
      },
      {
        ...LEVEL_FLAG,
        description: "preview this storey of a multi-storey plan (default: the lowest level, i.e. page 1)",
      },
      combineLevelsFlag("one PNG", "--level, --view, --review or --ascii"),
      COLS_FLAG,
      CHARSET_FLAG,
      OVERLAY_FLAG,
      { ...THEME_FLAG, description: `${THEME_FLAG.description}; also with --ascii and --review` },
      ERROR_SVG_FLAG,
      { ...INSTALL_FLAG, description: "auto-install @resvg/resvg-js if missing, then render" },
      VIEW_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output: "PNG file (or ASCII text on stdout with --ascii)",
    examples: [
      {
        cmd: "archlang preview plan.arch --ascii --json",
        note: "a zero-dependency text plan an agent can read on stdout",
      },
      {
        cmd: "archlang preview plan.arch -o plan.png --json",
        note: "raster the plan so a vision model can look at it",
      },
      {
        cmd: "archlang preview house.arch --level 2 -o upper.png --json",
        note: "look at one storey of a multi-storey plan",
      },
      {
        cmd: "archlang preview house.arch --combine-levels -o house.png --json",
        note: "look at every storey at once: one PNG, and `combined` says where each storey stands in it",
      },
      {
        cmd: "archlang preview plan.arch --review -o review.png --json",
        note: "the reviewer's sheet: every warning ringed and numbered on the plan, with close-ups of each flagged opening and piece",
      },
      {
        cmd: "archlang preview house.arch --view axon -o house-axon.png --json",
        note: "raster an illustrative plan-oblique of the building so a vision model can look at it",
      },
    ],
  },
  {
    name: "link",
    summary: "print a playground URL that opens the plan, rendered, with nothing to install",
    flags: [JSON_FLAG, QUIET_FLAG],
    input: "<file.arch|->",
    output:
      "the playground URL. --json gives { ok, playground, embed, bytes } (iframe URL and compressed size). Over 1 MiB (1,048,576 UTF-8 bytes before compression), exit 2 with no URL, ok false and error_kind arguments. Within the limit, compile errors still give a link and exit 0, with a warning and an errors count (`archlang validate --json` lists them)",
    examples: [
      { cmd: "archlang link plan.arch", note: "a URL to give the user: it opens the plan in the hosted playground" },
      {
        cmd: "archlang link plan.arch --json",
        note: "the playground and embed URLs as data, and whether the plan compiles",
      },
    ],
  },
  {
    name: "watch",
    summary: "recompile on save (interactive)",
    flags: COMPILE_FLAGS,
    input: "<file.arch>",
    output: "file, rewritten on each save",
    examples: [
      {
        cmd: "archlang watch plan.arch -o plan.svg",
        note: "recompile on every save (interactive; agents should use compile)",
      },
    ],
  },
  {
    name: "validate",
    summary: "parse + resolve + lint, no render (is it valid & sound?)",
    flags: [
      STRICT_FLAG,
      HIDE_EXPECTED_FLAG,
      GRAPH_FLAG,
      INTENT_FLAG,
      FEEDBACK_FLAG,
      {
        flag: "--profile",
        arg: `<${LINT_PROFILE_NAMES.join("|")}>`,
        description:
          "lint under this advisory ruleset too (as `lint --profile`); its own warnings rank as `next` tier profile",
      },
      {
        flag: "--taste",
        arg: `<${TASTE_PROFILE_NAMES.join("|")}>`,
        description: "let `next` fall back to the lowest-scoring taste criterion (ADR 0032); never gates",
      },
      {
        flag: "--stage",
        arg: `<${AUTHORING_STAGES.join("|")}>`,
        description:
          "only the findings meaningful up to this authoring stage (errors always); `next`, `ok` and --strict read that set, `summary` says how many later-stage findings are held back; taste only at drafting",
      },
      CODE_FLAG,
      SEVERITY_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "diagnostics (plus a graph{} report with --graph and an intent{ ok, satisfied, total, subscores, violations, measures?, feedback?, scope? } block with --intent; `measures` lists each brief-bound size with its measured value and signed residual; `scope` { checked, satisfied, holds, unmet, unmeasured, coverage, bases } says what was checked apart from the score: `holds` is false on an empty brief, `coverage` of the original brief is always unknown, `bases` say what each area or size band reads; not under --stage), with --strict `skipped_checks` (each rule family that did not fully run { family, status, skipped[] { reason, why } }; empty when all ran, absent on an error), then `keeps` when the plan declares one (each { keep, grade, level?, holds, residual_mm, at?, measured_mm?, span }; a `keep site` row adds sides?, unknown?, omitted?, open_walls?, courts_left_out?, unread_rings?, outside_lot?, and for coverage and far unit `ratio`, measured?, limit, residual?, their residual_mm being 0), then `next`: the one item to fix first { tier, code, message, span?, hint?, see? } or null (tiers: error, warning, validity, drafting, intent, profile, taste, info; at --stage drafting, a plan that writes no `north` gets an info item with code null, ranked above taste and info; `see` names the spec topics that teach its code, for `context --for`). Each diagnostic and intent violation carries its authoring `stage`; with --stage, an `at_stage` { stage, held_back, clean } block precedes `keeps`",
    examples: [
      {
        cmd: "archlang validate plan.arch --strict --json",
        note: "fail on errors and unexpected warnings",
      },
      {
        cmd: "archlang validate plan.arch --intent brief.json --feedback --json",
        note: "gate on a brief's intent contract and get per-violation correction prompts",
      },
      {
        cmd: "archlang validate plan.arch --graph rooms.json --json",
        note: "check which rooms the plan joins against an intended room graph",
      },
      {
        cmd: "archlang validate plan.arch --json --taste generic",
        note: "read `next` first: the one diagnostic to fix before anything else, by fixed precedence",
      },
      {
        cmd: "archlang validate plan.arch --stage rooms --json",
        note: "author in stages: fix what the rooms alone decide, advance to walls once `at_stage.clean`",
      },
      {
        cmd: "archlang validate plan.arch --severity error --json",
        note: "read only the blocking errors; `ok` and the exit code still weigh every diagnostic",
      },
      {
        cmd: "archlang validate - --json --quiet --hide-expected",
        note: "read stdin and list only outstanding diagnostics for an editor",
      },
    ],
  },
  {
    name: "describe",
    summary: "semantic facts: rooms, areas, adjacency, what doors connect",
    flags: [
      ROOM_FLAG,
      ZONE_FLAG,
      SELECT_FLAG,
      {
        ...LEVEL_FLAG,
        description:
          "report this storey of a multi-storey plan as the top-level facts (a DISPLAY filter — `ok` and the exit code still weigh the whole plan)",
      },
      FACTS_FLAG,
      {
        flag: "--sources",
        description:
          "also say where each element is written: `sources` gives a span in UTF-16 code units, and the file when it was imported. `--select` keeps it, and `--room` and `--zone` do not narrow it",
      },
      WASTE_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output: "facts (JSON or a summary), narrowed by --room/--zone/--select/--level",
    examples: [
      {
        cmd: "archlang describe plan.arch --json",
        note: "rooms, areas, adjacency, door connections, caption, freedom — confirm the plan means what you intended",
      },
      {
        cmd: "archlang describe plan.arch --sources --select furniture --json",
        note: "each piece with the span of its statement and of the clause that places it, to write a change back",
      },
      { cmd: "archlang describe - --json < plan.arch", note: "describe source piped on stdin, no temp file" },
      {
        cmd: "archlang describe plan.arch --select rooms,totals --json",
        note: "just the rooms and the totals — keep a big plan's facts inside a bounded context",
      },
      {
        cmd: "archlang describe plan.arch --room kitchen,bath --json",
        note: "only those two rooms and the doors/windows/furniture that touch them",
      },
      {
        cmd: "archlang describe museum.arch --zone west --json",
        note: "only the west wing's rooms and what touches them; `zones[]` reports every declared wing, its rooms and its area",
      },
      {
        cmd: "archlang describe house.arch --level 2 --json",
        note: "the upper storey's rooms/areas/access as the top-level facts (`levels[]` holds that storey alone)",
      },
      {
        cmd: "archlang describe plan.arch --facts symmetry,syntax --json",
        note: "add the symmetry group per layer, repeated rooms, and space-syntax integration on the access graph",
      },
      {
        cmd: "archlang describe plan.arch --facts depends --json --select depends",
        note: "per element, the ids it derives from (`on`) and the `let`/parameter names it reads (`params`) — what follows a change",
      },
      {
        cmd: "archlang describe plan.arch --facts quantities --waste 10 --json --select quantities",
        note: "wall lengths, room perimeters, net floor area (and with 10% waste), door and window counts — geometry only",
      },
      {
        cmd: "archlang describe house.arch --facts stairs --json --select stairs",
        note: "each stair's drawn treads and risers per flight, a winder's going on the walking line, and the riser when the plan authors heights; a stair arriving under a roof carries `under_roof` or, if the slab above prevents measurement, `clear_height_omitted`. A roof outline with no planes or a missing height on a storey between gives `under_roof_omitted`",
      },
      {
        cmd: "archlang describe attic.arch --facts headroom --json --select headroom",
        note: "each room's floor from 2 m, 1–2 m and under 1 m of clear height under a declared roof lining, and the lines between them",
      },
    ],
  },
  {
    name: "takeoff",
    summary: "quantities as csv or md",
    flags: [
      {
        flag: "--format",
        alias: "-f",
        arg: "<csv|md>",
        description:
          "csv: one row per figure (`level,section,item,width_mm,field,value`, plus a final `status` if any wall declares one); md: one table per section and storey (default md). Both report room area to wall centrelines (area_centreline_m2) and net floor area (area_net_m2) when available",
      },
      WASTE_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "the table on stdout, or with --json { ok, plan, units, quantities, levels?: [{ level, name?, quantities }], diagnostics }. All formats add area_centreline_m2 to room rows. If any wall declares status, every storey splits wall categories by status (existing, demolish, new). Status comes last. Demolition reports count and centreline only (exit 2 when the plan does not resolve)",
    examples: [
      {
        cmd: "archlang takeoff plan.arch --format csv > takeoff.csv",
        note: "wall lengths (centreline and face), room perimeters, net floor area, door and window counts, one figure per row",
      },
      {
        cmd: "archlang takeoff plan.arch --waste 10",
        note: "the same as Markdown tables, with the net floor area plus a 10% waste allowance you chose",
      },
    ],
  },
  {
    name: "score",
    summary:
      "continuous intent satisfaction (satisfied/total) as data — the refine-loop reward — or, with --taste, the plan's taste score. Measures, never gates (validate --intent is the gate).",
    flags: [BRIEF_FLAG, TASTE_FLAG, IMPORT_ROOT_FLAG, JSON_FLAG, QUIET_FLAG],
    input: "<file.arch|->",
    output:
      "--brief: { ok, satisfied, total, score, subscores, violations, measures?, scope } (`scope` as in validate --intent: an empty brief scores 1 but `holds` false); --taste: { profile, ok, score, uncapped, capped, validity, advisory, coverage, subscores, criteria } (exit 0 on a successful measurement, whatever the score)",
    examples: [
      {
        cmd: "archlang score plan.arch --brief brief.json --json",
        note: "continuous intent satisfaction as the refine-loop reward; always exits 0 on a measurement",
      },
      {
        cmd: "archlang score plan.arch --taste generic --json",
        note: "taste advice per criterion with its source and an A_* code; read after lint is clean, never a gate",
      },
    ],
  },
  {
    name: "lint",
    summary: "architectural soundness warnings",
    flags: [
      { flag: "--profile", arg: `<${LINT_PROFILE_NAMES.join("|")}>`, description: "advisory ruleset" },
      { flag: "--strict", alias: "--fail-on-warning", description: "unexpected warnings fail (exit 2)" },
      HIDE_EXPECTED_FLAG,
      {
        flag: "--rules",
        description: "print the ruleset in force and each number's source; takes no plan",
      },
      CODE_FLAG,
      SEVERITY_FLAG,
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "W_* warnings (narrowed by --code/--severity; `filtered`/`total_diagnostics` mark a filtered result), then a `coverage` block naming the rule families skipped and why",
    examples: [
      { cmd: "archlang lint plan.arch --json", note: "architectural soundness warnings as data, each with a fix" },
      {
        cmd: "archlang lint plan.arch --profile accessibility-advisory --strict",
        note: "gate on the accessibility ruleset (unexpected warnings exit 2)",
      },
      {
        cmd: "archlang lint plan.arch --code W_ROOM_UNREACHABLE,W_NO_ENTRANCE --json",
        note: "read only the reachability warnings; the exit code still reflects every diagnostic",
      },
      {
        cmd: "archlang lint --rules --profile uk-residential-advisory --json",
        note: "that ruleset's numbers with their sources (advisory)",
      },
    ],
  },
  {
    name: "ast",
    summary: "parse only (no resolve/render) and print the span-bearing AST as JSON",
    flags: [JSON_FLAG, QUIET_FLAG],
    input: "<file.arch|->",
    output: "AST JSON (scripting nodes unexpanded)",
    examples: [
      {
        cmd: "archlang ast plan.arch --json",
        note: "span-bearing parse tree with no resolve or render — locate a statement by offset, in UTF-16 units",
      },
    ],
  },
  {
    name: "complete",
    summary: "completion items in scope at a source offset (the LSP completion() core)",
    flags: [AT_FLAG, JSON_FLAG, QUIET_FLAG],
    input: "<file.arch|->",
    output:
      "{ ok: true, items: [...] } with `--json`. Show each item's `label`. Insert its `insertText` when present, otherwise its `label`. " +
      'For example, `fill` can insert `fill "#b9d9fa"` after a zone id. Even if the plan does not parse, the command offers completions and exits 0. Run `archlang validate --json` for diagnostics.',
    examples: [
      { cmd: "archlang complete plan.arch --at 120 --json", note: "what may legally be written at offset 120" },
      { cmd: "archlang complete - --at 0 --json < plan.arch", note: "completions for source on stdin" },
    ],
  },
  {
    name: "fmt",
    summary: "canonical formatting",
    flags: [
      { flag: "--write", description: "format the file in place" },
      EXPECTED_HASH_FLAG,
      PREVIEW_JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output: `formatted source (or in place with --write), number literals kept exact; refuses a plan that does not parse: exit 2, decoded source returned, file untouched, --json ok false, parsed false and the diagnostics. ${STREAM_WARNING}`,
    examples: [
      { cmd: "archlang fmt plan.arch --json", note: "canonical source plus a `changed` flag, nothing written" },
      { cmd: "archlang fmt plan.arch --write", note: "rewrite the file in canonical form" },
    ],
  },
  {
    name: "repair",
    summary: "explicit source-to-source corrector (furniture out of walls) + change log",
    flags: [
      {
        ...OUT_FLAG,
        description: `output file for the corrected source, or '-' for stdout (default: stdout). ${STREAM_WARNING}`,
      },
      EXPECTED_HASH_FLAG,
      IMPORT_ROOT_FLAG,
      PREVIEW_JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "corrected source + change log on stderr. On plans with multiple storeys, moves, turns and unresolved pieces include the level. If the result fails to compile beside the input, exits 2 and leaves the output file untouched, or echoes the original source on stdout. A move that changes imports also exits 2 without writing. While isolating a failed batch, repair can leave moves that only work together in place. A stationary piece facing a moved target is reported even when its direction still works. --json reports the original source and unresolved reasons on an unparseable input (exit 0). For a repair, --json previews the exact source and output_hash of an in-place write, preserving line endings and literal carriage returns. If the changed plan fails to compile, --json returns the original source with ok: false and exits 2.",
    examples: [
      {
        cmd: "archlang repair plan.arch --json",
        note: "the geometric corrector: `source` + a `changes[]` log of every furniture move",
      },
      { cmd: "archlang repair plan.arch -o repaired.arch", note: "write the corrected source to a new file" },
    ],
  },
  {
    name: "fix",
    summary: "apply machine-applicable fixes in bounded passes",
    flags: [
      {
        ...OUT_FLAG,
        description: `output file for the fixed source, or '-' for stdout (default: rewrite the input file in place). ${STREAM_WARNING}`,
      },
      { flag: "--unsafe", description: "also apply `maybe-incorrect` fixes (default: machine-applicable only)" },
      { flag: "--dry-run", description: "compute the result but do not write it (the diff preview still prints)" },
      {
        flag: "--backup",
        description: "before rewriting a file in place, save the original bytes to <file>.bak",
      },
      {
        flag: "--force",
        description:
          "keep a pass even if it raises the error count, adds an error code on an edited element or breaks a hard keep that held. Sheet-fit skips still apply",
      },
      {
        flag: "--refactor",
        arg: "<name>",
        description:
          "instead of applying fixes, run one refactoring that keeps the plan the same. Choose `inline-let:<name>`, `extract-let:<name>=<number>[@<line>[:<col>],…|@all]` or `relative-room:<id>`. Exit 2 on SVG, describe() or lint() changes. Only `relative-room` may change the target's placement and the two corresponding counts in describe().freedom. It keeps spans and requires exactly one reference eligible for a provenance hint. Even a dry run of `relative-room` refuses invalid UTF-8 (invalid-text, exit 2). Combining --refactor with --unsafe or --force is a usage error (exit 3), also with --dry-run",
      },
      EXPECTED_HASH_FLAG,
      IMPORT_ROOT_FLAG,
      PREVIEW_JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "fixed source (to the input file or -o) + a unified diff and change log on stderr; when no fix applies, each warning has a reason (unfixedWarnings in --json). A pass that breaks a hard keep rolls back even if another keep starts holding. When a pass is rolled back, --json reports why in stopReason. If the original plan compiles and its drawing fits the sheet, an edit that would introduce W_DRAWING_OVERFLOW is skipped. See skipped for the reason and unresolved for the remaining codes. At the pass limit, if another automatic edit is available, stderr suggests running fix again on the result and --json adds canContinue: true. A rerun need not resolve every problem. With --refactor, --json is { ok, refactor, kind, name, replaced, pages, mentions?, wrapped?, wrote, target, backup?, diff, source_hash, lossless?, written_hash?, output_hash }. A refusal has ok false with reason, message, refactor, wrote (false), source_hash, lossless? and error_kind, plus line, word, occurrences, side, diagnostics or difference where they apply. An invalid-text refusal includes error and lossless: false",
    examples: [
      {
        cmd: "archlang fix plan.arch --dry-run",
        note: "preview the exact unified diff `fix` would write, changing nothing on disk",
      },
      {
        cmd: "archlang fix plan.arch --dry-run --json",
        note: "the same preview as data: which fixes would be applied, plus the `diff` they produce",
      },
      {
        cmd: "archlang fix plan.arch --refactor extract-let:WALL=200@all --dry-run",
        note: "preview naming every 200 as `let WALL = 200`; refused unless the drawing, describe() and lint() stay identical",
      },
      {
        cmd: "archlang fix plan.arch --refactor inline-let:WALL --json",
        note: "write the value of `let WALL` at each read and remove the `let`, under the same proof",
      },
      {
        cmd: "archlang fix plan.arch --refactor relative-room:kitchen --dry-run",
        note: "preview replacing a literal `at (x,y)` with a gap-free relation such as `right-of hall align top` in a plan without level blocks. Only earlier named rectangles eligible for provenance hints count. Strip members and polygons are excluded",
      },
      {
        cmd: "archlang fix plan.arch --backup --json",
        note: "apply the machine-applicable fixes in place, keeping the original as plan.arch.bak",
      },
      {
        cmd: "archlang fix plan.arch -o fixed.arch --unsafe --json",
        note: "also apply the maybe-incorrect fixes, leaving the input untouched",
      },
      {
        cmd: "archlang fix plan.arch --expected-hash <source_hash> --json",
        note: "rewrite in place only if plan.arch is still the bytes an earlier --json run reported as `source_hash`; else exit 4, E_STALE_SOURCE, nothing written",
      },
    ],
  },
  {
    name: "finish",
    summary:
      "furnish the rooms that hold no furniture, then add the sheet statements a plan lacks (paper, scale, dims auto, title, schedule rooms, legend); deletes nothing",
    flags: [
      {
        ...OUT_FLAG,
        description: `output file for the finished source, or '-' for stdout (default: rewrite the input file in place). ${STREAM_WARNING}`,
      },
      {
        flag: "--only",
        arg: `<${FINISH_STAGES.join("|")}>`,
        description: `run only this stage (available: ${FINISH_STAGES_AVAILABLE.join(", ")}; default: ${FINISH_STAGE_ORDER.join(", then ")})`,
      },
      {
        flag: "--reissue",
        description:
          "allow `paper` and `scale` (nothing else) to be replaced when the drawing does not fit the authored sheet",
      },
      { flag: "--dry-run", description: "compute the result but do not write it (the diff preview still prints)" },
      {
        flag: "--backup",
        description: "before rewriting a file in place, save the original bytes to <file>.bak",
      },
      EXPECTED_HASH_FLAG,
      IMPORT_ROOT_FLAG,
      PREVIEW_JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "finished source (to the input file or -o) + a unified diff and change log on stderr. A new paper goes above the comment lines directly preceding a scale line. In --json, added sheet statements report original UTF-16 insertion offsets, including a title before the closing brace's indentation",
    examples: [
      {
        cmd: "archlang finish plan.arch --dry-run --json",
        note: "preview the furniture and sheet statements `finish` would add: `changes[]`, `unresolved[]` and the `diff`",
      },
      {
        cmd: "archlang finish plan.arch --backup",
        note: "complete the drawing in place once lint is clean, keeping the original as plan.arch.bak",
      },
      {
        cmd: "archlang finish plan.arch --only furnish --dry-run --json",
        note: "preview only the furniture: one `furniture` statement per piece, and each room left empty with the reason",
      },
      {
        cmd: "archlang finish plan.arch --reissue -o issued.arch",
        note: "also replace a paper/scale the drawing does not fit, leaving the input untouched",
      },
    ],
  },
  {
    name: "reroll",
    summary: "offer a proven-equivalent `for` loop for a repeated statement run",
    flags: [
      {
        flag: "--write",
        description:
          "apply every non-overlapping suggestion and re-verify the combined result's compiled SVG is " +
          "byte-identical to the original before writing (no --dry-run/--backup: a failed re-verify writes " +
          "nothing, and every suggestion is already proven byte-for-byte before it is offered)",
      },
      EXPECTED_HASH_FLAG,
      IMPORT_ROOT_FLAG,
      PREVIEW_JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "suggestions (JSON or a summary), or the rewritten file with --write; a plan with an error diagnostic is refused, nothing offered against it: exits 2 with `{ ok: false, complete, suggestions: [], diagnostics, source_hash, error_kind }` (with --write, `wrote: false, target, applied: 0, skipped: 0` in place of `suggestions`); `complete` is `false` when the work budget stopped the search early (the suggestions are those proven before it did, and the human output says so on stderr)",
    examples: [
      {
        cmd: "archlang reroll plan.arch --json",
        note: "each candidate run as { span, replacement, count, loopVar, tokensBefore, tokensAfter }, plus `complete`",
      },
      {
        cmd: "archlang reroll plan.arch --write --json",
        note: "splice in every proven loop; { ok, wrote, target, applied, skipped, complete } (wrote/target as in `archlang fix`)",
      },
    ],
  },
  {
    name: "edit",
    summary: "change one room's width in the source text, checked against the plan and the locks you name",
    flags: [
      {
        flag: "--room",
        arg: "<id>",
        description: "the room, by its written `id=`: a rectangle with its own `at` and `size`, directly in the plan",
      },
      {
        flag: "--set",
        arg: "<size.w=mm>",
        description: "the new width between wall centrelines, whole mm in digits only (`size.w=3200`)",
      },
      {
        flag: "--old",
        arg: "<mm>",
        description: "the width as written now; refused when the file says another number",
      },
      {
        flag: "--via",
        arg: "<name>",
        description:
          "the top-level `let` the width reads, when it is a name: that `let` changes, and all that reads it can move",
      },
      {
        flag: "--expected-hash",
        arg: "<sha256>",
        description:
          "required: the SHA-256 of the file this change was chosen from, the `source_hash` that `archlang fmt <file.arch> --json` gives without writing; any other bytes are refused with E_STALE_SOURCE (exit 4)",
      },
      {
        flag: "--lock",
        arg: "<id[,id…]>",
        description: "written ids that must not change; the edit is refused when one does or cannot be checked",
      },
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch>",
    output:
      "the new source on stdout and a report on stderr; the file is never written. Redirect stdout to another file, never onto the plan itself: the shell empties it before it is read. A broken hard `keep` does not stop the edit: the report's first line counts them, also under --quiet, and --json lists them in `impact.keeps.broke`. --json: { ok, written: false, target, reads?, span (UTF-8 bytes), span_unit, old, replacement, source, before_mm, after_mm, impact, locks, source_hash, output_hash }, or { ok: false, written: false, reason, … } with no new source (exit 2)",
    examples: [
      {
        cmd: "archlang edit old.arch --room r_hall --set size.w=3200 --old 3000 --via split --expected-hash <sha256> --lock r_main,w_main --json",
        note: "widen one room through the `let` its width reads, with two elements that must stay as they are",
      },
    ],
  },
  {
    name: "transform",
    summary:
      "scale a whole plan by one factor: coordinates and outline lengths are rewritten, sizes that are made or regulated stay, and `impact` reports what moved",
    flags: [
      {
        flag: "--scale",
        arg: "<k>",
        description:
          "the factor, a plain decimal of at most 9 digits from 0.01 to 100 (`0.9` shrinks by a tenth). Rewritten: points, a room's, void's, outdoor surface's or strip's `size`, a room's `clear` (so that the room between its wall centrelines scales), `radius`, `gap`, an opening's or a piece's position along its wall, `axes`, the `site` boundary, and the numbers in each `let` read as one of those. `lets.scaled` lists each top-level `let` with a rewritten number by name, including functions and declarations inside top-level `zone` blocks. `lets.follows` lists names that follow the scale without any number rewritten in their own declaration, including aliases, areas, zero and values unchanged by rounding. Left as written: wall `thickness`, an opening's `width`/`head`/`sill`, furniture, column and stair sizes, risers, every `height`, `grid`, `scale`, `paper`, a position in `%`, and every number of a `keep`",
      },
      {
        ...OUT_FLAG,
        description: "output file for the scaled source, or '-' for stdout (default: rewrite the input file in place)",
      },
      { flag: "--dry-run", description: "compute the result but do not write it (the diff preview still prints)" },
      {
        flag: "--backup",
        description: "before rewriting a file in place, save the original bytes to <file>.bak",
      },
      EXPECTED_HASH_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "the scaled source (to the input file or -o), with a unified diff, the count of numbers rewritten and the `impact` summary on stderr. Comments, `let` names and layout are kept: only numbers change, and a quoted text that holds a number is listed, not rewritten. Before anything is written the plan and the text about to be written are compiled and compared storey by storey, and what the comparison has no rule for is refused (`unregistered`). Every corner of a room, outdoor surface, void, wall, fence and route, every axis, dimension, section mark, arc, instance and site boundary point, the middle of every door, window and opening on its wall, and the place of every piece of furniture, column, stair, elevator, escalator and roof window is the old one times the factor within half the `grid` (0.5 mm without one; a thing written off the grid is allowed the factor times half the `grid` more, and both figures are printed); corners that shared a coordinate still share it; sizes that stay, texts and settings are unchanged; rooms that shared an edge still share one and none newly overlap. Allowed to be farther off, because a wall's thickness, a roof's reach past the walls and a roof window's size stay, and counted under `geometry.wider` with the farthest found and the most allowed (`geometry.max_error_mm` leaves those out): a dimension placed by what it measures; a roof's outline; a roof window's outline. Not compared, and listed with each answer under `geometry.not_compared`: furniture placed in a room by an anchor; a window at a corner; the wall segment an opening stands on; a wall's list of openings; a roof's heights; a roof window's heights on the slope; the sheet; the site boundary as written; the neighbours of a round room; the text of a radius or diameter dimension; how a dimension's text is laid out; the compiler's own notes on an element. A number rewritten where nothing is compiled (a component never placed, a branch never taken) is listed under `unchecked`. A scaled number is rounded to the fineness it was written with (the `grid`, a whole millimetre, or its decimals); a room's `size` is rounded by where its far edge lands, so rooms that met still meet. A stair of flights moves as one piece with its first corner, and a void exactly over a stair keeps the stair's size. Refused with nothing written (exit 2), naming the storey, the element and the distance where there is one: a plan or a result that does not compile (a door that no longer clears a corner is the usual cause), a result that is not the plan times the factor (`not-uniform`, `fixed-changed`, `edge-parted`, `new-overlap`), a void over a stair that is not the stair's size (`stair-void`), a newly failing hard `keep` (including one activated by a branch change, but excluding an existing failure), a name read both as a length that scales and as a size that stays (`mixed-use`; a name a `keep` reads stays), a number times a name where nothing says which is the length (`ambiguous-product`), an `import`, an imperial literal, `site terrain`, a wall drawn by `face` or a gap measured `to jamb`. --json prints one object, with `ok`, `changed`, `wrote`, `numbers`, `lets: { scaled, fixed, unread, follows }`, `changes`, `unchecked`, `texts`, `geometry`, `impact`, `diff`, `source` and the hashes. With stdin and no output file, --json returns the candidate in `source` with `wrote: false`. Here `impact.diagnostics` lists at most 50 rows each under `broke` and `healed`, errors first, and counts the rest in `broke_omitted` and `healed_omitted` (absent when all are listed; `and N more` in the summary); the `impact` command lists them all. A refusal has `ok: false`, `reason`, `error` and where known `line`, `level`, `id`, `off_mm` and `impact`, with no new source",
    examples: [
      {
        cmd: "archlang transform plan.arch --scale 0.9 --dry-run",
        note: "preview a plan shrunk by a tenth: the diff, what stayed, and what `impact` says moved",
      },
      {
        cmd: "archlang transform plan.arch --scale 0.9 --expected-hash <sha256> --json",
        note: "scale in place, only if the file is still the one that was read; one JSON object says what was rewritten and compared",
      },
    ],
  },
  {
    name: "impact",
    summary: "change one number: what moved and why, what held, what broke",
    flags: [
      {
        flag: "--set",
        arg: "<NAME=value>",
        description:
          "override the root plan's top-level `let NAME` with a numeric literal (`4500` is mm, `4.5m`) and compare the plan before and after; refused with E_SET_OVERRIDE when NAME is not exactly one top-level let",
      },
      {
        flag: "--against",
        arg: "<old.arch>",
        description:
          "compare the input (the new version) against this older file instead; exactly one of --set and --against",
      },
      {
        flag: "--lock",
        arg: "<id[,id…]>",
        description:
          "elements that must not change: exit 2 with E_LOCKED_ELEMENT_CHANGED for each that moved, resized, was re-hosted, re-thickened, changed placement rule, swing or kind, vanished or appeared (a relabel is not a change, and another placement rule at the same spot is one), with its span on each side where it exists. A lock on an id not written as `id=` (an assigned `room_3` shifts) is refused with E_LOCK_UNNAMED. Only the lowest storey is checked. `lock.lowest_only` lists checked ids that also occur on higher storeys in either plan. `lock.ok` can still be true when only an upper occurrence changes. A side that does not parse is exit 2 with `{ ok: false, diagnostics, error_kind }` and no `lock` key: nothing is checked",
      },
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "{ ok, set?, lets, changed[] (each with its `why` dependency chain and `root`; a room also with area_m2 and net_area_m2 { before?, after?, delta } in m² as `describe` gives them, `before` absent when added and `after` when removed, net only when `describe` gives it on each side it is on; areas follow the matched room even when its assigned id shifts; totals cover the whole storey), held[], contacts_truncated?, contacts_omitted? (either: held may be incomplete), unknown?, diagnostics: { broke, healed, unchanged_count, unchanged_errors? (the errors both sides have) } (each with `element`, or, when its statement made several elements and nothing says which one, `among` and `among_count`, plus optional `clause` for a grid snap on `walls from rooms`), keeps? (when either side declares a keep: { broke, held, healed, added, removed, unchanged_count }, each { keep, grade (or { before, after } when an edit changed it), level?, occurrence, residual_mm: { before?, after? }, limit_mm?: { before, after } (only for a changed evaluated requirement), unit? (`ratio` for both values on `site coverage` or `far`), and for a `keep site`: unknown?, omitted?, outside_lot? (each { before?, after? }; a side with unknown and no residual was not measured) and sides? (each setback side with residual_mm { before?, after? } and, for multiple sides, its own limit_mm?), at?, changed, span }; `healed` requires a keep to start holding. A still-broken keep changing to or from hard goes under `broke`. A limit change with the same residual appears in `held` if both pass or `broke` if both fail. `W_KEEP_VIOLATED` is reported here once), lock? (with --lock: { ok, checked, locked, lowest_only?: string[], violations[] { code, id, kind, change, detail, message, before?, after? (each { span, file? }) }, refused[] { code, id, message, hint, before?, after? } }), totals? (when both sides resolve: the lowest storey's area_m2 and net_area_m2? { before, after, delta }, as changed[] reads that storey), other_storeys? (one entry for each other storey with a changed, held, unknown or net_areas row, or truncated or omitted contacts: { level, changed[], held[], contacts_truncated?, contacts_omitted?, unknown?, totals, net_areas? }), net_areas? (rooms with no row in changed[] whose net area changed with their walls: { name, id, net_area_m2 { before, after, delta } }; the lowest storey's), roofs?, roof_windows?, roofs_omitted? (every storey), coverage (per part, the storeys compared on each side, those that were not, and `not_read`), summary } (exit 0 on a report, 2 on a plan that does not parse (`{ ok: false, diagnostics, error_kind }`), a refused --set, or a lock that changed, was refused or could not be checked)",
    examples: [
      {
        cmd: "archlang impact plan.arch --set W=4500 --json",
        note: "widen by one number: every moved/resized/re-hosted element with the chain that moved it, what held, what broke",
      },
      {
        cmd: "archlang impact plan.arch --against old.arch",
        note: "the same report between two versions of a plan (old.arch before, plan.arch after)",
      },
      {
        cmd: "archlang impact plan.arch --against old.arch --lock shell,entry,w1,w2 --json",
        note: "these written ids must not move, resize, re-host, swing or vanish: exit 2 with E_LOCKED_ELEMENT_CHANGED and both spans when one did",
      },
    ],
  },
  {
    name: "diff",
    summary: "two plans: what changed and how much did not, grouped by kind of element",
    flags: [IMPORT_ROOT_FLAG, JSON_FLAG, QUIET_FLAG],
    input: "<a.arch> <b.arch> (a before, b after; one may be -)",
    output:
      "{ ok, rooms, openings (doors, windows and cased openings), furniture, walls, other (every other kind): each { changed[] { name, id?, kind, derived?, change, detail, area_m2?, net_area_m2?, by_number? }, unchanged? (the after side's elements of that group with no row; not on `other`) }, totals?, id_deltas? (automatic ids that shifted: such an element is not reported as moved), roofs?, roof_windows?, roofs_omitted?, storeys_only? (a storey whose number only one plan has, { level, side }), other_storeys? (each storey above the lowest with a changed or net_areas row: { level, rooms, openings, furniture, walls, other, net_areas? }), net_areas? (as `impact` gives them), coverage (the storeys compared and what the comparison does not read), summary }. The text says `No differences` only of two equal sources that read the same imports; with no row otherwise it says `No differences in what is compared` and lists what is not read. The rows are `impact --against`'s `changed[]` without `why`, in the same words; `impact` adds why, what was held, and the diagnostics, keeps and locks. A change the comparison does not locate further reads `changed` (a door's hinge side): no direction is guessed (exit 0 on a report, whether or not the plans differ; 2 when a plan does not parse or resolve: `{ ok: false, side (before, after or both), diagnostics (each with its side), error_kind }`)",
    examples: [
      {
        cmd: "archlang diff old.arch new.arch",
        note: "what moved, resized, was re-hosted, appeared or vanished between two versions, and how many rooms, openings, furniture and walls did not change",
      },
      {
        cmd: "archlang diff old.arch new.arch --json",
        note: "the same as data; `archlang impact new.arch --against old.arch` adds why each row changed and which checks broke",
      },
    ],
  },
  {
    name: "suggest",
    summary: "advisory door/window statements for unreachable or windowless rooms",
    flags: [
      {
        flag: "--profile",
        arg: `<${LINT_PROFILE_NAMES.join("|")}>`,
        description:
          "try, size and rank the openings by this advisory ruleset, as `lint --profile` judges the plan; the default ruleset otherwise",
      },
      IMPORT_ROOT_FLAG,
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.arch|->",
    output:
      "suggestions (JSON or a summary). A candidate that would add a warning lists it in `warnings` with its `code` and `message`, under the `--profile` given; among equally good routes, those that add none come first. A warning the plan has already that would read differently, for better or worse, is in `standingWarnings` with its new `message` and does not change the order. If a work limit stops the search, --json includes `incomplete: true` and any completed suggestions, and what is missing was not looked at rather than absent. Exits 0 on a plan that does not parse or resolve. On such a plan --json returns `{ ok: false, suggestions: [], diagnostics, error_kind }` with source errors",
    examples: [
      {
        cmd: "archlang suggest plan.arch --json",
        note: "ready-to-paste door/window statements for unreachable rooms, no entrance, or a windowless bedroom",
      },
    ],
  },
  {
    name: "manifest",
    aliases: ["capabilities"],
    summary: "the CLI manifest, the whole CLI API as structured data",
    flags: [
      {
        flag: "--fixtures",
        description:
          "print the furniture catalogue instead: for each word its default size, the clear floor asked in front of it, whether it is marked as lying under others or hanging, and the limits on a written size, in mm",
      },
      JSON_FLAG,
    ],
    input: "none",
    output: "the manifest (JSON or a summary)",
    examples: [
      { cmd: "archlang manifest --json", note: "discover every command, flag, format, and error code in one call" },
      {
        cmd: "archlang manifest --fixtures --json",
        note: "how large each piece of furniture is by default, before placing one: `fixtures[]` has `default_size`, `front_clear`, `sits`, `long_side` and `smallest`",
      },
    ],
  },
  {
    name: "doctor",
    summary: "report what this install can do: Node, PNG/PDF, fonts, PATH, MCP shim, skills",
    flags: [
      {
        flag: "--check-updates",
        description: "also look up the latest published version online; without it nothing goes online",
      },
      JSON_FLAG,
    ],
    input: "none",
    output:
      "{ ok, version, install, checks: [{ id, status, message, found?, fix?, items? }] }, or the same as text; status is ok, note, missing (an optional part), unknown, skipped or fail; exits 1 when a check fails. Writes nothing",
    examples: [
      { cmd: "archlang doctor", note: "why PNG or PDF output does not work here, and the command that fixes it" },
      { cmd: "archlang doctor --check-updates --json", note: "the same as data, with the latest published version" },
    ],
  },
  {
    name: "spec",
    summary: "print the one-prompt language spec (spec.llm.md)",
    flags: [JSON_FLAG],
    input: "none",
    output: "the spec",
    examples: [{ cmd: "archlang spec", note: "the whole language on one page — read this before authoring" }],
  },
  {
    name: "context",
    summary: "print the full bundled agent context (spec + workflow + CLI + errors)",
    flags: [CONTEXT_LEVEL_FLAG, SECTION_FLAG, CONTEXT_FOR_FLAG, JSON_FLAG],
    input: "none",
    output:
      "the full agent context (llms-full.txt), one --section of it, the one-screen --level starter, or --for topics of the spec",
    examples: [
      { cmd: "archlang context", note: "the cold-start bundle: spec + workflow + CLI reference + every diagnostic" },
      {
        cmd: "archlang context --level starter",
        note: "one screen for a small model: the lead example, the statements a plan needs, the loop and five errors with their fixes",
      },
      {
        cmd: "archlang context --section errors",
        note: `just the diagnostic catalog (${CONTEXT_BUNDLE_KB.errors} KB) — read one section instead of paying for the whole ${CONTEXT_BUNDLE_KB.total} KB bundle`,
      },
      {
        cmd: "archlang context --for door,furniture",
        note: "just the door and furniture lines of the spec, each with its clauses, codes and an error corrected",
      },
    ],
  },
  {
    name: "new",
    aliases: ["init"],
    summary: "scaffold a starter .arch, or copy a shipped example",
    flags: [
      {
        flag: "--template",
        arg: "<name>",
        description: "write this shipped plan instead of the starter (remodel, two-bed, …; --list prints the names)",
      },
      { flag: "--list", description: "print the template names, each with its plan's name; writes nothing" },
      {
        flag: "--out",
        alias: "-o",
        arg: "<file|->",
        description:
          "write a file (default: stdout). A trailing slash as in dir/ writes dir/plan.arch, creating the directory if needed. Use --force to overwrite",
      },
      { flag: "--force", description: "overwrite an existing file" },
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "none",
    output:
      "the plan's source; with --json { ok, template }, { ok, output } with -o, or { ok, templates: [{ name, title }] } with --list",
    examples: [
      { cmd: "archlang new --json", note: "get the starter plan as a `template` string, writing nothing" },
      { cmd: "archlang new -o plan.arch", note: "scaffold a starter file to edit" },
      {
        cmd: "archlang new --template remodel -o plan.arch",
        note: "start a remodel: walls that come out are dashed, new ones solid",
      },
    ],
  },
  {
    name: "import",
    summary: "convert an OpenPlan3D plan (JSON) to .arch source, reporting what it left out",
    flags: [
      {
        flag: "--from",
        arg: "<openplan3d>",
        description:
          "the input format (required). OpenPlan3D JSON must be valid UTF-8. Invalid bytes give E_IMPORT_FORMAT (exit 2) before any output file is written",
      },
      {
        flag: "--format",
        arg: "<web|handoff>",
        description:
          "read the file as an OpenPlan3D web project (centimetres) or prepared RoomPlan interchange file (metres) instead of detecting which, as OpenPlan3D does",
      },
      {
        ...OUT_FLAG,
        description: "output file for the .arch source, or '-' for stdout (default: stdout)",
      },
      JSON_FLAG,
      QUIET_FLAG,
    ],
    input: "<file.json|->",
    output:
      "the .arch source (stdout or -o); warnings on stderr. With --json: { ok, format, counts, rooms, dropped, fields, notes, ids, diagnostics }, plus `source` when there is no -o",
    examples: [
      {
        cmd: "archlang import --from openplan3d plan.openplan.json -o plan.arch",
        note: "convert an OpenPlan3D export, then `archlang lint plan.arch` checks it",
      },
      {
        cmd: "archlang import --from openplan3d scan-openplan3d.json --json",
        note: "the source plus a report: per-kind counts, every dropped entity and field with its reason",
      },
    ],
  },
  {
    name: "explain",
    summary: "look up an error code (cause / fix / example / fixed)",
    flags: [JSON_FLAG],
    input: "<CODE>",
    output: "catalog entry",
    examples: [
      {
        cmd: "archlang explain E_ROOM_SIZE --json",
        note: "the catalog entry for a diagnostic code: cause, fix, example and the example fixed; a lint warning also gets `category` (correctness, suspicious, style or pedantic)",
      },
    ],
  },
]);

/** Assemble the full {@link Manifest}. `version` is injected by the CLI. */
export function buildManifest(version: string): Manifest {
  return {
    name: "arch",
    invoke: CLI_NAME,
    version,
    description: "ArchLang compiler — agent-native CLI. Compile .arch floor-plan source to SVG/PNG/PDF/DXF.",
    exitCodes: {
      "0": "ok",
      "2": "user-source error (deterministic — fix it, don't blindly retry)",
      "1": "internal / IO error",
      "3": "bad usage",
      "4": "stale source: the file is not the revision --expected-hash names (re-read it, redo the edit)",
    },
    globalFlags: [JSON_FLAG, QUIET_FLAG],
    commands: COMMANDS,
    formats: EXPORT_FORMATS.map((f) => ({ ...f })),
    elements: KEYWORDS.element,
    keywords: KEYWORDS,
    fixtureCategories: FIXTURE_CATEGORIES,
    lint: {
      profiles: LINT_PROFILE_NAMES,
      defaultRuleset: DEFAULT_RULESET,
      profileOverrides: Object.fromEntries(LINT_PROFILE_NAMES.map((name) => [name, LINT_PROFILES[name] ?? {}])),
    },
    errorCodes: ERROR_CODES.map((code) => ({ code, severity: ERROR_CATALOG[code]!.severity })),
    // Interpolated from `src/datum.ts`, never retyped — the drift `check:drift` cannot
    // see is a language fact typed a second time into something that describes it.
    datum: {
      storeyHeight: STOREY_HEIGHT,
      doorHead: DOOR_HEAD,
      windowSill: WINDOW_SILL,
      windowHead: WINDOW_HEAD,
      casedOpeningHead: CASED_OPENING_HEAD,
      maxHeight: MAX_HEIGHT,
    },
  };
}

/** The verb names the manifest documents (incl. aliases) — used by the drift test. `@__PURE__`:
 *  the flatMap is this value alone, and a bundler that cannot tell keeps every command's help text
 *  for it in a bundle that never reads the manifest (card RM0.7: about 10 KB gzip of the
 *  playground's compiler chunk). */
export const MANIFEST_COMMAND_NAMES: readonly string[] = /* @__PURE__ */ COMMANDS.flatMap((c) => [
  c.name,
  ...(c.aliases ?? []),
]);
