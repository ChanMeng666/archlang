/** A demolished roof stays drawn but supplies no ceiling for headroom, WoFlV, openings or stairs on either storey.
 *  A room with no other roof on its storey says that is why it has no figures. */
import { expect, it } from "vitest";
import { carriedRoofs, compile, describe, lintWithCoverage, makeVirtualWorld, resolvePlan } from "../src/index.js";
import { placed } from "./tables/ring-by-roof-plans.js";
import { GABLE_ATTIC, SECTION_ATTIC, STAIRS_ATTIC, TWO_OWN_ROOFS } from "./tables/roof-storeys-plans.js";
import { ringed } from "./tables/room-past-roof-plans.js";

const old = "roof overhang 600 ridge x pitch 26 ceiling 900 status demolish";
const replacement = "roof overhang 600 ridge x pitch 30 ceiling 900 status new";
const room = 'room id=attic at (100,100) size 7800x4800 label "Attic" uses bedroom';
const shell = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
const attic = (roofs: string) => `plan "Remodel" {
  units mm
  level 1 height 2600 {
    ${shell}
    ${room}
    window id=w at (2500,0) width 1000 sill 400 head 2400
    ${roofs}
  }
  level 2 height 2400 {
    room id=upper at (100,100) size 7800x4800 uses storage
  }
}
`;

// Leave UTF-16 positions alone so findings, related spans and edits can be compared in full.
const withoutOld = (src: string) => src.replace(/roof [^\n]*status demolish/g, (s) => " ".repeat(s.length));

function read(source: string, frame?: readonly [0 | 90, boolean]) {
  const { src, modules } = frame ? placed(source, ...frame) : { src: source, modules: {} };
  const opts = { world: makeVirtualWorld(modules) };
  const c = compile(src, { ...opts, overlays: ["headroom", "woflv"], noCache: true });
  expect(c.errors).toEqual([]);
  const d = describe(src, { ...opts, facts: ["headroom", "woflv", "stairs"] });
  const { coverage, diagnostics } = lintWithCoverage(src, opts);
  const levels = resolvePlan(src, opts).levels.map((l) => l.ir);
  return {
    facts: d.levels!.map(({ headroom, woflv, stairs }) => ({ headroom, woflv, stairs })),
    drawings: c.pages!.map(({ scene }) => ({
      contours: scene.nodes.filter((n) => n.layerName === "A-CLNG-HGHT"),
      table: scene.nodes.filter((n) => n.layerName === "A-AREA-WOFL"),
    })),
    // A roof's generated id and source position depend on its siblings.
    carried: carriedRoofs(levels).map(({ roof, ...record }) => ({ ...record, status: roof.status })),
    warnings: c.diagnostics,
    diagnostics,
    coverage,
  };
}

/** `bare`, a reading without the old roof, with why `room` of its lowest storey has no figures put down to that roof. */
function putDownToOldRoof(bare: ReturnType<typeof read>, room: string): ReturnType<typeof read> {
  const [{ headroom, woflv, ...rest }, ...above] = bare.facts as [(typeof bare.facts)[0], ...typeof bare.facts];
  const why = "roof-demolished" as const;
  const facts = {
    ...rest,
    headroom: { ...headroom!, rooms: headroom!.rooms.map((r) => (r.id === room ? { ...r, omitted: why } : r)) },
    woflv: { ...woflv!, rooms: woflv!.rooms.map((r) => (r.id === room ? { ...r, withheld_by: [why] } : r)) },
  };
  return { ...bare, facts: [facts, ...above] };
}

for (const frame of [undefined, [90, false], [0, true], [90, true]] as const) {
  it(`26° out, 30° in, in either order, on both floors (${frame ?? "as written"})`, () => {
    for (const roofs of [
      [old, replacement],
      [replacement, old],
    ]) {
      const src = attic(roofs.join("\n    "));
      const only = read(withoutOld(src), frame);
      // 7.8 × (4.8 − 2 × 1.1 / tan 30°) above 2 m, plus half the two 1 m bands.
      expect(only.facts[0]!.headroom!.rooms[0]!.bands?.from_2_m2).toBe(7.72);
      expect(only.facts[0]!.woflv!.totals.counted_m2).toBe(21.23);
      expect(only.drawings[0]!.contours.filter((n) => n.prim.t === "line")).toHaveLength(4);
      expect(only.drawings[0]!.table.length).toBeGreaterThan(0);
      expect(only.carried).toHaveLength(1);
      expect(only.facts[1]!.headroom!.rooms[0]!.unlined).toBe(true);
      expect(read(src, frame)).toEqual(only);
    }
  });
}

