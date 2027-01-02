/**
 * What HUNT-59 left of furniture drawn by its outline (cards RM9.962, RM9.990, RM9.913, RM9.888):
 * each check against the same shape laid as rectangles, in every placement of a component.
 */
import { expect, it, suite } from "vitest";
import { frontRayEntry, frontRayHit } from "../src/furniture-facing.js";
import { outlineBoxes, pointInPolygon, polygonArea, rectRing } from "../src/geometry/polygon.js";
import {
  applyFixes,
  compile,
  describe,
  lint,
  planJsonToArch,
  planToJson,
  suggestTopology,
  toDxf,
} from "../src/index.js";

const frames = [0, 1, 2, 3, 4, 5, 6, 7];

/** `body` as a plan, or as a component placed in one of the eight frames. */
function plan(body: string, frame?: number): string {
  const placed =
    frame === undefined
      ? body
      : `component kit() {
${body}
}
place kit() as u at (5000,5000) rotate ${90 * (frame % 4)}${frame >= 4 ? " mirror x" : ""}`;
  return `plan "Kitchen" {\n${placed}\n}`;
}

const codes = (src: string): (string | undefined)[] => compile(src).diagnostics.map((d) => d.code);
const chairTurn = (src: string): number | undefined =>
  describe(src)!.furniture.find((f) => f.category === "chair")!.rotate;

suite("facing an outline (HUNT-59, item 2)", () => {
  const L = "(0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)";
  const tiles = "furniture island id=i at (0,0) size 400x2000\n  furniture island id=j at (400,0) size 1600x400";
  const outlines = [`polygon ${L}`, `polygon ${L.split(" ").reverse().join(" ")}`];

  it.each(frames)(
    "a chair in the empty corner of an L faces the nearer arm, as beside its tiles (frame %i)",
    (frame) => {
      const chair = "furniture chair at (500,900) size 400x400 facing i";
      const control = plan(`${tiles}\n  ${chair}`, frame);
      expect(codes(control)).toEqual([]);
      for (const shape of outlines) {
        const src = plan(`furniture island id=i ${shape}\n  ${chair}`, frame);
        expect(codes(src)).toEqual([]);
        expect(chairTurn(src)).toBe(chairTurn(control));
      }
      // Written in the component's own frame, the turn is the one toward the left arm.
      if (frame === undefined || frame === 0) expect(chairTurn(control)).toBe(90);
    },
  );

  it("the other arm, when it is the nearer one", () => {
    const src = plan(`furniture island id=i polygon ${L}\n  furniture chair at (900,500) size 400x400 facing i`);
    expect(codes(src)).toEqual([]);
    expect(chairTurn(src)).toBe(180);
  });

  it("equally near both arms is a tie that says how far, not an overlap", () => {
    const src = plan(`furniture island id=i polygon ${L}\n  furniture chair at (500,500) size 400x400 facing i`);
    const [d] = compile(src).diagnostics;
    expect(d!.code).toBe("E_FACING_TIE");
    expect(d!.message).toContain("equally near, 100 mm away");
    expect(d!.message).not.toContain("overlaps");
    // The message's own remedy compiles: `rotate` in place of `facing`, at either turn.
    for (const turn of [90, 180]) expect(codes(src.replace("facing i", `rotate ${turn}`))).toEqual([]);
  });

  it("a chair on the outline still ties as an overlap, and one past the open corner still misses", () => {
    const on = plan(`furniture island id=i polygon ${L}\n  furniture chair at (0,0) size 400x400 facing i`);
    expect(compile(on).diagnostics[0]!.message).toContain("overlaps");
    const off = plan(`furniture island id=i polygon ${L}\n  furniture chair at (2500,2500) size 400x400 facing i`);
    expect(codes(off)).toEqual(["E_FACING_MISS"]);
  });

  it("a ray along an edge enters nothing; one through a corner point goes on to what is behind", () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 2000, y: 0 },
      { x: 2000, y: 400 },
      { x: 400, y: 400 },
      { x: 400, y: 2000 },
      { x: 0, y: 2000 },
    ];
    // Front ray up (turn 180) along x = 400, the inside face of the upright: it meets the top arm at y = 400.
    expect(frontRayEntry({ x: 200, y: 900, w: 400, h: 400 }, 180, ring)).toBe(500);
    // Along x = 0, the outer face: never inside.
    expect(frontRayEntry({ x: -200, y: 2500, w: 400, h: 400 }, 180, ring)).toBeNull();
    // A diamond's corner on the ray: the ray passes through the outline from the corner on.
    const diamond = [
      { x: 0, y: 500 },
      { x: 500, y: 0 },
      { x: 1000, y: 500 },
      { x: 500, y: 1000 },
    ];
    expect(frontRayEntry({ x: 300, y: -800, w: 400, h: 400 }, 0, diamond)).toBe(400);
    // Touching a corner from outside is not entering.
    expect(frontRayEntry({ x: -200, y: -800, w: 400, h: 400 }, 0, diamond)).toBeNull();
  });

  it("agrees with the rectangle's own reading on every rectangle, at every turn", () => {
    let seed = 7;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    let hits = 0;
    for (let k = 0; k < 4000; k++) {
      const self = {
        x: next(40) * 50 - 1000,
        y: next(40) * 50 - 1000,
        w: 50 + next(8) * 50,
        h: 50 + next(8) * 50,
      };
      const target = {
        x: next(40) * 50 - 1000,
        y: next(40) * 50 - 1000,
        w: 50 + next(12) * 50,
        h: 50 + next(12) * 50,
      };
      const ring = rectRing(target);
      for (const turn of [0, 90, 180, 270]) {
        const want = frontRayHit(self, turn, target);
        expect(frontRayEntry(self, turn, ring)).toBe(want);
        expect(frontRayEntry(self, turn, [...ring].reverse())).toBe(want);
        if (want !== null) hits++;
      }
    }
    expect(hits).toBeGreaterThan(1000);
  });

  it("a four-corner outline turns a chair exactly as the rectangle does", () => {
    for (const at of ["(300,700)", "(-500,100)", "(1100,100)", "(300,-500)"]) {
      const chair = `furniture chair at ${at} size 400x400 facing i`;
      const rect = plan(`furniture table id=i at (0,0) size 1000x600\n  ${chair}`);
      const poly = plan(`furniture table id=i polygon (0,0) (1000,0) (1000,600) (0,600)\n  ${chair}`);
      expect(codes(poly)).toEqual(codes(rect));
      expect(chairTurn(poly)).toBe(chairTurn(rect));
    }
  });

  it.each(frames)("lint's hint for a seat in the corner names the turn `facing` then takes (frame %i)", (frame) => {
    const table =
      "furniture table id=i polygon (1000,1000) (3000,1000) (3000,1400) (1400,1400) (1400,3000) (1000,3000)";
    const body = (chair: string, y = 2200): string =>
      plan(`${table}\n  furniture chair at (1500,${y}) size 400x400${chair}`, frame);
    const away = (src: string) => lint(src).filter((d) => d.code === "W_SEAT_FACING_AWAY");
    // Only the left arm is within a seat's reach: the hint names the turn toward it, in the component's own frame.
    const [d] = away(body(""));
    expect(d!.hints![0]).toContain("add `facing i` (it turns to `rotate 90`)");
    const fixed = body(" facing i");
    expect(codes(fixed)).toEqual([]);
    expect(away(fixed)).toEqual([]);
    expect(chairTurn(fixed)).toBe(chairTurn(body(" rotate 90")));
    // Both arms within reach: `facing i` settles on the nearer arm, and the hint says so; it never
    // asks for the chair to be moved where the clause alone compiles.
    const [both] = away(body("", 1900));
    expect(both!.hints![0]).toContain("add `facing i` (it turns to `rotate 90`)");
    expect(both!.hints![0]).not.toMatch(/^Move/);
    const nearer = body(" facing i", 1900);
    expect(codes(nearer)).toEqual([]);
    expect(away(nearer)).toEqual([]);
    expect(chairTurn(nearer)).toBe(chairTurn(body(" rotate 90", 1900)));
  });
});

