/**
 * Mesh3D → GLB (card A4; archlang-3d plan §3.6, §3.7). The same Mesh3D the replay viewer reads,
 * written with glTF-Transform: one scene, one group node per storey (`level:L<n>`) and under it one
 * node per Mesh3D node, named `<kind>:<id>[:<part>]` (its Mesh3D key without the `L<n>/` prefix, so
 * the global key `L<n>/<name>` IS the Mesh3D key), carrying the node's facts in
 * `extras.archlang`. Each primitive has corner normals and float32 positions in metres
 * (µm ÷ 10⁶, relative to a translation for furniture and precision-sensitive nodes), already in glTF axes (X plan x, Y up,
 * Z plan y). One material per kind, a floor's per
 * finish and a window's frame and glass apart (`bodyMaterialName`, visual-assets V9), an outdoor
 * surface's per kind and a fence's per style in the colour its node carries (card RM8.3); a T0 piece's
 * node keeps its one node and name but writes one primitive per material slot, material
 * `fixture:<slot>`; every colour from the palette the viewer reads too (`materials.ts`).
 *
 * Deterministic (V-DET-01): nodes in the Mesh3D's canonical order, object keys in a fixed order,
 * `asset.generator` a fixed string with no time. glTF has no "hidden" flag a validator accepts
 * without an extension, so the hidden roof is written like any node with `extras.archlang.hidden`.
 *
 * Browser-agnostic code, exported from `./glb` (`src/glb.ts`, the write half alone) and from `./node`.
 * Never from `.` or `./browser`: glTF-Transform's bundle contains a `Math.random()` (its id helper,
 * reached only when READING external resources, never on this write path), which `.`'s bundle scan
 * forbids, and `./browser` stays the replay's host alone. `test/browser-safety.test.ts` bundles
 * `./glb` for a browser, finds no Node module in its graph, and writes a GLB with the bundle under a
 * `Math.random` that records every call. The version comes from the manifest, not from
 * `scene3d/build.ts`, so `./glb` carries neither the core nor the mesh stage.
 *
 * The playground bundles this module anyway, in a lazy chunk of its own behind its Download GLB
 * button (`playground/src/glb-export.ts`, public-surfaces card X5), never in `./browser` or the
 * 3D preview's chunk. That is safe because only `writeGlb` runs there: the playground's tests load
 * the module and write with every `Math.random` caller recorded and find none on this path
 * (`playground/test/glb-export-random.test.ts`), and hold its bytes to the CLI's `build`
 * (`playground/test/glb-export.test.ts`).
 */
import { type Accessor, Document, Logger, WebIO } from "@gltf-transform/core";
import { version } from "../../package.json";
import {
  BALCONY_RAIL_PALETTE,
  FENCE_PALETTE,
  FINISH_PALETTE,
  FLOOR_FINISHES,
  type FloorFinish,
  GROUND_ROUGHNESS,
  GROUND_SPLITS,
  GROUND_TINT,
  KIND_PALETTE,
  type KindMaterial,
  linearRgb,
  type MaterialSlot,
  PALETTE,
  type SlotMaterial,
  shadedGeometry,
  slotGroups,
} from "../materials.js";
import type { Mesh3D, MeshNode } from "../mesh/types.js";

/** `asset.generator`: the package and its version (`ARCHLANG_3D_VERSION`), never a time (plan §3.7). */
export const GLB_GENERATOR = `archlang-3d ${version}`;

/**
 * The material a node's untagged (`body`) shells are written in (visual-assets V9): a floor's finish
 * (`floor:<finish>`, from `extras.finish`), a window's frame or glass, a demolished wall's ghost
 * (`wall:demolish`, B3a), else its kind. Each reads the one palette the viewer reads (`materials.ts`).
 */
export function bodyMaterialName(n: MeshNode): string {
  if (n.kind === "floor") return `floor:${FLOOR_FINISHES.find((f) => f === n.extras.finish) ?? "neutral"}`;
  if (n.kind === "wall" && n.part === "demolish") return "wall:demolish";
  if (n.kind === "window" && n.part && `window:${n.part}` in KIND_PALETTE) return `window:${n.part}`;
  // A `glazed_sliding` door's frame and glass (card SR0b); a door's lining and casing are its oak.
  if (n.kind === "door" && n.part && `door:${n.part}` in KIND_PALETTE) return `door:${n.part}`;
  // The trim and the balustrade (card RM8.6): a part with its own colour; any other part (a door's
  // lining and casing, a stair's stringers) is its kind's.
  if ((n.kind === "opening" || n.kind === "stair") && n.part && `${n.kind}:${n.part}` in KIND_PALETTE)
    return `${n.kind}:${n.part}`;
  // A roof window's frame and glass (card RM9.282); every other part of a roof is the roof's.
  if (n.kind === "roof" && n.part && `roof:${n.part}` in KIND_PALETTE) return `roof:${n.part}`;
  // The site (card RM8.3): a surface per kind, a fence per style, in the colour the node carries.
  if (n.kind === "outdoor") return `outdoor:${String(n.extras.surface)}`;
  if (n.kind === "fence") return `fence:${String(n.extras.style)}`;
  return n.kind;
}

