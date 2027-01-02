/**
 * What a GLB says about itself, read from its bytes alone (card RM9.983): the storeys and the nodes under them, with
 * their transforms, and the closed pieces of each mesh. `archlang3d check model.glb` has no plan to compare with, so
 * it reads the solids back from the file instead of from a Mesh3D.
 *
 * The file may be anyone's. Nothing here recurses, allocates by a number the file states before that number is
 * bounded (`glbTooLarge`), or reads past the bytes it was given; what cannot be read is a failure line, never a throw
 * the caller has to know about (`check/verify.ts` still catches one). Work is the file's bytes, plus its accessors'
 * elements (sorted, to find the ones at one place), plus the corners of its primitives, each counted in `GLB_LIMITS`.
 */

/** What `check model.glb` reads at most. Counts, never time. */
export const GLB_LIMITS = {
  /** The whole file, bytes. */
  bytes: 256 * 1024 * 1024,
  nodes: 100_000,
  /** Elements of all accessors together: a vertex, a normal, an index each count one. */
  elements: 12_000_000,
  /** Triangle corners of all meshes together. Parts drawn from the same two streams (a row of equal chairs) count once. */
  corners: 9_000_000,
  /** Edges waiting for their reverse at once. A surface with more is not looked at further: it is open. */
  openEdges: 1_000_000,
} as const;

const MAGIC = 0x46546c67;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const count = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const at = (v: unknown, i: unknown): Obj | undefined => {
  const o = typeof i === "number" ? list(v)[i] : undefined;
  return isObj(o) ? o : undefined;
};

/** A file's own words in a message: no control characters, and no longer than a line. */
export function said(v: unknown, most = 120): string {
  const s = typeof v === "string" ? v : (JSON.stringify(v) ?? String(v));
  // Cut first: the rest of a long name is never read. By code point, so no pair is split.
  const head = [...s.slice(0, 2 * most)];
  const clean = head
    .slice(0, most)
    .join("")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
  return head.length > most || s.length > 2 * most ? `${clean}…` : clean;
}

export interface GlbParts {
  json: Obj;
  /** The BIN chunk; empty when the file has none. */
  bin: Uint8Array;
}

/** The two chunks of a GLB. Throws a plain message on bytes that are none. */
export function glbParts(glb: Uint8Array): GlbParts {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (glb.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error("not a GLB (no glTF magic)");
  const end = 20 + view.getUint32(12, true);
  if (end > glb.byteLength) throw new Error("the GLB ends inside its JSON chunk");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(glb.subarray(20, end)));
  } catch {
    throw new Error("the GLB's JSON chunk is not JSON");
  }
  if (!isObj(json)) throw new Error("the GLB's JSON chunk is not an object");
  if (end + 8 > glb.byteLength) return { json, bin: new Uint8Array(0) };
  const stop = end + 8 + view.getUint32(end, true);
  if (stop > glb.byteLength) throw new Error("the GLB ends inside its binary chunk");
  return { json, bin: glb.subarray(end + 8, stop) };
}

const streamsOf = (prim: Obj): { position: unknown; indices: unknown; key: string } => {
  const position = isObj(prim.attributes) ? prim.attributes.POSITION : undefined;
  return { position, indices: prim.indices, key: `${said(position)}/${said(prim.indices)}` };
};

/** Why the file is past what the checks read, or nothing. Read from the counts the JSON states, before any is used. */
export function glbTooLarge({ json }: GlbParts): string | undefined {
  const over = (n: number, what: string, most: number): string | undefined =>
    n > most ? `the GLB has ${n} ${what}; the checks read at most ${most}` : undefined;
  const accessors = list(json.accessors);
  const size = (i: unknown): number => count(at(accessors, i)?.count);
  let elements = 0;
  for (let i = 0; i < accessors.length; i++) elements += size(i);
  let corners = 0;
  const met = new Set<string>();
  for (const m of list(json.meshes)) {
    for (const p of list(isObj(m) ? m.primitives : undefined)) {
      if (!isObj(p)) continue;
      const { position, indices, key } = streamsOf(p);
      if (met.has(key)) continue;
      met.add(key);
      corners += size(indices ?? position);
    }
  }
  return (
    over(list(json.nodes).length, "nodes", GLB_LIMITS.nodes) ??
    over(elements, "accessor elements", GLB_LIMITS.elements) ??
    over(corners, "triangle corners", GLB_LIMITS.corners)
  );
}

