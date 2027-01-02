/**
 * The DXF's note on room areas stands clear of everything else the file draws (card RM9.1071). The
 * file itself is read (`test/helpers/dxf-area-note.ts`), by other arithmetic than the exporter's.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, type Scene, toDxf } from "../src/index.js";
import type { ScenePrim } from "../src/scene.js";
import { corpusFiles } from "./helpers/corpus.js";
import { sha256 } from "./helpers/digest.js";
import { areaNoteOver } from "./helpers/dxf-area-note.js";
import { dxfSection, dxfStructureProblems } from "./helpers/dxf.js";

const DOOR = "door id=d at (1000,4000) width 900 wall e swing out";
const plan = (body: string, head = "") => `plan "Note" {
  ${head}
  room id=a at (0,0) size 5000x4000 label "A" uses living
  wall id=e exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  ${body}
}`;
const scenes = (src: string, dir: string): Scene[] => {
  const r = compile(src, { world: makeNodeWorld(dir) });
  return r.pages?.map((p) => p.scene) ?? (r.scene ? [r.scene] : []);
};
const written = (src: string): string => {
  const r = compile(src, { noCache: true });
  expect(r.errors).toEqual([]);
  const dxf = toDxf(r.scene!);
  expect(dxfStructureProblems(dxf)).toEqual([]);
  return dxf;
};
const read = (src: string) => areaNoteOver(written(src))!;
/** The two corners `$EXTMIN` and `$EXTMAX` state. */
const extents = (dxf: string) => {
  const header = dxfSection(dxf, "HEADER");
  const corner = (name: string) => {
    const at = header.findIndex(([code, v]) => code === 9 && v === name);
    expect(header.slice(at + 1, at + 3).map(([code]) => code)).toEqual([10, 20]);
    return [Number(header[at + 1]![1]), Number(header[at + 2]![1])] as const;
  };
  const [minX, minY] = corner("$EXTMIN");
  const [maxX, maxY] = corner("$EXTMAX");
  return { minX, minY, maxX, maxY };
};

