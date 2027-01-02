/**
 * The `x` and `y` fields that are not absolute plan positions (card RM9.580; the move law in
 * `test/helpers/hostile-laws.ts`).
 *
 * The move law holds every field named `x` or `y` to exactly the move along its axis: a position
 * that comes back unchanged is the old position. A field listed here is measured from something
 * that moves with the plan, so it may also stay as it is; it is still held to "nothing, or the
 * move along one axis". Keyed by `parent.key`, each with what it is measured from.
 */
export const RELATIVE_FIELDS: Readonly<Record<string, string>> = {
  "step.x": "`symmetry.repeats[].step` is the offset from one repeat to the next",
  "step.y": "`symmetry.repeats[].step` is the offset from one repeat to the next",
};

/**
 * The parts of a result that are written in a placed component's own coordinates, by the path that
 * leads to them, each with what it is measured from. The same field names hold plan positions
 * elsewhere in the same result, so these are excused by path and never by name.
 */
export const RELATIVE_PATHS: readonly { readonly path: RegExp; readonly why: string }[] = [
  {
    path: /\.components\[\d+\]\.body\./,
    why: "Plan JSON's `components[].body` is the component's own body, measured from its origin; `instances[].at` and the flattened rows hold the plan positions, and move",
  },
];

/**
 * Numbers as large as a position of the table's plans that are not one, each with what it is.
 * Every other number of that size has to change when the plan moves (`MoveOptions.fixed`,
 * `test/helpers/hostile-laws.ts`): the plans stand 200 m from the origin, so a result that still
 * reads `200000` after a move is the old drawing. A new entry needs the same proof as these: the
 * place the number is computed, and that it is a size.
 */
export const FIXED_NUMBERS: Readonly<Record<string, string>> = {
  "201000":
    "`takeoffSummary().quantities.walls[].length_face_mm` of the 16-room chain: both faces of its exterior wall add up to 201 m (and the same cell in `takeoffCsv` and the CLI's and the MCP tool's takeoff)",
  "622857.8601":
    "the height of the DXF's active viewport (group 40 of the `*Active` VPORT record) on the long-argument row: the drawing is as wide as its 15 thousand character label",
  "793518.055859375":
    "the same width before it is written, `Scene.width` on the long-argument row (a size, in `src/scene.ts`)",
  "392159.0279296875":
    "`Scene.chrome.margin.right` on the long-argument row: how far its 15 thousand character room label reaches past the plan",
  "395159.0279296875":
    "`Scene.chrome.margin.left` on the long-argument row: the same label's reach on the other side, past a room 3000 wide",
  "793518.06":
    "the width of the SVG's `viewBox` and its background on the long-argument row: the sheet is as wide as its 15 thousand character room label, centred in the room",
};
