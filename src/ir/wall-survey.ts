/**
 * Measured walls in one storey. Convert a group before hosting, then read the final
 * bands once in storey coordinates, before cuts. The step meter prepays group entries,
 * runs and segments before materialisation, then the box index and each candidate pair.
 */
import { distanceBetween, translated } from "../algebra/coordinates.js";
import type { Point, WallNode } from "../ast.js";
import { diag } from "../diag.js";
import { ownedSpan } from "../diagnostic-owner.js";
import { type Diagnostic, MAX_DIAGNOSTICS, type Span } from "../diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS, elementSite, stepSite } from "../expr.js";
import { tp } from "../frame.js";
import { inverse } from "../frame-inverse.js";
import { isOpenBoundary } from "../geometry.js";
import { type BandFaces, PointInterner, wallBand } from "../geometry/band.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import { cross2, dot2, meetLines, perp, sub2 } from "../geometry/intersect.js";
import { FACE_RUN_STEPS, type MeasuredRun, wallAxes } from "../geometry/wall-by-face.js";
import { wordSpanOf } from "../id-spans.js";
import { maxOf, minOf } from "../many.js";
import { atDblDig, fmtMessage, MODEL_RANGE_MM, plainDigits, snapToGrid } from "../num-format.js";
import { sortSteps } from "../room-tiling.js";
import { type Entry, stampProvenance } from "./expand.js";
import { wallEndsOf, wallFaceSupports } from "./side-tables.js";
import type { ResolvedElement, RWall } from "./types.js";

interface Source {
  entry?: Entry;
  wall: RWall;
  written: readonly Point[];
  covered?: [boolean, boolean];
  thinner?: [Source?, Source?];
  corners: [Source?, Source?];
  /** The measured walls resolved with it, this one as its own frame has it, and its run as written there. */
  group?: readonly Source[];
  local?: RWall;
  face?: RWall["_face"];
}

type End = 0 | 1;
const ends = [0, 1] as const;
const OVERRUN_EPS_MM = 1e-6;
const pointSpan = (s: Source, index: number): Span | undefined => {
  const node = s.entry?.node;
  const p = node?.kind === "wall" && node.points[index];
  return (p && wordSpanOf(p)) || s.wall.span;
};

/** Charge for the fixed words, up to ten bounded measurements, the spans and provenance. */
function prepay(s: Source, other?: Source): void {
  const frame = s.entry?.frame;
  const placement = frame ? 3 * frame.prefix.length + frame.component.length + s.wall.id.length : 0;
  const files = (s.entry?.file?.length ?? 0) + ((other ?? s).entry?.file?.length ?? 0);
  chargeSteps(DIAGNOSTIC_STEPS + 640 + placement + files);
}

function report(out: Diagnostic[], s: Source, d: Diagnostic, other?: Source, span?: Span): void {
  const entry = s.entry;
  const id = entry?.frame && s.wall.id === entry.id ? `${entry.frame.prefix}.${entry.id}` : s.wall.id;
  if (d.span) d.span = ownedSpan(d.span, { id });
  const relatedFile = (other ?? s).entry?.file;
  const stamped = stampProvenance(d, entry?.frame, entry?.file);
  if (span)
    stamped.relatedSpans = [
      {
        span,
        message: other ? "Other wall at this joint" : "Wall thickness",
        ...(relatedFile === undefined ? {} : { file: relatedFile }),
      },
      ...(stamped.relatedSpans ?? []),
    ];
  out.push(stamped);
}

const cornerMessage = "These wall faces cannot form the requested corner";
const cornerHint = "Check sides and joint coordinates or write both walls by centreline.";

/** A new grid can change the thickness itself. Only quote a pitch that preserves the
 * written literal and puts its half on the grid. An expression may read snapped datums. */
function gridHint(grid: number, thickness: WallNode["thickness"]): string {
  if (thickness.t === "num") {
    const width = thickness.value;
    const candidate = (pitch: number) =>
      pitch >= 1e-6 && snapToGrid(width, pitch) === width && snapToGrid(width / 2, pitch) === width / 2
        ? pitch
        : undefined;
    const half = Math.min(grid, width) / 2;
    const pitch = candidate(half) ?? candidate(half / 2);
    if (pitch) return `Use a finer grid such as \`grid ${pitch}\` or turn snapping off.`;
  }
  return "Use a finer grid that divides half the new snapped thickness or turn snapping off.";
}

