/** A roof that comes out: it may be written on walls that come out with it, and a room with no other roof reads
 *  `roof-demolished` instead of `no-lining` (`src/analyze/carried-roof.ts`, `onlyRemovedOver`). */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, resolvePlan, type RRoof } from "../src/index.js";

const OLD = "wall id=old exterior thickness 200 status demolish { (0,0) (8000,0) (8000,5000) (0,5000) close }";
const SIDES = ["(0,0) (8000,0)", "(8000,0) (8000,5000)", "(8000,5000) (0,5000)", "(0,5000) (0,0)"];
const sides = (gone: readonly number[]) =>
  SIDES.map(
    (run, i) => `wall id=w${i} exterior thickness 200${gone.includes(i) ? " status demolish" : ""} { ${run} }`,
  ).join("\n  ");
const NEW = "wall id=new exterior thickness 200 status new { (0,0) (9000,0) (9000,5000) (0,5000) close }";
const PITCH = "ridge x pitch 30 ceiling 900";
const attic = (...lines: string[]) => `plan "改造" {
  units mm
  height 2600
  ${lines.join("\n  ")}
}
`;
const ROOM = 'room id=a at (100,100) size 7800x4800 label "" uses bedroom';

const errors = (src: string) =>
  compile(src, { noCache: true }).diagnostics.flatMap((d) => (d.severity === "error" ? [d.code] : []));
const headroom = (src: string) => describe(src, { facts: ["headroom"] }).headroom!.rooms;
const overlay = (src: string) => {
  const c = compile(src, { overlays: ["headroom"], noCache: true });
  expect(c.errors).toEqual([]);
  return {
    lines: c.scene!.nodes.filter((n) => n.layerName === "A-CLNG-HGHT").length,
    warnings: c.diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN"),
  };
};

suite("the walls an old roof is written on", () => {
  it.each([
    ["the old ring", OLD, "wall old"],
    ["a list of old walls", sides([0, 1, 2, 3]), "wall (w0,w1,w2,w3)"],
    ["a list where one wall stays", sides([0, 1, 2]), "wall (w0,w1,w2,w3)"],
  ])("%s", (_, walls, host) => {
    const src = (status: string) => attic(walls, `roof overhang 500 ${host} ${PITCH}${status}`);
    expect(errors(src(" status demolish"))).toEqual([]);
    for (const stays of ["", " status existing", " status new"]) expect(errors(src(stays))).toEqual(["E_ROOF_WALL"]);

    // The same outline and planes as on walls that stay.
    const ring = (s: string) => resolvePlan(s).ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
    const kept = ring(attic(walls.replaceAll(" status demolish", ""), `roof overhang 500 ${host} ${PITCH}`));
    const gone = ring(src(" status demolish"));
    expect(gone.ring).toEqual(kept.ring);
    expect(gone.surfaces).toEqual(kept.surfaces);
  });

  it("the old roof on the old walls and the new one on the new walls stand in one plan", () => {
    const src = attic(
      OLD,
      NEW,
      ROOM,
      `roof overhang 500 wall old ${PITCH} status demolish`,
      `roof overhang 500 wall new ${PITCH} status new`,
    );
    expect(errors(src)).toEqual([]);
    expect(lint(src).map((d) => d.code)).not.toContain("W_ROOF_CONFLICT");
    const only = src.replace(/roof [^\n]*status demolish/, "");
    expect(headroom(src)).toEqual(headroom(only));
    expect(headroom(src)[0]!.omitted).toBeUndefined();
  });

  it("two old roofs at different heights over one line of old walls are still compared", () => {
    const twin = OLD.replace("id=old", "id=twin");
    const roofs = ["old ridge x pitch 30", "twin ridge x pitch 40"].map(
      (r) => `roof overhang 500 wall ${r} status demolish`,
    );
    const src = attic(OLD, twin, ...roofs);
    expect(errors(src)).toEqual([]);
    expect(lint(src).map((d) => d.code)).toContain("W_ROOF_CONFLICT");
  });

  it("a mistyped old wall is answered with the nearest id, for an old roof alone", () => {
    const hints = (src: string) =>
      compile(src, { noCache: true })
        .diagnostics.filter((d) => d.code === "E_ROOF_WALL")
        .map((d) => `${d.message} ${d.hints?.join() ?? ""}`)
        .join();
    const closed = OLD.replace("id=old", "id=oldshell");
    const one = (status: string) => hints(attic(closed, `roof overhang 500 wall oldshel ${PITCH}${status}`));
    expect(one(" status demolish")).toContain("oldshell");
    expect(one("")).not.toContain("oldshell");
    const open = sides([0, 1, 2, 3]).replace("id=w3", "id=westwall");
    const list = (status: string) => hints(attic(open, `roof overhang 500 wall (w0,w1,w2,westwal) ${PITCH}${status}`));
    expect(list(" status demolish")).toContain("westwall");
    expect(list("")).not.toContain("westwall");
  });

  it("the old wall an old roof depends on is found under `wall_status`", () => {
    const d = describe(attic(OLD, ROOM, `roof overhang 500 wall old ${PITCH} status demolish`), { facts: ["depends"] });
    const row = d.depends!.elements.find((e) => e.kind === "roof")!;
    expect(row).toMatchObject({ on: ["old"], hostWallId: "old" });
    expect(d.depends!.elements.map((e) => e.id)).not.toContain("old");
    expect(d.wall_status!.walls.map((w) => w.id)).toEqual(["old"]);
  });

  it("an old roof still needs a ring", () => {
    const open = OLD.replace(" close", "");
    expect(errors(attic(open, `roof overhang 500 wall old ${PITCH} status demolish`))).toEqual(["E_ROOF_WALL"]);
    const gap = sides([0, 1, 2, 3]).replace("(0,5000) (0,0)", "(0,5000) (0,10)");
    expect(errors(attic(gap, `roof overhang 500 wall (w0,w1,w2,w3) ${PITCH} status demolish`))).toEqual([
      "E_ROOF_WALL",
    ]);
  });
});

