/**
 * The modelling range: every resolved coordinate and length lies within ±2^25 mm
 * (`MODEL_RANGE_MM`, the bound under which ADR 0020 measured plain-double `orient2d` exact).
 * Beyond it an element is ONE `E_OUT_OF_RANGE` at its span and is dropped, never a throw, a
 * hang, or `Infinity`/`NaN` printed into any output. A stair or escalator run is further held
 * to `MAX_RUN_TREADS` (`E_RUN_TOO_LONG`) at every size, because the range alone still let one
 * footprint inside it draw a quarter of a million lines; and the settings that scale a drawn
 * length (`north`, hatch `scale`/`angle`, `lineWeight`, `grid`, a `paper` scale) are held to
 * domains derived from the range.
 *
 * Every case under "the cases that used to run away" failed before this bound: the stair ran
 * `compile()` out of heap, the rest printed a non-number into the SVG or `describe()`.
 * The language has no exponent syntax, so a magnitude is written as its digits.
 */
import { describe as suite, expect, it } from "vitest";
import fc from "fast-check";
import { compile, describe, ERROR_CATALOG, format, lint, makeVirtualWorld, planToJson, resolve } from "../src/index.js";
import { fmtSource, MAX_ANGLE_DEG, MODEL_RANGE_MM, maxScaleDenominator } from "../src/num-format.js";
import { lex } from "../src/lexer.js";
import { scaleDenominator } from "../src/sheet.js";
import { FLOOR_PATTERNS, GROUND_MATERIALS, hatchTileMm, KNOWN_MATERIALS } from "../src/hatches.js";
import { MAX_RUN_TREADS, TREAD_GOING_MM } from "../src/elements/vertical-glyphs.js";
import { readFileSync } from "node:fs";
import { door } from "../src/elements/door.js";
import { floorAt, runs } from "./setup/fast-check.js";

const digits = (e: number, lead = "1"): string => lead + "0".repeat(e);
const plan = (body: string, head = ""): string => `plan "P" {\n${head}${body}\n}\n`;
const W = "wall id=w exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }";
const R = 'room id=r at (0,0) size 10000x8000 label "Hall"';

/** A non-finite number anywhere in a JSON payload is replaced by a marker, so `null` from
 *  `JSON.stringify(Infinity)` cannot hide one. */
const json = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isFinite(x) ? "__NONFINITE__" : x));
const NON_NUMBER = /Infinity|NaN|__NONFINITE__/;

/** Every surface on `src`: none throws and none prints a non-number. Returns compile()'s error codes. */
function surfaces(src: string): { codes: string[]; svg: string } {
  const r = compile(src, { noCache: true });
  // Not vacuous: a parse error would make every assertion below prove nothing.
  expect(r.diagnostics.map((d) => d.code)).not.toContain("E_PARSE");
  const svg = (r.pages ? r.pages.map((p) => p.svg) : [r.svg]).join("\n");
  expect(svg).not.toMatch(NON_NUMBER);
  expect(json(r.diagnostics)).not.toMatch(NON_NUMBER);
  expect(json(describe(src))).not.toMatch(NON_NUMBER);
  expect(json(describe(src, { facts: ["symmetry", "syntax"] }))).not.toMatch(NON_NUMBER);
  expect(json(lint(src))).not.toMatch(NON_NUMBER);
  const ov = compile(src, { noCache: true, overlays: ["circulation"] });
  expect(ov.svg).not.toMatch(NON_NUMBER);
  return { codes: r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code ?? "<uncoded>"), svg };
}

