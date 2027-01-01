/** A demolished wall cannot obstruct a jamb or support a free end (RM9.827). */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld, repair, suggestTopology } from "../src/index.js";
import { codes, lintCodes } from "./helpers/diag.js";
import { openingsOf, paste, plan } from "./helpers/opening-moves.js";
import { CORNER } from "./tables/corner-window-plans.js";
import { NIB_HOSTS } from "./tables/open-crossing-plans.js";

const room = "room id=r at (0,0) size 4000x4000";
const ring = "walls from rooms exterior 200 partition 100";
const old = "wall partition thickness 100 status demolish { (2000,0) (2000,4000) }";
const door = "door on r.bottom at center width 900";
const remodel = (...lines: string[]) => plan("P", room, ring, ...lines);

it("keeps the entrance centred on the exterior and draws the demolished partition dashed", () => {
  const src = remodel(old, door);
  const out = compile(src);
  expect(out.diagnostics).toEqual([]);
  expect([...out.scene!.walls!]).toMatchObject([
    { category: "exterior", openings: [{ at: { x: 2000, y: 4000 }, width: 900 }] },
    { status: "demolish", openings: [] },
  ]);
  expect(out.scene!.nodes.filter((n) => n.layer === "wallFill" && n.lineType === "dashed")).toHaveLength(1);
  expect(describe(src).access?.edges).toMatchObject([{ kind: "door", between: ["exterior", "r"] }]);
  expect(lint(src)).toEqual([]);
  expect(repair(src).changes).toEqual([]);
  expect(suggestTopology(src)).toEqual([]);
});

it.each([
  ["door", old],
  ["opening", old.replace("(2000,0)", "(400.25,0)")],
  ["window", old.replace("(2000,4000)", "arc (2000,4000) radius 4000 cw")],
])("checks the %s against the same partition when retained", (kind, wall) => {
  const cut = kind === "window" ? "window on r.top width 900" : door.replace("door", kind);
  const src = remodel(wall, cut);
  expect(codes(src)).toEqual([]);
  expect(openingsOf(src)).toMatchObject([{ kind, at: { x: 2000, y: kind === "window" ? 0 : 4000 } }]);
  expect(lintCodes(src)).not.toContain("W_OPENING_AT_JUNCTION");
  expect(codes(remodel(wall.replace("demolish", "existing"), cut))).toEqual(["E_OPENING_NIB"]);
});

it("reports the demolished host when a second demolished wall is close to the jamb", () => {
  const src = plan(
    "Removal",
    room,
    "wall id=host exterior thickness 200 status demolish { (0,4000) (4000,4000) }",
    "wall id=branch partition thickness 100 status demolish { (2550,0) (2550,4000) }",
    "opening on r.bottom at center width 900",
  );
  expect(codes(src)).toEqual(["E_OPENING_ON_DEMOLISHED_WALL"]);
  expect(codes(src.replaceAll("demolish", "existing"))).toEqual(["E_OPENING_NIB"]);
});

it("keeps the demolished host refusal and checks each remaining length separately", () => {
  expect(codes(remodel(old, "door on partition_1 at center width 900"))).toEqual(["E_OPENING_ON_DEMOLISHED_WALL"]);
  const upper = old.replace("(2000,4000)", "(2000,2000)");
  const lower = "wall id=rest partition thickness 100 { (2000,2000) (2000,4000) }";
  expect(codes(remodel(upper, lower, "window on r.top width 900"))).toEqual([]);
  expect(codes(remodel(upper, lower, door))).toEqual(["E_OPENING_NIB"]);
});

it.each([900, 800])("quotes the nearest legal centre for a %i mm door using only the new wall", (width) => {
  const kept = "wall id=kept partition thickness 100 status new { (2400,3000) (2400,4000) }";
  const src = remodel(old, kept, door.replace("900", String(width)));
  const [d] = compile(src).diagnostics;
  expect(d?.code).toBe("E_OPENING_NIB");
  expect(d?.message).toContain('wall "kept"');
  // The right jamb is exactly one nib from the new face.
  const x = 2400 - 50 - 100 - width / 2;
  expect(d?.hints?.[0]).toContain(`on r.bottom at ${x} from start`);
  expect(d?.fixes).toHaveLength(1);
  const fixed = paste(src, d!.fixes![0]!);
  expect(codes(fixed)).toEqual([]);
  expect(openingsOf(fixed)).toMatchObject([{ at: { x, y: 4000 }, width }]);
  expect(lintCodes(fixed)).not.toContain("W_OPENING_AT_JUNCTION");
  expect(codes(fixed.replace(`at ${x} from start`, `at ${x + 1} from start`))).toEqual(["E_OPENING_NIB"]);
});

it("uses the same clear length for a named wall's out-of-range fix", () => {
  const src = plan(
    "Track",
    "wall id=f exterior thickness 200 { (0,0) (4000,0) }",
    "wall id=z partition thickness 100 status demolish { (3700,1000) (3700,0) }",
    "window on f at 4500 width 900",
  );
  const [d] = compile(src).diagnostics;
  expect(d?.code).toBe("E_ATTACH_POS_RANGE");
  const fixed = paste(src, d!.fixes![0]!);
  expect(codes(fixed)).toEqual([]);
  expect(openingsOf(fixed)).toMatchObject([{ at: { x: 3550, y: 0 } }]);
  expect(lintCodes(fixed)).not.toContain("W_OPENING_AT_JUNCTION");
});

it("keeps both corner windows when a third wall at their corner comes down", () => {
  const diagonal = "wall id=z partition thickness 100 status demolish { (6000,0) (4000,2000) }";
  const src = CORNER.replace("  door", diagonal + "\n  door");
  expect(codes(src)).toEqual([]);
  expect(
    describe(src)
      .windows.map((w) => w.id)
      .sort(),
  ).toEqual(["e", "n"]);
  expect(codes(src.replace("demolish", "existing"))).toEqual(["E_WINDOW_CORNER", "E_WINDOW_CORNER"]);
});

it("a demolished continuation cannot hide a free end beside an open boundary", () => {
  const tail = "wall id=z partition thickness 100 status demolish { (1000,3000) (3000,3000) }";
  const src = NIB_HOSTS.stemAtFreeEnd.replace("  door between", tail + "\n  door between");
  const [d] = compile(src).diagnostics;
  expect(d?.code).toBe("E_OPENING_NIB");
  expect(d?.message).toContain("free end");
  expect(codes(paste(src, d!.fixes![0]!))).toEqual([]);
  expect(codes(src.replace("demolish", "existing"))).toEqual([]);
});

it("checks a shared wall in the local frame of each imported storey instance", () => {
  const unit = plan(
    "Unit",
    'room id=a at (0,0) size 2000x4000 label ""',
    'room id=b right-of a size 2000x4000 label "北"',
    ring,
    "wall id=old partition thickness 100 status demolish { (0,2000) (2000,2000) }",
    "door between a and b at center width 900",
  );
  const src = plan(
    "Levels",
    'import "unit.arch" as unit',
    "level 0 { place unit() as one at (0,0) }",
    "level 1 { place unit() as two at (9000,8000) rotate 90 mirror x }",
  );
  const out = compile(src, { world: makeVirtualWorld({ "unit.arch": unit }) });
  expect(out.errors).toEqual([]);
  expect(out.pages!.map((p) => p.scene!.walls!.flatMap((w) => w.openings.map((o) => o.at)))).toEqual([
    [{ x: 2000, y: 2000 }],
    [{ x: 7000, y: 6000 }],
  ]);
});