/**
 * The palette entry behind a {@link bodyMaterialName}. An outdoor surface's or a fence's colour is
 * its node's (`extras.colour`, `mesh/outdoor.ts`), its roughness its kind's or style's.
 */
function bodyMaterial(name: string, n: MeshNode): SlotMaterial {
  if (n.kind === "outdoor" || n.kind === "fence") {
    const own =
      n.kind === "fence"
        ? n.extras.style === "balcony" || n.extras.style === "void"
          ? BALCONY_RAIL_PALETTE
          : FENCE_PALETTE[String(n.extras.style) as keyof typeof FENCE_PALETTE]
        : GROUND_SPLITS[String(n.extras.surface) as keyof typeof GROUND_SPLITS];
    const tint = GROUND_TINT[String(n.extras.surface) as keyof typeof GROUND_TINT] ?? "paving";
    const roughness = own?.roughness ?? (n.kind === "fence" ? FENCE_PALETTE.picket.roughness : GROUND_ROUGHNESS[tint]);
    const srgb = typeof n.extras.colour === "string" ? n.extras.colour : KIND_PALETTE.furniture.srgb;
    return { srgb, alpha: 1, metallic: 0, roughness };
  }
  if (name.startsWith("floor:")) return FINISH_PALETTE[name.slice("floor:".length) as FloorFinish];
  return KIND_PALETTE[name as KindMaterial] ?? KIND_PALETTE.furniture;
}

/** The glTF node name of a Mesh3D node: its key without the storey prefix (plan §3.6). */
export const glbNodeName = (n: MeshNode): string => n.key.slice(n.key.indexOf("/") + 1);

/** BigInt's decimal formatting matches the mesh prefix even past 10²¹. */
export const levelNodeName = (level: number): string => `level:L${BigInt(level)}`;

/** `extras.archlang` of a Mesh3D node: identity first, then the node's own facts, in a fixed key order. */
export function nodeExtras(n: MeshNode): Record<string, string | number | boolean> {
  const own = Object.keys(n.extras)
    .sort()
    .map((k) => [k, n.extras[k] as string | number | boolean] as const);
  return {
    key: n.key,
    kind: n.kind,
    id: n.id,
    ...(n.part ? { part: n.part } : {}),
    level: n.level,
    stage: n.stage,
    order: n.order,
    ...(n.hidden ? { hidden: true } : {}),
    ...Object.fromEntries(own),
  };
}

/** Products of long edges in integer µm can round to the same double
 * despite a nonzero determinant. Metre products stay below this range. */
function determinant(a: number, b: number, c: number, d: number): number {
  const left = a * d;
  const right = b * c;
  if (Math.abs(left) > Number.MAX_SAFE_INTEGER && Math.abs(left - right) <= 4 * Number.EPSILON * Math.abs(left))
    return Number(BigInt(a) * BigInt(d) - BigInt(b) * BigInt(c));
  return left - right;
}

/** Twice the oriented area. Compare faces before shading: corner normals can
 * be averaged across an edge, and splitting vertices never changes a position. */
function face(p: ArrayLike<number>, a: number, b: number, c: number): [number, number, number] {
  const ux = p[b]! - p[a]!;
  const uy = p[b + 1]! - p[a + 1]!;
  const uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!;
  const vy = p[c + 1]! - p[a + 1]!;
  const vz = p[c + 2]! - p[a + 2]!;
  return [determinant(uy, uz, vy, vz), determinant(uz, ux, vz, vx), determinant(ux, uy, vx, vy)];
}

/** Score the whole assembly in the same Float32 metres as the POSITION
 * accessor. A node can have several shells and material slots. */
