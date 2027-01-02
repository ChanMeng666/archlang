/** W_FIXTURE_BACK_TO_ROOM on a reception desk (RM9.985): silent when it faces its visitors, in all eight orientations; the fix, the hint and repair. */

import { describe, expect, it } from "vitest";
import { applyFixes, compile, lint, repair } from "../src/index.js";
import type { RFurniture } from "../src/ir.js";
import { symbolSeating } from "../src/elements/symbol-seating.js";
import { parse } from "../src/parser.js";
import { resolve } from "../src/resolve-full.js";

const CODE = "W_FIXTURE_BACK_TO_ROOM";
const found = (src: string) => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === CODE);
};
const desks = (src: string): RFurniture[] =>
  resolve(parse(src).plan!).ir.elements.filter((e): e is RFurniture => e.kind === "furniture");

/** A 6 x 5 m room walled all round, 200 mm thick; its inner faces are 100 mm in. */
const room = (furniture: string, more = "") => `plan "P" {
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Lobby" uses office
  ${more}
  ${furniture}
}`;
/** Two rooms side by side with a partition between them, the desk in the left one, its visitor side at it. */
const partition = (opening: string, offset = 2500) => `plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "Tickets" uses office
  room id=b at (4000,0) size 4000x5000 label "Hall" uses office
  ${opening.replace("OFFSET", String(offset))}
  furniture reception_desk at (3050,1300) size 900x2400 rotate 90
}`;
const AT = {
  top: { at: "(1800,100)", size: "2400x900", staff: 180 },
  bottom: { at: "(1800,4000)", size: "2400x900", staff: 0 },
  left: { at: "(100,1300)", size: "900x2400", staff: 90 },
  right: { at: "(5000,1300)", size: "900x2400", staff: 270 },
} as const;
const TURNS = [0, 90, 180, 270] as const;
/** The eight ways a component can be placed. */
const EIGHT = TURNS.flatMap((deg) => ["", " mirror x"].map((m) => `rotate ${deg}${m}`));

/** Where the symbol's own staff chair stands, off the desk's centre, on the plan: the drawing's word for which
 *  side is which, read without the rule's tables. */
function chairOf(f: RFurniture): { x: number; y: number } {
  const deg = f.rotate ?? 0;
  const own = deg % 180 === 0 ? f.size : { w: f.size.h, h: f.size.w };
  const { x, y } = symbolSeating("reception_desk", own)!.seats[0]!.at;
  return { 0: { x, y }, 90: { x: -y, y: x }, 180: { x: -x, y: -y }, 270: { x: y, y: -x } }[deg as 0]!;
}

