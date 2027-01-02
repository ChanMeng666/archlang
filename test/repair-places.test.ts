/** Where `repair` may leave a piece, and what it says when it stops (RM9.987), whichever way the plan is turned. */
import { describe as suite, expect, it } from "vitest";
import { compile, lint, repair } from "../src/index.js";
import { clearWay, waysOff } from "../src/repair.js";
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
  grid?: number;
  shell?: { size: XY; thick: number };
  walls?: Array<{ id: string; thick: number; from: XY; to: XY }>;
  rooms?: Array<[id: string, use: string, at: XY, size: XY]>;
  openings?: Array<{
    on: string;
    at: number;
    text: string;
    hinge?: "left" | "right";
    swing?: "in" | "out";
    width?: number;
    tail?: string;
  }>;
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
  const lines: string[] = p.grid ? [`grid ${p.grid}`] : [];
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
    lines.push(
      `${o.text} on ${o.on} at ${o.at} width ${o.width ?? 900}${o.tail ?? ""}${swing ? ` hinge ${o.hinge ?? "left"} swing ${swing}` : ""}`,
    );
  }
  return `plan "P" {\n  ${[...lines, ...p.pieces.map((f) => statement(f, turn))].join("\n  ")}\n}\n`;
}

const codes = (source: string): string[] =>
  [...compile(source).diagnostics, ...lint(source)].map((d) => d.code ?? "").sort();

function repaired(plan: Plan, turn: number, edit = (source: string) => source) {
  const source = edit(draw(plan, turn));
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
    /** Every note, whichever piece it is for. */
    said: r.unresolved.map((u) => `${u.id}: ${u.reason}`).join("\n"),
    again: () => repair(r.source),
  };
}

