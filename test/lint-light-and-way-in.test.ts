/**
 * Four kinds of right plan `lint` reported (card RM9.528): a studio's bathroom, a room lit by a glazed
 * door, a room lit from the roof, and a storey reached by its stair alone. Each stands beside the
 * plan that must still be reported.
 */

import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  type Diagnostic,
  diagnosticToJson,
  explain,
  lint as lintPlan,
} from "../src/index.js";
import { suggestTopology } from "../src/suggest.js";

/** `lint()`, on a plan that compiles: a plan with an error lints to nothing, which would read as silence. */
const lint = (src: string): Diagnostic[] => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lintPlan(src);
};

const codes = (body: string): string[] => lint(`plan "P" {\n  units mm\n${body}\n}`).map((d) => d.code ?? "");
const WALLS = "walls from rooms exterior 300 partition 100";

describe("W_BATH_VIA_BEDROOM: a studio is a living space", () => {
  const flat = (uses: string): string => `
room id=st at (0,0) size 6000x5000 uses ${uses}
room id=ba right-of st size 2000x2600 uses bath
${WALLS}
door on st.bottom at 5000 from start width 900 swing into st
door between st and ba at 1900 from start width 800 swing into ba
window on st.top width 1800
furniture bathtub in ba anchor top flush`;

  it.each(["living bedroom", "bedroom living", "bedroom kitchen", "bedroom hall"])("`uses %s` is silent", (uses) => {
    expect(codes(flat(uses))).not.toContain("W_BATH_VIA_BEDROOM");
  });
  it("a studio by its label is one too", () => {
    expect(codes(flat("bedroom").replace("uses bedroom", 'label "Living / Bed"'))).not.toContain("W_BATH_VIA_BEDROOM");
  });
  it.each(["bedroom", "bedroom office", "bedroom storage"])("`uses %s` still reports", (uses) => {
    expect(codes(flat(uses))).toContain("W_BATH_VIA_BEDROOM");
  });
});

describe("a glazed door to the outside lights its room", () => {
  const room = (uses: string, door: string, edge = "bottom"): string => `
room id=liv at (0,0) size 5000x4000 uses ${uses}
${WALLS}
door on liv.${edge === "left" ? "right" : "left"} at center width 900 swing into liv
door ${door} on liv.${edge} at center width 2400`;

  it.each(["top", "right", "bottom", "left"])("on the %s edge", (edge) => {
    expect(codes(room("living", "glazed_sliding", edge))).toEqual([]);
    expect(codes(room("bedroom", "glazed_sliding", edge))).toEqual([]);
  });
  it("a solid sliding door does not", () => {
    expect(codes(room("living", "sliding"))).toContain("W_HABITABLE_NO_WINDOW");
    expect(codes(room("bedroom", "sliding"))).toContain("W_BEDROOM_NO_WINDOW");
  });
  it("a glazed door to another room does not; one to a terrace does, one to a winter garden does not", () => {
    const beside = (other: string, front: string): string => `
room id=liv at (0,0) size 5000x4000 uses living
room id=o right-of liv size 2000x4000 ${other}
${WALLS}
door on ${front} at center width 900 swing in
door glazed_sliding between liv and o at center width 1800`;
    expect(codes(beside("uses hall", "o.right"))).toContain("W_HABITABLE_NO_WINDOW");
    expect(codes(beside('label "Terrace"', "liv.left"))).not.toContain("W_HABITABLE_NO_WINDOW");
    // A winter garden has walls and a roof: with no window of its own it lets no light through.
    expect(codes(beside('label "Winter garden"', "liv.left"))).toContain("W_HABITABLE_NO_WINDOW");
  });
  it("`suggest` offers no window to a bedroom that has one", () => {
    const kinds = (door: string): string[] =>
      suggestTopology(`plan "P" {\n  units mm\n${room("bedroom", door)}\n}`).map((s) => s.code);
    expect(kinds("sliding")).toContain("W_BEDROOM_NO_WINDOW");
    expect(kinds("glazed_sliding")).not.toContain("W_BEDROOM_NO_WINDOW");
  });
});

