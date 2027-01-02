/**
 * How much of a walled face its rooms cover, for `lint()`.
 * Apart because the playground's compiler and describe chunks take whole files (`src/compile-path.ts`, `src/describe-path.ts`), and neither reads this.
 */
import type { Point } from "../ast.js";
import type { GridBox } from "../geometry/grid-index.js";
import { roomExtent } from "../geometry/room-ring.js";
import {
  type BoundaryPiece,
  boxesMeet,
  MAX_NET_CURVES,
  type NetAreaAdmit,
  netAreaPairWork,
  netAreaProbeWork,
  pieceCount,
  type RoomRegion,
  roomRegion,
  splitCurves,
} from "./net-area.js";
import { floorBoundary } from "./region-boundary.js";
import type { WallFace, WallFaces, FaceRoom, FaceCover, FacePiece } from "./wall-faces.js";

// The actual face, its storey's other faces, and what covered them. Keep references only.
// A split can then be measured with the other version's cover without another wall join.
interface FloorMeasurement {
  wf: WallFaces;
  fi: number;
  cover: readonly FaceRoom[];
}

const measured = new WeakMap<Pick<WallFace, "curves">, FloorMeasurement>();

export function floorMeasurement(face: Pick<WallFace, "curves">): FloorMeasurement | undefined {
  return measured.get(face);
}

/** Each cover element's extent, once: every face of a storey is held against every element of its cover. */
const EXTENTS = new WeakMap<FaceRoom, GridBox>();

const extentOf = (r: FaceRoom): GridBox => {
  let box = EXTENTS.get(r);
  if (!box) {
    box = roomExtent(r);
    EXTENTS.set(r, box);
  }
  return box;
};

/**
 * How much of face `fi` no room covers, and which rooms border what is left — or `null`
 * when the face is not measured (too many curves, or a figure out of range). `pieces`, when
 * given, receives every piece of the unassigned floor's boundary the measurement counted
 * (`src/analyze/unassigned-pieces.ts` reads them); the figures are the same either way. `admit`,
 * when given, is offered each count of the work in reads before that work runs: the split's pair
 * tests, then the walk over the pieces the split really made. It answers whether that may run, and
 * a refusal is `"unafforded"`. Without it the caller relies on `FACE_BUDGET_CAPS`.
 */
export function faceCover(
  wf: WallFaces,
  fi: number,
  rooms: readonly FaceRoom[],
  pieces?: FacePiece[],
): FaceCover | null;

export function faceCover(
  wf: WallFaces,
  fi: number,
  rooms: readonly FaceRoom[],
  pieces: FacePiece[],
  admit: NetAreaAdmit,
): FaceCover | null | "unafforded";

export function faceCover(
  wf: WallFaces,
  fi: number,
  rooms: readonly FaceRoom[],
  pieces?: FacePiece[],
  admit?: NetAreaAdmit,
): FaceCover | null | "unafforded" {
  const f = wf.faces[fi]!;
  if (!(f.area > 0)) return null;
  const regions: Array<{ k: number; reg: RoomRegion }> = [];
  rooms.forEach((r, k) => {
    // The region's own box, read before the region is built: most of a storey's rooms are nowhere near one face.
    if (!boxesMeet(extentOf(r), f.box, 0)) return;
    const reg = roomRegion(r);
    if (!(reg.gross > 0)) return;
    if (r.except?.length) {
      const cuts = r.except.map((poly) => roomRegion({ at: r.at, size: r.size, poly }));
      const inside = reg.inside;
      reg.inside = (p) => inside(p) && !cuts.some((cut) => cut.inside(p));
      for (const cut of cuts) {
        reg.insideCost += cut.insideCost;
        for (const c of cut.curves) reg.curves.push(c);
      }
    }
    regions.push({ k, reg });
  });
  const curves = [...f.curves];
  const owner: number[] = f.curves.map(() => -1);
  for (const { k, reg } of regions) {
    for (const c of reg.curves) {
      curves.push(c);
      owner.push(k);
    }
  }
  if (curves.length > MAX_NET_CURVES) return null;
  if (admit && !admit(netAreaPairWork(curves.length))) return "unafforded";
  const splits = splitCurves(curves);
  // A probe meets the loops of one cell, then every region: its box, and the edges its inside test reads.
  const insideCost = regions.reduce((n, { reg }) => n + 1 + reg.insideCost, 0);
  let paidPieces: number | undefined;
  if (admit) {
    paidPieces = pieceCount(splits);
    if (!admit(netAreaProbeWork(paidPieces, Math.max(1, wf.budget.loopsPerCell), insideCost))) return "unafforded";
  }
  const covers = ({ reg }: { reg: RoomRegion }, p: Point): boolean => {
    wf.work.coverTests++;
    return reg.inside(p);
  };
  const bordering = new Set<number>();
  let refused = false;
  const unassigned = floorBoundary(
    curves,
    (p) => wf.faceAt(p) === fi && !regions.some((r) => covers(r, p)),
    { x: f.box.minX, y: f.box.minY },
    (piece: BoundaryPiece) => {
      const k = owner[piece.curve]!;
      if (k >= 0) bordering.add(k);
      pieces?.push({ piece, curve: curves[piece.curve]!, owner: k });
    },
    splits,
    admit &&
      ((visits) => {
        refused = !admit(visits);
        return !refused;
      }),
    paidPieces === undefined ? undefined : { paid: paidPieces },
  );
  if (refused) return "unafforded";
  const eps = 1e-9 * f.area + 1e-3;
  if (!Number.isFinite(unassigned) || unassigned < -eps || unassigned > f.area + eps) return null;
  // A proposed fix or a comparison supplies its own allowance. Neither replaces the original.
  if (pieces && !admit && unassigned > 0) measured.set(f, { wf, fi, cover: rooms });
  return {
    area: f.area,
    unassigned: Math.min(f.area, Math.max(0, unassigned)),
    bordering: [...bordering].sort((a, b) => a - b),
  };
}

/**
 * The floor of `r` inside face `fi` (mm²), or `null` when it is not measured: too many curves, or `admit` refused
 * a count of the work, offered as {@link faceCover} offers its own.
 */
export function roomInFace(wf: WallFaces, fi: number, r: FaceRoom, admit: NetAreaAdmit): number | null {
  const { box, curves: walls } = wf.faces[fi]!;
  const reg = roomRegion(r);
  const curves = [...walls, ...reg.curves];
  if (curves.length > MAX_NET_CURVES || !admit(netAreaPairWork(curves.length))) return null;
  const splits = splitCurves(curves);
  const pieces = pieceCount(splits);
  if (!admit(netAreaProbeWork(pieces, Math.max(1, wf.budget.loopsPerCell), 1 + reg.insideCost))) return null;
  const inside = (p: Point): boolean => wf.faceAt(p) === fi && reg.inside(p);
  const area = floorBoundary(curves, inside, { x: box.minX, y: box.minY }, undefined, splits, admit, { paid: pieces });
  return Number.isFinite(area) ? area : null;
}