describe(`${CODE} on a reception desk (RM9.985)`, () => {
  it("is silent only when the drawn staff chair is between the desk's middle and the wall", () => {
    let warned = 0;
    for (const [edge, { at, size, staff }] of Object.entries(AT))
      for (const turn of TURNS) {
        const src = room(`furniture reception_desk at ${at} size ${size} rotate ${turn}`);
        const hits = found(src);
        const name = `${edge} rotate ${turn}`;
        // Turned a quarter, the long side is at the wall and the symbol lies across it: wrong either way.
        const across = (turn + staff) % 180 !== 0;
        const c = chairOf(desks(src)[0]!);
        const fromWall = { top: c.y, bottom: -c.y, left: c.x, right: -c.x }[edge as "top"];
        expect(hits.length, name).toBe(across || fromWall > 0 ? 1 : 0);
        if (hits.length === 0) continue;
        warned++;
        expect(hits[0]!.message, name).toContain(across ? "is drawn across its size" : "the side visitors come to");
        const fixed = applyFixes(src, hits[0]!.fixes!).output;
        expect(fixed, name).toBe(room(`furniture reception_desk at ${at} size ${size} rotate ${staff}`));
      }
    expect(warned).toBe(12);
  });

  /** Is the drawn symbol as the floor lies: its long side along the desk's? */
  const lies = (f: RFurniture) => (f.rotate ?? 0) % 180 === (f.size.w > f.size.h ? 0 : 90);

  it("in a corner, where an end is at a wall too, `fix` and `repair` agree and leave it right", () => {
    const at = (x: number, y: number, size: string) => ({ at: `(${x},${y})`, size });
    const corners = [
      // The long side at the wall at the top, the right, the bottom, the left; each in both of its corners.
      { ...at(100, 100, "2400x900"), staff: 180 },
      { ...at(3500, 100, "2400x900"), staff: 180 },
      { ...at(5000, 100, "900x2400"), staff: 270 },
      { ...at(5000, 2500, "900x2400"), staff: 270 },
      { ...at(3500, 4000, "2400x900"), staff: 0 },
      { ...at(100, 4000, "2400x900"), staff: 0 },
      { ...at(100, 2500, "900x2400"), staff: 90 },
      { ...at(100, 100, "900x2400"), staff: 90 },
    ];
    for (const { at, size, staff } of corners)
      for (const turn of TURNS) {
        const desk = (t: number) => room(`furniture reception_desk at ${at} size ${size} rotate ${t}`);
        const name = `${at} ${size} rotate ${turn}`;
        const hits = found(desk(turn));
        expect(hits, name).toHaveLength(turn === staff ? 0 : 1);
        if (turn === staff) {
          expect(repair(desk(turn)).changes, name).toEqual([]);
          continue;
        }
        expect(applyFixes(desk(turn), hits[0]!.fixes!).output, name).toBe(desk(staff));
        expect(repair(desk(turn)).source, name).toBe(desk(staff));
        expect(lies(desks(desk(staff))[0]!), name).toBe(true);
      }
  });

  it("with only an end at a wall and drawn across its size, it warns and nothing turns it", () => {
    const ends = [
      { at: "(100,2000)", size: "2400x900", side: "left" },
      { at: "(3500,2000)", size: "2400x900", side: "right" },
      { at: "(2500,100)", size: "900x2400", side: "top" },
      { at: "(2500,2500)", size: "900x2400", side: "bottom" },
    ];
    for (const { at, size, side } of ends)
      for (const turn of TURNS) {
        const src = (t: number | string) => room(`furniture reception_desk at ${at} size ${size} rotate ${t}`);
        const name = `${at} rotate ${turn}`;
        const hits = found(src(turn));
        const along = lies(desks(src(turn))[0]!);
        expect(hits, name).toHaveLength(along ? 0 : 1);
        const kept = repair(src(turn));
        expect(kept.changes, name).toEqual([]);
        if (along) continue;
        expect(hits[0]!.message, name).toContain(`with only an end of it at the wall on its ${side} side`);
        expect(hits[0]!.fixes ?? [], name).toEqual([]);
        expect(kept.unresolved.map((u) => u.reason).join(), name).toContain("only an end of it");
        const offered = [...hits[0]!.hints!.join(" ").matchAll(/`rotate (\d+)`/g)].map((m) => m[1]!);
        expect(offered, name).toHaveLength(2);
        for (const t of offered) expect(found(src(t)), `${name} to ${t}`).toEqual([]);
      }
  });

  it("drawn across its size at an outside window, it is not told to stay as it is", () => {
    const src = (t: number) =>
      room(
        `furniture reception_desk at (100,100) size 2400x900 rotate ${t}`,
        "window on r.top at 1300 from start width 1200 sill 1000",
      );
    for (const turn of [90, 270]) {
      const [hit] = found(src(turn));
      const said = hit!.hints!.join(" ");
      expect(hit!.fixes ?? []).toEqual([]);
      expect(said).not.toContain("keep it");
      expect(said).toContain("Write `rotate 180` on it");
      expect(said).toContain("write `rotate 0` instead");
      expect(repair(src(turn)).changes).toEqual([]);
    }
  });

  it("gives one result in all eight orientations, and its fix clears it in each", () => {
    for (const how of EIGHT)
      for (const [edge, { at, size, staff }] of Object.entries(AT)) {
        const placed = (turn: number) => `plan "P" {
  component Lobby() {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    room id=r at (0,0) size 6000x5000 label "Lobby" uses office
    furniture reception_desk at ${at} size ${size} rotate ${turn}
  }
  place Lobby() as west at (20000,20000) ${how}
}`;
        const name = `${how}, ${edge}`;
        expect(found(placed(staff)), name).toEqual([]);
        const wrong = placed((staff + 180) % 360);
        const hits = found(wrong);
        expect(hits, name).toHaveLength(1);
        expect(hits[0]!.fixes?.[0]?.applicability, name).toBe("machine-applicable");
        expect(applyFixes(wrong, hits[0]!.fixes!).output, name).toBe(placed(staff));
      }
  });

  it("an anchor with no `rotate` puts the visitor side at the wall: the fix writes the turn", () => {
    for (const edge of ["top", "bottom", "left", "right"] as const) {
      const src = room(`furniture reception_desk in r anchor ${edge} flush size ${AT[edge].size}`);
      const hits = found(src);
      expect(hits, edge).toHaveLength(1);
      expect(hits[0]!.message).toBe(
        `Fixture "reception_desk" has the side visitors come to at the wall on its ${edge} side.`,
      );
      const fixed = applyFixes(src, hits[0]!.fixes!).output;
      expect(found(fixed), edge).toEqual([]);
      expect(desks(fixed)[0]!.at).toEqual(desks(src)[0]!.at);
    }
  });

  it("an `against` desk takes no `rotate`: the statement in its hint covers the same floor and clears it", () => {
    for (const where of [
      "wall shell segment 0 offset 1000",
      "wall shell segment 3 offset 1000",
      "r.right offset 2500",
    ]) {
      const statement = `furniture reception_desk against ${where}${where.startsWith("wall") ? " in r" : ""}`;
      const src = room(statement);
      const [hit, ...rest] = found(src);
      expect(rest).toEqual([]);
      expect(hit!.fixes ?? []).toEqual([]);
      const written = /`(at \([^`]+rotate \d+)`/.exec(hit!.hints!.join(" "))![1]!;
      const fixed = room(`furniture reception_desk ${written} in r`);
      expect(found(fixed), written).toEqual([]);
      const [was, is] = [desks(src)[0]!, desks(fixed)[0]!];
      expect({ at: is.at, size: is.size }, written).toEqual({ at: was.at, size: was.size });
    }
  });

  it("the hint leaves the position to the author where one number would be wrong", () => {
    const loop = room("for i in 0..2 { furniture reception_desk against r.top offset 1500 + i * 2800 size 2400x900 }");
    const offGrid = room("furniture reception_desk against r.top offset 2513 size 2400x900");
    for (const [src, n] of [
      [loop, 2],
      [offGrid, 1],
    ] as const) {
      const hits = found(src);
      expect(hits).toHaveLength(n);
      for (const h of hits) expect(h.hints!.join(" ")).toContain("`at (x,y) size 2400x900 rotate 180`");
    }
  });

  it("is quiet where the wall has an opening to serve through, and only there", () => {
    expect(found(partition(""))).toHaveLength(1);
    const ticket = "window fixed on mid at OFFSET width 1200 sill 1000";
    const servery = "opening on mid at OFFSET width 1200";
    for (const o of [ticket, servery]) {
      expect(found(partition(o)), o).toEqual([]);
      // Half of the opening in front of the desk (1300 to 3700) still serves; less does not.
      expect(found(partition(o, 3700)), o).toEqual([]);
      expect(found(partition(o, 3710)), o).toHaveLength(1);
    }
    expect(found(partition("door on mid at OFFSET width 900"))).toHaveLength(1);
    expect(found(partition("window fixed on mid at OFFSET width 1200 sill 1200"))).toEqual([]);
    expect(found(partition("window fixed on mid at OFFSET width 1200 sill 1250"))).toHaveLength(1);
  });

  it("is quiet over a wall low enough to serve over", () => {
    const low = (height: number) =>
      partition("").replace("partition thickness 100", `partition thickness 100 height ${height}`);
    for (const [height, n] of [
      [1100, 0],
      [1200, 0],
      [1250, 1],
    ] as const) {
      expect(found(low(height)), `${height}`).toHaveLength(n);
      expect(repair(low(height)).changes.length, `${height}`).toBe(n);
    }
  });

  it("at an outside window it warns, attaches no fix, and repair leaves the desk as it stands", () => {
    const kiosk = (sill: number) =>
      room(
        "furniture reception_desk in r anchor top flush size 2400x900",
        `window on r.top at center width 1200 sill ${sill}`,
      );
    const [hit] = found(kiosk(1000));
    expect(hit!.fixes ?? []).toEqual([]);
    expect(hit!.hints!.join(" ")).toContain("expect W_FIXTURE_BACK_TO_ROOM");
    const kept = repair(kiosk(1000));
    expect(kept.changes).toEqual([]);
    expect(kept.unresolved.map((u) => u.reason).join()).toContain("outside window");
    // Too high to serve through: an ordinary wall.
    expect(found(kiosk(1500))[0]!.fixes).toHaveLength(1);
  });

  it("a hatch and an `against` desk read the same in all eight orientations", () => {
    for (const how of EIGHT) {
      const placed = (opening: string, desk: string) => `plan "P" {
  component Office() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    wall id=mid partition thickness 100 { (4000,0) (4000,5000) }
    room id=a at (0,0) size 4000x5000 label "Tickets" uses office
    room id=b at (4000,0) size 4000x5000 label "Hall" uses office
    ${opening}
    furniture reception_desk ${desk}
  }
  place Office() as west at (20000,20000) ${how}
}`;
      const against = "against wall mid offset 2500 size 2400x900 in a";
      const ticket = "window fixed on mid at 2500 width 1200 sill 1000";
      for (const desk of ["at (3050,1300) size 900x2400 rotate 90", against]) {
        expect(found(placed(ticket, desk)), `${how} ${desk}`).toEqual([]);
        expect(found(placed("", desk)), `${how} ${desk}`).toHaveLength(1);
      }
      const [hit] = found(placed("", against));
      const written = /`(at \(x,y\) size [^`]+)`/.exec(hit!.hints![0]!)![1]!;
      const was = desks(placed("", against))[0]!;
      const fixed = placed("", written.replace("(x,y)", "(3050,1300)"));
      expect(found(fixed), `${how} ${written}`).toEqual([]);
      expect(desks(fixed)[0]!.size, how).toEqual(was.size);
      expect(desks(fixed)[0]!.at, how).toEqual(was.at);
    }
  });

  it("stands across a cased opening as a counter does: no blocked doorway, and repair leaves it", () => {
    const src = partition("opening on mid at OFFSET width 1000");
    expect(lint(src).filter((d) => d.code === "W_DOORWAY_BLOCKED")).toEqual([]);
    expect(lint(src.replace("reception_desk", "sofa")).some((d) => d.code === "W_DOORWAY_BLOCKED")).toBe(true);
    expect(repair(src).changes).toEqual([]);
  });

  it("a desk with a `clear` zone gets no fix, as its zones would turn with it", () => {
    const src = room("furniture reception_desk in r anchor top flush size 2400x900 clear front 900");
    const [hit] = found(src);
    expect(hit!.fixes ?? []).toEqual([]);
    expect(hit!.hints!.join(" ")).toContain("`clear` zones turn with it");
    expect(repair(src).changes).toEqual([]);
    // What the fix would have raised.
    const turned = src.replace("size 2400x900", "size 2400x900 rotate 180");
    expect(lint(turned).some((d) => d.code === "W_FURN_CLEAR_FRONT")).toBe(true);
  });

  it("the statement offered for a missing desk puts its staff side at the wall, in a rectangle and an L", () => {
    for (const shape of [
      "at (0,0) size 6000x5000",
      "polygon (0,0) (6000,0) (6000,3000) (3500,3000) (3500,5000) (0,5000)",
    ]) {
      const ring = shape.startsWith("polygon") ? shape.slice(8) : "(0,0) (6000,0) (6000,5000) (0,5000)";
      const src = (more: string) => `plan "P" {
  grid 50
  wall exterior thickness 200 { ${ring} close }
  room id=r ${shape} label "Lobby with Reception Desk" uses office
  ${more}
}`;
      const missing = lint(src("")).filter((d) => d.code === "W_LABEL_PIECE_MISSING");
      expect(missing, shape).toHaveLength(1);
      const statement = /`(furniture reception_desk [^`]+)`/.exec(missing[0]!.hints!.join(" "))![1]!;
      const pasted = src(statement);
      expect(found(pasted), statement).toEqual([]);
      const desk = desks(pasted)[0]!;
      expect(desk.at.y, statement).toBe(100); // flush with the wall at the top
      expect(chairOf(desk).y, statement).toBeLessThan(0);
      expect(lint(pasted).some((d) => d.code === "W_LABEL_PIECE_MISSING")).toBe(false);
    }
  });

  it("does not judge a desk with only an end at the wall, between two walls, or clear of them", () => {
    const quiet = [
      "at (100,2000) size 2400x900", // an end
      "at (100,2000) size 2400x900 rotate 180",
      "at (100,2000) size 1200x1200", // an end, on a square size
      "in r centered size 2400x900",
      "at (1800,420) size 2400x900", // 420 mm off the wall's centreline
    ];
    for (const q of quiet) expect(found(room(`furniture reception_desk ${q}`)), q).toEqual([]);
    expect(found(room("furniture reception_desk at (1800,300) size 2400x900"))).toHaveLength(1);
    const alcove = room(
      "furniture reception_desk at (1800,100) size 2400x900",
      "wall partition thickness 100 { (1500,1050) (4500,1050) }",
    );
    expect(found(alcove)).toEqual([]);
  });

  it("names a turn stated by `facing`, and attaches no fix to it", () => {
    const src = room(
      "furniture id=s sofa at (2000,3900) size 2000x900\n  furniture reception_desk at (1800,100) size 2400x900 facing s",
    );
    const [hit] = found(src);
    expect(hit!.hints!.join(" ")).toContain("`rotate 180` in place of its `facing`");
    expect(hit!.fixes ?? []).toEqual([]);
    expect(found(src.replace("facing s", "rotate 180"))).toEqual([]);
  });

  it("judges each storey", () => {
    const level = (n: number, turn: number) => `level ${n} {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
    room id=r${n} at (0,0) size 6000x5000 label "大堂" uses office
    furniture reception_desk in r${n} anchor top flush size 2400x900 rotate ${turn} label "接待"
  }`;
    const hits = found(`plan "P" {\n  ${level(0, 180)}\n  ${level(1, 0)}\n}`);
    expect(hits.map((d) => d.message)).toEqual([
      'Fixture "接待" has the side visitors come to at the wall on its top side.',
    ]);
  });

  it("repair turns the desk half round, and leaves one that faces its visitors or serves through the wall", () => {
    const fixed = repair(room("furniture reception_desk in r anchor top flush size 2400x900"));
    expect(fixed.changes.map((c) => [c.kind, c.fromRotate, c.toRotate])).toEqual([["rotated", 0, 180]]);
    expect(found(fixed.source)).toEqual([]);
    for (const right of [
      room("furniture reception_desk in r anchor top flush size 2400x900 rotate 180"),
      partition("window fixed on mid at OFFSET width 1200 sill 1000"),
    ]) {
      const r = repair(right);
      expect([r.changes, r.unresolved]).toEqual([[], []]);
    }
  });

  it("the neighbouring pieces keep their own side: a bar's stools face the room", () => {
    const bar = (turn: number) =>
      found(room(`furniture bar_counter at (1800,100) size 1800x600 rotate ${turn}`)).length;
    const shelf = (turn: number) => found(room(`furniture bookshelf at (1800,100) size 900x300 rotate ${turn}`)).length;
    expect([bar(0), bar(180), shelf(0), shelf(180)]).toEqual([0, 1, 0, 1]);
  });
});