describe("the DXF's note on room areas", () => {
  const doors = (y: number, id: string) =>
    ["hinge left", "hinge right", "hinge left"]
      .map((hinge, i) => `door id=${id}${i} at (${900 + i * 1600},${y}) width 1200 wall e swing out ${hinge}`)
      .join("\n  ");
  const front = doors(4000, "d");
  const TITLE = 'title { project "Tower" drawn_by "ABC" date "2026-01-01" }';
  const TABLES = 'title { project "T" }\n  schedule rooms\n  schedule openings\n  legend';
  it.each([
    ["one door (HUNT-66, finding 3)", DOOR, ""],
    ["the other hinge", `${DOOR} hinge right`, ""],
    ["doors all along the front", front, ""],
    ["a title block", DOOR, TITLE],
    ["doors all along, a title block and tables", front, TABLES],
    ["a small sheet", front, "paper a4 landscape\n  scale 1:50"],
  ])("is clear of %s, at the size it has without doors", (_, body, head) => {
    const plain = read(plan("", head));
    const note = read(plan(body, head));
    expect(note.over).toEqual([]);
    expect(note.others).toBeGreaterThan(plain.others);
    expect(note.size).toBeCloseTo(plain.size, 3);
  });

  it("goes under everything drawn when doors fill the front and the back, and the extents hold it", () => {
    const plain = read(plan(""));
    const dxf = written(plan(`${front}\n  ${doors(0, "b")}`));
    const note = areaNoteOver(dxf)!;
    expect(note.over).toEqual([]);
    expect(note.size).toBeCloseTo(plain.size, 3);
    // The file's y is up: under is below the lowest thing drawn, and not far below it.
    expect(note.box.maxY).toBeLessThan(note.rest.minY);
    expect(note.rest.minY - note.box.maxY).toBeLessThan(4 * note.size);
    const ext = extents(dxf);
    expect(note.box.minX).toBeGreaterThanOrEqual(ext.minX);
    expect(note.box.minY).toBeGreaterThanOrEqual(ext.minY);
    expect(note.box.maxX).toBeLessThanOrEqual(ext.maxX);
    expect(note.box.maxY).toBeLessThanOrEqual(ext.maxY);
  });

  it("gives way to each kind of linework through its place, and to none beside it", () => {
    const base = () => compile(plan(""), { noCache: true }).scene!;
    const before = areaNoteOver(toDxf(base()))!;
    // The file's y is up.
    const b = { x0: before.box.minX, x1: before.box.maxX, y0: -before.box.maxY, y1: -before.box.minY };
    const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const p = (x: number, y: number) => ({ x, y });
    const box = (x0: number, y0: number, x1: number, y1: number) => [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)];
    const around = box(b.x0 - 50, b.y0 - 50, b.x1 + 50, b.y1 + 50);
    const fill = { t: "hatch", material: "concrete", scale: 1, angle: 0 } as const;
    const arc = { center: p(cx, cy + 300), r: 300 }; // its top is at the note's middle
    const far = { center: p(cx, b.y1 + 301), r: 300 }; // its top is 1 mm under the note
    const through: ScenePrim[] = [
      { t: "line", a: p(cx, b.y0 - 200), b: p(cx, b.y1 + 200) },
      { t: "line", a: p(b.x0 + 10, cy), b: p(b.x0 + 20, cy) }, // wholly inside
      { t: "polygon", pts: [p(cx, cy), p(cx + 50, cy + 900), p(cx - 50, cy + 900)] },
      { t: "region", loops: [box(cx - 50, b.y0 - 50, cx + 50, b.y1 + 50)] },
      { ...fill, region: [around] },
      { t: "arc", ...arc, start: p(cx - 300, cy + 300), end: p(cx + 300, cy + 299.9), sweep: 1 },
      { t: "circle", ...arc },
      { t: "circle", center: p(cx, cy), r: 5 }, // wholly inside
      {
        t: "path",
        loops: [{ start: p(cx - 300, cy + 300), edges: [{ t: "arc", ...arc, to: p(cx, cy), sweep: 1 }] }],
      },
    ];
    // The same arc written from its other end.
    const other = { start: p(cx + 300, cy + 299.9), end: p(cx - 300, cy + 300) };
    through.push({ t: "arc", ...arc, ...other, sweep: 0 });
    const beside: ScenePrim[] = [
      { t: "line", a: p(b.x0, b.y1 + 1), b: p(b.x1, b.y1 + 1) },
      { t: "polygon", pts: around }, // a frame round it is not drawn over it
      { t: "circle", ...far },
      { t: "circle", center: p(cx, cy), r: b.x1 - b.x0 },
      // The circle passes through the note; the arc is its lower half.
      { t: "arc", ...arc, start: p(cx + 300, cy + 300.1), end: p(cx - 300, cy + 300.1), sweep: 1 },
      { ...fill, region: [around, box(b.x0 - 9, b.y0 - 9, b.x1 + 9, b.y1 + 9)] }, // in the hatch's hole
    ];
    const withNode = (prim: ScenePrim) => {
      const scene = base();
      scene.nodes.push({ layer: "annotations", prim, paint: { stroke: "#000" } });
      return areaNoteOver(toDxf(scene))!;
    };
    for (const prim of through) {
      const note = withNode(prim);
      expect(note.over, JSON.stringify(prim)).toEqual([]);
      expect(note.box, JSON.stringify(prim)).not.toEqual(before.box);
      expect(note.size).toBeCloseTo(before.size, 3);
    }
    for (const prim of beside) expect(withNode(prim).box, JSON.stringify(prim)).toEqual(before.box);
  });

  it("moves only the note: with its place put back, the pinned DXF it moved is the one before", () => {
    const file = "test/fixtures/wall-closure/annex-garage.arch";
    const [scene] = scenes(readFileSync(file, "utf8"), dirname(file));
    const dxf = toDxf(scene!, { roomAreas: true });
    expect(dxf.split("\n4524.25\n")).toHaveLength(3); // the insertion point and the alignment point
    // The pin of `test/load-bearing-byte-identity.test.ts` before the card.
    expect(sha256(dxf.replaceAll("\n4524.25\n", "\n-100\n"))).toBe(
      "772d006da870e10e3c27fb37d40e826b0bbafa0a51629fb75925f6d6dc2b3830",
    );
  });

  // Not with `drawingOnly`, which leaves the note out.
  const files = corpusFiles();
  const shards = 6;
  it.each(Array.from({ length: shards }, (_, i) => i))(
    "is clear of the drawing on every corpus page, part %i",
    { timeout: 30_000 },
    (i) => {
      let notes = 0;
      const over: string[] = [];
      files.forEach((file, at) => {
        if (at % shards !== i) return;
        for (const scene of scenes(readFileSync(file, "utf8"), dirname(file))) {
          const note = areaNoteOver(toDxf(scene));
          if (!note) continue;
          notes++;
          if (note.over.length) over.push(`${file}: ${note.over.join(", ")}`);
        }
      });
      expect(over).toEqual([]);
      expect(notes).toBeGreaterThan(15);
    },
  );
});