describe("W_HABITABLE_NO_WINDOW: checking the opening in the plan", () => {
  const code = "W_HABITABLE_NO_WINDOW";
  const living = (opening: string, neighbour = "", upper = ""): string => `plan "P" {
units mm
level 0 "Ground" height 2700 {
room id=liv at (0,0) size 5000x4000 uses living label "客厅"
${neighbour ? `room id=side right-of liv size 2500x4000 ${neighbour}` : ""}
${WALLS}
${opening}
}
${upper}
}`;
  const warnings = (src: string) => lint(src).filter((d) => d.code === code);
  const slider = "door sliding on liv.bottom at center width 2400";

  it("points from the warning to the door kind, the other side and the roof above the room", () => {
    const src = living(slider);
    const ds = warnings(src);
    expect(ds).toHaveLength(1);
    const json = diagnosticToJson(src, ds[0]!);
    expect(json.fixes).toBeUndefined();
    const hint = json.hints?.[1];
    expect(hint).toBe(
      "A glass sliding door counts when it is written `door glazed_sliding` and leads outside, to a terrace, to a balcony or to a light well or courtyard; plain `sliding` is a solid panel. It does not count where another wall stands within 300 mm of it with an indoor room behind. A `roof_window` counts when it lies on one roof slope above this room and no room on a higher storey lies between. Accept the warning if a light in a flat roof lights the room.",
    );
    expect(json.fix).toBe(
      [
        "Add a `window` on an exterior wall of the room; the hint names those walls.",
        hint,
        "There is no machine fix: where a window goes on a facade is a design decision.",
        "Compare the source with `doors[].kind` (door type) and `between` (both sides) in `archlang describe plan.arch --json`.",
      ].join(" "),
    );
    const help = explain(code);
    expect(help).toContain(json.fix!);
    expect(help).toContain("onto a terrace or onto a balcony");
    expect(help).toContain("enclosed winter garden");
    expect(help).toContain("`roof_windows[].roof` and `at`");
    expect(help).toContain("one pitched roof face");
    expect(help).toContain("highest storey with a room directly under its centre");
    expect(help).toContain("Lint ignores a `roof_window` marked `status demolish`");
    expect(help).toContain("A window on a curved wall edge");
    expect(help).toContain("describe reports its `room` as null");

    expect(describePlan(src).doors).toMatchObject([{ kind: "sliding", between: ["exterior", "liv"] }]);
    const glass = living(slider.replace("door sliding", "door glazed_sliding"));
    expect(describePlan(glass).doors).toMatchObject([{ kind: "glazed_sliding", between: ["exterior", "liv"] }]);
    expect(warnings(glass)).toEqual([]);
  });

  it.each([1200, 1800])("checks a %i mm slider facing a light well across a partition", (width) => {
    const src = living(`door sliding between liv and side at center width ${width}`, 'label "Light well"');
    const solid = warnings(src);
    expect(solid).toHaveLength(1);
    expect(solid[0]?.hints?.[1]).toContain("plain `sliding` is a solid panel");
    const glass = src.replace("door sliding", "door glazed_sliding");
    expect(warnings(glass)).toEqual([]);
    expect(warnings(glass.replace("Light well", "Enclosed porch"))).toHaveLength(1);
  });

  it("still reports a plain exterior door and accepts an exterior window", () => {
    const src = living("door on liv.bottom at center width 1000 swing into liv");
    expect(warnings(src)).toHaveLength(1);
    const doors = describePlan(src).doors;
    expect(doors).toMatchObject([{ between: ["exterior", "liv"] }]);
    expect(doors[0]).not.toHaveProperty("kind");
    expect(warnings(living("window on liv.bottom width 1500"))).toEqual([]);
  });

  it.each([
    ["Terrace", 0],
    ["Balcony", 0],
    ["Hall", 1],
    ["Winter garden", 1],
  ])("follows the other id in between to the %s", (label, count) => {
    const src = living("door glazed_sliding between liv and side at center width 1800", `label "${label}"`);
    expect(warnings(src)).toHaveLength(count);
    expect(describePlan(src).doors).toMatchObject([{ kind: "glazed_sliding", between: ["liv", "side"] }]);
  });

  const roof = "roof overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500";
  const skylight = (x: number, y = 1000) => `roof_window at (${x},${y}) width 1140 length 1180`;
  it("counts a roof window on the highest floor under its centre", () => {
    const under = (window: string, upper = "") => living(`${roof}\n${window}`, "uses hall", upper);
    const src = under(skylight(2200));
    expect(warnings(src)).toEqual([]);
    expect(describePlan(src).roof_windows).toMatchObject([{ roof: "roof_1", at: { x: 2200, y: 1000 } }]);
    expect(warnings(under(skylight(5000)))).toEqual([]); // The centre is on the shared edge.
    expect(warnings(under(skylight(6200)))).toHaveLength(1);
    expect(warnings(under(`${skylight(2200)} status demolish`))).toHaveLength(1);
    const loft = `level 1 "Loft" height 2500 {
room id=loft at (0,0) size 5000x4000 uses bedroom
${WALLS}
}`;
    expect(warnings(under(skylight(2200), loft))).toMatchObject([{ level: 0 }]);
  });

  it("rejects a roof window without a slope or across the ridge before lint can run", () => {
    const errors = (src: string) =>
      compile(src)
        .diagnostics.filter((d) => d.severity === "error")
        .map((d) => d.code);
    expect(errors(living(`roof overhang 500\n${skylight(2200)}`))).toEqual(["E_ROOF_WINDOW_HOST"]);
    expect(errors(living(`${roof}\n${skylight(2200, 2000)}`))).toEqual(["E_ROOF_WINDOW_FACE"]);
  });
});

