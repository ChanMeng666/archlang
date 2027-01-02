/**
 * A `to jamb` measure on a wall with a written id survives Plan JSON (RM9.867): after the way back,
 * a change of `width` leaves the measured jamb where the source puts it. The expected jamb is
 * computed here from the wall's two points, never read back from the exporter.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, lint, planFromJson, planToJson } from "../src/index.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import type { OpeningJson, PlanJson } from "../src/plan-json.js";

const plan = (body: string) => `plan "P" {\n${body}\n}`;
const exported = (src: string): { json: PlanJson; dropped: string[] } => {
  expect(compile(src).errors, src).toEqual([]);
  const { json, dropped } = planToJson(src);
  return { json: json!, dropped: (dropped ?? []).map((d) => d.clause) };
};
/** The source a document comes back as, which must compile. On the way `said` warnings name an `x`, `y` that
 *  an edited width left behind: none for a document as exported. */
const back = (json: PlanJson, said = 0): string => {
  const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(json)));
  expect(diagnostics.map((d) => d.code)).toEqual(Array(said).fill("W_JSON_IGNORED_FIELD"));
  expect(compile(source!).errors, source).toEqual([]);
  return source!;
};
const row = (json: PlanJson, id: string): OpeningJson => json.openings.find((o) => o.id === id)!;
const stands = (src: string, id: string): [number, number, number] => {
  const o = row(planToJson(src).json!, id);
  return [o.x!, o.y!, o.width];
};
/** A document with one opening's width changed, as its reader would edit it. */
const widened = (json: PlanJson, id: string, width: number): PlanJson => ({
  ...json,
  openings: json.openings.map((o) => (o.id === id ? { ...o, width } : o)),
});

const WALL = "wall id=p exterior thickness 200 { (0,0) (5000,0) }";

suite("the card's plan", () => {
  const src = (width: number) => plan(`${WALL}\ndoor id=d on p at 900 from start to jamb width ${width}`);

  it("keeps the measured jamb when the width changes after a round trip", () => {
    const { json, dropped } = exported(src(900));
    expect(row(json, "d")).toEqual({
      kind: "door",
      id: "d",
      x: 1350,
      y: 0,
      width: 900,
      on: { wall: "p", at: "900 from start to jamb" },
      wall: "exterior",
      hinge: "left",
      swing: "in",
    });
    expect(dropped).toEqual([]);
    const again = back(json);
    expect(again).toContain("door id=d on p at 900 from start to jamb width 900");
    expect(compile(again).svg).toBe(compile(src(900)).svg);
    expect(planToJson(again).json).toEqual(json);
    for (const width of [700, 1100, 2000]) {
      expect(stands(back(widened(json, "d", width), 1), "d")).toEqual([900 + width / 2, 0, width]);
      expect(stands(again.replace("width 900", `width ${width}`), "d")).toEqual([900 + width / 2, 0, width]);
    }
  });

  it("leaves a wall with no written id as it was, and says so; any other position is written as it stands (RM9.995)", () => {
    const point = { kind: "door", id: "d", x: 1350, y: 0, width: 900, wall: "exterior", hinge: "left", swing: "in" };
    const bare = exported(src(900).replace("id=p ", "").replace("on p", "on exterior"));
    expect(row(bare.json, "d")).toEqual(point);
    // RM9.1024: the wall's id comes back unwritten (`defaults`), so it is not reported.
    expect(bare.dropped).toEqual(["opening on"]);
    for (const at of ["1350", "27%", "1350 from start", "3650 from end"])
      expect(row(exported(src(900).replace("900 from start to jamb", at)).json, "d")).toEqual({
        ...point,
        on: { wall: "p", at },
      });
  });
});

