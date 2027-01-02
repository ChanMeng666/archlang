/**
 * The codes `fix` can resolve: a table of the fix producers, held to their source by a test. One row
 * per producer names the codes it attaches a span edit to, the applicability its edit can carry and
 * the stage that raises it (card AF8, after TypeScript's `getSupportedErrorCodes()`).
 * `packages/mcp/scripts/gen-capabilities.ts` renders it into the `archlang://capabilities` resource,
 * grouped by applicability.
 *
 * `test/fixable-codes.test.ts` holds it to the source, over the fix sites `scripts/fix-coverage.ts`
 * sees: the codes are exactly the catalogued codes those sites attach a fix to; each code's sites call
 * its row's producer or lie in it, and call no other code's producer; each site's file gives its
 * row's stage; and every `applicability` inside the producer is written out as literals (a string, or
 * a conditional of strings), whose set is exactly the row's. A `fixId` and a `when` text are not read
 * from the source, and neither is which branch of a conditional gives which tier.
 *
 * The source check does not see a fix attached through a helper's spread (`...openRemedy(n)`), a
 * helper in another file, `Object.assign`, a spread parameter, or a producer that hands part of its
 * work to another function (`scripts/fix-coverage.ts` lists the shapes it reads). The backstop is
 * the output check: every fix `compile()`, `lint()` and `arch fix`'s `while` proof emit over the
 * corpus, the catalogue's examples and the test's reach plans must match a row in code, `fixId`,
 * applicability and stage, and every row's every code and applicability must be seen. A fix no such
 * plan reaches is checked by neither. Nothing on the compile path imports this module.
 */

import type { Applicability } from "./diagnostics.js";

/**
 * Which diagnostics a fix rides on: `compile` is `compile().diagnostics`, `lint` is `lint()`, and
 * `fix` is a fix that `arch fix` and the MCP `fix` tool prove before they attach it
 * (`proveWhileFixes`, `src/while-fix.ts`). Both read all three.
 */
export type FixStage = "compile" | "lint" | "fix";

/** One fix producer's declaration. */
export interface FixProducer {
  /** Where the producer is: a repo-relative file, and `#name` when it is one function there. */
  readonly producer: string;
  readonly stage: FixStage;
  /** Every applicability the producer's edit can carry. */
  readonly applicability: readonly Applicability[];
  /** Each code the producer attaches its fix to, with the `fixId` that fix carries (`null`: none). */
  readonly codes: Readonly<Record<string, string | null>>;
  /** When the edit takes each applicability: given for every one of them when there are two or more. */
  readonly when?: Readonly<Partial<Record<Applicability, string>>>;
}

const MA = "machine-applicable";
const MI = "maybe-incorrect";
const HP = "has-placeholders";
const openingLines = {
  [MA]: "the statement fits on one line",
  [MI]: "the rewrite spans lines and could remove a comment",
};