describe("W_ROOM_NOT_EQUATOR_FACING reads a glazed door as a window", () => {
  const site = (openings: string): string => `
north up
site { street south }
wall id=shell exterior thickness 300 { (0,0) (6000,0) (6000,5000) (0,5000) close }
room id=liv at (0,0) size 6000x5000 label "Living" uses living
door on liv.left at 4000 from start width 1000 swing into liv
${openings}`;
  const EAST = "window on liv.right at center width 1000";

  it("one facing the equator side is enough", () => {
    expect(codes(site(`${EAST}\ndoor glazed_sliding on liv.bottom at center width 2400`))).toEqual([]);
  });
  it("none facing it reports, and counts both", () => {
    expect(codes(site(EAST))).toEqual(["W_ROOM_NOT_EQUATOR_FACING"]);
    const [d, ...rest] = lint(
      `plan "P" {\n  units mm\n${site(`${EAST}\ndoor glazed_sliding on liv.top at center width 2400`)}\n}`,
    );
    expect(rest).toEqual([]);
    expect(d?.message).toContain('Room "Living" has 1 window(s) and 1 glazed door(s), none facing S');
  });
});

describe("a roof window lights the room its centre is over", () => {
  const attic = (windows: string): string => `
height 2700
wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
wall id=p1 partition thickness 100 { (4500,0) (4500,7000) }
room id=liv at (0,0) size 4500x7000 label "Living" uses living
room id=bed at (4500,0) size 4500x7000 label "Bedroom" uses bedroom
door on liv.left at center width 1000 swing into liv
door on p1 at 3500 width 900 swing into bed
roof overhang 500 ridge x pitch 35 eaves 2000 ceiling 1700
${windows}`;
  const over = (x: number, extra = ""): string => `roof_window at (${x},1500) width 1140 length 1180 ${extra}`;
  const dark = (windows: string): string[] =>
    codes(attic(windows))
      .filter((c) => c.endsWith("_NO_WINDOW"))
      .sort();

  it("both rooms, one, none", () => {
    expect(dark(`${over(2200)}\n${over(6800)}`)).toEqual([]);
    expect(dark(over(2200))).toEqual(["W_BEDROOM_NO_WINDOW"]);
    expect(dark(over(6800))).toEqual(["W_HABITABLE_NO_WINDOW"]);
    expect(dark("")).toEqual(["W_BEDROOM_NO_WINDOW", "W_HABITABLE_NO_WINDOW"]);
  });
  it("one a phase demolishes does not", () => {
    expect(dark(`${over(2200)}\n${over(6800, "status demolish")}`)).toEqual(["W_BEDROOM_NO_WINDOW"]);
  });
});