suite("a misspelt kind on an outline (HUNT-59, item 12)", () => {
  const box = "polygon (0,0) (1000,0) (1000,600) (0,600)";
  const unknown = (src: string) => compile(src).diagnostics.filter((d) => d.code === "W_UNKNOWN_FURNITURE");

  it.each([
    ["islnd", "island"],
    ["conter", "counter"],
    ["fridg", "fridge"],
    ["WC", "wc"],
  ])("`%s` offers `%s`, as the rectangle does, in words for an outline", (word, near) => {
    const src = plan(`furniture ${word} id=i ${box}`);
    const rect = plan(`furniture ${word} id=i at (0,0) size 1000x600`);
    const [d] = unknown(src);
    expect(unknown(src)).toHaveLength(1);
    expect(d!.message).toContain(`did you mean "${near}"?`);
    expect(d!.message).not.toContain("rectangle");
    expect(d!.hints![0]).toContain(`furniture ${near} polygon`);
    expect(d!.span).toEqual(unknown(rect)[0]!.span);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(word);
    // The offered rewrite is the kind word alone, and the warning is gone once it is applied.
    const fixed = applyFixes(src, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(fixed).toBe(src.replace(word, near));
    expect(compile(fixed).diagnostics).toEqual([]);
  });

  it("a label, a catalogued kind and a word near nothing stay quiet", () => {
    for (const piece of [
      `furniture islnd ${box} label "Islnd"`,
      `furniture islnd ${box} label ""`,
      `furniture island ${box}`,
      `furniture zzqqxxyy ${box}`,
    ])
      expect(compile(plan(piece)).diagnostics).toEqual([]);
  });

  it("once a statement: in a loop, in a component placed twice, and on an upper storey", () => {
    const looped = plan(
      `for k in 0..3 {\n  furniture islnd polygon (k*2000,0) (k*2000+1000,0) (k*2000+1000,600) (k*2000,600)\n}`,
    );
    expect(unknown(looped)).toHaveLength(3);
    const twice = `plan "Kitchen" {\ncomponent kit() {\n  furniture islnd id=i ${box}\n}\nplace kit() as a at (0,0)\nplace kit() as b at (3000,0)\n}`;
    expect(unknown(twice)).toHaveLength(2);
    expect(unknown(twice).map((d) => d.span)).toEqual(
      unknown(twice.replace(box, "at (0,0) size 1000x600")).map((d) => d.span),
    );
    const upper = `level 1 {\n  furniture island ${box}\n}\nlevel 2 {\n  furniture islnd ${box}\n}`;
    expect(unknown(upper)).toHaveLength(1);
  });
});

suite("an outlined hood is drawn as hung (HUNT-59, item 14; RM-D482)", () => {
  type Node = {
    layer: string;
    prim: { t: string; pts?: unknown };
    paint: Record<string, unknown>;
    lineType?: string;
    lineWeight?: string;
  };
  /** The furniture polygons of the drawing, in paint order. */
  const outlines = (src: string): Node[] => {
    const found: Node[] = [];
    const walk = (v: unknown): void => {
      if (v === null || typeof v !== "object") return;
      if (Array.isArray(v)) {
        for (const item of v) walk(item);
        return;
      }
      const n = v as Node;
      if (n.layer === "furniture" && n.prim?.t === "polygon") found.push(n);
      else for (const item of Object.values(v)) walk(item);
    };
    walk(compile(src).scene);
    return found;
  };
  const pen = ({ paint, lineType, lineWeight }: Node) => ({
    paint,
    lineType,
    lineWeight,
  });
  const corners = "(0,0) (600,0) (600,600) (0,600)";
  const L = "(0,0) (900,0) (900,300) (600,300) (600,600) (0,600)";

  it.each(["range_hood", "wall_cabinet", "upper_cabinet", "wall_art"])(
    "`%s`: the outline takes the pen of the kind's own symbol",
    (kind) => {
      for (const theme of ["", "  theme blueprint\n", "  theme mono\n", "  paper A3\n  scale 1:50\n"]) {
        for (const [points, size] of [
          [corners, "600x600"],
          [L, "900x600"],
        ]) {
          // The sheet sets the pen by the drawing's extent, so the control covers the same box.
          const rect = outlines(plan(`${theme}furniture ${kind} at (0,0) size ${size}`))[0]!;
          expect(rect.lineType).toBe("dashed");
          const [own, ...more] = outlines(plan(`${theme}furniture ${kind} polygon ${points}`));
          expect(more).toEqual([]);
          expect(pen(own!)).toEqual(pen(rect));
          expect(own!.paint.fill).toBe("none");
          expect(own!.paint.dash).toBeDefined();
        }
      }
    },
  );

  it("the hob under it keeps every mark, in SVG and DXF", () => {
    const hob = "furniture hob at (0,0) size 600x600";
    const under = compile(plan(hob));
    const both = compile(plan(`${hob}\n  furniture range_hood polygon ${corners}`));
    const rect = compile(plan(`${hob}\n  furniture range_hood at (0,0) size 600x600`));
    expect(both.diagnostics).toEqual(rect.diagnostics);
    // Nothing of the hood is filled, so nothing of the hob is painted over.
    const last = /<polygon points="0,0 600,0 600,600 0,600"[^>]*>/g;
    const drawn = both.svg!.match(last)!.at(-1)!;
    expect(drawn).toContain('fill="none"');
    expect(drawn).toContain("stroke-dasharray");
    const dashed = (dxf: string): number => dxf.split("DASHED").length - 1;
    expect(dashed(toDxf(both.scene!))).toBeGreaterThan(dashed(toDxf(under.scene!)));
  });

  it("a kind on the floor, a kind hung but drawn solid, and an unknown word stay filled and solid", () => {
    for (const kind of ["island", "counter", "mirror", "hammock"]) {
      const [own] = outlines(plan(`furniture ${kind} polygon ${corners} label "x"`));
      expect([kind, own!.lineType]).toEqual([kind, undefined]);
      expect(own!.paint.dash).toBeUndefined();
      expect(own!.paint.fill).not.toBe("none");
    }
  });

  it("a roof on posts and a wall unit, whose symbols also start dashed, keep the filled outline byte for byte", () => {
    // What every outline drew before the hung pen: the bytes of a kind that was never touched.
    const shape = "(1000,1000) (3000,1000) (3000,2500) (2000,2500) (2000,1800) (1000,1800)";
    for (const theme of ["", "theme blueprint", "theme mono", "theme dark"]) {
      const svg = (kind: string): string =>
        compile(`plan "K" {\n  ${theme}\n  room id=r at (0,0) size 5000x4000\n  furniture ${kind} polygon ${shape}\n}`)
          .svg;
      const table = svg("table");
      expect(table).not.toContain("stroke-dasharray");
      for (const kind of ["pergola", "gazebo", "wall_ac"])
        expect([theme, kind, svg(kind) === table]).toEqual([theme, kind, true]);
      for (const kind of ["range_hood", "wall_cabinet", "upper_cabinet", "wall_art"])
        expect([theme, kind, svg(kind) === table]).toEqual([theme, kind, false]);
    }
  });
});

suite("Plan JSON: a word where an outline's extent is a number (HUNT-59, item 13)", () => {
  const edited = (src: string, list: "furniture" | "rooms", edit: (row: Record<string, unknown>) => void) => {
    const json = JSON.parse(JSON.stringify(planToJson(src).json)) as Record<string, Array<Record<string, unknown>>>;
    edit(json[list]![0]!);
    return planJsonToArch(json);
  };
  const piece = plan("furniture island id=i polygon (0,0) (1000,0) (1000,600) (0,600)");
  const room = plan("room id=r polygon (0,0) (4000,0) (4000,3000) (0,3000)");
  const extents = ["x", "y", "width", "height"] as const;

  it.each(extents)("`%s` as text is refused on an outline as on a rectangle, at its own path", (key) => {
    for (const [src, list] of [
      [piece, "furniture"],
      [room, "rooms"],
      [plan("furniture island id=i at (0,0) size 1000x600"), "furniture"],
    ] as const) {
      const back = edited(src, list, (row) => {
        for (const k of extents) if (list === "furniture" && row.polygon) delete row[k];
        row[key] = "bad";
      });
      expect(back.source).toBeUndefined();
      expect(back.diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
      // A rectangle without a usable `x`/`y` is said to have no placement; an outline names the field.
      if (!src.includes(" at ("))
        expect(back.diagnostics[0]!.message).toContain(`/${list}/0/${key}: expected a number`);
    }
  });

  it("an omitted extent, a null one and the unedited document still read", () => {
    for (const [src, list] of [
      [piece, "furniture"],
      [room, "rooms"],
    ] as const) {
      expect(edited(src, list, () => {}).diagnostics).toEqual([]);
      const bare = edited(src, list, (row) => {
        for (const k of extents) delete row[k];
      });
      expect(bare.diagnostics).toEqual([]);
      expect(compile(bare.source!).diagnostics).toEqual(compile(src).diagnostics);
      expect(describe(bare.source!)).toEqual(describe(src));
    }
  });
});

suite("an outline as the rectangles it is made of (RM9.990)", () => {
  const ring = (text: string) =>
    text.split(" ").map((p) => {
      const [x, y] = p.slice(1, -1).split(",").map(Number);
      return { x: x!, y: y! };
    });
  const all = (): boolean => true;

  it.each([
    ["an L", "(0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)", 2],
    ["a U", "(0,0) (600,0) (600,1400) (1400,1400) (1400,0) (2000,0) (2000,2000) (0,2000)", 3],
    ["a step", "(0,0) (500,0) (500,200) (1000,200) (1000,400) (1500,400) (1500,900) (0,900)", 3],
    ["a rectangle with a point on an edge", "(0,0) (500,0) (1000,0) (1000,600) (0,600)", 1],
    [
      "a ring with a hole's worth of notch",
      "(0,0) (3000,0) (3000,3000) (0,3000) (0,2000) (2000,2000) (2000,1000) (0,1000)",
      3,
    ],
  ])("%s: the boxes tile it, in either winding", (_, text, count) => {
    for (const poly of [ring(text), ring(text).reverse()]) {
      const boxes = outlineBoxes(poly, all)!;
      expect(boxes).toHaveLength(count);
      expect(boxes.reduce((sum, b) => sum + b.w * b.h, 0)).toBe(polygonArea(poly));
      // By another reading: a grid of points is in a box exactly where it is in the outline.
      let inside = 0;
      for (let x = 50; x < 3000; x += 100)
        for (let y = 50; y < 3000; y += 100) {
          const boxed = boxes.filter((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h).length;
          expect(boxed).toBe(pointInPolygon(x, y, poly) ? 1 : 0);
          inside += boxed;
        }
      expect(inside).toBeGreaterThan(20);
    }
  });

  it("under a sloping edge the box covers the piece, and refused work gives none", () => {
    const poly = ring("(0,0) (1000,0) (1000,400) (400,1000) (0,1000)");
    const boxes = outlineBoxes(poly, all)!;
    for (let x = 25; x < 1000; x += 50)
      for (let y = 25; y < 1000; y += 50)
        if (pointInPolygon(x, y, poly))
          expect(boxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)).toBe(true);
    expect(outlineBoxes(poly, () => false)).toBeNull();
  });

  it("every box is paid for: two interleaved combs give about n²/4 of them, and a step each at least", () => {
    // Teeth down the page from a spine at the left, each a little longer than the one above and
    // sloping, so none is one level box: every cut past the shortest crosses every longer tooth.
    const teeth = 24;
    const points: string[] = ["(-100,0)"];
    for (let i = 0; i < teeth; i++) {
      const [y, end] = [i * 100, 5000 + i * 10];
      points.push(`(0,${y})`, `(${end},${y + 20})`, `(${end},${y + 70})`, `(0,${y + 50})`);
    }
    points.push(`(-100,${teeth * 100})`);
    const poly = ring(points.join(" "));
    let paid = 0;
    const boxes = outlineBoxes(poly, (steps) => {
      paid += steps;
      return true;
    })!;
    expect(boxes.length).toBeGreaterThan((teeth * teeth) / 4);
    expect(paid).toBeGreaterThanOrEqual(boxes.length);
    // Stopped part way, it gives nothing rather than some of them.
    let left = Math.floor(paid / 2);
    const some = (steps: number): boolean => {
      left -= steps;
      return left >= 0;
    };
    expect(outlineBoxes(poly, some)).toBeNull();
  });

  it("corners a rounding apart along x are one cut: no sliver between them", () => {
    const poly = ring("(0,0) (999.9999999999999,0) (1000,500) (2000,500) (2000,1000) (0,1000)");
    const boxes = outlineBoxes(poly, all)!;
    expect(boxes.every((b) => b.w > 1)).toBe(true);
    expect(boxes.map((b) => [b.x, b.y, b.w, b.h])).toEqual([
      [0, 0, 999.9999999999999, 1000],
      [999.9999999999999, 500, 1000.0000000000001, 500],
    ]);
  });
});

suite("checks that read an outline by its box (RM9.990)", () => {
  const contactsOf = (src: string): Record<string, string[]> => {
    const rows: Record<string, string[]> = {};
    const walk = (v: unknown): void => {
      if (v === null || typeof v !== "object") return;
      const row = v as { id?: string; contacts?: { room: string; edge: string }[] };
      if (typeof row.id === "string" && Array.isArray(row.contacts))
        rows[row.id] = row.contacts.map((c) => `${c.room}.${c.edge}`);
      for (const item of Object.values(v)) walk(item);
    };
    walk(describe(src, { facts: ["depends"] }));
    return rows;
  };

  it("contacts: an L lies on the room edges its own edges are on, not those its box crosses", () => {
    const rooms = "room id=a at (0,0) size 4000x3000\n  room id=b at (1000,3000) size 3000x3000";
    const L = "(0,3000) (600,3000) (600,3600) (1800,3600) (1800,4200) (0,4200)";
    for (const points of [L, L.split(" ").reverse().join(" ")]) {
      const got = contactsOf(plan(`${rooms}\n  furniture island id=i polygon ${points}`));
      // The box's top runs on to x = 1800 along b's top edge; the outline stops at x = 600, short of b.
      expect(got.i).toEqual(["a.bottom"]);
    }
    // Where the lower arm does reach b's left edge, it is said.
    const touching = L.replaceAll("1800", "1000")
      .replaceAll("(600,3600) ", "(600,3100) ")
      .replace("(1000,3600)", "(1000,3100)");
    expect(contactsOf(plan(`${rooms}\n  furniture island id=i polygon ${touching}`)).i).toEqual(["a.bottom", "b.left"]);
  });

  it.each(frames)("contacts: the same rooms in every frame (frame %i)", (frame) => {
    const body = `room id=a at (0,0) size 4000x3000\n  room id=b at (1000,3000) size 3000x3000\n  furniture island id=i polygon (0,3000) (600,3000) (600,3600) (1800,3600) (1800,4200) (0,4200)`;
    const got = contactsOf(plan(body, frame))["u.i"]!;
    expect(got.map((c) => c.split(".")[1])).toHaveLength(1);
    expect(got[0]!.startsWith("u.a.")).toBe(true);
  });

  it("contacts: four corners are the rectangle's own edges, its back among them", () => {
    const rooms = "room id=a at (0,0) size 4000x3000";
    const rect = contactsOf(plan(`${rooms}\n  furniture island id=i at (0,3000) size 600x600`)).i;
    const poly = contactsOf(
      plan(`${rooms}\n  furniture island id=i polygon (0,3000) (600,3000) (600,3600) (0,3600)`),
    ).i;
    expect(rect).toEqual(["a.bottom"]);
    expect(poly).toEqual(rect);
  });

  const house = (furniture: string): string =>
    plan(`room id=a at (0,0) size 4000x3000 uses kitchen
  room id=b at (4000,0) size 3000x3000 uses dining
  walls from rooms exterior 200 partition 100
  door on a.top at 1000 from start width 900
  ${furniture}`);
  const doors = (src: string): string[] =>
    suggestTopology(src).flatMap((s) => s.candidates.map((c) => `${s.code}: ${c.insertText}`));

  it("suggest: a door is offered beside the empty corner of an L, as beside its two rectangles", () => {
    const tiles = house(
      "furniture island id=i at (4200,200) size 600x2600\n  furniture island id=j at (4800,200) size 2000x600",
    );
    const L = "(4200,200) (6800,200) (6800,800) (4800,800) (4800,2800) (4200,2800)";
    expect(doors(tiles).length).toBeGreaterThan(0);
    for (const points of [L, L.split(" ").reverse().join(" ")])
      expect(doors(house(`furniture island id=i polygon ${points}`))).toEqual(doors(tiles));
    // A piece that does fill the corner still takes the places away.
    expect(doors(house("furniture island id=i polygon (4200,200) (6800,200) (6800,2800) (4200,2800)"))).not.toEqual(
      doors(tiles),
    );
    // Every offered statement compiles where it is put.
    for (const text of doors(tiles)) {
      const src = house(`furniture island id=i polygon ${L}`).replace(/\n}$/, `\n  ${text.split(": ")[1]}\n}`);
      expect(codes(src)).toEqual([]);
    }
  });

  const stairs = (furniture: string): string => `plan "W" {
  units mm
  level 0 height 3300 {
    room id=h at (0,0) size 8000x8000 uses hall
    walls from rooms exterior 200 partition 100
    stair id=st at (1000,1100) size 900x2900 dir up
    ${furniture}
  }
}`;
  const steep = (src: string): string => lint(src).find((d) => d.code === "W_STAIR_TOO_STEEP")!.hints![0]!;

  it("a stair's longer redrawing is quoted past an L that stands clear of it, as past its rectangles", () => {
    const tiles = stairs(
      "furniture island id=i at (3500,1000) size 600x6000\n    furniture island id=j at (400,6400) size 3100x600",
    );
    const L = "(3500,1000) (4100,1000) (4100,7000) (400,7000) (400,6400) (3500,6400)";
    const outlined = stairs(`furniture island id=i polygon ${L}`);
    expect(steep(tiles)).toContain("Redraw `st` from `size 900x2900` to `size 900x3780`");
    expect(steep(outlined)).toBe(steep(tiles));
    expect(steep(stairs(`furniture island id=i polygon ${L.split(" ").reverse().join(" ")}`))).toBe(steep(tiles));
    // Redrawn as quoted, the stair is no longer too steep and nothing stands on it.
    const redrawn = lint(outlined.replace("size 900x2900", "size 900x3780")).map((d) => d.code);
    expect(redrawn).not.toContain("W_STAIR_TOO_STEEP");
    expect(redrawn).not.toContain("W_FURNITURE_ON_STAIR");
    // An arm across the floor the flight would take still refuses it, outline and rectangles alike.
    const across = "(3500,1000) (4100,1000) (4100,4800) (400,4800) (400,4200) (3500,4200)";
    const blocked = steep(stairs(`furniture island id=i polygon ${across}`));
    expect(blocked).toContain("Make room for `st` first");
    expect(blocked).toBe(
      steep(
        stairs(
          "furniture island id=i at (3500,1000) size 600x3800\n    furniture island id=j at (400,4200) size 3100x600",
        ),
      ),
    );
  });

  const kitchen = (furniture: string): string =>
    plan(`room id=k at (0,0) size 4000x4000 uses kitchen
  walls from rooms exterior 200 partition 100
  furniture sink against k.top offset 2000 size 800x600
  ${furniture}`);
  const front = (src: string): string[] =>
    lint(src)
      .filter((d) => d.code === "W_FURN_CLEARANCE")
      .map((d) => d.message.replace(/"[^"]*counter[^"]*"/g, "a counter"));

  it.each([1500, 1599, 1600, 1600.5, 1601])(
    "a U worktop about a sink's front reads as its three rectangles (arm to x %d)",
    (a) => {
      const b = 4000 - a;
      for (const base of [1700, 1200, 900]) {
        const U = `(1000,100) (${a},100) (${a},${base}) (${b},${base}) (${b},100) (3000,100) (3000,2300) (1000,2300)`;
        const tiles = kitchen(
          `furniture counter at (1000,100) size ${a - 1000}x2200\n  furniture counter at (${b},100) size ${a - 1000}x2200\n  furniture counter at (${a},${base}) size ${b - a}x${2300 - base}`,
        );
        const want = [...new Set(front(tiles))];
        for (const points of [U, U.split(" ").reverse().join(" ")])
          expect([a, base, front(kitchen(`furniture counter polygon ${points}`))]).toEqual([a, base, want]);
      }
    },
  );

  it.each([750, 800, 900, 1000, 1150, 1151, 1300])(
    "arms near at both sides of the front leave its middle open, and the depth said is the base's (arms from y %d)",
    (top) => {
      // The strip in front of the sink is x 1600–2400; the arms take 100 mm of it at each end.
      for (const base of [1700, 1300, 1150, 900, top]) {
        if (base < top) continue;
        const U = `(1000,${top}) (1700,${top}) (1700,${base}) (2300,${base}) (2300,${top}) (3000,${top}) (3000,2300) (1000,2300)`;
        const arms = `furniture counter at (1000,${top}) size 700x${2300 - top}\n  furniture counter at (2300,${top}) size 700x${2300 - top}`;
        const across =
          base > top
            ? `furniture counter at (1000,${top}) size 700x${base - top}\n  furniture counter at (2300,${top}) size 700x${base - top}\n  furniture counter at (1000,${base}) size 2000x${2300 - base}`
            : `furniture counter at (1000,${top}) size 2000x${2300 - top}`;
        const want = [
          ...new Set(front(kitchen(`${arms}\n  furniture counter at (1700,${base}) size 600x${2300 - base}`))),
        ];
        // The same floor cut the other way says the same.
        expect([top, base, [...new Set(front(kitchen(across)))]]).toEqual([top, base, want]);
        for (const points of [U, U.split(" ").reverse().join(" ")])
          expect([top, base, front(kitchen(`furniture counter polygon ${points}`))]).toEqual([top, base, want]);
      }
    },
  );

  it("the two arms alone are not reported, and with the base at y 900 the depth is 200 mm, not the arms' 50", () => {
    const U = (base: number): string =>
      `furniture counter polygon (1000,750) (1700,750) (1700,${base}) (2300,${base}) (2300,750) (3000,750) (3000,2300) (1000,2300)`;
    expect(front(kitchen(U(1700)))).toEqual([]);
    expect(front(kitchen(U(900)))).toEqual([
      'Fixture "sink" needs 550 mm of clear space in front but a counter leaves 200 mm (350 mm short).',
    ]);
  });

  it("a U whose arms only graze the front is no longer reported, and one across it still is", () => {
    const grazing =
      "(1000,100) (1600.5,100) (1600.5,1700) (2399.5,1700) (2399.5,100) (3000,100) (3000,2300) (1000,2300)";
    expect(front(kitchen(`furniture counter polygon ${grazing}`))).toEqual([]);
    expect(front(kitchen("furniture counter polygon (1000,900) (3000,900) (3000,2300) (1000,2300)"))).toHaveLength(1);
  });

  it("a polygon room's box is its floor's: a point written out along an edge and back adds nothing", () => {
    const spiked = plan('room id=r polygon (0,0) (6000,0) (4000,0) (4000,3000) (0,3000) label "R"');
    const plain = plan('room id=r polygon (0,0) (4000,0) (4000,3000) (0,3000) label "R"');
    const room = (src: string) => describe(src)!.rooms[0]!;
    expect(room(spiked).bbox).toEqual({ x: 0, y: 0, w: 4000, h: 3000 });
    expect(room(spiked).bbox).toEqual(room(plain).bbox);
    expect(room(spiked).area_m2).toBe(room(plain).area_m2);
    expect(lint(spiked).map((d) => d.code)).toEqual(lint(plain).map((d) => d.code));
    // A point on an edge, and a ring with no such point, keep their boxes.
    const dotted = plan('room id=r polygon (0,0) (2000,0) (4000,0) (4000,3000) (0,3000) label "R"');
    expect(room(dotted).bbox).toEqual(room(plain).bbox);
  });
});

suite("an outline about the end of a wall (RM9.888, item 1)", () => {
  const room = (furniture: string, wall = "(0,2000) (2000,2000)"): string =>
    plan(`room id=r at (0,0) size 5000x4000 uses living
  wall id=w interior thickness 100 { ${wall} }
  ${furniture}`);
  /** A C about the wall's end: two arms with their inner faces at `top` and `bottom`, joined past `x`. */
  const outline = (x: number, top: number, bottom: number): string =>
    `(1200,1400) (2600,1400) (2600,2600) (1200,2600) (1200,${bottom}) (${x},${bottom}) (${x},${top}) (1200,${top})`;
  const tiles = (x: number, top: number, bottom: number): string =>
    `furniture sofa at (1200,1400) size 1400x${top - 1400}
  furniture sofa at (1200,${bottom}) size 1400x${2600 - bottom}
  furniture sofa at (${x},${top}) size ${2600 - x}x${bottom - top}`;
  const depths = (src: string): number[] =>
    lint(src)
      .filter((d) => d.code === "W_FURNITURE_WALL_COLLISION")
      .map((d) => Number(/— ([\d.]+) mm into/.exec(d.message)![1]));

  it.each([
    [2000, 1700, 2300],
    [2000, 1940, 2060],
    [2000, 1951, 2049],
    [2000, 1960, 2040],
    [2000, 1990, 2010],
    [2050, 1960, 2040],
    [2050, 1990, 2010],
    [2300, 1975, 2040],
  ])(
    "joined past the wall's end at x %d, arms to y %d and %d: each arm is as deep as its rectangle",
    (x, top, bottom) => {
      const want = Math.max(0, ...depths(room(tiles(x, top, bottom))));
      for (const points of [outline(x, top, bottom), outline(x, top, bottom).split(" ").reverse().join(" ")]) {
        const got = depths(room(`furniture sofa polygon ${points}`));
        expect(Math.max(0, ...got)).toBe(want);
        expect(got.length).toBe(want > 0 ? 1 : 0);
      }
    },
  );

  it("the depth said is one arm's, never the distance between the two", () => {
    // Each arm is 10 mm into the wall from its own face: not reported, as two 10 mm rectangles are not.
    expect(depths(room(`furniture sofa polygon ${outline(2000, 1960, 2040)}`))).toEqual([]);
    // 40 mm each: reported at 40, where the box of the two read the whole 100 mm of the wall.
    expect(depths(room(`furniture sofa polygon ${outline(2000, 1990, 2010)}`))).toEqual([40]);
    // A cross-piece in the wall joins the arms into one part that does pass through it.
    expect(depths(room(`furniture sofa polygon ${outline(1950, 1960, 2040)}`))).toEqual([100]);
  });

  it("the same about a wall that runs down the page, and in a turned component", () => {
    const turned = (x: number, top: number, bottom: number): string =>
      outline(x, top, bottom)
        .split(" ")
        .map((p) => {
          const [px, py] = p.slice(1, -1).split(",");
          return `(${py},${px})`;
        })
        .join(" ");
    expect(depths(room(`furniture sofa polygon ${turned(2000, 1990, 2010)}`, "(2000,0) (2000,2000)"))).toEqual([40]);
    expect(depths(room(`furniture sofa polygon ${turned(2000, 1960, 2040)}`, "(2000,0) (2000,2000)"))).toEqual([]);
    for (const frame of frames) {
      const body = `wall id=w interior thickness 100 { (0,2000) (2000,2000) }\n  furniture sofa polygon ${outline(2000, 1990, 2010)}`;
      expect([frame, depths(plan(body, frame))]).toEqual([frame, [40]]);
    }
  });

  it("an outline of one part reads as before: through a wall, along its face, and slanted across it", () => {
    expect(depths(room("furniture sofa polygon (500,1800) (1500,1800) (1500,2400) (500,2400)"))).toEqual([100]);
    expect(depths(room("furniture sofa polygon (500,2050) (1500,2050) (1500,2600) (500,2600)"))).toEqual([]);
    expect(depths(room("furniture sofa polygon (500,2020) (1500,2020) (1500,2600) (500,2600)"))).toEqual(
      depths(room("furniture sofa at (500,2020) size 1000x580")),
    );
    // A thin slanted strip crosses the whole wall, though no upright cut of it is 100 mm tall.
    expect(depths(room("furniture sofa polygon (600,1800) (700,1800) (1500,2200) (1400,2200)"))).toEqual([100]);
  });
});

suite("an outline about the end of a wall, at whole numbers (RM9.888, item 1)", () => {
  const depths = (src: string): number[] =>
    lint(src)
      .filter((d) => d.code === "W_FURNITURE_WALL_COLLISION")
      .map((d) => Number(/— ([\d.]+) mm into/.exec(d.message)![1]));
  const room = (wall: string, furniture: string): string =>
    plan(`room id=r at (0,0) size 5000x4000 uses living
  wall id=w interior thickness 100 { ${wall} }
  ${furniture}`);

  it.each([1000, 999, 1001, 700, 333, 1300, 1700, 1749, 1750, 1751])(
    "two arms 10 mm into the wall, joined at x 1750: a wall that ends at x %d reads as the three rectangles",
    (end) => {
      const wall = `(0,2000) (${end},2000)`;
      const C = "(100,1400) (1900,1400) (1900,2600) (100,2600) (100,2040) (1750,2040) (1750,1960) (100,1960)";
      const tiles = room(
        wall,
        "furniture sofa at (100,1400) size 1800x560\n  furniture sofa at (100,2040) size 1800x560\n  furniture sofa at (1750,1960) size 150x80",
      );
      const want = Math.max(0, ...depths(tiles));
      for (const points of [C, C.split(" ").reverse().join(" ")])
        expect([end, Math.max(0, ...depths(room(wall, `furniture sofa polygon ${points}`)))]).toEqual([end, want]);
      // The arms are 10 mm in, which is not reported; nor is 1 mm of the cross-piece, as 1 mm of a rectangle is not.
      expect(want).toBe(0);
    },
  );

  it("a wall that goes on into the cross-piece is crossed by the piece, which is one part there", () => {
    const C = "(100,1400) (1900,1400) (1900,2600) (100,2600) (100,2040) (1750,2040) (1750,1960) (100,1960)";
    expect(depths(room("(0,2000) (1800,2000)", `furniture sofa polygon ${C}`))).toEqual([100]);
  });

  it.each([
    [40, 0],
    [10, 40],
  ])("about the end of a slanted wall, arms %d mm from its centreline are %d mm into it", (off, into) => {
    // The wall runs 1500 mm from (0,1500) along (0.8, 0.6); the C is written in its frame and turned.
    const at = (u: number, v: number): string =>
      `(${Number((u * 0.8 - v * 0.6).toFixed(3))},${Number((1500 + u * 0.6 + v * 0.8).toFixed(3))})`;
    for (const join of [1700, 1600, 1501]) {
      const C = [
        at(100, -600),
        at(1800, -600),
        at(1800, 600),
        at(100, 600),
        at(100, off),
        at(join, off),
        at(join, -off),
        at(100, -off),
      ].join(" ");
      const got = depths(room("(0,1500) (1200,2400)", `furniture sofa polygon ${C}`));
      expect([join, got.map((d) => Math.round(d))]).toEqual([join, into ? [into] : []]);
    }
  });
});
