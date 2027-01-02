/**
 * RM9.952: the texts five hints print for the plans of `docs/plans/ai-first-language/paste-sweep.md` are pasted
 * back where they point, in every turn and mirror. Each clears its own finding and brings no other, and where the
 * plan cannot show what was meant the hint offers nothing to paste and says why.
 */
import { describe, expect, it } from "vitest";
import { compile, type Diagnostic, lint } from "../src/index.js";
import { applyLetOverride } from "../src/impact.js";
import { makeVirtualWorld, NULL_WORLD } from "../src/world.js";
import { inventory } from "../scripts/paste-sweep.js";

type Turn = (x: number, y: number) => [number, number];
/** The eight turns and mirrors of the page; a minus sign is moved back onto the page by `S`. */
const S = 9000;
const TURNS: Turn[] = [
  (x, y) => [x, y],
  (x, y) => [S - x, y],
  (x, y) => [x, S - y],
  (x, y) => [S - x, S - y],
  (x, y) => [y, x],
  (x, y) => [S - y, x],
  (x, y) => [y, S - x],
  (x, y) => [S - y, S - x],
];
const at = (t: Turn, x: number, y: number) => `(${t(x, y).join(",")})`;
const ring = (t: Turn, ...pts: [number, number][]) => pts.map(([x, y]) => at(t, x, y)).join(" ");
function box(t: Turn, x: number, y: number, w: number, h: number): string {
  const [a, b] = [t(x, y), t(x + w, y + h)];
  return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
}
const all = (source: string): Diagnostic[] => [...compile(source).diagnostics, ...lint(source)];
const found = (source: string, code: string): Diagnostic => {
  const d = all(source).filter((x) => x.code === code);
  expect(d, `${code} in\n${source}`).toHaveLength(1);
  return d[0]!;
};
/** Every text the plan's `code` findings print, pasted alone, with what it did. */
const pasted = (source: string, code: string) => {
  const r = inventory({ file: "t.arch", slip: "-", source }, NULL_WORLD, all(source));
  return { rows: r.rows.filter((x) => x.code === code), left: r.unpasted.filter((x) => x.code === code) };
};
const clean = (source: string, code: string, least = 1) => {
  const { rows, left } = pasted(source, code);
  expect(rows.length).toBeGreaterThanOrEqual(least);
  expect(left).toEqual([]);
  expect(rows.filter((r) => r.outcome !== "cleared").map((r) => [r.text, r.outcome, r.gained])).toEqual([]);
  return rows;
};
const quotedIn = (d: Diagnostic): string => /`(wall partition [^`]+)`/.exec(d.hints![0]!)![1]!;

describe("W_BOUNDARY_NO_WALL: a partition is quoted through a door that stands on no wall", () => {
  const plan = (t: Turn, inner: string) => `plan "Gap" {
  wall id=shell exterior thickness 200 { ${ring(t, [0, 0], [8000, 0], [8000, 4000], [0, 4000])} close }
  room id=a ${box(t, 0, 0, 4000, 4000)} label "客厅" uses living
  room id=b ${box(t, 4000, 0, 4000, 4000)} label "" uses office
  door at ${at(t, 2000, 0)} width 900 wall shell
  window at ${at(t, 6000, 0)} width 1200 wall shell
  window at ${at(t, 1000, 4000)} width 1200 wall shell
  ${inner}
}`;
  it.each(TURNS.map((t, i) => [i, t] as const))("in turn %i", (_, t) => {
    for (const y of [1200, 2000, 2700]) {
      const source = plan(t, `door at ${at(t, 4000, y)} width 900`);
      clean(source, "W_BOUNDARY_NO_WALL");
      const ends = quotedIn(found(source, "W_BOUNDARY_NO_WALL")).match(/\(.*\)/)![0];
      expect([at(t, 4000, 0), at(t, 4000, 4000)].every((p) => ends.includes(p))).toBe(true);
    }
  });
  it("runs through two such openings, and stops at a wall standing on the run", () => {
    const t = TURNS[0]!;
    const two = plan(t, "door at (4000,1000) width 800\n  opening at (4000,2900) width 800");
    expect(quotedIn(found(two, "W_BOUNDARY_NO_WALL"))).toContain("{ (4000,0) (4000,4000) }");
    clean(two, "W_BOUNDARY_NO_WALL");
  });
  it.each(TURNS.map((t, i) => [i, t] as const).filter(([i]) => i % 2 === 0))(
    "quotes none through a door that would not stand clean, turn %i",
    (_, t) => {
      const door = (y: number, more = "") => plan(t, `door at ${at(t, 4000, y)} width 900${more}`);
      const cross = (y: number) => `wall partition thickness 100 { ${at(t, 3000, y)} ${at(t, 5000, y)} }`;
      for (const [source, why] of [
        [door(2000, " wall shell"), "is written for another wall (`shell`)"],
        [door(500), "less than 100 mm from one"],
        [door(3500), "less than 100 mm from one"],
        // The far gap is 3900 - (2940 + 50) = 910 mm.
        [door(2000, `\n  ${cross(2940)}`), "open in more than one place"],
        [door(2700, `\n  ${cross(3000)}`), "less than 100 mm from one"],
        [
          plan(t, `door at ${at(t, 4000, 1000)} width 900\n  door at ${at(t, 4000, 1950)} width 900`),
          "less than 100 mm apart",
        ],
      ] as const) {
        expect(found(source, "W_BOUNDARY_NO_WALL").hints![0]).toContain(why);
        expect(pasted(source, "W_BOUNDARY_NO_WALL").rows).toEqual([]);
      }
      clean(door(650), "W_BOUNDARY_NO_WALL");
    },
  );
  it("stops short of a wall that meets the line where no second stretch is open", () => {
    const meets = (y: number) =>
      plan(TURNS[0]!, `door at (4000,${y}) width 900\n  wall partition thickness 100 { (3000,3300) (5000,3300) }`);
    expect(found(meets(2760), "W_BOUNDARY_NO_WALL").hints![0]).toContain("less than 100 mm from one");
    clean(meets(2700), "W_BOUNDARY_NO_WALL");
  });
  it("extends the very wall the door is written for", () => {
    for (const t of [TURNS[0]!, TURNS[6]!]) {
      const source = (wall: string) =>
        plan(
          t,
          `wall id=p partition thickness 100 { ${at(t, 4000, 3000)} ${at(t, 4000, 4000)} }\n  door at ${at(t, 4000, 2000)} width 900 wall ${wall}`,
        );
      const d = found(source("p"), "W_BOUNDARY_NO_WALL");
      const [from, to] = [at(t, 4000, 3000), at(t, 4000, 0)];
      expect(d.hints![0]).toContain(
        `Extend wall \`p\` to close the gap: move its first point from \`${from}\` to \`${to}\`.`,
      );
      expect(all(source("p").replace(from, to))).toEqual([]);
      expect(found(source("shell"), "W_BOUNDARY_NO_WALL").hints![0]).toContain("is written for another wall (`shell`)");
    }
  });
  it("quotes one for a placed component's door at a point, which a wall outside it carries, and none for one that names its wall", () => {
    const [id, rooms] = [TURNS[0]!, plan(TURNS[0]!, "").split("\n").slice(1, -1).join("\n")];
    for (const turn of ["", " rotate 270 mirror y"]) {
      const placed = (inner: string) => `plan "Placed" {
  component unit() {
${rooms}
  ${inner}
  }
  place unit() as u at (9000,9000)${turn}
}`;
      const alone = plan(id, `component leaf() { door at (0,0) width 900 }\n  place leaf() as u at (4000,2000)${turn}`);
      // Written at a point and naming no wall, the door is hosted by the plan's wall once it is drawn (ADR 0016 §3).
      for (const source of [placed("door at (4000,2000) width 900"), alone]) clean(source, "W_BOUNDARY_NO_WALL");
      // One that names a wall stands only in its component's.
      for (const source of [
        placed("door at (4000,2000) width 900 wall p"),
        alone.replace("(0,0) width 900", "(0,0) width 900 wall p"),
      ]) {
        expect(found(source, "W_BOUNDARY_NO_WALL").hints![0], source).toContain(
          "a door on its line is in the component placed as `u`, and names its wall or its place on one",
        );
        expect(pasted(source, "W_BOUNDARY_NO_WALL").rows).toEqual([]);
      }
      // The component's own wall carries it, and a wall outside closes a boundary with no such door.
      const own = placed(
        "wall id=p partition thickness 100 { (4000,3000) (4000,4000) }\n  door at (4000,2000) width 900",
      );
      expect(found(own, "W_BOUNDARY_NO_WALL").hints![0]).toContain(
        "Extend wall `u.p` to close the gap: move its first point by 3000 mm, in the component placed as `u`.",
      );
      expect(all(own.replace("(4000,3000)", "(4000,0)"))).toEqual([]);
      clean(placed(""), "W_BOUNDARY_NO_WALL");
    }
    const outside = `plan "Out" {\n  component unit() {\n${rooms}\n  }\n  place unit() as u at (0,0)\n  door at (4000,2000) width 900\n}`;
    clean(outside, "W_BOUNDARY_NO_WALL");
  });
  it("extends a wall that ends at the far jamb through the door", () => {
    const source = plan(
      TURNS[0]!,
      "door at (4000,2000) width 900\n  wall id=p partition thickness 100 { (4000,4000) (4000,2450) }",
    );
    expect(found(source, "W_BOUNDARY_NO_WALL").hints![0]).toContain(
      "Extend wall `p` to close the gap: move its last point from `(4000,2450)` to `(4000,0)`.",
    );
    expect(all(source.replace("(4000,2450)", "(4000,0)"))).toEqual([]);
  });
  it("quotes no first wall that would leave a door off it, and says so", () => {
    const bare = (doors: string) => `plan "Bare" {
  room id=a at (0,0) size 4000x4000 label "A" uses living
  room id=b at (4000,0) size 4000x4000 label "B" uses office
  ${doors}
}`;
    const off = bare("door at (4000,2000) width 900\n  window at (2000,0) width 1200");
    expect(found(off, "W_BOUNDARY_NO_WALL").hints![0]).toContain("It has none yet");
    expect(pasted(off, "W_BOUNDARY_NO_WALL").rows).toEqual([]);
    expect(quotedIn(found(bare("door at (4000,2000) width 900"), "W_BOUNDARY_NO_WALL"))).toContain("(4000,4000)");
  });
  it("still suggests a door in a new partition drawn between end-wall centrelines", () => {
    const source = plan(TURNS[0]!, "");
    const gap = found(source, "W_BOUNDARY_NO_WALL");
    expect(gap.message).toContain("have no wall between them: they meet along 3800 mm");
    expect(quotedIn(gap)).toContain("{ (4000,0) (4000,4000) }");
    expect(gap.hints![0]).toContain("and put a `door` in it if the two rooms should connect.");
    clean(source, "W_BOUNDARY_NO_WALL");
  });
  it("leaves the quote alone where every door on the run stands on a wall", () => {
    const t = TURNS[0]!;
    const source = plan(
      t,
      "wall id=p partition thickness 100 { (4000,2000) (4000,4000) }\n  door on p at 1000 width 900",
    );
    expect(found(source, "W_BOUNDARY_NO_WALL").hints![0]).toContain("from `(4000,2000)` to `(4000,0)`. Put a `door`");
  });
});

