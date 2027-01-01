/**
 * `clear <W>x<D>` (RM9.87, ADR 0039): a room written by its tape-measured clear size.
 *
 * The form is input only. Every equivalence below compares a `clear` plan with the plan its
 * author would have worked out by hand, the same text with `size <W>x<H>` in its place, padded
 * so the two sources are the same length and every UTF-16 span agrees; then the SVG, `describe()`,
 * `lint()` and `compile().diagnostics` must be the same bytes.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, format, impact, lint } from "../src/index.js";
import { rename } from "../src/lsp.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import type { RRoom } from "../src/ir.js";
import { clearInputOf } from "../src/room-clear.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { resolveAll } from "../src/resolve-full.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { NULL_WORLD } from "../src/world.js";

const plan = (body: string): string => `plan "t" {\n${body}\n}\n`;

/** Everything a consumer reads of a plan, every storey. */
function surface(src: string): string {
  const out = compile(src, { noCache: true });
  const pages = out.pages ? out.pages.map((p) => p.svg) : [out.svg];
  // `depends` reads the statements themselves. One thing in it differs by design: a room written
  // `clear` follows the wall thicknesses it is measured to, so its row's `params` names them (its
  // own test is below); everything else, the keep-implied facts included, is the same.
  const facts = describePlan(src, { facts: ["depends"] });
  const depends = facts.depends && {
    ...facts.depends,
    elements: facts.depends.elements.map((e) => (e.kind === "room" ? { ...e, params: [] } : e)),
  };
  return JSON.stringify([pages, out.diagnostics, describePlan(src), { ...facts, depends }, lint(src)]);
}

const codes = (src: string): string[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code ?? "?");
const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

/** A room of the described plan, by id. */
function room(src: string, id: string): { width_mm?: number; area_m2: number; net_area_m2?: number; bbox: unknown } {
  const d = describePlan(src) as unknown as { rooms: Array<{ id: string }> };
  return d.rooms.find((r) => r.id === id) as never;
}

/** Every resolved room of the plan, every storey. */
function resolvedRooms(src: string): RRoom[] {
  clearResolveCache();
  const res = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD);
  const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir!];
  return irs.flatMap((ir) => ir.elements.filter((e): e is RRoom => e.kind === "room"));
}

/** The resolved size of each room, by id. */
function sizes(src: string): Record<string, string> {
  return Object.fromEntries(resolvedRooms(src).map((r) => [r.id, `${r.size.w}x${r.size.h}@${r.at.x},${r.at.y}`]));
}

/** `clear` rows and the `size` text each stands for: same length, so every span agrees. */
function pair(body: string, swaps: Array<[string, string]>): [string, string] {
  let sized = body;
  for (const [clear, size] of swaps) {
    expect(body).toContain(clear);
    expect(size.length).toBeLessThanOrEqual(clear.length);
    sized = sized.replace(clear, size.replace("size ", `size ${" ".repeat(clear.length - size.length)}`));
  }
  expect(sized.length).toBe(body.length);
  return [plan(body), plan(sized)];
}

suite("clear <W>x<D>: card RM9.65's worked example", () => {
  const WALLS = "  walls from rooms exterior 200 partition 100";

  it("the 4300 split: clear 4150 and 3550 give back centrelines 4300 and 3700, depth 4000", () => {
    const [clear, sized] = pair(
      `  room id=l at (0,0) clear 4150x3800 label "Living" uses living\n` +
        `  room id=r right-of l align top clear 3550x3800 label "Bedroom" uses bedroom\n${WALLS}`,
      [
        ["clear 4150x3800", "size 4300x4000"],
        ["clear 3550x3800", "size 3700x4000"],
      ],
    );
    expect(sizes(clear)).toEqual({ l: "4300x4000@0,0", r: "3700x4000@4300,0" });
    expect(errors(clear)).toEqual([]);
    expect(surface(clear)).toBe(surface(sized));
    // The compiler's own net area is the tape's: 4.15 x 3.8 and 3.55 x 3.8.
    expect(room(clear, "l").net_area_m2).toBe(15.77);
    expect(room(clear, "r").net_area_m2).toBe(13.49);
    expect(room(clear, "l").area_m2).toBe(17.2);
  });

  it("the even split: clear 3850 twice gives back 4000 and 4000", () => {
    const [clear, sized] = pair(
      `  room id=l at (0,0) clear 3850x3800\n  room id=r right-of l clear 3850x3800\n${WALLS}`,
      [
        ["clear 3850x3800", "size 4000x4000"],
        ["clear 3850x3800", "size 4000x4000"],
      ],
    );
    expect(sizes(clear)).toEqual({ l: "4000x4000@0,0", r: "4000x4000@4000,0" });
    expect(surface(clear)).toBe(surface(sized));
    expect(room(clear, "l").net_area_m2).toBe(14.63);
  });

  it("cweiske's room (discussion #2060): a taped 3 x 2 m room is 6 m² net", () => {
    const src = plan(`  room id=a at (0,0) clear 3m x 2m\n  walls from rooms exterior 240 partition 100`);
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: "3240x2240@0,0" });
    expect(room(src, "a").net_area_m2).toBe(6);
  });

  it("a measured overall width that disagrees comes back as W_KEEP_VIOLATED with the residual", () => {
    const body =
      `  room id=l at (0,0) clear 4150x3800\n  room id=r right-of l clear 3550x3800\n${WALLS}\n` +
      `  keep fixed r.right at 8050`;
    const [clear, sized] = pair(body, [
      ["clear 4150x3800", "size 4300x4000"],
      ["clear 3550x3800", "size 3700x4000"],
    ]);
    const keep = compile(clear, { noCache: true }).diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
    expect(keep).toHaveLength(1);
    expect(keep[0]!.message).toContain("it is at x 8000, 50 mm left of that");
    expect(JSON.stringify(keep[0]!.hints)).toContain("residual -50 mm");
    // Nothing was reconciled: the rooms stand where their clear sizes put them.
    expect(sizes(clear)).toEqual({ l: "4300x4000@0,0", r: "3700x4000@4300,0" });
    expect(surface(clear)).toBe(surface(sized));
  });
});

