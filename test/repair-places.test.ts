/** Where `repair` may leave a piece, and what it says when it stops (RM9.987), whichever way the plan is turned. */
import { describe as suite, expect, it } from "vitest";
import { compile, lint, repair } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";

type XY = [number, number];
interface Piece {
  id: string;
  kind: string;
  size: XY;
  at?: XY;
  /** In place of `at`: `in <room> anchor <corner> …`, the corner given as the sides it touches. */
  anchor?: { room: string; sides: number[]; tail: string };
  rotate?: number;
  tail?: string;
}
/** A plan that can be drawn in eight directions: positions along a named wall stay as they are. */
interface Plan {
  shell?: { size: XY; thick: number };
  walls?: Array<{ id: string; thick: number; from: XY; to: XY }>;
  rooms?: Array<[id: string, use: string, at: XY, size: XY]>;
  openings?: Array<{ on: string; at: number; text: string; hinge?: "left" | "right"; swing?: "in" | "out" }>;
  pieces: Piece[];
}

const TURNS = [0, 1, 2, 3, 4, 5, 6, 7];
/** `turn` & 4 mirrors left to right first; then `turn` & 3 quarter turns about the origin. */
const turned = (turn: number, [x, y]: XY): XY => {
  let p: XY = [turn & 4 ? -x : x, y];
  for (let i = 0; i < (turn & 3); i++) p = [-p[1] + 0, p[0]];
  return [p[0] + 0, p[1] + 0];
};
/** A quarter-turn names the side the back is on: 0 top, 90 right, 180 bottom, 270 left. */
const facing = (turn: number, deg: number): number => ((turn & 4 ? 360 - deg : deg) + 90 * (turn & 3)) % 360;
const SIDES: Record<number, string> = { 0: "top", 90: "right", 180: "bottom", 270: "left" };
const boxOf = (turn: number, [x, y]: XY, [w, h]: XY) => {
  const [a, b] = [turned(turn, [x, y]), turned(turn, [x + w, y + h])];
  return {
    at: [Math.min(a[0], b[0]), Math.min(a[1], b[1])] as XY,
    size: [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])] as XY,
  };
};

function statement(p: Piece, turn: number): string {
  const { at, size } = boxOf(turn, p.at ?? [0, 0], p.size);
  const sides = p.anchor?.sides.map((s) => SIDES[facing(turn, s)]!) ?? [];
  const corner = sides.sort((a, b) => Number(/top|bottom/.test(b)) - Number(/top|bottom/.test(a))).join("-");
  const place = p.anchor ? `in ${p.anchor.room} anchor ${corner} ${p.anchor.tail}` : `at (${at.join(",")})`;
  const deg = facing(turn, p.rotate ?? 0);
  const turnedBy = p.anchor || deg === 0 ? "" : ` rotate ${deg}`;
  return `furniture ${p.kind} id=${p.id} ${place} size ${size.join("x")}${turnedBy}${p.tail ?? ""}`;
}

function draw(p: Plan, turn: number): string {
  const at = (q: XY) => `(${turned(turn, q).join(",")})`;
  const box = (a: XY, s: XY) => {
    const b = boxOf(turn, a, s);
    return `at (${b.at.join(",")}) size ${b.size.join("x")}`;
  };
  const lines: string[] = [];
  if (p.shell) {
    const [w, h] = p.shell.size;
    const ring = (
      [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ] as XY[]
    )
      .map(at)
      .join(" ");
    lines.push(`wall id=shell exterior thickness ${p.shell.thick} { ${ring} close }`);
  }
  for (const v of p.walls ?? [])
    lines.push(`wall id=${v.id} partition thickness ${v.thick} { ${at(v.from)} ${at(v.to)} }`);
  for (const [name, use, a, s] of p.rooms ?? []) lines.push(`room id=${name} ${box(a, s)} uses ${use}`);
  for (const o of p.openings ?? []) {
    // A mirror turns the side `in` opens to, since each wall keeps its first point.
    const swing = o.swing && (turn & 4 ? (o.swing === "in" ? "out" : "in") : o.swing);
    lines.push(`${o.text} on ${o.on} at ${o.at} width 900${swing ? ` hinge ${o.hinge ?? "left"} swing ${swing}` : ""}`);
  }
  return `plan "P" {\n  ${[...lines, ...p.pieces.map((f) => statement(f, turn))].join("\n  ")}\n}\n`;
}

