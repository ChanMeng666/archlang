// Read the current writer's indexed GLB primitives directly, including interleaved
// accessors. Work in mm in both paths. No 3D package geometry routines here.
import assert from "node:assert/strict";

export function decode(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u32 = (i) => view.getUint32(i, true);
  assert.equal(u32(0), 0x46546c67);
  assert.equal(u32(8), bytes.length);
  const end = 20 + u32(12);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, end)));
  assert.equal(u32(end + 4), 0x004e4942);
  function read(index) {
    const a = json.accessors[index];
    const b = json.bufferViews[a.bufferView];
    const [size, get] = { 5123: [2, "getUint16"], 5125: [4, "getUint32"], 5126: [4, "getFloat32"] }[a.componentType];
    const dim = { SCALAR: 1, VEC3: 3 }[a.type];
    assert(dim && !a.sparse && !a.normalized && b.buffer === 0);
    let address = end + 8 + (b.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const values = [];
    for (let i = 0; i < a.count; i++, address += b.byteStride ?? size * dim)
      for (let j = 0; j < dim; j++) values.push(view[get](address + size * j, true));
    return values;
  }
  const nodes = [];
  function visit(i, path, parent) {
    const n = json.nodes[i];
    assert(!n.rotation && !n.scale && !n.matrix);
    const pos = parent.map((x, k) => x + (n.translation?.[k] ?? 0));
    if (n.mesh !== undefined) {
      const shells = json.meshes[n.mesh].primitives.map((p) => {
        assert.equal(p.mode ?? 4, 4);
        return {
          positions: read(p.attributes.POSITION).map((x, k) => (x + pos[k % 3]) * 1000),
          indices: read(p.indices),
          normals: read(p.attributes.NORMAL),
        };
      });
      nodes.push({ key: path + "/" + n.name, shells, extras: n.extras.archlang });
    }
    for (const j of n.children ?? []) visit(j, n.name.replace(/^level:/, ""), pos);
  }
  for (const root of json.scenes[json.scene].nodes) visit(root, "", [0, 0, 0]);
  return nodes;
}

export function metric(mesh) {
  return mesh.nodes.map(({ key, extras, shells }) => ({
    key,
    extras,
    shells: shells.map(({ positions, indices }) => {
      assert(positions.every(Number.isSafeInteger));
      return { positions: positions.map((x) => x / 1000), indices };
    }),
  }));
}

export function bounds(shells) {
  const b = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (const { positions: p } of shells)
    for (let i = 0; i < p.length; i++) {
      const a = b[i % 3];
      a[0] = Math.min(a[0], p[i]);
      a[1] = Math.max(a[1], p[i]);
    }
  return b;
}

// Vertical flux of (0, y-y0, 0) integrates to the signed enclosed volume.
// Mesh edges must pair exactly by index. GLB splits corners at normal seams
// and batches solids. Balance welded directions, allowing coincident faces.
export function inspect({ positions: p, indices: ix, normals: n }) {
  assert(p.length && !(p.length % 3) && ix.length && !(ix.length % 3));
  assert(p.every(Number.isFinite) && (!n || (n.length === p.length && n.every(Number.isFinite))));
  const vertices = [];
  const ids = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const key = n ? p[i] + "," + p[i + 1] + "," + p[i + 2] : i;
    if (!ids.has(key)) ids.set(key, ids.size);
    vertices.push(ids.get(key));
  }
  const edges = new Map();
  let zero = 0,
    opposed = 0,
    volume = 0,
    first;
  const edge = (a, b) => {
    if (n && a === b) return; // count collapsed edges via the triangle area instead
    const key = Math.min(a, b) * vertices.length + Math.max(a, b);
    const previous = edges.get(key) ?? 0;
    edges.set(key, previous + (a < b ? 1 : -1));
  };
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t],
      b = ix[t + 1],
      c = ix[t + 2];
    assert(a < vertices.length && b < vertices.length && c < vertices.length && Math.min(a, b, c) >= 0);
    edge(vertices[a], vertices[b]);
    edge(vertices[b], vertices[c]);
    edge(vertices[c], vertices[a]);
    const i = 3 * a,
      j = 3 * b,
      k = 3 * c;
    const u = p[j] - p[i],
      v = p[j + 1] - p[i + 1],
      w = p[j + 2] - p[i + 2];
    const r = p[k] - p[i],
      s = p[k + 1] - p[i + 1],
      q = p[k + 2] - p[i + 2];
    const x = v * q - w * s,
      y = w * r - u * q,
      z = u * s - v * r;
    volume += (y * (p[i + 1] - p[1] + (p[j + 1] - p[1]) + (p[k + 1] - p[1]))) / 6;
    if (x === 0 && y === 0 && z === 0) {
      zero++;
      first ??= [i, j, k].map((o) => p.slice(o, o + 3));
    } else if (n && [i, j, k].every((o) => x * n[o] + y * n[o + 1] + z * n[o + 2] < 0)) {
      opposed++;
      first ??= [i, j, k].map((o) => p.slice(o, o + 3));
    }
  }
  const unmatched = [...edges.values()].filter((x) => x !== 0).length;
  return { volume, zero, opposed, unmatched, reused: !n && edges.size * 2 !== ix.length, first };
}

export const volume = (shells) => shells.reduce((sum, s) => sum + inspect(s).volume, 0);
export const get = (nodes, key) => nodes.find((n) => n.key === key)?.shells ?? [];
