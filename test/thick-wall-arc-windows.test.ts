/** A curved window looks farther only when both thick wall faces miss the floor (RM9.743). */
import { expect, it } from "vitest";
import { windowServesRoom } from "../src/analyze/connector-checks.js";
import { roomsAtOpening } from "../src/analyze/connector-facts.js";
import { connectorFaces } from "../src/analyze/connectors.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { compile, describe } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { habitableNoWindow } from "../src/lint/rules/room-contents.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { resolvePlan } from "../src/resolve-full.js";

const shell = `wall id=shell exterior thickness 400 {
  (0,0) (6000,0) (6000,4000) (4000,4000) arc (2000,4000) radius 1000 cw (0,4000) close
}`;
const traced = `room id=r_live polygon (0,0) (6000,0) (6000,4000) (3700,4000) (3500,4500) (3000,4700) (2500,4500) (2300,4000) (0,4000) label "Living"`;
const glazing = "window id=w_bay at (3000,5000) width 1200 wall shell";

function checkWindow(src: string, lit: string, dark?: string) {
  expect(compile(src).errors, src).toEqual([]);
  const ir = resolvePlan(src).ir!;
  const skipped: string[] = [];
  const ctx = buildLintContext(ir, DEFAULT_RULESET, [habitableNoWindow], undefined, (reason) => skipped.push(reason));
  const w = ctx.windows[0]!;
  const tol = ctx.rules.tolMm;
  // Ensure that no ordinary contact short-circuits the curved-window reader.
  expect(roomsAtOpening(w, ctx.roomRects, tol).reached).toEqual([]);
  expect(describe(src).windows[0]!.room).toBe(lit);
  expect(buildingLight([ir], tol)[0]!.windows[0]!.rooms.map((r) => r.room)).toEqual([lit]);
  expect(ctx.rooms.filter((r) => windowServesRoom(w, r.id, ctx.roomRects, tol, ctx.wallSegs)).map((r) => r.id)).toEqual(
    [lit],
  );
  const warnings = habitableNoWindow.check(ctx);
  expect(skipped).toEqual([]);
  expect(warnings).toHaveLength(dark ? 1 : 0);
  if (dark) expect(warnings[0]!.hints![0]).toContain(`\`${dark}\``);
  return { w, ctx, tol };
}

it.each([0, 90, 180, 270])("finds the floor 300 mm inside the arc after a %i degree turn", (turn) => {
  for (const mirror of [false, true]) {
    const src = `plan "Trace" {
component Bay() {
${shell}
${traced}
door id=d_front on shell at 3000 width 900 swing in
${glazing}
}
place Bay() as bay at (8000,8000)${turn ? ` rotate ${turn}` : ""}${mirror ? " mirror x" : ""}
}`;
    checkWindow(src, "bay.r_live");
  }
});

it("keeps the near floor even when the deeper probe finds a room declared first", () => {
  const src = `plan "Shallow" {
${shell}
room id=rear at (2000,3600) size 2000x1100 uses living
room id=front at (2500,4700) size 1000x99 uses living
${glazing}
}`;
  const { w, ctx, tol } = checkWindow(src, "front", "rear");
  const floors = (depth: number | "beyond") =>
    connectorFaces(w, ctx.roomRects, undefined, depth)!.flatMap((f) => f.holders);
  expect(floors(tol)).toEqual(["front"]);
  expect(floors("beyond")).toEqual(["rear"]);
});

it("does not join a door to a floor 100 mm behind the wall face", () => {
  const src = `plan "Door" {
${shell}
${traced}
door id=d at (3000,5000) width 900 wall shell
}`;
  expect(compile(src).errors).toEqual([]);
  const d = describe(src);
  expect(d.doors[0]!.between).toEqual(["exterior"]);
  expect(d.access.entrances).toEqual([]);
});