const codes = (source: string): string[] =>
  [...compile(source).diagnostics, ...lint(source)].map((d) => d.code ?? "").sort();

function repaired(plan: Plan, turn: number) {
  const source = draw(plan, turn);
  expect(compile(source).errors, source).toEqual([]);
  const r = repair(source);
  const pieces = new Map(
    resolvePlan(r.source).ir!.elements.flatMap((e) => (e.kind === "furniture" ? [[e.id, e] as const] : [])),
  );
  return {
    source,
    out: r.source,
    at: (id: string): XY => [pieces.get(id)!.at.x, pieces.get(id)!.at.y],
    moved: r.changes.filter((c) => c.kind === "moved").map((c) => c.id),
    why: (id: string) => r.changes.find((c) => c.id === id)?.reason ?? "",
    notes: (id: string) => r.unresolved.filter((u) => u.id === id).map((u) => u.reason),
    /** The warnings the repair brought. */
    gained: codes(r.source).filter((c) => !codes(source).includes(c)),
    again: repair(r.source),
  };
}

/** Repair `plan` all eight ways: each piece of `want` ends at the place given, turned with the plan. */
function expectPlaces(
  plan: Plan,
  want: Record<string, XY>,
  check: (r: ReturnType<typeof repaired>, turn: number) => void = () => {},
): void {
  for (const turn of TURNS) {
    const r = repaired(plan, turn);
    for (const p of plan.pieces)
      if (want[p.id])
        expect(r.at(p.id), `turn ${turn}, ${p.id}\n${r.source}`).toEqual(boxOf(turn, want[p.id]!, p.size).at);
    expect(r.again.source, `turn ${turn}, run again`).toBe(r.out);
    check(r, turn);
  }
}

const open = (on: string, at: number, text = "door"): NonNullable<Plan["openings"]>[number] => ({
  on,
  at,
  text,
  swing: "out",
});

suite("a piece that cannot settle stays in its own room", () => {
  it("is not parked in the next room of an open plan", () => {
    // Off the double bed (top 5150) is y = 5150 - 2000 = 3150, in room `a`; back in `b` is y = 3800.
    const plan: Plan = {
      rooms: [
        ["a", "bedroom", [0, 0], [2000, 3800]],
        ["b", "bedroom", [0, 3800], [2000, 3900]],
      ],
      pieces: [
        { id: "big", kind: "bed_double", at: [300, 5150], size: [1500, 2000] },
        { id: "f", kind: "bed_single", at: [500, 3800], size: [1000, 2000], tail: " in b" },
      ],
    };
    expectPlaces(plan, { f: [500, 3800], big: [300, 5150] }, (r) => {
      expect(r.moved).toEqual([]);
      expect(r.notes("f").join()).toContain("cycles between 2 positions");
    });
  });

  it("is not parked through the wall of a room too small for it", () => {
    // Clear floor in `b` is 5000..7200; a rug of 2000 at 5100 ends at 7100, already inside it.
    const plan: Plan = {
      shell: { size: [7300, 2800], thick: 200 },
      walls: [{ id: "v1", thick: 200, from: [4900, 0], to: [4900, 2800] }],
      rooms: [
        ["a", "circulation", [0, 0], [4900, 2800]],
        ["b", "living", [4900, 0], [2400, 2800]],
      ],
      openings: [{ on: "v1", at: 1750, text: "opening" }],
      pieces: [{ id: "f", kind: "rug", at: [5100, 1000], size: [2000, 1400], tail: " in b" }],
    };
    expectPlaces(plan, { f: [5100, 1000] }, (r) => {
      expect(r.moved).toEqual([]);
      expect(r.notes("f")).not.toEqual([]);
    });
  });
});

