/**
 * The rows and the digest body of the opening-head byte law (`test/opening-head-byte-identity.test.ts`),
 * importable without vitest, so its baseline was measured against `main`'s `src/` by this very list and
 * body: every top-level example (an importing one with its folder as the world), then the inline plans
 * below. None declares a roof plane: each sits on a path the rule's input forks from, a written `head` on
 * all three kinds, one the host wall clamps or refuses, one on a placed instance, beside a bare roof outline.
 *
 * The payload adds the lint coverage report to the whole-surface one, because the rule files its
 * unjudged openings there and nowhere else.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { lintWithCoverage } from "../../src/index.js";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import type { LawRow } from "./law-digest.js";

/** The compiler surface the law reads, handed in so an older tree can be measured. */
export interface OpeningHeadApi extends CompilerApi {
  lintWithCoverage: typeof lintWithCoverage;
}

const BOX = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (3000,0) (3000,4000) }
  room id=main at (0,0) size 3000x4000 label "Main" uses living
  room id=bed at (3000,0) size 3000x4000 label "Bed" uses bedroom`;

const OPENINGS = `  door id=front at (1500,4000) width 900 head 2000
  window id=w1 at (0,2000) width 1200 sill 600 head 2600
  opening id=o1 at (3000,2000) width 1000 head 2400`;

const plan = (body: string) => `plan "Heads" {\n  units mm\n${body}\n}\n`;

export const OPENING_HEAD_INLINE_ROWS: readonly LawRow[] = [
  { name: "inline:written-heads", src: plan(`${BOX}\n${OPENINGS}`) },
  { name: "inline:written-heads-bare-overhang", src: plan(`${BOX}\n${OPENINGS}\n  roof overhang 500`) },
  {
    name: "inline:written-heads-bare-polygon",
    src: plan(`${BOX}\n${OPENINGS}\n  roof polygon (-500,-500) (6500,-500) (6500,4500) (-500,4500)`),
  },
  { name: "inline:head-above-wall", src: plan(`  height 2300\n${BOX}\n${OPENINGS}`) },
  {
    name: "inline:head-refused",
    src: plan(
      `${BOX}\n  window id=w1 at (0,2000) width 1200 sill 900 head 800\n  door at (1500,4000) width 900 head 0`,
    ),
  },
  {
    name: "inline:head-on-placed-instance",
    src: plan(
      `  component cell() {\n    wall exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }\n` +
        `    room id=r at (0,0) size 3000x3000 label "Cell"\n    window at (1500,0) width 900 head 2200\n` +
        `    door at (1500,3000) width 900 head 2050\n  }\n` +
        `  place cell() as a at (0,0)\n  place cell() as b at (9000,0) rotate 90 mirror x\n  roof polygon (-500,-500) (3500,-500) (3500,3500) (-500,3500)`,
    ),
  },
  {
    name: "inline:heads-on-two-storeys",
    src: plan(
      `  level 0 height 2800 {\n${BOX}\n${OPENINGS}\n  }\n  level 1 height 2700 {\n${BOX}\n${OPENINGS}\n  roof overhang 400\n  }`,
    ),
  },
];

export function openingHeadLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...OPENING_HEAD_INLINE_ROWS];
}

/** SHA-256 over every storey's SVG, `describe()`, `lint()` and `compile().diagnostics`, then the coverage report. */
export function openingHeadDigest(api: OpeningHeadApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  return sha256(
    [allStoreysDiagnosticsPayload(api, src, opts), JSON.stringify(api.lintWithCoverage(src, opts).coverage)].join(" "),
  );
}
