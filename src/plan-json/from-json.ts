/**
 * The Plan JSON validator `planFromJson` runs first: the shape and kind checks that stamp a JSON
 * path on every `E_JSON_*` diagnostic, capped at `MAX_DIAGNOSTICS` (moved verbatim from
 * `src/plan-json.ts`, which re-exports every name it exported).
 *
 * Invariant: user input is never thrown on; every problem is a returned diagnostic. It charges
 * nothing to the step meter (the attach-position probe only parses).
 */

import { MODEL_RANGE_MM } from "../num-format.js";
import { MAX_SECTIONS } from "../cabinet-limits.js";
import { MAX_STOOLS } from "../stool-limits.js";
import { an } from "../article.js";
import {
  CLEAR_ZONES,
  ARC_DIRS,
  AUTO_DIMS_MODES,
  COMPASS_DIRECTIONS,
  FENCE_STYLES,
  FURNITURE_ANCHORS,
  SEATING_SIDES,
  SECTION_KINDS,
  HEMISPHERES,
  NORTH_DIRS,
  OUTDOOR_KINDS,
  RAIL_EDGES,
  RAIL_SIDES,
  USE_KINDS,
  type UseKind,
} from "../ast.js";
import { mod360 } from "../algebra/d4.js";
import { DEFAULT_MATERIAL, FLOOR_MATERIALS } from "../hatches.js";
import { TURNS } from "../furniture-facing.js";
import { ALLOW_KEPT, ALLOW_NO_KIND } from "../clause-order.js";
import { isLexWord } from "../lex-word.js";
import { isEdgeName } from "../attach.js";
import { emptyBounds, extendBounds } from "../geometry.js";
import { EDGE_WORDS } from "../room-datums.js";
import { capDiagnostics, type Diagnostic, MAX_DIAGNOSTICS } from "../diagnostics.js";
import type { DoorEnumClause, DoorKind, WindowKind } from "../grammar/tokens.js";
import {
  DOOR_ENUMS,
  DOOR_KINDS,
  DOOR_KIND_CLAUSES,
  DOOR_LIFTS,
  DOOR_SWING_BUILDING,
  enumList,
  TITLE_FIELDS,
  WALL_STATUSES,
  WINDOW_KIND_HINGED,
  WINDOW_KINDS,
  RETAINING_SIDES,
} from "../grammar/tokens.js";
import { parseUnmemoised } from "../parser.js";
import { isDrawableHeight, isPlacedHeight, MAX_HEIGHT } from "../datum.js";
import { SEGMENT_SELECT_PATTERNS } from "./segment-select-text.js";
import { type KindsWith, kindsWith } from "../elements/facets.js";
import { PAPER_ORIENTATIONS, PAPER_SIZES, scaleDenominator } from "../sheet.js";
import { wallAxes } from "../geometry/wall-by-face.js";
import { roomTypeForUses } from "./room-types.js";
import { ROOM_TYPES } from "./room-type-uses.js";
import type { PointJson, PlanJson } from "./types.js";
import { validateKeep } from "./keep-json-read.js";
import { pure } from "../pure.js";
import { clusterCut } from "../text-metrics.js";

/** The longest key quoted or searched for a near spelling, also used for echoed values. */
export const KEY_MAX = 60;

/** What JSON leaves as it is and a terminal or an editor does not: C1 controls, line separators, text direction. */
const UNSEEN = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu;