suite("a move goes far enough", () => {
  it("clears the 914 mm a way out needs, not only the doorway", () => {
    const plan: Plan = {
      shell: { size: [4000, 4000], thick: 200 },
      rooms: [["a", "living", [0, 0], [4000, 4000]]],
      openings: [open("shell", 2000)],
      pieces: [{ id: "f", kind: "sofa", at: [1000, 300], size: [2000, 900] }],
    };
    // Wall face 100 + 914.
    expectPlaces(plan, { f: [1000, 1014] }, (r) => {
      expect(codes(r.out)).not.toContain("W_EXIT_APPROACH_BLOCKED");
      expect(r.gained).toEqual([]);
      expect(r.notes("f")).toEqual([]);
    });
  });

  it("goes past the floor a fixture is used from", () => {
    const plan: Plan = {
      shell: { size: [4000, 4000], thick: 200 },
      rooms: [["a", "kitchen", [0, 0], [4000, 4000]]],
      openings: [open("shell", 3300)],
      pieces: [
        { id: "s", kind: "sink", at: [1000, 100], size: [800, 600] },
        { id: "f", kind: "island", at: [1000, 600], size: [1600, 800] },
      ],
    };
    // The sink ends at 700 and needs 550 in front of it.
    expectPlaces(plan, { s: [1000, 100], f: [1000, 1250] }, (r) => {
      expect(codes(r.out)).not.toContain("W_FURN_CLEARANCE");
      expect(r.gained).toEqual([]);
    });
  });

  it("tries the other ways off a piece when the nearest leaves the room", () => {
    // The bed is 100..2100 by 1400..2400. Left off it is x = -350, outside; up is 1400 - 450 = 950; down is 2400.
    const plan: Plan = {
      rooms: [["a", "bedroom", [0, 0], [2500, 3100]]],
      pieces: [
        { id: "bed", kind: "bed_single", at: [100, 1400], size: [2000, 1000] },
        { id: "f", kind: "chair", at: [650, 1500], size: [450, 450] },
      ],
    };
    expectPlaces(plan, { bed: [100, 1400], f: [650, 950] }, (r) => {
      expect(codes(r.out)).not.toContain("W_FURNITURE_OVERLAP");
      expect(r.notes("f")).toEqual([]);
    });
  });
});

suite("two moves that run into each other", () => {
  it("are both made where the finished plan is clean", () => {
    // f2 comes out of the wall: face 50. f3 too: 3800 - 1500 = 2300; then off the wardrobe (3200..3800 by
    // 450..1650), left and down both 600: down, 1650, keeps it against the wall.
    const plan: Plan = {
      shell: { size: [3850, 3750], thick: 100 },
      rooms: [["a", "bedroom", [0, 0], [3850, 3750]]],
      pieces: [
        { id: "w", kind: "wardrobe", at: [3200, 450], size: [600, 1200], rotate: 90 },
        { id: "f2", kind: "bed_single", at: [0, 1400], size: [2000, 1000] },
        { id: "f3", kind: "bed_double", at: [2350, 1050], size: [1500, 2000] },
      ],
    };
    expectPlaces(plan, { w: [3200, 450], f2: [50, 1400], f3: [2300, 1650] }, (r) => {
      expect(codes(r.out).filter((c) => /OVERLAP|COLLISION/.test(c))).toEqual([]);
      expect(r.why("f3")).toContain("two ways apart were equally short, took the one that leaves it against a wall");
    });
  });

  it("do not both fail when one of them can be made", () => {
    // The armchair leaves the wall at y = 100. The loveseat would clear the door's
    // leaf (to x = 2600) at x = 1099, on the armchair, so it stays and says why.
    const plan: Plan = {
      shell: { size: [6500, 6000], thick: 200 },
      walls: [{ id: "v1", thick: 100, from: [3500, 0], to: [3500, 6000] }],
      openings: [{ on: "v1", at: 1500, text: "door", hinge: "left", swing: "in" }],
      pieces: [
        { id: "f1", kind: "armchair", at: [500, 0], size: [1000, 1000] },
        { id: "f2", kind: "loveseat", at: [1550, 500], size: [1500, 1000], rotate: 180 },
      ],
    };
    expectPlaces(plan, { f1: [500, 100], f2: [1550, 500] }, (r, turn) => {
      expect(r.moved).toEqual(["f1"]);
      expect(codes(r.out)).not.toContain("W_FURNITURE_WALL_COLLISION");
      expect(r.notes("f2")).toHaveLength(1);
      if (turn === 0) expect(r.notes("f2")[0]).toContain('moving it to (1099,500) would overlap "f1"');
    });
  });
});

