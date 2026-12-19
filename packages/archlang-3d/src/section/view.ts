/**
 * One section or elevation of a plan as data (card DS13): its bands and lines, and what it leaves out or
 * assumes (ADR 0030 decision 5). No style, no annotation and no drawing; those read this.
 *
 * Not exported from the package yet: the command that draws it settles the shape first.
 */
import type { CollectedMesh } from "../mesh/build.js";
import type { Assumption } from "../scene3d/types.js";
import { type Band, bandsOf, classOf, rawEnvelope, type View } from "./envelope.js";
import { linesOf, SMOOTH_DEG, type ViewLine } from "./lines.js";

export interface SectionView {
  view: View;
  /** Bottom to top. */
  bands: Band[];
  lines: ViewLine[];
  /** The mesh's ledger (the Scene3D's with it), then what no view shows. */
  assumptions: Assumption[];
}

const MM = 1000;

/** What every view of this mesh leaves out or assumes, beyond the mesh's own ledger. */
function viewLedger({ mesh, solids, leftOut }: CollectedMesh): Assumption[] {
  const out: Assumption[] = [];
  const row = (kind: string, id: string | undefined, field: string, value: unknown, rule: string): void => {
    out.push({ kind, ...(id === undefined ? {} : { id }), field, value, provenance: "default", rule });
  };
  row("view", undefined, "smooth_angle_deg", SMOOTH_DEG, "section-smooth-angle-default");
  if (solids.some((s) => s.kind === "floor"))
    row("floor", undefined, "finish", "omitted", "section-omits-floor-finish");
  const pieces = mesh.nodes.filter((n) => n.kind === "furniture").length;
  if (pieces > 0) row("furniture", undefined, "pieces", { omitted: pieces }, "section-omits-furniture");
  // A stair's and a roof's parts are one thing left out; `leftOut` is in build order, one entry a node.
  const said = new Set<string>();
  const once = (kind: string, id: string, field: string, rule: string): void => {
    const k = `${rule}\n${field}\n${id}`;
    if (said.has(k)) return;
    said.add(k);
    row(kind, id, field, "omitted", rule);
  };
  const omitted = out.length > 1 || leftOut.length > 0;
  if (omitted)
    row("view", undefined, "left_out", "hides nothing: what stands behind it shows", "section-left-out-hides-nothing");
  if (mesh.nodes.some((n) => n.part === "glass")) row("view", undefined, "glass", "opaque", "section-glass-opaque");
  for (const l of leftOut) {
    const at = `(L${l.level})`;
    if (l.why === "demolished") once(l.kind, l.id, `demolished${at}`, "section-omits-demolished");
    else if (l.why === "above-lowest-top")
      row(
        l.kind,
        l.id,
        `above_mm${at}`,
        { omitted: "the part under the roof's slope", from: (l.from ?? 0) / MM, to: (l.to ?? 0) / MM },
        "section-omits-top-under-slope",
      );
    else if (l.kind === "stair") once("stair", l.id, `geometry${at}`, "section-omits-stairs");
    else if (l.kind === "roof") once("roof", l.id, `planes${at}`, "section-omits-sloped-roof");
    else if (classOf(l.kind) !== null) once(l.kind, l.id, `shape${at}`, "section-omits-not-collected");
  }
  return out;
}

/** What `view` shows of the plan whose mesh and solids were collected (`collectMesh`). */
export function sectionView(of: CollectedMesh, view: View): SectionView {
  const raw = rawEnvelope(of.solids, view);
  return { view, bands: bandsOf(raw), lines: linesOf(raw), assumptions: [...of.mesh.assumptions, ...viewLedger(of)] };
}