function assess(nodes: MeshNode[], origin?: number[], stopAt = Infinity) {
  const losses = new Map<MeshNode, number>();
  let count = 0;
  let first: { anchor: number[]; positions: number[] } | undefined;
  for (const n of nodes) {
    for (const { positions, indices } of n.shells) {
      const rounded = Float32Array.from(positions, (v, i) => (v - (origin?.[i % 3] ?? 0)) / 1e6);
      for (let i = 0; i < indices.length; i += 3) {
        const a = 3 * indices[i]!;
        const b = 3 * indices[i + 1]!;
        const c = 3 * indices[i + 2]!;
        const [x, y, z] = face(positions, a, b, c);
        if (x === 0 && y === 0 && z === 0) continue;
        const [u, v, w] = face(rounded, a, b, c);
        if (x * u + y * v + z * w > 0) continue;
        // If two corners merged, anchor at one of those. The third may be kilometres away.
        if (!first) {
          const bc =
            rounded[b] === rounded[c] && rounded[b + 1] === rounded[c + 1] && rounded[b + 2] === rounded[c + 2];
          const at = bc ? b : a;
          first = { anchor: positions.slice(at, at + 3), positions };
        }
        losses.set(n, (losses.get(n) ?? 0) + 1);
        if (++count >= stopAt) return { origin, count, losses, first };
      }
    }
  }
  return { origin, count, losses, first };
}

/** At most 18 retries, in integer µm. The first anchor often suffices. The
 * centre limits the largest coordinate, the corners and eight evenly spaced
 * vertices of the affected shell give different rounding on long thin faces. */
function* alternatives(nodes: MeshNode[], first: { anchor: number[]; positions: number[] }) {
  yield first.anchor;
  const lo = first.anchor.slice();
  const hi = first.anchor.slice();
  for (const n of nodes) {
    for (const { positions } of n.shells) {
      for (let i = 0; i < positions.length; i++) {
        const k = i % 3;
        lo[k] = Math.min(lo[k]!, positions[i]!);
        hi[k] = Math.max(hi[k]!, positions[i]!);
      }
    }
  }
  yield lo.map((v, k) => Math.round((v + hi[k]!) / 2));
  for (let mask = 0; mask < 8; mask++) yield lo.map((v, k) => (mask & (1 << k) ? hi[k]! : v));
  const vertices = first.positions.length / 3;
  const samples = Math.min(vertices, 8);
  for (let i = 0; i < samples; i++) {
    const at = 3 * Math.floor((i * vertices) / samples);
    yield first.positions.slice(at, at + 3);
  }
}

/** A cut and its infill must round in the very same coordinate frame, even
 * when only one part needed a retry. Keep the original on ties and record
 * residual loss on each affected node if no single origin works for all. */
function placements(nodes: MeshNode[]) {
  const groups = new Map<string | MeshNode, MeshNode[]>();
  for (const n of nodes) {
    const host = n.kind === "wall" ? n.id : n.extras.host;
    const key = typeof host === "string" ? `${n.level}/${host}` : n;
    const group = groups.get(key);
    if (group) group.push(n);
    else groups.set(key, [n]);
  }
  const result = new Map<MeshNode, { origin: number[] | undefined; lost: number }>();
  for (const group of groups.values()) {
    const n = group[0]!;
    const origin =
      n.kind === "furniture" ? n.shells.find((s) => s.positions.length >= 3)?.positions.slice(0, 3) : undefined;
    let best = assess(group, origin);
    if (best.first) {
      for (const candidate of alternatives(group, best.first)) {
        const trial = assess(group, candidate, best.count);
        if (trial.count < best.count) best = trial;
        if (best.count === 0) break;
      }
    }
    for (const part of group) result.set(part, { origin: best.origin, lost: best.losses.get(part) ?? 0 });
  }
  return result;
}