it("two linings that stay still conflict", () => {
  const both = read(attic(`${old.replace("demolish", "existing")}\n    ${replacement}`));
  expect(both.facts[0]!.headroom!.rooms[0]!.omitted).toBe("overlapping-ceilings");
  expect(both.warnings.map((d) => d.code)).toContain("W_HEADROOM_NOT_DRAWN");
});

it("keeps the skylight on its old plane in the list but out of the replacement's checks", () => {
  const window = "roof_window id=glass at (2000,1500) width 780 length 980 status demolish";
  const src = attic(`${replacement}\n    ${old}\n    ${window}`);
  const listed = (s: string) => describe(s).levels![0]!.roof_windows![0]!;
  const alone = listed(attic(`${old}\n    ${window}`));
  expect(listed(src)).toEqual({ ...alone, roof: "roof_2", status: "demolish" });
  expect(read(src)).toEqual(read(withoutOld(src.replace(window, " ".repeat(window.length)))));
});

it("no lining, only the reason for it, including the curved room fallback for the overlay warning and table", () => {
  const tub = attic(old).replace(room, "room id=tub circle at (3000,2000) radius 1000");
  for (const src of [attic(old), tub]) {
    const bare = read(withoutOld(src));
    // A curved room is not measured for its shape, whatever is over it.
    expect(read(src)).toEqual(src === tub ? bare : putDownToOldRoof(bare, "attic"));
    // Keep the outline and its own ridge on the drawing even without any ceiling.
    const roofInk = (s: string) =>
      compile(s, { overlays: ["headroom"] }).pages![0]!.scene.nodes.filter((n) => n.layerName === "A-ROOF");
    expect(roofInk(src)).toEqual(roofInk(src.replace(" status demolish", "")));
  }
});

it("a demolished outline or partial lining upstairs cannot mask the roof below", () => {
  for (const roof of [
    "roof polygon (0,0) (9000,0) (9000,7000) (0,7000)",
    "wall id=bay partition thickness 100 { (500,500) (4000,500) (4000,3000) (500,3000) close }\n" +
      "    roof overhang 100 wall bay rise right pitch 30 ceiling 900",
  ]) {
    const src = ringed("at (0,1552) size 9000x3896", `    ${roof} status demolish\n`);
    expect(read(src)).toEqual(read(withoutOld(src)));
  }
});

it("a demolished roof written by its edges, on a ring of its own, supplies nothing either", () => {
  const byEdges = "roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave verge eave verge pitch 26 eaves 1200";
  const src = attic(`${byEdges} status demolish\n    ${replacement}`);
  const only = read(withoutOld(src));
  expect(only.carried).toHaveLength(1);
  expect(read(src)).toEqual(only);
  // The same roof kept is a second lining.
  expect(read(src.replace("status demolish", "status existing"))).not.toEqual(only);
});

it.each([
  ["gable ends", SECTION_ATTIC, "W_EXTERIOR_RING_OPEN", "up"],
  ["empty strips", ringed("at (0,1552) size 9000x3896"), "W_FLOOR_UNASSIGNED", "living"],
])("the old roof cannot close %s", (_, plan, code, under) => {
  const src = plan.replace(/roof overhang.*/, "$& status demolish");
  const bare = read(withoutOld(src));
  expect(bare.diagnostics.map((d) => d.code)).toContain(code);
  expect(read(src)).toEqual(putDownToOldRoof(bare, under));
});

for (const [name, plan, codes] of [
  ["room past the roof", GABLE_ATTIC.replace("pitch 37", "pitch 32"), ["W_ROOM_PAST_ROOF"]],
  ["stair arrivals", STAIRS_ATTIC, ["W_STAIR_HEADROOM_LOW", "W_STAIR_PAST_ROOF"]],
  ["a replacement on each floor", TWO_OWN_ROOFS, []],
] as const) {
  it(`reads the replacement alone for ${name}`, () => {
    // Keep the eaves extent and ridge axis fixed so the sheet scale and label obstacles stay the same.
    const src = plan.replace(/roof overhang.*/g, (roof) =>
      [roof.replace(/pitch .*/, "pitch 26 ceiling 900 status demolish"), `${roof} status new`].join("\n    "),
    );
    const only = read(withoutOld(src));
    for (const code of codes) expect(only.diagnostics.map((d) => d.code)).toContain(code);
    expect(read(src)).toEqual(only);
  });
}
