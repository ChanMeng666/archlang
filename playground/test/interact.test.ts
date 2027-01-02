import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { compile, describe as describeArch } from "../../src/index.js";
import { DRAG_SLOP, type HitBox, isDragNotClick, mountInteract, pickSmallestContaining } from "../src/interact.js";

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");

const room = (id: string, x: number, y: number, w: number, h: number): { id: string; bbox: HitBox } => ({
  id,
  bbox: { x, y, w, h },
});

function demolitionClicks(source: string, edit = (svg: string) => svg) {
  const result = compile(source, { annotate: true, accessible: true });
  expect(result.errors).toEqual([]);
  const { window } = new JSDOM(`<div id="viewport"><div id="stage">${edit(result.svg)}</div></div>`);
  vi.stubGlobal("document", window.document);
  onTestFinished(() => {
    vi.unstubAllGlobals();
    window.close();
  });
  const viewport = document.getElementById("viewport")!;
  const stage = document.getElementById("stage")!;
  const pick = vi.fn();
  mountInteract({ viewport, stage, getRooms: () => [], pick, onRoomClick: vi.fn() });
  // jsdom has no SVG hit testing. Route clicks on the compiler's actual nodes.
  const point = { x: 0, y: 0 };
  Object.assign(stage.querySelector("svg")!, {
    getScreenCTM: () => ({ inverse: () => ({}) }),
    createSVGPoint: () => ({ matrixTransform: () => point }),
  });
  const outline = stage.querySelector("[id^=A-WALL] path[stroke-dasharray]")!;
  Object.assign(outline, { isPointInFill: () => true });
  const click = (selector: string, x: number, y: number) => {
    point.x = x;
    point.y = y;
    const hit = stage.querySelector(selector)!;
    expect(hit).not.toBeNull();
    document.elementFromPoint = () => hit;
    pick.mockClear();
    viewport.dispatchEvent(new window.MouseEvent("click", { clientX: point.x, clientY: point.y }));
    expect(pick).toHaveBeenCalledOnce();
    return hit;
  };
  return { click, pick, point, outline };
}

it("selects the room on its leader and dot and the demolition wall on its dashes or a round floor", () => {
  const { click, pick, point, outline } = demolitionClicks(`plan "Label" {
  units mm
  paper A4 landscape
  scale 1:100
  room id=small at (0,0) size 1000x2000 label "Hauswirtschaftsraum" uses storage
  room id=hall at (0,2000) size 6000x4000 label "Hall" uses circulation
  room id=round circle at (2000,1000) radius 800 label ""
  wall partition thickness 200 status demolish { (0,1000) (3000,1000) }
}`);
  // The line ends at the dot (500, 1000). Sample it beyond the dot, still inside y = 900..1100.
  const line = click('line[data-arch-id="small"]', 530, 1060);
  expect(line.getAttribute("x2")).toBe("500");
  expect(line.getAttribute("y2")).toBe("1000");
  expect(pick.mock.calls[0][0]).toBe(line);
  const dot = click('circle[data-arch-id="small"]', 500, 1000);
  expect(pick.mock.calls[0][0]).toBe(dot);
  const demolitionPen = Number(outline.getAttribute("stroke-width"));
  const floor = click('circle[data-arch-id="round"]', 2200, 1000);
  expect(pick).toHaveBeenCalledWith({ point, demolitionPen, room: floor });
  click("#A-WALL path[stroke-dasharray]", 0, 1050);
  expect(pick).toHaveBeenCalledWith({ point, demolitionPen, room: undefined });
});

it("checks demolition behind both room fills while labels, doors, windows and furniture keep their clicks", () => {
  const { click, pick, point, outline } = demolitionClicks(example("showcase/renovation"));
  for (const tag of ["polygon", "path"]) {
    const floor = click(`${tag}[data-arch-id="r_kdl"]`, 1700, 3400);
    expect(floor.hasAttribute("data-arch-primary")).toBe(tag === "polygon");
    const demolitionPen = Number(outline.getAttribute("stroke-width"));
    expect(pick).toHaveBeenCalledWith({ point, demolitionPen, room: floor });
  }
  click("#A-WALL path:not([stroke-dasharray])", 0, 0);
  expect(pick).toHaveBeenCalledWith({ point });
  for (const selector of [
    'text[data-arch-id="r_kdl"]',
    '[data-arch-kind="door"]',
    '[data-arch-kind="window"]',
    '[data-arch-kind="furniture"]',
  ]) {
    const shape = click(selector, 1700, 3400);
    expect(pick.mock.calls[0][0]).toBe(shape);
  }
});

