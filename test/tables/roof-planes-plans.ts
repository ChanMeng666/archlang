/**
 * The inline plans of the roof-planes byte law (`test/roof-planes-byte-identity.test.ts`), importable
 * without vitest, so the baseline was measured against an older `src/` by this very list. None declares
 * planes: each sits on a path the form forks from (both legacy `roof` spellings, a named ring, the six
 * clause words spelt as names, and a malformed roof line whose parse error must read as before).
 */

import type { LawRow } from "../helpers/law-digest.js";

const BOX = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=main at (0,0) size 6000x4000 label "Main" uses living
  door id=front at (3000,4000) width 900
  window id=w1 at (0,2000) width 1200`;

const plan = (body: string) => `plan "Roof" {\n  units mm\n${body}\n}\n`;

export const ROOF_PLANES_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:legacy-overhang", src: plan(`${BOX}\n  roof overhang 600`) },
  { name: "inline:legacy-overhang-named", src: plan(`${BOX}\n  roof overhang 450 wall shell`) },
  {
    name: "inline:legacy-polygon",
    src: plan(`${BOX}\n  roof polygon (2500,4100) (3500,4100) (3500,5200) (2500,5200)`),
  },
  {
    name: "inline:clause-words-as-names",
    src: plan(
      `  let pitch = 45\n  let eaves = 2400\n  let ceiling = 500\n` +
        `  wall id=ridge exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n` +
        `  room id=flat at (0,0) size 3000x4000 label "Flat" uses living\n` +
        `  room id=rise at (3000,0) size 3000x4000 label "Rise" uses bedroom\n` +
        `  door at (1500,4000) width 900\n  opening at (3000,2000) width 900\n` +
        `  roof overhang pitch * 10 wall ridge`,
    ),
  },
  { name: "inline:malformed-roof", src: plan(`${BOX}\n  roof overhang 600 foo`) },
  // A statement that starts with a clause word, on the line after a roof, stays a statement.
  { name: "inline:rise-reassigned-after-roof", src: plan(`  let rise = 1\n${BOX}\n  roof overhang 600\n  rise = 2`) },
  {
    name: "inline:ridge-called-after-roof",
    src: plan(
      `  component ridge(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n` +
        `${BOX}\n  roof overhang 600\n  ridge(1000)`,
    ),
  },
  {
    name: "inline:words-reassigned-after-roof",
    src: plan(
      `  let flat = 1\n  let eaves = 2\n  let pitch = 3\n  let ceiling = 4\n${BOX}\n` +
        `  roof overhang 600\n  flat = 5\n  eaves = 6\n  roof polygon (0,0) (100,0) (100,100) (0,100)\n  pitch = 7\n  ceiling = 8`,
    ),
  },
];
