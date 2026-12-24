/**
 * The inline plans of the flat-roof-height byte law (`test/roof-level-byte-identity.test.ts`, card RM9.464),
 * importable without vitest, so the baseline was measured against an older `src/` by this very list. None writes
 * `eaves` straight after a roof's outline: each sits on a path the form forks from (a flat roof on both outlines, with
 * and without the other clauses, on two storeys; `eaves` after a pitch; the word as a name, and starting the next
 * statement; tails that were refused and still are).
 */

import type { LawRow } from "../helpers/law-digest.js";

const BOX = `  wall id=shell exterior thickness 230 height 3400 { (0,0) (6100,0) (6100,4300) (0,4300) close }
  room id=main at (0,0) size 6100x4300 label "Main" uses living
  door id=front at (3000,4300) width 900
  window id=w1 at (0,2000) width 1200`;
const POLY = "roof polygon (115,115) (5985,115) (5985,4185) (115,4185)";

const plan = (body: string) => `plan "Roof" {\n  units mm\n${body}\n}\n`;
const roof = (name: string, line: string): LawRow => ({ name: `inline:${name}`, src: plan(`${BOX}\n  ${line}`) });

export const ROOF_LEVEL_INLINE_ROWS: readonly LawRow[] = [
  roof("flat-polygon", POLY),
  roof("flat-polygon-status", `${POLY} status existing`),
  roof("flat-overhang", "roof overhang 430"),
  roof("flat-overhang-wall", "roof overhang 430 wall shell status new"),
  roof("flat-verge-refused", "roof overhang 430 verge 200"),
  roof("mono-eaves", `${POLY} rise up pitch 1 eaves 3100`),
  roof("gable-eaves", "roof overhang 430 ridge x pitch 33 eaves 2400"),
  roof("edges-eaves", "roof overhang 430 edges eave eave eave eave pitch 37 eaves 2400"),
  {
    name: "inline:two-storeys",
    src: `plan "Two" {\n  units mm\n  level 1 height 2600 {\n${BOX}\n  ${POLY}\n  }\n  level 2 height 2600 {\n${BOX}\n  roof overhang 300\n  }\n}\n`,
  },
  { name: "inline:eaves-as-a-name", src: plan(`  let eaves = 300\n${BOX}\n  roof overhang eaves`) },
  { name: "inline:eaves-reassigned-after-roof", src: plan(`  let eaves = 1\n${BOX}\n  ${POLY}\n  eaves = 5`) },
  {
    name: "inline:eaves-called-after-roof",
    src: plan(
      `  component eaves(n) {\n    room id=nook at (0,0) size n x n label "Nook" uses storage\n  }\n${BOX}\n  ${POLY}\n  eaves(1000)`,
    ),
  },
  roof("eaves-on-the-next-line-refused", `${POLY}\n  eaves 3100`),
  roof("malformed-after-polygon", `${POLY} foo`),
  roof("malformed-after-overhang", "roof overhang 430 height 3100"),
  roof("ceiling-after-polygon-refused", `${POLY} ceiling 2400`),
];
