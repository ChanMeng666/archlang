/**
 * A width `E_OPENING_NIB` suggests for a hinged or `double` door lets a person through (RM9.1122): pasted, it raises
 * neither `W_PATH_TOO_NARROW` nor `W_DOOR_CLEARANCE`. A leaf 700 mm wide was offered, and leaves 640 mm clear.
 */

import { expect, it } from "vitest";
import { compile, type Diagnostic, lint } from "../src/index.js";
import { paste } from "./helpers/opening-moves.js";

const NARROW = ["W_PATH_TOO_NARROW", "W_DOOR_CLEARANCE"];
const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270", " mirror x"];

/** Two rooms side by side, sharing a wall `h` mm long with 100 mm of wall across each end. `door` stands in it. */
const pair = (h: number, door: string): string => `room id=a at (0,0) size 4000x${h} label "Living"
  room id=b at (4000,0) size 3000x${h} label "Bedroom"
  walls from rooms exterior 200 partition 100
  ${door}
  door on a.left at center width ${Math.min(900, h - 400)}`;
const plan = (body: string): string => `plan "P" {\n  ${body}\n}`;
const refusal = (src: string): Diagnostic => {
  const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
  expect(errors.map((d) => d.code), src).toEqual(["E_OPENING_NIB"]); // biome-ignore format: a table
  return errors[0]!;
};
/** The widths the hints quote, and the plan with the fix applied. */
const offers = (src: string) => {
  const d = refusal(src);
  const widths = [...(d.hints ?? []).join(" ").matchAll(/`[^`]*width (\d+)`/g)].map((m) => Number(m[1]));
  const fixed = d.fixes?.[0] && paste(src, d.fixes[0]);
  return { widths, fixed };
};
const narrow = (src: string) => lint(src).filter((d) => NARROW.includes(d.code ?? ""));

it.each([
  ["hinged", "", 1],
  ["pocket", " pocket", 1],
  ["barn", " barn", 1],
  ["double", " double", 2],
])("a %s door is offered only a width that lets a person through", (_name, kind, leaves) => {
  const least = 760 * leaves;
  let offered = 0;
  // 100 mm of nib and half a wall at each end leave `room` for the door.
  for (const room of [700 * leaves, least - 1, least, least + 40]) {
    const h = room + 400;
    const src = plan(pair(h, `door${kind} between a and b at center width ${h}`));
    const { widths, fixed } = offers(src);
    // A pocket panel has no wall to run into here, whatever the width.
    if (room < least || kind === " pocket") {
      expect({ widths, fixed }, `${room}`).toEqual({ widths: [], fixed: undefined });
      continue;
    }
    offered++;
    expect(widths, `${room}`).toEqual([room]);
    expect(compile(fixed!).errors).toEqual([]);
    expect(narrow(fixed!), `${room}`).toEqual([]);
    // The edge of the rule: a little narrower, and lint refuses it.
    if (room === least) expect(narrow(fixed!.replace(`width ${room}`, `width ${room - leaves - 1}`))).not.toEqual([]);
  }
  expect(offered).toBe(kind === " pocket" ? 0 : 2);
});

it("the widest fit from a jamb distance follows the same rule, and a cased opening keeps 700 mm", () => {
  const jamb = (room: number, kind: string) =>
    offers(plan(pair(room + 400, `${kind} between a and b at 200 from start to jamb width ${room + 150}`))).widths;
  expect(jamb(759, "door")).toEqual([]);
  expect(jamb(760, "door")).toEqual([760]);
  expect(jamb(1519, "door double")).toEqual([]);
  expect(jamb(1520, "door double")).toEqual([1520]);
  const cased = (room: number) =>
    offers(plan(pair(room + 400, `opening between a and b at center width ${room + 400}`))).widths;
  // Its jambs may stand flush with a wall it meets, so it has 200 mm more.
  expect(cased(499)).toEqual([]);
  expect(cased(500)).toEqual([700]);
});

it("holds turned, mirrored, on each storey and in feet", () => {
  for (const frame of FRAMES)
    for (const [room, want] of [
      [759, []],
      [760, [760]],
    ] as const) {
      const inner = pair(room + 400, `door between a and b at center width ${room + 400}`);
      expect(offers(plan(`component c() { ${inner} }\n  place c() as k at (0,0)${frame}`)).widths, frame).toEqual(want);
      const two = plan(`level 1 { ${pair(2000, "door between a and b at center width 900")} }\n  level 2 { ${inner} }`);
      expect(offers(two).widths).toEqual(want);
    }
  // 3 ft 10 in of wall less the 400 mm at its ends is 768 mm, and 3 ft 9 in leaves 743 mm.
  const feet = (h: string) =>
    plan(
      pair(0, `door between a and b at center width ${h}`)
        .replaceAll("x0 ", `x${h} `)
        .replace("width -400", "width 600"),
    );
  expect(refusal(feet("3ft10in")).hints!.join(" ")).toMatch(/`width 768`/);
  expect(refusal(feet("3ft9in")).hints!.join(" ")).not.toMatch(/width \d/);
});

it("reads the width offered, not the `leaf` or the `clear opening` the door writes for a wider one", () => {
  const hints = (room: number, sizes: string): string[] =>
    refusal(plan(pair(room + 400, `door between a and b at center width ${room + 400} ${sizes}`))).hints!;
  // The leaf of 1000 has to come down with the doorway, so it lets nobody through a narrower one.
  for (const sizes of ["leaf 1000", "clear opening 900"]) expect(hints(759, sizes).join()).not.toMatch(/width \d/);
  expect(hints(760, "leaf 1000")).toEqual(["The widest fit here is `width 760`, with `leaf` 760 or less."]);
  expect(hints(760, "clear opening 900")).toEqual([
    "The widest fit here is `width 760`, with `clear opening` 760 or less.",
  ]);
});
