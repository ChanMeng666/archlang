/**
 * Hints that place furniture say only what can be done (card RM9.529): the slide of a tall unit or a hob
 * out from a window's span, and the fixtures an empty room is given.
 */

import { describe, expect, it } from "vitest";
import { type Diagnostic, lint } from "../src/index.js";
import { TURNS } from "./helpers/turned-plan.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}`;
const slideOf = (d: Diagnostic | undefined): [number, "start" | "end"] | null => {
  const m = /slide it (\d+) mm along the wall past the window's (start|end)/.exec(d?.hints?.[0] ?? "");
  return m ? [Number(m[1]), m[2] as "start" | "end"] : null;
};
const extra = (before: string, after: string): string[] => {
  const seen = new Set(lint(before).map((d) => `${d.code} ${d.message}`));
  return lint(after)
    .map((d) => `${d.code} ${d.message}`)
    .filter((m) => !seen.has(m));
};

const BACK = { 0: [0, -1], 90: [1, 0], 180: [0, 1], 270: [-1, 0] } as const;

describe.each(TURNS)("W_FURNITURE_OVER_WINDOW and W_HOB_UNDER_WINDOW, %s", (_name, turn) => {
  const pt = (x: number, y: number): string => {
    const [a, b] = turn(x, y);
    return `(${a + 0},${b + 0})`;
  };
  /** A piece `w` along the top wall and `d` deep whose near corner stands at `x` on its inner face. */
  const piece = (category: string, x: number, w = 600, d = 600, y = 100, id = category): string => {
    const [a, b] = [turn(x, y), turn(x + w, y + d)];
    const back = turn(0, -1);
    const rotate = Object.entries(BACK).find(([, v]) => v[0] === back[0] + 0 && v[1] === back[1] + 0)![0];
    // `size` is the footprint as it stands on the sheet, whatever the `rotate`.
    const size = `${Math.abs(b[0] - a[0])}x${Math.abs(b[1] - a[1])}`;
    return `furniture ${category} id=${id} at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${size} rotate ${rotate}`;
  };
  /** A room `w` wide whose top wall holds a 1200 mm window centred at 2000 (its span 1400 to 2600). */
  const room = (w: number, uses: string, pieces: string, sill = ""): string =>
    plan(`wall id=s exterior thickness 200 { ${pt(0, 0)} ${pt(w, 0)} ${pt(w, 4000)} ${pt(0, 4000)} close }
room id=r polygon ${pt(0, 0)} ${pt(w, 0)} ${pt(w, 4000)} ${pt(0, 4000)} uses ${uses}
door at ${pt(w - 700, 4000)} width 800 wall s
window at ${pt(2000, 0)} width 1200${sill} wall s
${pieces}`);
  const tall = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_FURNITURE_OVER_WINDOW");
  const hob = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_HOB_UNDER_WINDOW");

  it("no slide through the corner: a wardrobe with room on neither side", () => {
    // 1300 mm clear before the window, 1300 after it, and the wardrobe is 1800 long.
    const d = tall(room(4000, "bedroom", piece("wardrobe", 1100, 1800)));
    expect(slideOf(d)).toBeNull();
    expect(d?.hints?.[0]).toContain("stand it on a stretch of wall with no window, or move the window");
  });

  it("the shorter way that fits, and it clears the warning for no other", () => {
    // The way past the start is shorter (1700) but leaves the room: 1800 before the window has 1300.
    const at = (x: number): string => room(6000, "bedroom", piece("wardrobe", x, 1800));
    expect(slideOf(tall(at(1300)))).toEqual([1300, "end"]);
    expect(tall(at(2600))).toBeUndefined();
    expect(extra(at(1300), at(2600))).toEqual([]);
  });

  it("a wardrobe that just fits beside the window, and one that would stand 50 mm in the side wall", () => {
    const at = (w: number): string => room(6000, "bedroom", `${piece("wardrobe", 1000, w)}\n${piece("desk", 3000)}`);
    expect(slideOf(tall(at(1300)))).toEqual([900, "start"]);
    expect(slideOf(tall(at(1350)))).toBeNull();
  });

  it("a hob slides past the window where it lands, and not into the piece beside it", () => {
    const kitchen = (x: number, more = ""): string => room(6000, "kitchen", `${piece("stove", x)}\n${more}`);
    expect(slideOf(hob(kitchen(2300)))).toEqual([300, "end"]);
    expect(hob(kitchen(2600))).toBeUndefined();
    // A fridge past the end leaves the way past the start alone, 1500 mm; a second one leaves none.
    const fridge = piece("fridge", 3000, 600, 650);
    expect(slideOf(hob(kitchen(2300, fridge)))).toEqual([1500, "start"]);
    const both = `${fridge}\n${piece("fridge", 100, 600, 650, 100, "f2")}`;
    expect(slideOf(hob(kitchen(2300, both)))).toBeNull();
    expect(hob(kitchen(2300, both))?.hints?.[0]).toContain(
      "stand it on a stretch of wall with no window and stand the sink or a worktop under the window",
    );
  });

  it("a hob between its worktops is not sent away from them", () => {
    const run = `${piece("counter", 1700, 600, 600, 100, "c1")}\n${piece("counter", 2900, 600, 600, 100, "c2")}`;
    const src = room(6000, "kitchen", `${piece("stove", 2300)}\n${run}`);
    expect(lint(src).map((d) => d.code)).not.toContain("W_HOB_NO_LANDING");
    expect(hob(src)).toBeDefined();
    expect(slideOf(hob(src))).toBeNull();
  });

  it("a worktop a hob lands on is not sent away from it", () => {
    const at = (extraPieces: string): string =>
      room(6000, "kitchen", `${piece("counter", 2000, 700, 600, 100, "c1")}\n${extraPieces}`, " sill 0");
    expect(slideOf(tall(at("")))).toEqual([600, "end"]);
    const run = `${piece("stove", 2700)}\n${piece("counter", 3300, 600, 600, 100, "c2")}`;
    expect(lint(at(run)).map((d) => d.code)).not.toContain("W_HOB_NO_LANDING");
    expect(slideOf(tall(at(run)))).toBeNull();
  });
});