export function wallSurvey(
  grid: number,
  entryOf: ReadonlyMap<ResolvedElement, Entry>,
  diagnostics: Diagnostic[],
  ownerOf: Map<Diagnostic, Entry>,
) {
  const sources = new Map<Entry, Source>();
  let jointNumber = 0;
  const mark = (wall: RWall, end: End, joint: number) => {
    const which = end ? "end" : "start";
    wall._step ??= {};
    wall._step[which] = true;
    wall._step.joints ??= {};
    wall._step.joints[which] = joint;
  };
  function convert(entries: readonly Entry[], onFailure?: () => void): void {
    chargeSteps(2 * entries.length);
    const runs: MeasuredRun[] = [];
    const group: Source[] = [];
    for (const e of entries) {
      if (e.node.kind !== "wall" || !e.node.face || e.resolved?.kind !== "wall" || e.poisoned) continue;
      stepSite(e.node.span, e.file, e.frame);
      chargeSteps(FACE_RUN_STEPS + 16);
      const w = e.resolved;
      if (!(w.thickness > 0)) continue; // The ordinary wall resolver owns E_WALL_THICKNESS.
      runs.push({
        points: w.points,
        thickness: w.thickness,
        side: e.node.face.side,
        demolished: w.status === "demolish",
      });
      group.push({ entry: e, wall: w, written: w.points, corners: [] });
    }
    const result = wallAxes(runs, grid);
    if ("error" in result) {
      onFailure?.();
      const { error, at, other } = result;
      const s = group[at.run]!;
      const node = s.entry!.node as WallNode;
      stepSite(node.span, s.entry?.file, s.entry?.frame);
      prepay(s, other && group[other.run]);
      const span = pointSpan(s, at.end);
      const before = diagnostics.length;
      if (error === "grid") {
        const half = fmtMessage(s.wall.thickness / 2);
        report(
          diagnostics,
          s,
          diag(
            "E_WALL_FACE_GRID",
            `The wall axis would be ${half} mm off the measured face, between grid lines`,
            span,
            { hints: [gridHint(grid, node.thickness)] },
          ),
          undefined,
          node.thicknessSpan,
        );
      } else if (error === "range") {
        report(
          diagnostics,
          s,
          diag(
            "E_OUT_OF_RANGE",
            `Measured wall coordinates, length and band must stay within ±${MODEL_RANGE_MM} mm`,
            span,
          ),
        );
      } else if (error === "shape") {
        report(
          diagnostics,
          s,
          diag("E_WALL_FACE", "A measured face needs two distinct points on one horizontal or vertical run", span),
        );
      } else if (other) {
        const peer = group[other.run]!;
        const side = node.face!.side === "right" ? "left" : "right";
        report(
          diagnostics,
          s,
          diag("E_WALL_FACE_CORNER", cornerMessage, span, {
            hints: [error === "side" ? `Check the measured side. Try \`face ${side}\` on this wall.` : cornerHint],
          }),
          peer,
          pointSpan(peer, other.end),
        );
      }
      // The ordinary range pass owns an element it drops, including its sole range error.
      if (diagnostics.length > before) ownerOf.set(diagnostics[before]!, s.entry!);
      return;
    }
    const stepped = result.axes.some((a) => a.thinner);
    for (const [i, axis] of result.axes.entries()) {
      const s = group[i]!;
      const e = s.entry!;
      s.wall.points = axis.points;
      s.wall._measured = true;
      s.group = group;
      s.local = s.wall;
      s.face = { side: runs[i]!.side, points: s.written };
      if (stepped) s.wall._face = s.face;
      s.covered = axis.covered;
      if (e.frame) s.written = s.written.map((p) => tp(e.frame!, p));
      for (const k of ends) {
        const step = axis.thinner?.[k];
        if (step) {
          const thin = group[step.run]!;
          s.thinner ??= [];
          s.thinner[k] = thin;
          mark(s.wall, k, ++jointNumber);
          mark(thin.wall, step.end, -jointNumber);
        }
        const joint = axis.corners[k];
        if (joint) s.corners[k] = group[joint.run];
      }
      sources.set(e, s);
    }
  }

  function check(walls: readonly RWall[]): void {
    if (!walls.length || sources.size === 0) return;
    chargeSteps(3 * walls.length);
    let measured = false;
    const list: Source[] = [];
    for (const w of walls) {
      const entry = entryOf.get(w);
      const s = entry && sources.get(entry);
      if (s) {
        measured = true;
        s.wall = w; // The instance's carried wall, with its final id and ends.
      }
      list.push(s ?? { entry, wall: w, written: w.points, corners: [] });
    }
    if (!measured) return;
    // An end that leans on another wall is told by the face alone, so every measured wall resolved with it says so,
    // in each instance of its component: a document holds one body for them all.
    const leaning = new Set<readonly Source[]>();
    for (const { group, wall } of list) {
      const at = wallEndsOf(wall);
      if (group && (at?.start?.leans || at?.end?.leans)) leaning.add(group);
    }
    if (leaning.size > 0) {
      const told = new Set<unknown>();
      for (const group of leaning) {
        chargeSteps(group.length);
        for (const g of group) told.add(g.entry!.node);
      }
      chargeSteps(sources.size);
      for (const [e, s] of sources) if (told.has(e.node)) s.wall._face = s.local!._face = s.face;
    }
    const runs: Run[] = [];
    for (const s of list) {
      const w = s.wall;
      elementSite(w);
      const n = w.points.length;
      chargeSteps(16 + 64 * n + (w.arcs ? 2 * sortSteps(n) : 0));
      const supports = s.corners.flatMap((other) => (other ? [other.wall] : []));
      if (supports.length) wallFaceSupports.set(w, supports);
      const faces: BandFaces = {};
      wallBand(w, new PointInterner(), faces);
      const segments = faces.segs;
      if (!segments?.length) continue;
      const first = segments[0]!.a;
      const last = segments[segments.length - 1]!.b;
      const open = first.x !== last.x || first.y !== last.y;
      for (const [i, seg] of segments.entries()) {
        const plus = faces.plus![i]!;
        const minus = faces.minus![i]!;
        // Only straight runs have a transverse supporting line. Never use an arc's chord.
        if (plus.t !== "line" || minus.t !== "line") continue;
        const band = [plus.a, plus.b, minus.b, minus.a];
        const x = band.map((p) => p.x);
        const y = band.map((p) => p.y);
        const box = { minX: minOf(x), maxX: maxOf(x), minY: minOf(y), maxY: maxOf(y) };
        const r: Run = {
          s,
          band,
          box,
          d: plus.d,
          axis: [seg.a, seg.b],
          index: seg.index,
          terminal: [open && i === 0, open && i === segments.length - 1],
          measured: s.written !== w.points,
        };
        for (const k of ends) {
          const other = s.corners[k];
          if (!other || w.thickness <= other.wall.thickness) continue;
          // A through wall can have prevented cornerOf from limiting the thicker square cap.
          const reach = Math.abs(dot2(sub2(band[k]!, r.axis[k]), r.d));
          if (reach > other.wall.thickness / 2 + 1e-8) {
            prepay(s, other);
            report(
              diagnostics,
              s,
              diag(
                "E_WALL_FACE_CORNER",
                "Another wall prevents the measured corner from stopping on its face",
                pointSpan(s, k),
                { hints: [cornerHint] },
              ),
              other,
              pointSpan(other, other.corners[0] === s ? 0 : 1),
            );
            return;
          }
        }
        runs.push(r);
      }
    }
    chargeSteps(2 * runs.length);
    const query = costedOverlapIndex(
      runs.map((r) => r.box),
      chargeSteps,
      { columns: true },
    );
    for (const [i, a] of runs.entries()) {
      if (!a.measured) continue;
      elementSite(a.s.wall);
      for (const j of query(a.box)) {
        chargeSteps(3);
        const b = runs[j]!;
        if ((b.measured && j <= i) || cross2(a.d, b.d) === 0) continue;
        // Visit both directions in source order. Keep the first on a tie.
        const best = i < j ? joint(a, b) : joint(b, a);
        if (best) {
          warn(diagnostics, best, grid);
          if (diagnostics.length > MAX_DIAGNOSTICS) return;
        }
      }
    }
  }
  return { convert, check };
}