/** One node below a storey's group, as the file has it. */
export interface FileNode {
  key: string;
  name: string;
  extras: Obj;
  /** Index into the file's meshes, when the node has one. */
  mesh?: number;
  /** Its storey's group. */
  group: string;
  /** Directly under the group. */
  direct: boolean;
  translation: readonly number[];
  /** A rotation, a scale or a matrix that is not the identity. */
  turned: boolean;
}

export interface FileGroup {
  name: string;
  extras: Obj;
  moved: boolean;
  mesh: boolean;
  children: number;
}

export interface FileTree {
  groups: FileGroup[];
  nodes: FileNode[];
  /** Nodes of the file no scene reaches. */
  loose: number;
  /** A node met twice in the tree (two parents, or a ring); it is read once. */
  twice: number;
}

const same = (v: unknown, want: readonly number[]): boolean =>
  v === undefined || (Array.isArray(v) && v.length === want.length && want.every((x, i) => v[i] === x));
const ZERO = [0, 0, 0];
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const facts = (n: Obj): Obj => (isObj(n.extras) && isObj(n.extras.archlang) ? n.extras.archlang : {});
const turned = (n: Obj): boolean =>
  !same(n.rotation, [0, 0, 0, 1]) || !same(n.scale, [1, 1, 1]) || !same(n.matrix, IDENTITY);

/** Every scene's groups and the nodes below them, depth first in file order (as `readGlbNodes`), each node once. */
export function fileTree({ json }: GlbParts): FileTree {
  const all = list(json.nodes);
  const met = new Set<unknown>();
  const out: FileTree = { groups: [], nodes: [], loose: 0, twice: 0 };
  const take = (i: unknown): Obj | undefined => {
    const n = at(all, i);
    if (!n) return undefined;
    if (met.has(i)) {
      out.twice++;
      return undefined;
    }
    met.add(i);
    return n;
  };
  for (const s of list(json.scenes)) {
    for (const g of list(isObj(s) ? s.nodes : undefined)) {
      const group = take(g);
      if (!group) continue;
      const name = typeof group.name === "string" ? group.name : "";
      const prefix = name.startsWith("level:") ? `${name.slice("level:".length)}/` : "";
      out.groups.push({
        name,
        extras: facts(group),
        moved: turned(group) || !same(group.translation, ZERO),
        mesh: group.mesh !== undefined,
        children: list(group.children).length,
      });
      const stack = list(group.children)
        .map((i) => ({ i, direct: true }))
        .reverse();
      for (let next = stack.pop(); next; next = stack.pop()) {
        const n = take(next.i);
        if (!n) continue;
        const own = typeof n.name === "string" ? n.name : "";
        out.nodes.push({
          key: `${prefix}${own}`,
          name: own,
          extras: facts(n),
          ...(typeof n.mesh === "number" ? { mesh: n.mesh } : {}),
          group: name,
          direct: next.direct,
          translation: same(n.translation, ZERO) ? ZERO : (list(n.translation) as number[]),
          turned: turned(n),
        });
        const below = list(n.children);
        for (let k = below.length - 1; k >= 0; k--) stack.push({ i: below[k], direct: false });
      }
    }
  }
  out.loose = all.length - met.size;
  return out;
}

/** The meshes' primitives that name no material, by mesh index: how many of how many. */
export function bareMeshes({ json }: GlbParts): Map<number, { bare: number; all: number }> {
  const out = new Map<number, { bare: number; all: number }>();
  list(json.meshes).forEach((m, i) => {
    const prims = list(isObj(m) ? m.primitives : undefined);
    const bare = prims.filter((p) => !isObj(p) || at(json.materials, p.material) === undefined).length;
    if (bare > 0 || prims.length === 0) out.set(i, { bare, all: prims.length });
  });
  return out;
}

