/**
 * The inline plans of the roof-lining byte law (`test/roof-lining-byte-identity.test.ts`), importable
 * without vitest, so the baseline was measured against an older `src/` by this very list. None writes a
 * lining `slope`: each sits on a path the clause forks from (a parallel lining with and without a flat
 * collar, both rise kinds, the constructed section by degrees, the refusals that clause shares, `slope`
 * spelt as a name and as the next line's statement, a placed import, and two malformed roof lines).
 */

import type { LawRow } from "../helpers/law-digest.js";

const BOX = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=main at (0,0) size 6000x4000 label "Main" uses living
  door id=front at (3000,4000) width 900
  window id=w1 at (0,2000) width 1200`;

const plan = (body: string) => `plan "Lining" {\n  units mm\n${body}\n}\n`;

export const ROOF_LINING_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:gable-ceiling", src: plan(`${BOX}\n  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500`) },
  {
    name: "inline:gable-ceiling-flat",
    src: plan(`${BOX}\n  roof overhang 500 ridge x pitch 30 ceiling 800 flat 1500`),
  },
  {
    name: "inline:mono-ceiling-flat",
    src: plan(`${BOX}\n  roof overhang 300 rise left pitch 45 eaves 2500 ceiling 2400 flat 2800`),
  },
  {
    name: "inline:constructed-section-degrees",
    src: plan(
      `  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }\n` +
        `  room id=attic at (-150,-150) size 5300x4800\n` +
        `  roof overhang 400 ridge y pitch 36.86989764584402 ceiling 800 flat 2300`,
    ),
  },
  {
    name: "inline:polygon-rise",
    src: plan(`${BOX}\n  roof polygon (0,0) (6000,0) (6000,4000) (0,4000) rise up pitch 20`),
  },
  {
    name: "inline:refused-kneewall",
    src: plan(`${BOX}\n  roof overhang 300 ridge x pitch 30 eaves 1000 ceiling 1300`),
  },
  { name: "inline:refused-collar", src: plan(`${BOX}\n  roof overhang 300 ridge x pitch 30 ceiling 800 flat 9000`) },
  {
    name: "inline:slope-as-names",
    src: plan(
      `  let slope = 6\n` +
        `  wall id=slope exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n` +
        `  room id=lean at (0,0) size 6000x4000 label "Slope" uses living\n` +
        `  roof overhang slope * 100 wall slope ridge x pitch 30 ceiling 800`,
    ),
  },
  // A statement that starts with `slope`, on the line after a roof whose lining it could follow, stays a statement.
  {
    name: "inline:slope-reassigned-after-roof",
    src: plan(`  let slope = 1\n${BOX}\n  roof overhang 600 ridge x pitch 30 ceiling 800\n  slope = 2`),
  },
  {
    name: "inline:slope-called-after-roof",
    src: plan(
      `  component slope(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n` +
        `${BOX}\n  roof overhang 600 ridge x pitch 30 ceiling 800\n  slope(1000)`,
    ),
  },
  // `slope` is read only between `ceiling` and `flat`: after `flat` it is a stray word, as before.
  {
    name: "inline:slope-after-flat",
    src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 30 ceiling 800 flat 1500 slope 1`),
  },
  { name: "inline:malformed-after-ceiling", src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 30 ceiling 800 foo`) },
  {
    name: "inline:placed-gable-turned",
    src: `plan "W" {\n  units mm\n  import "gable-room.arch" as m\n  place m() as g at (1300, -700) rotate 90 mirror x\n}\n`,
    dir: "test/fixtures/roof-planes",
  },
  // A parallel lining whose collar edge `z0 + k·d·(c − f)` rounds to 697.0000000000001 on its second half:
  // the one row the collar-edge snap moves (the law's `MOVED`).
  {
    name: "inline:collar-edge-snap",
    src: plan(
      `  wall id=shell exterior thickness 200 { (0,0) (9376,0) (9376,5984) (0,5984) close }\n` +
        `  room id=main at (0,0) size 9376x5984 label "Main" uses living\n` +
        `  roof overhang 360 ridge x pitch 30 eaves 2072 ceiling 696 flat 697`,
    ),
  },
];