describe("W_ROOM_MISSING_DEFINING: a WC for an accessible room has its side wall", () => {
  const plan = (t: Turn, w: number, h: number, label: string, use = "basin") => `plan "WC" {
  wall id=s exterior thickness 200 { ${ring(t, [0, 0], [w, 0], [w, h], [0, h])} close }
  room id=r ${box(t, 0, 0, w, h)} label "${label}" uses wc
  furniture ${use} in r anchor center size 500x400
  door at ${at(t, w / 2, h)} width 900 wall s swing out
}`;
  const CODE = "W_ROOM_MISSING_DEFINING";
  it.each(TURNS.map((t, i) => [i, t] as const))("in turn %i", (_, t) => {
    for (const [w, h] of [
      [3000, 3000],
      [2400, 3600],
      [4200, 2400],
    ] as const)
      for (const label of ["Accessible WC", "Wheelchair toilet"]) {
        const { rows } = pasted(plan(t, w, h, label), CODE);
        expect(rows.length).toBeGreaterThan(0);
        for (const r of rows) {
          expect(r.text).toContain("furniture wc");
          expect(r.gained).toEqual([]);
          expect(r.outcome).toBe("cleared");
        }
      }
  });
  it("in an L, and a room with its corner cut", () => {
    for (const t of TURNS)
      for (const pts of [
        [
          [0, 0],
          [4000, 0],
          [4000, 2200],
          [2200, 2200],
          [2200, 4000],
          [0, 4000],
        ],
        [
          [0, 0],
          [3600, 0],
          [3600, 2400],
          [2400, 3600],
          [0, 3600],
        ],
      ] as [number, number][][]) {
        const source = `plan "Ring" {
  wall id=s exterior thickness 200 { ${ring(t, ...pts)} close }
  room id=r polygon ${ring(t, ...pts)} label "Accessible WC" uses wc
  furniture basin at ${box(t, 100, 1500, 400, 500).slice(3)} in r
  door at ${at(t, 1100, pts.at(-1)![1])} width 900 wall s swing out
}`;
        const { rows } = pasted(source, CODE);
        expect(rows.length, source).toBeGreaterThan(0);
        expect(rows.filter((r) => r.outcome !== "cleared" || r.gained.length).map((r) => [r.text, r.gained])).toEqual(
          [],
        );
      }
  });
  it("quotes what it did for a WC that is not accessible", () => {
    const source = plan(TURNS[0]!, 3000, 3000, "WC");
    expect(found(source, CODE).hints![0]).toContain("`furniture wc in r anchor top flush size 400x700`");
  });
  it("quotes nothing where no place has the side wall, and says so", () => {
    // Fittings fill the corners: the only clear wall left is the middle of each side.
    const fill = [
      [100, 100],
      [3100, 100],
      [100, 3100],
      [3100, 3100],
    ]
      .map(([x, y]) => `furniture counter at (${x},${y}) size 1000x1000 in r`)
      .join("\n  ");
    const source = `plan "Full" {
  wall id=s exterior thickness 200 { (0,0) (4200,0) (4200,4200) (0,4200) close }
  room id=r at (0,0) size 4200x4200 label "Accessible WC" uses wc
  ${fill}
  furniture basin at (1850,1900) size 500x400 in r
  door at (2100,4200) width 900 wall s swing out
}`;
    const hint = found(source, CODE).hints![0]!;
    expect(hint).toContain("within 500 mm of a side wall, as an accessible WC needs");
    expect(pasted(source, CODE).rows).toEqual([]);
  });
});