/** Repair `plan` all eight ways: each piece of `want` ends at the place given, turned with the plan. */
function expectPlaces(
  plan: Plan,
  want: Record<string, XY>,
  check: (r: ReturnType<typeof repaired>, turn: number) => void = () => {},
  turns: readonly number[] = TURNS,
): void {
  for (const turn of turns) {
    const r = repaired(plan, turn);
    for (const p of plan.pieces)
      if (want[p.id])
        expect(r.at(p.id), `turn ${turn}, ${p.id}\n${r.source}`).toEqual(boxOf(turn, want[p.id]!, p.size).at);
    expect(r.again().source, `turn ${turn}, run again`).toBe(r.out);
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
      if (turn === 0) expect(r.notes("f2")[0]).toContain("repair cycles between 2 positions ((1099,500) ↔ (1500,500))");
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

  it("gives the real reason a piece stopped short", { timeout: 60_000 }, () => {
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

/** The bath of the report: its back is on the top wall, and a door to the outside opens over it. */
const exitBath = (width: number, extra: Piece[] = []): Plan => ({
  shell: { size: [width, 4000], thick: 200 },
  rooms: [["r", "bath", [0, 0], [width, 4000]]],
  openings: [open("shell", 2000)],
  pieces: [{ id: "t", kind: "bathtub", at: [1200, 100], size: [1700, 700] }, ...extra],
});

suite("a fixture that stands on its wall", () => {
  it("is slid along the wall before it is taken off it", () => {
    // The door's strip is 1550..2450. Right of it is x = 2450; left of it is 1550 - 1700, outside the room.
    expectPlaces(exitBath(6000), { t: [2450, 100] }, (r) => {
      expect(r.gained).toEqual([]);
      expect(codes(r.out)).not.toContain("W_EXIT_APPROACH_BLOCKED");
      expect(r.notes("t")).toEqual([]);
    });
  });

  it("is taken off the wall where no place along it is clear, and the report names the new warning", () => {
    // In 4000 there are 1450 on each side of the strip, 250 short of the bath. Inside the door 100 + 914 = 1014.
    for (const turn of TURNS) {
      const r = repaired(exitBath(4000), turn);
      expect(codes(r.out)).not.toContain("W_EXIT_APPROACH_BLOCKED");
      expect(r.at("t")).toEqual(boxOf(turn, [1200, 1014], [1700, 700]).at);
      expect(r.gained).toContain("W_FIXTURE_FLOATING");
      expect(r.said).toContain("is not against a wall");
    }
  });
});

suite("two ways out of the same length", () => {
  it("does not take the way already known to end in the next room", () => {
    // Off `e` (700..1300 by 1200..1900) up is 750 and down 350, half in `b`. Left (300) and right (1300) are both
    // 500, in `a` and clear, and opposite: nothing tells them apart.
    const plan: Plan = {
      rooms: [
        ["a", "living", [0, 0], [2000, 2000]],
        ["b", "living", [0, 2000], [2000, 3000]],
      ],
      pieces: [
        { id: "e", kind: "table", at: [700, 1200], size: [600, 700] },
        { id: "f", kind: "table", at: [800, 1550], size: [400, 400] },
      ],
    };
    expectPlaces(plan, { e: [700, 1200], f: [800, 1550] }, (r) => {
      expect(r.moved).toEqual([]);
      expect(r.notes("f").join()).toContain("two clear ways out are equally short — move it by hand");
    });
  });

  it("takes a longer way where both short ones are ruled out", () => {
    // Off `a` (200..800 by 500..2500) left and right are 500 each, both outside the room. Down is 1000, and clear.
    const narrow: Plan = {
      rooms: [["r", "living", [0, 0], [1000, 4000]]],
      pieces: [
        { id: "a", kind: "table", at: [200, 500], size: [600, 2000] },
        { id: "f", kind: "table", at: [300, 1500], size: [400, 400] },
      ],
    };
    // Here they end in the 914 mm inside one door (1550..2450) and the other (3550..4450). Down is 800.
    const doors: Plan = {
      shell: { size: [6000, 4000], thick: 200 },
      rooms: [["r", "living", [0, 0], [6000, 4000]]],
      openings: [open("shell", 2000), open("shell", 4000)],
      pieces: [
        { id: "a", kind: "table", at: [2700, 100], size: [600, 1200] },
        { id: "f", kind: "table", at: [2800, 500], size: [400, 400] },
      ],
    };
    for (const [plan, want] of [
      [narrow, { a: [200, 500], f: [300, 2500] }],
      [doors, { a: [2700, 100], f: [2800, 1300] }],
    ] as Array<[Plan, Record<string, XY>]>)
      expectPlaces(plan, want, (r) => {
        expect(r.said).toBe("");
        expect(r.gained).toEqual([]);
        expect(codes(r.out)).not.toContain("W_FURNITURE_OVERLAP");
      });
  });

  it("settles two longer ways in the order it settles two short ones", () => {
    // Up is y = 100, in the wall (its face is 150). Right is 600 + 900 = 1500 and down 700 + 600 = 1300: 1100 each.
    const plan: Plan = {
      grid: 100,
      shell: { size: [3000, 3000], thick: 300 },
      rooms: [["r0", "living", [0, 0], [3000, 3000]]],
      pieces: [
        { id: "a", kind: "widget", at: [600, 700], size: [900, 600] },
        { id: "b", kind: "widget", at: [400, 200], size: [1100, 600] },
      ],
    };
    expectPlaces(plan, { a: [600, 700], b: [1500, 200] }, (r) => {
      expect(r.why("b")).toContain("two ways apart were equally short, took the one");
      expect(codes(r.out).filter((c) => /OVERLAP|COLLISION/.test(c))).toEqual([]);
      expect(r.notes("b")).toEqual([]);
    });
  });
});

suite("a piece with nowhere better to go", () => {
  it.each([90, 100, 200])("stays where the author drew it, at x = %i", (x) => {
    // 1950 - 150 = 1800 of clear floor for a piece of 1800, off the 100 grid: one wall or the other, 50 deep.
    const plan: Plan = {
      grid: 100,
      shell: { size: [2100, 3300], thick: 300 },
      rooms: [["r0", "living", [0, 0], [2100, 3300]]],
      pieces: [{ id: "f0", kind: "widget", at: [x, 1300], size: [1800, 1400] }],
    };
    for (const turn of TURNS) {
      const r = repaired(plan, turn);
      expect(r.out).toBe(r.source);
      expect(r.notes("f0")).not.toEqual([]);
    }
  });
});

suite("the walk through the finished plan", () => {
  it.each(TURNS)(
    "holds the pieces that narrow it, each with its own room, and lets the others move (turn %i)",
    (turn) => {
      const beds = (n: number, x: number): Piece[] => [
        { id: `b${n}`, kind: "bed_double", at: [x + 2800, 500], size: [1500, 2000], rotate: 180 },
        { id: `f${n}`, kind: "bed_single", at: [x + 2700, 400], size: [1000, 2000] },
      ];
      const plan: Plan = {
        shell: { size: [8800, 2600], thick: 200 },
        walls: [{ id: "v", thick: 200, from: [4400, 0], to: [4400, 2600] }],
        rooms: [
          ["r0", "bedroom", [0, 0], [4400, 2600]],
          ["r1", "bedroom", [4400, 0], [4400, 2600]],
        ],
        openings: [open("shell", 2800), open("shell", 7200)],
        // The basin is 300 off the left wall, on nobody's way.
        pieces: [
          ...beds(0, 0),
          ...beds(1, 4400),
          { id: "c", kind: "basin", at: [400, 1500], size: [450, 500], rotate: 270 },
        ],
      };
      expectPlaces(
        plan,
        { f0: [2700, 400], f1: [7100, 400], c: [100, 1500] },
        (r) => {
          expect(r.moved).toEqual(["c"]);
          expect(r.notes("c")).toEqual([]);
          expect(r.notes("f0").join()).toContain('would narrow the walk to "r0"');
          expect(r.notes("f1").join()).toContain('would narrow the walk to "r1"');
        },
        [turn],
      );
    },
  );

  it("says which of the many held pieces were not tried again", () => {
    // Ten times: the one way off `a` is up, 50 mm into the top wall (its face is 150), since `e`, `c` and `d` take the
    // others. Eight are let go once more, in the order written.
    const ten = Array.from({ length: 10 }, (_, i) => i);
    const pieces = ten.flatMap((i): Piece[] => [
      { id: `a${i}`, kind: "widget", at: [3000 * i + 600, 700], size: [900, 600] },
      { id: `e${i}`, kind: "widget", at: [3000 * i + 400, 700], size: [200, 600] },
      { id: `b${i}`, kind: "widget", at: [3000 * i + 400, 200], size: [1100, 600] },
      { id: `c${i}`, kind: "widget", at: [3000 * i + 2000, 200], size: [500, 400] },
      { id: `d${i}`, kind: "widget", at: [3000 * i + 600, 1500], size: [500, 500] },
    ]);
    const source = draw({ grid: 100, shell: { size: [30000, 3000], thick: 300 }, pieces }, 0);
    const r = repair(source);
    expect(r.source).toBe(source);
    for (const i of ten) {
      const note = r.unresolved.filter((u) => u.id === `b${i}`).map((u) => u.reason);
      expect(note).toEqual([expect.stringContaining('would push it into wall "shell"')]);
      expect(note[0]!.includes("not tried again with the other pieces held"), `b${i}`).toBe(i >= 8);
    }
  });

  /** A bath whose tidy arrangement shuts its own door. */
  const SHUT: Plan = {
    shell: { size: [2383, 2425], thick: 100 },
    rooms: [["r0", "bath", [0, 0], [2383, 2425]]],
    openings: [{ on: "shell", at: 1346, text: "door", hinge: "left", swing: "in" }],
    pieces: [
      { id: "f0", kind: "bathtub", at: [445, 84], size: [700, 1700], rotate: 90 },
      { id: "f1", kind: "shower", at: [271, 928], size: [900, 900], rotate: 90 },
      { id: "f2", kind: "shower", at: [585, 95], size: [900, 900], rotate: 270 },
      { id: "f3", kind: "bathtub", at: [1666, 157], size: [700, 1700], rotate: 270 },
    ],
  };

  it.each(TURNS)("is not shut at the door of a room whose walk was no width already (turn %i)", (turn) => {
    const r = repaired(SHUT, turn);
    expect(codes(r.source)).not.toContain("W_ROOM_NO_CLEAR_PATH");
    expect(codes(r.out), r.out).not.toContain("W_ROOM_NO_CLEAR_PATH");
    if (turn === 0) expect(r.said).toContain('would seal "r0" off at its door');
  });

  it("is no narrower after the bed of the audit clears the door's leaf", { timeout: 60_000 }, () => {
    // Class 6. The leaf of the inner door is 2250..3150; the bed clears it by the millimetre a graze counts for.
    const plan: Plan = {
      shell: { size: [4900, 6900], thick: 200 },
      walls: [{ id: "h1", thick: 100, from: [0, 3850], to: [4900, 3850] }],
      rooms: [
        ["a", "office", [0, 0], [4900, 3850]],
        ["b", "bedroom", [0, 3850], [4900, 3050]],
      ],
      openings: [
        { on: "shell", at: 14300, text: "door", tail: " sliding" },
        { on: "h1", at: 2700, text: "door", hinge: "right", swing: "in" },
      ],
      pieces: [{ id: "f", kind: "bed_double", at: [1450, 4400], size: [1500, 2000] }],
    };
    expectPlaces(plan, { f: [3151, 4400] }, (r) => {
      expect(r.gained).toEqual([]);
      expect(codes(r.out)).not.toContain("W_DOOR_SWING_OBSTRUCTED");
      const narrow = (c: string[]) => c.filter((d) => d === "W_PATH_TOO_NARROW").length;
      expect(narrow(codes(r.out))).toBeLessThanOrEqual(narrow(codes(r.source)));
    });
  });
});

suite("the reasons and the log", () => {
  it("name the guard on the first run, as on the second", { timeout: 60_000 }, () => {
    // Class 11: 3950 is not a whole number of the cells the walk is read on. The cells stand in the middle of the plan,
    // and there the piece finds a place that leaves the walk open; 4000 is whole, and the guard holds the piece.
    const plan = (width: number): Plan => ({
      shell: { size: [width, 7600], thick: 300 },
      walls: [{ id: "h1", thick: 100, from: [0, 4400], to: [width, 4400] }],
      rooms: [
        ["a", "bath", [0, 0], [width, 4400]],
        ["b", "bedroom", [0, 4400], [width, 3200]],
      ],
      openings: [open("shell", 1050), { on: "h1", at: 2500, text: "door", hinge: "right", swing: "in" }],
      pieces: [{ id: "f", kind: "shower", at: [100, 40], size: [900, 900] }],
    });
    for (const turn of TURNS) {
      const clean = repaired(plan(3950), turn);
      expect(clean.said).toBe("");
      expect(clean.at("f"), `turn ${turn}`).toEqual(boxOf(turn, [1500, 150], [900, 900]).at);
      for (const code of ["W_FURNITURE_WALL_COLLISION", "W_DOORWAY_BLOCKED", "W_PATH_TOO_NARROW"]) {
        expect(codes(clean.source)).toContain(code);
        expect(codes(clean.out)).not.toContain(code);
      }
      const r = repaired(plan(4000), turn);
      expect(r.said).not.toContain("fixpoint");
      if (turn > 0) continue;
      expect(r.at("f")).toEqual([100, 150]);
      expect(r.notes("f").join()).toContain('a further move would pinch the walk to "b→a" below 700 mm');
    }
  });

  it("list every piece whose statement was rewritten", () => {
    // Class 15: the desk leaves the door's leaf and the basin the desk.
    const plan: Plan = {
      shell: { size: [9000, 4450], thick: 200 },
      walls: [{ id: "v1", thick: 100, from: [3350, 0], to: [3350, 4450] }],
      rooms: [["r0", "bath", [0, 0], [3350, 2000]]],
      openings: [{ on: "v1", at: 1050, width: 800, text: "door", hinge: "left", swing: "in" }],
      pieces: [
        { id: "f0", kind: "desk", anchor: { room: "r0", sides: [0, 90], tail: "inset 0" }, size: [1200, 600] },
        { id: "f1", kind: "basin", anchor: { room: "r0", sides: [0, 90], tail: "inset 100" }, size: [500, 450] },
      ],
    };
    for (const turn of TURNS) {
      const r = repaired(plan, turn);
      const rewritten = plan.pieces.filter((p) => !r.out.includes(statement(p, turn))).map((p) => p.id);
      expect([...new Set(r.moved)].sort(), r.out).toEqual(rewritten);
      expect(codes(r.out).filter((c) => /OVERLAP|COLLISION/.test(c))).toEqual([]);
    }
  });

  it("do not call the tried places all there is when it advises to swap W and H", () => {
    const plan: Plan = {
      shell: { size: [4850, 3000], thick: 200 },
      pieces: [
        { id: "f", kind: "bathtub", at: [1000, 1050], size: [700, 1700], rotate: 90 },
        { id: "t", kind: "table", at: [2100, 2300], size: [200, 600] },
      ],
    };
    for (const turn of TURNS) {
      const r = repaired(plan, turn);
      expect(r.notes("f").join()).toContain("none of the places tried along that wall is clear");
      expect(r.said).not.toContain("nowhere");
      // There is a clear place, short of the table.
      const byHand = draw(
        {
          ...plan,
          pieces: [{ id: "f", kind: "bathtub", at: [300, 2200], size: [1700, 700], rotate: 180 }, plan.pieces[1]!],
        },
        turn,
      );
      expect(codes(byHand)).toEqual(codes(byHand.replace(/furniture bathtub.*/, "")));
    }
  });

  it("name a new warning on a piece without an id", () => {
    const plan: Plan = {
      shell: { size: [2200, 2800], thick: 100 },
      rooms: [["r", "office", [0, 0], [2200, 2800]]],
      openings: [open("shell", 1450)],
      pieces: [
        { id: "seat", kind: "chair", at: [1300, 200], size: [450, 450] },
        { id: "table", kind: "desk", at: [1500, 700], size: [600, 1200], rotate: 270 },
        // A second chair moves too, out of the wall, so the kind alone does not say which one the warning is for.
        { id: "other", kind: "chair", at: [0, 2200], size: [450, 450] },
      ],
    };
    const r = repaired(plan, 0, (source) => source.replace(/ id=(seat|table|other)/g, ""));
    expect(r.gained).toEqual(["W_SEAT_FACING_AWAY"]);
    expect(r.said).toMatch(/^chair#1: W_SEAT_FACING_AWAY: .*did not have this before the repair/m);
  });
});

suite("the ways out of a rectangle", () => {
  const [fr, from] = [
    { x: 0, y: 0, w: 400, h: 400 },
    { x: -100, y: -100, w: 1000, h: 1000 },
  ];

  it("are paid for before they are made, and listed once", () => {
    const zone = { x: 800, y: 0, w: 500, h: 500 };
    const paid: number[] = [];
    const ways = waysOff(fr, from, [zone, zone, zone], 0, (n) => paid.push(n) > 0);
    // Four edges, each against the rectangle and three zones.
    expect(paid).toEqual([16]);
    expect(ways.map((w) => `${w.dx},${w.dy}`).sort()).toEqual(["-500,0", "0,-500", "0,900", "1300,0", "900,0"]);
    expect(waysOff(fr, from, [zone], 0, () => false).map((w) => `${w.dx},${w.dy}`)).not.toContain("1300,0");
  });

  it("are read nearest first, each place once, until one is clear or the allowance is spent", () => {
    const ways = [...waysOff(fr, from, [], 0, () => true), ...waysOff(fr, from, [], 0, () => true)];
    const read = (answer: (at: string) => boolean | null, pay = true) => {
      const seen: string[] = [];
      const reading = {
        pay: () => pay,
        isClear: (r: { x: number; y: number }) => {
          seen.push(`${r.x},${r.y}`);
          return answer(`${r.x},${r.y}`);
        },
      } as unknown as Parameters<typeof clearWay>[4];
      const way = clearWay(fr, ways, [], 0, reading);
      return { way: way === null || way === "tie" ? way : `${way.way.dx},${way.way.dy}`, seen: seen.sort() };
    };
    expect(read((at) => at === "0,-500")).toEqual({ way: "0,-500", seen: ["-500,0", "0,-500"] });
    expect(read(() => false)).toEqual({ way: null, seen: ["-500,0", "0,-500", "0,900", "900,0"] });
    expect(read((at) => at === "900,0" || at === "0,-500" || null)).toMatchObject({ way: null });
    expect(read(() => true, false)).toEqual({ way: null, seen: [] });
  });
});
