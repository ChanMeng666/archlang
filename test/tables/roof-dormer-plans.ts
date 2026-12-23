/**
 * The inline plans of the wall-dormer byte law (`test/roof-dormer-byte-identity.test.ts`), importable without
 * vitest, so the baseline was measured against an older `src/` by this very list. None writes a `dormer`: each sits
 * on a path the form forks from (a gable lined, collared, with unlike sides, with a window in it; a wing joined to
 * it; an attic under it; an opening above it; `dormer` spelt as a name; statements that start with it on the line
 * after a roof; a malformed roof line).
 */

import type { LawRow } from "../helpers/law-digest.js";

const SHELL = `  wall id=shell exterior thickness 270 { (0,0) (7300,0) (7300,5900) (0,5900) close }`;
const BOX = `${SHELL}
  room id=main at (0,0) size 7300x5900 label "Main" uses living
  door id=front at (3000,5900) width 900
  window id=w1 on shell at 3100 width 1700 sill 900 head 2150`;

const plan = (body: string) => `plan "Dormerless" {\n  units mm\n${body}\n}\n`;
const roof = (name: string, line: string): LawRow => ({ name: `inline:${name}`, src: plan(`${BOX}\n  ${line}`) });

export const ROOF_DORMER_INLINE_ROWS: readonly LawRow[] = [
  roof("gable", "roof overhang 470 ridge x pitch 41 eaves 1730"),
  roof("gable-lined", "roof overhang 470 ridge y pitch 41 eaves 1730 ceiling 1510"),
  roof("gable-collar", "roof overhang 470 verge 300 ridge x pitch 41 eaves 1730 ceiling 1510 flat 2430"),
  roof("gable-sides", "roof overhang 470 ridge x pitch 41 eaves 1730 ceiling 1510 flat 2430 up pitch 24 eaves 2600"),
  roof(
    "gable-polygon-status",
    "roof polygon (-437,-437) (7737,-437) (7737,6337) (-437,6337) ridge x pitch 31 status new",
  ),
  roof("mono", "roof overhang 470 rise left pitch 11 eaves 2300 ceiling 2100"),
  roof("edges", "roof overhang 470 edges eave eave eave eave pitch 37 eaves 1250 ceiling 1190 flat 2240"),
  {
    name: "inline:gable-window",
    src: plan(
      `${BOX}\n  roof overhang 470 ridge x pitch 41 eaves 1730\n  roof_window at (3100,700) width 780 length 980`,
    ),
  },
  {
    name: "inline:wing",
    src: plan(
      `  wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }\n` +
        `  wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }\n` +
        `  room id=m at (0,4400) size 11500x7540 label "Main" uses living\n` +
        `  room id=w at (5900,0) size 5600x4400 label "Wing" uses office\n` +
        `  roof overhang 400 wall main ridge x pitch 37 eaves 1250 ceiling 1100\n` +
        `  roof overhang 350 wall wing ridge y pitch 22 eaves 2600 ceiling 2400`,
    ),
  },
  {
    name: "inline:attic-above",
    src:
      `plan "Storeys" {\n  units mm\n  level 1 "Ground" height 2500 {\n${BOX}\n` +
      `  roof overhang 470 ridge x pitch 41 eaves 1730 ceiling 1510\n  }\n` +
      `  level 2 "Attic" {\n${SHELL}\n  room id=loft at (0,0) size 7300x5900 label "Loft" uses storage\n  }\n}\n`,
  },
  {
    name: "inline:dormer-as-a-name",
    src: plan(`  let dormer = 470\n${BOX}\n  roof overhang dormer ridge x pitch 30 + dormer / 47 eaves dormer * 4`),
  },
  // A statement that starts with the word, on the line after a gable, stays one.
  {
    name: "inline:dormer-reassigned-after-roof",
    src: plan(`  let dormer = 1\n${BOX}\n  roof overhang 470 ridge x pitch 33 eaves 2400\n  dormer = 5`),
  },
  {
    name: "inline:dormer-called-after-roof",
    src: plan(
      `  component dormer(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n` +
        `${BOX}\n  roof overhang 470 ridge x pitch 33 eaves 2400\n  dormer(1000)`,
    ),
  },
  roof("malformed-after-gable", "roof overhang 470 ridge x pitch 33 eaves 2400 foo"),
  roof("malformed-after-side", "roof overhang 470 ridge x pitch 33 eaves 2400 up pitch 25 foo"),
];