describe("E_UNKNOWN_REF: a name is offered only where it can be the one that was meant", () => {
  const plan = (id: string, ref: string, more = "") => `plan "Gone" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=${id} at (0,0) size 9000x4000 label "Living" uses storage
  ${more}
  door on w at 2000 width 900
  furniture table at (${ref}.cx,1500) size 800x800
}`;
  const hint = (source: string) => found(source, "E_UNKNOWN_REF").hints?.[0];
  it("offers nothing for a room that is gone", () => {
    for (const [id, ref] of [
      ["r_living", "r_dining"],
      ["r_bed1", "r_bed2"],
      ["r_bed1", "r_bed12"],
      ["bath", "bath2"],
      ["r_bed", "r_bed2"],
      ["bed_1", "bed_2"],
      ["a", "b"],
    ] as const) {
      const source = plan(id, ref);
      expect(hint(source)).toBe(
        `"${ref}" may have been deleted or renamed: "${id}" is like it in spelling but may be another element, so none is offered. Write it back, or name what took its place`,
      );
      expect(pasted(source, "E_UNKNOWN_REF").rows).toEqual([]);
    }
  });
  it("still offers a slip of the pen, which pastes clean", () => {
    for (const [id, ref] of [
      ["r_living", "r_livng"],
      ["r_living", "z_living"],
      ["r_bed2", "r_bd2"],
      ["hall", "Hall"],
      ["b", "bb"],
      ["hall1", "hall"],
      ["bath2", "bath_2"],
    ] as const) {
      const source = plan(id, ref);
      expect(hint(source)).toBe(`did you mean "${id}.cx"?`);
      clean(source, "E_UNKNOWN_REF");
    }
  });
  it("passes over a numbered neighbour for the room that was renamed", () => {
    const source = plan("r_bed1", "r_bed2").replace("size 9000x4000 label", "size 4000x4000 label");
    const two = source.replace(
      "  door on w",
      '  room id=z_bed2 at (4000,0) size 5000x4000 label "B" uses storage\n  door on w',
    );
    expect(hint(two)).toBe('did you mean "z_bed2.cx"?');
  });
  it("names two that are as near as each other, and offers neither", () => {
    const two = plan("halls", "hall", 'room id=halla at (20000,0) size 3000x3000 label "B" uses storage');
    expect(hint(two)).toContain('"halls" and "halla" are as near to it as each other, so none is offered');
  });
  it("offers none of several numbered rooms for the name without a number", () => {
    const two = plan("hall1", "hall", 'room id=hall12 at (20000,0) size 3000x3000 label "B" uses storage');
    expect(hint(two)).toContain('"hall1" and "hall12" are as near to it as each other, so none is offered');
  });
  it("offers no room whose line cannot be read, and says why", () => {
    for (const [room, why] of [
      ["circle at (3000,1500) radius 1400", "is a circle room"],
      ["polygon (0,0) (4000,0) (3000,3000) (0,3000)", "is a polygon room"],
      ["right-of nowhere size 3000x3000", "could not be placed"],
    ] as const) {
      const source = `plan "Shape" {
  room id=r_living ${room} label "Living" uses storage
  furniture table at (r_livng.cx,1500) size 800x800
}`;
      const d = all(source).filter((x) => x.code === "E_UNKNOWN_REF");
      expect(d).toHaveLength(1);
      expect(d[0]!.hints![0]).toContain(`"r_living" is like it in spelling but ${why}`);
      expect(pasted(source, "E_UNKNOWN_REF").rows).toEqual([]);
      for (const what of ["wall partition thickness 100", "door"]) {
        const between = `plan "Shape" {
  room id=r_living ${room} label "Living" uses storage
  room id=b at (20000,0) size 3000x3000
  ${what} between b and r_livng${what === "door" ? " at center width 900" : ""}
}`;
        expect(all(between).find((x) => x.code === "E_UNKNOWN_REF")!.hints![0]).toContain(
          `"r_living" is like it in spelling but ${why}`,
        );
      }
    }
    const ell = `plan "L" {
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) close }
  room id=r_living polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) label "L" uses storage
  door on w at 2000 width 900
  furniture table at (r_livng.left + 1000, 1500) size 800x800
}`;
    expect(hint(ell)).toBe('did you mean "r_living.left"?');
    clean(ell, "E_UNKNOWN_REF");
  });
  it("offers a wall or a door no room its own clause names", () => {
    const rooms = `room id=r_hall at (0,0) size 3000x3000
  room id=r_bath at (3000,0) size 3000x3000
  room id=r_far at (20000,0) size 3000x3000`;
    for (const [line, kept] of [
      ["wall partition thickness 100 between r_hall and r_hal", "r_hall"],
      ["wall partition thickness 100 between r_hal and r_hall", "r_hall"],
      ["wall partition thickness 100 around [r_hall r_hal]", "r_hall"],
      ["door between r_hall and r_hal at center width 900", "r_hall"],
      ["door between r_hal and r_hall at center width 900", "r_hall"],
      ["wall partition thickness 100 between r_hall and r_farr", "r_far"],
      ["door between r_hall and r_farr at center width 900", "r_far"],
      ["wall partition thickness 100 around [r_hall r_farr]", "r_far"],
    ] as const) {
      const source = `plan "Own" {\n  ${rooms}\n  ${line}\n}`;
      const d = all(source).filter((x) => x.code === "E_UNKNOWN_REF");
      expect(d, line).toHaveLength(1);
      expect(d[0]!.hints![0], line).toContain(`"${kept}" is like it in spelling but`);
      expect(pasted(source, "E_UNKNOWN_REF").rows, line).toEqual([]);
    }
    expect(
      JSON.stringify(all(`plan "Own" {\n  ${rooms}\n  wall partition thickness 100 between r_hall and r_bth\n}`)),
    ).toContain('did you mean \\"r_bath\\"?');
  });
  it("reads a component turned or mirrored, a module, feet and negative places the same way", () => {
    const body = (ref: string) => `room id=r_living at (0,0) size 12ftx10ft label "L" uses storage
    furniture table at (${ref}.cx, 5ft) size 800x800`;
    for (const turn of ["", " rotate 90", " rotate 180", " mirror x", " rotate 270 mirror y"]) {
      const source = `plan "Placed" {
  component unit() {
    ${body("r_livng")}
  }
  place unit() as a at (-9000,-8000)${turn}
}`;
      const d = all(source).filter((x) => x.code === "E_UNKNOWN_REF");
      expect(
        d.map((x) => x.hints),
        turn,
      ).toEqual([['did you mean "r_living.cx"?']]);
      const fixed = all(source.replace("r_livng", "r_living")).map((x) => x.code);
      expect(fixed.filter((c) => c === "E_UNKNOWN_REF")).toEqual([]);
    }
    const unit = `component unit() {\n  ${body("r_bed2")}\n  room id=r_bed1 at (20ft,0) size 3000x3000\n}`;
    const world = makeVirtualWorld({ "m.arch": unit });
    const ds = compile('plan "M" {\n  import "m.arch": unit\n  place unit() as a at (-9000,0)\n}', {
      world,
    }).diagnostics;
    const d = ds.find((x) => x.code === "E_UNKNOWN_REF");
    expect(d?.hints?.[0], JSON.stringify(ds.map((x) => x.message))).toContain("none is offered");
  });
  it("reads the rooms of a wall between two of them the same way", () => {
    const source = `plan "Between" {
  room id=r_bed1 at (0,0) size 3000x3000
  room id=r_hall at (3000,0) size 3000x3000
  wall partition thickness 100 between r_hall and r_bed2
}`;
    expect(hint(source)).toContain('"r_bed1" is like it in spelling');
  });
  it("offers no numbered neighbour to a clause or a layout either", () => {
    const d = all(`plan "Rel" {
  room id=r_bed1 at (0,0) size 3000x3000
  room id=x right-of r_bed2 size 3000x3000
  furniture bed in r_bed3 anchor top size 900x2000
}`);
    expect(d.map((x) => x.code)).toEqual(expect.arrayContaining(["E_LAYOUT_REF"]));
    expect(JSON.stringify(d.map((x) => [x.hints, x.fixes]))).not.toContain("did you mean");
    for (const code of ["E_LAYOUT_REF", "E_PLACE_REF"])
      expect(d.find((x) => x.code === code)!.hints![0]).toContain("so none is offered");
    const bed = (...ids: string[]) =>
      all(
        `plan "Bed" {\n${ids.map((id, i) => `  room id=${id} at (${i * 9000},0) size 3000x3000\n`).join("")}  furniture bed in hall anchor top size 900x2000\n}`,
      ).find((x) => x.code === "E_PLACE_REF")!;
    for (const ids of [
      ["hall1", "hall12"],
      ["hall12", "hall1"],
      ["hall1", "hall2"],
    ]) {
      const [a, b] = [...ids].sort();
      expect(bed(...ids).hints).toEqual([`did you mean \`${a}\` or \`${b}\`?`]);
      expect(bed(...ids).fixes).toBeUndefined();
    }
    expect(bed("hall1").hints).toEqual(["did you mean `hall1`?"]);
    expect(bed("hall1").fixes).toHaveLength(1);
    const tied = all(`plan "Rel" {
  room id=halls at (0,0) size 3000x3000
  room id=halla at (9000,0) size 3000x3000
  room id=x right-of hall size 3000x3000
}`).find((x) => x.code === "E_LAYOUT_REF")!;
    expect(tied.hints).toEqual([expect.stringContaining('"halls" and "halla" are as near to it as each other')]);
    expect(tied.fixes).toBeUndefined();
  });
  it("offers no numbered neighbour for an axis, a binding, a component or an override", () => {
    for (const line of [
      "furniture table at (axis.3, 1500) size 800x800",
      "room at (0,0) size bay3 x 3000",
      "unit3()",
    ]) {
      const source = `plan "Names" {
  axes { x [0, 4000] }
  let bay1 = 3000
  component unit1() { room at (0,0) size 3000x3000 }
  ${line}
}`;
      const ds = compile(source).diagnostics;
      expect(ds.length, line).toBeGreaterThan(0);
      expect(JSON.stringify(ds), line).not.toMatch(/did you mean/i);
    }
    const r = applyLetOverride('plan "P" {\n  let bay1 = 3000\n}', "bay3", "4000");
    expect(JSON.stringify(r)).not.toContain("Did you mean");
  });
});