suite("clear <W>x<D>: which wall each edge takes", () => {
  it("a pair's own thickness is read for the edge a placement names, on both rooms", () => {
    const [clear, sized] = pair(
      `  room id=a at (0,0) clear 3000x3000\n  room id=b below a clear 3000x2000\n` +
        `  walls from rooms exterior 200 partition 100 { between b and a thickness 150 }`,
      [
        ["clear 3000x3000", "size 3200x3175"],
        ["clear 3000x2000", "size 3200x2175"],
      ],
    );
    expect(errors(clear)).toEqual([]);
    expect(surface(clear)).toBe(surface(sized));
  });

  it("a 2 x 2 grid needs `faces` on the two edges no placement names, and then matches `size`", () => {
    const grid = (b: string, d: string): string =>
      `  room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000${b}\n` +
      `  room id=c below a clear 3000x3000\n  room id=d right-of c clear 3000x3000${d}\n` +
      `  walls from rooms exterior 200 partition 100`;
    // Without them b and d each take an exterior wall on the edge they share: 50 mm too deep.
    const bare = errors(plan(grid("", "")));
    expect(bare.map((d) => d.code)).toEqual(["E_ROOMS_OVERLAP"]);
    expect(JSON.stringify(bare[0]!.hints)).toContain("faces <edge> partition");
    const [clear, sized] = pair(grid(" faces bottom partition", " faces top partition"), [
      ["clear 3000x3000", "size 3150x3150"],
      ["clear 3000x3000 faces bottom partition", "size 3150x3150"],
      ["clear 3000x3000", "size 3150x3150"],
      ["clear 3000x3000 faces top partition", "size 3150x3150"],
    ]);
    expect(errors(clear)).toEqual([]);
    expect(surface(clear)).toBe(surface(sized));
  });

  it.each([
    ["all four placement words", "left-of", "right", "left"],
    ["", "right-of", "left", "right"],
    ["", "above", "bottom", "top"],
    ["", "below", "top", "bottom"],
  ])("%s: `%s` makes this room's %s edge and the other room's %s edge partitions", (_n, dir, own, named) => {
    const src = plan(
      `  room id=a at (20000,20000) clear 3000x3000\n  room id=b ${dir} a clear 3000x3000\n` +
        `  walls from rooms exterior 300 partition 100`,
    );
    expect(errors(src)).toEqual([]);
    const rooms = resolvedRooms(src);
    const a = clearInputOf(rooms.find((r) => r.id === "a")!)!;
    const b = clearInputOf(rooms.find((r) => r.id === "b")!)!;
    expect(b.edges[own as "left"]).toMatchObject({ as: "partition", thickness: 100 });
    expect(a.edges[named as "left"]).toMatchObject({ as: "partition", thickness: 100 });
    const exterior = (e: typeof a) => Object.values(e.edges).filter((x) => x.as === "exterior").length;
    expect([exterior(a), exterior(b)]).toEqual([3, 3]);
    // Each is 3000 clear + 150 + 50 along the shared axis, 3000 + 300 across it.
    const along = dir === "left-of" || dir === "right-of" ? "w" : "h";
    for (const r of rooms) expect([r.size[along], r.size[along === "w" ? "h" : "w"]]).toEqual([3200, 3300]);
  });

  it("the edge classes are read off the statements, never iterated: one resolve, bounded steps", () => {
    const n = 400;
    const rows = [`  room id=r0 at (0,0) clear 3000x3000`];
    for (let i = 1; i < n; i++) rows.push(`  room id=r${i} right-of r${i - 1} clear 3000x3000`);
    const src = plan(`${rows.join("\n")}\n  walls from rooms exterior 200 partition 100`);
    const sized = src.replaceAll("clear 3000x3000", "size  3100x3200");
    const steps = (s: string): number => {
      clearResolveCache();
      const { plan: ast } = parse(s, BUILTIN_REGISTRY);
      return evaluationSteps(resolveAll(ast!, BUILTIN_REGISTRY, NULL_WORLD));
    };
    // Every inner edge is named by a placement (the room's own, or its neighbour's): no `faces`.
    expect(errors(src)).toEqual([]);
    const all = sizes(src);
    expect([all.r0, all.r1, all[`r${n - 1}`]]).toEqual([
      "3150x3200@0,0",
      "3100x3200@3150,0",
      `3150x3200@${3150 + 3100 * (n - 2)},0`,
    ]);
    // The form's own work is the difference in steps from the same row written with `size`.
    const extra = steps(src) - steps(sized);
    expect(extra).toBeGreaterThan(0);
    expect(extra).toBeLessThan(MAX_EVAL_STEPS / 10);
  }, 30_000);
});

