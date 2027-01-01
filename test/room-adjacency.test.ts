/** Room adjacency needs a shared boundary run, including on a curve. */
import { expect, it } from "vitest";
import { compile, describe, feedbackForResult, makeVirtualWorld, validateIntent } from "../src/index.js";

const pair = (a: string, b: string) => `plan "Pair" {
  units mm
  room id=a ${a}
  room id=b ${b}
}`;

function check(source: string, adjacent: boolean, adjacencyTolMm?: number) {
  const d = describe(source, { adjacencyTolMm });
  expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
  expect(d.rooms.map((r) => [r.id, r.adjacent, r.adjacent_omitted])).toEqual([
    ["a", adjacent ? ["b"] : [], undefined],
    ["b", adjacent ? ["a"] : [], undefined],
  ]);
}

const tangent = pair("circle at (0,0) radius 2000", "circle at (4000,0) radius 2000");

it("excludes external and internal tangency in both directions", () => {
  expect(compile(tangent).diagnostics).toEqual([]);
  check(tangent, false);
  check(pair("circle at (0,0) radius 2000", "circle at (100,0) radius 1900"), false);
  check(pair("circle at (0,0) radius 2000", "circle at (4000.001,0) radius 2000"), false);
  check(pair("circle at (0,0) radius 1500", "circle at (2100,2800) radius 2000"), false);
});

it("does not offer a shared wall for an unmet intent at a tangent", () => {
  const source = pair("circle at (0,0) radius 2000 uses living", "circle at (4000,0) radius 2000 uses bedroom");
  const brief = { adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "join the rooms" } };
  const result = validateIntent(source, brief);
  expect(result.assertions[0]!.contact).toEqual({
    kind: "no-shared-wall",
    a: "a",
    b: "b",
    touch: "unmeasured",
    via: [],
  });
  const [prompt] = feedbackForResult(result);
  expect(prompt).toContain("Contact at a point was not measured");
  expect(prompt).not.toContain("no door can join them directly");
  expect(prompt).toContain("`door at (x,y) width <mm>`");
  for (const width of [800, 900]) {
    const door = prompt!.split("`")[1]!.replaceAll("(x,y)", "(2000,0)").replaceAll("<mm>", String(width));
    const wall = "wall partition thickness 100 { (2000,-1200) (2000,1200) }";
    const joined = source.replaceAll("}", `  ${wall}\n  ${door}\n}`);
    expect(compile(joined).errors).toEqual([]);
    expect(validateIntent(joined, brief).violations).toEqual([]);
    check(joined, false);
  }
});

it.each(["(3536,3536)", "(0,5100)"])("excludes arc endpoint contact with a shifted centre from %s", (end) => {
  const a = "polygon (0,-5000) arc (5000,0) radius 5000 cw (0,0)";
  const b = `polygon (5000,0) arc ${end} radius 5000 cw (6000,6000) (6000,0)`;
  check(pair(a, b), false);
});

it("allows for a rounded arc centre and charges its offset against the partition tolerance", () => {
  const cap = "polygon (3536,-3536) arc (5000,0) radius 5000 cw (8000,0) (8000,-3536)";
  check(pair("circle at (0,0) radius 5000", cap), true);
  check(pair("circle at (0,0) radius 5000", cap), false, 0);
  check(pair("circle at (0,0) radius 4801", cap), true);
  check(pair("circle at (0,0) radius 4800", cap), false);
});

it("uses the same boundary rule for circles and pairs of semicircles", () => {
  const forms = (x: number) => [
    `circle at (${x},0) radius 2000`,
    `polygon (${x - 2000},0) arc (${x + 2000},0) radius 2000 cw arc (${x - 2000},0) radius 2000 cw`,
  ];
  for (const a of forms(0)) {
    for (const distance of [3999, 4000, 201, 200, 0.125, 0]) {
      for (const b of forms(distance)) check(pair(a, b), distance <= 200);
    }
  }
});

it("recognises successive chords tracing the rim, in either direction", () => {
  const rim = Array.from({ length: 48 }, (_, i) => {
    const angle = (i * Math.PI) / 24;
    return `(${(2000 * Math.cos(angle)).toFixed(9)},${(2000 * Math.sin(angle)).toFixed(9)})`;
  });
  const circle = "circle at (0,0) radius 2000";
  check(pair(circle, `polygon ${rim.join(" ")}`), true);
  check(pair(circle, `polygon ${rim.slice().reverse().join(" ")}`), true);
  check(pair(circle, `polygon ${rim.join(" ")}`), false, 4);
  check(pair(circle, `polygon ${rim[0]} ${rim[1]} (3000,0)`), false);
});

