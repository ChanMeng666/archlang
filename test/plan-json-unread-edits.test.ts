/** RM9.953: an edit to a Plan JSON number that its way back does not read is named, and a dimension comes back with the warnings it had. */

import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import { compile, type Diagnostic, lint, type PlanJson, planJsonToArch, planToJson } from "../src/index.js";

type XY = readonly [number, number];
const FRAMES: ReadonlyArray<readonly [name: string, map: (p: XY) => XY]> = [
  ["as drawn", ([x, y]) => [x, y]],
  ["turned 90", ([x, y]) => [-y, x]],
  ["turned 180", ([x, y]) => [-x, -y]],
  ["turned 270", ([x, y]) => [y, -x]],
  ["mirrored in x", ([x, y]) => [-x, y]],
  ["mirrored in y", ([x, y]) => [x, -y]],
  ["mirrored on a diagonal", ([x, y]) => [y, x]],
  ["mirrored on the other diagonal", ([x, y]) => [-y, -x]],
];
const as = (p: XY): XY => p;
const at = (map: (p: XY) => XY, x: number, y: number): string => `(${map([x, y]).join(",")})`;
const plan = (body: string): string => `plan "P" {\n  units mm\n  ${body}\n}\n`;
const shell = (map: (p: XY) => XY): string => {
  const ring = [at(map, 0, 0), at(map, 9000, 0), at(map, 9000, 4000), at(map, 0, 4000)].join(" ");
  return `wall id=w exterior thickness 300 { ${ring} close }\n  room id=a polygon ${ring} label "A"`;
};
const count = (ds: readonly Diagnostic[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const d of ds) out[d.code!] = (out[d.code!] ?? 0) + 1;
  return out;
};
const ignored = (ds: readonly Diagnostic[]): string[] =>
  ds.filter((d) => d.code === "W_JSON_IGNORED_FIELD").map((d) => d.message);

