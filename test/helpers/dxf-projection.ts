/**
 * Undoing a known change to a DXF, so that a digest pinned before the change is reproduced from the
 * file written after it. That is the proof a moved DXF pin moved by that change and nothing else
 * (`.claude/rules/tests.md`: a pin is never re-taken on trust): the test keeps the previous digest,
 * undoes the change on today's file and hashes it. A change this cannot undo (one that moves a
 * coordinate) needs its own proof.
 */

import { type DxfRecord, dxfPairs, dxfRecords, groupOf } from "./dxf.js";
import { fmt4 } from "../../src/num-format.js";
import { AREA_ROOMS, carryDrawnAutoDims, DRAWN_AUTO_DIMS } from "../../src/scene-build.js";
import type { Scene } from "../../src/scene.js";
import { SHEET_WORDS } from "../../src/sheet-text.js";

/** Restore the pre-RM9.641 DXF for historical snapshots. Reinstating just
 * the window masks before writing restores the block lengths and handles
 * too. A copied Scene needs its room-area metadata for the CLI variant. */
export function beforeWindowCovers(scene: Scene, write: (s: Scene) => string): string {
  const copy: Scene = Object.create(Object.getPrototypeOf(scene), Object.getOwnPropertyDescriptors(scene));
  const rooms = AREA_ROOMS.get(scene);
  if (rooms) AREA_ROOMS.set(copy, rooms);
  copy.nodes = scene.nodes.map((n) =>
    n.layer === "windows" &&
    (n.prim.t === "polygon" || n.prim.t === "path") &&
    !n.paint.stroke &&
    n.paint.fill &&
    n.paint.fill !== "none"
      ? { ...n, paint: { ...n.paint, stroke: "cover" } }
      : n,
  );
  // Restore only automatic whole-mm overrides. CAD parts retain the same
  // two point objects as their layout figures, even for coincident dimensions.
  const dims = DRAWN_AUTO_DIMS.get(scene)?.dims;
  if (dims?.length && scene.parts) {
    const byStart = new Map(dims.map((d) => [d.from, d]));
    const parts = scene.parts.map((part) => {
      if (part.t !== "dimension" || part.text !== undefined) return part;
      const d = byStart.get(part.a);
      return d && d.to === part.b && d.text && /^\d+$/.test(d.text) ? { ...part, text: d.text } : part;
    });
    Object.defineProperty(copy, "parts", { value: parts, configurable: true });
  }
  const records = dxfRecords(dxfPairs(write(copy)));
  for (const r of records) {
    if (r.type !== "ARC") continue;
    for (const pair of r.pairs) if (pair[0] === 50 || pair[0] === 51) pair[1] = fmt4(Number(pair[1]));
  }
  return records.flatMap((r) => ["0", r.type, ...r.pairs.flat()]).join("\n") + "\n";
}

/** One edit to undo: the records it touched, and what they held before. */
export interface DxfUndo {
  /** The records the change touched, picked from the whole file's records in order. */
  pick: (r: DxfRecord, i: number, all: readonly DxfRecord[]) => boolean;
  /** Group codes set back to their old values (the first pair of each code in the record), each from
   *  the value the change wrote, which must be there: an undo of a change that did not happen throws. */
  set?: ReadonlyArray<readonly [code: number, was: string, now: string]>;
}

/** The file with every edit undone, and how many records were touched (a guard against a no-op). */
export function undoDxf(dxf: string, edits: readonly DxfUndo[]): { text: string; touched: number } {
  const recs = dxfRecords(dxfPairs(dxf));
  let touched = 0;
  recs.forEach((r, i) => {
    const hit = edits.filter((e) => e.pick(r, i, recs));
    if (hit.length === 0) return;
    touched++;
    for (const e of hit) {
      for (const [code, was, now] of e.set ?? []) {
        const at = r.pairs.findIndex(([c]) => c === code);
        if (at < 0) throw new Error(`${r.type}: no group ${code} to set back`);
        if (r.pairs[at]![1] !== now) throw new Error(`${r.type}: group ${code} is ${r.pairs[at]![1]}, not ${now}`);
        r.pairs[at] = [code, was];
      }
    }
  });
  const text = recs.map((r) => ["0", r.type, ...r.pairs.flatMap(([c, v]) => [String(c), v])].join("\n")).join("\n");
  return { text: `${text}\n`, touched };
}

/** The two blocks the format reserves. */
const RESERVED = new Set(["*Model_Space", "*Paper_Space"]);

/** True for the BLOCK of a reserved block and the ENDBLK that closes it. */
export function isReservedBlockRecord(r: DxfRecord, i: number, all: readonly DxfRecord[]): boolean {
  if (r.type === "BLOCK") return RESERVED.has(groupOf(r, 2) ?? "");
  if (r.type !== "ENDBLK") return false;
  for (let j = i - 1; j >= 0; j--) if (all[j]!.type === "BLOCK") return RESERVED.has(groupOf(all[j]!, 2) ?? "");
  return false;
}

/**
 * Card RM4.3f: the reserved blocks' BLOCK and ENDBLK moved from layer `A-WALL-EXTR` to the format's
 * own layer `0`. Undone, a file written after it is the file written before, byte for byte.
 */