it("does not turn a split tangent into a faceted rim", () => {
  check(
    pair("circle at (0,0) radius 2000", "polygon (2000,-0.01) (2000,0) (2000,0.01) (3000,1000) (3000,-1000)"),
    false,
  );
});

it("keeps decimal arcs meeting at one endpoint separate after translation", () => {
  check(
    pair(
      "polygon (20000000.1,9998999.85) arc (20001000.45,10000000.2) radius 1000.35 cw (20000000.1,10000000.2)",
      "polygon (20001000.45,10000000.2) arc (20000000.1,10001000.55) radius 1000.35 cw " +
        "(20000000.1,10001200.62) (20001200.52,10001200.62) (20001200.52,10000000.2)",
    ),
    false,
  );
});

it("excludes a straight tangent parallel to a tessellation chord", () => {
  // Rotate the tangent x = 2000 halfway between successive circle vertices.
  const angle = Math.PI / 48;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const point = (x: number, y: number) => `(${x * c - y * s},${x * s + y * c})`;
  check(
    pair("circle at (0,0) radius 2000", `polygon ${point(2000, -1000)} ${point(3000, 0)} ${point(2000, 1000)}`),
    false,
  );
});

it("keeps a shared subarc even when the rooms have no matching chord", () => {
  // (200, -4998) and (0, -5002) lie on the same circle. The short arc fits inside one chord.
  const cap = "polygon (200,-4998) arc (0,-5002) radius 5002 ccw (0,-6000) (200,-6000)";
  check(pair("polygon (-5002,0) arc (5002,0) radius 5002 cw (0,1000)", cap), true, 0);
  check(pair("circle at (0,0) radius 5002", cap), true, 0);
  check(pair("circle at (0,0) radius 4802", cap), true, 200);
  check(pair("circle at (0,0) radius 4802", cap), false, 199);
});

it("separates adjoining sweeps and keeps a run across the angle seam", () => {
  const quarter = "polygon (0,-5000) arc (5000,0) radius 5000 cw (0,0)";
  check(pair(quarter, "polygon (5000,0) arc (0,5000) radius 5000 cw (6000,6000) (6000,0)"), false);
  const west = "polygon (-3000,4000) arc (-3000,-4000) radius 5000 cw (0,0)";
  check(pair(west, "polygon (-3000,-4000) arc (-5000,0) radius 5000 ccw (-6000,0) (-6000,-4000)"), true, 0);
  check(pair(quarter, "at (0,0) size 5000x3000"), true, 0);
});

it("distinguishes a corner from a short run at the partition tolerance", () => {
  const rect = "at (0,0) size 4000x4000";
  check(pair(rect, "at (4000,4000) size 3000x3000"), false);
  check(pair("at (0,0.3) size 4000x4000.3", "at (4000,4000.6) size 3000x3000"), false);
  check(pair(rect, "at (4000,3999.9999999) size 3000x3000"), true);
  const poly = "polygon (0,0) (4000,0) (4000,2000) (4000,4000) (0,4000)";
  const next = (y: number) => `polygon (4200,${y}) (8000,4000) (8000,8000) (4200,8000)`;
  check(pair(poly, next(3999.9999999999995)), false);
  check(pair(poly, next(3999.9999)), true);
  check(pair(poly, next(3999.9999)), false, 199);
});

it("keeps tangent rooms separate in rotated and reflected imports upstairs", () => {
  const world = makeVirtualWorld({ "pair.arch": tangent });
  const d = describe(
    `plan "Tower" {
    import "pair.arch" as unit
    level 1 { room id=base at (0,0) size 4000x4000 }
    level 2 {
      place unit() as left at (0.25,0.5) rotate 90
      place unit() as right at (15000,0) mirror x
    }
  }`,
    { world },
  );
  expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
  expect(d.levels!.map((l) => l.rooms.map((r) => [r.id, r.adjacent]))).toEqual([
    [["base", []]],
    [
      ["left.a", []],
      ["left.b", []],
      ["right.a", []],
      ["right.b", []],
    ],
  ]);
});

