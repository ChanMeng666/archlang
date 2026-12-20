/** RM8.14. Measure the viewer buffers and the decoded GLB, using the solid as the reference. */
import { WebIO } from "@gltf-transform/core";
import { Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type Mesh3D, partShell, type Shell, t0LocalParts } from "../src/index.js";
import { writeGlb } from "../src/glb/write.js";
import { replayGeometry } from "../src/replay/batches.js";

const box = { x0: -150, x1: 150, z0: -150, z1: 150, y0: 0, y1: 210 };

describe("corner normals", () => {
  for (const [family, width, depth, slot, panels] of [
    ["fridge", 600, 600, "appliance", 2],
    ["bed", 1500, 2000, "wood", 1],
  ] as const) {
    it(`${family}: the wide front panels stay flat up to their rounded edges`, () => {
      // Find the large vertical rectangles by their actual spans and winding. The
      // foremost ones are the two doors or the face of the headboard towards the pillows.
      const faces: { z: number; angles: number[] }[] = [];
      for (const part of t0LocalParts(family, width, depth)!) {
        if (part.mat !== slot) continue;
        const s = partShell(part)!;
        const geo = replayGeometry(s.positions, s.indices, 0);
        const p = geo.getAttribute("position"),
          normals = geo.getAttribute("normal");
        const index = geo.getIndex()!;
        for (let i = 0; i < index.count; i += 3) {
          const vertices = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
          const point = (v: number) => new Vector3().fromBufferAttribute(p, v);
          const tri = new Triangle(point(vertices[0]), point(vertices[1]), point(vertices[2]));
          const span = (k: "x" | "y") =>
            Math.max(tri.a[k], tri.b[k], tri.c[k]) - Math.min(tri.a[k], tri.b[k], tri.c[k]);
          if (tri.a.z !== tri.b.z || tri.a.z !== tri.c.z || span("x") < width / 2 || span("y") < width / 2) continue;
          const face = tri.getNormal(new Vector3());
          if (face.z <= 0) continue;
          faces.push({
            z: tri.a.z,
            angles: vertices.map((v) => (face.angleTo(new Vector3().fromBufferAttribute(normals, v)) * 180) / Math.PI),
          });
        }
      }
      const front = Math.max(...faces.map((f) => f.z));
      const angles = faces.filter((f) => f.z === front).flatMap((f) => f.angles);
      expect(angles).toHaveLength(6 * panels);
      // At 0.15° a unit normal leans less than 0.00262 sideways. Even opposing
      // tilts at that angle give <1% linear variation on these south-facing panels.
      expect(Math.max(...angles)).toBeLessThanOrEqual(0.15);
    });
  }

  for (const [family, width, depth, slot] of [
    ["bed", 1500, 2000, "linen"],
    ["chair", 450, 500, "fabric"],
  ] as const) {
    it(`${family}: all loft cap normals stay level and mirror across the centre`, () => {
      const parts = t0LocalParts(family, width, depth)!.filter((p) => p.mat === slot && p.loft);
      expect(parts).toHaveLength(1);
      const shell = partShell(parts[0]!)!;
      const geo = replayGeometry(shell.positions, shell.indices, 0);
      const positions = geo.getAttribute("position");
      const normals = geo.getAttribute("normal");
      const index = geo.getIndex()!;
      const top = Math.max(...shell.positions.filter((_, i) => i % 3 === 1)) / 1000;
      const cap = new Map<string, Vector3>();
      const up = new Vector3(0, 1, 0);
      for (let i = 0; i < index.count; i += 3) {
        const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        if (!triangle.every((v) => positions.getY(v) === top)) continue;
        for (const v of triangle) {
          const normal = new Vector3().fromBufferAttribute(normals, v);
          expect((up.angleTo(normal) * 180) / Math.PI).toBeLessThanOrEqual(0.15);
          cap.set(`${positions.getX(v)},${positions.getZ(v)}`, normal);
        }
      }
      expect(cap.size).toBe(20);
      for (const [key, normal] of cap) {
        const [x, z] = key.split(",");
        const other = cap.get(`${-Number(x)},${z}`)!;
        expect(other.toArray()).toEqual([-normal.x || 0, normal.y, normal.z]);
      }
    });
  }

  it("an isolated zero-area triangle still has a finite upward unit normal at every corner", () => {
    const geo = replayGeometry([0, 0, 0, 1000, 0, 0, 2000, 0, 0], [0, 1, 2], 0);
    const n = geo.getAttribute("normal");
    expect(geo.getIndex()!.count).toBe(3);
    expect(Array.from(n.array)).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]);
  });

  for (const loft of [
    undefined,
    [
      [0.5, 1],
      [1, 0.95],
    ] as const,
  ]) {
    it(`a ${loft ? "tapered loft" : "cylinder"} has radial sides right up to each sharp cap`, () => {
      const shell = partShell({ ...box, round: true, ...(loft && { loft }) })!;
      const g = replayGeometry(shell.positions, shell.indices, 0);
      const p = g.getAttribute("position");
      const n = g.getAttribute("normal");
      const idx = g.getIndex()!;
      // Classify by the actual triangle heights. Even a vertex shared by a cap and the
      // curved wall needs a different normal for each use.
      const mid = (box.y0 + box.y1) / 2;
      let caps = 0,
        sides = 0;
      for (let i = 0; i < idx.count; i += 3) {
        const tri = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
        const horizontal = tri.every((v) => p.getY(v) === p.getY(tri[0]!));
        for (const v of tri) {
          if (horizontal) {
            expect([n.getX(v), n.getY(v), n.getZ(v)]).toEqual([0, p.getY(v) > mid ? 1 : -1, 0]);
            caps++;
          } else {
            const x = p.getX(v),
              z = p.getZ(v);
            // A single flat facet misses the radial direction by half a sector.
            expect((x * n.getX(v) + z * n.getZ(v)) / Math.hypot(x, z)).toBeGreaterThan(0.997);
            sides++;
          }
        }
      }
      expect(caps).toBeGreaterThan(0);
      expect(sides).toBeGreaterThan(0);
    });
  }

  it("the wardrobe's bevel never shades the broad flat top, even at rounded corners", () => {
    const solids = t0LocalParts("wardrobe", 1800, 600)!.map((part) => partShell(part)!);
    const top = Math.max(...solids.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)));
    let corners = 0;
    for (const s of solids) {
      const geo = replayGeometry(s.positions, s.indices, 0);
      const idx = geo.getIndex()!,
        normals = geo.getAttribute("normal");
      for (let i = 0; i < s.indices.length; i += 3) {
        if (!s.indices.slice(i, i + 3).every((v) => s.positions[3 * v + 1] === top)) continue;
        for (let j = i; j < i + 3; j++) {
          const v = idx.getX(j);
          expect([normals.getX(v), normals.getY(v), normals.getZ(v)]).toEqual([0, 1, 0]);
          corners++;
        }
      }
    }
    expect(corners).toBeGreaterThan(6);
  });

  it("translated pieces share local buffers, preserving world corners and the viewer's unit normals", async () => {
    const shell = partShell({ ...box, squareness: 4, mat: "fabric" })!;
    const moved: Shell = {
      ...shell,
      positions: shell.positions.map((x, i) => x + [4200000, 2800000, -3000000][i % 3]!),
    };
    const mesh: Mesh3D = {
      version: 0,
      kind: "mesh3d",
      name: "pair",
      assumptions: [],
      nodes: [shell, moved].map((s, i) => ({
        key: `L1/furniture:p${i}`,
        id: `p${i}`,
        level: 1,
        kind: "furniture",
        stage: "fixtures",
        order: i,
        extras: {},
        shells: [s],
      })),
    };
    const before = JSON.stringify(mesh);
    const doc = await new WebIO().readBinary(await writeGlb(mesh));
    const nodes = doc
      .getRoot()
      .listNodes()
      .filter((n) => n.getMesh());
    expect(nodes).toHaveLength(2);
    const parts = nodes.map((n) => n.getMesh()!.listPrimitives()[0]!);
    for (const k of ["POSITION", "NORMAL"]) expect(parts[1]!.getAttribute(k)).toBe(parts[0]!.getAttribute(k));
    expect(parts[1]!.getIndices()).toBe(parts[0]!.getIndices());
    for (const [j, prim] of parts.entries()) {
      const s = mesh.nodes[j]!.shells[0]!,
        offset = nodes[j]!.getTranslation();
      const geo = replayGeometry(s.positions, s.indices, 0);
      const normals = prim.getAttribute("NORMAL")!.getArray()!,
        positions = prim.getAttribute("POSITION")!.getArray()!;
      const idx = prim.getIndices()!.getArray()!;
      expect(idx.length).toBe(s.indices.length);
      let error = 0,
        lengthError = 0;
      const viewer = geo.getAttribute("normal");
      for (const [i, v] of idx.entries()) {
        const k = geo.getIndex()!.getX(i);
        const x = normals[3 * v]!,
          y = normals[3 * v + 1]!,
          z = normals[3 * v + 2]!;
        expect([x, y, z]).toEqual([viewer.getX(k), viewer.getY(k), viewer.getZ(k)]);
        lengthError = Math.max(lengthError, Math.abs(Math.hypot(x, y, z) - 1));
        for (let axis = 0; axis < 3; axis++) {
          const world = positions[3 * v + axis]! + offset[axis]!;
          error = Math.max(error, Math.abs(world * 1e6 - s.positions[3 * s.indices[i]! + axis]!));
        }
      }
      expect(error).toBeLessThan(0.1); // µm on this 300 mm piece
      expect(lengthError).toBeLessThan(1e-6);
    }
    expect(JSON.stringify(mesh)).toBe(before);
  });
});