interface Run {
  s: Source;
  measured: boolean;
  index: number;
  d: Point;
  axis: [Point, Point];
  terminal: [boolean, boolean];
  band: Point[];
  box: GridBox;
}
interface Witness {
  run: Run;
  end: End;
  other: Run;
  excess: number;
  reached: Point;
  far: Point;
}

/** Separating axes of two four-sided bands. Equality counts, including a zero-depth cap. */
function touches(a: Point[], b: Point[]): boolean {
  chargeSteps(8 * (2 + 4 + 4));
  for (const ring of [a, b])
    for (let i = 0; i < 4; i++) {
      const normal = perp(sub2(ring[i]!, ring[(i + 1) % 4]!));
      let lo = Infinity,
        hi = -Infinity,
        low = Infinity,
        high = -Infinity;
      for (const p of a) {
        const t = dot2(p, normal);
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
      }
      for (const p of b) {
        const t = dot2(p, normal);
        low = Math.min(low, t);
        high = Math.max(high, t);
      }
      if (lo > high || low > hi) return false;
    }
  return true;
}

function joint(a: Run, b: Run): Witness | undefined {
  let best: Witness | undefined;
  chargeSteps(2 * 2 * 12);
  function inspect(run: Run, other: Run): void {
    const half = run.s.wall.thickness / 2;
    const normal = perp(other.d);
    const rate = dot2(normal, run.d);
    for (const end of ends) {
      if (!run.terminal[end] || run.s.covered?.[end]) continue;
      // A mitre reaches the other wall along its edge. Only a retained
      // square cap can project beyond that face at a measured step.
      const which = end ? "end" : "start";
      const step = run.s.thinner?.[end];
      if (step && (wallEndsOf(run.s.wall)?.[which] || isOpenBoundary(other.s.wall))) continue;
      const at = run.axis[end];
      const sign = end ? 1 : -1;
      // The retained square cap has a known reach, even at fractional stations.
      const reach = step ? half : sign * dot2(sub2(run.band[end]!, at), run.d);
      const distance =
        ((other.s.wall.thickness / 2) * Math.sign(rate * sign) - dot2(sub2(at, other.axis[0]), normal)) / (rate * sign);
      const excess = reach - distance;
      if (!(excess > OVERRUN_EPS_MM) || (best && best.excess >= excess)) continue;
      const side = perp(run.d);
      const cap = [run.band[end]!, run.band[3 - end]!, translated(at, side, -half), translated(at, side, half)];
      if (!touches(cap, other.band)) continue;
      const along = (t: number) => translated(at, run.d, sign * t);
      chargeSteps(3);
      best = { run, end, other, excess, reached: along(reach), far: along(distance) };
    }
  }
  inspect(a, b);
  inspect(b, a);
  return best;
}