const WIDTH: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

/** An accessor's numbers as the exporter writes them (plain, in the binary chunk), or why they cannot be read. */
function numbers({ json, bin }: GlbParts, index: unknown, type: "VEC3" | "SCALAR"): Float64Array | string {
  const a = at(json.accessors, index);
  const n = count(a?.count);
  if (!a || n === 0) return "no data";
  if (a.sparse !== undefined || a.normalized === true || a.type !== type) return "not stored as plain numbers";
  const code = a.componentType as number;
  const width = WIDTH[code];
  if (!width || (type === "VEC3") !== (code === 5126)) return "not stored as plain numbers";
  const v = at(json.bufferViews, a.bufferView);
  const b = at(json.buffers, v?.buffer);
  if (!v || !b || v.buffer !== 0 || b.uri !== undefined) return "not in the file";
  const per = type === "VEC3" ? 3 : 1;
  const stride = count(v.byteStride) || per * width;
  const start = count(v.byteOffset) + count(a.byteOffset);
  if (start + (n - 1) * stride + per * width > bin.byteLength) return "past the end of the file";
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float64Array(n * per);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < per; k++) {
      const p = start + i * stride + k * width;
      out[per * i + k] =
        code === 5126
          ? view.getFloat32(p, true)
          : width === 4
            ? view.getUint32(p, true)
            : width === 2
              ? view.getUint16(p, true)
              : view.getUint8(p);
    }
  }
  return out;
}