suite("a walk that is short already", () => {
  it("is not narrowed by a move the piece could do without", () => {
    const plan: Plan = {
      shell: { size: [4400, 2600], thick: 200 },
      rooms: [["r0", "bedroom", [0, 0], [4400, 2600]]],
      openings: [open("shell", 2800)],
      pieces: [
        { id: "b", kind: "bed_double", at: [2800, 500], size: [1500, 2000], rotate: 180 },
        { id: "f", kind: "bed_single", at: [2700, 400], size: [1000, 2000] },
      ],
    };
    // Off `b` is x = 2800 - 1000, inside the door's strip (2350..3250); off that too is 2350 - 1000, where the
    // two beds leave the way in a dead end.
    expectPlaces(plan, { b: [2800, 500], f: [2700, 400] }, (r) => {
      expect(r.moved).toEqual([]);
      const [, from, to] =
        r
          .notes("f")
          .join()
          .match(/would narrow the walk to "r0", already below 700 mm, from (\d+) to (\d+) mm — left in place/) ?? [];
      expect(Number(to)).toBeLessThan(Number(from));
    });
  });

  it("gives way to a piece that must come out of a wall, and the note says so", () => {
    // 3000 + 1500 and 500 + 2000 both end on the wall's centreline; its face is 50 nearer.
    const plan: Plan = {
      shell: { size: [4500, 2500], thick: 100 },
      rooms: [["r0", "bedroom", [0, 0], [4500, 2500]]],
      openings: [{ ...open("shell", 3000), hinge: "right" }],
      pieces: [{ id: "f", kind: "bed_double", at: [3000, 500], size: [1500, 2000], tail: " in r0" }],
    };
    expectPlaces(plan, { f: [2950, 450] }, (r) => {
      expect(codes(r.out)).not.toContain("W_FURNITURE_WALL_COLLISION");
      expect(r.notes("f").join()).toMatch(/had to narrow the walk to "r0", already below 700 mm, from \d+ to \d+ mm/);
    });
  });
});

