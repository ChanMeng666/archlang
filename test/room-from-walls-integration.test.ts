/** Room measurement across the wall, drawing and source readers (RM9.702B). */
import { expect, it } from "vitest";
import { BUILTIN_REGISTRY, compile, describe, lint, parse, resolvePlan } from "../src/index.js";
import { statementReads } from "../src/cursor-reads.js";
import { drawBudgetDiagnostic, drawUnits } from "../src/draw-budget.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";
import { haus, survey } from "./helpers/wall-survey.js";

const claim = 'room id=hall from walls at (1000,1000) label "Flur"';
const measured = (room = claim) => haus(survey(true) + "\n" + room);

const entrance = "\ndoor on w_aussenflur at 3535 width 1010 hinge near end";
const hall = measured(claim + entrance);
// Tape 7520 × 8000. Half thicknesses left/top/bottom 360, right 330.
const axes = haus(survey(false) + '\nroom id=hall at (360,360) size 6830x7280 label "Flur"' + entrance);

it("selects the floor after converting measured faces to their shared axes", () => {
  const drawing = compile(hall);
  expect(drawing.errors).toEqual([]);
  const explicit = compile(axes);
  expect(explicit.errors).toEqual([]);
  expect(drawing.svg).toBe(explicit.svg);
});

it("reports the same room and entrance as the hand-sized hall", () => {
  expect(describe(hall)).toEqual(describe(axes));
});

it("checks access through the measured wall against the explicit room", () => {
  expect(compile(hall).errors).toEqual([]);
  expect(lint(hall)).toEqual(lint(axes));
});

it("records all four measured walls as supports of the selected room", () => {
  expect(describe(hall, { facts: ["depends"] }).depends?.elements.find((e) => e.id === "hall")?.on).toEqual([
    "w_aussenflur",
    "w_aussenkueche",
    "w_aussenkuecheflur",
    "w_aussenterasse",
  ]);
});

it("charges the six corners and the labelled floor exactly once at the drawing boundary", () => {
  const src = `plan "L" {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,2000) (3000,2000) (3000,4000) (0,4000) close }
    ${claim} floor tile
  }`;
  const { ir, diagnostics } = resolvePlan(src);
  expect(diagnostics).toEqual([]);
  const room = ir?.elements.find((e) => e.kind === "room");
  if (!ir || !room) throw new Error("Missing L-shaped room");
  // Six vertices, floor, hatch, two stamp lines and two possible leader marks.
  expect(drawUnits(room, BUILTIN_REGISTRY)).toBe(12);
  const withoutRoom = resolvePlan(src.replace(claim + " floor tile", "")).ir;
  if (!withoutRoom) throw new Error("Missing walls");
  const walls = { units: 0 };
  expect(drawBudgetDiagnostic([{ ir: withoutRoom }], BUILTIN_REGISTRY, undefined, 0, walls)).toBeUndefined();
  const left = { units: 0 };
  expect(drawBudgetDiagnostic([{ ir }], BUILTIN_REGISTRY, undefined, 0, left)).toBeUndefined();
  expect(walls.units - left.units).toBe(12);
  expect(drawBudgetDiagnostic([{ ir }], BUILTIN_REGISTRY, undefined, left.units)).toBeUndefined();
  expect(drawBudgetDiagnostic([{ ir }], BUILTIN_REGISTRY, undefined, left.units + 1)?.code).toBe("E_DRAWING_LIMIT");
});

it("checks both the point and the resolved room's label against the model range", () => {
  const limit = MODEL_RANGE_MM;
  const label = (x: number) => measured(claim + ` at (${x},1000)`);
  const point = (x: number) => measured(claim.replace("(1000,1000)", `(${x},1000)`));
  const errors = (src: string) =>
    compile(src)
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code);
  expect(errors(label(limit))).toEqual([]);
  expect(errors(label(limit + 1))).toEqual(["E_OUT_OF_RANGE"]);
  expect(errors(point(-limit))).toEqual(["E_ROOM_NOT_ENCLOSED"]);
  expect(errors(point(-limit - 1))).toEqual(["E_OUT_OF_RANGE"]);
});

it("reads both seed coordinates before the label and its pin, in written order", () => {
  const src = measured('room id=hall from walls at (sx,sy) label "Flur" at (lx,ly)');
  const { plan, diagnostics } = parse(src);
  expect(diagnostics).toEqual([]);
  const room = plan?.body.find((s) => s.kind === "room");
  if (!room) throw new Error("Missing room statement");
  expect(statementReads(room)?.exprs.map((e) => (e.t === "ref" ? e.name : e.t))).toEqual([
    "sx",
    "sy",
    "str",
    "lx",
    "ly",
  ]);
});