/** A key or value echoed from the input: escaped so it stays on one line and reads as written, and cut when long. */
export const printed = (key: string): string =>
  JSON.stringify(key.length > KEY_MAX ? `${key.slice(0, clusterCut(key, KEY_MAX))}…` : key)
    .slice(1, -1)
    .replace(UNSEEN, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** One line per reason, irrespective of how many rows have the same unused field. */
const IGNORED = {
  grid: "Negative `grid` ignored. Remove it or supply a positive spacing.",
  boxX: "`x` ignored because `polygon` sets the shape. Remove the bounding box or use the polygon's bounds.",
  boxY: "`y` ignored because `polygon` sets the shape. Remove the bounding box or use the polygon's bounds.",
  boxWidth: "`width` ignored because `polygon` sets the shape. Remove the bounding box or use the polygon's bounds.",
  boxHeight: "`height` ignored because `polygon` sets the shape. Remove the bounding box or use the polygon's bounds.",
  room_type: "`room_type` ignored because it disagrees with `uses`. Remove it or change the uses.",
  material_scale: "`material_scale` ignored without a hatch. Remove it or choose a patterned material.",
  material_angle: "`material_angle` ignored without a hatch. Remove it or choose a patterned material.",
  hinge: "`hinge` ignored on a cased opening. Remove it.",
  swing: "`swing` ignored on a non-door. Remove it.",
  on: "`on` ignored because `relation` sets the position. Remove one placement.",
  wall: "`wall` ignored because the attachment sets the host. Remove `wall`.",
  x: "`x` ignored because another placement sets the position. Remove the unused coordinate.",
  y: "`y` ignored because another placement sets the position. Remove the unused coordinate.",
  centered: "`centered` ignored outside room placement. Remove it or center the piece in a room.",
  anchor: "`anchor` ignored outside anchored room placement. Remove it and its options or anchor the piece in a room.",
  flush: "`flush` ignored without an active room anchor. Remove it.",
  inset: "`inset` ignored without an active room anchor. Remove it.",
  wallPlacement: "`against_wall` ignored because `against_edge` sets the position. Remove one placement.",
  room: "`room` ignored because `against_edge` names another room. Remove `room`.",
  segment: "`segment` ignored outside wall placement. Remove it.",
  segment_select: "`segment_select` ignored outside wall placement. Remove it.",
  side: "`side` ignored outside wall placement. Remove it.",
  offset: "`offset` ignored without a wall or edge. Remove it.",
  face: "`points` is not read beside a `face`, and differs from it. Move the wall in `face.points`, then make `points` agree, or remove `face` from every wall.",
  faceStep:
    "the step to a neighbour of another thickness ignored because this wall has no `face`. Give it a `face` too, or remove `face` from every wall.",
  width: "`width` ignored without `height`. Give both dimensions or remove `width` to use the catalogue size.",
  height: "`height` ignored without `width`. Give both dimensions or remove `height` to use the catalogue size.",
  door_kind: "`door_kind` ignored on a non-door. Remove it or set `kind` to `door`.",
  slide: "`slide` ignored on a non-door. Remove it or use a door with a sliding `door_kind`.",
  open: "`open` ignored on a non-door. Remove it or use a door with a sliding `door_kind`.",
  against_wall: "`rotate` ignored because `against_wall` sets the turn. Remove `rotate` or use an absolute placement.",
  against_edge: "`rotate` ignored because `against_edge` sets the turn. Remove `rotate` or use an absolute placement.",
  facing: "`rotate` ignored because `facing` sets the turn. Remove `rotate` or remove `facing` to set a turn.",
  scale:
    "`scale` ignored because a zero or non-finite ratio cannot set a paper scale. Give a finite, positive ratio or omit it for automatic fitting.",
};

/**
 * Diagnostic collector that stamps JSON paths onto shape/kind problems. It keeps one past
 * {@link MAX_DIAGNOSTICS} and drops the rest, so 64 KiB of `{"rooms":[{},{},…]}` holds a bounded
 * list rather than one error per field; {@link capDiagnostics} then turns the overflow into the
 * `E_DIAGNOSTIC_LIMIT` marker (EH1.15). Validation errors take precedence over ignored fields and
 * unknown keys so warnings cannot crowd out a refusal.
 */
export class Validator {
  readonly diags: Diagnostic[] = [];
  /** The paths refused so far, so that an unknown key is not named twice. As bounded as `diags`. */
  readonly refused = new Set<string>();
  private readonly ignored = new Map<keyof typeof IGNORED, { path: string; more: number }>();
  ignore(path: string, reason: keyof typeof IGNORED): void {
    const first = this.ignored.get(reason);
    if (first) first.more++;
    else this.ignored.set(reason, { path, more: 0 });
  }
  reportIgnored(): void {
    for (const [reason, { path, more }] of this.ignored) {
      const rest = more ? ` (and on ${more} more row${more === 1 ? "" : "s"})` : "";
      this.push({
        severity: "warning",
        code: "W_JSON_IGNORED_FIELD",
        message: `plan JSON ${path}: ${IGNORED[reason]}${rest}`,
      });
    }
  }
  push(d: Diagnostic): void {
    if (this.diags.length <= MAX_DIAGNOSTICS) this.diags.push(d);
  }
  unknown(path: string, key: string, msg = "unknown key"): void {
    if (this.diags.length <= MAX_DIAGNOSTICS) this.refused.add(`${path}/${key}`);
    this.push({ severity: "error", message: `plan JSON ${path}/${printed(key)}: ${msg}`, code: "E_JSON_SCHEMA" });
  }
  err(path: string, msg: string): void {
    if (this.diags.length <= MAX_DIAGNOSTICS) this.refused.add(path);
    this.push({ severity: "error", message: `plan JSON ${path}: ${msg}`, code: "E_JSON_SCHEMA" });
  }
  kindErr(path: string, msg: string): void {
    this.push({ severity: "error", message: `plan JSON ${path}: ${msg}`, code: "E_JSON_KIND" });
  }
  hasError(): boolean {
    return this.diags.some((d) => d.severity === "error");
  }
  /** The list a caller sees: capped (sub-cap, the same array). A JSON payload has no source text,
   *  so the marker's span is the empty one at 0. */
  capped(): Diagnostic[] {
    return capDiagnostics(this.diags, 0);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/**
 * A value the emitter prints where the grammar reads ONE word (`ctx.eatIdent()`: an id, a
 * category, a wall, room or edge reference, `material`, `facing`) must lex as exactly that word
 * ({@link isLexWord}, the lexer's own rule, never retyped). Unchecked, `""` printed
 * `furniture  at (…)`, a number printed `id=1000`, and a string with a space, a quote, a brace
 * or a `#` was written into the source as more tokens than one (EH1.15, defect 3). `id` may be
 * `""`, which the emitter writes as no `id=` at all.
 */
const WORD_SHAPE = "one word as an identifier lexes (a letter or _, then letters, digits or _; dotted parts allowed)";
function reqWord(v: unknown, path: string, what: string, val: Validator, emptyOk = false): void {
  if (v === undefined || (emptyOk && v === "")) return;
  if (!(isStr(v) && isLexWord(v))) val.err(path, `expected ${what}: ${WORD_SHAPE}`);
}

/** Without the leading `id=…` the parser takes a category named `id` for the start of that assignment. */
export const needsCategoryPrefix = (category: unknown, id: unknown): boolean =>
  category === "id" && (id === undefined || id === "");

function category(
  row: Record<string, unknown>,
  path: string,
  what: string,
  val: Validator,
  inComponent: boolean,
): void {
  reqWord(row.category, path, what, val);
  if (!inComponent && needsCategoryPrefix(row.category, row.id))
    val.err(path, 'the category "id" needs a non-empty `id` before it');
}

/** `clear_allow`: each list is printed after its zone's depth, so it needs one, and holds what `allow` reads. */
function clearAllow(f: Record<string, unknown>, path: string, val: Validator): void {
  const lists = f.clear_allow;
  if (lists === undefined) return;
  const at = `${path}/clear_allow`;
  if (!isObj(lists)) {
    val.err(at, "expected an object");
    return;
  }
  for (const zone of [...CLEAR_ZONES, "corners"] as const) {
    const list = lists[zone];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      val.err(`${at}/${zone}`, "expected an array");
      continue;
    }
    if (f[`clear_${zone}`] === undefined || f[`clear_${zone}`] === false)
      val.err(`${at}/${zone}`, `needs \`clear_${zone}\``);
    for (const [i, a] of (list as unknown[]).entries()) {
      const here = `${at}/${zone}/${i}`;
      if (!isObj(a)) {
        val.err(here, "expected an object");
        continue;
      }
      const { kind, within } = a;
      if (!(isStr(kind) && isLexWord(kind)) || ALLOW_NO_KIND.has(kind) || ALLOW_KEPT.has(kind))
        val.err(`${here}/kind`, "expected a furniture kind that `allow` takes");
      if (within === undefined) continue;
      if (zone === "front" || zone === "corners") val.err(`${here}/within`, `does not belong to \`${zone}\``);
      else if (!(isNum(within) && within > 0)) val.err(`${here}/within`, "expected a positive number");
    }
  }
}

const isTurn = (v: unknown): boolean => isNum(v) && (TURNS as readonly number[]).includes(v);

/**
 * A DECLARED id (`id=<ident>`: room, wall, opening, fixture, column, a wall's `open` clause) may
 * not be dotted: the parser's `declName` refuses any name holding a `.` with `E_DOTTED_DECL`
 * (a dotted name addresses an element inside a `place`d instance, so it is a reference only).
 * The same predicate (`includes(".")`) is applied here so the document is refused with a pathed
 * `E_JSON_SCHEMA` before any source is emitted. REFERENCE fields (`on.wall`, `room`, `between`,
 * `wall`) keep using {@link reqWord}: they may name a dotted instance id.
 */
function declId(v: unknown, path: string, what: string, val: Validator): void {
  reqWord(v, path, what, val, true);
  if (isStr(v) && isLexWord(v) && v.includes("."))
    val.err(
      path,
      `expected ${what} that is not dotted: a declared id cannot be dotted (a dotted name addresses an element inside a \`place\`d instance)`,
    );
}

/** A position string (`on.at`, `relation.at`) as `parseAttachPos` reads it: probed through the real
 *  parser, and accepted only when the position it reads ends exactly where the string does, so
 *  no clause (`width 1 hinge left`) and no comment rides in behind it. */
const ATTACH_PROBE_HEAD = 'plan "" {\n  opening on w at ';
function isAttachPosText(s: string): boolean {
  if (s === "" || s !== s.trim() || /[\r\n]/.test(s)) return false;
  const { plan, diagnostics } = parseUnmemoised(`${ATTACH_PROBE_HEAD}${s} width 1\n}\n`);
  if (!plan || diagnostics.some((d) => d.severity === "error") || plan.body.length !== 1) return false;
  const st = plan.body[0] as {
    kind?: string;
    attach?: { span?: { end: number } };
  };
  return st.kind === "opening" && st.attach?.span?.end === ATTACH_PROBE_HEAD.length + s.length;
}
const POS_SHAPE =
  'expected a position as written after `at`: "40%", "1200", "center", "<mm> from start|end|<room>.<edge>", "<mm> from [face] start|end|<room>.<edge> to jamb", "<mm> from <opening-id>.start|end to jamb" or "axis <label>"';

/** An optional number the emitter prints: finite when present (JSON cannot carry NaN, a caller can). */
function optNum(v: unknown, path: string, val: Validator): void {
  if (v !== undefined && !isNum(v)) val.err(path, "expected a number");
}

/**
 * A magnitude the emitter prints (a room's, column's or piece's `size`, a wall's `thickness`, an
 * opening's `width`) must not be negative (EH1.20, defect 1). A negative width printed
 * `size -1000000000000x400`, which the parser cannot read (the lexer's `WxH` literal is unsigned and
 * a unary minus takes no dimension); a negative height, thickness or opening width parsed and was
 * refused later, with a span into generated text. Refused here with its path instead. `-0` passes:
 * it prints `0` (`num`, `source-tokens.ts`), and the compiler refuses a zero size with its own
 * code. A value that is not a number is the caller's `expected a number` error, so this adds
 * nothing for it.
 */
function nonNegative(v: unknown, path: string, val: Validator): void {
  if (isNum(v) && v < 0) val.err(path, "expected a number of 0 or more: a size, width or thickness cannot be negative");
}

/** Validate a `{x,y}` point at `path`; returns it (or null on error). */
function reqPoint(v: unknown, path: string, val: Validator): PointJson | null {
  if (!isObj(v)) {
    val.err(path, "expected an object with numeric x and y");
    return null;
  }
  if (!isNum(v.x)) val.err(`${path}/x`, "expected a number");
  if (!isNum(v.y)) val.err(`${path}/y`, "expected a number");
  return isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null;
}

/**
 * The `uses` values this format accepts — DERIVED from {@link USE_KINDS}, never retyped.
 *
 * It was a hand-typed twelve-name literal until v1.31, which is the defect class this
 * repository has already shipped four instances of: a fact about the language, copied into
 * something that describes the language, where `check:drift` is structurally blind to it (the
 * gate proves a generator reproduces its own output, never that the output is true). The proof
 * it was live rather than theoretical: adding a thirteenth use kind to `src/ast.ts` left this
 * validator rejecting the new word with `E_JSON_SCHEMA`, so `planToJson` emitted a document
 * its own `planFromJson` refused — a round trip that fails on a plan the compiler accepts.
 * Deriving it is one line and the drift becomes impossible; the same is now true of the
 * `uses` enum inside {@link PLAN_JSON_SCHEMA}.
 */
const USE_SET: ReadonlySet<string> = /* @__PURE__ */ new Set<string>(USE_KINDS);
const ROOM_TYPE_SET: ReadonlySet<string> = /* @__PURE__ */ new Set<string>(ROOM_TYPES);
const OPENING_KINDS: ReadonlySet<string> = /* @__PURE__ */ pure(() => new Set(kindsWith("opening")));
/**
 * The schema's `openings[].kind` enum: the table's `opening` kinds, typed by the same derivation
 * (the release-compat gate reads the non-exported `KindsWith` alias as its literals, so this
 * compares equal to the literal tuple an earlier release published). `test/element-facets.test.ts`
 * holds this, the `OpeningJson.kind` union and the table equal.
 */
export const OPENING_KIND_ENUM: readonly KindsWith<"opening">[] = /* @__PURE__ */ pure(() => [...kindsWith("opening")]);

/**
 * Validate `json` against the plan shape (no throw). Returns the value cast to
 * {@link PlanJson} for the emitter, or null when a shape error makes it unusable.
 * Output-only enrichments (`area`, `edges`, …) are ignored.
 */
export function validatePlanJson(json: unknown, val: Validator): PlanJson | null {
  if (!isObj(json)) {
    val.err("", "expected a top-level object");
    return null;
  }
  // Guard against scripting/import keys that this form cannot represent.
  // `components` is the PS3.9 record (validated below); the rest stay `.arch`-only.
  for (const k of ["imports", "let", "for", "if", "component"]) {
    if (k in json)
      val.err(`/${k}`, "scripting and imports are not supported in the JSON form — author them in .arch source");
  }
  if ("version" in json && json.version !== 1) val.err("/version", "only version 1 is supported");
  if ("units" in json && json.units !== "mm") val.err("/units", 'only "mm" is supported');
  if (!isStr(json.plan) && json.plan !== undefined) val.err("/plan", "expected a string");
  // Every head value the emitter prints is held to its type here, so emission never sees a value
  // of the wrong type (EH1.15): a non-finite `grid` printed `grid NaN`, a `north` that was neither
  // a word nor `{ deg }` printed `north undefined`, and a non-string title field threw.
  if (json.grid !== undefined && !isNum(json.grid)) val.err("/grid", "expected a number");
  else if (isNum(json.grid) && json.grid < 0) val.ignore("/grid", "grid");
  if (
    json.north !== undefined &&
    !(isStr(json.north) && (NORTH_DIRS as readonly string[]).includes(json.north)) &&
    !(isObj(json.north) && isNum(json.north.deg))
  )
    val.err("/north", `expected ${enumList(NORTH_DIRS)} or { "deg": <number> }`);
  // `north <deg>` reads one number token, which is unsigned: `north -30` was an `E_PARSE` (EH1.20).
  else if (isObj(json.north) && isNum(json.north.deg) && json.north.deg < 0)
    val.err("/north/deg", "expected a bearing of 0 or more degrees: `north` reads an unsigned number (330, not -30)");
  if (json.title !== undefined) {
    if (!isObj(json.title)) val.err("/title", "expected an object");
    else
      for (const word of TITLE_FIELDS) {
        const v = json.title[word];
        if (v !== undefined && !isStr(v)) val.err(`/title/${word}`, "expected a string");
      }
  }

  // Auto-fit reports the scale it chose. Even an edited value there is never an instruction.
  const paper = isObj(json.paper) ? json.paper : undefined;
  let fit = false;
  if (json.scale !== undefined && paper?.scale_auto !== true) {
    if (!isStr(json.scale) || !/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(json.scale))
      val.err("/scale", 'expected a scale ratio such as "1:50" or "1:50.5"');
    else if (paper && scaleDenominator(json.scale) === null) {
      // Auto-fit on import if the paper ratio is zero or non-finite. Without paper it is only an annotation.
      val.ignore("/scale", "scale");
      fit = true;
    }
  }
  if (json.site !== undefined) validateSite(json.site, "/site", val);
  if (json.paper !== undefined) validatePaper(json.paper, "/paper", val);
  if (json.schedule_fixtures !== undefined && typeof json.schedule_fixtures !== "boolean")
    val.err("/schedule_fixtures", "expected a boolean");

  // Accept-list DERIVED from the parser's own `AUTO_DIMS_MODES`, never retyped — the same
  // law the `uses` enum learned when a thirteenth use kind made `planToJson` emit a
  // document its own `planFromJson` refused.
  if (
    json.dims_auto !== undefined &&
    !(isStr(json.dims_auto) && (AUTO_DIMS_MODES as readonly string[]).includes(json.dims_auto))
  )
    val.err("/dims_auto", `expected one of ${AUTO_DIMS_MODES.join(", ")}`);

  // The vertical datum. Range-checked HERE as well as at resolve, because a
  // payload is a surface a model writes directly and `storey_height: 3` should be refused
  // with a JSON pointer rather than turned into a plan that then refuses itself.
  if (json.storey_height !== undefined && !(isNum(json.storey_height) && isDrawableHeight(json.storey_height)))
    val.err("/storey_height", `expected a number greater than 0 and no more than ${MAX_HEIGHT}`);

  validateDefaults(json.defaults, "/defaults", ["storey_height"], val);

  const names = validateInstances(json, val);
  validateRows(json, "", names, val);

  if (val.hasError()) return null;
  return (fit ? { ...json, scale: undefined } : json) as unknown as PlanJson;
}

/** `defaults`: the names of the row's fields that its plan did not write, each the one `field` a row of
 *  this kind can have so (RM9.995). */
function validateDefaults(v: unknown, path: string, fields: readonly string[], val: Validator): void {
  if (v === undefined) return;
  const list = fields.map((f) => `"${f}"`).join(" or ");
  if (!Array.isArray(v)) val.err(path, `expected an array of field names: [${fields.map((f) => `"${f}"`).join(", ")}]`);
  else
    v.forEach((name, i) => {
      if (!fields.includes(name as string))
        val.err(
          `${path}/${i}`,
          `expected ${list}, ${fields.length === 1 ? "the one field" : "the fields"} of this row that can be a default`,
        );
    });
}

/** A declaration is one undotted word, including the compounds the lexer reads as one token. */
const isName = (v: unknown): v is string => isStr(v) && !v.includes(".") && isLexWord(v);

/**
 * `components` and `instances` (PS3.9): each component a name and a body of root-shaped rows,
 * each instance a name, a declared component, an `at` point and the frame `place` accepts.
 * Returns the instance names a flattened row's `instance` may name (empty when there are none).
 */
function validateInstances(json: Record<string, unknown>, val: Validator): ReadonlySet<string> {
  /** Each declared component, with how many `variants` it holds. */
  const declared = new Map<string, number>();
  const names = new Set<string>();
  const { components, instances } = json;
  if ((components === undefined) !== (instances === undefined))
    val.err(components === undefined ? "/instances" : "/components", "`components` and `instances` come together");
  if (components !== undefined && !Array.isArray(components)) val.err("/components", "expected an array");
  if (Array.isArray(components))
    components.forEach((c, i) => {
      const at = `/components/${i}`;
      if (!isObj(c)) {
        val.err(at, "expected an object");
        return;
      }
      if (!isName(c.name)) val.err(`${at}/name`, "expected a component name");
      else if (declared.has(c.name)) val.err(`${at}/name`, `component "${printed(c.name)}" is declared twice`);
      else declared.set(c.name, Array.isArray(c.variants) ? c.variants.length : 0);
      const body = (b: unknown, path: string): void => {
        if (!isObj(b)) {
          val.err(path, "expected an object");
          return;
        }
        // The four arrays the schema requires of a body (a root row array may be absent; a
        // body's may not, so the two agree).
        for (const k of ["rooms", "walls", "openings", "furniture"])
          if (b[k] === undefined) val.err(`${path}/${k}`, "expected an array");
        validateRows(b, path, null, val);
        if (b.walls_from_rooms !== undefined)
          validateWallsFromRooms(b.walls_from_rooms, `${path}/walls_from_rooms`, val);
      };
      body(c.body, `${at}/body`);
      if (c.variants !== undefined && !Array.isArray(c.variants)) val.err(`${at}/variants`, "expected an array");
      if (Array.isArray(c.variants))
        c.variants.forEach((b, n) => {
          body(b, `${at}/variants/${n}`);
        });
    });
  if (instances !== undefined && !Array.isArray(instances)) val.err("/instances", "expected an array");
  if (Array.isArray(instances))
    instances.forEach((p, i) => {
      const at = `/instances/${i}`;
      if (!isObj(p)) {
        val.err(at, "expected an object");
        return;
      }
      // One level of instances: a dotted name is a nested `place`, which the record cannot hold.
      if (!isName(p.name)) val.err(`${at}/name`, "expected an instance name");
      else if (names.has(p.name)) val.err(`${at}/name`, `instance "${printed(p.name)}" is placed twice`);
      else names.add(p.name);
      if (!(isStr(p.component) && declared.has(p.component)))
        val.err(`${at}/component`, "expected the name of a component in `components`");
      else if (
        p.variant !== undefined &&
        !(
          Number.isInteger(p.variant) &&
          (p.variant as number) >= 1 &&
          (p.variant as number) <= declared.get(p.component)!
        )
      )
        val.err(`${at}/variant`, "expected the number of one of the component's `variants`, counted from 1");
      reqPoint(p.at, `${at}/at`, val);
      if (p.rotate !== undefined && !isTurn(p.rotate)) val.err(`${at}/rotate`, "expected 0, 90, 180 or 270");
      if (p.mirror !== undefined && p.mirror !== "x" && p.mirror !== "y")
        val.err(`${at}/mirror`, 'expected "x" or "y"');
    });
  return names;
}

/**
 * The row arrays of the root (`base` "") or of a component body. A root row that carries
 * `instance` is a flattened instance row: output-only, so it is checked only for naming a
 * declared instance and is otherwise skipped (its `mirror` is the frame's, which the `place`
 * prints). A body row (`instances` null) never carries one.
 */
function validateRows(
  o: Record<string, unknown>,
  base: string,
  instances: ReadonlySet<string> | null,
  val: Validator,
): void {
  const rows = (
    key: "rooms" | "walls" | "openings" | "furniture" | "dims" | "columns" | "outdoor" | "fences",
    check: (r: unknown, path: string, val: Validator, inComponent: boolean) => void,
  ): void => {
    const list = o[key];
    if (list === undefined) return;
    if (!Array.isArray(list)) {
      val.err(`${base}/${key}`, "expected an array");
      return;
    }
    list.forEach((r, i) => {
      const path = `${base}/${key}/${i}`;
      if (isObj(r) && r.instance !== undefined) {
        if (instances === null) val.err(`${path}/instance`, "a component body row belongs to no instance");
        else if (!(isStr(r.instance) && instances.has(r.instance)))
          val.err(`${path}/instance`, "expected the name of an instance in `instances`");
        // The marker skips the row, so it must not land on a row the instance did not make: a
        // root row labelled by mistake would vanish. Every marked row but a dimension (which
        // has no id) carries its instance's namespace. Its other fields are not read: the row
        // is regenerated from the component on the way back, and an edit to it is ignored.
        else if (key !== "dims" && !(isStr(r.id) && r.id.startsWith(`${r.instance}.`)))
          val.err(
            `${path}/instance`,
            `a row marked "instance": "${printed(r.instance)}" must have an id in that instance ("${printed(r.instance)}.<id>"); this one would be dropped`,
          );
        return;
      }
      // Check types in every body. A component's placement, including which variant runs,
      // determines whether its door clauses, lift heights and turns need to resolve.
      check(r, path, val, instances === null);
    });
  };
  rows("rooms", validateRoom);
  rows("walls", validateWall);
  checkFaces(o.walls, base, val);
  if (base === "" && o.walls_from_rooms !== undefined)
    validateWallsFromRooms(o.walls_from_rooms, "/walls_from_rooms", val);
  // An export writes its host's category beside an `on` that names the wall by its id.
  let categories: Map<unknown, unknown> | undefined;
  const categoryOf = (id: string): unknown => {
    categories ??= new Map((Array.isArray(o.walls) ? o.walls : []).filter(isObj).map((w) => [w.id, w.category]));
    return categories.get(id);
  };
  rows("openings", (r, path, v, inComponent) => validateOpening(r, path, v, inComponent, categoryOf));
  rows("furniture", validateFurniture);
  rows("dims", validateDim);
  rows("columns", validateColumn);
  rows("outdoor", validateOutdoor);
  rows("fences", validateFence);
  if (o.keeps !== undefined) {
    if (!Array.isArray(o.keeps)) val.err(`${base}/keeps`, "expected an array");
    else
      o.keeps.forEach((k, i) => {
        validateKeep(k, `${base}/keeps/${i}`, val);
      });
  }
}

/** `site` — a required `street` word and an optional `hemisphere`, both from the closed
 *  vocabularies the parser itself checks against (`src/ast.ts`), never a retyped list. */
function validateSite(s: unknown, path: string, val: Validator): void {
  if (!isObj(s)) {
    val.err(path, "expected an object");
    return;
  }
  for (const k of Object.keys(s)) if (k !== "street" && k !== "hemisphere") val.unknown(path, k);
  if (!(isStr(s.street) && (COMPASS_DIRECTIONS as readonly string[]).includes(s.street)))
    val.err(`${path}/street`, `expected one of ${COMPASS_DIRECTIONS.join(", ")}`);
  if (s.hemisphere !== undefined && !(isStr(s.hemisphere) && (HEMISPHERES as readonly string[]).includes(s.hemisphere)))
    val.err(`${path}/hemisphere`, `expected one of ${HEMISPHERES.join(", ")}`);
}

/** `paper`: a size and an orientation from the parser's own tables, and the auto-fit flag. */
function validatePaper(p: unknown, path: string, val: Validator): void {
  if (!isObj(p)) {
    val.err(path, "expected an object");
    return;
  }
  for (const k of Object.keys(p)) if (k !== "size" && k !== "orientation" && k !== "scale_auto") val.unknown(path, k);
  if (!(isStr(p.size) && (PAPER_SIZES as readonly string[]).includes(p.size)))
    val.err(`${path}/size`, `expected ${enumList(PAPER_SIZES)}`);
  if (
    p.orientation !== undefined &&
    !(isStr(p.orientation) && (PAPER_ORIENTATIONS as readonly string[]).includes(p.orientation))
  )
    val.err(`${path}/orientation`, `expected ${enumList(PAPER_ORIENTATIONS)}`);
  if (p.scale_auto !== undefined && typeof p.scale_auto !== "boolean")
    val.err(`${path}/scale_auto`, "expected a boolean");
}

/** A wall point's `arc`: a positive radius and the two optional words of the `.arch` clause. */
function validateWallArc(a: unknown, path: string, first: boolean, val: Validator): void {
  if (first) val.err(path, "the first point of a wall has no edge arriving at it to curve");
  if (!isObj(a)) {
    val.err(path, "expected an object with a numeric radius");
    return;
  }
  for (const k of Object.keys(a)) if (k !== "radius" && k !== "dir" && k !== "major") val.unknown(path, k);
  if (!(isNum(a.radius) && a.radius > 0)) val.err(`${path}/radius`, "expected a number greater than 0");
  if (a.dir !== undefined && !(isStr(a.dir) && (ARC_DIRS as readonly string[]).includes(a.dir)))
    val.err(`${path}/dir`, `expected ${enumList(ARC_DIRS)}`);
  if (a.major !== undefined && typeof a.major !== "boolean") val.err(`${path}/major`, "expected a boolean");
}

/** Check the reported extent while validating the ring. An arc can extend past both endpoints. */
function validatePolygon(
  row: Record<string, unknown>,
  ring: unknown[],
  path: string,
  val: Validator,
  curved = false,
): void {
  const bounds = emptyBounds();
  ring.forEach((value, i) => {
    const p = reqPoint(value, `${path}/polygon/${i}`, val);
    if (p && !curved) extendBounds(bounds, p.x, p.y);
  });
  for (const key of ["x", "y", "width", "height"]) optNum(row[key], `${path}/${key}`, val);
  const complete = isNum(row.x) && isNum(row.y) && isNum(row.width) && isNum(row.height);
  // The ends and the reported span can be rounded independently to thousandths of a millimetre.
  const unused = (value: unknown, expected: number) =>
    isNum(value) && (!complete || (!curved && Math.abs(value - expected) > 0.0015));
  if (unused(row.x, bounds.minX)) val.ignore(`${path}/x`, "boxX");
  if (unused(row.y, bounds.minY)) val.ignore(`${path}/y`, "boxY");
  if (unused(row.width, bounds.maxX - bounds.minX)) val.ignore(`${path}/width`, "boxWidth");
  if (unused(row.height, bounds.maxY - bounds.minY)) val.ignore(`${path}/height`, "boxHeight");
}

function validateRoom(r: unknown, path: string, val: Validator): void {
  if (!isObj(r)) {
    val.err(path, "expected an object");
    return;
  }
  validateDefaults(r.defaults, `${path}/defaults`, ["id"], val);
  // A circle is the room (RM9.989): its centre and a radius above 0, as `room circle` reads them.
  // The polygon and the box beside it are then only reported, and still held to their types.
  if (r.circle !== undefined) {
    const c = r.circle;
    if (!isObj(c)) val.err(`${path}/circle`, "expected an object with x, y and radius");
    else {
      for (const k of ["x", "y"] as const) if (!isNum(c[k])) val.err(`${path}/circle/${k}`, "expected a number");
      if (!(isNum(c.radius) && c.radius > 0)) val.err(`${path}/circle/radius`, "expected a number above 0");
      for (const k of Object.keys(c)) if (k !== "x" && k !== "y" && k !== "radius") val.unknown(`${path}/circle`, k);
    }
    if (r.arcs !== undefined) val.err(`${path}/arcs`, "a `circle` room has no `arcs`: remove one of the two");
    if (r.polygon !== undefined && !Array.isArray(r.polygon)) val.err(`${path}/polygon`, "expected an array of points");
    else if (Array.isArray(r.polygon))
      r.polygon.forEach((p, i) => {
        reqPoint(p, `${path}/polygon/${i}`, val);
      });
    for (const key of ["x", "y", "width", "height"])
      if (r[key] !== undefined && !isNum(r[key])) val.err(`${path}/${key}`, "expected a number");
  } else if (r.polygon !== undefined) {
    if (!Array.isArray(r.polygon)) val.err(`${path}/polygon`, "expected an array of points");
    else {
      // A ring with an `arcs` entry (card ARC2) needs two vertices: one arc and its closing chord.
      const curved = Array.isArray(r.arcs) && r.arcs.some((x) => x !== null);
      if (r.polygon.length < (curved ? 2 : 3))
        val.err(`${path}/polygon`, "a polygon room needs at least three vertices (two with an arc in `arcs`)");
      validatePolygon(r, r.polygon, path, val, curved);
    }
    // One entry per edge, null where straight; on a ring every edge has a vertex to curve from.
    if (r.arcs !== undefined) {
      if (!Array.isArray(r.arcs)) val.err(`${path}/arcs`, "expected an array of arcs or nulls");
      else {
        if (Array.isArray(r.polygon) && r.arcs.length !== r.polygon.length)
          val.err(`${path}/arcs`, "expected one entry per polygon vertex (the edge from it to the next)");
        r.arcs.forEach((x, i) => {
          if (x !== null) validateWallArc(x, `${path}/arcs/${i}`, false, val);
        });
      }
    }
  } else {
    if (r.arcs !== undefined) val.err(`${path}/arcs`, "arcs belong to a polygon room");
    for (const key of ["x", "y", "width", "height"]) {
      if (!isNum(r[key])) val.err(`${path}/${key}`, "expected a number");
    }
    for (const key of ["width", "height"]) nonNegative(r[key], `${path}/${key}`, val);
  }
  declId(r.id, `${path}/id`, "a room id", val);
  if (r.label !== undefined && !isStr(r.label)) val.err(`${path}/label`, "expected a string");
  if (r.room_type !== undefined && !(isStr(r.room_type) && ROOM_TYPE_SET.has(r.room_type)))
    val.err(`${path}/room_type`, `expected one of ${ROOM_TYPES.join(", ")}`);
  if (r.uses !== undefined) {
    if (!Array.isArray(r.uses)) val.err(`${path}/uses`, "expected an array");
    else
      r.uses.forEach((u, i) => {
        if (!(isStr(u) && USE_SET.has(u))) val.err(`${path}/uses/${i}`, "unknown room use");
      });
  }
  // A matching type is the normal summary exported beside explicit uses.
  if (
    r.room_type !== undefined &&
    Array.isArray(r.uses) &&
    r.uses.length > 0 &&
    !val.hasError() &&
    roomTypeForUses(r.uses as UseKind[]) !== r.room_type
  )
    val.ignore(`${path}/room_type`, "room_type");
  // Printed as `floor <word>`: held to the patterns the resolver knows, so an unknown word is
  // refused with its path rather than drawn as no pattern (`W_UNKNOWN_MATERIAL`).
  if (r.floor !== undefined && !(isStr(r.floor) && (FLOOR_MATERIALS as readonly string[]).includes(r.floor)))
    val.err(`${path}/floor`, `expected ${enumList(FLOOR_MATERIALS)}`);
  if (r.floor_offset !== undefined && !isNum(r.floor_offset)) val.err(`${path}/floor_offset`, "expected a number");
  // Printed as `floor boards <w>x<l> joint <j> along <a> origin (x,y)`: every number checked, the
  // magnitudes held to their domains, so the emitted clause always reads back.
  if (r.floor_boards !== undefined) {
    const b = r.floor_boards;
    const at = `${path}/floor_boards`;
    if (r.floor !== undefined) val.err(at, "a room writes one floor: `floor` or `floor_boards`, not both");
    if (!isObj(b)) val.err(at, "expected an object with width, length, joint, along and origin");
    else {
      for (const k of ["width", "length"] as const)
        if (!(isNum(b[k]) && b[k] > 0)) val.err(`${at}/${k}`, "expected a number above 0");
      if (!(isNum(b.joint) && b.joint >= 0)) val.err(`${at}/joint`, "expected a number of 0 or more");
      if (!isNum(b.along)) val.err(`${at}/along`, "expected a number");
      reqPoint(b.origin, `${at}/origin`, val);
      for (const k of Object.keys(b))
        if (!["width", "length", "joint", "along", "origin"].includes(k)) val.unknown(at, k, "unknown field");
    }
  }
}

/**
 * An `outdoor` row (RM3.1): a surface word from {@link OUTDOOR_KINDS}, a rectangle or a ring (the
 * room's two spellings, held the same way), a `rail` of the clause's own words, and `steps`. The kind-specific
 * refusals (`rail` off a balcony, a polygon balcony, steps on either) stay at resolve, where `E_OUTDOOR_*` own them.
 */
function validateOutdoor(o: unknown, path: string, val: Validator): void {
  if (!isObj(o)) {
    val.err(path, "expected an object");
    return;
  }
  if (!(isStr(o.kind) && (OUTDOOR_KINDS as readonly string[]).includes(o.kind)))
    val.err(`${path}/kind`, `expected ${enumList(OUTDOOR_KINDS)}`);
  validateDefaults(o.defaults, `${path}/defaults`, ["id"], val);
  if (o.polygon !== undefined) {
    if (!Array.isArray(o.polygon)) val.err(`${path}/polygon`, "expected an array of points");
    else {
      if (o.polygon.length < 3) val.err(`${path}/polygon`, "an outdoor polygon needs at least three vertices");
      validatePolygon(o, o.polygon, path, val);
    }
  } else {
    for (const key of ["x", "y", "width", "height"]) if (!isNum(o[key])) val.err(`${path}/${key}`, "expected a number");
    for (const key of ["width", "height"]) nonNegative(o[key], `${path}/${key}`, val);
  }
  declId(o.id, `${path}/id`, "an outdoor id", val);
  if (o.label !== undefined && !isStr(o.label)) val.err(`${path}/label`, "expected a string");
  if (o.rail !== undefined) {
    if (!Array.isArray(o.rail)) val.err(`${path}/rail`, "expected an array of rail edges");
    else
      o.rail.forEach((w, i) => {
        if (!(isStr(w) && (RAIL_EDGES as readonly string[]).includes(w)))
          val.err(`${path}/rail/${i}`, `expected ${enumList(RAIL_EDGES)}`);
      });
  }
  const at = `${path}/steps`;
  const s = o.steps;
  if (s === undefined) return;
  if (!isObj(s)) {
    val.err(at, "expected an object");
    return;
  }
  for (const k of Object.keys(s)) if (!["dir", "side", "risers", "going", "drop"].includes(k)) val.unknown(at, k);
  for (const [key, words] of [
    ["dir", ["down", "up"]],
    ["side", RAIL_SIDES],
  ] as const)
    if (!(isStr(s[key]) && (words as readonly string[]).includes(s[key])))
      val.err(`${at}/${key}`, `expected ${enumList(words)}`);
  for (const key of ["risers", "going"]) if (!isNum(s[key])) val.err(`${at}/${key}`, "expected a number");
  if (s.drop !== undefined && !isNum(s.drop)) val.err(`${at}/drop`, "expected a number");
}

/** A `fence` row (RM3.1): a style from {@link FENCE_STYLES}, two or more straight-run points. */
function validateFence(f: unknown, path: string, val: Validator): void {
  if (!isObj(f)) {
    val.err(path, "expected an object");
    return;
  }
  if (f.style !== undefined && !(isStr(f.style) && (FENCE_STYLES as readonly string[]).includes(f.style)))
    val.err(`${path}/style`, `expected ${enumList(FENCE_STYLES)}`);
  if (!Array.isArray(f.points)) val.err(`${path}/points`, "expected an array of points");
  else {
    if (f.points.length < 2) val.err(`${path}/points`, "a fence needs at least two points");
    f.points.forEach((p, i) => void reqPoint(p, `${path}/points/${i}`, val));
  }
  if (f.closed !== undefined && typeof f.closed !== "boolean") val.err(`${path}/closed`, "expected a boolean");
  declId(f.id, `${path}/id`, "a fence id", val);
}

function validateWall(w: unknown, path: string, val: Validator, inComponent: boolean): void {
  if (!isObj(w)) {
    val.err(path, "expected an object");
    return;
  }
  if (!Array.isArray(w.points)) {
    val.err(`${path}/points`, "expected an array of points");
  } else {
    if (w.points.length < 2) val.err(`${path}/points`, "a wall needs at least two points");
    w.points.forEach((p, i) => {
      reqPoint(p, `${path}/points/${i}`, val);
      if (isObj(p) && p.arc !== undefined) validateWallArc(p.arc, `${path}/points/${i}/arc`, i === 0, val);
    });
  }
  if (w.thickness !== undefined && !isNum(w.thickness)) val.err(`${path}/thickness`, "expected a number");
  nonNegative(w.thickness, `${path}/thickness`, val);
  declId(w.id, `${path}/id`, "a wall id", val);
  if (w.closed !== undefined && typeof w.closed !== "boolean") val.err(`${path}/closed`, "expected a boolean");
  category(w, `${path}/category`, "a wall category", val, inComponent);
  reqWord(w.material, `${path}/material`, "a material name", val);
  optNum(w.material_scale, `${path}/material_scale`, val);
  optNum(w.material_angle, `${path}/material_angle`, val);
  if (w.material === undefined || w.material === DEFAULT_MATERIAL) {
    if (isNum(w.material_scale)) val.ignore(`${path}/material_scale`, "material_scale");
    if (isNum(w.material_angle)) val.ignore(`${path}/material_angle`, "material_angle");
  }
  // A VERTICAL height, not a plan extent — see `WallJson.height`.
  if (w.height !== undefined && !(isNum(w.height) && isDrawableHeight(w.height)))
    val.err(`${path}/height`, `expected a number greater than 0 and no more than ${MAX_HEIGHT}`);
  validateDefaults(w.defaults, `${path}/defaults`, ["height", "id"], val);
  validateWallStatus(w.status, `${path}/status`, val);
  const { face } = w;
  if (face === undefined) return;
  if (!isObj(face)) {
    val.err(`${path}/face`, "expected an object { side, points }");
    return;
  }
  if (!(isStr(face.side) && (RETAINING_SIDES as readonly string[]).includes(face.side)))
    val.err(`${path}/face/side`, `expected ${enumList(RETAINING_SIDES)}`);
  if (!Array.isArray(face.points) || face.points.length !== 2) val.err(`${path}/face/points`, "expected two points");
  else face.points.forEach((p, i) => void reqPoint(p, `${path}/face/points/${i}`, val));
}

/** Name the walls whose `points` is not the centreline their `face` gives, as an edit to one of the two
 *  leaves them, and the walls without a `face` that a measured end meets in a step: the thicker body
 *  would run past the joint. Runs that give no centrelines are left to the compiler, which says why. */
function checkFaces(walls: unknown, base: string, val: Validator): void {
  if (!Array.isArray(walls) || val.hasError()) return;
  const own = [...walls.entries()].filter(([, w]) => w.instance === undefined);
  const rows = own.filter(([, w]) => w.face !== undefined);
  const result = wallAxes(
    rows.map(([, w]) => ({ ...w.face, thickness: w.thickness ?? 100, demolished: w.status === "demolish" })),
  );
  if ("error" in result || rows.length === 0) return;
  // The same allowance as a polygon's reported extent: each number can be rounded by itself.
  const slack = 0.0015;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= slack;
  const cell = (x: number, y: number): string => `${Math.round(x * 100)}:${Math.round(y * 100)}`;
  /** The measured ends that meet no other measured end, by the face point they stop on. */
  const loose = new Map<string, { p: PointJson; into: string; side: number; t: number; gone: boolean }>();
  for (const [n, [i, { points, closed, face, thickness = 100, status }]] of rows.entries()) {
    const axis = result.axes[n]!;
    if (
      closed ||
      points.length !== 2 ||
      points[1].arc ||
      !axis.points.every((p, k) => near(p.x, points[k].x) && near(p.y, points[k].y))
    )
      val.ignore(`${base}/walls/${i}/points`, "face");
    const [a, b] = face.points;
    const side = Math.sign(a.x === b.x ? axis.points[0].x - a.x : axis.points[0].y - a.y);
    // `covered` is false on the thick end of a step, which has a partner all the same.
    for (const k of [0, 1] as const)
      if (!axis.covered[k] && !axis.thinner?.[k])
        loose.set(cell(face.points[k].x, face.points[k].y), {
          p: face.points[k],
          into: heading(face.points[k], face.points[1 - k]),
          side,
          t: thickness,
          gone: status === "demolish",
        });
  }
  for (const [i, { points, closed, face, thickness = 100, status }] of own) {
    if (closed || face !== undefined) continue;
    const last = points.length - 1;
    const meets = [
      [points[0], points[1], points[1].arc],
      [points[last], points[last - 1], points[last].arc],
    ].some(([c, next, arc]) => {
      const into = arc ? "" : heading(next, c);
      if (!into) return false;
      return [1, -1].some((side) => {
        const x = c.x - (into[1] === "y" ? (side * thickness) / 2 : 0);
        const y = c.y - (into[1] === "x" ? (side * thickness) / 2 : 0);
        return [slack, -slack].some((dx) =>
          [slack, -slack].some((dy) => {
            const end = loose.get(cell(x + dx, y + dy));
            return (
              end !== undefined &&
              near(end.p.x, x) &&
              near(end.p.y, y) &&
              end.into === into &&
              end.side === side &&
              !near(end.t, thickness) &&
              end.gone === (status === "demolish")
            );
          }),
        );
      });
    });
    if (meets) val.ignore(`${base}/walls/${i}`, "faceStep");
  }
}

/** The way from `a` to `b` along one axis of the page (`+x`, `-y`, …), "" on a slant or a point. */
function heading(a: PointJson, b: PointJson): string {
  if ((a.x === b.x) === (a.y === b.y)) return "";
  return a.y === b.y ? `${b.x > a.x ? "+" : "-"}x` : `${b.y > a.y ? "+" : "-"}y`;
}

/** A wall's `status` (B3a), when present: one of {@link WALL_STATUSES}. */
function validateWallStatus(v: unknown, path: string, val: Validator): void {
  if (v !== undefined && !(isStr(v) && (WALL_STATUSES as readonly string[]).includes(v)))
    val.err(path, `expected ${enumList(WALL_STATUSES)}`);
}

/** `walls_from_rooms`: two positive thicknesses and an optional list of room ids (identifiers,
 *  since they are written back into source). */
function validateWallsFromRooms(w: unknown, path: string, val: Validator): void {
  if (!isObj(w)) {
    val.err(path, "expected an object");
    return;
  }
  for (const k of ["exterior", "partition"] as const) {
    if (!(isNum(w[k]) && (w[k] as number) > 0)) val.err(`${path}/${k}`, "expected a number greater than 0");
  }
  validateWallStatus(w.status, `${path}/status`, val);
  if (w.after_openings !== undefined && !(Number.isInteger(w.after_openings) && (w.after_openings as number) >= 0))
    val.err(`${path}/after_openings`, "expected a whole number of `openings` rows, 0 or more");
  if (w.except !== undefined) {
    if (!Array.isArray(w.except)) val.err(`${path}/except`, "expected an array of room ids");
    else
      w.except.forEach((x, i) => {
        if (!(isStr(x) && isLexWord(x))) val.err(`${path}/except/${i}`, `expected a room id: ${WORD_SHAPE}`);
      });
  }
  // `isLexWord`, not the hyphen-admitting pattern this was: `a-b` lexes as `a - b`.
  const ident = (x: unknown): boolean => isStr(x) && isLexWord(x);
  const pair = (c: Record<string, unknown>, at: string): void => {
    if (!(Array.isArray(c.between) && c.between.length === 2 && c.between.every(ident)))
      val.err(`${at}/between`, "expected two room ids");
  };
  for (const key of ["open", "between"] as const) {
    const list = w[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      val.err(`${path}/${key}`, "expected an array of clauses");
      continue;
    }
    list.forEach((c, i) => {
      const at = `${path}/${key}/${i}`;
      if (!isObj(c)) {
        val.err(at, "expected an object");
        return;
      }
      pair(c, at);
      if (key === "open") {
        if (c.id !== undefined) {
          if (!ident(c.id)) val.err(`${at}/id`, "expected an id");
          else declId(c.id, `${at}/id`, "an id", val);
        }
        if (c.width !== undefined && !(isNum(c.width) && (c.width as number) > 0))
          val.err(`${at}/width`, "expected a number greater than 0");
      } else if (!(isNum(c.thickness) && (c.thickness as number) > 0))
        val.err(`${at}/thickness`, "expected a number greater than 0");
    });
  }
}

/**
 * `mirror: true` on a door or a dimension is a reflecting `place` frame's reflection, and a frame
 * is the only thing source can say it with: emitting the element would silently lose it. Refused
 * (`E_JSON_MIRROR`) rather than dropped. A piece of furniture has a `mirror` clause, so it is printed,
 * unless its dotted id says a `place` was flattened (`validateFurniture`).
 */
function refuseMirror(mirror: unknown, path: string, what: string, own: string, val: Validator): void {
  if (mirror !== undefined && typeof mirror !== "boolean") val.err(`${path}/mirror`, "expected a boolean");
  if (mirror === true)
    val.push({
      severity: "error",
      message: `plan JSON ${path}/mirror: ${what} cannot be written as source — \`.arch\` has no ${own} \`mirror\` (only a \`place … mirror x|y\` frame reflects one)`,
      code: "E_JSON_MIRROR",
    });
}

/** An opening's `relation` (ADR 0028 §5): `between` two room ids, or `edge` (`<room>.<edge>`),
 *  never both, with an optional `at` position string. True when it is well formed. */
function validateRelation(r: unknown, path: string, kind: unknown, val: Validator): boolean {
  if (!isObj(r)) {
    val.err(path, "expected an object");
    return false;
  }
  const between = r.between;
  const okBetween = Array.isArray(between) && between.length === 2 && between.every((x) => isStr(x) && isLexWord(x));
  const okEdge =
    isStr(r.edge) &&
    isLexWord(r.edge) &&
    /^[^.\s]+(\.[^.\s]+)*\.(top|bottom|left|right|north|south|east|west)$/.test(r.edge);
  let ok = true;
  if ((between !== undefined) === (r.edge !== undefined)) {
    val.err(path, "needs exactly one of `between` (two room ids) and `edge` (`<room>.<edge>`)");
    ok = false;
  } else if (between !== undefined && !okBetween) {
    val.err(`${path}/between`, "expected two room ids");
    ok = false;
  } else if (r.edge !== undefined && !okEdge) {
    val.err(`${path}/edge`, "expected `<room>.top|bottom|left|right`");
    ok = false;
  }
  if (between !== undefined && kind === "window") {
    val.err(`${path}/between`, "a window stands on one room's edge (`edge`), not `between` two rooms");
    ok = false;
  }
  if (r.at !== undefined && !(isStr(r.at) && isAttachPosText(r.at))) {
    val.err(`${path}/at`, POS_SHAPE);
    ok = false;
  }
  for (const k of Object.keys(r)) {
    if (k !== "between" && k !== "edge" && k !== "at") {
      val.unknown(path, k);
      ok = false;
    }
  }
  return ok;
}

function validateOpening(
  o: unknown,
  path: string,
  val: Validator,
  inComponent: boolean,
  categoryOf: (wall: string) => unknown,
): void {
  if (!isObj(o)) {
    val.err(path, "expected an object");
    return;
  }
  const knownKind = isStr(o.kind) && OPENING_KINDS.has(o.kind);
  if (!knownKind)
    val.kindErr(
      `${path}/kind`,
      `expected "door", "window", or "opening"${isStr(o.kind) ? ` (got "${printed(o.kind)}")` : ""}`,
    );
  if (!isNum(o.width)) val.err(`${path}/width`, "expected a number");
  nonNegative(o.width, `${path}/width`, val);
  declId(o.id, `${path}/id`, "an opening id", val);
  reqWord(o.wall, `${path}/wall`, "a wall id or category", val);
  // Validate even a placement superseded by a relation.
  if (o.on !== undefined) {
    if (!isObj(o.on)) val.err(`${path}/on`, "expected an object { wall, at }");
    else {
      if (o.on.wall === undefined) val.err(`${path}/on/wall`, "expected a wall id or category");
      else reqWord(o.on.wall, `${path}/on/wall`, "a wall id or category", val);
      if (!(isStr(o.on.at) && isAttachPosText(o.on.at))) val.err(`${path}/on/at`, POS_SHAPE);
    }
  }
  // `mirror` is a door's alone (only a door carries the IR's `_mirror`), as `sill` is a window's.
  if (o.mirror !== undefined && o.kind !== "door")
    val.err(`${path}/mirror`, "only a door has a `mirror` — a window and a cased opening are never reflected");
  else refuseMirror(o.mirror, path, "a door reflected by a `place` frame", "per-door", val);
  const hasXY = isNum(o.x) && isNum(o.y);
  const onWall = isObj(o.on) && isStr(o.on.wall) && isStr(o.on.at) ? o.on.wall : undefined;
  const hasOn = onWall !== undefined;
  const hasRel = o.relation !== undefined && validateRelation(o.relation, `${path}/relation`, o.kind, val);
  if (!hasXY && !hasOn && !hasRel)
    val.err(path, "needs either numeric x and y, an `on` { wall, at } attachment, or a `relation`");
  if (hasRel && hasOn) val.ignore(`${path}/on`, "on");
  // A relation and an `on` travel with the complete point they resolved to, the `on` beside its
  // wall's category too (RM9.867, RM9.995). Where the point differs from what the clause gives,
  // `unreadEdits` says so.
  const exported = hasRel || hasOn;
  // A dotted `on.wall` names a wall of a placed instance, which this frame has no row for (one derived
  // by the component's `walls from rooms` has no row at all): nothing here says `wall` disagrees with it.
  const agrees = (wall: string, host: string): boolean => {
    const category = categoryOf(host);
    return category === undefined ? host.includes(".") : wall === category;
  };
  if (isStr(o.wall) && (hasRel || (hasOn && o.wall !== onWall && !(exported && hasXY && agrees(o.wall, onWall)))))
    val.ignore(`${path}/wall`, "wall");
  if ((hasOn || hasRel) && !(exported && hasXY)) {
    if (isNum(o.x)) val.ignore(`${path}/x`, "x");
    if (isNum(o.y)) val.ignore(`${path}/y`, "y");
  }
  // The kind word — `door_kind` here, because `kind` already discriminates
  // door/window/opening. Held to `DOOR_KINDS`, the same table the parser reads.
  const doorKind = o.door_kind;
  const knownDoor = isStr(doorKind) && (DOOR_KINDS as readonly string[]).includes(doorKind);
  if (doorKind !== undefined && !knownDoor) val.err(`${path}/door_kind`, `expected ${enumList(DOOR_KINDS)}`);
  else if (knownKind && knownDoor && o.kind !== "door") val.ignore(`${path}/door_kind`, "door_kind");
  // An incomplete or misspelled discriminator says nothing about the applicability of a valid clause.
  const panel = (key: "slide" | "open"): void => {
    if (!knownKind || (doorKind !== undefined && !knownDoor)) return;
    if (o.kind !== "door") val.ignore(`${path}/${key}`, key);
    else if (!inComponent && !DOOR_KIND_CLAUSES[(doorKind ?? "hinged") as DoorKind][key])
      val.err(`${path}/${key}`, `only a sliding-family door has ${an(`\`${key}\``)} clause`);
  };
  // The door value sets come from `DOOR_ENUMS` — the same table the parser, the
  // schema below and both `gen:*` generators read — so a JSON payload can never be
  // accepted (or refused) on a different list from the one `.arch` source is held to.
  for (const clause of Object.keys(DOOR_ENUMS) as DoorEnumClause[]) {
    const v = o[clause];
    if (v !== undefined && !(isStr(v) && (DOOR_ENUMS[clause] as readonly string[]).includes(v)))
      val.err(`${path}/${clause}`, `expected ${enumList(DOOR_ENUMS[clause])}`);
    else if (v !== undefined) {
      if (clause === "slide") panel("slide");
      else if (clause === "hinge" && o.kind === "opening") val.ignore(`${path}/hinge`, "hinge");
      else if (clause === "swing" && knownKind && o.kind !== "door") val.ignore(`${path}/swing`, "swing");
    }
  }
  // `swing_building` is a second spelling of `swing`, held to `DOOR_SWING_BUILDING` as `swing`
  // is to `DOOR_ENUMS`, and a door's alone (it needs a leaf or a panel face to point).
  if (
    o.swing_building !== undefined &&
    !(isStr(o.swing_building) && (DOOR_SWING_BUILDING as readonly string[]).includes(o.swing_building))
  )
    val.err(`${path}/swing_building`, `expected ${enumList(DOOR_SWING_BUILDING)}`);
  if (o.swing_building !== undefined && o.kind !== "door")
    val.err(`${path}/swing_building`, "only a door swings — a window and a cased opening have no leaf");
  if (
    o.window_kind !== undefined &&
    !(isStr(o.window_kind) && (WINDOW_KINDS as readonly string[]).includes(o.window_kind))
  )
    val.err(`${path}/window_kind`, `expected ${enumList(WINDOW_KINDS)}`);
  if (o.window_kind !== undefined && o.kind !== "window")
    val.err(`${path}/window_kind`, "only a window has a `window_kind` — a door has a `door_kind`");
  // Refused here, or a side the payload states would fall away with no word: the emitter prints it
  // only beside a kind, and the resolver refuses it on a kind that does not hang on a jamb.
  if (
    o.kind === "window" &&
    o.hinge !== undefined &&
    !(isStr(o.window_kind) && WINDOW_KIND_HINGED[o.window_kind as WindowKind] === true)
  )
    val.err(`${path}/hinge`, "only a `casement` or `tilt_turn` window has a `hinge`: give it that `window_kind`");
  if (o.open !== undefined && !(isNum(o.open) && o.open >= 0 && o.open <= 1))
    val.err(`${path}/open`, "expected a number in [0,1]");
  else if (o.open !== undefined) panel("open");
  // `lift high` is a word and a length: either without the other would be a side the payload states and nothing says.
  if (o.lift !== undefined && !(isStr(o.lift) && (DOOR_LIFTS as readonly string[]).includes(o.lift)))
    val.err(`${path}/lift`, `expected ${enumList(DOOR_LIFTS)}`);
  if (o.lift !== undefined && o.kind !== "door") val.err(`${path}/lift`, "only a door has a `lift`");
  if (o.lift === "high") {
    if (!isNum(o.lift_high) || (!inComponent && !isDrawableHeight(o.lift_high)))
      val.err(`${path}/lift_high`, `expected a number greater than 0 and no more than ${MAX_HEIGHT}`);
  } else if (o.lift_high !== undefined) val.err(`${path}/lift_high`, 'goes with `lift: "high"` only');
  // Whether the sizes go together is the resolver's to say (`E_DOOR_LEAF`), with a span, as for `sill` below.
  for (const [key, clause] of [
    ["leaf", "leaf"],
    ["clear_opening", "clear opening"],
  ] as const) {
    if (o[key] === undefined) continue;
    if (!isNum(o[key]) || (!inComponent && !(o[key] > 0)))
      val.err(`${path}/${key}`, "expected a number greater than 0");
    else if (o.kind !== "door") val.err(`${path}/${key}`, `only a door has ${an(`\`${key}\``)}`);
    else if (
      !inComponent &&
      (doorKind === undefined || knownDoor) &&
      !DOOR_KIND_CLAUSES[(doorKind ?? "hinged") as DoorKind][clause]
    )
      val.err(`${path}/${key}`, `only a hinged or double door has ${an(`\`${key}\``)}`);
  }
  // The vertical datum. `sill` may be exactly 0 (a floor-length window); `head`
  // may not. The sill-below-head and head-within-wall rules are NOT re-implemented here —
  // they need the host wall, so they stay at resolve where `E_SILL_ABOVE_HEAD` and
  // `E_OPENING_ABOVE_WALL` already own them, and a payload that violates one is refused
  // with a span rather than a pointer.
  if (o.sill !== undefined && !(isNum(o.sill) && isPlacedHeight(o.sill)))
    val.err(`${path}/sill`, `expected a number from 0 to ${MAX_HEIGHT}`);
  if (o.sill !== undefined && o.kind !== "window")
    val.err(`${path}/sill`, "only a window has a sill — a door and a cased opening start at the floor");
  if (o.head !== undefined && !(isNum(o.head) && isDrawableHeight(o.head)))
    val.err(`${path}/head`, `expected a number greater than 0 and no more than ${MAX_HEIGHT}`);
  validateDefaults(o.defaults, `${path}/defaults`, ["head", "id"], val);
  // Whether the two fit the wall is the resolver's to say (`E_REVEAL_DEPTH`): it knows the wall.
  for (const key of ["reveal", "frame"] as const)
    if (o[key] !== undefined && o.kind !== "window")
      val.err(`${path}/${key}`, `only a window takes \`${key}\` for now`);
  if (o.reveal !== undefined) {
    if (!isObj(o.reveal)) val.err(`${path}/reveal`, "expected an object { from, mm }");
    else {
      if (o.reveal.from === undefined) val.err(`${path}/reveal/from`, "expected `outside`, `inside` or a room id");
      else reqWord(o.reveal.from, `${path}/reveal/from`, "`outside`, `inside` or a room id", val);
      if (!isNum(o.reveal.mm)) val.err(`${path}/reveal/mm`, "expected a number");
      else nonNegative(o.reveal.mm, `${path}/reveal/mm`, val);
    }
  }
  if (o.frame !== undefined && !(isNum(o.frame) && o.frame > 0 && o.frame <= MODEL_RANGE_MM))
    val.err(`${path}/frame`, `expected a number greater than 0 and no more than ${MODEL_RANGE_MM}`);
}

/** `seating`: printed as the clause, so its one row names a side of a rectangle or both ends of a polygon's edge. */
function validateSeating(f: Record<string, unknown>, path: string, val: Validator): void {
  const rows = f.seating;
  if (rows === undefined) return;
  const list = `${path}/seating`;
  if (!Array.isArray(rows)) val.err(list, "expected an array");
  else if (rows.length > 1) val.err(list, "an island takes one seated side for now");
  if (!Array.isArray(rows) || rows.length !== 1) return;
  const [row, at] = [rows[0], `${list}/0`];
  if (!isObj(row)) {
    val.err(at, "expected an object");
    return;
  }
  if (f.polygon !== undefined) {
    if (row.side !== undefined) val.err(`${at}/side`, "a polygon has no named sides: give `from` and `to`");
    for (const end of ["from", "to"]) reqPoint(row[end], `${at}/${end}`, val);
  } else {
    if (!(isStr(row.side) && (SEATING_SIDES as readonly string[]).includes(row.side)))
      val.err(`${at}/side`, `expected ${enumList(SEATING_SIDES)}`);
    for (const end of ["from", "to"])
      if (row[end] !== undefined) val.err(`${at}/${end}`, "only a `polygon` is seated along an edge: give `side`");
  }
  const { stools, overhang, clear_behind: behind } = row;
  if (!(isNum(stools) && Number.isInteger(stools) && stools >= 1 && stools <= MAX_STOOLS))
    val.err(`${at}/stools`, `expected a whole number from 1 to ${MAX_STOOLS}`);
  if (!isNum(overhang)) val.err(`${at}/overhang`, "expected a number");
  else nonNegative(overhang, `${at}/overhang`, val);
  if (behind !== undefined && !(isNum(behind) && behind > 0 && behind <= MODEL_RANGE_MM))
    val.err(`${at}/clear_behind`, `expected a positive number, at most ${MODEL_RANGE_MM}`);
}

/** What `back` takes the place of. The numbers that say where it came to (`polygon`, `x` to `height`, `rotate`) may stand
 *  beside it: {@link unreadEdits} compares them. */
const NOT_WITH_BACK = [
  "facing",
  "mirror",
  "centered",
  "anchor",
  "inset",
  "flush",
  "against_wall",
  "against_edge",
  "segment",
  "segment_select",
  "offset",
  "clear_sides",
  "clear_left",
  "clear_right",
  "clear_corners",
  "seating",
  "drain",
  "sections",
] as const;

/** `back`, `depth` and `side`, printed as the clause. How many points a line may have, and how it may bend, is the
 *  resolver's to say. */
function validateBack(f: Record<string, unknown>, path: string, val: Validator): void {
  if (!Array.isArray(f.back) || f.back.length < 2) val.err(`${path}/back`, "expected at least two points");
  else f.back.forEach((p, i) => void reqPoint(p, `${path}/back/${i}`, val));
  if (!(isNum(f.depth) && f.depth > 0)) val.err(`${path}/depth`, "expected a positive number");
  if (f.side !== undefined && f.side !== "left" && f.side !== "right")
    val.err(`${path}/side`, "expected one of left, right");
  for (const key of NOT_WITH_BACK)
    if (f[key] !== undefined) val.err(`${path}/${key}`, "cannot be combined with a `back` line");
  for (const key of ["x", "y", "width", "height", "rotate"]) optNum(f[key], `${path}/${key}`, val);
  if (f.polygon !== undefined) {
    if (!Array.isArray(f.polygon)) val.err(`${path}/polygon`, "expected an array of points");
    else f.polygon.forEach((p, i) => void reqPoint(p, `${path}/polygon/${i}`, val));
  }
  if (f.clear_front !== undefined && !(isNum(f.clear_front) && f.clear_front > 0))
    val.err(`${path}/clear_front`, "expected a positive number");
  clearAllow(f, path, val);
}

/** `drain`: printed as the clause. Whether the channel fits the shower is the resolver's to say. */
function validateDrain(d: unknown, path: string, val: Validator): void {
  if (d === undefined) return;
  if (!isObj(d)) {
    val.err(path, "expected an object");
    return;
  }
  if (d.kind !== "channel") val.err(`${path}/kind`, 'expected "channel"');
  if (!(isStr(d.edge) && (SEATING_SIDES as readonly string[]).includes(d.edge)))
    val.err(`${path}/edge`, `expected ${enumList(SEATING_SIDES)}`);
  if (d.offset !== undefined && !(isNum(d.offset) && d.offset >= 0 && d.offset <= MODEL_RANGE_MM))
    val.err(`${path}/offset`, `expected a number from 0 to ${MODEL_RANGE_MM}`);
  if (d.length !== undefined && !(isNum(d.length) && d.length > 0 && d.length <= MODEL_RANGE_MM))
    val.err(`${path}/length`, `expected a positive number, at most ${MODEL_RANGE_MM}`);
}

/** `sections`: printed as the block, so each row names a kind and a height. Whether they add up is the compiler's. */
function validateSections(s: unknown, path: string, val: Validator): void {
  if (s === undefined) return;
  if (!isObj(s)) {
    val.err(path, "expected an object");
    return;
  }
  const high = (v: unknown, at: string): void => {
    if (!(isNum(v) && isDrawableHeight(v)))
      val.err(at, `expected a number greater than 0 and no more than ${MAX_HEIGHT}`);
  };
  high(s.height, `${path}/height`);
  const { items } = s;
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_SECTIONS) {
    val.err(`${path}/items`, `expected an array of 1 to ${MAX_SECTIONS} sections`);
    return;
  }
  items.forEach((item: unknown, i) => {
    const at = `${path}/items/${i}`;
    if (!isObj(item)) {
      val.err(at, "expected an object");
      return;
    }
    if (!(isStr(item.kind) && (SECTION_KINDS as readonly string[]).includes(item.kind)))
      val.err(`${at}/kind`, `expected ${enumList(SECTION_KINDS)}`);
    high(item.height, `${at}/height`);
  });
}

