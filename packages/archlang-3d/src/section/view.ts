/**
 * One section or elevation of a plan as data (card DS13): its bands and lines, and what it leaves out or
 * assumes (ADR 0030 decision 5). No style, no annotation and no drawing: `draw.ts` reads this.
 */
import type { CollectedMesh } from "../mesh/build.js";
import { CHEEK, type LeftOut, type Solid } from "../mesh/solids.js";
import type { Assumption, Um } from "../scene3d/types.js";
import { SECTION_WAIST_MM } from "../mesh/stair.js";
import { isRoofWindow, ROOF_BUILDUP_MM } from "../mesh/roof.js";
import { type Band, bandsOf, classOf, type RawEnvelope, rawEnvelope, type View } from "./envelope.js";
import type { LeftStair } from "./foot.js";
import { linesOf, type SameArc, SMOOTH_DEG, type ViewLine } from "./lines.js";

export interface SectionView {
  view: View;
  /** Bottom to top. */
  bands: Band[];
  lines: ViewLine[];
  /** Where the section exposes the building below ground, also used to crop the lines. */
  dug: Array<[Um, Um]>;
  /** The mesh's ledger (the Scene3D's with it), then what no view shows. */
  assumptions: Assumption[];
}

const MM = 1000;

interface Range {
  from: number;
  to: number;
  first: LeftOut;
}
/** An element of one storey, whatever part of it: a window's frame, glass and sill are one window. */
const elementOf = (e: { level: number; kind: string; id: string }): string => `${e.level}\n${e.kind}\n${e.id}`;
/** What each element loses under a sloped roof, over all its parts. */
function underSlope(leftOut: readonly LeftOut[]): Map<string, Range> {
  const out = new Map<string, Range>();
  for (const l of leftOut) {
    if (l.why !== "under-slope") continue;
    const [from, to] = [l.from ?? 0, l.to ?? 0];
    const had = out.get(elementOf(l));
    if (had) [had.from, had.to] = [Math.min(had.from, from), Math.max(had.to, to)];
    else out.set(elementOf(l), { from, to, first: l });
  }
  return out;
}

/** Whether a wall, a post, a door or a window of storey `level` is among `solids`. */
export const standsOn = (solids: readonly Solid[], level: number): boolean =>
  solids.some((s) => s.level === level && ["wall", "column", "door", "window", "opening"].includes(s.kind));

/**
 * What a view of this mesh leaves out or assumes, beyond the mesh's own ledger: what every view does, the stairs
 * this one leaves out (`left`, `leftOutOf`) and, where it draws one, the waist it assumes (`draws.stairs`) and the
 * thickness of a pitched roof (`draws.roofs`).
 */
function viewLedger(
  { mesh, solids, leftOut, roofStops }: CollectedMesh,
  left: readonly LeftStair[],
  draws: { stairs: boolean; plinths: number; roofs: boolean },
): Assumption[] {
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
  const omitted = out.length > 1 || leftOut.length > 0 || left.length > 0;
  if (omitted)
    row("view", undefined, "left_out", "hides nothing: what stands behind it shows", "section-left-out-hides-nothing");
  if (mesh.nodes.some((n) => n.part === "glass" && n.kind !== "roof") || windowsIn(solids).size > 0)
    row("view", undefined, "glass", "opaque", "section-glass-opaque");
  for (const r of roofStops) {
    const at = `(L${r.level})`;
    row(
      "roof",
      r.roof,
      `${r.dormer ? `dormer_${r.dormer}_` : ""}walls_stop_mm${at}`,
      r.at / MM,
      "section-one-height-under-roof",
    );
    if (r.inside && !r.dormer)
      row("roof", r.roof, `storey${at}`, { omitted: "what ends at the roof" }, "section-storey-inside-roof");
  }
  const cut = underSlope(leftOut);
  // A roof whose planes are left out is left out whole, its cheeks with it; where the view leaves it out, by the row
  // that says why.
  const crossed = new Set(left.flatMap((l) => (l.kind === "roof" && !l.part ? [`${l.id}(L${l.level})`] : [])));
  const undrawn = new Set([
    ...crossed,
    ...leftOut
      .filter((l) => l.kind === "roof" && l.part !== CHEEK && !isRoofWindow(l))
      .map((l) => `${l.id}(L${l.level})`),
  ]);
  for (const l of leftOut) {
    const at = `(L${l.level})`;
    if (l.why === "demolished") once(l.kind, l.id, `demolished${at}`, "section-omits-demolished");
    else if (l.why === "under-slope") {
      const { from, to, first } = cut.get(elementOf(l)) as Range;
      if (first !== l) continue;
      const opening = l.kind !== "wall" && l.kind !== "column";
      const whole = !solids.some((s) => elementOf(s) === elementOf(l));
      row(
        l.kind,
        l.id,
        `above_mm${at}`,
        { omitted: whole ? "all of it" : "the part above", from: from / MM, to: to / MM },
        opening ? "section-omits-opening-under-slope" : "section-omits-top-under-slope",
      );
    } else if (l.kind === "stair") once("stair", l.id, `geometry${at}`, "section-omits-stairs");
    else if (isRoofWindow(l)) once("roof_window", l.id, `geometry${at}`, "section-omits-roof-window");
    else if (l.kind === "roof" && l.part === CHEEK && !undrawn.has(`${l.id}${at}`))
      once("roof", l.id, `cheeks${at}`, "section-omits-roof-cheek");
    else if (l.kind === "roof" && crossed.has(`${l.id}${at}`)) continue;
    else if (l.kind === "roof") once("roof", l.id, `planes${at}`, "section-omits-sloped-roof");
    else if (classOf(l.kind) !== null) once(l.kind, l.id, `shape${at}`, "section-omits-not-collected");
  }
  // A stair not drawn at all, rather than half drawn (card DS15): one row a stair, with why.
  for (const l of left) {
    const at = `(L${l.level})`;
    if (l.kind === "stair") row("stair", l.id, `geometry${at}`, { omitted: l.why }, "section-omits-stairs");
    else if (l.kind === "roof" && l.part) once("roof", l.id, `dormer_sides${at}`, "section-omits-roof-cheek");
    else if (l.kind === "roof") row("roof", l.id, `planes${at}`, { omitted: l.why }, "section-omits-sloped-roof");
    else if (l.kind === "window" && l.part) once("roof_window", l.id, `geometry${at}`, "section-omits-roof-window");
    else row(l.kind, l.id, `shape${at}`, { omitted: l.why }, "section-omits-not-collected");
  }
  if (draws.stairs) row("stair", undefined, "waist_mm", SECTION_WAIST_MM, "section-stair-waist-default");
  if (draws.plinths > 0) row("stair", undefined, "plinths", draws.plinths, "section-stair-plinth-assumed");
  if (draws.roofs)
    row("roof", undefined, "drawn_thickness_mm", { vertical: ROOF_BUILDUP_MM }, "section-roof-buildup-default");
  return out;
}

