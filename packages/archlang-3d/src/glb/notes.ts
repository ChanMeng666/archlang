/**
 * What a GLB leaves out of its Scene3D (card RM9.983), as ledger rows beside the Mesh3D's own. The file's bytes say
 * nothing of it: a pinned GLB stays as it is.
 */
import type { Assumption, Level } from "../scene3d/types.js";

/** The hatch the core gives a wall with no `material`: a wall that writes it cannot be told from one that does not. */
const UNWRITTEN = "poche";

/**
 * One row for each `material` the storeys' walls write, in the order met: the plan hatches the wall by it, the GLB
 * draws every wall in the one `wall` material (a demolished one in `wall:demolish`) and does not name the word.
 */
export function glbOmissions(levels: readonly Level[]): Assumption[] {
  const words = new Set<string>();
  for (const lv of levels)
    for (const w of [...lv.walls, ...(lv.demolished ?? [])])
      if (w.material && w.material !== UNWRITTEN) words.add(w.material);
  return [...words].map((value) => ({
    kind: "wall",
    field: "material",
    value,
    provenance: "derived",
    rule: "wall-material-not-in-glb",
  }));
}