function validateFurniture(f: unknown, path: string, val: Validator, inComponent: boolean): void {
  if (!isObj(f)) {
    val.err(path, "expected an object");
    return;
  }
  validateDefaults(f.defaults, `${path}/defaults`, ["id"], val);
  if (f.category === undefined) val.err(`${path}/category`, "expected a fixture category");
  else category(f, `${path}/category`, "a fixture category", val, inComponent);
  // A reflected dotted piece is refused below with its own, more specific `E_JSON_MIRROR`.
  const id = f.id;
  const reflectedFlattened = f.mirror === true && isStr(id) && id.includes(".");
  if (reflectedFlattened) reqWord(f.id, `${path}/id`, "a fixture id", val, true);
  else declId(f.id, `${path}/id`, "a fixture id", val);
  reqWord(f.room, `${path}/room`, "a room id", val);
  // Printed with `q`, which iterates it: a number threw `TypeError: s is not iterable` (defect 1).
  if (f.label !== undefined && !isStr(f.label)) val.err(`${path}/label`, "expected a string");
  if (f.back !== undefined) {
    validateBack(f, path, val);
    return;
  }
  if (f.polygon !== undefined) {
    if (!Array.isArray(f.polygon) || f.polygon.length < 3) val.err(`${path}/polygon`, "expected at least three points");
    else validatePolygon(f, f.polygon, path, val);
    for (const key of [
      "rotate",
      "facing",
      "mirror",
      "centered",
      "anchor",
      "inset",
      "flush",
      "against_wall",
      "against_edge",
      "segment",
      "segment_select",
      "offset",
      "side",
      "clear_front",
      "clear_sides",
      "clear_left",
      "clear_right",
      "clear_corners",
      "clear_allow",
      "drain",
      "sections",
    ])
      if (f[key] !== undefined) val.err(`${path}/${key}`, "cannot be combined with a furniture polygon");
    validateSeating(f, path, val);
    return;
  }
  reqWord(f.against_wall, `${path}/against_wall`, "a wall id or category", val);
  reqWord(f.facing, `${path}/facing`, "a facing target", val);
  for (const k of ["width", "height", "segment", "offset", "inset"] as const) optNum(f[k], `${path}/${k}`, val);
  for (const k of ["width", "height"] as const) nonNegative(f[k], `${path}/${k}`, val);
  if (isNum(f.width) && f.width >= 0 && f.height === undefined) val.ignore(`${path}/width`, "width");
  if (isNum(f.height) && f.height >= 0 && f.width === undefined) val.ignore(`${path}/height`, "height");
  if (f.centered !== undefined && typeof f.centered !== "boolean") val.err(`${path}/centered`, "expected a boolean");
  const hasAt = isNum(f.x) && isNum(f.y);
  const hasAgainst = isStr(f.against_wall) || isStr(f.against_edge);
  const hasInPlace = (f.centered === true || isStr(f.anchor)) && isStr(f.room);
  if (!hasAt && !hasAgainst && !hasInPlace)
    val.err(path, "needs a placement: `x`/`y`, `against_wall`, `against_edge`, or (`centered`/`anchor` with `room`)");
  // Printed as `against <edge>`, one word the parser reads only when it is not `wall`.
  if (
    f.against_edge !== undefined &&
    !(isStr(f.against_edge) && isLexWord(f.against_edge) && isEdgeName(f.against_edge))
  )
    val.err(`${path}/against_edge`, `expected a room edge \`<room>.${EDGE_WORDS.join("|")}\``);
  // Re-emitted verbatim after `segment`, so it must be a selector and nothing else.
  const selector = f.segment_select;
  if (selector !== undefined && !(isStr(selector) && SEGMENT_SELECT_PATTERNS.some((re) => re.test(selector))))
    val.err(`${path}/segment_select`, "expected `north|south|east|west` or `containing <room>.<edge>`");
  if (selector !== undefined && !isStr(f.against_wall)) val.err(`${path}/segment_select`, "needs `against_wall`");
  for (const zone of CLEAR_ZONES) {
    const k = `clear_${zone}` as const;
    if (f[k] === undefined) continue;
    if (!(isNum(f[k]) && (f[k] as number) > 0)) val.err(`${path}/${k}`, "expected a positive number");
    if ((zone === "left" || zone === "right") && f.clear_sides !== undefined)
      val.err(`${path}/${k}`, "cannot stand beside `clear_sides`, which is both sides");
  }
  if (f.clear_corners !== undefined && typeof f.clear_corners !== "boolean")
    val.err(`${path}/clear_corners`, "expected a boolean");
  else if (
    f.clear_corners === true &&
    (f.clear_front === undefined || (f.clear_sides ?? f.clear_left ?? f.clear_right) === undefined)
  )
    val.err(`${path}/clear_corners`, "needs `clear_front` and `clear_sides`, `clear_left` or `clear_right`");
  clearAllow(f, path, val);
  validateSeating(f, path, val);
  validateDrain(f.drain, `${path}/drain`, val);
  validateSections(f.sections, `${path}/sections`, val);
  if (f.rotate !== undefined) {
    const at = `${path}/rotate`;
    if (!isNum(f.rotate)) val.err(at, "expected a number");
    else if (hasAgainst || isStr(f.facing)) {
      // planToJson includes the resolved turn with a positioned footprint. A wall-relative
      // size can also need a quarter-turn to recover its along-wall and depth dimensions.
      const sized = isNum(f.width) && isNum(f.height);
      const exported = isTurn(f.rotate) && hasAt && sized;
      const unswaps = hasAgainst && sized && (f.rotate === 90 || f.rotate === 270);
      if (!exported && !unswaps)
        val.ignore(at, isStr(f.against_edge) ? "against_edge" : hasAgainst ? "against_wall" : "facing");
    } else if (!inComponent && !isTurn(mod360(f.rotate))) val.err(at, "expected a multiple of 90 degrees");
  }
  // Printed as the piece's own `mirror` clause, the bit a reflecting `place` sets. A dotted id is a
  // piece flattened out of a `place`: source cannot declare it, and only that `place` states the
  // reflection, so it is refused here with its door's code rather than reach the parser.
  if (f.mirror !== undefined && typeof f.mirror !== "boolean") val.err(`${path}/mirror`, "expected a boolean");
  if (reflectedFlattened)
    val.push({
      severity: "error",
      message: `plan JSON ${path}/mirror: a fixture reflected by a \`place\` frame cannot be written as source — "${printed(id)}" is an instance's piece, flattened, and only its \`place … mirror x|y\` states the reflection`,
      code: "E_JSON_MIRROR",
    });
  if (f.side !== undefined && f.side !== "left" && f.side !== "right")
    val.err(`${path}/side`, 'expected "left" or "right"');
  // The anchor accept-list is DERIVED from the parser's own `FURNITURE_ANCHORS`, never
  // retyped — the same law `uses` and `dims auto` follow above. It was unchecked here and
  // hand-listed in the schema below, so the two could have disagreed about the language.
  if (f.anchor !== undefined && !(isStr(f.anchor) && (FURNITURE_ANCHORS as readonly string[]).includes(f.anchor)))
    val.err(`${path}/anchor`, `expected ${enumList(FURNITURE_ANCHORS)}`);
  if (f.flush !== undefined && typeof f.flush !== "boolean") val.err(`${path}/flush`, "expected a boolean");
  // `flush` measures from the wall face behind an ANCHORED edge; with no anchor there is
  // no edge, which is the same refusal `.arch` makes (`E_FURN_FLUSH`) — said here rather
  // than emitted into source that would fail later with a span pointing at generated text.
  if (f.flush === true && !isStr(f.anchor))
    val.err(`${path}/flush`, "needs an `anchor` — it measures from an anchored edge");

  // Mirror emitFurniture's placement precedence. A complete footprint, the room named by
  // an edge and the resolved index beside a segment selector are normal export data.
  if ((hasAgainst || hasInPlace) && !hasAt) {
    if (isNum(f.x)) val.ignore(`${path}/x`, "x");
    if (isNum(f.y)) val.ignore(`${path}/y`, "y");
  }
  if (f.centered === true && (hasAgainst || !isStr(f.room))) val.ignore(`${path}/centered`, "centered");
  if (hasAgainst || !hasInPlace || f.centered === true) {
    if (isStr(f.anchor)) val.ignore(`${path}/anchor`, "anchor");
    if (f.flush === true) val.ignore(`${path}/flush`, "flush");
    if (isNum(f.inset)) val.ignore(`${path}/inset`, "inset");
  }
  if (isStr(f.against_edge)) {
    if (isStr(f.against_wall)) val.ignore(`${path}/against_wall`, "wallPlacement");
    if (isStr(f.room) && f.room !== f.against_edge.slice(0, f.against_edge.lastIndexOf(".")))
      val.ignore(`${path}/room`, "room");
  }
  if (isStr(f.against_edge) || !isStr(f.against_wall)) {
    if (isNum(f.segment)) val.ignore(`${path}/segment`, "segment");
    if (isStr(f.segment_select)) val.ignore(`${path}/segment_select`, "segment_select");
    if (isStr(f.side)) val.ignore(`${path}/side`, "side");
  }
  if (!hasAgainst && isNum(f.offset)) val.ignore(`${path}/offset`, "offset");
}

