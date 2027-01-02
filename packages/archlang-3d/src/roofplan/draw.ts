/**
 * A plan's roof plan as one SVG sheet (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 2, 4, 6): what
 * `roofPlan` says is seen from above, laid out at a scale off the shared ladder, with the pens of § 4, one arrow
 * and the pitch per plane seen, the levels from ±0, a north point for a visible `north`, and what a reader
 * must be told of what is not in it. Pure: source in, text out, the same bytes every time. A plan that declares no
 * roof planes is refused by name (`E3D_NO_ROOF`), never drawn empty.
 *
 * Words beside a line never sit on a line or on other words. Each is tried in turn at places worked out from the
 * shape it labels (beside the seen stretch of its line, or beside its arrow, on either side and a little further
 * out, or along the stretch). Prefer a clear place on the labelled plane itself. If no place in the drawing's
 * band is clear, report the count on the sheet and the details in the ledger (`roof-plan-text-omitted`).
 */
import * as core from "@chanmeng666/archlang";
import { adaptPlan } from "../adapter/adapt.js";
import {
  DEMOLISHED_ROOFS,
  DEMOLISHED_ROOF_WINDOWS,
  DEMOLISHED_WALLS,
  hasDemolishedRoof,
  hasDemolishedRoofWindow,
  NOT_FOR_CONSTRUCTION,
  type Words,
} from "../drawing/annotate.js";
import { layOutPlan, NORTH_LETTER, NORTH_R, type PlanExtent, type PlanLaid } from "../drawing/plan-sheet.js";
import { chooseSheet, type Sheet } from "../drawing/sheet.js";
import { INK, MARGIN, TEXT, widthOf } from "../drawing/style.js";
import { type Layer, type Mark, type Quad, type Seg, writeSvg } from "../drawing/svg.js";
import type { Storey } from "../scene3d/build.js";
import { sheetSide } from "../scene3d/roof.js";
import type { Assumption, Level, Pt, Scene3D, Um } from "../scene3d/types.js";
import {
  AS_PRINTED,
  type DrawnNumber,
  type DrawOptions,
  type DrawResult,
  drawnNumber,
  levelFigure,
  MAX_VIEW_LOOKS,
  zeroOf,
} from "../section/draw.js";
import { roundUm } from "../units.js";
import { boxesMeet, boxOf, heightAt, heightOf, sideOf } from "./geometry.js";
import {
  type CountShares,
  type Cover,
  HIDE_UM,
  type LevelMark,
  type RoofPlan,
  type RoofRef,
  type WallSurface,
  roofPlan,
  crossesPane,
} from "./plan.js";
import { pushAll } from "../many.js";

export const ROOF_PLAN_TITLE: Words = { zh: "屋顶平面图", en: "Roof plan" };
/** The dash (mm on the sheet) of the outer wall face under a roof. */
export const UNDER_DASH: readonly number[] = [2, 1];
/** An arrow is at most this long on the sheet (mm), and none shorter than `ARROW_MIN` is drawn (§ 4.3). */
export const ARROW_MAX = 12;
export const ARROW_MIN = 4;
/** How far (mm) the arrow's tip stands back from the line it points at, and its barbs' reach along and across it. */
const ARROW_GAP = 1;
const BARB_ALONG = 1.4;
const BARB_ACROSS = 0.55;
/** The room (mm) kept between a text and any line or other text. */
export const TEXT_CLEAR = 0.4;
/** How far out from its line or arrow a text is tried (mm, to its nearest edge). */
const OFFSETS = [0.8, 2, 3.5] as const;
const NORTH_TEXT = 3.5;
const SLIDES = [0, 1, -1, 2, -2] as const;
/** A refusal names a kind of input that makes at least one look in this many of the count (`CountShares`). */
const NAMED_ONE_IN = 10;

const MM = 1000;
type Rect = [number, number, number, number];

const refuse = (code: "E3D_NO_ROOF" | "E3D_VIEW_TOO_LARGE" | "E3D_PLAN_ERRORS", message: string): DrawResult => ({
  ok: false,
  refusal: { code, message },
});

/** The room a text takes with its baseline's middle at `(x, base)`: the sheet's widths, a cap and a descender. */
function textRect(x: number, base: number, text: string, size: number): Rect {
  const w = widthOf(text, size);
  return [x - w / 2, base - 0.8 * size, x + w / 2, base + 0.2 * size];
}