it("finds the demolition wall and a room's floor in a further group of their layers", () => {
  const source = example("showcase/renovation");
  const further = (svg: string) =>
    ["A-FLOR", "A-WALL"].reduce((out, id) => {
      const open = `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${id}">`;
      expect(out).toContain(open);
      return out.replace(open, `${open}</g>${open.replace(`id="${id}"`, `id="${id}-2"`)}`);
    }, svg);
  const { click, pick, point, outline } = demolitionClicks(source, further);
  expect(outline.parentElement!.id).toBe("A-WALL-2");
  const floor = click('polygon[data-arch-id="r_kdl"]', 1700, 3400);
  const demolitionPen = Number(outline.getAttribute("stroke-width"));
  expect(pick).toHaveBeenCalledWith({ point, demolitionPen, room: floor });
  click("#A-WALL-2 path:not([stroke-dasharray])", 0, 0);
  expect(pick).toHaveBeenCalledWith({ point });
});

describe("pickSmallestContaining", () => {
  const outer = room("outer", 0, 0, 10000, 8000);
  const inner = room("inner", 1000, 1000, 3000, 2000);
  const tiny = room("tiny", 1500, 1500, 500, 500);

  it("returns null when nothing contains the point", () => {
    expect(pickSmallestContaining([outer], -1, -1)).toBeNull();
    expect(pickSmallestContaining([outer], 10001, 4000)).toBeNull();
    expect(pickSmallestContaining([], 0, 0)).toBeNull();
  });

  it("picks the innermost of nested boxes regardless of order", () => {
    for (const order of [
      [outer, inner, tiny],
      [tiny, inner, outer],
      [inner, tiny, outer],
    ]) {
      expect(pickSmallestContaining(order, 1700, 1700)?.id).toBe("tiny");
      expect(pickSmallestContaining(order, 3000, 2500)?.id).toBe("inner");
      expect(pickSmallestContaining(order, 9000, 7000)?.id).toBe("outer");
    }
  });

  it("breaks an equal-area tie in favour of the earlier item, deterministically", () => {
    // Two identically sized overlapping rooms: the comparison is a strict `<`, so
    // the incumbent (earlier) wins and the result is a function of describe()'s
    // room order rather than of float luck.
    const a = room("a", 0, 0, 1000, 1000);
    const b = room("b", 500, 500, 1000, 1000);
    expect(pickSmallestContaining([a, b], 700, 700)?.id).toBe("a");
    expect(pickSmallestContaining([b, a], 700, 700)?.id).toBe("b");
    // Same inputs, same answer, every time.
    for (let i = 0; i < 5; i++) expect(pickSmallestContaining([a, b], 700, 700)?.id).toBe("a");
  });

  it("keeps the tie rule for equal rooms whose shoelace areas differ in the last bits", () => {
    // Review of #822: these two 1000.3 x 700.7 rings give shoelace areas 700910.2100000002
    // and 700910.21; a strict `<` on those floats let the LATER room win.
    const ring = (x: number, y: number) => [
      { x, y },
      { x: x + 1000.3, y },
      { x: x + 1000.3, y: y + 700.7 },
      { x, y: y + 700.7 },
    ];
    const a = { id: "a", bbox: { x: 0.1, y: 0.2, w: 1000.3, h: 700.7 }, floor_polygon: ring(0.1, 0.2) };
    const b = { id: "b", bbox: { x: 300.7, y: 200.1, w: 1000.3, h: 700.7 }, floor_polygon: ring(300.7, 200.1) };
    expect(pickSmallestContaining([a, b], 500, 400)?.id).toBe("a");
    expect(pickSmallestContaining([b, a], 500, 400)?.id).toBe("b");
  });

  it("treats the box boundary as inside (a wall-edge hover still hits its room)", () => {
    const r = room("r", 100, 200, 400, 300);
    expect(pickSmallestContaining([r], 100, 200)?.id).toBe("r"); // top-left corner
    expect(pickSmallestContaining([r], 500, 500)?.id).toBe("r"); // bottom-right corner
    expect(pickSmallestContaining([r], 99.999, 200)).toBeNull();
    expect(pickSmallestContaining([r], 500.001, 500)).toBeNull();
  });

  it("ignores a smaller box that does not contain the point", () => {
    expect(pickSmallestContaining([tiny, outer], 9000, 7000)?.id).toBe("outer");
  });

  it("handles a zero-area box (a degenerate room) without picking it off-point", () => {
    const zero = room("zero", 50, 50, 0, 0);
    expect(pickSmallestContaining([outer, zero], 50, 50)?.id).toBe("zero");
    expect(pickSmallestContaining([outer, zero], 51, 50)?.id).toBe("outer");
  });
});

