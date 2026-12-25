/**
 * Whether two stops of a shaft draw one block stair ({@link sameBlock}), and what differs when they
 * do not ({@link blockDiffers}). `W_SHAFT_FOOTPRINT_MISMATCH` (`./rules/vertical.ts`) reports the
 * difference; the stair facts (`./stair-facts.ts`) read the same test, so what reads across a shaft
 * cannot disagree with what that rule reports.
 *
 * Kept apart from the rule: `describe()` reaches `sameBlock` through the stair facts, so this file is
 * on the compile path, and a bundle that takes it takes none of the vertical rules (the playground's
 * compiler chunk is built from whole modules). It still words the rule's hint, which `sameBlock`
 * computes and drops.
 */

import { VERTEX_EPS } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { drawnTreads } from "../stair-rise.js";
import { isBlockStair, piecesOf, type RBlockStair, type RVertical } from "../vertical.js";
import { stairTurns } from "../vertical-reach.js";
import { writesRisers } from "./run-standing.js";
import { mm } from "./measure.js";

/** What differs between block stairs `v`, here, and `b`, on `level`: the first thing a person would
 *  come to, climbing. `null` when they are the same block. */
export function blockDiffers(v: RBlockStair, b: RBlockStair, level: number): { why: string; hint: string } | null {
  const copy = `copying the block and changing only \`dir\``;
  const here = piecesOf(v);
  const there = piecesOf(b);
  const count = (n: number): string => (n === 1 ? "1 flight" : `${n} flights`);
  if (v.flights.length !== b.flights.length) {
    return {
      why: `it has ${count(b.flights.length)} there and ${count(v.flights.length)} here`,
      hint: `Draw \`${v.id}\` with the same pieces on both storeys, ${copy}`,
    };
  }
  if (v.landings.length !== b.landings.length) {
    const ends = (s: RBlockStair): string => (s.landings.length === s.flights.length ? "winders" : "a flight");
    return {
      why: `it ends on ${ends(b)} there and on ${ends(v)} here`,
      hint: `Draw \`${v.id}\` with the same pieces on both storeys, ${copy}`,
    };
  }
  if (Math.abs(v.width - b.width) > VERTEX_EPS) {
    return {
      why: `its flights are ${mm(b.width)} mm wide there and ${mm(v.width)} mm here`,
      hint: `Draw \`${v.id}\` at one \`width\` on both storeys, ${copy}`,
    };
  }
  const place = (r: BBox): string => `(${mm(r.x)},${mm(r.y)}) size ${mm(r.w)}x${mm(r.h)}`;
  const at = here.findIndex((r, i) => {
    const o = there[i]!;
    return [r.x - o.x, r.y - o.y, r.w - o.w, r.h - o.h].some((d) => Math.abs(d) > VERTEX_EPS);
  });
  if (at < 0) {
    // The same rectangles are two stairs where a written `risers` draws other treads on one of them. Only the
    // two stops of one climb owe each other the count: a stair that climbs on from here (`dir up`) starts
    // another climb, of another storey height.
    if (b.dir === "up" && v.dir === "down" && (writesRisers(v) || writesRisers(b))) {
      const [mine, theirs] = [drawnTreads(v), drawnTreads(b)];
      const k = mine.findIndex((t, i) => t !== theirs[i]);
      if (k >= 0)
        return {
          why: `flight ${k + 1} has ${theirs[k]! + 1} risers there and ${mine[k]! + 1} here`,
          hint: `Write the same \`risers\` on flight ${k + 1} of \`${v.id}\` on both storeys, ${copy}`,
        };
    }
    // The same rectangles can still be two stairs: a landing of winders on one stop, a level
    // landing or another count of winders on the other.
    const j = v.landings.findIndex((l, i) => l.winders !== b.landings[i]!.winders);
    if (j < 0) {
      // And the winders it ends on can turn the other way.
      if (v.landings.at(-1)?.exit === b.landings.at(-1)?.exit) return null;
      const turn = (s: RBlockStair): string => stairTurns(s).landings.at(-1)!;
      return {
        why: `the winders it ends on turn ${turn(b)} there and ${turn(v)} here`,
        hint: `Draw \`${v.id}\` with the same \`turn\` on both storeys, ${copy}`,
      };
    }
    const landing = v.landings.length === 1 ? "the landing" : `landing ${j + 1}`;
    const steps = (n: number | undefined): string => (n === undefined ? "level" : `${n} winders`);
    return {
      why: `${landing} is ${steps(b.landings[j]!.winders)} there and ${steps(v.landings[j]!.winders)} here`,
      hint: `Draw \`${v.id}\` with the same \`winders\` on both storeys, ${copy}`,
    };
  }
  const nth = Math.floor(at / 2) + 1;
  const piece = at % 2 === 0 ? `flight ${nth}` : v.landings.length === 1 ? "the landing" : `landing ${nth}`;
  return {
    why: `${piece} is not drawn the same on both storeys`,
    hint: `Draw \`${v.id}\` with the same pieces on both storeys, ${copy}: on level ${level} ${piece} is at ${place(there[at]!)}, here at ${place(here[at]!)}`,
  };
}

/** Do `a`, here, and `b`, the stop below it, draw one block stair? This rule's own test, so what reads
 *  across a shaft cannot disagree with what it reports. The level only words a hint. */
export const sameBlock = (a: RVertical, b: RVertical): boolean =>
  isBlockStair(a) && isBlockStair(b) && blockDiffers(a, b, 0) === null;