function validateDim(d: unknown, path: string, val: Validator): void {
  if (!isObj(d)) {
    val.err(path, "expected an object");
    return;
  }
  reqPoint(d.from, `${path}/from`, val);
  reqPoint(d.to, `${path}/to`, val);
  if (d.offset !== undefined && !isNum(d.offset)) val.err(`${path}/offset`, "expected a number");
  if (d.text !== undefined && !isStr(d.text)) val.err(`${path}/text`, "expected a string");
  refuseMirror(d.mirror, path, "a dimension reflected by a `place` frame", "per-dimension", val);
  if (d.statement !== undefined && !(Number.isSafeInteger(d.statement) && (d.statement as number) >= 1))
    val.err(`${path}/statement`, "expected a whole number of 1 or more");
  // Written into the source as a name, so one undotted word.
  if (d.diameter !== undefined && !isName(d.diameter))
    val.err(`${path}/diameter`, "expected the id of a circular room: one undotted word");
  const m = d.measure;
  if (m === undefined) return;
  if (!isObj(m)) {
    val.err(`${path}/measure`, "expected an object { kind, from, to }");
    return;
  }
  if (m.kind !== "faces" && m.kind !== "clear") val.err(`${path}/measure/kind`, 'expected "faces" or "clear"');
  reqPoint(m.from, `${path}/measure/from`, val);
  reqPoint(m.to, `${path}/measure/to`, val);
}

function validateColumn(c: unknown, path: string, val: Validator): void {
  if (!isObj(c)) {
    val.err(path, "expected an object");
    return;
  }
  for (const key of ["x", "y", "width", "height"]) {
    if (!isNum(c[key])) val.err(`${path}/${key}`, "expected a number");
  }
  for (const key of ["width", "height"]) nonNegative(c[key], `${path}/${key}`, val);
  declId(c.id, `${path}/id`, "a column id", val);
}