export const FIX_PRODUCERS: readonly FixProducer[] = [
  {
    producer: "src/fix-producers.ts#offWallFix",
    stage: "compile",
    applicability: [MA, MI],
    codes: {
      W_DOOR_OFF_WALL: "door-off-wall",
      W_WINDOW_OFF_WALL: "window-off-wall",
      W_OPENING_OFF_WALL: "opening-off-wall",
    },
    when: {
      [MA]: "a single-line statement has a literal point with one nearest placement written as a percentage on a wall it names or that divides the two rooms it stands between",
      [MI]: "the statement spans lines or does not show which wall was meant or a statement or an import could not be read or the fix breaks a tie or changes the nearest wall or needs a distance or a column stands in front",
    },
  },
  {
    producer: "src/fix-producers.ts#openingWidthFix",
    stage: "compile",
    applicability: [HP],
    codes: { E_DOOR_WIDTH: "door-width", E_WINDOW_WIDTH: "window-width", E_OPENING_WIDTH: "opening-width" },
  },
  {
    producer: "src/fix-producers.ts#doorKindClauseFix",
    stage: "compile",
    applicability: [MA, MI],
    when: openingLines,
    codes: { E_DOOR_KIND_CLAUSE: "door-kind-clause" },
  },
  {
    producer: "src/fix-producers.ts#windowKindClauseFix",
    stage: "compile",
    applicability: [MA, MI],
    when: openingLines,
    codes: { E_WINDOW_KIND_CLAUSE: "window-kind-clause" },
  },
  {
    producer: "src/fix-producers.ts#doorOpenRangeFix",
    stage: "compile",
    applicability: [MA, MI],
    when: openingLines,
    codes: { E_DOOR_OPEN_RANGE: "door-open-range" },
  },
  {
    producer: "src/fix-producers.ts#roomAlignFix",
    stage: "compile",
    applicability: [MA],
    codes: { E_ROOM_ALIGN: "room-align" },
  },
  {
    producer: "src/fix-producers.ts#roomAlignAxisFix",
    stage: "compile",
    applicability: [MA],
    codes: { E_ROOM_ALIGN_AXIS: "room-align-axis" },
  },
  {
    producer: "src/fix-producers.ts#spellingFix",
    stage: "compile",
    applicability: [MA, MI],
    codes: { E_PARSE: "spelling" },
    when: {
      [MA]: "either the word is none the language or the plan knows and one word of a closed list alone is within the distance limit or a room's `id` is followed by its name with no `=` and a trial of that edit alone clears the error and sets nothing for the whole plan and adds no error but a repeated id or an import that cannot be read or a later misspelt word with a fix of its own",
      [MI]: "the position expected one word or the word is one the language or the plan knows or another candidate is within the limit or the word is a closed-list word glued to the number after it or the edit leaves or adds an error or would set something for the whole plan or no trial was made as in `parse()` and the embed and past the step budget",
    },
  },
  {
    producer: "src/fix-producers.ts#idSpellingFix",
    stage: "compile",
    applicability: [MI],
    codes: {
      E_ATTACH_WALL_REF: "spelling",
      E_DIM_CURVE_REF: "spelling",
      E_DOOR_LANDING: "spelling",
      E_FACING_TARGET: "spelling",
      E_FURN_AGAINST: "spelling",
      E_FURN_ROOM: "spelling",
      E_LAYOUT_REF: "spelling",
      E_PLACE_REF: "spelling",
      E_ROOF_WALL: "spelling",
      E_WALL_BETWEEN_ROOM: "spelling",
      W_SWING_ROOM_NOT_ADJACENT: "spelling",
    },
  },
  {
    producer: "src/fix-producers.ts#furnitureCategoryFix",
    stage: "compile",
    applicability: [MI],
    codes: { W_UNKNOWN_FURNITURE: null },
  },
  {
    producer: "src/elements/curved-jambs.ts#doorwayJambs",
    stage: "compile",
    applicability: [MA],
    codes: { E_ARC_DOORWAY_WIDTH: "arc-doorway-width" },
  },
  {
    producer: "src/attach-pos-fix.ts#attachPosFix",
    stage: "compile",
    applicability: [MA, MI],
    codes: { E_ATTACH_POS_RANGE: "attach-pos-range" },
    when: {
      [MA]: "no other wall meets the host between its ends and no column stands in front",
      [MI]: "another wall meets the host between its ends or a column stands in front",
    },
  },
  {
    producer: "src/datum.ts#heightRangeDiagnostic",
    stage: "compile",
    applicability: [MA],
    codes: { E_HEIGHT_RANGE: null },
  },
  {
    producer: "src/datum.ts#resolveOpeningHeights",
    stage: "compile",
    applicability: [MA],
    codes: { E_OPENING_ABOVE_WALL: null },
  },
  {
    producer: "src/datum.ts#sillFix",
    stage: "compile",
    applicability: [MA, MI],
    codes: { E_SILL_ABOVE_HEAD: null },
    when: {
      [MA]: "both heights are written the wrong way round and exchanging them fits the wall",
      [MI]: "the `sill` is dropped for the default one",
    },
  },
  {
    producer: "src/elements/wall.ts#resolveArcs",
    stage: "compile",
    applicability: [MA],
    codes: { E_ARC_RADIUS: "arc-radius-min" },
  },
  {
    producer: "src/elements/room.ts#solveRingArc",
    stage: "compile",
    applicability: [MA],
    codes: { E_ROOM_ARC_RADIUS: "arc-radius-min" },
  },
  {
    producer: "src/fix-producers.ts#openingMoveFix",
    stage: "compile",
    applicability: [MI],
    codes: { E_OPENING_NIB: "opening-move", E_OPENING_HOST_AMBIGUOUS: "opening-move" },
  },
  {
    producer: "src/fix-producers.ts#exteriorEdgeFix",
    stage: "compile",
    applicability: [MI, HP],
    codes: { E_OPENING_NO_SHARED_WALL: "opening-exterior-edge" },
    when: {
      [MI]: "a door moves between the two rooms or a window to the room's one exterior edge",
      [HP]: "a window on a room with two or more exterior edges",
    },
  },
  {
    producer: "src/fix-producers.ts#openingDatumFix",
    stage: "compile",
    applicability: [MI, HP],
    codes: { E_OPENING_DATUM: "opening-datum" },
    when: {
      [MI]: "a bare offset fits from an end or a parallel datum can be replaced",
      [HP]: "the position is missing or the offset or percentage needs a manual edit",
    },
  },
  {
    producer: "src/lint-fix-producers.ts#fixtureRotateFix",
    stage: "lint",
    applicability: [MA],
    codes: { W_FIXTURE_BACK_TO_ROOM: "fixture-back-to-room" },
  },
  {
    producer: "src/lint-fix-producers.ts#doorHingeFlipFix",
    stage: "lint",
    applicability: [MA],
    codes: { W_SWING_OBSTRUCTED: "door-swing-obstructed" },
  },
  {
    producer: "src/lint-fix-producers.ts#pocketRunFix",
    stage: "lint",
    applicability: [MA],
    codes: { W_POCKET_RUN: "pocket-run" },
  },
  {
    producer: "src/lint/doorway-move.ts#doorwayMoveFix",
    stage: "lint",
    applicability: [MI],
    codes: { W_DOORWAY_BLOCKED: "doorway-move" },
  },
  {
    producer: "src/lint-fix-producers.ts#dimSwapFix",
    stage: "lint",
    applicability: [MA],
    codes: { W_DIM_INSIDE: "dim-inside" },
  },
  {
    producer: "src/lint-fix-producers.ts#dimBumpFix",
    stage: "lint",
    applicability: [MA],
    codes: { W_DIM_OVERLAP: "dim-overlap" },
  },
  {
    producer: "src/lint-fix-producers.ts#dimTextFix",
    stage: "lint",
    applicability: [MI],
    codes: { W_DIM_TEXT_MISMATCH: "dim-text-mismatch" },
  },
  {
    producer: "src/lint/rules/alias-match.ts",
    stage: "lint",
    applicability: [MA],
    codes: { W_ALIAS_MATCH: "alias-uses" },
  },
  {
    producer: "src/lint/rules/footprint.ts",
    stage: "lint",
    applicability: [MI],
    codes: { W_FOOTPRINT_TRANSPOSED: "footprint-transposed" },
  },
  {
    producer: "src/lint/rules/room-past-roof.ts",
    stage: "lint",
    applicability: [MA],
    codes: { W_ROOM_PAST_ROOF: "room-past-roof" },
  },
  {
    producer: "src/lint/rules/furniture-relations.ts",
    stage: "lint",
    applicability: [MI],
    codes: { W_SEAT_DRAWN_TWICE: "seat-drawn-twice" },
  },
  {
    producer: "src/while-fix.ts#proveWhileFixes",
    stage: "fix",
    applicability: [MA, MI],
    codes: { W_WHILE_DEPRECATED: "while-to-for" },
    when: { [MA]: "outside any component", [MI]: "inside a component" },
  },
];

/** The applicabilities in the order `applyFixes` ranks them, most confidently applicable first. */
export const APPLICABILITY_ORDER: readonly Applicability[] = [MA, MI, HP, "unspecified"];

/** One applicability's codes, sorted, each with its row's stage and, for a two-tier row, when. */
export interface FixableGroup {
  applicability: Applicability;
  codes: { code: string; stage: FixStage; when?: string }[];
}

/**
 * {@link FIX_PRODUCERS} grouped by applicability ({@link APPLICABILITY_ORDER}; an applicability no
 * producer declares is left out). A code whose fix can carry two applicabilities is in both groups.
 * A code is declared by one row (the test holds it).
 */
export function fixableCodes(producers: readonly FixProducer[] = FIX_PRODUCERS): FixableGroup[] {
  return APPLICABILITY_ORDER.flatMap((applicability) => {
    const codes = producers
      .filter((p) => p.applicability.includes(applicability))
      .flatMap((p) =>
        Object.keys(p.codes).map((code) => {
          const when = p.when?.[applicability];
          return { code, stage: p.stage, ...(when !== undefined ? { when } : {}) };
        }),
      )
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    return codes.length > 0 ? [{ applicability, codes }] : [];
  });
}