describe("a roof written on the storey under the loft", () => {
  /** A living room under a loft, both under the roof the LOWER storey writes. */
  const house = (h: number, loft: string, window: string): string => `plan "P" {
units mm
level 0 "G" height ${h} {
wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
room id=liv at (0,0) size 9000x7000 label "Living" uses living
door on liv.bottom at 1000 from start width 1000 swing into liv
roof overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500
${window}
}
level 1 "L" height 2500 {
wall id=shell2 exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
${loft}
}
}`;
  const LOFT = `room id=bed at (0,0) size 4500x7000 label "Bedroom" uses bedroom
room id=box at (4500,0) size 4500x7000 label "Office" uses office`;
  const over = (x: number): string => `roof_window at (${x},2200) width 1140 length 1180`;
  const dark = (src: string): string[] =>
    lint(src).flatMap((d) => (d.code?.endsWith("_NO_WINDOW") ? [`${d.level} ${d.code}`] : []));
  const offered = (src: string): string[] =>
    suggestTopology(src).flatMap((s) => (s.code.endsWith("_NO_WINDOW") ? [`${s.level} ${s.code}`] : []));

  it("its window lights the loft room under it, not the storey that writes it", () => {
    expect(dark(house(2700, LOFT, over(2200)))).toEqual(["0 W_HABITABLE_NO_WINDOW"]);
    expect(offered(house(2700, LOFT, over(2200)))).toEqual([]);
  });
  it("over another room of the loft it lights that one alone; with none, neither is lit", () => {
    const both = ["0 W_HABITABLE_NO_WINDOW", "1 W_BEDROOM_NO_WINDOW"];
    expect(dark(house(2700, LOFT, over(6800)))).toEqual(both);
    expect(dark(house(2700, LOFT, ""))).toEqual(both);
    expect(offered(house(2700, LOFT, over(6800)))).toEqual(["1 W_BEDROOM_NO_WINDOW"]);
  });
  it("where the loft has no floor under it, the room below is lit", () => {
    const half = LOFT.split("\n")[1]!;
    expect(dark(house(2700, half, over(2200)))).toEqual([]);
  });
  it("a loft whose floor is above the roof there is not lit through it", () => {
    expect(dark(house(6000, LOFT, over(2200)))).toEqual(["1 W_BEDROOM_NO_WINDOW"]);
  });
});

describe("W_ROOM_DISCONNECTED: a stair or a lift that stops on another storey is a way in", () => {
  const ground = (shaft: string): string => `
  room id=liv at (0,0) size 6000x7000 uses living
  ${WALLS}
  door on liv.bottom at 1000 from start width 900 swing into liv
  window on liv.left width 1800
  ${shaft}`;
  const other = (shaft: string): string => `
  room id=loft at (0,0) size 6000x7000 uses bedroom
  ${WALLS}
  window on loft.left width 1800
  ${shaft}`;
  const stair = (id: string, dir: string): string => `stair id=${id} at (4850,1400) size 1000x3600 dir ${dir}`;
  const VOID = "void at (4850,1400) size 1000x3600";

  it("a loft over its stair, and a cellar under it", () => {
    expect(
      codes(
        `level 0 "G" height 2800 {${ground(stair("st", "up"))}\n}\nlevel 1 "L" height 2800 {${other(`${VOID}\n${stair("st", "down")}`)}\n}`,
      ),
    ).toEqual([]);
    expect(
      codes(
        `level -1 "C" height 2800 {${other(stair("st", "up"))}\n}\nlevel 0 "G" height 2800 {${ground(`${VOID}\n${stair("st", "down")}`)}\n}`,
      ),
    ).not.toContain("W_ROOM_DISCONNECTED");
  });
  it("a lift", () => {
    const LIFT = "elevator id=el at (300,300) size 1500x1500";
    expect(
      codes(`level 0 "G" height 2800 {${ground(LIFT)}\n}\nlevel 1 "L" height 2800 {${other(LIFT)}\n}`),
    ).not.toContain("W_ROOM_DISCONNECTED");
  });
  it("no stair there, or a run no other storey draws, still reports", () => {
    const two = (up: string): string[] =>
      codes(`level 0 "G" height 2800 {${ground(stair("st", "up"))}\n}\nlevel 1 "L" height 2800 {${other(up)}\n}`);
    expect(two("")).toContain("W_ROOM_DISCONNECTED");
    expect(two(stair("another", "up"))).toContain("W_ROOM_DISCONNECTED");
    expect(codes(other(stair("st", "up")))).toContain("W_ROOM_DISCONNECTED");
  });
  it("a second room of the loft with no door of its own still reports", () => {
    const loft = `
  room id=loft at (0,0) size 6000x5500 uses bedroom
  room id=box at (0,5500) size 6000x1500 uses storage
  ${WALLS}
  window on loft.left width 1800
  ${VOID}
  ${stair("st", "down")}`;
    const ds = lint(
      `plan "P" {\n units mm\nlevel 0 "G" height 2800 {${ground(stair("st", "up"))}\n}\nlevel 1 "L" height 2800 {${loft}\n}\n}`,
    ).filter((d) => d.code === "W_ROOM_DISCONNECTED");
    expect(ds.map((d) => d.message)).toHaveLength(1);
    expect(ds[0]!.message).toContain("store");
  });
});

