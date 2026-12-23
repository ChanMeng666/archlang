/**
 * The inline plans of the roof-sides byte law (`test/roof-sides-byte-identity.test.ts`), importable without
 * vitest, so the baseline was measured against an older `src/` by this very list. None gives a side of a gable
 * values of its own: each sits on a path the form forks from (a gable with one value for both sides, with and
 * without a lining, a collar or a written `eaves`, on both axes and both outlines; `rise` and `edges`; the new
 * words spelt as names; statements that start with one on the line after a roof; a malformed roof line).
 */

import type { LawRow } from "../helpers/law-digest.js";

const BOX = `  wall id=shell exterior thickness 230 { (0,0) (6100,0) (6100,4300) (0,4300) close }
  room id=main at (0,0) size 6100x4300 label "Main" uses living
  door id=front at (3000,4300) width 900
  window id=w1 at (0,2000) width 1200`;

const plan = (body: string) => `plan "Roof" {\n  units mm\n${body}\n}\n`;
const roof = (name: string, line: string): LawRow => ({ name: `inline:${name}`, src: plan(`${BOX}\n  ${line}`) });

export const ROOF_SIDES_INLINE_ROWS: readonly LawRow[] = [
  roof("gable-storey", "roof overhang 430 ridge x pitch 33"),
  roof("gable-lined", "roof overhang 430 ridge y pitch 33 eaves 1310 ceiling 1170"),
  roof("gable-collar", "roof overhang 430 ridge x pitch 37 eaves 1250 ceiling 1190 flat 2240"),
  roof("gable-own-slope", "roof overhang 430 ridge y pitch 45 eaves 1250 ceiling 1190 slope 3/4 flat 2240"),
  roof("gable-polygon", "roof polygon (-437,-437) (6537,-437) (6537,4737) (-437,4737) ridge x pitch 31 eaves 2400"),
  // A building about the origin: the midpoint is near 0, where the general meeting formula's float noise shows.
  {
    name: "inline:gable-about-origin",
    src: plan(
      `  wall id=shell exterior thickness 230 { (-4000,-2950) (4100,-2950) (4100,2953) (-4000,2953) close }\n` +
        `  room id=main at (-4000,-2950) size 8100x5903 label "Main" uses living\n` +
        `  roof overhang 430 ridge x pitch 33 eaves 2400 ceiling 2300`,
    ),
  },
  roof("mono", "roof overhang 430 rise left pitch 12 eaves 2300 ceiling 2100 flat 2500"),
  roof("edges", "roof overhang 430 edges eave eave eave eave pitch 37 eaves 1250 ceiling 1190 flat 2240"),
  roof("refused-kneewall", "roof overhang 430 ridge x pitch 30 eaves 600 ceiling 1200"),
  roof("refused-collar", "roof overhang 430 ridge x pitch 30 ceiling 800 flat 5000"),
  {
    name: "inline:side-words-as-names",
    src: plan(
      `  let up = 1\n  let down = 2\n  let left = 3\n  let right = 4\n  let verge = 100\n${BOX}\n` +
        `  roof overhang verge * (up + down) ridge x pitch 30 eaves 2400`,
    ),
  },
  // A statement that starts with a side word, on the line after a gable whose side it could name, stays one.
  {
    name: "inline:up-reassigned-after-roof",
    src: plan(`  let up = 1\n${BOX}\n  roof overhang 430 ridge x pitch 33 eaves 2400\n  up = 5`),
  },
  {
    name: "inline:verge-called-after-roof",
    src: plan(
      `  component verge(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n` +
        `${BOX}\n  roof overhang 430 ridge x pitch 33 eaves 2400\n  verge(1000)`,
    ),
  },
  roof("malformed-after-gable", "roof overhang 430 ridge x pitch 33 eaves 2400 foo"),
];
