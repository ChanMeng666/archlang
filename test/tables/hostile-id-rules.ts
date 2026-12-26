/**
 * What a field that holds ids may hold besides an id (card RM9.580; the id law in
 * `test/helpers/hostile-laws.ts`).
 *
 * The law finds the id fields itself: a field is one as soon as a value of it, on any row of the
 * hostile-input table, is an id of that row's plan. Most of the rows below exist only because one
 * row names its elements `top`, `left`, `in`, `out` and `exterior` on purpose, which makes a
 * field of edge or enum words look like an id field. A rule is keyed by the field's own name,
 * whatever object holds it, or by both (`rows.name`) where the rule is for one object's field alone.
 */

import { REL_ALIGNS } from "../../src/ast.js";
import type { KeyRule } from "../helpers/hostile-laws.js";

const oneOf = (why: string, words: readonly string[]): KeyRule => ({ why, allows: (v) => words.includes(v) });
/** A lower-case word of a fixed or author-chosen vocabulary. */
const word = (why: string): KeyRule => ({ why, allows: (v) => /^[a-z][a-z0-9_]*$/.test(v) });

export const ID_RULES: Readonly<Record<string, KeyRule>> = {
  between: oneOf("the far side of an entrance is the word `exterior`, never a room", ["exterior"]),
  "edges.between": {
    why: "an access edge's far side is `exterior`, or empty where the edge is no way in and says why (`onto`, `closedGround`)",
    allows: (v, _ids, _words, edge) =>
      v === "exterior" || (v === "" && !!edge && ("onto" in edge || "closedGround" in edge)),
  },
  from: oneOf("Plan JSON writes the outside of an entrance edge as `exterior`", ["exterior"]),
  edge: oneOf("a rectangle's edge, by name; an edge is never an element", ["top", "bottom", "left", "right"]),
  align: oneOf("the edge a room is lined up on, by name (`describe --facts provenance`), never an element", REL_ALIGNS),
  hinge: oneOf("the hinge side of a leaf", ["left", "right"]),
  swing: oneOf("the side a leaf sweeps", ["in", "out"]),
  category: word("a wall's or a piece's category is the author's word (`exterior`, `partition`, `bed`)"),
  hostCategory: word("the category of the wall an opening stands in"),
  wall: {
    why: "an opening's `wall` clause names a wall id or the category of a wall the plan has",
    allows: (v, _ids, words) => words.wallCategories.has(v),
  },
  uses: word("a room use from the `uses` vocabulary"),
  label: { why: "a label is the author's text, and a completion item's label is a keyword", allows: () => true },
  extra_connections: {
    why: "`checkGraph` on a plan of several storeys names a room as `L<storey>/<id>`",
    allows: (v, ids) => /^L\d+\//.test(v) && ids.has(v.slice(v.indexOf("/") + 1)),
  },
  name: {
    why: "`impact` names a changed element by its id, or by a phrase when it has none to give (`the exterior wall derived from the rooms`), and a step of its `why` chain by the `let` or the component parameter it went through",
    allows: (v, _ids, words) => v.includes(" ") || words.lets.has(v) || words.params.has(v),
  },
  "rows.name": {
    why: "a schedule row prints the label, and the id of a room or surface with none or an empty one (`roomSchedule`)",
    allows: (v, _ids, words) => words.labels.has(v),
  },
  type: word("a Plan JSON edge type (`interior`, `front`)"),
};

/** Objects whose own keys are ids: an adjacency map from a room id to its neighbours. */
export const ID_MAPS: ReadonlySet<string> = new Set(["input_graph"]);