suite("a room whose only roof comes out", () => {
  const ring = OLD.replace(" status demolish", "");
  const gone = `roof overhang 500 wall old ${PITCH} status demolish`;
  const reason = (...lines: string[]) => headroom(attic(...lines)).map((r) => r.omitted);

  it("names the reason, in the headroom and the floor-area facts", () => {
    expect(headroom(attic(ring, ROOM, gone))).toEqual([{ id: "a", omitted: "roof-demolished" }]);
    expect(reason(OLD, ROOM, gone)).toEqual(["roof-demolished"]);
    const { woflv } = describe(attic(ring, ROOM, gone), { facts: ["woflv"] });
    expect(woflv!.rooms).toEqual([{ id: "a", withheld: "coverage", withheld_by: ["roof-demolished"] }]);
  });

  it("only there: another roof, a shape of its own or floor past the old roof keep their reasons", () => {
    expect(reason(ring, ROOM)).toEqual(["no-lining"]);
    expect(reason(ring, ROOM, gone, "roof overhang 500 wall old ridge x pitch 30")).toEqual(["no-lining"]);
    expect(reason(ring, ROOM, gone, "roof polygon (0,0) (8000,0) (8000,5000) (0,5000) eaves 2600")).toEqual([
      "no-lining",
    ]);
    expect(reason(ring, "room id=tub circle at (3000,2000) radius 1000", gone)).toEqual(["curved-room"]);
    expect(reason(ring, "room id=far at (20000,0) size 3000x3000", gone)).toEqual(["no-lining"]);
    // Drawn by its outline, a roof counts only over the whole room, as one that stays does.
    const half = "roof polygon (0,0) (4000,0) (4000,5000) (0,5000) status demolish";
    expect(reason(ring, ROOM, half)).toEqual(["no-lining"]);
    // One that stays over half of it is another roof, and so is an old one a storey lower.
    expect(reason(ring, ROOM, gone, half.replace(" status demolish", " eaves 2600"))).toEqual(["no-lining"]);
    const storeys = `plan "P" {\n  units mm\n  level 0 height 2600 {\n    ${ring}\n    ${ROOM}\n    ${gone}\n  }\n  level 1 height 2600 {\n    ${ROOM}\n  }\n}`;
    expect(describe(storeys, { facts: ["headroom"] }).levels!.map((l) => l.headroom!.rooms[0]!.omitted)).toEqual([
      "roof-demolished",
      "no-lining",
    ]);
    expect(reason(ring, ROOM, half.replaceAll("4000", "8000"))).toEqual(["roof-demolished"]);
  });

  it("draws no line, and warns only where `no-lining` would", () => {
    const old = overlay(attic(ring, ROOM, gone));
    expect(old).toEqual({ lines: 0, warnings: [] });
    const barn = "wall id=barn exterior thickness 200 { (20000,0) (28000,0) (28000,5000) (20000,5000) close }";
    const beside = [
      barn,
      "room id=b at (20100,100) size 7800x4800 uses bedroom",
      `roof overhang 500 wall barn ${PITCH}`,
    ];
    const alone = overlay(attic(...beside));
    const both = overlay(attic(ring, ROOM, gone, ...beside));
    expect(both.lines).toBe(alone.lines);
    expect(both.lines).toBeGreaterThan(0);
    expect(both.warnings).toHaveLength(1);
    expect(both.warnings[0]!.message).toContain("marked `status demolish`");
    expect(both.warnings[0]!.hints!.join()).toContain("`status new`");
    // The hint pasted: a new roof, with its lining, over the same walls.
    const replaced = overlay(attic(ring, ROOM, gone, `roof overhang 500 wall old ${PITCH} status new`, ...beside));
    expect(replaced.warnings).toEqual([]);
  });
});
