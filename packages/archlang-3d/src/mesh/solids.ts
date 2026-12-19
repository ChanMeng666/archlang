/**
 * The vertical prisms a Mesh3D is built of, kept as they are extruded (card DS13): a section or an
 * elevation reads a plan polygon between two heights, which a shell's triangles no longer say. The
 * mesh builder writes into a {@link SolidSink} beside every shell it makes; no shell, node or ledger
 * row of the mesh reads it back, so a build with a sink and one without are the same bytes.
 *
 * A shell that is no vertical prism (a stair's stringer, a furniture part, a sloped roof) is counted in
 * {@link LeftOut}, never dropped silently. So is the part of a wall's, a lintel's or a post's solid above
 * its lowest top, where it follows a sloped roof: the prism kept stops at that top.
 */
import type { Polygon, Pt, Um } from "../scene3d/types.js";
import { tidyRings } from "./extrude.js";
import type { MeshNode, NodeKind, Shell } from "./types.js";

/** One vertical prism: the region inside `rings` (even-odd) from `z0` to `z1`, whole micrometres. */
export interface Solid {
  /** The Mesh3D node it belongs to (`MeshNode.key`); a node holds several. */
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  /** The outer ring first, then the holes, as `prism` extrudes them. */
  rings: Pt[][];
  z0: Um;
  z1: Um;
}

export type LeftOutWhy = "not-a-prism" | "above-lowest-top" | "demolished";

/** What of one mesh node is in no {@link Solid}. */
export interface LeftOut {
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  part?: string;
  why: LeftOutWhy;
  /** How many of the node's shells it is about. */
  shells: number;
  /** `above-lowest-top` only: the lowest height left out, and the highest (µm). */
  from?: Um;
  to?: Um;
}

interface Made {
  poly: Polygon;
  z0: Um;
  z1: Um;
  /** The highest point of a solid whose top slopes; absent on a plain prism. */
  top?: Um;
}

/** Collects the prisms of one build. Looked up by shell, never iterated. */
export class SolidSink {
  readonly solids: Solid[] = [];
  readonly leftOut: LeftOut[] = [];
  private readonly made = new WeakMap<Shell, Made | "with-the-first">();

  /** `shell` is the prism over `poly` from `z0` to `z1`. */
  prism(shell: Shell, poly: Polygon, z0: Um, z1: Um): void {
    this.made.set(shell, { poly, z0, z1 });
  }

  /** `shells` together are the solid over `poly` from `z0` to a top between `low` and `high`. */
  follows(shells: ReadonlyArray<Shell | null>, poly: Polygon, z0: Um, low: Um, high: Um): void {
    let first = true;
    for (const s of shells) {
      if (!s) continue;
      this.made.set(s, first ? { poly, z0, z1: low, ...(high > low ? { top: high } : {}) } : "with-the-first");
      first = false;
    }
  }

  /** `n` is in the mesh: its prisms are kept, and what of it is none is counted. */
  node(n: MeshNode): void {
    const left = (why: LeftOutWhy, shells: number, range?: { from: Um; to: Um }): void => {
      const { key, level, kind, id, part } = n;
      this.leftOut.push({ key, level, kind, id, ...(part ? { part } : {}), why, shells, ...range });
    };
    if (n.extras.status === "demolish") {
      left("demolished", n.shells.length);
      return;
    }
    let [unknown, sloped, from, to] = [0, 0, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const s of n.shells) {
      const m = this.made.get(s);
      if (m === undefined) {
        unknown++;
        continue;
      }
      if (m === "with-the-first") continue;
      const rings = m.z1 > m.z0 ? tidyRings(m.poly) : null;
      if (rings) this.solids.push({ key: n.key, level: n.level, kind: n.kind, id: n.id, rings, z0: m.z0, z1: m.z1 });
      if (m.top === undefined) continue;
      sloped++;
      from = Math.min(from, m.z1);
      to = Math.max(to, m.top);
    }
    if (unknown > 0) left("not-a-prism", unknown);
    if (sloped > 0) left("above-lowest-top", sloped, { from, to });
  }
}