/** Quote a source point, in the frame the author can edit. At a missed face corner
 * keep both support lines. At a T move only the projecting end, allowing for its cap. */
function endpointHint(
  { run, end, other, excess }: Witness,
  from: Point,
  to: Point,
  target: number,
  grid: number,
): string {
  const point = (p: Point, wall = run, exact = false) => {
    const frame = wall.s.entry?.frame;
    const q = frame ? tp(inverse(frame), p) : p;
    // Prepay any leading zeros beyond the short measurements covered by prepay.
    const literal = (n: number) => {
      if (n && Math.abs(n) < 1e-6) chargeSteps(350);
      // A shared vertex must round-trip exactly. A computed trim can drop float noise.
      return plainDigits(exact ? n : atDblDig(n));
    };
    return `(${literal(q.x)},${literal(q.y)})${frame ? " in component coordinates" : ""}`;
  };
  const sign = end ? 1 : -1;
  const common = (p: Point) => `Use ${point(p, run, true)} for both measured endpoints.`;
  const step = run.s.thinner?.[end];
  const mate = target === other.index ? 0 : 1;
  if (
    !step &&
    other.terminal[mate] &&
    !other.s.covered?.[mate] &&
    !other.s.wall._step?.[mate ? "end" : "start"] &&
    dot2(run.d, other.d) === 0
  ) {
    const axis = meetLines(run.axis[0], run.d, other.axis[0], other.d)!;
    const turn = mate ? 1 : -1;
    const along = dot2(sub2(axis, from), run.d);
    const across = dot2(sub2(axis, to), other.d);
    if (
      sign * dot2(sub2(axis, run.axis[1 - end]!), run.d) > 0 &&
      turn * dot2(sub2(axis, other.axis[1 - mate]!), other.d) > 0
    ) {
      if (run.measured && other.measured && run.s.entry?.frame === other.s.entry?.frame) {
        // A corner must shorten both runs or lengthen both. Don't turn a through wall into a return.
        const vertex = meetLines(from, run.d, to, other.d)!;
        const delta = sub2(axis, vertex);
        if (
          Math.abs(dot2(sub2(to, vertex), other.d)) <= run.s.wall.thickness &&
          sign * dot2(delta, run.d) * turn * dot2(delta, other.d) > 0
        )
          return common(vertex);
      }
      // When both caps project, shortening only the larger one exposes the second warning.
      // A through wall has a distant end past the face, but its cap is nowhere near the joint.
      const half = run.s.wall.thickness / 2;
      if (Math.abs(across) <= half && turn * dot2(sub2(other.band[mate]!, axis), other.d) > half)
        return `Move this endpoint to ${point(translated(from, run.d, along))} and the other to ${point(translated(to, other.d, across), other)}.`;
    }
  }
  const slope = run.d.x && run.d.y;
  const length = sign * dot2(sub2(from, run.axis[1 - end]!), run.d);
  if (grid && slope && excess < length) {
    // Round the retreat up across the measured wall and down along it.
    // The new slope then projects no more cap onto the normal than the old.
    const retreat = (d: number, tangent: number) =>
      Math.sign(d) * (tangent ? Math.floor : Math.ceil)((Math.abs(d) * excess) / grid) * grid;
    const delta = { x: retreat(run.d.x, other.d.x), y: retreat(run.d.y, other.d.y) };
    return `Move this endpoint to ${point(translated(from, delta, -sign))}.`;
  }
  // A perpendicular crossing retains the cap only at the station itself.
  // Move both ends one drawing increment (or grid step) clear of that axis.
  // A sloping crossing can still intersect the new station, so allow for the cap.
  let trim = grid ? Math.ceil(excess / grid) * grid : excess;
  if (step && dot2(run.d, other.d) === 0) {
    const pitch = grid || 0.01;
    trim = Math.min(trim, (1 + Math.floor(OVERRUN_EPS_MM / pitch)) * pitch);
  } else if (!grid && (slope || step)) trim += OVERRUN_EPS_MM;
  if (trim < length) {
    const p = translated(from, run.d, -sign * trim);
    if (step) {
      const id = step.entry?.idAuthored && step.entry.node.id;
      // Fall back to thickness for anonymous walls and keep the hint bounded.
      const name = id && id.length <= 64 ? ` id=${id}` : ` (${fmtMessage(step.wall.thickness)} mm)`;
      return `Use ${point(p)} for both measured endpoints on this wall and the adjoining thinner wall${name}. Leave the crossing wall in place.`;
    }
    return `Move this endpoint to ${point(p)}.`;
  }
  return "Check the corner coordinates. Use a common face vertex or a common centreline joint.";
}