/** A regular polygon's corners on a circle, `phase` of a step round, each rounded to `unit` mm. */
const facets = (n: number, r: number, x = 0, { phase = 0, unit = 1e-6 } = {}) =>
  Array.from({ length: n }, (_, i) => {
    const angle = ((i + phase) * 2 * Math.PI) / n;
    const at = (v: number) => (Math.round(v / unit) * unit).toFixed(6);
    return `(${at(x + r * Math.cos(angle))},${at(r * Math.sin(angle))})`;
  });
const facetted = (...args: Parameters<typeof facets>) => `polygon ${facets(...args).join(" ")}`;
const circle = (r: number, x = 0) => `circle at (${x},0) radius ${r}`;
const semicircles = (r: number, x = 0) =>
  `polygon (${x - r},0) arc (${x + r},0) radius ${r} cw arc (${x - r},0) radius ${r} cw`;

it("counts a 48-sided room round a circle as it counts a circle", () => {
  for (const phase of [0, 0.25, 0.5]) {
    for (const r of [1810, 1900, 1950, 2050, 2100, 2199]) {
      check(pair(circle(2000), circle(r)), true);
      check(pair(circle(2000), facetted(48, r, 0, { phase })), true);
      check(pair(circle(2000), `polygon ${facets(48, r, 0, { phase }).reverse().join(" ")}`), true);
      check(pair(facetted(48, r, 0, { phase }), semicircles(2000)), true);
    }
    for (const r of [1799, 2201]) {
      check(pair(circle(2000), circle(r)), false);
      check(pair(circle(2000), facetted(48, r, 0, { phase })), false);
    }
  }
});

it("reads corners written in whole millimetres, and finer facets", () => {
  for (const n of [48, 60, 72, 96, 180]) {
    for (const phase of [0, 0.3, 0.5, 0.7]) {
      check(pair(circle(2000), facetted(n, 2100, 0, { phase, unit: 1 })), true);
      check(pair(circle(2000), facetted(n, 2250, 0, { phase, unit: 1 })), false);
    }
  }
});

it("does not switch back and forth as one circle slides inside another", () => {
  // The circles stay within 200 mm of each other up to 150 mm apart, whichever way each is drawn.
  const distances = Array.from({ length: 81 }, (_, i) => 40 + i / 4).concat(49.999999, 50.000001, 0, 140, 151, 300);
  for (const d of distances) {
    const near = d <= 150;
    for (const b of [
      circle(1950, d),
      semicircles(1950, d),
      facetted(48, 1950, d),
      facetted(60, 1950, d, { phase: 0.5 }),
    ])
      for (const a of [circle(2000), semicircles(2000)]) check(pair(a, b), near);
    check(pair(facetted(48, 2000), circle(1950, d)), near);
  }
}, 30_000);

it("agrees with the boundaries measured point by point, at any offset, size and facet count", () => {
  let near = 0;
  let far = 0;
  for (let i = 0; i < 300; i++) {
    const share = (k: number) => (i * k) % 1;
    const n = 48 + Math.floor(share(0.7548) * 60);
    const r = 1800 + 400 * share(0.5698);
    const [d, turn] = [220 * share(0.6181), 2 * Math.PI * share(0.4142)];
    const ring = Array.from({ length: n }, (_, k) => {
      const angle = (2 * Math.PI * (k + share(0.318))) / n;
      return { x: d * Math.cos(turn) + r * Math.cos(angle), y: d * Math.sin(turn) + r * Math.sin(angle) };
    });
    // The farthest any point of the facets stands from the rim of radius 2000.
    const most = Math.max(
      ...ring.flatMap((p, k) =>
        Array.from({ length: 10 }, (_, j) => {
          const q = ring[(k + 1) % n]!;
          return Math.abs(Math.hypot(p.x + ((q.x - p.x) * j) / 10, p.y + ((q.y - p.y) * j) / 10) - 2000);
        }),
      ),
    );
    if (Math.abs(most - 200) < 5) continue;
    if (most < 200) near++;
    else far++;
    const points = ring.map((p) => `(${p.x.toFixed(6)},${p.y.toFixed(6)})`).join(" ");
    check(pair(circle(2000), `polygon ${points}`), most < 200);
  }
  expect(near).toBeGreaterThan(60);
  expect(far).toBeGreaterThan(60);
});

