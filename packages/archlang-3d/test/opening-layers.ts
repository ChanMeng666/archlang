/**
 * Where a door or a window that "does not show" is lost (card RM9.225, backlog UF.3): the layers
 * between the source and the picture, each read through the package's public exports. A piece is
 * looked for layer by layer; the first layer without it is where to look.
 *
 * 1. `scene`: the storey's openings (`adaptPlan`), from the plan's own element;
 * 2. `mesh`: the Mesh3D's nodes for it (`buildMesh`), each with at least one closed shell;
 * 3. `glb`: the same node keys in the file (`readGlbNodes`), and the glass's material translucent
 *    (`alphaMode: BLEND`), never fully clear;
 * 4. the frame: only a browser can say (`e2e/opening-visible.e2e.ts`).
 *
 * Having a mesh is not being seen: 1 to 3 say the piece exists, 4 whether a camera shows it.
 */
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { glbJson, readGlbNodes, writeGlb } from "../src/node.js";
import { WORLD } from "./corpus.js";

export interface OpeningLayers {
  /** The storey's opening of that id; absent when the scene has none. */
  scene?: { kind: string; widthMm: number; sillMm: number; headMm: number };
  /** The parts built for it: `""` is the body (a door's leaf), then `frame`, `glass`, … */
  mesh: Array<{ key: string; part: string; triangles: number }>;
  /** The keys of its nodes in the GLB. */
  glb: string[];
  /** The alpha of each translucent material its GLB nodes use, by material name. */
  translucent: Record<string, number>;
}

interface GlbJson {
  nodes: Array<{ name?: string; mesh?: number }>;
  meshes: Array<{ primitives: Array<{ material?: number }> }>;
  materials: Array<{ name: string; alphaMode?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }>;
}

/** The mesh of `source`, or a throw with the refusal's code. */
export function meshOf(source: string): { mesh: Mesh3D; scene: ReturnType<typeof sceneOf> } {
  const scene = sceneOf(source);
  return { mesh: buildMesh(scene), scene };
}

function sceneOf(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  return r.scene;
}

/**
 * Each layer's account of storey `level`'s opening `id` (a door's or a window's; ids are counted per
 * storey, so `window_1` names one on each), for `mesh` built from `scene`.
 */
export async function openingLayers(
  scene: ReturnType<typeof sceneOf>,
  mesh: Mesh3D,
  level: number,
  id: string,
): Promise<OpeningLayers> {
  const out: OpeningLayers = { mesh: [], glb: [], translucent: {} };
  const o = scene.levels.find((l) => l.level === level)?.openings.find((x) => x.id === id);
  if (o) out.scene = { kind: o.kind, widthMm: o.width / 1000, sillMm: o.sill / 1000, headMm: o.head / 1000 };
  const own = (n: { kind: string; id?: string; level: number }) =>
    (n.kind === "door" || n.kind === "window") && n.id === id && n.level === level;
  for (const n of mesh.nodes)
    if (own(n))
      out.mesh.push({
        key: n.key,
        part: n.part ?? "",
        triangles: n.shells.reduce((sum, s) => sum + s.indices.length / 3, 0),
      });
  const glb = await writeGlb(mesh);
  const keys = new Set(out.mesh.map((n) => n.key));
  // A node's name repeats on another storey (ids are per storey); its material is the kind's on each.
  const names = new Set<string>();
  for (const n of (await readGlbNodes(glb)).nodes)
    if (
      keys.has(n.key) ||
      (n.extras.id === id && n.extras.level === level && (n.extras.kind === "door" || n.extras.kind === "window"))
    ) {
      out.glb.push(n.key);
      names.add(n.name);
    }
  const json = JSON.parse(glbJson(glb)) as GlbJson;
  for (const node of json.nodes) {
    if (!node.name || !names.has(node.name) || node.mesh === undefined) continue;
    for (const p of json.meshes[node.mesh]?.primitives ?? []) {
      const m = p.material === undefined ? undefined : json.materials[p.material];
      if (m?.alphaMode === "BLEND") out.translucent[m.name] = m.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1;
    }
  }
  return out;
}
