/**
 * The rows and the digest body of the WoFlV byte law (`test/woflv-byte-identity.test.ts`), importable
 * without vitest, so its baseline was measured against an older `src/` by this very list and body: the
 * headroom law's rows (`./headroom-law.ts`: every top-level example, the roof-plane fixtures, the
 * roof-lining law's inline plans and the headroom tests' attic plans) and every plan of
 * `test/describe-woflv.test.ts` that those do not already hold.
 *
 * The fact is opt-in, so the payload is every surface WITHOUT it: the whole-surface payload (every storey's
 * SVG, `describe()`, `lint()`, `compile().diagnostics`), then `describe()` with every OTHER opt-in fact,
 * minus the `clearances.furniture` rows added after the digests were measured (RM9.193; the headroom
 * law's `withoutCatalogueFronts`).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import { headroomLawRows, OTHER_FACTS as BEFORE_HEADROOM, withoutCatalogueFronts } from "./headroom-law.js";
import type { LawRow } from "./law-digest.js";

/** The opt-in facts that existed before `woflv`: the payload asks for all of them. */
export const OTHER_FACTS = [...BEFORE_HEADROOM, "headroom"] as const;

/** The design's constructed attic of `test/describe-woflv.test.ts`: inner faces x 0..5000, y 0..4500. */
const attic = (body: string, roof: string) => `plan "Attic" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
${body}
  ${roof}
}
`;
const WHOLE = '  room id=attic at (-150,-150) size 5300x4800 label "Bedroom"';
const BEFORE = "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300";
const AFTER = "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2500";
/** The L-shaped stair of `test/describe-woflv.test.ts`, whose box reaches over the room in its notch. */
const L_STAIR = `plan "L stair" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  wall id=p partition thickness 100 { (-100,2000) (3000,2000) (3000,4100) }
  room id=hall polygon (-100,-100) (6100,-100) (6100,4100) (3000,4100) (3000,2000) (-100,2000) label "Hall" uses hall
  room id=bed at (-100,2000) size 3100x2100 label "Bedroom" uses bedroom
  stair id=s dir up width 1000 {
    flight at (3500,1000) size 1000x2900
    landing at (3500,0) size 1000x1000
    flight at (1500,0) size 2000x1000
  }
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;

/** Two rooms either side of a partition under one gable, with `line` added (the wall-band plans). */
const twoRooms = (line: string) => `plan "p" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "Living" uses living
  room id=b at (4000,0) size 4000x5000 label "Bedroom" uses bedroom
  roof overhang 300 ridge y pitch 45 eaves 1500 ceiling 1500
${line}
}
`;
/** `n` rooms piled over one another (the overlap test's budget). */
const pile = (n: number) => `plan "many" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
${Array.from({ length: n }, (_, i) => `  room id=r${i} at (0,0) size ${3000 + i}x3000 label "Bed" uses bedroom`).join("\n")}
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;

/** The plans of `test/describe-woflv.test.ts` the headroom rows do not hold. */
function woflvInlineRows(root: string): LawRow[] {
  const gable = readFileSync(join(root, "test/fixtures/roof-planes/gable-room.arch"), "utf8").replace(/\r\n/g, "\n");
  const withIn = (line: string) => gable.replace("  roof", `${line}\n  roof`);
  return [
    { name: "inline:woflv-no-use", src: gable.replace(' label "Attic" uses bedroom', "") },
    { name: "inline:woflv-storage", src: gable.replace("uses bedroom", "uses bedroom storage") },
    { name: "inline:woflv-terrace", src: gable.replace(' label "Attic" uses bedroom', ' label "Roof terrace"') },
    { name: "inline:woflv-stair", src: withIn("  stair id=s1 at (2000,1000) size 1000x2500 dir up") },
    { name: "inline:woflv-column", src: withIn("  column id=c1 at (2900,1900) size 300x300") },
    { name: "inline:woflv-fireplace", src: withIn("  furniture id=fp fireplace against attic.top offset 2500") },
    { name: "inline:woflv-raised", src: gable.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000") },
    { name: "inline:woflv-attic-before", src: attic(WHOLE, BEFORE) },
    { name: "inline:woflv-attic-after", src: attic(WHOLE, AFTER) },
    {
      name: "inline:woflv-partition",
      src: attic(
        [
          '  room id=a at (-150,-150) size 1717x4800 label "Bedroom"',
          '  room id=b at (1567,-150) size 3583x4800 label "Living"',
          "  wall id=p partition thickness 100 { (1567,0) (1567,4500) }",
        ].join("\n"),
        BEFORE,
      ),
    },
    {
      name: "inline:woflv-partly-covered",
      src: attic('  room id=attic at (-150,-150) size 5300x6800 label "Bedroom"', BEFORE),
    },
    {
      name: "inline:woflv-round-room",
      src: attic(
        '  room id=attic at (-150,-150) size 2650x4800 label "Bedroom"\n  room id=tub circle at (3800,2250) radius 500 label "Bath"',
        BEFORE,
      ),
    },
    { name: "inline:woflv-overlap", src: withIn('  room id=nook at (500,500) size 2000x2000 label "Bath" uses bath') },
    { name: "inline:woflv-lift", src: withIn("  elevator id=lift at (2500,1500) size 1500x1500") },
    { name: "inline:woflv-escalator", src: withIn("  escalator id=esc at (2000,500) size 1000x3000 dir up") },
    { name: "inline:woflv-sliver", src: gable.replace("size 6200x4200", "size 6200x4300.5") },
    { name: "inline:woflv-l-stair", src: L_STAIR },
    ...[
      ["column-in-wall", "  column id=c at (-100,2000) size 200x200"],
      ["column-in-partition", "  column id=c at (3950,2000) size 100x300"],
      ["stair-in-partition", "  stair id=s at (3960,1000) size 80x3000 dir up"],
      ["column-on-floor", "  column id=c at (1000,1000) size 300x300"],
    ].map(([name, line]) => ({ name: `inline:woflv-${name}`, src: twoRooms(line!) })),
    { name: "inline:woflv-pile-400", src: pile(400) },
    { name: "inline:woflv-pile-720", src: pile(720) },
    {
      name: "inline:woflv-turning-stair-roof",
      src: readFileSync(join(root, "examples/turning-stair.arch"), "utf8")
        .replace(/\r\n/g, "\n")
        .replace("roof overhang 300\n", "roof overhang 300 ridge x pitch 45 eaves 1500 ceiling 1500\n"),
    },
  ];
}

export function woflvLawRows(root: string): LawRow[] {
  return [...headroomLawRows(root), ...woflvInlineRows(root)];
}

/** SHA-256 over the whole-surface payload, then `describe()` with every other opt-in fact
 *  (its `clearances` without the furniture rows, `withoutCatalogueFronts`). */
export function woflvLawDigest(api: CompilerApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  const others = JSON.stringify(withoutCatalogueFronts(api.describe(src, { ...opts, facts: OTHER_FACTS })));
  return sha256([allStoreysDiagnosticsPayload(api, src, opts), others].join(" "));
}
