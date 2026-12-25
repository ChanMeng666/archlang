/**
 * The digest of `joinWallSet`'s split with one face a wall, over the shipped examples and the 3D package's stress
 * plans (card RM9.570). Shared by `test/joinery-face-split.test.ts` and whoever takes its baseline, so that both hash
 * the same bytes.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { hatchKey, hatchOf, joinWallSet, makeVirtualWorld, resolvePlan } from "../../src/index.js";
import { sha256 } from "./digest.js";

const walk = (d: string): string[] =>
  readdirSync(d)
    .sort()
    .flatMap((f) => {
      const p = join(d, f);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith(".arch") ? [p] : [];
    });

/** One row a plan: its name, how many storeys with walls were joined, and the digest of all they gave. */
export function faceSplitDigests(repo: string): Array<readonly [name: string, levels: number, digest: string]> {
  const examples = join(repo, "examples");
  const files = Object.fromEntries(
    walk(examples).map((p) => [relative(examples, p).split(sep).join("/"), readFileSync(p, "utf8")]),
  );
  const world = makeVirtualWorld(files);
  const stress = join(repo, "packages", "archlang-3d", "test", "fixtures", "stress");
  const plans: Array<[string, string]> = [
    ...Object.entries(files).filter(([k]) => !k.startsWith("lib/")),
    ...walk(stress).map((p): [string, string] => [`stress/${relative(stress, p)}`, readFileSync(p, "utf8")]),
  ];
  return plans.map(([name, source]) => {
    const res = resolvePlan(source, { world });
    const storeys = res.levels.length > 0 ? res.levels.map((l) => l.ir) : res.ir ? [res.ir] : [];
    const parts: string[] = [];
    for (const ir of storeys) {
      const walls = ir.walls;
      if (walls.length === 0) continue;
      const groups = [...new Set(walls.map((w) => hatchKey(hatchOf(w))))];
      const faces = walls.map((_, i) => String(i));
      const index = new Map(walls.map((w, i) => [w, i] as const));
      const joined = joinWallSet(walls, groups, { faceOf: (w) => String(index.get(w)), faces });
      parts.push(JSON.stringify(joined?.result ?? null));
    }
    return [name, parts.length, sha256(parts.join("\n"))] as const;
  });
}