describe("E_KEEP_TARGET: a keep is never offered a name it holds", () => {
  const plan = (keep: string, other = "store") => `plan "Keep" {
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,3000) }
  room id=r_bed1 at (0,0) size 3000x3000 label "A" uses storage
  room id=${other} at (3000,0) size 3000x3000 label "B" uses storage
  door on s at 1500 width 900
  door on p at 1500 width 900
  keep ${keep}
}`;
  const hint = (source: string) => found(source, "E_KEEP_TARGET").hints![0]!;
  it("offers the renamed room, and pastes clean", () => {
    for (const keep of ["equal depth r_bed1 r_bed2", "equal depth r_bed2 r_bed1"]) {
      const source = plan(keep, "z_bed2");
      expect(hint(source)).toContain("(did you mean `z_bed2`?)");
      clean(source, "E_KEEP_TARGET");
    }
    expect(hint(plan("align r_bed1.top r_bed2.top", "z_bed2"))).toContain("(did you mean `z_bed2`?)");
  });
  it("passes over a door of a like name where the keep compares rooms", () => {
    const source = plan("equal depth r_bed1 r_bed2", "z_bed2").replace("door on p", "door id=d_bed2 on p");
    expect(hint(source)).toContain("(did you mean `z_bed2`?)");
    clean(source, "E_KEEP_TARGET");
  });
  it("offers no name for one of two wrong ones, which would leave the error standing", () => {
    const source = plan("equal depth r_bed2 r_bed3", "z_bed2");
    expect(hint(source)).toContain("`r_bed3` names none either");
    expect(pasted(source, "E_KEEP_TARGET").rows).toEqual([]);
  });
  const walls = (keep: string) => `plan "Lines" {
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,3000) }
  wall id=q_hal partition thickness 100 { (3000,3000) (3000,6000) }
  wall id=across partition thickness 100 { (3000,3000) (6000,3000) }
  room id=r_living at (0,0) size 3000x6000 label "A" uses storage
  room id=b at (3000,0) size 3000x3000 label "B" uses storage
  room id=c at (3000,3000) size 3000x3000 label "C" uses storage
  door on s at 1500 width 900
  door id=d_hall on p at 1500 width 900
  door on q_hal at 1500 width 900
  keep ${keep}
}`;
  it("offers only what the keep can read there, and holds with", () => {
    for (const keep of [
      "align w_hall p",
      "offset p from w_hall 0",
      "align p acros",
      "align r_living.cx r_livng.left",
    ]) {
      const source = walls(keep);
      expect(hint(source), keep).not.toContain("did you mean");
      expect(pasted(source, "E_KEEP_TARGET").rows, keep).toEqual([]);
    }
    for (const [keep, word] of [
      ["align q_hall p", "q_hal"],
      ["offset r_living.right from r_livng.left 3000", "r_living"],
      ["min clear r_livng 2000", "r_living"],
    ] as const) {
      const source = walls(keep);
      expect(hint(source), keep).toContain(`did you mean \`${word}\`?`);
      const fixed = source.replace(/(keep .*?)\b(q_hall|r_livng)\b/, `$1${word}`);
      expect(
        all(fixed).filter((x) => x.severity === "error" || x.code!.includes("KEEP")),
        keep,
      ).toEqual([]);
    }
  });
  it("tries the name in every place the keep writes the lost one", () => {
    const wide = (keep: string) => `plan "Twice" {
  wall id=w_hall partition thickness 100 { (0,0) (4000,0) (4000,3000) (0,3000) }
  room id=x at (0,0) size 4000x3000 label "X" uses storage
  room id=r_living at (0,3000) size 4000x3000 label "L" uses storage
  keep ${keep}
}`;
    for (const [keep, lost, word] of [
      ["offset r_livng.right from r_livng.left 4000", "r_livng", "r_living"],
      ["offset w_hal segment 2 from w_hal segment 0 3000", "w_hal", "w_hall"],
    ] as const) {
      expect(hint(wide(keep)), keep).toContain(`did you mean \`${word}\`?`);
      const fixed = wide(keep.replaceAll(lost, word));
      expect(compile(fixed).diagnostics.filter((d) => d.severity === "error" || d.code!.includes("KEEP"))).toEqual([]);
    }
    for (const [keep, why] of [
      ["align x.left r_livng.left r_livng.right", "this keep does not hold with it"],
      ["offset r_livng.right from r_livng.left 4100", "this keep does not hold with it"],
    ] as const)
      expect(hint(wide(keep)), keep).toContain(why);
  });
  it("says what is wrong with the other name", () => {
    const source = walls("align q_hall old").replace(
      "  keep",
      "  wall id=old partition thickness 100 status demolish { (1000,0) (1000,3000) }\n  keep",
    );
    expect(hint(source)).toContain("`old`, which the keep names too, is marked `status demolish`");
    expect(hint(source)).not.toContain("names none either");
  });
  it("offers nothing when its own names are all there is", () => {
    for (const [keep, gone] of [
      ["equal depth r_bed1 r_bed2", "r_bed2"],
      ["equal depth r_bed1 r_bed", "r_bed"],
      ["align r_bed1.top r_bedd1.top", "r_bedd1"],
    ] as const) {
      const source = plan(keep);
      expect(hint(source)).toContain(`("${gone}" may have been deleted or renamed: "r_bed1" is like it`);
      expect(pasted(source, "E_KEEP_TARGET").rows).toEqual([]);
    }
  });
});

