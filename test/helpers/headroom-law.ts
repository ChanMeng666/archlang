/**
 * The rows and the digest body of the headroom byte law (`test/headroom-byte-identity.test.ts`), importable
 * without vitest, so its baseline was measured against an older `src/` by this very list and body: every
 * top-level example (an importing one with its folder as the world), the roof-plane fixtures, the roof-lining
 * law's inline plans (`test/tables/roof-lining-plans.ts`) and the attic plans of the headroom tests.
 *
 * The fact is opt-in, so the payload is every surface WITHOUT it: the whole-surface payload (every storey's SVG,
 * `describe()`, `lint()`, `compile().diagnostics`), then `describe()` with every OTHER opt-in fact asked for,
 * minus the `clearances.furniture` rows added after the digests were measured (RM9.193;
 * {@link withoutCatalogueFronts}).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { World } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import type { LawRow } from "./law-digest.js";
import { ROOF_LINING_INLINE_ROWS } from "../tables/roof-lining-plans.js";

/** The opt-in facts that existed before `headroom`: the payload asks for all of them. */
export const OTHER_FACTS = ["symmetry", "syntax", "depends", "clearances", "quantities", "stairs"] as const;

const ATTIC = (body: string, roof: string) => `plan "Attic" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
${body}
  ${roof}
}
`;
const WHOLE = "  room id=attic at (-150,-150) size 5300x4800";

/** The plans of `test/describe-headroom.test.ts` that the other rows do not already hold. */
const HEADROOM_INLINE_ROWS: readonly LawRow[] = [
  {
    name: "inline:attic-before",
    src: ATTIC(WHOLE, "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300"),
  },
  {
    name: "inline:attic-flat-2000",
    src: ATTIC(WHOLE, "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2000"),
  },
  {
    name: "inline:attic-partition-void",
    src: ATTIC(
      `${WHOLE}\n  wall id=p partition thickness 100 { (0,2000) (2000,2000) }\n  void id=v at (3000,1000) size 1000x1000`,
      "roof overhang 400 ridge x pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300",
    ),
  },
  {
    name: "inline:attic-partly-covered",
    src: ATTIC(
      "  room id=attic at (-150,-150) size 5300x6800",
      "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800",
    ),
  },
];

export function headroomLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({
      name: `examples/${f}`,
      src: readFileSync(join(dir, f), "utf8"),
      dir,
    }));
  const fdir = join(root, "test/fixtures/roof-planes");
  const fixtures = readdirSync(fdir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({
      name: `test/fixtures/roof-planes/${f}`,
      src: readFileSync(join(fdir, f), "utf8"),
      dir: fdir,
    }));
  const inline = [...ROOF_LINING_INLINE_ROWS, ...HEADROOM_INLINE_ROWS].map((r) =>
    r.dir ? { ...r, dir: join(root, r.dir) } : r,
  );
  return [...examples, ...fixtures, ...inline];
}

/**
 * `describe()`'s answer without the rows card RM9.193 added to `clearances` after this law's digests were
 * measured (`furniture`, the catalogue's front clearance per piece), on every storey: the digests stay the
 * measured ones, and say that nothing else of the answer moved.
 */
export function withoutCatalogueFronts<T>(summary: T): T {
  type Storey = { clearances?: { furniture?: unknown } };
  const copy = structuredClone(summary) as Storey & { levels?: Storey[] };
  for (const storey of [copy, ...(copy.levels ?? [])]) delete storey.clearances?.furniture;
  return copy as T;
}

/** SHA-256 over the whole-surface payload, then `describe()` with every other opt-in fact
 *  (its `clearances` {@link withoutCatalogueFronts}). */
export function headroomLawDigest(api: CompilerApi, src: string, world: World | undefined): string {
  const opts = world ? { world } : {};
  const others = JSON.stringify(withoutCatalogueFronts(api.describe(src, { ...opts, facts: OTHER_FACTS })));
  return sha256([allStoreysDiagnosticsPayload(api, src, opts), others].join(" "));
}