/** The GLB of `mesh`: same Mesh3D and `generator`, same bytes. */
export async function writeGlb(mesh: Mesh3D, opts: { generator?: string } = {}): Promise<Uint8Array> {
  const doc = new Document();
  doc.setLogger(new Logger(Logger.Verbosity.SILENT));
  doc.getRoot().getAsset().generator = opts.generator ?? GLB_GENERATOR;
  const buffer = doc.createBuffer();
  const scene = doc.createScene(mesh.name);
  doc.getRoot().setDefaultScene(scene);

  const materials = new Map<string, ReturnType<Document["createMaterial"]>>();
  const material = (n: MeshNode) => {
    const key = bodyMaterialName(n);
    let m = materials.get(key);
    if (!m) {
      const p = bodyMaterial(key, n);
      m = doc
        .createMaterial(key)
        .setBaseColorFactor([...linearRgb(p.srgb), p.alpha])
        .setMetallicFactor(p.metallic)
        .setRoughnessFactor(p.roughness);
      if (p.alpha < 1) m.setAlphaMode("BLEND");
      materials.set(key, m);
    }
    return m;
  };
  /** A T0 part's slot (visual-assets V1): `fixture:<slot>`, from the one palette the viewer reads. */
  const slotMaterial = (slot: Exclude<MaterialSlot, "body">) => {
    const key = `fixture:${slot}`;
    let m = materials.get(key);
    if (!m) {
      const p = PALETTE[slot];
      m = doc
        .createMaterial(key)
        .setBaseColorFactor([...linearRgb(p.srgb), p.alpha])
        .setMetallicFactor(p.metallic)
        .setRoughnessFactor(p.roughness);
      if (p.alpha < 1) m.setAlphaMode("BLEND");
      materials.set(key, m);
    }
    return m;
  };

  // Creases need extra vertices. Share equal streams within this document so a row of
  // chairs need only store one set of positions, normals and indices. Keys are exact:
  // integer µm, fixed-point normals or indices, in order. Node identities stay separate.
  // RM8.14, row-houses with NORMAL: independent world-space streams cost 4,020,068 B.
  // Sharing alone still costs 2,364,832 B. Shared streams and furniture translations
  // bring it to 1,573,964 B within the 2,000,000 B site limit. A direct POSITION reader
  // must apply the node transform (add its translation) for world coordinates in metres.
  const streams = new Map<string, Accessor>();
  function accessor(kind: "POSITION" | "NORMAL" | "indices", data: number[]) {
    const key = kind + data.join(",");
    let a = streams.get(key);
    if (!a) {
      a = doc.createAccessor().setBuffer(buffer);
      if (kind === "indices") {
        a.setType("SCALAR").setArray(data.some((i) => i >= 0xffff) ? new Uint32Array(data) : new Uint16Array(data));
      } else {
        a.setType("VEC3").setArray(new Float32Array(kind === "POSITION" ? data.map((x) => x / 1e6) : data));
      }
      streams.set(key, a);
    }
    return a;
  }

  const placement = placements(mesh.nodes);
  const levels = new Map<number, ReturnType<Document["createNode"]>>();
  for (const n of mesh.nodes) {
    let group = levels.get(n.level);
    if (!group) {
      group = doc.createNode(levelNodeName(n.level)).setExtras({ archlang: { kind: "level", level: n.level } });
      scene.addChild(group);
      levels.set(n.level, group);
    }
    const name = glbNodeName(n);
    const gmesh = doc.createMesh(name);
    const { origin, lost } = placement.get(n)!;
    // One primitive per material slot, `body` (the kind's material) first; a node without slotted
    // shells (everything but a T0 piece) is one primitive, as before.
    for (const g of slotGroups(n.shells)) {
      const positions: number[] = [];
      const indices: number[] = [];
      for (const s of g.shells) {
        const base = positions.length / 3;
        for (const v of s.positions) positions.push(v);
        for (const i of s.indices) indices.push(base + i);
      }
      const draw = shadedGeometry(positions, indices);
      if (origin) {
        for (let i = 0; i < draw.positions.length; i++) draw.positions[i] = draw.positions[i]! - origin[i % 3]!;
      }
      const mat = g.slot === "body" ? material(n) : slotMaterial(g.slot);
      gmesh.addPrimitive(
        doc
          .createPrimitive()
          .setAttribute("POSITION", accessor("POSITION", draw.positions))
          .setAttribute("NORMAL", accessor("NORMAL", draw.normals))
          .setIndices(accessor("indices", draw.indices))
          .setMaterial(mat),
      );
    }
    const archlang = nodeExtras(n);
    if (lost) archlang.float32LostFaces = lost;
    const node = doc.createNode(name).setMesh(gmesh).setExtras({ archlang });
    if (origin) node.setTranslation([origin[0]! / 1e6, origin[1]! / 1e6, origin[2]! / 1e6]);
    group.addChild(node);
  }
  return new WebIO().writeBinary(doc);
}

/** One node read back from a GLB: its global key (`L<n>/<name>`) and its `extras.archlang`. */
export interface GlbNode {
  key: string;
  name: string;
  extras: Record<string, unknown>;
}

/**
 * The storey groups (each scene's root nodes) and every node below them at any depth, depth first
 * in file order. This module writes element nodes one level under their group only, so a node
 * nested deeper is reported too (and then named and diffed like any other), never skipped.
 */
export async function readGlbNodes(glb: Uint8Array): Promise<{ levels: string[]; nodes: GlbNode[] }> {
  const doc = await new WebIO().readBinary(glb);
  const levels: string[] = [];
  const nodes: GlbNode[] = [];
  type Node = ReturnType<Document["createNode"]>;
  const walk = (parent: Node, prefix: string): void => {
    for (const c of parent.listChildren()) {
      const extras = (c.getExtras() as { archlang?: Record<string, unknown> }).archlang ?? {};
      nodes.push({ key: `${prefix}${c.getName()}`, name: c.getName(), extras });
      walk(c, prefix);
    }
  };
  for (const scene of doc.getRoot().listScenes()) {
    for (const group of scene.listChildren()) {
      const lv = group.getName();
      levels.push(lv);
      walk(group, lv.startsWith("level:") ? `${lv.slice("level:".length)}/` : "");
    }
  }
  return { levels, nodes };
}