export const UNDO_RESERVED_BLOCKS_ON_LAYER_0: readonly DxfUndo[] = [
  { pick: isReservedBlockRecord, set: [[8, "A-WALL-EXTR", "0"]] },
];

/** Undo the single English sheet note in the RM9.45 fixtures. Its handle was allocated
 * last, so only the note record and the next-free handle in HEADER can differ. */
export function withoutAreaBasis(dxf: string, note: string = SHEET_WORDS.area_basis): string {
  const records = dxfRecords(dxfPairs(dxf));
  const at = records.findIndex((r) => r.type === "TEXT" && groupOf(r, 1) === note);
  if (at < 0 || records[at + 1]?.type !== "ENDSEC") throw new Error("expected the closing area basis note");
  const handle = groupOf(records[at]!, 5)!;
  const seed = (parseInt(handle, 16) + 1).toString(16).toUpperCase();
  const header = records[0]!.pairs;
  const next = header[header.findIndex(([c, v]) => c === 9 && v === "$HANDSEED") + 1];
  if (next?.[0] !== 5 || next[1] !== seed) throw new Error("the note did not receive the last handle");
  next[1] = handle;
  records.splice(at, 1);
  return records.flatMap((r) => ["0", r.type, ...r.pairs.flat()]).join("\n") + "\n";
}

/** A cased opening's block name (`src/elements/opening.ts`). */
const isOpeningBlock = (p: { t: string; name?: string }): boolean => p.t === "block" && p.name!.startsWith("OPENING-");

/**
 * Card RM4.2 (J18) undone on `copy`, a copy of `scene`: its parts without the cased openings', so a
 * writer puts each opening's nodes down flat, as it did. A Scene with no parts (a flat file) has
 * nothing to undo. Returns how many it took off.
 */
export function withoutOpeningBlocks(scene: Scene, copy: Scene): number {
  const parts = scene.parts;
  if (!parts) return 0;
  const kept = parts.filter((p) => !isOpeningBlock(p));
  Object.defineProperty(copy, "parts", { value: kept, enumerable: false, configurable: true });
  return parts.length - kept.length;
}

/**
 * `toDxf(scene)` as it was before card RM9.536: with the unpainted cover of each doorway drawn (four
 * LINEs on `A-DOOR`), no `$EXTMIN`/`$EXTMAX`, empty extents on the Model layout, and the opening view
 * 1000 mm high at the origin. The covers come back by giving them a stroke in the Scene, which the DXF
 * does not write; the header, the layout and the view are set back in the text. A file whose sheet note reserved a footer stated its extents already, so it
 * is not one this can undo.
 *
 * It is also the file of before card RM4.2 (J18), which made a cased opening a block: the opening's
 * part is taken off the Scene first ({@link withoutOpeningBlocks}), so the file holds no `OPENING-*`
 * BLOCK, BLOCK_RECORD or INSERT and every handle after them is the one it was. `keep.openingBlocks`
 * leaves that one change in, for the test that shows the pins moved by it.
 */
export function beforeCoversAndExtents(
  scene: Scene,
  toDxf: (scene: Scene) => string,
  keep: { openingBlocks?: boolean } = {},
): string {
  const covered: Scene = Object.create(Object.getPrototypeOf(scene), Object.getOwnPropertyDescriptors(scene));
  carryDrawnAutoDims(scene, covered, (layout) => layout);
  // Nor did a DXF hold the north arrow or the title block before card RM9.941.
  covered.northHidden = true;
  if (scene.chrome) covered.chrome = { ...scene.chrome, titleBlock: null };
  if (!keep.openingBlocks) withoutOpeningBlocks(scene, covered);
  covered.nodes = scene.nodes.map((n) =>
    (n.layer === "doors" || n.layer === "openings") && n.paint.stroke === undefined && n.paint.fill === "none"
      ? { ...n, paint: { ...n.paint, stroke: "cover" } }
      : n,
  );
  const records = dxfRecords(dxfPairs(beforeWindowCovers(covered, toDxf)));
  const header = records[0]!.pairs;
  for (const name of ["$EXTMIN", "$EXTMAX"]) {
    const at = header.findIndex(([c, v]) => c === 9 && v === name);
    // An empty drawing states none, before and after.
    if (at < 0 && scene.nodes.length > 0) throw new Error(`no ${name} to undo`);
    if (at >= 0) header.splice(at, 4);
  }
  const setBack = (r: DxfRecord, was: ReadonlyArray<readonly [number, string]>) => {
    for (const [code, value] of was) r.pairs[r.pairs.findIndex(([c]) => c === code)] = [code, value];
  };
  setBack(records.find((r) => r.type === "VPORT")!, [
    [12, "0"],
    [22, "0"],
    [40, "1000"],
  ]);
  const model = records.find((r) => r.type === "LAYOUT" && r.pairs.some(([c, v]) => c === 1 && v === "Model"))!;
  setBack(model, [
    ...[14, 24, 34].map((c) => [c, "1e+20"] as const),
    ...[15, 25, 35].map((c) => [c, "-1e+20"] as const),
  ]);
  return records.flatMap((r) => ["0", r.type, ...r.pairs.flat()]).join("\n") + "\n";
}