/** Each value's place among the distinct values. By sorting, so its cost does not hang on what the values are. */
function ranks(values: Float64Array): Float64Array {
  const sorted = values.slice().sort();
  let distinct = 0;
  // -0 and 0 are one value.
  for (const v of sorted) if (distinct === 0 || v !== sorted[distinct - 1]) sorted[distinct++] = v;
  return values.map((v) => {
    let lo = 0;
    let hi = distinct - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((sorted[mid] as number) < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  });
}

/** One number per vertex, the same for vertices at the same place: a crease stores a corner more than once. */
function welded(p: Float64Array): Float64Array {
  const n = p.length / 3;
  let ids = ranks(Float64Array.from({ length: n }, (_, i) => p[3 * i] as number));
  for (const k of [1, 2]) {
    const axis = ranks(Float64Array.from({ length: n }, (_, i) => p[3 * i + k] as number));
    // Both are under `n`, and `n` squared is a whole number a double holds (`GLB_LIMITS.elements`).
    ids = ranks(ids.map((id, i) => id * n + (axis[i] as number)));
  }
  return ids;
}

export interface MeshSolids {
  /** Closed pieces found. */
  closed: number;
  /** Edges with no matching reverse edge. */
  open: number;
  /** Closed pieces whose faces point in. */
  inward: number;
  /** Faces left that hold no volume: a solid pressed flat. */
  flat: number;
  /** Why a primitive could not be read. */
  unread?: string;
}

/**
 * The solids of each mesh. A primitive's triangles keep the order of the closed shells they were written from
 * (`glb/write.ts`), so a piece ends where every edge so far has met its reverse, and each piece is measured alone:
 * one turned inside out is not hidden by a larger one beside it. Merging corners at one place keeps a closed
 * surface closed, so single-precision rounding opens nothing.
 */
export function meshSolids(parts: GlbParts): MeshSolids[] {
  // Streams are shared between primitives: each is read and welded once.
  const streams = new Map<unknown, { p: Float64Array; ids: Float64Array } | string>();
  const indexes = new Map<unknown, Float64Array | string>();
  const positions = (i: unknown) => {
    let s = streams.get(i);
    if (s === undefined) {
      const p = numbers(parts, i, "VEC3");
      s = typeof p === "string" ? `positions ${p}` : { p, ids: welded(p) };
      streams.set(i, s);
    }
    return s;
  };
  const corners = (i: unknown) => {
    let s = indexes.get(i);
    if (s === undefined) {
      const p = numbers(parts, i, "SCALAR");
      s = typeof p === "string" ? `indices ${p}` : p;
      indexes.set(i, s);
    }
    return s;
  };
  const known = new Map<string, MeshSolids>();
  const solids = (prim: Obj): MeshSolids => {
    const { position, indices, key } = streamsOf(prim);
    let one = known.get(key);
    if (!one) {
      one = none();
      known.set(key, one);
      const s = positions(position);
      const ix = indices === undefined ? undefined : corners(indices);
      if (typeof s === "string") one.unread = s;
      else if (typeof ix === "string") one.unread = ix;
      else solidsOf(s.p, s.ids, ix, one);
    }
    return one;
  };
  return list(parts.json.meshes).map((m) => {
    const out = none();
    for (const prim of list(isObj(m) ? m.primitives : undefined)) {
      if (!isObj(prim)) continue;
      if (prim.mode !== undefined && prim.mode !== 4) {
        out.unread = "it is not drawn as triangles";
        continue;
      }
      const one = solids(prim);
      out.closed += one.closed;
      out.open += one.open;
      out.inward += one.inward;
      out.flat += one.flat;
      if (one.unread) out.unread = one.unread;
    }
    return out;
  });
}

const none = (): MeshSolids => ({ closed: 0, open: 0, inward: 0, flat: 0 });

function solidsOf(p: Float64Array, ids: Float64Array, ix: Float64Array | undefined, out: MeshSolids): void {
  const n = ids.length;
  const total = ix ? ix.length : n;
  // Directed edges less their reverses, by undirected edge; an edge that has met its reverse is taken out.
  const edges = new Map<number, number>();
  const edge = (a: number, b: number): void => {
    if (a === b) return;
    const key = a < b ? a * n + b : b * n + a;
    const now = (edges.get(key) ?? 0) + (a < b ? 1 : -1);
    if (now === 0) edges.delete(key);
    else edges.set(key, now);
  };
  let volume = 0; // six times
  let area = 0; // twice
  let reach = 0;
  let from = -1;
  let faces = 0;
  const reset = (): void => {
    volume = 0;
    area = 0;
    reach = 0;
    from = -1;
    faces = 0;
  };
  for (let t = 0; t + 2 < total; t += 3) {
    const v = [0, 1, 2].map((k) => (ix ? (ix[t + k] as number) : t + k)) as [number, number, number];
    if (v.some((i) => i >= n)) {
      out.unread = "an index names no vertex";
      return;
    }
    if (from < 0) from = 3 * v[0];
    // From the piece's own first corner: a far building does not lose its volume in the products.
    const c = v.map((i) => [0, 1, 2].map((k) => (p[3 * i + k] as number) - (p[from + k] as number))) as number[][];
    const [a, b, d] = c as [number[], number[], number[]];
    const u = [0, 1, 2].map((k) => (b[k] as number) - (a[k] as number)) as [number, number, number];
    const w = [0, 1, 2].map((k) => (d[k] as number) - (a[k] as number)) as [number, number, number];
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const;
    volume += (a[0] as number) * f[0] + (a[1] as number) * f[1] + (a[2] as number) * f[2];
    area += Math.sqrt(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]);
    for (const i of v) for (let k = 0; k < 3; k++) reach = Math.max(reach, Math.abs(p[3 * i + k] as number));
    faces++;
    const [x, y, z] = v.map((i) => ids[i] as number) as [number, number, number];
    edge(x, y);
    edge(y, z);
    edge(z, x);
    if (edges.size > GLB_LIMITS.openEdges) break;
    if (edges.size > 0) continue;
    if (volume > 0) {
      out.closed++;
      reset();
    } else if (volume < -3 * area * reach * 2 ** -23) {
      // Further in than single precision can carry a thin piece's faces.
      out.closed++;
      out.inward++;
      reset();
    }
    // Else a closed piece of no volume (two faces that met by rounding): it belongs with what follows.
  }
  out.open += edges.size;
  if (edges.size === 0 && area > 0) out.flat += faces;
}
