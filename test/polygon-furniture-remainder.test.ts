/**
 * What HUNT-59 left of furniture drawn by its outline (cards RM9.962, RM9.990, RM9.913, RM9.888):
 * each check against the same shape laid as rectangles, in every placement of a component.
 */
import { expect, it, suite } from "vitest";
import { frontRayEntry, frontRayHit } from "../src/furniture-facing.js";
import { rectRing } from "../src/geometry/polygon.js";
import { applyFixes, compile, describe, lint, planJsonToArch, planToJson, toDxf } from "../src/index.js";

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

const codes = (src: string): string[] => compile(src).diagnostics.map((d) => d.code);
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
    const body = (chair: string): string =>
      plan(
        `furniture table id=i polygon (1000,1000) (3000,1000) (3000,1400) (1400,1400) (1400,3000) (1000,3000)\n  furniture chair at (1500,1900) size 400x400${chair}`,
        frame,
      );
    const away = (src: string) => lint(src).filter((d) => d.code === "W_SEAT_FACING_AWAY");
    const [d] = away(body(""));
    const turn = /add `facing i` \(it turns to `rotate (\d+)`\)/.exec(d!.hints![0]!);
    expect(turn).not.toBeNull();
    const fixed = body(" facing i");
    expect(codes(fixed)).toEqual([]);
    expect(away(fixed)).toEqual([]);
    // The hint speaks in the component's own frame, where the left arm is at `rotate 90`.
    expect(turn![1]).toBe("90");
    expect(chairTurn(fixed)).toBe(chairTurn(body(" rotate 90")));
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