describe("W_OPENING_OVERLAP: both openings are located", () => {
  const plan = (t: Turn, a = "", b = "") => `plan "Overlap" {
  wall id=w exterior thickness 200 { ${ring(t, [0, 0], [9000, 0], [9000, 4000], [0, 4000])} close }
  room id=r ${box(t, 0, 0, 9000, 4000)} label "Shop" uses office
  door ${a}at ${at(t, 3000, 0)} width 1000 wall w swing in
  door ${b}at ${at(t, 4000, 0)} width 1000 wall w swing in
}`;
  it.each(TURNS.map((t, i) => [i, t] as const))("in turn %i, each place pasted over its own door", (_, t) => {
    const source = plan(t);
    const d = found(source, "W_OPENING_OVERLAP");
    expect(d.relatedSpans).toHaveLength(1);
    const { span, message } = d.relatedSpans![0]!;
    expect(message).toBe("the other door");
    expect(source.slice(span.start, span.end)).toContain(at(t, 3000, 0));
    expect(source.slice(d.span!.start, d.span!.end)).toContain(at(t, 4000, 0));
    clean(source, "W_OPENING_OVERLAP", 4);
  });
  it("locates no other door for two that one statement draws", () => {
    const source = `plan "Loop" {
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=r at (0,0) size 9000x4000 label "Shop" uses office
  for i in 0..2 { door at (3000 + i * 1000, 0) width 1000 wall w swing in }
}`;
    expect(found(source, "W_OPENING_OVERLAP").relatedSpans).toBeUndefined();
  });
  it("keeps to its own storey and component", () => {
    const body = (x: number) => `wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
    room id=r at (0,0) size 9000x4000 label "Shop" uses office
    door at (${x},0) width 1000 wall w swing in
    door at (${x + 1000},0) width 1000 wall w swing in`;
    const two = `plan "Two" {\n  level 0 {\n    ${body(3000)}\n  }\n  level 1 {\n    ${body(5000)}\n  }\n}`;
    const ds = all(two).filter((d) => d.code === "W_OPENING_OVERLAP");
    expect(ds.map((d) => two.slice(d.relatedSpans![0]!.span.start, d.relatedSpans![0]!.span.end))).toEqual([
      expect.stringContaining("(3000,0)"),
      expect.stringContaining("(5000,0)"),
    ]);
  });
});