it("settles internal tangency by how far apart the circles run", () => {
  for (const [gap, near] of [
    [1, true],
    [50, true],
    [99, true],
    [100, false],
    [101, false],
    [1000, false],
  ] as const) {
    const verdicts = [-0.5, 0, 0.5].map(
      (d) => describe(pair(circle(2000), circle(2000 - gap, gap + d))).rooms[0]!.adjacent.length > 0,
    );
    expect(verdicts, `${gap}`).toEqual(gap === 100 ? [true, false, false] : [near, near, near]);
  }
  // Two arcs of a smooth curve meet at one point, with their centres in line.
  check(
    pair(
      "polygon (0,-2000) arc (2000,0) radius 2000 cw (0,0)",
      "polygon (2000,0) arc (50,1950) radius 1950 cw (2500,1950) (2500,0)",
    ),
    false,
  );
});

it("keeps tangents apart, split or not, and few long sides", () => {
  for (const n of [1, 2, 8, 40]) {
    const line = Array.from({ length: n + 1 }, (_, i) => `(2000,${-1000 + (2000 * i) / n})`).join(" ");
    check(pair(circle(2000), `polygon ${line} (3000,0)`), false);
  }
  // Whole-millimetre corners bend a slanting wall slightly. It is still one straight wall.
  for (let turn = 1; turn < 40; turn++) {
    const [c, s] = [Math.cos(turn / 7), Math.sin(turn / 7)];
    const pieces = Array.from({ length: 41 }, (_, k) => {
      const along = (k - 20) * (20 + turn);
      return `(${Math.round(2000 * c - along * s)},${Math.round(2000 * s + along * c)})`;
    });
    check(pair(circle(2000), `polygon ${pieces.join(" ")} (${Math.round(5000 * c)},${Math.round(5000 * s)})`), false);
  }
  // Facets meeting the circle from outside at one point.
  check(pair(circle(2000), facetted(48, 2100, 4100)), false);
  for (const n of [4, 8, 24, 40]) check(pair(circle(2000), facetted(n, 2000)), false);
  // An octagon stays an octagon when each side is written in pieces.
  const corners = Array.from({ length: 8 }, (_, i) => [
    2050 * Math.cos((i * Math.PI) / 4),
    2050 * Math.sin((i * Math.PI) / 4),
  ]);
  const pieces = corners.flatMap(([x, y], i) => {
    const [u, v] = corners[(i + 1) % 8]!;
    return [0, 1, 2, 3, 4, 5, 6, 7].map(
      (k) => `(${(x! + ((u! - x!) * k) / 8).toFixed(6)},${(y! + ((v! - y!) * k) / 8).toFixed(6)})`,
    );
  });
  check(pair(circle(2000), `polygon ${pieces.join(" ")}`), false);
});

it("finds a short faceted bay on a rim, whichever way the plan is turned", () => {
  for (let turn = 0; turn < 24; turn++) {
    const at = (r: number, step: number) => {
      const angle = ((turn + step / 2) * Math.PI) / 12;
      return `(${(r * Math.cos(angle)).toFixed(6)},${(r * Math.sin(angle)).toFixed(6)})`;
    };
    // Two 7.5° facets, 100 mm off a small circle, closed well clear of it.
    for (const r of [600, 2000])
      check(
        pair(
          circle(r),
          `polygon ${[at(r + 100, 0), at(r + 100, 1), at(r + 100, 2), at(r + 900, 2), at(r + 900, 0)].join(" ")}`,
        ),
        true,
      );
  }
});

it("gives both cases the same answer in turned and mirrored imports upstairs", () => {
  const world = makeVirtualWorld({
    "ring.arch": pair(circle(2000), facetted(48, 2100)),
    "nested.arch": pair(circle(2000), circle(1950, 50)),
  });
  for (const file of ["ring", "nested"]) {
    const places = ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
    const d = describe(
      `plan "Tower" {
      import "${file}.arch" as unit
      level 1 { room id=base at (0,0) size 4000x4000 }
      level 2 {
        ${places.map((p, i) => `place unit() as u${i} at (${i * 9000 + 0.25},0.5) ${p}`).join("\n        ")}
      }
    }`,
      { world },
    );
    expect(d.ok, JSON.stringify(d.diagnostics)).toBe(true);
    expect(d.levels![1]!.rooms.map((r) => [r.id, r.adjacent])).toEqual(
      places.flatMap((_, i) => [
        [`u${i}.a`, [`u${i}.b`]],
        [`u${i}.b`, [`u${i}.a`]],
      ]),
    );
  }
});

