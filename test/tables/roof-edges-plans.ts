/**
 * The inline plans of the roof-edges byte law (`test/roof-edges-byte-identity.test.ts`), importable
 * without vitest, so the baseline was measured against `main`'s `src/` by this very list. None writes
 * `edges`: each sits on a path the form forks from (the `polygon` spelling bare and with a rectangle's
 * planes, the new words spelt as names, statements that start with `edges` on the line after a roof,
 * and a malformed `polygon` roof line whose parse error must read as before).
 */

import type { LawRow } from "../helpers/law-digest.js";

const BOX = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=main at (0,0) size 6000x4000 label "Main" uses living
  door id=front at (3000,4000) width 900
  window id=w1 at (0,2000) width 1200`;

const plan = (body: string) => `plan "Roof" {\n  units mm\n${body}\n}\n`;

const CANOPY = "roof polygon (2500,4100) (3500,4100) (3500,5200) (2500,5200)";

export const ROOF_EDGES_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:polygon", src: plan(`${BOX}\n  ${CANOPY}`) },
  { name: "inline:polygon-rise", src: plan(`${BOX}\n  ${CANOPY} rise up pitch 10 eaves 2400`) },
  {
    name: "inline:polygon-ridge",
    src: plan(`${BOX}\n  roof polygon (-500,-500) (6500,-500) (6500,4500) (-500,4500) ridge x pitch 35`),
  },
  {
    name: "inline:edge-words-as-names",
    src: plan(
      `  let edges = 2\n  let eave = 3\n  let verge = 4\n` +
        `  wall id=eave exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n` +
        `  room id=verge at (0,0) size 3000x4000 label "Verge" uses living\n` +
        `  room id=edges at (3000,0) size 3000x4000 label "Edges" uses bedroom\n` +
        `  door at (1500,4000) width 900\n  opening at (3000,2000) width 900\n` +
        `  roof overhang edges * verge * 100 wall eave`,
    ),
  },
  { name: "inline:malformed-polygon-roof", src: plan(`${BOX}\n  ${CANOPY} foo`) },
  // A statement that starts with `edges`, on the line after a roof, stays a statement.
  { name: "inline:edges-reassigned-after-roof", src: plan(`  let edges = 1\n${BOX}\n  ${CANOPY}\n  edges = 2`) },
  {
    name: "inline:edges-called-after-roof",
    src: plan(
      `  component edges(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n` +
        `${BOX}\n  ${CANOPY}\n  edges(1000)`,
    ),
  },
];