/** One trip: nothing said of an unedited document, the same drawing and warnings, and a document that is its own image. */
function trip(source: string): { json: PlanJson; back: string; lint: Record<string, number> } {
  const first = compile(source, { noCache: true });
  expect(first.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const json = planToJson(source).json!;
  const back = planJsonToArch(JSON.parse(JSON.stringify(json)));
  expect(back.diagnostics).toEqual([]);
  const again = compile(back.source!, { noCache: true });
  expect(again.svg).toBe(first.svg);
  expect(count(again.diagnostics)).toEqual(count(first.diagnostics));
  expect(count(lint(back.source!))).toEqual(count(lint(source)));
  expect(planToJson(back.source!).json).toEqual(json);
  return { json, back: back.source!, lint: count(lint(source)) };
}

/** `run` with one change made to its document. */
function edited(source: string, edit: (json: PlanJson) => void): { said: string[]; json: PlanJson; source: string } {
  const json = planToJson(source).json!;
  edit(json);
  const back = planJsonToArch(json);
  expect(back.source, JSON.stringify(back.diagnostics)).toBeDefined();
  return { said: ignored(back.diagnostics), json, source: back.source! };
}

/** The stations of a chain whose 300 mm bays are narrower than their numbers, which then overlap. */
const STATIONS = [0, 2000, 2300, 5000, 5300.5, 9000];
const loop = (map: (p: XY) => XY, list: readonly number[], rest: string): string => {
  // Each bay from its two ends' plan points, so a turned plan reads the same loop.
  const ends = list.map((x) => map([x, 0]));
  const col = (k: 0 | 1): string => `[${ends.map((p) => p[k]).join(", ")}]`;
  return `let X = ${col(0)}\n  let Y = ${col(1)}\n  for i in 0..${list.length - 1} { dim (X[i],Y[i])->(X[i + 1],Y[i + 1]) ${rest} }`;
};

group("a chain one statement draws comes back as one statement (RM9.953)", () => {
  for (const [name, map] of FRAMES)
    it(`${name}: its members are not reported against each other`, () => {
      const { json, back } = trip(plan(`${shell(map)}\n  ${loop(map, STATIONS, "offset -900")}`));
      expect(json.dims!.map((d) => d.statement)).toEqual([1, 1, 1, 1, 1]);
      // The case is real: written as a statement each, they are.
      for (const d of json.dims!) delete d.statement;
      expect(count(lint(planJsonToArch(json).source!)).W_DIM_OVERLAP).toBeGreaterThan(0);
      expect(count(lint(back)).W_DIM_OVERLAP).toBeUndefined();
    });

  it("carries feet, a default offset and texts that need escaping", () => {
    const { json } = trip(
      plan(
        `${shell(as)}\n  for d in [[0ft, 6.5ft, "a\\"b"], [6.5ft, 7ft, "\\{x\\} 门"], [7ft, 9000, ""]] { dim (d[1],0)->(d[0],0) text "{d[2]}" }`,
      ),
    );
    expect(json.dims!.map((d) => [d.statement, d.offset, d.text])).toEqual([
      [1, 300, 'a"b'],
      [1, 300, "{x} 门"],
      [1, 300, ""],
    ]);
  });

  it("carries two statements one loop draws in turn, a nested loop, and a plain dimension between", () => {
    const bays =
      "for i in 0..3 { dim (X[i + 1],0)->(X[i],0) offset 900\n dim (X[i],4000)->(X[i + 1],4000) offset 900 }";
    const { json } = trip(plan(`${shell(as)}\n  let X = [0, 300, 600, 9000]\n  ${bays}`));
    expect(json.dims!.map((d) => d.statement)).toEqual([1, 2, 1, 2, 1, 2]);
    const nested =
      "for i in 0..2 { dim (0,[0,3700][i])->(0,[300,4000][i]) offset -1500\n for j in 0..3 { dim (X[j + 1],0)->(X[j],0) offset 900 + 1400 * i } }\n  dim (9000,4000)->(9000,0) offset 900";
    const deep = trip(plan(`${shell(as)}\n  let X = [0, 300, 600, 9000]\n  ${nested}`));
    expect(deep.json.dims!.map((d) => d.statement)).toEqual([1, 2, 2, 2, 1, 2, 2, 2, undefined]);
  });

  it("carries a loop in a component, placed turned and mirrored", () => {
    const body = `component c() {\n  ${shell(as)}\n  ${loop(as, STATIONS, "offset -900")}\n  }`;
    for (const frame of ["", " rotate 90", " mirror x", " rotate 270 mirror y"]) {
      const { json } = trip(plan(`${body}\n  place c() as u at (0,0)${frame}`));
      expect(json.components![0]!.body.dims!.map((d) => d.statement)).toEqual([1, 1, 1, 1, 1]);
    }
  });

  it("reports a loop drawn inside the building once, as its source did", () => {
    const got = trip(plan(`${shell(as)}\n  for y in [1000, 2000, 3000] { dim (1000,y)->(8000,y) offset 100 }`));
    expect(got.lint.W_DIM_INSIDE).toBe(1);
  });

  it("numbers nothing where no warning depends on it", () => {
    for (const list of [
      [0, 3000, 6000, 9000],
      [0, 9000],
    ]) {
      const { json, back } = trip(plan(`${shell(as)}\n  ${loop(as, list, "offset -900")}`));
      expect(json.dims!.every((d) => d.statement === undefined)).toBe(true);
      expect(back).not.toContain("for ");
    }
  });

  it("the two showcase plans that gained overlap warnings keep none", () => {
    for (const name of ["cafe-bakery", "garden-cottage"]) {
      const src = readFileSync(`examples/showcase/${name}.arch`, "utf8");
      const out = planToJson(src);
      const back = planJsonToArch(out.pages?.[0]?.json ?? out.json);
      expect(count(lint(src)).W_DIM_OVERLAP, name).toBeUndefined();
      expect(count(lint(back.source!)).W_DIM_OVERLAP, name).toBeUndefined();
    }
  });

  it("writes an edited row, and one that no longer matches its siblings, as the document says", () => {
    const src = plan(`${shell(as)}\n  ${loop(as, STATIONS, "offset -900")}`);
    const got = edited(src, (j) => {
      j.dims![0]!.from.x = -150;
      j.dims![1]!.offset = -1500;
      j.dims![3]!.text = "about 300";
    });
    expect(got.said).toEqual([]);
    const dims = planToJson(got.source).json!.dims!;
    expect(dims.map(({ statement: _s, ...d }) => d)).toEqual(got.json.dims!.map(({ statement: _s, ...d }) => d));
  });

  it("is linear in the rows: five thousand in one loop compile", () => {
    const dims = Array.from({ length: 5000 }, (_, i) => ({
      from: { x: i, y: 0 },
      to: { x: i + 1, y: 0 },
      statement: 1,
    }));
    const back = planJsonToArch({ version: 1, rooms: [], dims });
    expect(back.source!.match(/\bdim /g)).toHaveLength(1);
    expect(planToJson(back.source!).json!.dims).toHaveLength(5000);
    // Too many statements in too long a run of rows: a line each, which still compiles.
    const turns = dims.map((d, i) => ({ ...d, statement: 1 + (i % 2500) }));
    const flat = planJsonToArch({ version: 1, rooms: [], dims: turns });
    expect(planToJson(flat.source!).json!.dims).toHaveLength(5000);
  });

  it("refuses a `statement` or a `measure` of another shape, with its path", () => {
    const d = { from: { x: 0, y: 0 }, to: { x: 9, y: 0 } };
    const bad = [
      [{ ...d, statement: 0 }, "/dims/0/statement"],
      [{ ...d, statement: 1.5 }, "/dims/0/statement"],
      [{ ...d, measure: 3 }, "/dims/0/measure"],
      [{ ...d, measure: { kind: "x) }", from: d.from, to: d.to } }, "/dims/0/measure/kind"],
      [{ ...d, measure: { kind: "clear", from: d.from } }, "/dims/0/measure/to"],
    ] as const;
    for (const [row, path] of bad) {
      const out = planJsonToArch({ version: 1, rooms: [], dims: [row] });
      expect(out.source).toBeUndefined();
      expect(out.diagnostics.map((x) => x.message).join()).toContain(path);
    }
  });
});

group("a dimension with no wall to measure to says so again (RM9.953)", () => {
  for (const [name, map] of FRAMES)
    for (const kind of ["faces", "clear"])
      it(`${name}, \`dim ${kind}\``, () => {
        const src = plan(`${shell(map)}\n  dim ${kind} ${at(map, 0, 2000)}->${at(map, 12000.25, 2000)} offset 600`);
        expect(count(compile(src).diagnostics).W_DIM_NO_WALL).toBe(1);
        const { json } = trip(src);
        const [x, y] = map([kind === "faces" ? -150 : 150, 2000]);
        expect(json.dims![0]!.from).toEqual({ x, y });
        const [fx, fy] = map([0, 2000]);
        expect(json.dims![0]!.measure!.from).toEqual({ x: fx + 0, y: fy + 0 });
      });

  it("leaves a dimension that found both walls as it was", () => {
    const { json } = trip(plan(`${shell(as)}\n  dim faces (0,2000)->(9000,2000) offset 600`));
    expect(json.dims).toEqual([{ from: { x: -150, y: 2000 }, to: { x: 9150, y: 2000 }, offset: 600 }]);
  });

  it("carries a loop with one open member, and one in a component", () => {
    const body = "for x in [2000, 9000, 12000] { dim faces (0,0)->(x,0) offset 900 }";
    const { json } = trip(plan(`${shell(as)}\n  ${body}`));
    expect(json.dims!.map((d) => d.measure!.to.x)).toEqual([2000, 9000, 12000]);
    trip(plan(`component c() {\n  ${shell(as)}\n  ${body}\n  }\n  place c() as u at (500,0) rotate 90 mirror x`));
  });

  it("names an edit to `from` or `to`, and an edit to `measure` moves the dimension", () => {
    const src = plan(`${shell(as)}\n  dim faces (0,2000)->(12000,2000) offset 600`);
    const lost = edited(src, (j) => {
      j.dims![0]!.to.x = 13000;
    });
    expect(lost.said).toHaveLength(1);
    expect(lost.said[0]).toContain("/dims/0 says (-150,2000)->(13000,2000)");
    const moved = edited(src, (j) => {
      j.dims![0]!.to.x = 13000;
      j.dims![0]!.measure!.to.x = 13000;
    });
    expect(moved.said).toEqual([]);
    expect(planToJson(moved.source).json!.dims![0]!.to.x).toBe(13000);
    const plain = edited(src, (j) => {
      j.dims![0]!.to.x = 13000;
      delete j.dims![0]!.measure;
    });
    expect(plain.said).toEqual([]);
    expect(planToJson(plain.source).json!.dims![0]!.to.x).toBe(13000);
  });
});

/** Every placement whose `x` and `y` are only reported, and a piece turned by what it stands at or faces. */
const placed = (map: (p: XY) => XY): string => {
  const corner = (x: number, y: number, size: number): string => {
    const [a, b] = [map([x, y]), map([x + size, y + size])];
    return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])})`;
  };
  const room = (id: string, x: number): string => `room id=${id} ${corner(x, 0, 4000)} size 4000x4000 label "${id}"`;
  // The page edge that the top edge, as drawn, lands on.
  const [ux, uy] = map([0, -1]);
  const top = ux === 0 ? (uy < 0 ? "top" : "bottom") : ux < 0 ? "left" : "right";
  return plan(
    `${room("a", 0)}\n  ${room("b", 4000)}\n  walls from rooms exterior 200 partition 100
  wall id=stub partition thickness 100 { ${at(map, 1000, 1500)} ${at(map, 3000, 1500)} }
  door id=between between a and b at 1000 from start width 900
  window id=edge on a.${top} at center width 1200
  opening id=jamb on stub at 400 from start to jamb width 700
  furniture id=mid table in a centered size 800x600
  furniture id=corner chair in b anchor bottom-right inset 150 size 450x450
  furniture id=back sofa against wall stub segment 0 side left size 1500x700
  furniture id=side bed against b.${top} size 1400x2000
  furniture id=sees chair ${corner(7000, 1775, 450)} size 450x450 facing mid
  furniture id=free stool ${corner(6000, 3300, 400)} size 400x400`,
  );
};

group("an edit to a reported position is named (RM9.953)", () => {
  const CLAUSES = {
    between: "relation",
    edge: "relation",
    jamb: "on",
    mid: "centered",
    corner: "anchor",
    back: "against_wall",
    side: "against_edge",
  };
  for (const [name, map] of FRAMES)
    it(`${name}: each row, each coordinate, by its clause, and the way out is the one the message gives`, () => {
      const src = placed(map);
      expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const json = planToJson(src).json!;
      expect(planJsonToArch(json).diagnostics).toEqual([]);
      for (const [id, clause] of Object.entries(CLAUSES))
        for (const key of ["openings", "furniture"] as const) {
          const i = json[key].findIndex((r) => r.id === id);
          if (i < 0) continue;
          for (const axis of ["x", "y"] as const) {
            const put = (v: number) => (j: PlanJson) => {
              (j[key][i] as { x: number; y: number })[axis] = v;
            };
            const was = json[key][i]![axis]!;
            const got = edited(src, put(was + 100));
            expect(got.said, `${id}.${axis}`).toHaveLength(1);
            expect(got.said[0]).toContain(`/${key}/${i} ("${id}")`);
            expect(got.said[0]).toContain(`\`${clause}\` puts it at (${json[key][i]!.x},${json[key][i]!.y})`);
            // Rounding is no edit, and two hundredths of a millimetre are.
            expect(edited(src, put(was + 0.001)).said).toEqual([]);
            expect(edited(src, put(was - 0.02)).said).toHaveLength(1);
          }
          // Removing the clause places it by `x` and `y`.
          const freed = edited(src, (j) => {
            const row = j[key][i]! as unknown as Record<string, unknown>;
            for (const k of [clause, "segment", "side", "offset", "inset"]) delete row[k];
            row.x = (row.x as number) + 100;
          });
          expect(freed.said, id).toEqual([]);
          const back = planToJson(freed.source).json![key][i]!;
          if (key === "furniture") expect(back.x).toBe(json[key][i]!.x! + 100);
        }
      // One placed by its coordinates moves, and nothing is said.
      const free = json.furniture.findIndex((f) => f.id === "free");
      const moved = edited(src, (j) => {
        j.furniture[free]!.x! += 100;
      });
      expect(moved.said).toEqual([]);
      expect(planToJson(moved.source).json!.furniture[free]!.x).toBe(json.furniture[free]!.x! + 100);
    });

  it("a room edited alone leaves numbers behind, and the point each warning names settles them", () => {
    const src = placed(as);
    const room = (j: PlanJson): void => {
      j.rooms[0]!.height = 4100;
    };
    const got = edited(src, room);
    expect(got.said).toHaveLength(1);
    const named = [
      ...got.said[0]!.matchAll(/(?:openings|furniture)\/\d+ \("(\w+)"\) says \S+ and .*?puts it at \((\S+?),(\S+?)\)/g),
    ];
    expect(named.map((m) => m[1])).toContain("mid");
    const settled = edited(src, (j) => {
      room(j);
      for (const [, id, x, y] of named)
        Object.assign([...j.openings, ...j.furniture].find((r) => r.id === id)!, { x: Number(x), y: Number(y) });
    });
    expect(settled.said).toEqual([]);
    expect(settled.source).toBe(got.source);
  });

  it("one edited wall is one warning, which gives both ways out", () => {
    const holes = Array.from({ length: 40 }, (_, i) => `opening on w at ${i * 1000 + 300} from end to jamb width 600`);
    const src = plan(`wall id=w partition thickness 100 { (0,0) (50000,0) }\n  ${holes.join("\n  ")}`);
    const got = edited(src, (j) => {
      j.walls[0]!.points[1]!.x = 51000;
    });
    expect(got.said).toHaveLength(1);
    expect(got.said[0]).toContain("If you changed `x` or `y` to move the element: edit `on.at`, or remove the clause");
    expect(got.said[0]).toMatch(
      /If you changed something else, .*: set `x` and `y` of each row to the values named for it, as \(50400,0\) for \/openings\/0\.$/,
    );
    const one = edited(plan(`wall id=w partition thickness 100 { (0,0) (50000,0) }\n  ${holes[0]}`), (j) => {
      j.openings[0]!.width = 800;
    });
    expect(one.said).toHaveLength(1);
    expect(one.said[0]).toMatch(/: set `x` and `y` to \(49300,0\)\.$/);
  });

  it("names a turn that a wall, an edge or `facing` sets", () => {
    const src = placed(as);
    for (const id of ["back", "side", "sees"]) {
      const got = edited(src, (j) => {
        const f = j.furniture.find((x) => x.id === id)!;
        f.rotate = ((f.rotate ?? 0) + 90) % 360;
      });
      const turns = got.said.filter((m) => m.includes("`rotate` ignored as a turn"));
      expect(turns, id).toHaveLength(1);
      expect(turns[0]).toContain(`("${id}")`);
      // Both ways out: the clause to remove, and the values that keep the drawing and say nothing more.
      expect(turns[0]).toMatch(/If you changed `rotate` to turn the piece: remove `\w+`/);
      const [, r, w, h] = turns[0]!.match(
        /something else, .*: set `rotate` (\d+)(?:, `width` (\S+), `height` (\S+?))?\.$/,
      )!;
      const settled = edited(src, (j) => {
        const i = j.furniture.findIndex((x) => x.id === id);
        const now = planToJson(got.source).json!.furniture[i]!;
        const f = j.furniture[i]!;
        Object.assign(f, { rotate: Number(r), x: now.x, y: now.y });
        if (w) Object.assign(f, { width: Number(w), height: Number(h) });
      });
      expect(settled.said, id).toEqual([]);
      expect(settled.source, id).toBe(got.source);
    }
    const free = edited(src, (j) => {
      j.furniture.find((x) => x.id === "mid")!.rotate = 180;
    });
    expect(free.said).toEqual([]);
  });

  it("one warning lists twelve rows and counts the rest", () => {
    const pieces = Array.from({ length: 30 }, (_, i) => `furniture id=p${i} stool in a centered size 400x400`);
    const got = edited(plan(`room id=a at (0,0) size 9000x4000\n  ${pieces.join("\n  ")}`), (j) => {
      for (const f of j.furniture) f.x = 0;
    });
    expect(got.said).toHaveLength(1);
    expect(got.said[0]!.match(/puts it at/g)).toHaveLength(12);
    expect(got.said[0]).toContain("; and 18 more.");
  });

  it("names the box of a curved room, as a straight polygon's", () => {
    const src = plan('room id=bay polygon (0,0) (4000,0) arc (4000,3000) radius 2000 (0,3000) label "Bay"');
    trip(src);
    for (const key of ["x", "y", "width", "height"] as const) {
      const got = edited(src, (j) => {
        j.rooms[0]![key] += 10;
      });
      expect(got.said, key).toHaveLength(1);
      expect(got.said[0]).toContain('/rooms/0 ("bay")');
    }
  });

  it("reads a component's body in its own frame, and says nothing of a flattened row", () => {
    const src = plan(
      `component c(W) {\n  room id=r at (0,0) size 4000x3000 label "R"\n  walls from rooms exterior 200 partition 100
  furniture id=t table in r centered size W x 600\n  door id=d on r.bottom at center width 900\n  }
  place c(800) as u at (0,0) rotate 90\n  place c(900) as v at (9000,0) mirror x`,
    );
    trip(src);
    const body = edited(src, (j) => {
      j.components![0]!.variants![0]!.furniture[0]!.x! += 100;
    });
    expect(body.said).toHaveLength(1);
    expect(body.said[0]).toContain('/components/0/variants/0/furniture/0 ("t")');
    const row = edited(src, (j) => {
      j.furniture[1]!.x! += 100;
    });
    expect(row.said).toEqual([]);
  });
});