it("offers an unmet intent doors that join a round room to a faceted bay, each way up", () => {
  const brief = { adjacency: { requiredEdges: { "living-room": ["bedroom"] }, source: "join the rooms" } };
  for (const mirror of [1, -1]) {
    for (const [c, s] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      const at = (x: number, y: number) =>
        `(${(c * x - s * y * mirror).toFixed(3)},${(s * x + c * y * mirror).toFixed(3)})`;
      const rim = Array.from({ length: 9 }, (_, i) => {
        const angle = ((i - 4) * Math.PI) / 24;
        return at(2100 * Math.cos(angle), 2100 * Math.sin(angle));
      });
      const ring = [...rim, at(4500, 2000), at(4500, -2000)];
      for (const points of [ring, ring.slice().reverse()]) {
        const source = `plan "Bay" {
  units mm
  room id=a circle at (0,0) radius 2000 uses living
  room id=b polygon ${points.join(" ")} uses bedroom
  wall id=w partition thickness 100 { ${at(2050, -900)} ${at(2050, 900)} }
}`;
        const result = validateIntent(source, brief);
        expect(result.assertions[0]!.contact).toMatchObject({ kind: "shared-wall", a: "a", b: "b" });
        const doors = feedbackForResult(result)[0]!
          .split("`")
          .filter((part) => part.startsWith("door on") || part.startsWith("door at"));
        expect(doors).toHaveLength(2);
        for (const door of doors) {
          for (const width of [800, 900]) {
            const line = door
              .replaceAll("<wall>", "w")
              .replaceAll("<pos>", "50%")
              .replaceAll("(x,y)", at(2050, 0))
              .replaceAll("<mm>", String(width));
            const joined = `${source.slice(0, -1)}  ${line}\n}`;
            expect(compile(joined).errors, line).toEqual([]);
            expect(validateIntent(joined, brief).violations, line).toEqual([]);
          }
        }
      }
    }
  }
});

it("recognises a short faceted bay written in whole millimetres", () => {
  const bay = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => {
    const y = [0, 145, 291, 436, 581][Math.abs(i)]!;
    return [[10100, 10099, 10096, 10091, 10083][Math.abs(i)]!, i < 0 ? -y : y] as const;
  });
  const points = [...bay, [12000, 581], [12000, -581]] as const;
  for (const [a, b, c, d] of [
    [1, 0, 0, 1],
    [0, -1, 1, 0],
    [-1, 0, 0, -1],
    [0, 1, -1, 0],
    [-1, 0, 0, 1],
    [0, 1, 1, 0],
  ] as const) {
    const ring = points.map(([x, y]) => `(${a * x + b * y},${c * x + d * y})`);
    for (const start of [0, 3, 8, 10]) {
      const turned = [...ring.slice(start), ...ring.slice(0, start)];
      for (const list of [turned, turned.slice().reverse()]) {
        check(pair(circle(10000), `polygon ${list.join(" ")}`), true);
        check(pair(circle(9890), `polygon ${list.join(" ")}`), false);
        check(pair(circle(10310), `polygon ${list.join(" ")}`), false);
      }
    }
  }
});

it("recognises partial runs of any length and facet size, exact or in whole millimetres", () => {
  for (const unit of [1e-6, 1]) {
    for (const [rim, step] of [
      [10000, 0.95],
      [10000, 0.97],
      [2000, 3],
      [2000, 7.5],
      [5000, 2],
    ] as const) {
      for (const n of [5, 7, 8, 9, 20, 33, 40]) {
        for (const turn of [0, 0.4, 1.1, 2.9, 4.6]) {
          const bay = (off: number) => {
            const at = (r: number, k: number) => {
              const angle = turn + ((k - n / 2) * step * Math.PI) / 180;
              const near = (v: number) => (Math.round(v / unit) * unit).toFixed(6);
              return `(${near(r * Math.cos(angle))},${near(r * Math.sin(angle))})`;
            };
            const inner = Array.from({ length: n + 1 }, (_, k) => at(rim + off, k));
            // Close it behind the rim with long edges that stay clear of it.
            const sides = Math.ceil((n * step) / 40);
            const back = Array.from({ length: sides + 1 }, (_, k) => at(2 * rim, n - (k * n) / sides));
            return `polygon ${[...inner, ...back].join(" ")}`;
          };
          check(pair(circle(rim), bay(100)), true);
          check(pair(circle(rim), bay(230)), false);
        }
      }
    }
  }
}, 30_000);