describe("W_ROOM_NO_FIXTURE", () => {
  const WALLS = "walls from rooms exterior 300 partition 100";
  const kitchen = (ut: number, extraText = ""): string =>
    plan(`room id=k at (0,0) size 5000x4000 uses kitchen
room id=ut at (${ut},4000) size 1600x3000 uses utility
${WALLS}
door on k.right at 1500 from start width 900 swing into k
door between k and ut at 800 from start width 800 swing into ut
window on k.left width 1500
${extraText}`);
  const none = (src: string): Diagnostic | undefined => lint(src).find((d) => d.code === "W_ROOM_NO_FIXTURE");

  it.each([1200, 1700, 2200])(
    "an empty kitchen with a free wall gets the whole run, and it is clean (utility at %i)",
    (ut) => {
      const hint = none(kitchen(ut))?.hints?.[0] ?? "";
      const pasted = [...hint.matchAll(/`(furniture [^`…]+)`/g)].map((m) => m[1]);
      expect(pasted.map((p) => p!.split(" ")[1])).toEqual(["kitchen_sink", "counter", "stove", "counter"]);
      expect(extra(kitchen(ut), kitchen(ut, pasted.join("\n")))).toEqual([]);
      expect(none(kitchen(ut, pasted.join("\n")))).toBeUndefined();
    },
  );

  it("where nothing tried fits, it says only that", () => {
    const wc = plan(`room id=h at (0,0) size 3000x1800 uses hall
room id=w right-of h size 1500x1800 uses wc
${WALLS}
door on h.left at center width 900 swing into h
door between h and w at 900 from start width 700 swing into w`);
    const hint = none(wc)?.hints?.[0] ?? "";
    expect(hint).toContain("no position tried on its walls was clear of its doors and furniture for one");
    expect(hint).toContain("place it by hand");
    expect(hint).not.toContain("no wall of it");
  });
});