suite("every direction, end, kind and unit", () => {
  const ends: [string, [number, number], [number, number]][] = [
    ["right", [1000, 2000], [7000, 2000]],
    ["left", [7000, 2000], [1000, 2000]],
    ["down", [1000, 2000], [1000, 8000]],
    ["up", [1000, 8000], [1000, 2000]],
  ];
  const kinds = ["door", "door sliding", "window", "window casement", "opening"];
  it.each(ends)("a wall drawn %s", (_, a, b) => {
    const along = a[0] === b[0] ? 1 : 0;
    const sign = Math.sign(b[along]! - a[along]!);
    // Walls across both ends, so that `face` has a face to read.
    const cross = (p: [number, number], id: string) => {
      const q = [...p];
      q[1 - along] = p[1 - along]! + 3000;
      return `wall id=${id} exterior thickness 300 { (${p}) (${q}) }`;
    };
    const walls = `wall id=p exterior thickness 200 { (${a}) (${b}) }\n${cross(a, "s")}\n${cross(b, "e")}`;
    let n = 0;
    for (const kind of kinds)
      for (const mark of ["start", "end", "face start", "face end"])
        for (const gap of ["800", "80cm", "0.8m", "(g + 200)"]) {
          const src = plan(`let g=600\n${walls}\n${kind} id=d on p at ${gap} from ${mark} to jamb width 900`);
          const { json } = exported(src);
          expect(row(json, "d").on).toEqual({ wall: "p", at: `800 from ${mark} to jamb` });
          const again = back(json);
          expect(compile(again).svg).toBe(compile(src).svg);
          expect(lint(again).map((d) => d.code)).toEqual(lint(src).map((d) => d.code));
          const origin = mark.endsWith("start") ? a[along]! : b[along]!;
          const inward = mark.endsWith("start") ? sign : -sign;
          const jamb = origin + inward * (800 + (mark.startsWith("face") ? 150 : 0));
          const wide = stands(back(widened(json, "d", 1300), 1), "d");
          expect(wide[along]! - (inward * 1300) / 2).toBe(jamb);
          expect(wide[1 - along]).toBe(a[1 - along]);
          n++;
        }
    expect(n).toBe(80);
  });
});

suite("a measure from another opening", () => {
  it("is written beside its anchor, and follows it", () => {
    for (const mark of ["end", "start"]) {
      const src = plan(
        `${WALL}\nwindow id=sky on p at 2000 width 1200\nwindow id=w on p at 200 from sky.${mark} to jamb width 800`,
      );
      const { json } = exported(src);
      // The anchor writes no measure of its own: its `on` is the position as written (RM9.995).
      expect(row(json, "sky").on).toEqual({ wall: "p", at: "2000" });
      expect(row(json, "w").on).toEqual({ wall: "p", at: `200 from sky.${mark} to jamb` });
      expect(stands(back(json), "w")[0]).toBe(mark === "end" ? 3200 : 800);
      expect(stands(back(widened(json, "w", 400), 1), "w")[0]).toBe(mark === "end" ? 3000 : 1000);
      expect(stands(back(widened(json, "sky", 1000), 1), "w")[0]).toBe(mark === "end" ? 3100 : 900);
    }
  });

  // Before RM9.995 the anchor went as its point, which the first wall of two on one line took over,
  // and the measure went as a point with it. Written `on p`, the anchor stays, and so does the measure.
  it("keeps the measure where its anchor's point alone would come back on another wall", () => {
    const other = "wall id=x exterior thickness 200 { (0,0) (1800,0) }";
    const cuts = "window id=sky on p at 900 width 800\nwindow id=w on p at 900 from sky.end to jamb width 800";
    for (const lost of [true, false]) {
      const body = lost ? `${other}\n${WALL}\n${cuts}` : `${WALL}\n${other}\n${cuts}`;
      for (const placed of [false, true]) {
        const src = plan(placed ? `component c() {\n${body}\n}\nplace c() as i at (0,0)` : body);
        const { json } = exported(src);
        const rows = (placed ? json.components![0]!.body : json).openings;
        expect(rows[0]!.on).toEqual({ wall: "p", at: "900" });
        expect(rows[1]!.on).toEqual({ wall: "p", at: "900 from sky.end to jamb" });
        expect(rows[1]!.wall).toBe("exterior");
        const row = planToJson(src).dropped?.find((d) => d.clause === "opening host");
        expect(row?.ids).toBeUndefined();
        const hosts = (s: string) =>
          resolveAll(parse(s).plan!).ir.elements.flatMap((e) => (e.kind === "window" ? [e.host?.wallId] : []));
        expect(hosts(back(json))).toEqual(hosts(src));
        expect(planToJson(back(json)).json!.openings.map((o) => o.x)).toEqual([900, 2600]);
      }
    }
  });

  it("keeps an anchor that itself measures on the wall, where its point would be rehosted", () => {
    const other = "wall id=x exterior thickness 200 { (0,0) (1800,0) }";
    const src = plan(
      `${other}\n${WALL}\nwindow id=sky on p at 500 from start to jamb width 800\nwindow id=w on p at 900 from sky.end to jamb width 800`,
    );
    const { json, dropped } = exported(src);
    expect(json.openings.map((o) => o.on?.at)).toEqual(["500 from start to jamb", "900 from sky.end to jamb"]);
    expect(dropped).toEqual([]);
    // Widened, both still cut the wall they were measured on.
    const { walls } = resolveAll(parse(back(widened(json, "sky", 900), 1)).plan!).ir;
    expect(walls.map((w) => w.openings.map((o) => o.ownerId))).toEqual([[], ["sky", "w"]]);
  });
});