/** Whether segment `s` passes through rectangle `r` (Liang–Barsky). */
function crosses([x0, y0, x1, y1]: Seg, [a, b, c, d]: Rect): boolean {
  const [dx, dy] = [x1 - x0, y1 - y0];
  let [t0, t1] = [0, 1];
  for (const [p, q] of [
    [-dx, x0 - a],
    [dx, c - x0],
    [-dy, y0 - b],
    [dy, d - y0],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return true;
}
const meets = (a: Rect, b: Rect): boolean => !(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]);
const grown = ([a, b, c, d]: Rect, by: number): Rect => [a - by, b - by, c + by, d + by];

/** Optional probe for the placement searches alone. Geometry has its own advance count in roofPlan. */
export interface PlacementCount {
  charged: number;
  done: number;
}

class PlacementLimit extends Error {}

/**
 * Spend the remainder of the geometry budget as the searches actually arise, across both passes.
 * Reserve a scan before entering it, including its worst case even if it stops at the first hit.
 * A look is a frame, text, segment, surface or level test, or one vertex in a height or ring test.
 * The probe counts visits inside those loops, independently of the reservations.
 */
class PlacementBudget {
  private used = 0;
  readonly visit?: () => void;

  constructor(
    private readonly geometry: number,
    private readonly count?: PlacementCount,
  ) {
    if (count)
      this.visit = () => {
        count.done++;
      };
  }

  get looks(): number {
    return this.geometry + this.used;
  }

  reserve(n: number): void {
    this.used += n;
    if (this.looks > MAX_VIEW_LOOKS) throw new PlacementLimit();
    if (this.count) this.count.charged += n;
  }

  find<T>(items: readonly T[], test: (item: T) => boolean): T | undefined {
    this.reserve(items.length);
    return items.find((item) => {
      this.visit?.();
      return test(item);
    });
  }

  height(ring: Pt[], z: Um[]) {
    this.reserve(2 * ring.length);
    return heightOf(ring, z, this.visit);
  }

  side(ring: Pt[], p: Pt) {
    this.reserve(ring.length);
    return sideOf(ring, ...p, this.visit);
  }
}

/** Places words where nothing is: every line drawn and every text already placed is in the way. */
class Placer {
  private readonly taken: Rect[] = [];
  constructor(
    private readonly budget: PlacementBudget,
    private readonly frame: Rect,
    private readonly segs: readonly Seg[],
    private readonly inWindow: (x: number, y: number) => boolean,
  ) {}
  /** Test a candidate without reserving it: it might be on the far side of the line. */
  private at(cx: number, cy: number, text: string, size: number): Extract<Mark, { t: "text" }> | undefined {
    this.budget.reserve(1);
    this.budget.visit?.();
    const base = cy + 0.3 * size;
    const r = textRect(cx, base, text, size);
    const [f0, f1, f2, f3] = this.frame;
    if (r[0] < f0 || r[1] < f1 || r[2] > f2 || r[3] > f3) return undefined;
    const g = grown(r, TEXT_CLEAR);
    if (this.budget.find(this.taken, (t) => meets(g, t)) || this.budget.find(this.segs, (s) => crosses(s, g)))
      return undefined;
    // A word entirely inside a pane touches none of its outline strokes.
    if (this.inWindow(cx, cy)) return undefined;
    return { t: "text", x: cx, y: base, size, text, anchor: "middle" };
  }
  /**
   * The text beside `(ax, ay)` on a line running along unit `v`: on either side of it at each offset in turn, at the
   * point itself and then slid along the line by up to `slide` (mm) either way.
   */
  beside(
    ax: number,
    ay: number,
    v: readonly [number, number],
    slide: number,
    text: string,
    size: number,
    plane?: { contains: (x: number, y: number) => boolean; blank: (x: number, y: number) => boolean },
    ok: (x: number, y: number) => boolean = () => true,
    /** Offsets to try after {@link OFFSETS}. */
    further: readonly number[] = [],
  ): Mark | undefined {
    const [w, h] = [widthOf(text, size), size];
    // One way along the line, so that "first" is the same on every line: rightwards, or up the sheet.
    const [vx, vy] = v[0] > 0 || (v[0] === 0 && v[1] < 0) ? v : [-v[0], -v[1]];
    const reach = (dx: number, dy: number): number => (Math.abs(dx) * w) / 2 + (Math.abs(dy) * h) / 2;
    const step = reach(vx, vy) + 1;
    const slides = SLIDES.map((n) => n * step).filter((s) => Math.abs(s) <= slide && ok(ax + vx * s, ay + vy * s));
    // A datum can run inside the plane (an overhang), and an arrow can be near either edge.
    // Keep the first clear centre on this plane and the first blank place in reserve.
    // Any whole fit beats both. A neighbouring slope is never a fallback.
    let best: ReturnType<Placer["at"]>;
    let blank: ReturnType<Placer["at"]>;
    search: for (const off of [...OFFSETS, ...further])
      for (const s of slides)
        for (const [nx, ny] of [
          [vy, -vx],
          [-vy, vx],
        ] as const) {
          const e = reach(nx, ny) + off;
          const cx = ax + vx * s + nx * e;
          const cy = ay + vy * s + ny * e;
          const m = this.at(cx, cy, text, size);
          if (!m) continue;
          if (!plane) {
            best = m;
            break search;
          }
          if (!plane.contains(cx, cy)) {
            if (!best && !blank && plane.blank(cx, cy)) blank = m;
            continue;
          }
          const [x0, y0, x1, y1] = textRect(m.x, m.y, text, size);
          if (plane.contains(x0, y0) && plane.contains(x0, y1) && plane.contains(x1, y0) && plane.contains(x1, y1)) {
            best = m;
            break search;
          }
          best ??= m;
        }
    best ??= blank;
    if (best) this.taken.push(textRect(best.x, best.y, text, size));
    return best;
  }
}

const sameRoof = (a: RoofRef | undefined, b: RoofRef | undefined): boolean =>
  a !== undefined && b !== undefined && a.level === b.level && a.roof === b.roof;

/** Whether `p` lies on segment `a`–`b`, to `tol` µm (a point taken on a stretch is rounded to whole micrometres). */
function lies(p: Pt, a: Pt, b: Pt, tol = 2): boolean {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return p[0] === a[0] && p[1] === a[1];
  const [px, py] = [p[0] - a[0], p[1] - a[1]];
  const along = (px * dx + py * dy) / len;
  return Math.abs(px * dy - py * dx) / len <= tol && along >= -tol && along <= len + tol;
}

/**
 * The stretch a level mark stands on: its seen line (a ridge, a high side, a wall's top), or the line drawn where it
 * lies when another surface draws it; an eaves mark's declared line.
 */
function lineOf(budget: PlacementBudget, m: LevelMark, rp: RoofPlan, scene: Scene3D): [Pt, Pt] | undefined {
  if (m.kind === "wall-top") {
    const l = budget.find(
      rp.wallTops,
      (t) => t.wall.level === m.wall?.level && t.wall.id === m.wall?.id && t.z === m.z && lies(m.at, t.a, t.b),
    );
    return l ? [l.a, l.b] : undefined;
  }
  if (m.kind === "eaves") {
    const level = budget.find(scene.levels, (l) => l.level === m.roof?.level);
    return level?.roofs[m.roof?.roof as number]?.planes?.[m.plane as number]?.datum?.line;
  }
  // A high side written `wall` keeps a wall's line.
  const own = (k: RoofPlan["lines"][number]["kind"]): boolean => k === m.kind || (m.kind === "high" && k === "wall");
  const l = budget.find(
    rp.lines,
    (x) => own(x.kind) && sameRoof(x.roof, m.roof) && x.plane === m.plane && lies(m.at, x.a, x.b),
  );
  if (l) return [l.a, l.b];
  // A line another surface draws (a roof against a wall's own top, the top drawing it): the stretch drawn there.
  const other =
    budget.find(rp.lines, (x) => lies(m.at, x.a, x.b)) ?? budget.find(rp.wallTops, (x) => lies(m.at, x.a, x.b));
  return other ? [other.a, other.b] : undefined;
}

/** The north point's direction on the sheet, a unit vector (y down), from the plan's `north`. */
function northOf(north: Scene3D["meta"]["north"]): [number, number] {
  const QUARTERS: ReadonlyArray<[number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  if (north === undefined || typeof north === "string")
    return QUARTERS[Math.max(0, ["up", "right", "down", "left"].indexOf(north ?? "up"))] as [number, number];
  if (north % 90 === 0) return QUARTERS[(((north / 90) % 4) + 4) % 4] as [number, number];
  const r = (north * Math.PI) / 180;
  return [Math.sin(r), -Math.cos(r)];
}

interface Slot {
  ref: RoofRef;
  roof: Scene3D["levels"][number]["roofs"][number];
}

/** The plan in `source` as its roof plan, or the reason it is not drawn. */
export function drawRoofPlan(source: string, opts: DrawOptions = {}, count?: PlacementCount): DrawResult {
  return draw(source, opts, true, count);
}

function draw(source: string, opts: DrawOptions, suggest: boolean, count?: PlacementCount): DrawResult {
  const plan = adaptPlan(source, opts);
  if (!plan.ok) return plan;
  const { scene, storeys } = plan;
  const none = () => (suggest ? noRoof(source, opts, scene, storeys) : refuse("E3D_NO_ROOF", "no roof planes"));
  if (!scene.levels.some((l) => l.roofs.some((r) => (r.planes ?? []).length > 0))) return none();
  const shares: CountShares = { lowerFaces: 0, wallTops: 0 };
  const walls = new Map<Level, WallSurface[]>();
  const rp = roofPlan(scene, MAX_VIEW_LOOKS, shares, walls);
  if ("invalidJoin" in rp) return refuse("E3D_PLAN_ERRORS", rp.message);
  const over = (looks: number, advice: string) => {
    const tips = [advice];
    if (shares.lowerFaces * NAMED_ONE_IN >= looks) tips.push("Lower storeys also contribute wall outlines.");
    if (shares.wallTops * NAMED_ONE_IN >= looks)
      tips.push("Check walls with an explicit height, which add wall tops to the count.");
    return refuse(
      "E3D_VIEW_TOO_LARGE",
      `this roof plan would be charged at least ${looks} looks, over the limit of ${MAX_VIEW_LOOKS}; nothing is drawn. ${tips.join(" ")}`,
    );
  };
  if ("tooLarge" in rp && rp.wallCuts)
    return refuse(
      "E3D_VIEW_TOO_LARGE",
      "Wall-top cuts exceed the roof cut budget. Simplify the walls or their openings.",
    );
  if ("tooLarge" in rp)
    return over(rp.looks, "Use fewer roof planes, or fewer that overlap, or simplify their outlines.");
  if (rp.outlineOnly.length === scene.levels.reduce((n, l) => n + l.roofs.length, 0)) return none();
  const budget = new PlacementBudget(rp.looks, count);
  try {
    return drawSheet(source, plan, rp, budget, walls);
  } catch (err) {
    if (!(err instanceof PlacementLimit)) throw err;
    return over(budget.looks, "Use fewer roof planes or split the plan to reduce the number of labels and lines.");
  }
}

function drawSheet(
  source: string,
  plan: Extract<ReturnType<typeof adaptPlan>, { ok: true }>,
  rp: RoofPlan,
  budget: PlacementBudget,
  walls: Map<Level, WallSurface[]>,
): DrawResult {
  const { scene, storeys } = plan;
  // The sheet draws no terrain, so none is missing from it.
  const warnings = plan.warnings.filter((w) => w.code !== "W3D_TERRAIN_TOO_LARGE");
  const slots: Slot[] = scene.levels.flatMap((l) =>
    l.roofs.map((roof, i) => ({ ref: { level: l.level, roof: i, id: roof.id }, roof })),
  );
  const cover = coverOf(scene, budget, walls);
  const zero = zeroOf(scene, storeys);
  const num = drawnNumber(storeys);
  const level0 = levelFigure(0, num);
  const storeyName = (n: number): string => scene.levels.find((l) => l.level === n)?.name ?? `Level ${n}`;
  const named = (ref: RoofRef): Words =>
    slots.filter((s) => s.ref.id === ref.id).length > 1
      ? { zh: `${ref.id}（“${storeyName(ref.level)}”层）`, en: `${ref.id} (storey "${storeyName(ref.level)}")` }
      : { zh: ref.id, en: ref.id };
  const coverName = (c: Cover): Words =>
    "roof" in c ? named(c.roof) : { zh: `墙 ${c.wall.id}`, en: `wall ${c.wall.id}` };
  const field = (ref: RoofRef): string => `roof(L${ref.level})`;

  const rows: Assumption[] = scene.meta.assumptions.filter((a) => a.kind === "roof" || a.kind === "roof_window");
  const assume = (rule: string, f: string, value: unknown, id?: string): void => {
    rows.push({ kind: "view", ...(id !== undefined ? { id } : {}), field: f, value, provenance: "default", rule });
  };
  const notes: Words[] = [];

  for (const wall of rp.unresolved ?? [])
    assume("roof-plan-wall-cut-unresolved", `wall(L${wall.level})`, { kept: "whole wall" }, wall.id);

  // ±0 (§ 4.4, § 6).
  const datum = scene.levels.find((l) => l.elevation === zero);
  if (datum && (datum.name !== undefined || scene.levels.length > 1)) {
    const name = storeyName(datum.level);
    notes.push({
      zh: `标高以 ${level0} 为准，即“${name}”层楼面，单位米。`,
      en: `Levels in metres from ${level0}, the floor of the storey "${name}".`,
    });
    assume("roof-plan-datum", "datum", { storey: name, level: datum.level });
  } else if (datum) {
    notes.push({
      zh: `标高以 ${level0} 为准，即室内地面，单位米。`,
      en: `Levels in metres from ${level0}, the floor.`,
    });
    assume("roof-plan-datum", "datum", { storey: null, level: datum.level });
  } else {
    notes.push({ zh: `标高以 ${level0} 为准，单位米。`, en: `Levels in metres from ${level0}.` });
    assume("roof-plan-datum", "datum", { storey: null, zero_mm: zero / MM });
  }
  // Two roofs that overlap: where they meet is not declared (§ 4.7, § 5).
  const hiddenKey = new Set(rp.hidden.map((h) => `${h.roof.level}/${h.roof.roof}`));
  for (const m of rp.meetings) {
    const [p, q] = m.roofs;
    const [lower, higher] = m.above === "first" ? [q, p] : [p, q];
    const [a, b] = [named(lower), named(higher)];
    assume("roof-plan-meeting-not-declared", `meeting(L${p.level}:${p.id},L${q.level}:${q.id})`, {
      roofs: [p.id, q.id],
      above: m.above === "first" ? p.id : m.above === "second" ? q.id : m.above,
      overlap_mm: m.box.map((v) => v / MM),
    });
    // A roof wholly under the other is said once, as not drawn.
    if (hiddenKey.has(`${p.level}/${p.roof}`) || hiddenKey.has(`${q.level}/${q.roof}`)) continue;
    if (m.above === "first" || m.above === "second")
      notes.push({
        zh: `屋面 ${a.zh} 与 ${b.zh} 怎样相交（天沟）没有声明：重叠处只画较高的 ${b.zh}，各自止于自己的轮廓。`,
        en: `Where roofs ${a.en} and ${b.en} meet is not declared (no valleys): where they overlap only the higher, ${b.en}, is drawn, and each ends at its own outline.`,
      });
    else if (m.above === "both")
      notes.push({
        zh: `屋面 ${a.zh} 与 ${b.zh} 怎样相交（天沟）没有声明：重叠处每一处只画较高的一个，未画两屋面的交线。`,
        en: `Where roofs ${a.en} and ${b.en} meet is not declared (no valleys): where they overlap only the higher at each place is drawn. The line where they cross is not drawn.`,
      });
    else
      notes.push({
        zh: `屋面 ${a.zh} 与 ${b.zh} 怎样相交没有声明：重叠处两者等高，各自止于自己的轮廓。`,
        en: `Where roofs ${a.en} and ${b.en} meet is not declared: they overlap level, and each ends at its own outline.`,
      });
  }
  for (const h of rp.hidden) {
    const a = named(h.roof);
    const by = h.by.map(coverName);
    notes.push({
      zh: `屋面 ${a.zh} 整个在 ${by.map((c) => c.zh).join("、")} 之下，未画。`,
      en: `Not drawn: roof ${a.en}, wholly under ${by.map((c) => c.en).join(" and ")}.`,
    });
    assume(
      "roof-plan-roof-hidden",
      field(h.roof),
      { under: h.by.map((c) => ("roof" in c ? { roof: c.roof.id, level: c.roof.level } : { wall: c.wall.id })) },
      h.roof.id,
    );
  }
  for (const r of rp.outlineOnly) {
    const a = named(r);
    const on = scene.levels.find((l) => l.level === r.level);
    const top = on?.roofs[r.roof]?.top;
    // A flat roof with a written height (card RM9.464) states its level in the note; it is an outline all the same.
    const at = on && top !== undefined ? levelFigure(on.elevation + top - zero, num) : undefined;
    notes.push(
      at === undefined
        ? {
            zh: `屋面 ${a.zh} 没有声明坡面：只画轮廓，不标坡度与标高，也不参与遮挡。`,
            en: `Roof ${a.en} declares no planes: its outline only, with no fall or level, and it hides nothing.`,
          }
        : {
            zh: `屋面 ${a.zh} 是平屋面，顶标高 ${at}：只画轮廓，不参与遮挡。`,
            en: `Roof ${a.en} is flat, its top at ${at}: its outline only, and it hides nothing.`,
          },
    );
    assume("roof-plan-outline-only", field(r), "outline only", r.id);
  }
  for (const w of rp.hiddenWindows)
    assume("roof-plan-window-hidden", `roof_window(L${w.roof.level})`, { roof: w.roof.id, plane: w.plane }, w.id);
  const demolished = hasDemolishedRoof(rows);
  if (demolished) {
    if (scene.levels.some((l) => l.demolished?.length)) notes.push({ ...DEMOLISHED_WALLS });
    notes.push({ ...DEMOLISHED_ROOFS });
  }
  if (hasDemolishedRoofWindow(rows)) notes.push({ ...DEMOLISHED_ROOF_WINDOWS });
  if (rp.noRoofWritten) {
    notes.push(
      demolished
        ? {
            zh: "建筑的部分区域没有屋面。那里的外墙按实线画。",
            en: "Part of the building has no roof. Its outer walls are drawn solid there.",
          }
        : {
            zh: "平面图没有给建筑的一部分写屋面：那里的外墙按实线画。",
            en: "The plan writes no roof over part of the building: its outer walls are drawn solid there.",
          },
    );
    assume("roof-plan-no-roof-written", "outer_wall_face", "drawn solid where no roof is over it");
  }
  for (const s of slots) {
    if (s.roof.fields?.eaves !== "default") continue;
    // A wall dormer always writes its own.
    const datums = (s.roof.planes ?? []).flatMap((p) => (p.dormer ? [] : (p.datum ?? [])));
    const own = datums.find((d) => d.source === "storey");
    if (!own) continue;
    const h = num(String(own.z / MM));
    const a = named(s.ref);
    const other = datums.find((d) => d.source !== "storey");
    if (own.line && other?.line) {
      // The other side writes its own (card RM9.207).
      const side = sheetSide(own.line, other.line);
      const zh = { top: "上方", right: "右侧", bottom: "下方", left: "左侧" }[side];
      notes.push({
        zh: `屋面 ${a.zh} 朝图纸${zh}的一面没有写檐口高度，该面按层高 ${h} mm 取。`,
        en: `Roof ${a.en} writes no eaves height for its side toward the ${side} of the sheet; the storey's ${h} mm is taken there.`,
      });
      continue;
    }
    notes.push({
      zh: `屋面 ${a.zh} 没有写檐口高度，按层高 ${h} mm 取。`,
      en: `Roof ${a.en} writes no eaves height; the storey's ${h} mm is taken.`,
    });
  }

  // The sheet: what is drawn sets the extent; the scale is the finest of the ladder that fits.
  const extent = planExtent(rp);
  const parsed = core.parse(source).plan;
  const northWritten = parsed?.northSpan !== undefined && !parsed.hide?.north;
  const block = { title: ROOF_PLAN_TITLE, plan: scene.meta.name, notes };
  const choose = (): Sheet => chooseSheet((denom, width) => layOutPlan(extent, block, northWritten, denom, width));
  const layout = (sheet: Sheet): PlanLaid => {
    const width = sheet.w - 2 * MARGIN;
    const size = layOutPlan(extent, block, northWritten, sheet.denom, width);
    return layOutPlan(extent, block, northWritten, sheet.denom, width, (sheet.w - size.w) / 2, (sheet.h - size.h) / 2);
  };

  const place = (laid: PlanLaid) => placeLabels(laid, rp, scene, zero, cover, budget, assume, num);

  // At most two placements. If a note is needed, allow for it in paper and scale selection,
  // discard the first pass's ledger and place again. The short note fits a single row even
  // on A4 portrait for any count within the budget. Its final count cannot change the scale.
  const start = rows.length;
  const omitted = (): number => rows.filter((a) => a.rule === "roof-plan-text-omitted").length;
  const omissionNote = (n: number): Words => ({
    zh: `空间不足，未标注 ${n} 处。`,
    en: `Labels omitted for lack of space: ${n}.`,
  });
  let sheet = choose();
  let laid = layout(sheet);
  let layers = place(laid);
  const missing = omitted();
  if (missing) {
    notes.push(omissionNote(missing));
    sheet = choose();
    rows.length = start;
    layers = place(layout(sheet));
    notes.pop();
    const final = omitted();
    if (final) notes.push(omissionNote(final));
    laid = layout(sheet);
  }
  const [below, roof, annotation] = layers;
  const title = ROOF_PLAN_TITLE;
  const svg = writeSvg({
    w: sheet.w,
    h: sheet.h,
    title: `${scene.meta.name}: ${title.zh} ${title.en} (${NOT_FOR_CONSTRUCTION.zh}; ${NOT_FOR_CONSTRUCTION.en})`,
    data: { view: "roof-plan", scale: `1:${sheet.denom}` },
    layers: [below, roof, { ...annotation, marks: [...annotation.marks, ...laid.marks] }],
  });
  return {
    ok: true,
    svg,
    name: "roof-plan",
    view: { kind: "roof-plan" },
    sheet: {
      scale: `1:${sheet.denom}`,
      w_mm: sheet.w,
      h_mm: sheet.h,
      ...(sheet.paper ? { paper: sheet.paper } : {}),
    },
    notes,
    assumptions: rows,
    warnings,
  };
}

/** Place the levels and pitches against the ink at one scale. The title is added after the count is known. */
function placeLabels(
  laid: PlanLaid,
  rp: RoofPlan,
  scene: Scene3D,
  zero: Um,
  { covered, blank }: ReturnType<typeof coverOf>,
  budget: PlacementBudget,
  assume: (rule: string, field: string, value: unknown, id?: string) => void,
  num: DrawnNumber,
): [Layer, Layer, Layer] {
  const onPlane = (ref?: RoofRef, index?: number) => {
    if (!ref || index === undefined) return undefined;
    const level = budget.find(scene.levels, (l) => l.level === ref.level);
    const plane = level?.roofs[ref.roof]?.planes?.[index];
    if (!plane || !level) return undefined;
    const h = budget.height(plane.ring, plane.z);
    if (!h) return undefined;
    return {
      blank: (x: number, y: number): boolean => blank(laid.back(x, y)),
      contains: (x: number, y: number): boolean => {
        const p = laid.back(x, y);
        return budget.side(plane.ring, p) === 1 && !covered(p, level.elevation + heightAt(h, ...p), ref);
      },
    };
  };
  const thicknessOf = (m: LevelMark): Um => {
    const level = budget.find(scene.levels, (l) => l.level === m.wall?.level);
    return budget.find(level?.walls ?? [], (w) => w.id === m.wall?.id)?.thickness ?? 0;
  };
  /** The plane that meets the mark's own along its ridge: another of the same roof with an edge through the mark. */
  const acrossRidge = (m: LevelMark): number | undefined => {
    const level = budget.find(scene.levels, (l) => l.level === m.roof?.level);
    const planes = level?.roofs[m.roof?.roof as number]?.planes ?? [];
    for (const [i, { ring }] of planes.entries())
      if (
        i !== m.plane &&
        budget.find(
          ring.map((p, k) => [p, ring[(k + 1) % ring.length] as Pt] as const),
          ([a, b]) => lies(m.at, a, b),
        )
      )
        return i;
    return undefined;
  };
  const P = (p: Pt): [number, number] => [laid.x(p[0]), laid.y(p[1])];
  const seg = (a: Pt, b: Pt): Seg => [...P(a), ...P(b)];

  const below = {
    under: rp.wallFaces.filter((f) => f.under).map((f) => seg(f.a, f.b)),
    open: rp.wallFaces.filter((f) => !f.under).map((f) => seg(f.a, f.b)),
  };
  const roofSegs = {
    outlineOnly: rp.outlines.map((l) => seg(l.a, l.b)),
    outline: rp.lines
      .filter((l) => l.kind !== "ridge" && l.kind !== "hip" && l.kind !== "valley")
      .map((l) => seg(l.a, l.b)),
    hip: rp.lines.filter((l) => l.kind === "hip" || l.kind === "valley").map((l) => seg(l.a, l.b)),
    ridge: rp.lines.filter((l) => l.kind === "ridge").map((l) => seg(l.a, l.b)),
    windows: rp.windows.map((l) => seg(l.a, l.b)),
    wallTop: rp.wallTops.map((l) => seg(l.a, l.b)),
  };

  // Arrows (§ 4.3): downhill, from the tail to a tip just short of the head, at most ARROW_MAX long.
  const arrows: Seg[] = [];
  /** Per face: where its pitch is written beside, the arrow's middle and direction, and how far it may slide. */
  const pitchAt: Array<{ x: number; y: number; v: [number, number]; slide: number; text: string } | undefined> = [];
  for (const f of rp.faces) {
    const id = f.roof.id;
    const where = `plane(L${f.roof.level},${f.roof.roof},${f.plane})`;
    const text = num(`${f.pitch}°`);
    if (!f.arrow) {
      assume("roof-plan-arrow-omitted", where, { why: f.noArrow, pitch: f.pitch }, id);
      pitchAt.push(undefined);
      continue;
    }
    const [hx, hy] = P(f.arrow.head);
    const [tx, ty] = P(f.arrow.tail);
    const full = Math.sqrt((tx - hx) * (tx - hx) + (ty - hy) * (ty - hy));
    const u: [number, number] = full > 0 ? [(tx - hx) / full, (ty - hy) / full] : [0, 0];
    const room = full - ARROW_GAP;
    if (room < ARROW_MIN) {
      assume("roof-plan-arrow-omitted", where, { why: "shorter than 4 mm on the sheet", pitch: f.pitch }, id);
      pitchAt.push({ x: (hx + tx) / 2, y: (hy + ty) / 2, v: u, slide: 0, text });
      continue;
    }
    const len = Math.min(ARROW_MAX, room);
    const [px, py] = [hx + u[0] * ARROW_GAP, hy + u[1] * ARROW_GAP];
    const [ex, ey] = [px + u[0] * len, py + u[1] * len];
    const [nx, ny] = [-u[1], u[0]];
    const ink: Seg[] = [
      [ex, ey, px, py],
      [px, py, px + u[0] * BARB_ALONG + nx * BARB_ACROSS, py + u[1] * BARB_ALONG + ny * BARB_ACROSS],
      [px, py, px + u[0] * BARB_ALONG - nx * BARB_ACROSS, py + u[1] * BARB_ALONG - ny * BARB_ACROSS],
    ];
    const crossesWindow = () => {
      if (!rp.panes.length) return false;
      budget.reserve(ink.length * 2);
      const strokes = ink.map(([x, y, x1, y1]) => [laid.back(x, y), laid.back(x1, y1)] as [Pt, Pt]);
      const box = boxOf(strokes);
      return budget.find(rp.panes, (pane) => {
        if (!boxesMeet(box, pane.box)) return false;
        budget.reserve(strokes.length * pane.cost);
        return strokes.some(([a, b]) => crossesPane(a, b, pane));
      });
    };
    if (crossesWindow()) assume("roof-plan-arrow-omitted", where, { why: "crosses a roof window", pitch: f.pitch }, id);
    else pushAll(arrows, ink);
    pitchAt.push({ x: (px + ex) / 2, y: (py + ey) / 2, v: u, slide: len / 2, text });
  }

  const marks: Mark[] = [];
  const placer = new Placer(
    budget,
    laid.frame,
    [
      ...below.under,
      ...below.open,
      ...roofSegs.outlineOnly,
      ...roofSegs.outline,
      ...roofSegs.hip,
      ...roofSegs.ridge,
      ...roofSegs.wallTop,
      ...roofSegs.windows,
      ...arrows,
    ],
    (x, y) => {
      const p = laid.back(x, y);
      return (
        budget.find(rp.panes, (pane) => {
          if (!boxesMeet([p[0], p[1], p[0], p[1]], pane.box) || budget.side(pane.ring, p) === -1) return false;
          budget.reserve(1);
          return !covered(p, heightAt(pane.height, ...p), pane.roof);
        }) !== undefined
      );
    },
  );
  // The north point, where the plan writes one (§ 4.8): its column is reserved for it alone.
  const northMarks: Mark[] = [];
  if (laid.north) {
    const { x: cx, y: cy } = laid.north;
    const [dx, dy] = northOf(scene.meta.north);
    const [ex, ey] = [-dy, dx];
    const r = NORTH_R;
    const kite: Quad = [
      cx + dx * r,
      cy + dy * r,
      cx + ex * 1.6 - dx * r * 0.7,
      cy + ey * 1.6 - dy * r * 0.7,
      cx - dx * r * 0.35,
      cy - dy * r * 0.35,
      cx - ex * 1.6 - dx * r * 0.7,
      cy - ey * 1.6 - dy * r * 0.7,
    ];
    northMarks.push(
      { t: "circle", pen: "thin", x: cx, y: cy, r },
      { t: "fill", boxes: [], quads: [kite], fill: INK, name: "north" },
    );
    northMarks.push({
      t: "text",
      x: cx + dx * NORTH_LETTER,
      y: cy + dy * NORTH_LETTER + 0.3 * NORTH_TEXT,
      size: NORTH_TEXT,
      text: "N",
      anchor: "middle",
    });
  }

  // Level figures (§ 4.4): beside the seen stretch of their own line.
  const kindWords: Record<LevelMark["kind"], string> = {
    ridge: "ridge",
    eaves: "eaves",
    high: "high side",
    "wall-top": "wall top",
  };
  for (const m of rp.marks) {
    const figure = levelFigure(m.z - zero, AS_PRINTED);
    // A wall standing through the roofs is named by its id, never called a chimney (§ 4.6).
    const named = (level: string): string => (m.kind === "wall-top" && m.wall ? `${m.wall.id} ${level}` : level);
    const text = named(figure);
    const drawnText = named(levelFigure(m.z - zero, num));
    const [ax, ay] = P(m.at);
    const line = lineOf(budget, m, rp, scene);
    let v: [number, number] = [1, 0];
    let slide = 0;
    if (line) {
      const [[x0, y0], [x1, y1]] = [P(line[0]), P(line[1])];
      const len = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
      if (len > 0) v = [(x1 - x0) / len, (y1 - y0) / len];
      slide = Math.min(
        Math.sqrt((ax - x0) * (ax - x0) + (ay - y0) * (ay - y0)),
        Math.sqrt((ax - x1) * (ax - x1) + (ay - y1) * (ay - y1)),
      );
    }
    // A ridge's, a high side's or a wall top's stretch is the seen line itself; an eaves line may be hidden in part,
    // and its height belongs to what is seen of it: slid along it only to a point no other surface hides.
    const ok =
      m.kind === "eaves" && m.roof
        ? (x: number, y: number): boolean => !covered(laid.back(x, y), m.z, m.roof as RoofRef)
        : undefined;
    // The mark stands on one face of the wall. Up the sheet its figure is often wider than the band kept outside the
    // plan, and every near place inside lies on the wall's other face: then the figure is tried past that face.
    const across = m.kind === "wall-top" ? thicknessOf(m) : 0;
    const further = across > 0 ? OFFSETS.map((off) => laid.x(across) - laid.x(0) + off) : [];
    const beside = (plane?: number): Mark | undefined =>
      placer.beside(ax, ay, v, slide, drawnText, TEXT.dim, onPlane(m.roof, plane), ok, further);
    let placed = beside(m.plane);
    // A ridge is as much its other plane's: with no place on the first, the level stands on the far side of the line.
    const other = placed || m.kind !== "ridge" ? undefined : acrossRidge(m);
    if (other !== undefined) placed = beside(other);
    if (placed) marks.push(placed);
    else
      assume(
        "roof-plan-text-omitted",
        "level",
        { text, of: kindWords[m.kind], at_mm: [m.at[0] / MM, m.at[1] / MM] },
        m.wall?.id ?? m.roof?.id,
      );
    if (m.kind === "wall-top" && m.wall)
      assume("roof-plan-wall-through", `wall(L${m.wall.level})`, { top: figure }, m.wall.id);
  }
  // Pitches (§ 4.3): beside their arrow.
  rp.faces.forEach((f, i) => {
    const at = pitchAt[i];
    const placed = at && placer.beside(at.x, at.y, at.v, at.slide, at.text, TEXT.dim, onPlane(f.roof, f.plane));
    if (placed) marks.push(placed);
    else
      assume(
        "roof-plan-text-omitted",
        "pitch",
        { text: `${f.pitch}°`, plane: `L${f.roof.level},${f.roof.roof},${f.plane}` },
        f.roof.id,
      );
  });
  if (rp.faces.length > 0) assume("roof-plan-pitch-rounded", "pitch", "degrees to one decimal, from the plane");
  assume("roof-plan-height-tolerance", "hide_um", 1);
  assume("roof-plan-not-drawn", "not_drawn", [
    "gutters and downpipes",
    "tiles and membranes",
    "rafters and purlins",
    // A wall dormer (card RM9.430) is drawn, so a sheet with one does not say otherwise.
    ...(scene.levels.some((l) => l.roofs.some((r) => r.planes?.some((p) => p.dormer))) ? [] : ["dormers"]),
    "parapets",
  ]);

  return [
    {
      name: "below",
      marks: [
        { t: "lines", pen: "thin", name: "wall-face", dash: UNDER_DASH, segs: below.under },
        { t: "lines", pen: "outline", name: "wall-face-open", segs: below.open },
      ],
    },
    {
      name: "roof",
      marks: [
        { t: "lines", pen: "edge", name: "outline-only", segs: roofSegs.outlineOnly },
        { t: "lines", pen: "outline", name: "roof-outline", segs: roofSegs.outline },
        { t: "lines", pen: "edge", name: "hip", segs: roofSegs.hip },
        { t: "lines", pen: "outline", name: "ridge", segs: roofSegs.ridge },
        { t: "lines", pen: "outline", name: "wall-top", segs: roofSegs.wallTop },
        { t: "lines", pen: "edge", name: "roof-window", segs: roofSegs.windows },
      ],
    },
    {
      name: "annotation",
      marks: [{ t: "lines", pen: "thin", name: "arrows", segs: arrows }, ...northMarks, ...marks],
    },
  ];
}

/**
 * Whether a plan point at height `z` is strictly under a surface of another roof, or a wall's own top, standing more
 * than {@link HIDE_UM} higher there: the rule `roofPlan` hides by (§ 5), for where an eaves figure may stand.
 */
function coverOf(scene: Scene3D, budget: PlacementBudget, walls: Map<Level, WallSurface[]>) {
  const topsOf = (l: Level) => {
    const tops = walls.get(l) ?? [];
    budget.reserve(tops.length);
    return tops.map(({ rings, h }) => {
      budget.visit?.();
      return { level: l.level, roof: -1, rings, h };
    });
  };
  const surfaces = scene.levels.flatMap((l) => [
    ...l.roofs.flatMap((r, i) =>
      (r.planes ?? []).flatMap((p) => {
        budget.reserve(p.z.length);
        const h = budget.height(
          p.ring,
          p.z.map((v) => {
            budget.visit?.();
            return v + l.elevation;
          }),
        );
        return h ? [{ level: l.level, roof: i, rings: [p.ring], h }] : [];
      }),
    ),
    ...topsOf(l),
  ]);
  // A clear label cannot cross drawn edges. Its centre must also be
  // outside solid footprints, including walls (but excluding their holes)
  // and outlines whose unknown height excludes them from occlusion.
  budget.reserve(scene.levels.length);
  const outlines = scene.levels.flatMap((l) => {
    budget.reserve(l.roofs.length);
    return l.roofs.flatMap((r) => (r.planes?.length ? [] : [r.ring]));
  });
  return {
    blank: (p: Pt) =>
      !budget.find(outlines, (r) => budget.side(r, p) !== -1) &&
      !budget.find(surfaces, (s) =>
        s.rings.every((r, i) => (i === 0 ? budget.side(r, p) !== -1 : budget.side(r, p) !== 1)),
      ),
    covered: (p: Pt, z: Um, roof: RoofRef) =>
      budget.find(
        surfaces,
        (s) =>
          !(s.level === roof.level && s.roof === roof.roof) &&
          s.rings.every((r, i) => budget.side(r, p) === (i === 0 ? 1 : -1)) &&
          heightAt(s.h, p[0], p[1]) - z > HIDE_UM,
      ) !== undefined,
  };
}

/** Fold endpoints directly: even an outline-only roof may have more points than a JS call can take. */
export function planExtent(rp: Pick<RoofPlan, "lines" | "wallFaces" | "wallTops" | "outlines">): PlanExtent {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const lines of [rp.lines, rp.wallFaces, rp.wallTops, rp.outlines])
    for (const { a, b } of lines) {
      x0 = Math.min(x0, a[0], b[0]);
      y0 = Math.min(y0, a[1], b[1]);
      x1 = Math.max(x1, a[0], b[0]);
      y1 = Math.max(y1, a[1], b[1]);
    }
  return { x0, y0, x1, y1 };
}

/** Try at most one wall and one footprint. Check the actual paste with the same resolver and
 * view budget, without asking for a further suggestion. A polygon with one eave can cover
 * an L-shaped footprint that a rectangular gable cannot. */
function noRoof(source: string, opts: DrawOptions, scene: Scene3D, storeys: readonly Storey[]): DrawResult {
  if (hasDemolishedRoof(scene.meta.assumptions))
    return refuse(
      "E3D_NO_ROOF",
      scene.levels.some((l) => l.roofs.length)
        ? "no roof planes remain after demolition, so there is no roof plan to draw"
        : "no roof remains after demolition, so there is no roof plan to draw",
    );
  const why = "the plan declares no roof planes, so there is no roof plan to draw";
  const parsed = core.parse(source).plan;
  const levels = parsed?.body.filter((n) => n.kind === "level") ?? [];
  const target = levels.reduce<(typeof levels)[number] | undefined>(
    (best, l) => (!best || l.level > best.level ? l : best),
    undefined,
  );
  const storey = target ? storeys.find((s) => s.level === target.level) : storeys[0];
  const wall = storey?.ir.walls.find(
    (w) => w.category === "exterior" && w.closed && w.status !== "demolish" && w.points.length === 4 && !w.arcs,
  );
  const ring = scene.levels.find((l) => l.level === storey?.level)?.footprint[0];
  const candidates: string[] = [];
  if (wall) candidates.push(`roof overhang 400 wall ${wall.id} ridge x pitch 35`);
  if (ring && ring.length >= 3) {
    const points = ring.map(([x, y]) => `(${roundUm(x / MM)},${roundUm(y / MM)})`).join(" ");
    candidates.push(`roof polygon ${points} edges eave${" verge".repeat(ring.length - 1)} pitch 10`);
  }
  // Statement spans include the closing brace. For the plan itself skip
  // trailing comment trivia, which may contain braces of its own.
  let end = target?.span ? target.span.end - 1 : source.lastIndexOf("}");
  if (!target && parsed?.comments) {
    for (let i = parsed.comments.length - 1; i >= 0; i--) {
      const comment = parsed.comments[i];
      if (!comment || comment.span.start > end) continue;
      if (comment.span.end <= end) break;
      end = source.lastIndexOf("}", comment.span.start - 1);
    }
  }
  for (const line of candidates) {
    const trial = draw(`${source.slice(0, end)}\n  ${line}\n${source.slice(end)}`, opts, false);
    if (trial.ok && target)
      return refuse(
        "E3D_NO_ROOF",
        `${why}; no suitable roof line at plan scope. Before the closing brace of level ${target.level}, add
  ${line}`,
      );
    if (trial.ok) return refuse("E3D_NO_ROOF", `${why}; for example, before the plan's closing brace add: ${line}`);
  }
  return refuse("E3D_NO_ROOF", `${why}; no suitable roof line could be suggested for this plan`);
}