suite("what the report says", () => {
  it("names the tie between two equally short ways, and settles it by the piece and not the page", () => {
    // 400 mm each way: its own side (x = 2000) before its back or front (y = 2000).
    const plan: Plan = {
      pieces: [
        { id: "a", kind: "desk", at: [1000, 1000], size: [1000, 1000] },
        { id: "f", kind: "desk", at: [1600, 1600], size: [1000, 1000] },
      ],
    };
    expectPlaces(plan, { a: [1000, 1000], f: [2000, 1600] }, (r) =>
      expect(r.why("f")).toContain("two ways apart were equally short, took the one to its own side"),
    );
  });

  it("gives the real reason a piece stopped short", () => {
    const plan: Plan = {
      shell: { size: [3800, 7600], thick: 300 },
      walls: [{ id: "h1", thick: 100, from: [0, 4400], to: [3800, 4400] }],
      rooms: [
        ["a", "bath", [0, 0], [3800, 4400]],
        ["b", "bedroom", [0, 4400], [3800, 3200]],
      ],
      openings: [open("shell", 1000), { on: "h1", at: 1400, text: "door", hinge: "right", swing: "in" }],
      pieces: [{ id: "f", kind: "shower", at: [100, 50], size: [900, 900] }],
    };
    // The wall's face is at 150. Off the door's landing too would shut the walk.
    expectPlaces(plan, { f: [100, 150] }, (r) => {
      expect(r.notes("f").join()).toMatch(/a further move would pinch the walk to "[^"]+" below 700 mm/);
      expect(r.notes("f").join()).not.toContain("fixpoint");
    });
  });

  it("gives a place to follow with the advice to swap W and H", () => {
    const plan: Plan = {
      shell: { size: [4850, 3000], thick: 200 },
      pieces: [{ id: "f", kind: "bathtub", at: [1000, 1050], size: [700, 1700], rotate: 90 }],
    };
    // Backed onto the wall it is nearest, 2900 - 700 = 2200, lying along it.
    for (const turn of TURNS) {
      const r = repaired(plan, turn);
      const said = r
        .notes("f")
        .join()
        .match(/`(at \([^)]*\) size [^`]*)`/)?.[1];
      const b = boxOf(turn, [1000, 2200], [1700, 700]);
      expect(said).toBe(
        `at (${b.at.join(",")}) size ${b.size.join("x")}${facing(turn, 180) ? ` rotate ${facing(turn, 180)}` : ""}`,
      );
      const followed = r.source.replace(/at \([^)]*\) size 700x1700.*|at \([^)]*\) size 1700x700.*/, said!);
      expect(codes(followed), followed).toEqual(codes(followed.replace(/furniture.*/, "")));
      expect(repair(followed).changed).toBe(false);
      expect(repair(followed).unresolved).toEqual([]);
    }
  });

  it("names the seat a move turned away from its table", () => {
    const plan: Plan = {
      shell: { size: [2200, 2800], thick: 100 },
      rooms: [["r", "office", [0, 0], [2200, 2800]]],
      openings: [open("shell", 1450)],
      pieces: [
        { id: "seat", kind: "chair", at: [1300, 200], size: [450, 450] },
        { id: "table", kind: "desk", at: [1500, 700], size: [600, 1200], rotate: 270 },
      ],
    };
    // Off the 900 door (1000 to 1900) is x = 1000 - 450 = 550.
    expectPlaces(plan, { seat: [550, 200], table: [1500, 700] }, (r) => {
      expect(r.gained).toEqual(["W_SEAT_FACING_AWAY"]);
      expect(r.notes("seat").join()).toContain("did not have this before the repair");
    });
  });

  it("leaves the statement of a piece it did not move as the author wrote it", () => {
    const plan: Plan = {
      shell: { size: [6000, 3300], thick: 300 },
      walls: [{ id: "v1", thick: 200, from: [2000, 0], to: [2000, 3500] }],
      rooms: [["r0", "bath", [0, 0], [2000, 3500]]],
      openings: [{ on: "v1", at: 1000, text: "opening" }],
      pieces: [
        {
          id: "f0",
          kind: "bed_double",
          anchor: { room: "r0", sides: [180, 90], tail: "flush inset 0" },
          size: [1500, 2000],
        },
        { id: "f1", kind: "shower", at: [500, 1000], size: [1000, 1000] },
      ],
    };
    // f1 goes up off the bed (1150) to the wall's face, 150.
    expectPlaces(plan, { f1: [500, 150] }, (r, turn) => {
      expect(r.moved).toEqual(["f1"]);
      expect(r.out).toContain(statement(plan.pieces[0]!, turn));
    });
  });
});