suite("clear <W>x<D>: an assumption the derived walls do not bear out", () => {
  const WALLS = "  walls from rooms exterior 200 partition 100";
  const one = (src: string) => {
    const e = errors(src);
    expect(e.map((d) => d.code)).toEqual(["E_ROOM_CLEAR_EDGE"]);
    return e[0]!;
  };
  const text = (src: string, span: { start: number; end: number }): string => src.slice(span.start, span.end);

  it("an edge taken as a partition that carries the exterior wall: named, with the clause to write", () => {
    const src = plan(
      `  room id=a at (0,0) clear 3000x3000 faces top partition\n  walls from rooms exterior 200 partition 100`,
    );
    const d = one(src);
    expect(d.message).toBe(
      'Room "a" has its clear size measured to a partition of 100 mm on its top edge, but the walls are 200 mm there. Nothing was moved',
    );
    expect(text(src, d.span!)).toBe("faces top partition");
    expect(d.hints).toEqual([
      "Write `faces top exterior`: the room's centreline size then changes by 50 mm, so a room placed beside it with `at` moves by as much.",
    ]);
    // Nothing moved: the room is the size its (wrong) assumption gave.
    expect(sizes(src)).toEqual({ a: "3200x3150@0,0" });
    // Doing what the hint says clears it.
    expect(errors(src.replace("faces top partition", "faces top exterior"))).toEqual([]);
    expect(errors(src.replace(" faces top partition", ""))).toEqual([]);
  });

  it("an edge taken as exterior that is shared: the hint's clause clears it", () => {
    const body = (faces: string, at = 3200): string =>
      `  room id=a at (0,0) clear 3000x3000${faces}\n  room id=b at (${at},0) clear 3000x3000 faces left partition\n` +
      `  walls from rooms exterior 200 partition 100`;
    const src = plan(body(""));
    const d = one(src);
    expect(d.message).toContain(
      "measured to the exterior wall of 200 mm on its right edge, but the walls are 100 mm there",
    );
    expect(text(src, d.span!)).toBe("3000x3000");
    expect(d.hints).toEqual([
      "Write `faces right partition`: the room's centreline size then changes by 50 mm, so a room placed beside it with `at` moves by as much.",
    ]);
    // As the hint says: the clause alone leaves the 50 mm the room shrank by, and moving b closes it.
    expect(errors(plan(body(" faces right partition"))).map((x) => x.code)).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(plan(body(" faces right partition", 3150)))).toEqual([]);
  });

  it("an edge that meets two walls is refused with no `faces` to offer", () => {
    const d = one(
      plan(
        `  room id=a at (0,0) clear 3000x6000\n  room id=b right-of a align top clear 3000x2900\n` +
          `  walls from rooms exterior 200 partition 100`,
      ),
    );
    expect(d.message).toContain("but the walls are 100 and 200 mm there. Nothing was moved");
    // Splitting the room would leave a wall between the halves, so the one way out is `size`.
    expect(d.hints).toEqual(["Write the room's centreline `size`: the clear size plus half of each wall."]);
  });

  it("only the thickness is held to the wall: a class that differs at one thickness is no error", () => {
    // Two rooms that touch by their coordinates, no placement naming the shared edge: each took
    // it as exterior, a partition stands there, and both are 300 mm.
    const src = plan(
      `  room id=a at (0,0) clear 3000x3000
  room id=b at (3300,0) clear 3000x3000
` + `  walls from rooms exterior 300 partition 300`,
    );
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: "3300x3300@0,0", b: "3300x3300@3300,0" });
    // An authored wall of the statement's thickness over part of an edge: one thickness still.
    const part = plan(
      `  room id=a at (0,0) clear 3000x3000
  wall id=w exterior thickness 200 { (0,0) (1600,0) }
${WALLS}`,
    );
    expect(errors(part)).toEqual([]);
    expect(errors(part.replace("thickness 200 {", "thickness 250 {")).map((d) => d.code)).toEqual([
      "E_ROOM_CLEAR_EDGE",
    ]);
  });

  it("an edge two rooms are placed against takes the thickness their pair clauses agree on", () => {
    const body = (tc: number): string =>
      `  room id=a at (0,0) clear 6000x3000
  room id=b below a clear 2950x3000 faces right partition
` +
      `  room id=c below a align right clear 2950x3000 faces left partition
` +
      `  walls from rooms exterior 200 partition 100 { between a and b thickness 150
    between a and c thickness ${tc} }`;
    const src = plan(body(150));
    expect(errors(src)).toEqual([]);
    const a = clearInputOf(resolvedRooms(src).find((r) => r.id === "a")!)!;
    expect(a.edges.bottom).toMatchObject({ as: "partition", thickness: 150 });
    // 6000 + 100 + 100 wide; 3000 + 100 + 75 deep.
    expect(sizes(src).a).toBe("6200x3175@0,0");
    // Where they disagree the edge meets two thicknesses, and no placement is offered: every
    // room here is placed already.
    const e = errors(plan(body(120)));
    expect(e.map((d) => [d.code, d.message.includes('Room "a"')])).toContainEqual(["E_ROOM_CLEAR_EDGE", true]);
    for (const d of e) expect(JSON.stringify(d.hints)).not.toMatch(/place |right-of|left-of|below|above/);
  });

  it("`faces` is offered only where the clause would take the thickness that stands there", () => {
    // The wall between a and b is the pair's 150 mm; `faces right partition` would take 100.
    const body = (a: string, b: string): string =>
      `  room id=a at (0,0) ${a}\n  room id=b at ${b}\n` +
      `  walls from rooms exterior 200 partition 100 { between a and b thickness 150 }`;
    const e = errors(plan(body("clear 3000x3000", "(3200,0) clear 3000x3000 faces left partition")));
    expect(e.map((d) => d.code)).toEqual(["E_ROOM_CLEAR_EDGE", "E_ROOM_CLEAR_EDGE"]);
    for (const d of e)
      expect(d.hints).toEqual(["Write the room's centreline `size`: the clear size plus half of each wall."]);
    // Doing as the hint says, room by room: 3000 + 100 + 75 wide, 3000 + 100 + 100 deep.
    expect(errors(plan(body("size 3175x3200", "(3175,0) size 3175x3200")))).toEqual([]);
  });

  it("a pair's thickness on an edge only `faces` names is not read: `size` is the way out", () => {
    const src = plan(
      `  room id=a at (0,0) clear 3000x3000 faces right partition\n` +
        `  room id=b at (3150,0) clear 3000x3000 faces left partition\n` +
        `  walls from rooms exterior 200 partition 100 { between a and b thickness 150 }`,
    );
    const e = errors(src);
    expect(e.map((d) => d.code)).toEqual(["E_ROOM_CLEAR_EDGE", "E_ROOM_CLEAR_EDGE"]);
    expect(e[1]!.message).toContain(
      "measured to a partition of 100 mm on its left edge, but the walls are 150 mm there",
    );
    expect(e[1]!.hints).toEqual(["Write the room's centreline `size`: the clear size plus half of each wall."]);
    // Placed against a, b reads the pair, and then a's edge is named too.
    const fixed = plan(
      `  room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000\n` +
        `  walls from rooms exterior 200 partition 100 { between a and b thickness 150 }`,
    );
    expect(errors(fixed)).toEqual([]);
    expect(sizes(fixed)).toEqual({ a: "3175x3200@0,0", b: "3175x3200@3175,0" });
  });

  it("an authored wall on a derived line is compared, never read", () => {
    const src = (t: number): string =>
      plan(
        `  room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000\n` +
          `  wall id=w partition thickness ${t} { (3150,0) (3150,3200) }\n  walls from rooms exterior 200 partition 100`,
      );
    expect(errors(src(100))).toEqual([]);
    const e = errors(src(250));
    expect(e.map((d) => d.code)).toEqual(["E_ROOM_CLEAR_EDGE", "E_ROOM_CLEAR_EDGE"]);
    expect(e[0]!.message).toContain("but the walls are 250 mm there");
    expect(e[0]!.hints).toEqual(["Write the room's centreline `size`: the clear size plus half of each wall."]);
    expect(sizes(src(250))).toEqual(sizes(src(100)));
  });

  it("a room an opening or a void cuts is still checked edge by edge", () => {
    const src = plan(
      `  room id=a at (0,0) clear 4000x3000\n  room id=b right-of a clear 3000x3000\n` +
        `  walls from rooms exterior 200 partition 100 { open between a and b width 900 }\n` +
        `  door on a.left at center width 900\n  window on b.right width 1200`,
    );
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: "4150x3200@0,0", b: "3150x3200@4150,0" });
  });
});