/** The plan with its pitched roofs and the walls up to them (`CollectedMesh.sloped`), as `sectionView` reads one. */
export const withRoofs = (of: CollectedMesh): CollectedMesh | undefined =>
  of.sloped && { mesh: of.mesh, ...of.sloped, roofStops: [], sloped: of.sloped, down: of.down };

/** The same with what is built round those roofs (`CollectedMesh.detailed`); `undefined` where nothing is. */
export const withDetails = (of: CollectedMesh): CollectedMesh | undefined =>
  of.detailed && { mesh: of.mesh, ...of.detailed, roofStops: [], sloped: of.detailed, down: of.down };

/** The part of a roof that is none of its planes a solid is of (`Solid.whole`): a dormer's side or a roof window. */
const isDetail = (s: { key: string; whole?: string }): boolean => s.whole !== undefined && s.whole !== s.key;

/** The roof windows among `solids`, by storey and id. */
export const windowsIn = (solids: readonly Solid[]): Set<string> =>
  new Set(solids.flatMap((s) => (isDetail(s) && s.kind === "window" ? [`${s.id}(L${s.level})`] : [])));

/** The stretches along which the plane cuts something standing in the ground: there the earth is dug out. */
function dugOut(bands: readonly Band[], ground: Um): Array<[Um, Um]> {
  // A cell a sloping foot leans (`Cell.top`) spans the most it spans at either end.
  const of = (c: Band["cells"][number]): [Um, Um] =>
    c.top ? [Math.min(c.u0, c.top.u0), Math.max(c.u1, c.top.u1)] : [c.u0, c.u1];
  const spans = bands
    .filter((b) => b.z0 < ground)
    .flatMap((b) => b.cells.flatMap((c): Array<[Um, Um]> => (c.cut && c.cls === "structure" ? [of(c)] : [])))
    .sort((a, b) => a[0] - b[0]);
  const out: Array<[Um, Um]> = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Positive overlap with one of the sorted disjoint excavations, including a leaning face. */
function exposed(c: Band["cells"][number], dug: readonly [Um, Um][]): boolean {
  const left = Math.min(c.u0, c.top?.u0 ?? c.u0);
  const right = Math.max(c.u1, c.top?.u1 ?? c.u1);
  let lo = 0;
  let hi = dug.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (dug[mid]![1] <= left) lo = mid + 1;
    else hi = mid;
  }
  return lo < dug.length && dug[lo]![0] < right;
}

/**
 * What `view` shows of the plan whose mesh and solids were collected (`collectMesh`). Of a plan with a pitched roof it
 * is the view without it, everything under it stopped at one height; `withRoofs` gives the plan the roof is drawn of.
 */
export function sectionView(
  of: CollectedMesh,
  view: View,
  sameArc?: SameArc,
  raw = rawEnvelope(of.solids, view),
  ground = Number.NEGATIVE_INFINITY,
): SectionView {
  const bands = bandsOf(raw);
  const dug = view.kind === "section" ? dugOut(bands, ground) : [];
  // One pass over the same pieces as the drawing. A plinth shares its stair's
  // key but has no foot. Only a visible part warrants a construction note.
  const plinths = new Set<string>();
  let stairs = false;
  let roofs = false;
  for (const [i, b] of raw.bands.entries()) {
    if (b.z1 <= ground && !dug.length) continue;
    for (const [j, p] of b.pieces.entries()) {
      const { s } = raw.solids[p.solid]!;
      if (s.kind !== "stair" && s.whole === undefined) continue;
      if (b.z1 <= ground && !exposed(bands[i]!.cells[j]!, dug)) continue;
      if (s.kind === "stair") {
        if (s.foot) stairs = true;
        else plinths.add(s.key);
      }
      if (s.whole !== undefined) roofs = true;
    }
  }
  const draws = { stairs, roofs, plinths: plinths.size };
  return {
    view,
    bands,
    dug,
    lines: linesOf(raw, sameArc),
    assumptions: [...of.mesh.assumptions, ...viewLedger(of, raw.left ?? [], draws)],
  };
}