suite("names `on` cannot use alone", () => {
  // `on exterior` picked the only exterior wall; its id is the other wall's category word.
  it("keeps the point where the id is also another wall's category", () => {
    const src = plan(
      `wall id=partition exterior thickness 200 { (0,0) (5000,0) }\nwall id=q partition thickness 100 { (2500,0) (2500,3000) }\ndoor id=d on exterior at 900 from start to jamb width 900`,
    );
    const { json } = exported(src);
    expect(row(json, "d").on).toBeUndefined();
    expect(stands(back(json), "d")).toEqual([1350, 0, 900]);
  });

  it("does the same in a component whose statement derives walls of that category", () => {
    const src = plan(
      `component c() {\nroom id=a at (0,0) size 3000x3000\nroom id=b right-of a size 3000x3000\nwalls from rooms exterior 200 partition 100\nwall id=partition mine thickness 200 { (0,5000) (5000,5000) }\ndoor id=d on mine at 900 from start to jamb width 900\n}\nplace c() as i at (0,0)`,
    );
    const { json } = exported(src);
    expect(json.components![0]!.body.openings[0]!.on).toBeUndefined();
    expect(stands(back(json), "i.d")).toEqual([1350, 5000, 900]);
  });

  it("keeps the point where an instance's wall reads as a room's edge", () => {
    const src = plan(
      `component c() {\nwall id=top exterior thickness 200 { (0,0) (5000,0) }\n}\nplace c() as i at (0,0)\nroom id=i at (0,0) size 5000x3000\ndoor id=d on exterior at 900 from start to jamb width 900`,
    );
    const { json } = exported(src);
    expect(row(json, "d").on).toBeUndefined();
    expect(stands(back(json), "d")).toEqual([1350, 0, 900]);
  });

  it("repeats no id over 80 characters in the rows a loop makes", () => {
    for (const length of [80, 81]) {
      const id = "p".repeat(length);
      const loop = "for i in 0..40 { window on exterior at i*1000+300 from start to jamb width 600 }";
      const { json } = exported(plan(`wall id=${id} exterior thickness 200 { (0,0) (50000,0) }\n${loop}`));
      expect(json.openings).toHaveLength(40);
      expect(json.openings.every((o) => o.on?.wall === (length === 80 ? id : undefined))).toBe(true);
      back(json);
    }
  });

  it("keeps the point on a demolished wall, whose opening a new wall outside takes over", () => {
    const wall = (id: string, status: string) =>
      `wall id=${id} exterior thickness 200 status ${status} { (0,0) (5000,0) }`;
    const cuts =
      "door id=d on exterior at 900 from start to jamb width 900\nwindow id=w on exterior at 400 from d.end to jamb width 800";
    for (const status of ["demolish", "existing"])
      for (const frame of ["", " rotate 90", " mirror x"]) {
        const src = plan(
          `component c() {\n${wall("p", status)}\n${cuts}\n}\nplace c() as i at (0,0)${frame}\nplace n() as o at (0,0)${frame}\ncomponent n() {\n${wall("q", "new")}\n}`,
        );
        const { json, dropped } = exported(src);
        const rows = json.components!.find((c) => c.name === "c")!.body.openings;
        const named = status === "existing";
        expect(rows.map((o) => o.on?.wall)).toEqual(named ? ["p", "p"] : [undefined, undefined]);
        expect(rows.map((o) => [o.x, o.wall])).toEqual([
          [1350, "exterior"],
          [2600, "exterior"],
        ]);
        // A measure on a demolished wall goes as its point, and the report says so (RM9.995).
        expect(dropped).toEqual(named ? [] : ["opening on"]);
        // `back` compiles what it reads: naming `p` there was E_OPENING_ON_DEMOLISHED_WALL.
        const again = back(json);
        expect(compile(again).svg).toBe(compile(src).svg);
        const hosts = (s: string) =>
          resolveAll(parse(s).plan!).ir.elements.flatMap((e) =>
            e.kind === "door" || e.kind === "window" ? [e.host?.wallId] : [],
          );
        expect(hosts(src)).toEqual(named ? ["i.p", "i.p"] : ["o.q", "o.q"]);
        expect(hosts(again)).toEqual(hosts(src));
      }
  });

  it("writes the id where the source wrote the category", () => {
    const { json } = exported(plan(`${WALL}\ndoor id=d on exterior at 900 from start to jamb width 900`));
    expect(row(json, "d").on?.wall).toBe("p");
    back(json);
  });
});