function warn(out: Diagnostic[], witness: Witness, grid: number): void {
  const { run, end, other, excess, reached, far } = witness;
  prepay(run.s, other.s);
  const i = run.index + end;
  const from = run.s.written[i]!;
  const written = other.s.written;
  const j = other.index;
  const k = (j + 1) % written.length;
  const target = distanceBetween(written[j]!, from) <= distanceBetween(written[k]!, from) ? j : k;
  const to = written[target]!;
  // The exact endpoint values are the pairing keys. Rounding them can hide a missed joint.
  const point = (p: Point) => `(${p.x},${p.y})`;
  const signed = (v: number) => (v > 0 ? "+" : "") + fmtMessage(v);
  const coordinate = (p: Point) =>
    run.d.y === 0 ? `x = ${fmtMessage(p.x)}` : run.d.x === 0 ? `y = ${fmtMessage(p.y)}` : point(p);
  report(
    out,
    run.s,
    diag(
      "W_WALL_FACE_OVERRUN",
      `Wall end ${point(from)} reaches ${coordinate(reached)}, ${fmtMessage(excess)} mm beyond the far face at ${coordinate(far)}. Other endpoint ${point(to)}, difference (${signed(to.x - from.x)},${signed(to.y - from.y)}) mm.`,
      pointSpan(run.s, i),
      { hints: [endpointHint(witness, from, to, target, grid)] },
    ),
    other.s,
    pointSpan(other.s, target),
  );
}