suite("clear <W>x<D>: where the form does not apply", () => {
  const WALLS = "  walls from rooms exterior 200 partition 100";
  const only = (src: string, code: string) => {
    const e = errors(src).filter((d) => d.code === code);
    expect(e).toHaveLength(1);
    return e[0]!;
  };

  it.each([
    [
      "a polygon room",
      `  room id=a polygon (0,0) (3000,0) (3000,2000) (0,2000) clear 3000x2000\n${WALLS}`,
      "3000x2000",
    ],
    ["a circle room", `  room id=a circle at (0,0) radius 2000 clear 3000x2000`, "3000x2000"],
    ["`size` and `clear` on one room", `  room id=a at (0,0) size 3200x2200 clear 3000x2000\n${WALLS}`, "3000x2000"],
    [
      "`faces` without `clear`",
      `  room id=a at (0,0) size 3200x2200 faces left exterior\n${WALLS}`,
      "faces left exterior",
    ],
    [
      "an edge named twice",
      `  room id=a at (0,0) clear 3000x2000 faces left exterior faces left partition\n${WALLS}`,
      "faces left partition",
    ],
    ["no `walls from rooms`", `  room id=a at (0,0) clear 3000x2000`, "3000x2000"],
    [
      "hand-written walls only",
      `  room id=a at (0,0) clear 3000x2000\n  wall exterior thickness 200 { (0,0) (3000,0) (3000,2000) (0,2000) close }`,
      "3000x2000",
    ],
    [
      "a room `except` leaves out",
      `  room id=a at (0,0) clear 3000x2000\n  room id=b right-of a size 3000x2000\n${WALLS} { except a }`,
      "3000x2000",
    ],
  ])("%s is E_ROOM_CLEAR, spanned on the clause", (_n, body, at) => {
    const src = plan(body);
    const d = only(src, "E_ROOM_CLEAR");
    expect(src.slice(d.span!.start, d.span!.end)).toBe(at);
    expect(d.hints!.length).toBeGreaterThan(0);
  });

  it("a refused `clear` still draws the room: from `size` where it has one, else as written", () => {
    expect(sizes(plan(`  room id=a at (0,0) size 3200x2200 clear 3000x2000\n${WALLS}`))).toEqual({
      a: "3200x2200@0,0",
    });
    expect(sizes(plan(`  room id=a at (0,0) clear 3000x2000`))).toEqual({ a: "3000x2000@0,0" });
  });

  it("a clear size of zero or less is E_ROOM_SIZE, and one in metres is said out loud", () => {
    expect(codes(plan(`  room id=a at (0,0) clear 0x2000\n${WALLS}`))).toContain("E_ROOM_SIZE");
    const metres = compile(plan(`  room id=a at (0,0) clear 4x3\n${WALLS}`), { noCache: true }).diagnostics;
    const m = metres.find((d) => d.code === "W_LENGTH_IN_METRES")!;
    expect(m.message).toBe('Room "a" clear 4 x 3 is read as 4 mm x 3 mm: lengths are millimetres');
    expect(m.hints).toEqual(["If you meant metres, write `clear 4000x3000`."]);
  });

  // 200 + 500/2 + 100/2 = 500 and 2500 + 500/2 + 500/2 = 3000.
  const coarse =
    "  room id=a at (0,0) clear 200x2500\n  room id=b right-of a size 3000x3000\n" +
    "  walls from rooms exterior 500 partition 100";

  it("snaps only after adding the two half walls (RM9.711)", () => {
    const src = plan(`  grid 500\n${coarse}`);
    expect(codes(src)).toEqual([]);
    expect(room(src, "a")).toMatchObject({ bbox: { w: 500, h: 3000 }, area_m2: 1.5, net_area_m2: 0.5 });
  });

  it.each([0, 90, 180, 270])("keeps the coarse-grid centreline at %i degrees and its reflection", (angle) => {
    for (const mirror of ["", " mirror x"]) {
      const frame = `place unit() as u at (32000000,-32000000) rotate ${angle}${mirror}`;
      const [clear, sized] = pair(`  grid 500\n  component unit() {\n${coarse}\n  }\n  ${frame}`, [
        ["clear 200x2500", "size 500x3000"],
      ]);
      expect(errors(clear), frame).toEqual([]);
      expect(surface(clear), frame).toBe(surface(sized));
    }
  });

  it("rejects a nonpositive tape or a centreline still snapped to zero (RM9.711)", () => {
    const src = (w: number) =>
      plan(`  grid 500\n  room id=a at (0,0) clear ${w} x 2900\n  walls from rooms exterior 100 partition 100`);
    for (const w of [0, -1, 149.9]) expect(errors(src(w)).map((d) => d.code)).toEqual(["E_ROOM_SIZE"]);
    expect(errors(src(150))).toEqual([]);
    expect(room(src(150), "a").bbox).toEqual({ x: 0, y: 0, w: 500, h: 3000 });
  });

  it("a centreline size the grid moves is said out loud", () => {
    // 3000 + 150/2 + 100/2 = 3125, which `grid 50` moves to 3150.
    const d = compile(
      plan(
        `  grid 50\n  room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000\n  walls from rooms exterior 150 partition 100`,
      ),
      { noCache: true },
    ).diagnostics;
    expect(d.filter((x) => x.code === "W_GRID_SNAPPED").map((x) => x.message)).toEqual([
      'Room "a" centreline size 3125 x 3150 was snapped to 3150 x 3150 by `grid 50`',
      'Room "b" centreline size 3125 x 3150 was snapped to 3150 x 3150 by `grid 50`',
    ]);
  });

  it("a derived centreline past the modelling range is E_OUT_OF_RANGE, never drawn", () => {
    // 33554300 is inside the range as a centreline size; as a clear size the two half walls take
    // the room's own far edge to 33554500, past 2^25.
    const src = plan(`  room id=a at (0,0) clear 33554300x3000\n${WALLS}`);
    const out = errors(src).filter((d) => d.code === "E_OUT_OF_RANGE");
    expect(out.map((d) => d.message.slice(0, 44))).toContain('The geometry of room "a" reaches 33554500 mm');
    expect(errors(src.replace("clear 33554300x3000", "size 33554300x3000"))).toEqual([]);
  });

  it("the thicknesses are read in the statement's own environment, silently", () => {
    const src = plan(
      `  let t = 200\n  room id=a at (0,0) clear 3000x2000\n  let t2 = t / 2\n  walls from rooms exterior t partition t2`,
    );
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: "3200x2200@0,0" });
    // A thickness the statement refuses is reported once, by the statement.
    const bad = codes(plan(`  room id=a at (0,0) clear 3000x2000\n  walls from rooms exterior 0 partition 100`));
    expect(bad.filter((c) => c === "E_WALL_THICKNESS")).toHaveLength(1);
    expect(bad).not.toContain("E_ROOM_CLEAR");
  });

  it("a thickness that reads a room datum is not known in time: refused by name, never read as 0", () => {
    const src = plan(`  room id=a at (0,0) clear 3000x3000\n  walls from rooms exterior a.left + 200 partition 100`);
    const e = errors(src).filter((d) => d.code === "E_ROOM_CLEAR");
    expect(e).toHaveLength(1);
    expect(e[0]!.message).toBe(
      'Room "a" cannot be written by its clear size here: the exterior thickness of `walls from rooms` for its left edge is not known before the rooms are placed',
    );
    expect(src.slice(e[0]!.span!.start, e[0]!.span!.end)).toBe("3000x3000");
    expect(codes(src)).not.toContain("E_ROOM_CLEAR_EDGE");
  });

  it("a thickness whose name is unknown is the statement's one error, not one more a room", () => {
    const src = plan(
      `  room id=a at (0,0) clear 3000x3000\n  room id=b right-of a clear 3000x3000\n` +
        `  walls from rooms exterior tt partition 100`,
    );
    expect(errors(src).map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
  });

  it("after `units ft` a bare clear size gets the hint a bare `size` gets", () => {
    const hint = (word: string): unknown =>
      compile(`plan "t" {\n  units ft\n  room id=a at (0,0) ${word} 12x10\n${WALLS}\n}\n`, {
        noCache: true,
      }).diagnostics.find((d) => d.code === "W_LENGTH_IN_METRES")?.hints;
    expect(hint("clear")).toEqual(["If you meant feet, write `clear 12ftx10ft`."]);
    expect(hint("size")).toEqual(["If you meant feet, write `size 12ftx10ft`."]);
  });

  it("a clear room follows the thicknesses it is measured to: depends and impact say so", () => {
    const src = (t: number): string =>
      plan(`  let t = ${t}\n  room id=a at (0,0) clear 3000x3000\n  walls from rooms exterior t partition 100`);
    const facts = describePlan(src(200), { facts: ["depends"] });
    expect(facts.depends!.elements.find((e) => e.id === "a")!.params).toEqual(["t"]);
    const row = impact(src(200), src(300)).changed.find((c) => c.id === "a");
    // By way of the wall the thickness is written for (RM9.932).
    expect(row?.why?.map((w) => [w.via, w.name])).toEqual([
      ["on", "the exterior wall derived from the rooms"],
      ["param", "t"],
    ]);
    // The same room written `size` reads no wall.
    const sized = describePlan(src(200).replace("clear 3000x3000", "size 3200x3200"), { facts: ["depends"] });
    expect(sized.depends!.elements.find((e) => e.id === "a")!.params).toEqual([]);
  });

  it("`size` and then a call of a component named `clear` on one line is still the call", () => {
    const src = plan(
      `  component clear(w) { column at (5000,5000) size w x w }\n` +
        `  room id=a at (0,0) size 4000x3000 clear(200)\n` +
        `  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }`,
    );
    expect(errors(src)).toEqual([]);
    expect(parse(src, BUILTIN_REGISTRY).plan!.body.map((s) => s.kind)).toEqual(["room", "instance", "wall"]);
  });

  it("`clear` on the line below its room: the parse error says where the clause goes", () => {
    const d = errors(plan(`  room id=a at (0,0)\n    clear 3000x3000\n${WALLS}`))[0]!;
    expect(d.code).toBe("E_PARSE");
    expect(d.message).toContain("write `clear <W>x<D>` on the room's own line");
    // A call on that line is the old message.
    const call = errors(plan(`  room id=a at (0,0)\n  clear(2000)`))[0]!;
    expect(call.message).toBe('Room "a" has no `size <W>x<H>`: expected "size" but found "clear"');
  });

  it.each([
    ["a size with units", "clear 3m x 2m", "3200x2200@0,0"],
    ["a size with spaces", "clear 3000 x 3000", "3200x3200@0,0"],
    ["a size that reads a name", "clear w x 3000", "3200x3200@0,0"],
  ])("after `floor boards`, %s is the room's clear size", (_n, clear, size) => {
    const src = plan(`  let w = 3000\n  room id=a at (0,0) floor boards ${clear}\n${WALLS}`);
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: size });
  });

  it("after `floor boards` the two words are the room's clauses, never a board width", () => {
    const src = plan(`  room id=a at (0,0) floor boards clear 3000x3000 faces top exterior\n${WALLS}`);
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toEqual({ a: "3200x3200@0,0" });
  });

  it("a row of rooms with a pair clause each costs steps in proportion to the row", () => {
    const row = (n: number, word: string): string => {
      const rooms = Array.from(
        { length: n },
        (_, i) => `  room id=r${i} ${i ? `right-of r${i - 1}` : "at (0,0)"} ${word}`,
      );
      const pairs = Array.from({ length: n - 1 }, (_, i) => `    between r${i} and r${i + 1} thickness 150`);
      return plan(`${rooms.join("\n")}\n  walls from rooms exterior 200 partition 100 {\n${pairs.join("\n")}\n  }`);
    };
    const steps = (s: string): number => {
      clearResolveCache();
      return evaluationSteps(resolveAll(parse(s, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD));
    };
    const own = (n: number): number => steps(row(n, "clear 3000x3000")) - steps(row(n, "size  3150x3200"));
    // Four times the rooms and clauses: the form's own work grows with them, not with their product.
    const small = own(100);
    expect(small).toBeGreaterThan(0);
    expect(own(400)).toBeLessThan(small * 6);
    expect(errors(row(400, "clear 3000x3000"))).toEqual([]);
    // Past the element budget the plan is refused by that budget, never by the step meter.
    expect(codes(row(1100, "clear 3000x3000"))).not.toContain("E_STEP_LIMIT");
  }, 30_000);
});