describe("a storey with its own door from the ground, and a room only the stair reaches", () => {
  /** A garage with its own door beside a store reached by the stair down from the hall alone. */
  const house = (toHall: string): string => `plan "P" {
units mm
level -1 "C" height 2800 {
room id=g at (0,0) size 6000x5000 uses garage
room id=st at (6000,0) size 3000x5000 uses storage
${WALLS}
door sliding on g.bottom at center width 2400
stair id=s at (7000,600) size 1000x3000 dir up
}
level 0 "G" height 2800 {
room id=liv at (0,0) size 6000x5000 uses living
room id=h at (6000,0) size 3000x5000 uses hall
${WALLS}
door on liv.bottom at 1000 from start width 900 swing into liv
${toHall}
window on liv.left width 1800
void at (7000,600) size 1000x3000
stair id=s at (7000,600) size 1000x3000 dir down
}
}`;
  const DOOR = "door between liv and h at 4300 from start width 900 swing into liv";
  const cutOff = (src: string): string[] =>
    lint(src).flatMap((d) => (/UNREACHABLE|DISCONNECTED/.test(d.code ?? "") ? [`${d.level} ${d.code}`] : []));
  const offered = (src: string): string[] =>
    suggestTopology(src).flatMap((s) => (s.code === "W_ROOM_UNREACHABLE" ? [`${s.level} ${s.roomId}`] : []));

  it("the store is reached down the stair", () => {
    expect(cutOff(house(DOOR))).toEqual([]);
    expect(offered(house(DOOR))).toEqual([]);
  });
  it("a stair from a hall nobody can enter reaches nothing", () => {
    expect(cutOff(house(""))).toEqual(["-1 W_ROOM_UNREACHABLE", "0 W_ROOM_UNREACHABLE"]);
    expect(offered(house(""))).toEqual(["-1 st", "0 h"]);
  });
});

describe("a stair hall its own storey reaches through a bedroom is no way in", () => {
  /** Front door, living room, bedroom, stair hall, bathroom: the one wet room is behind the bedroom. */
  const house = (toHall = ""): string => `plan "P" {
units mm
level 0 "G" height 2800 {
room id=liv at (0,0) size 5000x5000 uses living
room id=bed at (5000,0) size 4000x3500 uses bedroom
room id=h at (9000,0) size 3000x5000 uses hall
room id=ba at (12000,0) size 2500x5000 uses bath
${WALLS}
door on liv.left at center width 900 swing into liv
door between liv and bed at 700 from start width 900 swing into bed
door between bed and h at 700 from start width 900 swing into bed
door between h and ba at 700 from start width 800 swing into ba
${toHall}
window on liv.top width 1800
window on bed.top width 1500
stair id=s at (10800,1500) size 1000x3000 dir up
}
level 1 "U" height 2800 {
room id=up at (9000,0) size 3000x5000 uses office
${WALLS}
window on up.top width 1500
void at (10800,1500) size 1000x3000
stair id=s at (10800,1500) size 1000x3000 dir down
}
}`;
  const viaBedroom = (src: string): string[] =>
    lint(src).flatMap((d) => (d.code === "W_BATH_VIA_BEDROOM" ? [`${d.level} ${d.code}`] : []));
  const offered = (src: string): string[] =>
    suggestTopology(src).flatMap((s) => (s.code === "W_BATH_VIA_BEDROOM" ? [`${s.level} ${s.roomId}`] : []));
  const FRONT = "door on h.top at 700 from start width 900 swing into h";

  it("`lint` reports the bathroom behind the bedroom, and not once the hall has its own front door", () => {
    expect(viaBedroom(house())).toEqual(["0 W_BATH_VIA_BEDROOM"]);
    expect(viaBedroom(house(FRONT))).toEqual([]);
  });
  it("`suggest` offers that bathroom another door, and not once the hall has its own front door", () => {
    expect(offered(house())).toEqual(["0 ba"]);
    expect(offered(house(FRONT))).toEqual([]);
  });
});