suite("placed components and storeys", () => {
  const body = `${WALL}\nwall id=s exterior thickness 200 { (0,0) (0,3000) }\ndoor id=d on p at 900 from face start to jamb width w\nwindow id=w1 on p at 500 from d.end to jamb width 600`;
  const turned = ["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"];
  it.each(turned)("carries the measure in the body of a `place`%s", (frame) => {
    const src = (w: number) =>
      plan(`component c(w) {\n${body}\n}\nplace c(900) as i at (10000,10000)${frame}`).replace("c(900)", `c(${w})`);
    const { json } = exported(src(900));
    const rows = json.components![0]!.body.openings;
    expect(rows.map((o) => o.on?.at)).toEqual(["900 from face start to jamb", "500 from d.end to jamb"]);
    // The flattened rows hold plan coordinates, as an instance's always do.
    expect(json.openings.every((o) => o.on === undefined && o.instance === "i")).toBe(true);
    expect(compile(back(json)).svg).toBe(compile(src(900)).svg);
    rows[0]!.width = 1200;
    expect(compile(back(json, 1)).svg).toBe(compile(src(1200)).svg);
  });

  it("keeps a room relation measured from an opening on a wall the component derives", () => {
    const inner =
      "room id=a at (0,0) size 4000x3000\nwalls from rooms exterior 200 partition 100\nwindow id=sky at (1000,0) width 800\nwindow id=w on a.top at 400 from sky.end to jamb width 600";
    const relation = { edge: "a.top", at: "400 from sky.end to jamb" };
    expect(row(exported(plan(inner)).json, "w").relation).toEqual(relation);
    const { json } = exported(plan(`component c() {\n${inner}\n}\nplace c() as i at (0,0) rotate 90`));
    const rows = json.components![0]!.body.openings;
    expect(rows[1]!.relation).toEqual(relation);
    rows[1]!.width = 1000;
    // The flattened row is made again from the body: 1400 + 400 is the near jamb, 500 the half width.
    expect(planToJson(back(json, 1)).json!.components![0]!.body.openings[1]!.x).toBe(2300);
  });

  it("names a wall of an instance from the root", () => {
    const src = plan(
      `component c() {\n${WALL}\n}\nplace c() as i at (1000,1000) mirror x\ndoor id=d on i.p at 900 from start to jamb width 900`,
    );
    const { json } = exported(src);
    expect(row(json, "d").on).toEqual({ wall: "i.p", at: "900 from start to jamb" });
    const again = back(json);
    expect(compile(again).svg).toBe(compile(src).svg);
    const wide = back(widened(json, "d", 1100), 1);
    expect(compile(wide).svg).toBe(compile(src.replace("width 900", "width 1100")).svg);
  });

  it("writes each storey's own", () => {
    const src = plan(
      `level 0 {\n${WALL}\ndoor id=d on p at 900 from start to jamb width 900\n}\nlevel 1 {\n${WALL}\ndoor id=d on p at 700 from end to jamb width 900\n}`,
    );
    const { pages } = planToJson(src);
    expect(pages!.map((p) => row(p.json, "d").on?.at)).toEqual(["900 from start to jamb", "700 from end to jamb"]);
    for (const p of pages!) back(p.json);
  });
});

suite("reading the document", () => {
  const codes = (json: unknown) => planFromJson(json).diagnostics.map((d) => d.message.match(/JSON (\S+):/)?.[1]);
  const { json } = exported(plan(`${WALL}\ndoor id=d on p at 900 from start to jamb width 900`));
  const edit = (o: Partial<OpeningJson>) => ({ ...json, openings: [{ ...json.openings[0]!, ...o }] });

  it("says nothing of what the export writes, and still names a field nothing reads", () => {
    expect(codes(json)).toEqual([]);
    expect(codes(edit({ wall: "partition" }))).toEqual(["/openings/0/wall"]);
    expect(codes(edit({ y: undefined }))).toEqual(["/openings/0/wall", "/openings/0/x"]);
    // Any `on` travels beside the point it came to (RM9.995): one that agrees says nothing, and one that
    // does not is named once, with both ways out.
    expect(codes(edit({ on: { wall: "p", at: "1350" } }))).toEqual([]);
    expect(codes(edit({ on: { wall: "p", at: "2000" } }))).toEqual(["/openings/0/x"]);
  });

  it("follows the point again once `on` is taken out", () => {
    const { on: _, ...point } = json.openings[0]!;
    expect(stands(back({ ...json, openings: [{ ...point, x: 3000 }] }), "d")).toEqual([3000, 0, 900]);
  });
});
