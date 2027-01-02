/**
 * What the DXF's note on room areas is written over, read from the file itself (card RM9.1071): every
 * LINE, ARC, CIRCLE, HATCH and TEXT of it, with the blocks an INSERT or a DIMENSION shows taken apart.
 * Curves are walked in short chords, so nothing here shares the exporter's own arithmetic.
 */
import { inkWidth } from "../../src/text-metrics.js";
import { type DxfRecord, dxfPairs, dxfRecords, dxfSection, groupOf } from "./dxf.js";

type Pt = [x: number, y: number];
/** A chain of points in the file's own coordinates (y up); `filled` when its inside is drawn too. */
interface Chain {
  what: string;
  pts: Pt[];
  filled?: boolean;
}
interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const CAP = 0.716;
const num = (r: DxfRecord, code: number) => Number(groupOf(r, code) ?? 0);
const shown = (s: string) =>
  s.replace(/\\U\+([0-9A-F]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

function turnAbout([x, y]: Pt, deg: number, [ox, oy]: Pt): Pt {
  const t = (deg * Math.PI) / 180;
  return [ox + x * Math.cos(t) - y * Math.sin(t), oy + x * Math.sin(t) + y * Math.cos(t)];
}

function arcChain(r: DxfRecord, from: number, to: number): Pt[] {
  const sweep = (((to - from) % 360) + 360) % 360 || 360;
  const n = Math.max(8, Math.ceil(sweep / 2));
  return Array.from({ length: n + 1 }, (_, i) =>
    turnAbout([num(r, 40), 0], from + (sweep * i) / n, [num(r, 10), num(r, 20)]),
  );
}

function textChain(r: DxfRecord): Pt[] {
  const size = num(r, 40) / CAP;
  const w = inkWidth(shown(groupOf(r, 1) ?? ""), size);
  const left = [0, -w / 2, -w][num(r, 72)]!;
  const corners: Pt[] = [
    [left, -size / 2],
    [left + w, -size / 2],
    [left + w, size / 2],
    [left, size / 2],
    [left, -size / 2],
  ];
  return corners.map((p) => turnAbout(p, num(r, 50), [num(r, 11), num(r, 21)]));
}

/** Where a HATCH's boundary loops run: after each path's vertex count (93), that many 10/20 pairs. */
function hatchChain(r: DxfRecord): Pt[][] {
  const loops: Pt[][] = [];
  for (let i = 0; i < r.pairs.length; i++) {
    if (r.pairs[i]![0] !== 93) continue;
    const loop: Pt[] = [];
    for (let k = 0; k < Number(r.pairs[i]![1]); k++)
      loop.push([Number(r.pairs[i + 1 + 2 * k]![1]), Number(r.pairs[i + 2 + 2 * k]![1])]);
    loops.push([...loop, loop[0]!]);
  }
  return loops;
}

function chains(records: readonly DxfRecord[], blocks: ReadonlyMap<string, DxfRecord[]>): Chain[] {
  return records.flatMap((r): Chain[] => {
    const what = `${r.type} ${groupOf(r, 8)}`;
    switch (r.type) {
      case "LINE":
        return [
          {
            what,
            pts: [
              [num(r, 10), num(r, 20)],
              [num(r, 11), num(r, 21)],
            ],
          },
        ];
      case "ARC":
        return [{ what, pts: arcChain(r, num(r, 50), num(r, 51)) }];
      case "CIRCLE":
        return [{ what, pts: arcChain(r, 0, 360) }];
      case "HATCH":
        return hatchChain(r).map((pts) => ({ what, pts, filled: true }));
      case "TEXT":
        return [{ what: `${what} ${groupOf(r, 1)}`, pts: textChain(r), filled: true }];
      case "INSERT":
      case "DIMENSION": {
        const inside = chains(blocks.get(groupOf(r, 2)!)!, blocks);
        if (r.type === "DIMENSION") return inside;
        const at: Pt = [num(r, 10), num(r, 20)];
        return inside.map((c) => ({ ...c, pts: c.pts.map((p) => turnAbout(p, num(r, 50), at)) }));
      }
      default:
        throw new Error(`no reading of a ${r.type}`);
    }
  });
}

/** Does the segment pass through the rectangle? Cuts it back by each side in turn. */
function passes([ax, ay]: Pt, [bx, by]: Pt, r: Rect): boolean {
  let lo = 0;
  let hi = 1;
  for (const [a, d, min, max] of [
    [ax, bx - ax, r.minX, r.maxX],
    [ay, by - ay, r.minY, r.maxY],
  ] as const) {
    if (d === 0) {
      if (a <= min || a >= max) return false;
      continue;
    }
    const [s, t] = [(min - a) / d, (max - a) / d];
    lo = Math.max(lo, Math.min(s, t));
    hi = Math.min(hi, Math.max(s, t));
  }
  return lo < hi;
}

/** The note as the file writes it, and everything it is written over. `null` when there is no note. */
export function areaNoteOver(
  dxf: string,
  note = "Room areas net of walls (* room outline)",
): { box: Rect; size: number; others: number; over: string[]; rest: Rect } | null {
  const pairs = dxfPairs(dxf);
  const blocks = new Map<string, DxfRecord[]>();
  let open: DxfRecord[] = [];
  for (const r of dxfRecords(dxfSection(pairs, "BLOCKS"))) {
    if (r.type === "BLOCK") {
      open = [];
      blocks.set(groupOf(r, 2)!, open);
    } else if (r.type !== "ENDBLK") open.push(r);
  }
  const entities = dxfRecords(dxfSection(pairs, "ENTITIES"));
  const notes = entities.filter((r) => r.type === "TEXT" && shown(groupOf(r, 1) ?? "") === note);
  if (notes.length === 0) return null;
  if (notes.length > 1) throw new Error("two notes on room areas");
  const bounds = (pts: readonly Pt[]): Rect => {
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const [x, y] of pts) {
      b.minX = Math.min(b.minX, x);
      b.minY = Math.min(b.minY, y);
      b.maxX = Math.max(b.maxX, x);
      b.maxY = Math.max(b.maxY, y);
    }
    return b;
  };
  const box = bounds(textChain(notes[0]!));
  // The file's numbers are rounded to four decimals, so touching is read a hair inside the note.
  const inner = { minX: box.minX + 0.01, minY: box.minY + 0.01, maxX: box.maxX - 0.01, maxY: box.maxY - 0.01 };
  const others = chains(
    entities.filter((r) => r !== notes[0]),
    blocks,
  );
  const holds = (pts: readonly Pt[]): boolean => {
    const [x, y] = [inner.minX, inner.minY];
    let inside = false;
    for (let i = 1; i < pts.length; i++) {
      const [[ax, ay], [bx, by]] = [pts[i - 1]!, pts[i]!];
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
    }
    return inside;
  };
  const over = others.filter(
    ({ pts, filled }) => pts.some((p, i) => i > 0 && passes(pts[i - 1]!, p, inner)) || (filled && holds(pts)),
  );
  return {
    box,
    size: box.maxY - box.minY,
    others: others.length,
    over: [...new Set(over.map((c) => c.what))],
    rest: bounds(others.flatMap((c) => c.pts)),
  };
}