suite("straight window extents (RM9.637)", () => {
  it.each([1, -1])("keeps width along the wall and checks the sill on side %i", (sign) => {
    for (const vertical of [false, true]) {
      const source = (gap: number) => {
        const line = sign * (MODEL_RANGE_MM - gap);
        const point = (u: number, v: number) => (vertical ? `(${v},${u})` : `(${u},${v})`);
        const room = point(0, line - (sign > 0 ? 3000 : 0));
        return plan(
          `wall id=w exterior thickness 200 { ${point(0, line)} ${point(3000, line)} }\n` +
            `room at ${room} size 3000x3000\nwindow id=v on w at 1500 width 1000`,
        );
      };
      for (const gap of [200, 140]) {
        const src = source(gap);
        const result = compile(src);
        expect(result.diagnostics).toEqual([]);
        expect(describe(src).ok).toBe(true);
        const pts = result.scene!.nodes.flatMap(({ layer, prim }) =>
          layer === "windows" && prim.t === "polygon" ? prim.pts : [],
        );
        expect(Math.max(...pts.map((p) => sign * (vertical ? p.x : p.y)))).toBe(MODEL_RANGE_MM - gap + 140);
      }
      const bad = compile(source(139));
      expect(bad.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(bad.diagnostics[0]!.message).toContain('window "v"');
    }
  });

  it("checks the sill at the settled centre, also through a placed frame", () => {
    const beside = (gap: number) =>
      plan(
        `wall id=w exterior thickness 200 { (0,${MODEL_RANGE_MM - gap}) (3000,${MODEL_RANGE_MM - gap}) }\n` +
          `window at (1500,${MODEL_RANGE_MM - gap - 200}) width 100 wall w`,
      );
    const placed = (frame: string) =>
      plan(
        "component c() { wall id=w exterior thickness 200 { (0,0) (3000,0) }\n" +
          `window id=v on w at 1500 width 1000 }\nplace c() as p at ${frame}`,
      );
    for (const source of [
      beside,
      (gap: number) => placed(`(${gap - MODEL_RANGE_MM},0) rotate 90`),
      (gap: number) => placed(`(0,${gap - MODEL_RANGE_MM}) mirror y`),
    ]) {
      expect(compile(source(140)).diagnostics).toEqual([]);
      expect(compile(source(139)).diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    }
  });

  it("accepts the free-standing interior window 100 mm inside the outer wall face limit", () => {
    const src = plan(
      "wall id=w interior thickness 200 { (0,33554232) (3000,33554232) }\nwindow id=v on w at 1500 width 1000",
    );
    expect(surfaces(src).codes).toEqual([]);
    expect(compile(src).svg).not.toBe("");
  });
});

suite("the cases that used to run away", () => {
  it("M.1: a stair 10^12 mm long is one E_OUT_OF_RANGE at the stair (was: compile out of heap)", () => {
    const src = plan(`stair id=s at (0,0) size ${digits(12)}x3000 dir up`);
    const { codes, svg } = surfaces(src);
    expect(codes).toEqual(["E_OUT_OF_RANGE"]);
    expect(svg).toBe("");
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "E_OUT_OF_RANGE")!;
    expect(src.slice(d.span!.start, d.span!.end)).toMatch(/^stair id=s/);
    // The value, the limit and the unit.
    expect(d.message).toContain("1000000000000 mm");
    expect(d.message).toContain(`±${MODEL_RANGE_MM} mm`);
  }, 60_000);

  it("M.1: a dim at 1e308 is one E_OUT_OF_RANGE (was: Infinity in the SVG, no diagnostic)", () => {
    const E = digits(308);
    expect(surfaces(plan(`${R}\ndim (${E},0)->(${E},${E})`)).codes).toEqual(["E_OUT_OF_RANGE"]);
  });

  // Each printed Infinity/NaN into the SVG or describe() on the tip before the bound, or
  // (the vertical runs) exhausted a 1 GB heap at 1e9.
  const cases: Record<string, string> = {
    "dim offset 1e308": plan(`${R}\ndim (0,0)->(10000,0) offset ${digits(308)}`),
    "furniture 1e308 wide": plan(`furniture id=f bookshelf at (0,0) size ${digits(308)}x400`),
    "fence 1e308 long": plan(`fence picket { (0,0) (${digits(308)},0) }`),
    "outdoor 1e308 wide": plan(`outdoor lawn at (0,0) size ${digits(308)}x3000`),
    "site boundary at 1e308": plan(
      R,
      `site { street south boundary (0,0) (${digits(308)},0) (${digits(308)},${digits(308)}) (0,${digits(308)}) }\n`,
    ),
    "escalator 1e9 long": plan(`escalator id=e at (0,0) size ${digits(9)}x1200 dir up`),
    "stair 1e9 deep": plan(`stair id=s at (0,0) size 3000x${digits(9)} dir up`),
  };
  for (const [name, src] of Object.entries(cases)) {
    it(`${name}: one E_OUT_OF_RANGE, nothing drawn, no non-number anywhere`, () => {
      expect(surfaces(src).codes).toEqual(["E_OUT_OF_RANGE"]);
    }, 60_000);
  }

  it("arch fmt writes a literal of 1e21 or more in digits, so it re-parses (was: `1e+24`)", () => {
    const big = digits(24);
    const out = format(plan(`let a = ${big}\n${R}`));
    expect(out).toContain(`let a = ${big}`);
    expect(compile(out, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain("E_PARSE");
  });
});

suite("every coordinate and length is held, wherever it is written", () => {
  const P = "40000000"; // 40 km
  const cases: Record<string, string> = {
    "a room corner": plan(`room id=a at (${P},0) size 3000x3000`),
    "a polygon vertex": plan(`room id=a polygon (0,0) (${P},0) (${P},3000) (0,3000)`),
    "a circle radius": plan(`room id=a circle at (0,0) radius ${P}`),
    "a room's label anchor": plan(R.replace('"Hall"', `"Hall" at (${P},0)`)),
    "a relational gap": plan(`room id=a at (0,0) size 3000x3000\nroom id=b right-of a gap ${P} size 3000x3000`),
    "a wall's thickness": plan(`wall id=w exterior thickness ${P} { (0,0) (10000,0) }`),
    "an arc radius": plan(
      `wall id=w exterior thickness 200 { (0,0) arc (3000,0) radius ${P} (3000,3000) (0,3000) (0,0) }`,
    ),
    "a door's width": plan(`${W}\n${R}\ndoor on w at 50% width ${P}`),
    "a window's width": plan(`${W}\n${R}\nwindow on w at 50% width ${P}`),
    "an opening's width": plan(`${W}\n${R}\nopening on w at 50% width ${P}`),
    "a dim's offset": plan(`${R}\ndim (0,0)->(10000,0) offset ${P}`),
    "a column": plan(`column id=c at (0,0) size ${P}x400`),
    "an elevator": plan(`elevator id=e at (${P},0) size 2000x2000`),
    "a void": plan(`void id=v at (0,0) size ${P}x3000`),
    "a roof polygon": plan(`${W}\nroof polygon (0,0) (${P},0) (${P},8000) (0,8000)`),
    "a roof overhang": plan(`${W}\nroof overhang ${P}`),
    "a strip's origin": plan(`strip right at (${P},0) gap 0 height 3000 { room size 3000 }`),
    "a placed instance": plan(`component c() { room id=r at (0,0) size 3000x3000 }\nplace c() as i at (${P},0)`),
  };
  for (const [name, src] of Object.entries(cases)) {
    it(`${name} past the range is E_OUT_OF_RANGE`, () => {
      expect(surfaces(src).codes).toEqual(["E_OUT_OF_RANGE"]);
    }, 60_000);
  }

  it.each(["cw", "ccw"])(
    "checks the outer face of a shallow %s arc and keeps soil relative to its centreline",
    (dir) => {
      const curved = (r: number, marker = "") =>
        compile(plan(`wall id=w exterior thickness 200 ${marker} { (0,0) arc (4000,0) radius ${r} ${dir} }`), {
          noCache: true,
        });
      const edge = curved(33554332);
      expect(edge.diagnostics).toEqual([]);
      expect(edge.svg).toContain(" A 33554432 33554432 ");
      for (const r of [33554333, 33554432, 33554433]) {
        const out = curved(r);
        expect(out.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
        expect(out.diagnostics[0]!.message).toContain(`${r + 100} mm`);
        expect(out.svg).toBe("");
      }
      expect(curved(33554132, "retaining right").diagnostics).toEqual([]);
      expect(curved(33554133, "retaining right").diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(curved(33554332, "status demolish retaining left").diagnostics).toEqual([]);
    },
  );

  it("an `axes` position past the range is reported (at the block: a literal has no span)", () => {
    const src = plan(R, `axes { x at 0, ${P} y at 0, 8000 }\n`);
    expect(surfaces(src).codes).toEqual(["E_OUT_OF_RANGE"]);
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "E_OUT_OF_RANGE")!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe(`axes { x at 0, ${P} y at 0, 8000 }`);
    expect(d.message).toContain(`x position reaches ${P} mm`);
  });

  it("a placed element is checked in PLAN coordinates: small local numbers, far frame", () => {
    // Every literal inside the component is tiny; only the frame carries it out of range.
    const src = plan(
      `component c() { room id=r at (0,0) size 3000x3000 }\nplace c() as near at (0,0)\nplace c() as far at (${P},0) rotate 90`,
    );
    const r = compile(src, { noCache: true });
    const errs = r.diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(errs[0]!.message).toContain('"far.r"');
    // The out-of-range room is dropped from the resolved plan; the in-range one stays.
    const rooms = resolve(r.ast!).ir.elements.filter((e) => e.kind === "room");
    expect(rooms.map((x) => x.id)).toEqual(["near.r"]);
  });

  it("points from an imported room only to the placement that crossed the limit", () => {
    const room = "room id=r at (0,0) size 1000x1000";
    const module = `plan "m" { component c() { ${room} } }`;
    const world = makeVirtualWorld({ "m.arch": module });
    for (const turn of ["", " mirror x", " rotate 90"]) {
      const sign = turn ? "-" : "";
      const near = `place c() as a at (${sign}33553432,0)${turn}`;
      const far = `place c() as b at (${sign}33553433,0)${turn}`;
      const src = plan(`import "m.arch": c\n${near}\n${far}`);
      const { diagnostics } = compile(src, { world, noCache: true });
      expect(diagnostics).toHaveLength(1);
      const d = diagnostics[0]!;
      expect(d).toMatchObject({ code: "E_OUT_OF_RANGE", file: "m.arch", instance: "b", component: "c" });
      expect(d.message).toContain(`"b.r" reaches ${sign}33554433 mm`);
      expect(module.slice(d.span!.start, d.span!.end)).toBe(room);
      expect(d.relatedSpans).toHaveLength(1);
      const placed = d.relatedSpans![0]!;
      expect(placed.file).toBeUndefined();
      expect(src.slice(placed.span.start, placed.span.end)).toBe(far);
    }
  });

  it("keeps a fractional overrun in the floor board origin or the seam half a pitch away", () => {
    const boards = (x: number, y: number) =>
      compile(plan(`room at (0,0) size 4000x3000 floor boards 200x2000 origin (${x},${y})`)).diagnostics;
    expect(boards(33554432, 0)).toEqual([]);
    for (const x of [33554432.0001, -33554432.0001]) {
      const ds = boards(x, 0);
      expect(ds.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(ds[0]!.message).toContain(`reaches ${x} mm`);
    }
    expect(boards(0, 33554332)).toEqual([]);
    const seam = boards(0, 33554332.0001);
    expect(seam.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(seam[0]!.message).toContain("reaches 33554432.0001 mm");
  });

  it("quotes the first fractional overrun on either side without printing the legal endpoint", () => {
    for (const sign of ["", "-"]) {
      const src = (x: string) => plan(`dim (0,0)->(${sign}${x},0)`);
      expect(compile(src("33554432")).diagnostics).toEqual([]);
      const { diagnostics } = compile(src("33554432.0001"));
      expect(diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(diagnostics[0]!.message).toContain(`reaches ${sign}33554432.0001 mm`);
    }
  });

  it("furniture in a dropped room raises no second error (the room was authored)", () => {
    const src = plan(`room id=r at (${P},0) size 3000x3000\nfurniture id=f sofa in r centered size 2000x900`);
    expect(surfaces(src).codes).toEqual(["E_OUT_OF_RANGE", "E_OUT_OF_RANGE"]);
  });
});

suite("the boundary itself", () => {
  const L = String(MODEL_RANGE_MM);
  const L1 = String(MODEL_RANGE_MM + 1);
  it("MODEL_RANGE_MM is 2^25", () => expect(MODEL_RANGE_MM).toBe(2 ** 25));

  it("a coordinate exactly at ±2^25 is accepted and drawn", () => {
    for (const src of [
      plan(`room id=a at (0,0) size ${L}x3000`),
      plan(`room id=a at (-${L},-${L}) size 3000x3000`),
      plan(`room id=a polygon (-${L},0) (${L},0) (${L},3000)`),
      plan(`${R}\ndim (-${L},0)->(${L},0) offset 0`),
      // A wall is held by the faces it draws: a 200 mm wall's end face sits 100 mm past its
      // last centreline point, so that point may come to within 100 mm of the bound.
      plan(`wall id=w exterior thickness 200 { (0,0) (${MODEL_RANGE_MM - 100},0) }`),
    ]) {
      const { codes, svg } = surfaces(src);
      expect(codes).toEqual([]);
      expect(svg.length).toBeGreaterThan(0);
    }
  }, 60_000);

  suite("door geometry at the modelling limit (RM9.611)", () => {
    const across = (y: number, kind: string, clause: string, offset = 0, width = 900) =>
      plan(
        `wall id=w exterior thickness 200 { (0,${y}) (9000,${y}) }\n` +
          `door id=d ${kind} at (4500,${y + offset}) width ${width} ${clause}`,
      );
    const along = (x: number, slide: string) =>
      plan(
        "wall id=w exterior thickness 200 { (33545232,0) (33554232,0) }\n" +
          `door id=d pocket at (${x},0) width 900 slide ${slide} open 0`,
      );
    const check = (src: string, past?: string, id = "d") => {
      const { diagnostics, svg } = compile(src, { noCache: true });
      expect(
        diagnostics.map((d) => d.code),
        src,
      ).toEqual(past ? ["E_OUT_OF_RANGE"] : []);
      if (past) {
        expect(diagnostics[0]!.message).toContain(`door "${id}" reaches ${past} mm`);
        expect(svg).toBe("");
      } else expect(svg.length).toBeGreaterThan(0);
    };

    // Wall centreline plus 900, 450, 450 + 50 (the fold's radius), or 100 + 450.
    // Write the door on either side of the wall to catch measuring before it settles.
    for (const [kind, clause, inside, outside] of [
      ["hinged", "hinge right", 33553532, 33553533],
      ["double", "", 33553982, 33553983],
      ["bifold", "open 1", 33553932, 33553933],
      ["garage", "", 33553882, 33553883],
    ] as const) {
      it(`holds the ${kind} drawing to the millimetre`, () => {
        for (const offset of [0, -100, 100]) {
          check(across(inside, kind, clause, offset));
          check(across(outside, kind, clause, offset), "33554433");
        }
      });
    }

    it("measures the closed pocket's cavity, one leaf past each sliding jamb", () => {
      // 450 + 900, or 450 + 450 for two leaves.
      check(along(33553082, "right"));
      check(along(33553083, "right"), "33554433");
      check(along(33553083, "left"));
      check(along(33553532, "both"));
      check(along(33553533, "both"), "33554433");
    });

    it("checks both tracks or the actual glass panels, at the wall line", () => {
      const slider = (kind: string, x: number, clause: string) =>
        plan(
          "wall id=w exterior thickness 200 { (33545232,0) (33554232,0) }\n" +
            `door id=d ${kind} at (${x},0) width 900 ${clause}`,
        );
      for (const kind of ["sliding", "glazed_sliding"]) {
        check(slider(kind, 33553982, "slide right open 0.5"));
        check(slider(kind, 33553983, "slide right open 0.5"), "33554433");
        // The glass reaches 60 mm across the wall. The written centre is 100 mm off it.
        check(across(33554332, kind, "slide right", 100, 1800));
      }
      // Fully open to the left, only the opaque door draws a guide at the right jamb.
      check(slider("sliding", 33554032, "slide left open 1"), "33554482");
      check(slider("glazed_sliding", 33554032, "slide left open 1"));
      check(slider("glazed_sliding", 33554032, "slide left open 0"), "33554482");
      check(across(33554000, "glazed_sliding", "", 0, 1800));
    });

    it("checks the whole overhead panel for a written lift, from the inner face", () => {
      // 100 + 2100 mm for standard, 100 + (2100 - 400) mm for high.
      check(across(33552232, "garage", "head 2100 lift standard", 100));
      check(across(33552233, "garage", "head 2100 lift standard", -100), "33554433");
      check(across(33552632, "garage", "head 2100 lift high 400", 100));
      check(across(33552633, "garage", "head 2100 lift high 400", -100), "33554433");
    });

    it("reports a dropped host once, even after its doors, and keeps independent errors", () => {
      const wall = "wall id=w exterior thickness 200 { (0,33554400) (30000,33554400) }";
      const ten = "for i in 0..10 { door on w at (1500+i*3000) width 900 }";
      const oneWall = (body: string, name: string) => {
        const r = compile(plan(body), { noCache: true });
        expect(
          r.diagnostics.map((d) => d.code),
          body,
        ).toEqual(["E_OUT_OF_RANGE"]);
        expect(r.diagnostics[0]!.message).toContain(name);
        expect(resolve(r.ast!).ir.elements.some((el) => el.kind === "door")).toBe(false);
      };
      oneWall(`${wall}\n${ten}`, 'wall "w"');
      oneWall(`door barn on w at 1500 width 900 swing in\n${wall}`, 'wall "w"');
      oneWall(`${wall}\ndoor garage on w at 1500 width 900 head 2100 lift standard`, 'wall "w"');
      oneWall(
        "room id=r at (0,33551400) size 9000x3000\nwalls from rooms exterior 200 partition 100\n" +
          "door on r.bottom at center width 900 swing outward",
        'walls "walls_1"',
      );
      const other = "wall id=v exterior thickness 200 { (40000,33553533) (49000,33553533) }";
      for (const independent of ["door id=b on v at 4500 width 900", "door id=b on w at 6000 width 33554433"]) {
        const r = compile(plan(`${wall}\ndoor id=a on w at 1500 width 900\n${other}\n${independent}`));
        expect(r.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE", "E_OUT_OF_RANGE"]);
        expect(r.diagnostics[0]!.message).toContain('wall "w"');
        expect(r.diagnostics[1]!.message).toContain('door "b" reaches 33554433 mm');
      }
    });

    it("keeps an overrun on a surviving wall even if a dropped wall shares its id", () => {
      const src = plan(
        "wall id=w exterior thickness 200 { (0,33554400) (30000,33554400) }\n" +
          "wall id=w exterior thickness 200 { (40000,33553533) (49000,33553533) }\n" +
          "door id=b at (44500,33553533) width 900",
      );
      const r = compile(src);
      expect(r.diagnostics.map((d) => d.code)).toEqual(["E_DUP_ID", "E_OUT_OF_RANGE", "E_OUT_OF_RANGE"]);
      expect(r.diagnostics[2]!.message).toContain('door "b" reaches 33554433 mm');
      expect(resolve(r.ast!).ir.elements.map((el) => el.id)).toEqual(["w"]);
    });

    it("checks only the side swept or projected, and respects the garage depth ceiling", () => {
      check(across(33553533, "", "swing out"));
      check(across(33553983, "double", "swing out"));
      check(across(33553933, "bifold", "open 0"));
      check(across(33553933, "bifold", "open 1 swing out"));
      check(across(33553132, "garage", "", 0, 5000));
      check(across(33553133, "garage", "", 0, 5000), "33554433");
      check(across(33553883, "garage", "lift vertical"));
    });

    it("checks the middle of the swing on a slope and the chord on a curved host", () => {
      // A 3:4 slope. Hinge at (3600,y), open tip and far jamb only 720 and 540 mm
      // beyond y. The arc between them reaches y + 900.
      const slope = (y: number) =>
        plan(
          `wall id=w exterior thickness 200 { (0,${y - 2700}) (4560,${y + 720}) }\ndoor id=d on w at 4950 width 900`,
        );
      check(slope(33553532));
      check(slope(33553533), "33554433");
      // Parallel jambs meet the centreline circle at x = ±450, so the
      // hinge ordinate is y + sqrt(3000² - 450²). The open tip
      // reaches y + sqrt(3000² - 450²) + 900 = y + 3866.058 (to 0.001 mm).
      // At y = 33550565 that is 33554431.058, just inside the 2^25 mm limit.
      const curve = (y: number) =>
        plan(
          `wall id=w exterior thickness 200 { (-3000,${y}) arc (3000,${y}) radius 3000 }\ndoor id=d on w at 50% width 900`,
        );
      check(curve(33550565));
      const drawn = compile(curve(33550565), { noCache: true }).scene!;
      const swing = drawn.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc")?.prim;
      if (swing?.t !== "arc") throw new Error("missing curved door swing");
      expect(swing.start.y).toBeCloseTo(33550565 + Math.sqrt(3000 ** 2 - 450 ** 2) + 900, 6);
      check(curve(33550566), "33554432.058");
    });

    it("reports only the copy crossing the negative bound after a turn or reflection", () => {
      const placed = (frame: string) =>
        plan(
          "component wing() { wall id=w exterior thickness 200 { (0,0) (9000,0) }\n" +
            `door id=d on w at 4500 width 900 }\nplace wing() as p at ${frame}`,
        );
      check(placed("(-33553532,0) rotate 90"));
      check(placed("(-33553533,0) rotate 90"), "-33554433", "p.d");
      check(placed("(0,-33553532) mirror y"));
      check(placed("(0,-33553533) mirror y"), "-33554433", "p.d");
    });
  });

  // Card RM9.585: a `barn` door hangs outside its wall and parks past the jamb, where only the opening
  // was read, so a panel past the range was drawn with no word said.
  suite("a barn door is held by the panel and the track it draws", () => {
    /** The walls and room stand 3000 mm inside the bound: `at` is the door's centre, back from the wall's end. */
    const wallEnd = MODEL_RANGE_MM - 200;
    const along = (back: number, clause: string): string =>
      plan(
        `wall id=w exterior thickness 200 { (${wallEnd - 9000},0) (${wallEnd},0) }\n` +
          `door barn on w at ${9000 - back} width 900 ${clause}`,
      );
    const codes = (src: string): string[] => surfaces(src).codes;

    it("by the track's end, to the millimetre: 1.5 widths from the centre", () => {
      // The centre is `back` mm short of the wall's end, itself 200 mm inside the bound: 1350 reaches it.
      expect(codes(along(1150, "slide right"))).toEqual([]);
      expect(codes(along(1149, "slide right"))).toEqual(["E_OUT_OF_RANGE"]);
      // It parks the other way, or stands shut: the panel is inside, and the track's far end still is not.
      expect(codes(along(1149, "slide left"))).toEqual([]);
      expect(codes(along(1149, "slide right open 0"))).toEqual(["E_OUT_OF_RANGE"]);
      // A `sliding` door draws within its opening, and is not refused there.
      expect(codes(along(1149, "slide right").replace("barn", "sliding"))).toEqual([]);
    }, 30_000);

    it("by the panel's end where it stands wide open: 1.55 widths", () => {
      expect(codes(along(1195, "slide right open 1"))).toEqual([]);
      expect(codes(along(1194, "slide right open 1"))).toEqual(["E_OUT_OF_RANGE"]);
    }, 30_000);

    it("by each leaf of a pair: 1.05 widths", () => {
      expect(codes(along(745, "slide both open 1"))).toEqual([]);
      expect(codes(along(744, "slide both open 1"))).toEqual(["E_OUT_OF_RANGE"]);
    }, 30_000);

    it("by the face it hangs on: 0.95 of the wall's thickness", () => {
      const across = (gap: number, swing: string): string =>
        plan(
          `wall id=w exterior thickness 200 { (0,${MODEL_RANGE_MM - gap}) (9000,${MODEL_RANGE_MM - gap}) }\n` +
            `door barn on w at 4500 width 900 swing ${swing}`,
        );
      const past = ["in", "out"].filter((s) => codes(across(189, s)).length > 0);
      expect(past).toHaveLength(1); // the one face that looks past the bound
      expect(codes(across(190, past[0]!))).toEqual([]);
    }, 30_000);

    it("turned or mirrored in a `place`, and told once with the door's name", () => {
      const placed = (frame: string): string =>
        plan(
          "component c() { wall id=w exterior thickness 200 { (0,0) (9000,0) }\n" +
            `door id=d barn on w at 7851 width 900 slide right }\nplace c() as p at ${frame}`,
        );
      const far = `(${wallEnd - 9000},0)`;
      const r = compile(placed(far), { noCache: true }).diagnostics.filter((d) => d.severity === "error");
      expect(r.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      expect(r[0]!.message).toContain('door "p.d" reaches 33554433 mm');
      expect(codes(placed(`(0,${wallEnd - 9000}) rotate 90`))).toEqual(["E_OUT_OF_RANGE"]);
      expect(codes(placed("(0,0) mirror x"))).toEqual([]);
    }, 30_000);

    it("where it will stand on its wall's line, not where `at (x,y)` was written beside it", () => {
      const M = MODEL_RANGE_MM;
      /** A door written at `y` beside a wall at `wallY`, hung on the face towards the bound. */
      const beside = (wallY: number, y: number): string =>
        plan(
          `wall id=w exterior thickness 200 { (0,${wallY}) (9000,${wallY}) }\ndoor barn at (4500,${y}) width 900 swing in`,
        );
      // Drawn to 190 mm past the wall's line: 40 mm past the bound, though written 290 mm short of the line.
      expect(codes(beside(M - 150, M - 440))).toEqual(["E_OUT_OF_RANGE"]);
      // Drawn 60 mm inside it, though 190 mm past the written point is not.
      expect(codes(beside(M - 250, M - 150))).toEqual([]);
      // To the millimetre, from either side.
      for (const off of [-290, 100, 290]) {
        expect(codes(beside(M - 190, Math.min(M, M - 190 + off)))).toEqual([]);
        expect(codes(beside(M - 189, Math.min(M, M - 189 + off)))).toEqual(["E_OUT_OF_RANGE"]);
      }
    }, 30_000);

    it("a centre past the range is that one report, whatever its size", () => {
      for (const x of [MODEL_RANGE_MM + 1, digits(30), digits(308)])
        expect(codes(plan(`${W}\n${R}\ndoor barn at (${x},0) width 900 wall w`))).toEqual(["E_OUT_OF_RANGE"]);
    }, 30_000);

    it("every point it draws lies within what it is measured by, on a level, an upright and a sloped wall", () => {
      const walls = {
        level: "{ (0,0) (9000,0) }",
        upright: "{ (0,9000) (0,0) }",
        sloped: "{ (0,0) (7000,5000) }",
      };
      let doors = 0;
      for (const body of Object.values(walls))
        for (const slide of ["left", "right", "both"])
          for (const swing of ["in", "out"])
            for (const open of [0, 0.35, 1]) {
              const src = plan(
                `wall id=w exterior thickness 200 ${body}\ndoor barn on w at 50% width 900 slide ${slide} swing ${swing} open ${open}`,
              );
              const { scene, ast } = compile(src, { noCache: true });
              const el = resolve(ast!).ir.elements.find((e) => e.kind === "door")!;
              const measured = door.measures!(el);
              // Its opening's cover (the first node) stands inside its wall, which the wall's own check holds.
              const [, ...drawn] = scene!.nodes.filter((n) => n.layer === "doors");
              const pts = drawn.flatMap(({ prim }) =>
                prim.t === "polygon" ? prim.pts : prim.t === "line" ? [prim.a, prim.b] : [],
              );
              expect(pts).toHaveLength(slide === "both" ? 12 : 6);
              for (const p of pts) for (const v of [p.x, p.y]) expect(measured).toContain(v);
              doors++;
            }
      expect(doors).toBe(54);
    }, 30_000);
  });

  it("one millimetre past it is refused", () => {
    expect(surfaces(plan(`room id=a at (0,0) size ${L1}x3000`)).codes).toEqual(["E_OUT_OF_RANGE"]);
    expect(surfaces(plan(`room id=a at (-${L1},0) size 3000x3000`)).codes).toEqual(["E_OUT_OF_RANGE"]);
    const wall = plan(`wall id=w exterior thickness 200 { (0,0) (${MODEL_RANGE_MM - 99},0) }`);
    expect(surfaces(wall).codes).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("P3 preserves negative coordinates in Plan JSON and locates a refused room instead of clipping it", () => {
    const room = (x: string) => `room id=a at (-${x},-3000) size 3000x3000`;
    expect(planToJson(plan(room(L))).json!.rooms[0]).toMatchObject({ id: "a", x: -MODEL_RANGE_MM, y: -3000 });
    const src = plan(room(L1));
    const projected = planToJson(src);
    expect(projected.json).toBeUndefined();
    const span = { start: src.indexOf("room"), end: src.indexOf("room") + room(L1).length };
    const refusal = { code: "E_OUT_OF_RANGE", severity: "error", span };
    expect(projected.diagnostics).toMatchObject([refusal]);
    const result = compile(src);
    expect(result.diagnostics).toMatchObject([refusal]);
    expect(result.svg).toBe("");
  });

  it("the catalogue and the language reference quote the constant", () => {
    const quoted = MODEL_RANGE_MM.toLocaleString("en-US");
    expect(ERROR_CATALOG.E_OUT_OF_RANGE!.cause).toContain(quoted);
    const ref = readFileSync(new URL("../docs/language-reference.md", import.meta.url), "utf8");
    expect(ref).toContain(`±${quoted} mm`);
    expect(ref).toContain("MODEL_RANGE_MM");
  });
});

suite("a stair or escalator run is held to MAX_RUN_TREADS", () => {
  // treadCount = round(run / 280): 1,100 up to a 308,139 mm run, 1,101 from 308,140.
  const longest = Math.floor((MAX_RUN_TREADS + 0.5) * TREAD_GOING_MM) - 1;
  it("the longest drawable run (about 308 m, past any built moving walkway) is accepted; 1 mm more is not", () => {
    expect(longest).toBe(308_139);
    for (const kind of ["stair", "escalator"]) {
      expect(surfaces(plan(`${kind} id=s at (0,0) size ${longest}x1200 dir up`)).codes).toEqual([]);
      expect(surfaces(plan(`${kind} id=s at (0,0) size 1200x${longest + 1} dir up`)).codes).toEqual(["E_RUN_TOO_LONG"]);
    }
  }, 60_000);

  it("the cap holds INSIDE the modelling range: a 2^26 run centred on the origin (was: 24 MB, or OOM x4)", () => {
    const L = MODEL_RANGE_MM;
    for (const kind of ["stair", "escalator"]) {
      // Every point within ±2^25, so the range check passes; the run is 2^26.
      expect(surfaces(plan(`${kind} id=s at (-${L},0) size ${2 * L}x1200 dir up`)).codes).toEqual(["E_RUN_TOO_LONG"]);
      // A run of 2^25 + 280 sitting inside the range.
      const half = (L + 280) / 2;
      expect(surfaces(plan(`${kind} id=s at (-${half},0) size ${L + 280}x1200 dir up`)).codes).toEqual([
        "E_RUN_TOO_LONG",
      ]);
    }
    // Four of them used to fill a 1 GB heap; now they are four errors and no drawing.
    const four = Array.from(
      { length: 4 },
      (_, i) => `escalator id=e${i} at (-${L},${i * 1500}) size ${2 * L}x1200 dir up`,
    );
    expect(surfaces(plan(four.join("\n"))).codes).toEqual(Array(4).fill("E_RUN_TOO_LONG"));
  }, 60_000);

  it("a run that is also beyond the modelling range is ONE E_OUT_OF_RANGE (the run error is withdrawn)", () => {
    expect(surfaces(plan(`stair id=s at (0,0) size ${digits(9)}x1200 dir up`)).codes).toEqual(["E_OUT_OF_RANGE"]);
    const d = compile(plan(`stair id=s at (0,0) size ${digits(12)}x1200 dir up`), { noCache: true }).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("a layer far past the spread limit still renders (60 runs at the cap: ~130k nodes)", () => {
    // The old guard for this was `transit-hall` scaled x1000, which the range now refuses.
    const runs = Array.from(
      { length: 60 },
      (_, i) => `escalator id=e${i} at (0,${i * 1500}) size ${longest}x1200 dir up`,
    ).join("\n");
    const r = compile(plan(runs), { noCache: true });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.svg.length).toBeGreaterThan(10_000_000);
  }, 120_000);
});

suite("an out-of-range element is reported exactly once", () => {
  const P = "40000000";
  /** Every diagnostic compile() returns, any severity. */
  const all = (src: string) => compile(src, { noCache: true }).diagnostics.map((d) => d.code);

  it("its resolve-time errors and warnings are withdrawn beside E_OUT_OF_RANGE", () => {
    // Each case below used to be two reports for one element (the second named on the right).
    expect(all(plan(`wall id=w exterior thickness -${P} { (0,0) (10000,0) }`))).toEqual(["E_OUT_OF_RANGE"]); // E_WALL_THICKNESS
    expect(all(plan(`${W}\n${R}\ndoor at (${digits(308)},0) width 900`))).toEqual(["E_OUT_OF_RANGE"]); // W_DOOR_OFF_WALL
    expect(all(plan(R.replace('"Hall"', `"Hall" at (${MODEL_RANGE_MM + 1},0)`)))).toEqual(["E_OUT_OF_RANGE"]); // W_ROOM_LABEL_OUTSIDE
    // The relational path raises its label warning after placement, from `placeRelational`.
    expect(
      all(plan(`room id=a at (0,0) size 3000x3000\nroom id=b right-of a size 3000x3000 label "B" at (${P},0)`)),
    ).toEqual(["E_OUT_OF_RANGE"]);
    // Inside a placed instance too.
    expect(
      all(plan(`component c() { wall id=w exterior thickness -${P} { (0,0) (1000,0) } }\nplace c() as i at (0,0)`)),
    ).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("an in-range element keeps its own diagnostics", () => {
    expect(all(plan(`wall id=w exterior thickness -200 { (0,0) (10000,0) }`))).toContain("E_WALL_THICKNESS");
    expect(all(plan(`${W}\n${R}\ndoor at (5000,4000) width 900`))).toContain("W_DOOR_OFF_WALL");
  });

  it("checks a lost host's absolute openings in their own frame, including nested placements", () => {
    for (const kind of ["window", "door", "opening"]) {
      for (const [body, placement, instance] of [
        ["", "place c() as a at (0,33554433)", "a"],
        ["", "place c() as a at (0,-33554433) mirror y", "a"],
        ["", "place c() as a at (0,33554433) rotate 90", "a"],
        [
          "component outer() { place c() as inner at (70,50) rotate 90 mirror x }",
          "place outer() as a at (0,100000000) rotate 90",
          "a.inner",
        ],
      ] as const) {
        for (const [y, width, own] of [
          [0, 1000, undefined],
          [33554432, 1000, undefined],
          [33554433, 1000, 33554433],
          [0, 33554434, 33554434],
        ] as const) {
          const src = plan(`component c() {
            wall id=w interior thickness 200 { (0,${y}) (3000,${y}) }
            ${kind} id=o at (1500,${y}) width ${width}
          }
          ${body}
          ${placement}`);
          const r = compile(src, { noCache: true });
          expect(
            r.diagnostics.map((d) => d.code),
            src,
          ).toEqual(own === undefined ? ["E_OUT_OF_RANGE"] : ["E_OUT_OF_RANGE", "E_OUT_OF_RANGE"]);
          expect(r.diagnostics[0]!.message).toContain(`wall "${instance}.w"`);
          if (own !== undefined) {
            const opening = r.diagnostics[1]!;
            expect(opening).toMatchObject({ instance, component: "c" });
            expect(opening.message).toContain(`${kind} "${instance}.o" reaches ${own} mm`);
          }
        }
      }
    }
  });

  it("drops inherited opening errors in either order but keeps independent widths and absolute centres", () => {
    const wall = "wall id=w interior thickness 200 { (0,33554433) (3000,33554433) }";
    for (const kind of ["door", "window", "opening"]) {
      for (const [position, own] of [
        ["on w at 1500 width 1000", undefined],
        ["on w at 1500 width 33554434", 33554434],
        ["at (1500,33554433) width 1000", 33554433],
      ] as const) {
        const opening = `${kind} id=o ${position}`;
        for (const first of [true, false]) {
          const src = plan((first ? [wall, opening] : [opening, wall]).join("\n"));
          const r = compile(src, { noCache: true });
          const expected = ['wall "w"'];
          if (own) expected.splice(first ? 1 : 0, 0, `${kind} "o" reaches ${own} mm`);
          expect(
            r.diagnostics.map((d) => d.code),
            src,
          ).toEqual(expected.map(() => "E_OUT_OF_RANGE"));
          for (const [i, part] of expected.entries()) expect(r.diagnostics[i]!.message, src).toContain(part);
          expect(resolve(r.ast!).ir.elements).toEqual([]);
        }
      }
      expect(compile(plan(`${wall.replaceAll("33554433", "0")}\n${kind} id=o on w at 1500 width 1000`)).errors).toEqual(
        [],
      );
    }
  });

  it("an opening hosted on a dropped wall goes with it, silently (the wall's report is the one report)", () => {
    const src = plan(
      `wall id=w exterior thickness 200 { (0,0) (${P},0) }\ndoor on w at 1000 width 900\nwindow on w at 3000 width 900`,
    );
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(r.diagnostics[0]!.message).toContain('wall "w"');
    const kinds = resolve(r.ast!).ir.elements.map((e) => e.kind);
    expect(kinds).not.toContain("door");
    expect(kinds).not.toContain("window");
    expect(kinds).not.toContain("wall");
  });
});

suite("the settings that scale a drawn length are held too", () => {
  const BIG = digits(308);
  const B = `${W}\n${R}`;
  const one = (src: string): string[] => surfaces(src).codes;
  const spanOf = (src: string): string => {
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "E_OUT_OF_RANGE")!;
    return src.slice(d.span!.start, d.span!.end);
  };

  it('north: a bearing past ±2^25 degrees (was: rotate(1e+308) and x="NaN")', () => {
    expect(one(plan(B, `north ${BIG}\n`))).toEqual(["E_OUT_OF_RANGE"]);
    expect(spanOf(plan(B, `north ${BIG}\n`))).toBe(BIG);
    expect(one(plan(B, `north ${MAX_ANGLE_DEG}\n`))).toEqual([]);
    expect(one(plan(B, `north ${MAX_ANGLE_DEG + 1}\n`))).toEqual(["E_OUT_OF_RANGE"]);
  });

  // A wall about 30 km long: the drawing's hatch module and pen grow with it.
  const FAR = 30_000_000;
  const farWall = (clause: string) =>
    plan(`wall id=w exterior thickness 200 material brick ${clause} { (0,0) (${FAR},0) }`);
  const smallWall = (clause: string) =>
    plan(`wall id=w exterior thickness 200 material brick ${clause} { (0,0) (10000,0) }\n${R}`);

  it("holds only a drawn hatch to the tile limit, keeping demolished walls in the drawing bounds", () => {
    const wall = (status: string, scale: number) =>
      plan(`wall id=w interior thickness 200 material brick scale ${scale} status ${status} { (0,0) (3000,0) }`);
    for (const scale of [1, 1000000]) {
      const r = compile(wall("demolish", scale));
      expect(r.diagnostics).toEqual([]);
      expect(r.svg).toContain("stroke-dasharray");
      expect(r.svg).not.toContain("<pattern ");
      expect(r.scene!.bounds.maxX - r.scene!.bounds.minX).toBeGreaterThanOrEqual(3000);
    }
    expect(compile(wall("existing", 1)).svg).toContain("<pattern ");
    expect(one(wall("existing", 1000000))).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("hatch scale is held by the TILE it draws on this drawing, not as an input cap", () => {
    // A small plan with a coarse hatch compiles: its tile is metres, not kilometres.
    expect(one(smallWall("scale 10"))).toEqual([]);
    expect(one(smallWall("scale 1000"))).toEqual([]);
    // 1e308 drew width="Infinity"; now it is refused, naming the drawn size and the setting.
    expect(one(smallWall(`scale ${BIG}`))).toEqual(["E_OUT_OF_RANGE"]);
    const d = compile(smallWall(`scale ${BIG}`), { noCache: true }).diagnostics[0]!;
    expect(d.message).toContain("hatch `scale`");
    expect(d.message).toContain("pattern tile");
    // A bare literal carries no span of its own, so the wall statement is blamed; an
    // expression is blamed itself.
    expect(spanOf(smallWall(`scale ${BIG}`))).toMatch(/^wall id=w /);
    expect(spanOf(smallWall(`scale ${BIG} / 2`))).toBe(`${BIG} / 2`);
    // Near the range the same kind of scale crosses 2^25: refused there, legal on the house.
    expect(one(farWall("scale 1"))).toEqual([]);
    expect(one(farWall("scale 1000"))).toEqual(["E_OUT_OF_RANGE"]);
    const far = compile(farWall("scale 1000"), { noCache: true }).diagnostics[0]!;
    expect(far.message).toMatch(/draws a pattern tile of \d+(\.\d+)? mm on this drawing/);
  });

  it("the tile is read from the pattern markup every material draws", () => {
    for (const material of [...KNOWN_MATERIALS, ...GROUND_MATERIALS, ...FLOOR_PATTERNS]) {
      const t = hatchTileMm({ material, scale: 1, angle: 0 }, 100);
      expect(Number.isFinite(t) && t > 0).toBe(true);
      expect(hatchTileMm({ material, scale: 2, angle: 0 }, 100)).toBeCloseTo(2 * t, 9);
    }
  });

  it("hatch angle past ±2^25 degrees", () => {
    expect(one(smallWall(`angle ${BIG}`))).toEqual(["E_OUT_OF_RANGE"]);
    expect(one(smallWall(`angle ${MAX_ANGLE_DEG}`))).toEqual([]);
  });

  it('theme lineWeight is held by the PEN it draws on this drawing (was: stroke-width="Infinity")', () => {
    expect(one(plan(B, "theme { lineWeight: 200 }\n"))).toEqual([]);
    expect(one(plan(B, `theme { lineWeight: ${BIG} }\n`))).toEqual(["E_OUT_OF_RANGE"]);
    expect(spanOf(plan(B, `theme { lineWeight: ${BIG} }\n`))).toBe(BIG);
    const nearRange = `wall id=w exterior thickness 200 { (0,0) (${FAR},0) }`;
    expect(one(plan(nearRange, "theme { lineWeight: 1 }\n"))).toEqual([]);
    expect(one(plan(nearRange, "theme { lineWeight: 1000 }\n"))).toEqual(["E_OUT_OF_RANGE"]);
    const d = compile(plan(nearRange, "theme { lineWeight: 1000 }\n"), { noCache: true }).diagnostics[0]!;
    expect(d.message).toMatch(/lineWeight` 1000 draws the heaviest pen at \d+(\.\d+)? mm on this drawing/);
  });

  it("grid past the range (was: every coordinate snapped to 0, reported as E_ROOM_SIZE)", () => {
    expect(one(plan(B, `grid ${BIG}\n`))).toEqual(["E_OUT_OF_RANGE"]);
    expect(one(plan(B, `grid ${MODEL_RANGE_MM}\n`))).not.toContain("E_OUT_OF_RANGE");
  });

  it("a paper plan's scale denominator that puts the sheet past the range", () => {
    const max = maxScaleDenominator(1189); // A0's long side
    expect(max).toBe(28_220);
    expect(one(plan(B, `paper A0\nscale 1:${max}\n`))).toEqual([]);
    expect(one(plan(B, `paper A0\nscale 1:${max + 1}\n`))).toEqual(["E_OUT_OF_RANGE"]);
    expect(spanOf(plan(B, `paper A0\nscale 1:${max + 1}\n`))).toBe(`scale 1:${max + 1}`);
    // Without paper a scale is a title-block annotation and draws nothing at that size.
    expect(one(plan(B, `scale 1:${digits(20)}\n`))).toEqual([]);
  });
});

suite("a `lineWeight` from the compile options is held like the source's", () => {
  const B = `${W}\n${R}`;
  const FAR = 30_000_000;
  const one = (src: string): string[] => surfaces(src).codes;
  const errorsOf = (r: ReturnType<typeof compile>): string[] =>
    r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code ?? "<uncoded>");
  const svgOf = (r: ReturnType<typeof compile>): string => (r.pages ? r.pages.map((p) => p.svg) : [r.svg]).join("\n");

  it("opts.theme lineWeight 1e308: one E_OUT_OF_RANGE at the plan header, no Infinity (was: drawn, unchecked)", () => {
    const src = plan(B);
    const r = compile(src, { noCache: true, theme: { lineWeight: 1e308 } });
    expect(errorsOf(r)).toEqual(["E_OUT_OF_RANGE"]);
    expect(r.svg).toBe("");
    const d = r.diagnostics.find((x) => x.code === "E_OUT_OF_RANGE")!;
    // No source span of its own: the plan header carries it, and the message says where it came from.
    expect(src.slice(d.span!.start, d.span!.end)).toBe('plan "P"');
    expect(d.message).toContain("compile options");
    expect(d.message).toContain("lineWeight` 1e+308");
    expect(json(r.diagnostics)).not.toMatch(NON_NUMBER);
    expect(d.message).not.toMatch(NON_NUMBER);
    // The source path is untouched: the same plan without the option draws.
    expect(errorsOf(compile(src, { noCache: true }))).toEqual([]);
  });

  it("the API and the source decide at the same weight (bisected to the boundary)", () => {
    const near = `wall id=w exterior thickness 200 { (0,0) (${FAR},0) }`;
    const apiOk = (lw: number): boolean =>
      errorsOf(compile(plan(near), { noCache: true, theme: { lineWeight: lw } })).length === 0;
    let lo = 1;
    let hi = 1_000_000;
    expect(apiOk(lo) && !apiOk(hi)).toBe(true);
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (apiOk(mid)) lo = mid;
      else hi = mid;
    }
    // Just under the bound compiles and draws; one more is refused.
    const under = compile(plan(near), { noCache: true, theme: { lineWeight: lo } });
    expect(errorsOf(under)).toEqual([]);
    expect(svgOf(under)).not.toMatch(NON_NUMBER);
    expect(svgOf(under).length).toBeGreaterThan(0);
    // The source's `lineWeight` turns at exactly the same weight.
    expect(one(plan(near, `theme { lineWeight: ${lo} }\n`))).toEqual([]);
    expect(one(plan(near, `theme { lineWeight: ${hi} }\n`))).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("a theme registered in opts.themes and selected by `theme <name>` is held too", () => {
    const src = plan(B, "theme heavy\n");
    const r = compile(src, {
      noCache: true,
      themes: [{ kind: "theme" as const, name: "heavy", theme: { lineWeight: 1e308 } }],
    });
    expect(errorsOf(r)).toEqual(["E_OUT_OF_RANGE"]);
    expect(r.diagnostics[0]!.message).toContain('the theme "heavy"');
    // A source `lineWeight` overrides the registered one, and is what is checked.
    const own = compile(plan(B, "theme heavy {\n  lineWeight: 1\n}\n"), {
      noCache: true,
      themes: [{ kind: "theme" as const, name: "heavy", theme: { lineWeight: 1e308 } }],
    });
    expect(errorsOf(own)).toEqual([]);
  });

  it("a value that is not a finite number is reported without printing it as one", () => {
    for (const lw of [Number.NaN, Number.POSITIVE_INFINITY, "heavy" as unknown as number]) {
      const r = compile(plan(B), { noCache: true, theme: { lineWeight: lw } });
      expect(errorsOf(r)).toEqual(["E_OUT_OF_RANGE"]);
      expect(r.diagnostics[0]!.message).toContain("not a finite number");
      expect(r.diagnostics[0]!.message).not.toMatch(NON_NUMBER);
    }
  });

  it("on a multi-storey plan it is reported once, not once per page", () => {
    const src = plan(`level 0 {\n${B}\n}\nlevel 1 {\n${B}\n}\nlevel 2 {\n${B}\n}`);
    const r = compile(src, { noCache: true, theme: { lineWeight: 1e308 } });
    expect(errorsOf(r)).toEqual(["E_OUT_OF_RANGE"]);
  });
});

suite("a plan-level setting out of range is reported once per plan, not once per storey", () => {
  const P = "40000000";
  const three = (head: string): string => plan(`level 0 {\n${R}\n}\nlevel 1 {\n${R}\n}\nlevel 2 {\n${R}\n}`, head);
  const cases: Record<string, [string, string]> = {
    "theme lineWeight (was: one per page)": [three(`theme { lineWeight: ${digits(308)} }\n`), "E_OUT_OF_RANGE"],
    "an axes position (was: one per page)": [three(`axes { x at 0, ${P} y at 0, 8000 }\n`), "E_OUT_OF_RANGE"],
    "the site boundary (was: one per page)": [
      three(`site { street south boundary (0,0) (${P},0) (${P},${P}) (0,${P}) }\n`),
      "E_OUT_OF_RANGE",
    ],
    "the plan height (was: one per page)": [three("height 200000\n"), "E_HEIGHT_RANGE"],
    "a paper scale": [three(`paper A0\nscale 1:${maxScaleDenominator(1189) + 1}\n`), "E_OUT_OF_RANGE"],
    north: [three(`north ${digits(308)}\n`), "E_OUT_OF_RANGE"],
    grid: [three(`grid ${digits(308)}\n`), "E_OUT_OF_RANGE"],
  };
  for (const [name, [src, code]] of Object.entries(cases)) {
    it(name, () => {
      const r = compile(src, { noCache: true });
      const errs = r.diagnostics.filter((d) => d.severity === "error");
      expect(errs.map((d) => d.code)).toEqual([code]);
      expect(json(r.diagnostics)).not.toMatch(NON_NUMBER);
    });
  }

  it("a statement expanded on several storeys is reported on each, with its level (red team p5)", () => {
    const placed = plan(
      `component c() { room id=z at (${P},0) size 3000x3000 }\n` +
        `level 0 {\n${R}\nplace c() as i at (0,0)\n}\nlevel 1 {\n${R}\nplace c() as i at (0,0)\n}`,
    );
    const bare = plan(
      `component c() { room id=z at (${P},0) size 3000x3000 }\nlevel 0 {\n${R}\nc()\n}\nlevel 1 {\n${R}\nc()\n}`,
    );
    const viaLet = plan(
      `let far = ${P}\nlevel 0 {\n${R}\nroom id=b at (far,0) size 3000x3000\n}\nlevel 1 {\n${R}\nroom id=b at (far,0) size 3000x3000\n}`,
    );
    for (const src of [placed, bare, viaLet]) {
      const errs = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
      expect(errs.map((d) => [d.code, d.level])).toEqual([
        ["E_OUT_OF_RANGE", 0],
        ["E_OUT_OF_RANGE", 1],
      ]);
    }
  });

  it("a storey's own out-of-range element is still reported on its storey", () => {
    const src = plan(`level 0 {\n${R}\n}\nlevel 1 {\n${R}\nroom id=far at (${P},0) size 3000x3000\n}`);
    const errs = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => [d.code, d.level])).toEqual([["E_OUT_OF_RANGE", 1]]);
  });
});

suite("source printers write every finite value so it re-parses to the same double", () => {
  /** The number a source literal lexes to. */
  const lexed = (s: string): number => {
    const toks = lex(s).tokens.filter((t) => t.type === "number");
    expect(toks).toHaveLength(1);
    return toks[0]!.num!;
  };

  it("the integer fmt3 used to move (999999999999740600000 printed as …740700000)", () => {
    const n = 999999999999740600000;
    expect(lexed(fmtSource(n))).toBe(n);
  });

  it("4,000 doubles across 1e12..1e300 round-trip, and format() is idempotent on them", () => {
    // Above |n| × 1000 = 2^53 every value is printed exactly. Below it the source keeps its
    // 3 dp (the formatter's own precision, unchanged here), so a sample there is an integer,
    // which 3 dp carries exactly.
    // A fixed linear congruential generator: reproducible without a dependency.
    let state = 20261002;
    const next = (): number => {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      return state / 2 ** 31;
    };
    const values: number[] = [];
    for (let i = 0; i < 4000; i++) {
      const v = (1 + next() * 9) * 10 ** Math.floor(12 + next() * 289);
      values.push(v * 1000 > 2 ** 53 ? v : Math.round(v));
    }
    const printed = values.map(fmtSource);
    for (let i = 0; i < values.length; i++) {
      expect(printed[i]).toMatch(/^\d+(\.\d+)?$/);
      expect(lexed(printed[i]!)).toBe(values[i]);
    }
    const src = plan(printed.map((s, i) => `let v${i} = ${s}`).join("\n"));
    const once = format(src);
    for (const s of printed) expect(once).toContain(` = ${s}\n`);
    expect(format(once)).toBe(once);
  }, 60_000);
});

suite("property: random magnitudes up to 1e308 never escape the closed domain", () => {
  const ALLOWED = new Set(["E_OUT_OF_RANGE", "E_NON_FINITE", "E_RUN_TOO_LONG"]);
  const B = `${W}\n${R}`;
  // (`grid` is not here: a grid coarser than the plan legitimately snaps it apart, with the
  // plan's own codes; its domain is pinned in the suite above.)
  // Each template varies exactly ONE value, so at most one element (or setting) can leave its
  // domain: the plan is either drawn or refused by exactly one report.
  const kinds: Record<string, (v: string) => string> = {
    roomAt: (v) => plan(`room id=a at (${v},0) size 3000x3000`),
    roomSize: (v) => plan(`room id=a at (0,0) size ${v}x3000`),
    wall: (v) => plan(`wall id=w exterior thickness 200 { (0,0) (${v},0) }\nroom id=a at (0,0) size 3000x3000`),
    wallThickness: (v) => plan(`wall id=w exterior thickness ${v} { (0,0) (10000,0) }`),
    door: (v) => plan(`${B}\ndoor on w at 50% width ${v}`),
    doorAt: (v) => plan(`${B}\ndoor at (${v},0) width 900`),
    labelAt: (v) => plan(R.replace('"Hall"', `"Hall" at (${v},0)`)),
    stair: (v) => plan(`stair id=s at (0,0) size ${v}x3000 dir up`),
    escalator: (v) => plan(`escalator id=e at (0,0) size 1200x${v} dir down`),
    dim: (v) => plan(`${R}\ndim (0,0)->(${v},0) offset ${v}`),
    furniture: (v) => plan(`furniture id=f bookshelf at (0,0) size ${v}x400`),
    column: (v) => plan(`column id=c at (${v},${v}) size 400x400`),
    outdoor: (v) => plan(`outdoor lawn at (0,0) size ${v}x3000`),
    fence: (v) => plan(`fence picket { (0,0) (${v},0) }`),
    roof: (v) => plan(`${W}\nroof polygon (0,0) (${v},0) (${v},8000) (0,8000)`),
    site: (v) => plan(R, `site { street south boundary (0,0) (${v},0) (${v},${v}) (0,${v}) }\n`),
    place: (v) => plan(`component c() { room id=r at (0,0) size 3000x3000 }\nplace c() as i at (${v},0)`),
    north: (v) => plan(B, `north ${v}\n`),
    hatchScale: (v) => plan(`wall id=w exterior thickness 200 material brick scale ${v} { (0,0) (10000,0) }\n${R}`),
    hatchAngle: (v) => plan(`wall id=w exterior thickness 200 material brick angle ${v} { (0,0) (10000,0) }\n${R}`),
    lineWeight: (v) => plan(B, `theme { lineWeight: ${v} }\n`),
    paperScale: (v) => plan(B, `paper A3\nscale 1:${v}\n`),
    // A plan-level setting on a multi-storey plan: still one report, not one per storey.
    lineWeightStoreys: (v) => plan(`level 0 {\n${B}\n}\nlevel 1 {\n${B}\n}`, `theme { lineWeight: ${v} }\n`),
    axesStoreys: (v) => plan(`level 0 {\n${R}\n}\nlevel 1 {\n${R}\n}`, `axes { x at 0, ${v} y at 0, 8000 }\n`),
  };
  // A FINITE magnitude as digits: a leading 1-9 then 0..308 zeros (only 1e308 itself in the
  // last decade, the largest such literal that is finite), so every decade is reached. A
  // literal past the doubles is the lexer's per-literal E_NON_FINITE (test/non-finite.test.ts).
  const magnitude = fc
    .tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 0, max: 308 }))
    .map(([lead, e]) => digits(e, String(e === 308 ? 1 : lead)));

  it("never throws; no Infinity/NaN in any output; drawn, or exactly one closed-domain report", () => {
    let drawn = 0;
    let refused = 0;
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(kinds)), magnitude, (kind, v) => {
        const src = kinds[kind]!(v);
        const { codes, svg } = surfaces(src);
        if (codes.length === 0) {
          expect(svg.length).toBeGreaterThan(0);
          drawn++;
        } else {
          refused++;
          // One varying value, one report, and it is a closed-domain code.
          expect(codes).toHaveLength(1);
          expect(ALLOWED.has(codes[0]!)).toBe(true);
          // Nothing else is said about that element: no other diagnostic lies within its span.
          const diags = compile(src, { noCache: true }).diagnostics;
          const d = diags.find((x) => x.severity === "error")!;
          const inside = diags.filter(
            (x) => x !== d && x.span && d.span && x.span.start >= d.span.start && x.span.end <= d.span.end,
          );
          expect(inside).toEqual([]);
        }
        expect(() => format(src)).not.toThrow();
        expect(format(src)).not.toMatch(/\de\+\d/);
      }),
      {
        seed: 20261002,
        numRuns: runs(300),
        // Always run: a coarse hatch and a heavy pen on a small plan are drawn (they used to be
        // refused by fixed caps); the same settings at 1e308 are one report, no Infinity.
        examples: [
          ["hatchScale", "10"],
          ["hatchScale", "1000"],
          ["lineWeight", "200"],
          ["hatchScale", digits(308)],
          ["lineWeight", digits(308)],
          ["north", digits(308)],
          ["lineWeightStoreys", digits(308)],
          ["axesStoreys", "40000000"],
        ],
      },
    );
    // Not vacuous: the seed reaches both sides of the bound.
    expect(drawn).toBeGreaterThan(floorAt(20));
    expect(refused).toBeGreaterThan(floorAt(20));
  }, 60_000);
});

suite("a scale number below 1e-6 is written out, not as an exponent (EH1.15)", () => {
  const scaled = (s: string): string =>
    `plan "S" {\n  units mm\n  scale ${s}\n  room at (0,0) size 4000x3000 label "R"\n}\n`;

  it("`scale 0.0000001:1` reads back as its denominator instead of being dropped", () => {
    // `plainDigits` used to leave `String(1e-7)` as `1e-7`, which `scaleDenominator` could not
    // read, so the plan's scale fell away with no word.
    const scale = describe(scaled("0.0000001:1")).scale;
    expect(scale).toBe("0.0000001:1");
    expect(scaleDenominator(scale)).toBeCloseTo(1e7, 0);
  });

  it("the exponent spelling is not a scale: a number with an exponent is refused as itself (RM1.5b)", () => {
    expect(compile(scaled("1e-7:1"), { noCache: true }).diagnostics.map((d) => d.code)).toEqual(["E_NUMBER_EXPONENT"]);
  });
});