suite("clear <W>x<D>: frames, storeys and the printed form", () => {
  const UNIT = (how: string): string =>
    `  component unit() {\n    room id=a at (0,0) ${how}\n    room id=b right-of a ${how}\n` +
    `    walls from rooms exterior 200 partition 100\n  }`;
  const PLACED =
    `  level 0 "G" {\n    place unit() as w at (0,0)\n    place unit() as e at (20000,0) rotate 90\n` +
    `    place unit() as s at (0,20000) mirror x\n    place unit() as n at (20000,20000) mirror y\n  }\n` +
    `  level 1 "F" {\n    room id=u at (0,0) clear 6100x3000\n    walls from rooms exterior 200 partition 100\n  }`;

  it("in a placed component (plain, rotated, mirrored) and on a second storey it matches `size`", () => {
    const clear = plan(`${UNIT("clear 3000x3000")}\n${PLACED}`);
    const sized = plan(`${UNIT("size  3150x3200")}\n${PLACED.replace("clear 6100x3000", "size  6300x3200")}`);
    expect(clear.length).toBe(sized.length);
    expect(errors(clear)).toEqual([]);
    expect(surface(clear)).toBe(surface(sized));
  });

  it("each group reads its own `walls from rooms`: a component's thicknesses are not the plan's", () => {
    const src = plan(
      `  component thick() {\n    room id=a at (0,0) clear 3000x3000\n    walls from rooms exterior 400 partition 100\n  }\n` +
        `  place thick() as t at (10000,0)\n  room id=r at (0,0) clear 3000x3000\n  walls from rooms exterior 200 partition 100`,
    );
    expect(errors(src)).toEqual([]);
    expect(sizes(src)).toMatchObject({ r: "3200x3200@0,0", "t.a": "3400x3400@10000,0" });
  });

  it("`format` prints the clause back, and the printed plan is the same plan", () => {
    const src = plan(
      `  room id=a at (0,0) label "A" faces bottom exterior clear 3000x3000 uses living\n` +
        `  room id=b right-of a clear (1500 + 1500) x 3000\n  walls from rooms exterior 200 partition 100`,
    );
    const printed = format(src);
    expect(printed).toContain('room id=a at (0, 0) clear 3000x3000 faces bottom exterior label "A" uses living');
    // As `size` prints it: the brackets round a sum are kept (RM9.594).
    expect(printed).toContain("room id=b right-of a clear (1500 + 1500) x 3000");
    expect(format(printed)).toBe(printed);
    expect(sizes(printed)).toEqual(sizes(src));
    expect(errors(src)).toEqual([]);
  });

  it("the parse-stage node is not written to: resolving twice gives the same rooms", () => {
    const src = plan(`  room id=a at (0,0) clear 3000x3000\n  walls from rooms exterior 200 partition 100`);
    // One tree, serialised before and after it is resolved twice.
    const ast = parse(src, BUILTIN_REGISTRY).plan!;
    const before = JSON.stringify(ast);
    const rooms = (): string[] => {
      clearResolveCache();
      const ir = resolveAll(ast, BUILTIN_REGISTRY, NULL_WORLD).ir!;
      return ir.elements.flatMap((e) => (e.kind === "room" ? [`${e.size.w}x${e.size.h}`] : []));
    };
    expect(rooms()).toEqual(["3200x3200"]);
    expect(rooms()).toEqual(["3200x3200"]);
    expect(JSON.stringify(ast)).toBe(before);
    expect(before).toContain('"clear"');
    expect(before).not.toContain('"size"');
  });

  it("a name read in a clear size is seen by rename, as one read in a `size` is", () => {
    const src = plan(
      `  let w = 3000\n  room id=a at (0,0) clear w x w + 500\n  walls from rooms exterior 200 partition 100`,
    );
    // The binding and its two reads.
    expect(rename(src, src.indexOf("w ="), "wide")).toHaveLength(3);
    const facts = describePlan(src, { facts: ["depends"] });
    expect(facts.depends!.elements.find((e) => e.id === "a")!.params).toEqual(["w"]);
  });

  it("`faces` stays a `dim` word and a name beside a room that uses it as a clause", () => {
    const src = plan(
      `  let faces = 600\n  room id=a at (0,0) clear 3000x3000 faces left exterior\n` +
        `  walls from rooms exterior 200 partition 100\n  dim faces (0,0)->(3200,0) offset faces\n  dim clear (0,3200)->(3200,3200) offset -600`,
    );
    expect(errors(src)).toEqual([]);
    const ast = parse(src, BUILTIN_REGISTRY).plan!;
    expect(ast.body.map((s) => s.kind)).toEqual(["let", "room", "walls", "dim", "dim"]);
  });
});
