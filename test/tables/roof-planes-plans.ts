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
];