describe("pickSmallestContaining by shape, not by box (PG.2)", () => {
  const pick = (name: string, x: number, y: number) =>
    pickSmallestContaining(describeArch(example(name)).rooms, x, y)?.id ?? null;

  it("hexagon-pavilion: a corner of the rotunda's box outside its circle is the trapezoid there", () => {
    // Inside the rotunda's box and the g_nw/g_ne boxes (equal area, the rotunda first), outside the circle.
    expect(pick("hexagon-pavilion", 6000, 4500)).toBe("g_nw");
    expect(pick("hexagon-pavilion", 11000, 4500)).toBe("g_ne");
    // The circle itself, its boundary inclusive.
    expect(pick("hexagon-pavilion", 8500, 7000)).toBe("rotunda");
    expect(pick("hexagon-pavilion", 11500, 7000)).toBe("rotunda");
    expect(pick("hexagon-pavilion", 5500, 7000)).toBe("rotunda");
  });

  it("hexagon-pavilion: a point in g_n's box but outside its trapezoid is g_nw, not g_n", () => {
    // g_n's box (6000×3000) is smaller than g_nw's (6000×6000): by box it would win.
    expect(pick("hexagon-pavilion", 6000, 3800)).toBe("g_nw");
    expect(pick("hexagon-pavilion", 8500, 2500)).toBe("g_n");
    // A slanted edge both trapezoids share is inside both; the smaller room wins.
    expect(pick("hexagon-pavilion", 6250, 2500)).toBe("g_n");
  });

  it("gallery-l: a point in the L's box and the lobby's box but in neither room picks nothing", () => {
    expect(pick("gallery-l", 11000, 13000)).toBeNull();
    // The lobby's trapezoid (inside the L's box, outside the L).
    expect(pick("gallery-l", 9000, 11000)).toBe("lobby");
    // The L, and its boundary.
    expect(pick("gallery-l", 3000, 3000)).toBe("gallery");
    expect(pick("gallery-l", 3000, 11000)).toBe("gallery");
    expect(pick("gallery-l", 0, 14000)).toBe("gallery");
    expect(pick("gallery-l", 12000, 4000)).toBe("gallery");
  });
});

describe("isDragNotClick", () => {
  it("is a click when the pointer never went down", () => {
    expect(isDragNotClick(null, 999, 999)).toBe(false);
  });

  it("is a click with no travel", () => {
    expect(isDragNotClick({ x: 100, y: 100 }, 100, 100)).toBe(false);
  });

  it("treats travel of exactly DRAG_SLOP as a click (the threshold is exclusive)", () => {
    expect(DRAG_SLOP).toBe(6);
    expect(isDragNotClick({ x: 0, y: 0 }, DRAG_SLOP, 0)).toBe(false);
    expect(isDragNotClick({ x: 0, y: 0 }, 0, DRAG_SLOP)).toBe(false);
    // 3-4-5 triangle scaled: hypot(3.6, 4.8) === 6 exactly.
    expect(isDragNotClick({ x: 0, y: 0 }, 3.6, 4.8)).toBe(false);
  });

  it("is a drag one pixel past the slop, on either axis or diagonally", () => {
    expect(isDragNotClick({ x: 0, y: 0 }, DRAG_SLOP + 1, 0)).toBe(true);
    expect(isDragNotClick({ x: 0, y: 0 }, 0, DRAG_SLOP + 1)).toBe(true);
    expect(isDragNotClick({ x: 0, y: 0 }, 5, 5)).toBe(true); // hypot ≈ 7.07
  });

  it("measures distance, not signed offset (a drag left is still a drag)", () => {
    expect(isDragNotClick({ x: 100, y: 100 }, 80, 100)).toBe(true);
    expect(isDragNotClick({ x: 100, y: 100 }, 100, 80)).toBe(true);
  });
});

describe("pickSmallestContaining on an arc-edged room (describe()'s floor_arcs, card ARC2)", () => {
  // A crescent between two arcs on one chord: its box centre is off its floor.
  const src = [
    'plan "A" {',
    "  units mm",
    '  room id=c polygon (0,0) arc (4000,0) radius 2000 cw arc (0,0) radius 2100 ccw label "Moon"',
    "}",
  ].join("\n");
  const rooms = describeArch(src).rooms;

  it("follows the curves, not the box: the box centre picks nothing, the crescent's middle picks it", () => {
    const b = rooms[0]!.bbox;
    expect(pickSmallestContaining(rooms, b.x + b.w / 2, b.y + b.h / 2)).toBeNull();
    // Straight up from the chord's midpoint, between the two arcs (y −1460 and −2000 there).
    expect(pickSmallestContaining(rooms, 2000, -1700)?.id).toBe("c");
  });
});
