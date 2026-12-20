/**
 * A plan's roof plan as one SVG sheet (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 2, 4, 6): what
 * `roofPlan` says is seen from above, laid out at a scale off the shared ladder, with the pens of § 4, one arrow
 * and the pitch per plane seen, the levels from ±0, a north point where the plan writes `north`, and what a reader
 * must be told of what is not in it. Pure: source in, text out, the same bytes every time. A plan that declares no
 * roof planes is refused by name (`E3D_NO_ROOF`), never drawn empty.
 *
 * Words beside a line never sit on a line or on other words. Each is tried in turn at places worked out from the
 * shape it labels (beside the seen stretch of its line, or beside its arrow, on either side and a little further
 * out, or along the stretch), measured with the widths the sheet is laid out by; the first place that is clear,
 * inside the drawing's band, is taken. Where none is, the words are left off the sheet and the ledger says so
 * (`roof-plan-text-omitted`).
 */
import * as core from "@chanmeng666/archlang";
import { adaptPlan } from "../adapter/adapt.js";
import { NOT_FOR_CONSTRUCTION, type Words } from "../drawing/annotate.js";
import { layOutPlan, NORTH_R, type PlanExtent, type PlanLaid } from "../drawing/plan-sheet.js";
import { chooseSheet, type Sheet } from "../drawing/sheet.js";
import { INK, MARGIN, TEXT, widthOf } from "../drawing/style.js";
import { type Layer, type Mark, type Quad, type Seg, writeSvg } from "../drawing/svg.js";
import type { Storey } from "../scene3d/build.js";
import type { Assumption, Pt, Scene3D, Um } from "../scene3d/types.js";
import { type DrawOptions, type DrawResult, levelFigure, MAX_VIEW_LOOKS, zeroOf } from "../section/draw.js";
import { heightAt, heightOf, sideOf } from "./geometry.js";
import { type Cover, HIDE_UM, type LevelMark, type RoofPlan, type RoofRef, roofPlan } from "./plan.js";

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

const MM = 1000;
type Rect = [number, number, number, number];

const refuse = (code: "E3D_NO_ROOF" | "E3D_VIEW_TOO_LARGE", message: string): DrawResult => ({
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

/** Places words where nothing is: every line drawn and every text already placed is in the way. */
class Placer {
  readonly taken: Rect[] = [];
  constructor(
    private readonly frame: Rect,
    private readonly segs: readonly Seg[],
  ) {}
  /** The text, its middle at `(cx, cy)`, if it is clear there; it is then in the way of the next. */
  at(cx: number, cy: number, text: string, size: number): Mark | undefined {
    const base = cy + 0.3 * size;
    const r = textRect(cx, base, text, size);
    const [f0, f1, f2, f3] = this.frame;
    if (r[0] < f0 || r[1] < f1 || r[2] > f2 || r[3] > f3) return undefined;
    const g = grown(r, TEXT_CLEAR);
    if (this.taken.some((t) => meets(g, t)) || this.segs.some((s) => crosses(s, g))) return undefined;
    this.taken.push(r);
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
    ok: (x: number, y: number) => boolean = () => true,
  ): Mark | undefined {
    const [w, h] = [widthOf(text, size), size];
    // One way along the line, so that "first" is the same on every line: rightwards, or up the sheet.
    const [vx, vy] = v[0] > 0 || (v[0] === 0 && v[1] < 0) ? v : [-v[0], -v[1]];
    const reach = (dx: number, dy: number): number => (Math.abs(dx) * w) / 2 + (Math.abs(dy) * h) / 2;
    const step = reach(vx, vy) + 1;
    const slides = [0, step, -step, 2 * step, -2 * step].filter(
      (s) => Math.abs(s) <= slide && ok(ax + vx * s, ay + vy * s),
    );
    for (const off of OFFSETS)
      for (const s of slides)
        for (const [nx, ny] of [
          [vy, -vx],
          [-vy, vx],
        ] as const) {
          const e = reach(nx, ny) + off;
          const m = this.at(ax + vx * s + nx * e, ay + vy * s + ny * e, text, size);
          if (m) return m;
        }
    return undefined;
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
function lineOf(m: LevelMark, rp: RoofPlan, scene: Scene3D): [Pt, Pt] | undefined {
  if (m.kind === "wall-top") {
    const l = rp.wallTops.find(
      (t) => t.wall.level === m.wall?.level && t.wall.id === m.wall?.id && lies(m.at, t.a, t.b),
    );
    return l ? [l.a, l.b] : undefined;
  }
  if (m.kind === "eaves") {
    const level = scene.levels.find((l) => l.level === m.roof?.level);
    return level?.roofs[m.roof?.roof as number]?.planes?.[m.plane as number]?.datum?.line;
  }
  const l = rp.lines.find(
    (x) => x.kind === m.kind && sameRoof(x.roof, m.roof) && x.plane === m.plane && lies(m.at, x.a, x.b),
  );
  if (l) return [l.a, l.b];
  // A line another surface draws (a roof against a wall's own top, the top drawing it): the stretch drawn there.
  const other = [...rp.lines, ...rp.wallTops].find((x) => lies(m.at, x.a, x.b));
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
export function drawRoofPlan(source: string, opts: DrawOptions = {}): DrawResult {
  const plan = adaptPlan(source, opts);
  if (!plan.ok) return plan;
  const { scene, storeys, warnings } = plan;
  if (!scene.levels.some((l) => l.roofs.some((r) => (r.planes ?? []).length > 0))) return noRoof(scene, storeys);
  const rp = roofPlan(scene, MAX_VIEW_LOOKS);
  if ("tooLarge" in rp)
    return refuse(
      "E3D_VIEW_TOO_LARGE",
      `this roof plan takes ${rp.looks} looks, over the limit of ${MAX_VIEW_LOOKS}; nothing is drawn. Fewer roof planes, or fewer that overlap, make it smaller`,
    );
  const slots: Slot[] = scene.levels.flatMap((l) =>
    l.roofs.map((roof, i) => ({ ref: { level: l.level, roof: i, id: roof.id }, roof })),
  );
  if (rp.outlineOnly.length === slots.length) return noRoof(scene, storeys);
  const covered = coverOf(scene);

  const zero = zeroOf(scene, storeys);
  const storeyName = (n: number): string => scene.levels.find((l) => l.level === n)?.name ?? `Level ${n}`;
  const named = (ref: RoofRef): Words =>
    slots.filter((s) => s.ref.id === ref.id).length > 1
      ? { zh: `${ref.id}（“${storeyName(ref.level)}”层）`, en: `${ref.id} (storey "${storeyName(ref.level)}")` }
      : { zh: ref.id, en: ref.id };
  const coverName = (c: Cover): Words =>
    "roof" in c ? named(c.roof) : { zh: `墙 ${c.wall.id}`, en: `wall ${c.wall.id}` };
  const field = (ref: RoofRef): string => `roof(L${ref.level})`;

  const rows: Assumption[] = scene.meta.assumptions.filter((a) => a.kind === "roof");
  const assume = (rule: string, f: string, value: unknown, id?: string): void => {
    rows.push({ kind: "view", ...(id !== undefined ? { id } : {}), field: f, value, provenance: "default", rule });
  };
  const notes: Words[] = [];

  // ±0 (§ 4.4, § 6).
  const datum = scene.levels.find((l) => l.elevation === zero);
  if (datum && (datum.name !== undefined || scene.levels.length > 1)) {
    const name = storeyName(datum.level);
    notes.push({
      zh: `标高以 ±0.000 为准，即“${name}”层楼面，单位米。`,
      en: `Levels in metres from ±0.000, the floor of the storey "${name}".`,
    });
    assume("roof-plan-datum", "datum", { storey: name, level: datum.level });
  } else if (datum) {
    notes.push({ zh: "标高以 ±0.000 为准，即室内地面，单位米。", en: "Levels in metres from ±0.000, the floor." });
    assume("roof-plan-datum", "datum", { storey: null, level: datum.level });
  } else {
    notes.push({ zh: "标高以 ±0.000 为准，单位米。", en: "Levels in metres from ±0.000." });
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
        zh: `屋面 ${a.zh} 与 ${b.zh} 怎样相交（天沟）没有声明：重叠处每一处只画较高的一个，各自止于自己的轮廓。`,
        en: `Where roofs ${a.en} and ${b.en} meet is not declared (no valleys): where they overlap only the higher at each place is drawn, and each ends at its own outline.`,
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
    notes.push({
      zh: `屋面 ${a.zh} 没有声明坡面：只画轮廓，不标坡度与标高，也不参与遮挡。`,
      en: `Roof ${a.en} declares no planes: its outline only, with no fall or level, and it hides nothing.`,
    });
    assume("roof-plan-outline-only", field(r), "outline only", r.id);
  }
  const hipped: RoofRef[] = [];
  for (const j of rp.joinsNotDrawn) if (!hipped.some((r) => sameRoof(r, j.roof))) hipped.push(j.roof);
  for (const r of hipped) {
    const a = named(r);
    notes.push({ zh: `未画斜脊（屋面 ${a.zh}）。`, en: `Not drawn: the hips of roof ${a.en}.` });
    assume(
      "roof-plan-omits-hips",
      field(r),
      { joins_not_drawn: rp.joinsNotDrawn.filter((j) => sameRoof(j.roof, r)).length },
      r.id,
    );
  }
  const windows = storeys.reduce(
    (n, s) => n + s.ir.elements.filter((e) => e.kind === "roof_window" && (e as { roof?: string }).roof !== "").length,
    0,
  );
  if (windows > 0) {
    notes.push({ zh: `未画屋面窗（${windows} 个）。`, en: `Not drawn: roof windows (${windows}).` });
    assume("roof-plan-omits-roof-windows", "roof_windows", windows);
  }
  if (rp.noRoofWritten) {
    notes.push({
      zh: "平面图没有给建筑的一部分写屋面：那里的外墙按实线画。",
      en: "The plan writes no roof over part of the building: its outer walls are drawn solid there.",
    });
    assume("roof-plan-no-roof-written", "outer_wall_face", "drawn solid where no roof is over it");
  }
  for (const s of slots) {
    if (s.roof.fields?.eaves !== "default") continue;
    const h = s.roof.planes?.find((p) => p.datum?.source === "storey")?.datum?.z;
    if (h === undefined) continue;
    const a = named(s.ref);
    notes.push({
      zh: `屋面 ${a.zh} 没有写檐口高度，按层高 ${h / MM} mm 取。`,
      en: `Roof ${a.en} writes no eaves height; the storey's ${h / MM} mm is taken.`,
    });
  }

  // The sheet: what is drawn sets the extent; the scale is the finest of the ladder that fits.
  const pts: Pt[] = [
    ...rp.lines.flatMap((l) => [l.a, l.b]),
    ...rp.wallFaces.flatMap((l) => [l.a, l.b]),
    ...rp.wallTops.flatMap((l) => [l.a, l.b]),
    ...rp.outlines.flatMap((l) => [l.a, l.b]),
  ];
  const extent: PlanExtent = {
    x0: Math.min(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])),
    x1: Math.max(...pts.map((p) => p[0])),
    y1: Math.max(...pts.map((p) => p[1])),
  };
  const northWritten = core.parse(source).plan?.northSpan !== undefined;
  const block = { title: ROOF_PLAN_TITLE, plan: scene.meta.name, notes };
  const sheet: Sheet = chooseSheet((denom, width) => layOutPlan(extent, block, northWritten, denom, width));
  const width = sheet.w - 2 * MARGIN;
  const size = layOutPlan(extent, block, northWritten, sheet.denom, width);
  const laid: PlanLaid = layOutPlan(
    extent,
    block,
    northWritten,
    sheet.denom,
    width,
    (sheet.w - size.w) / 2,
    (sheet.h - size.h) / 2,
  );
  const P = (p: Pt): [number, number] => [laid.x(p[0]), laid.y(p[1])];
  const seg = (a: Pt, b: Pt): Seg => [...P(a), ...P(b)];

  const below = {
    under: rp.wallFaces.filter((f) => f.under).map((f) => seg(f.a, f.b)),
    open: rp.wallFaces.filter((f) => !f.under).map((f) => seg(f.a, f.b)),
  };
  const roofSegs = {
    outlineOnly: rp.outlines.map((l) => seg(l.a, l.b)),
    outline: rp.lines.filter((l) => l.kind !== "ridge").map((l) => seg(l.a, l.b)),
    ridge: rp.lines.filter((l) => l.kind === "ridge").map((l) => seg(l.a, l.b)),
    wallTop: rp.wallTops.map((l) => seg(l.a, l.b)),
  };

  // Arrows (§ 4.3): downhill, from the tail to a tip just short of the head, at most ARROW_MAX long.
  const arrows: Seg[] = [];
  /** Per face: where its pitch is written beside, the arrow's middle and direction, and how far it may slide. */
  const pitchAt: Array<{ x: number; y: number; v: [number, number]; slide: number; text: string } | undefined> = [];
  for (const f of rp.faces) {
    const id = f.roof.id;
    const where = `plane(L${f.roof.level},${f.roof.roof},${f.plane})`;
    const text = `${f.pitch}°`;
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
    arrows.push(
      [ex, ey, px, py],
      [px, py, px + u[0] * BARB_ALONG + nx * BARB_ACROSS, py + u[1] * BARB_ALONG + ny * BARB_ACROSS],
      [px, py, px + u[0] * BARB_ALONG - nx * BARB_ACROSS, py + u[1] * BARB_ALONG - ny * BARB_ACROSS],
    );
    pitchAt.push({ x: (px + ex) / 2, y: (py + ey) / 2, v: u, slide: len / 2, text });
  }

  const marks: Mark[] = [];
  const placer = new Placer(laid.frame, [
    ...below.under,
    ...below.open,
    ...roofSegs.outlineOnly,
    ...roofSegs.outline,
    ...roofSegs.ridge,
    ...roofSegs.wallTop,
    ...arrows,
  ]);
  // The north point, where the plan writes one (§ 4.8): it is in the way of every word after it.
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
    placer.taken.push([cx - r, cy - r, cx + r, cy + r]);
    const n = placer.at(cx + dx * (r + 2.5), cy + dy * (r + 2.5), "N", NORTH_TEXT);
    if (n) northMarks.push(n);
  }

  // Level figures (§ 4.4): beside the seen stretch of their own line.
  const kindWords: Record<LevelMark["kind"], string> = {
    ridge: "ridge",
    eaves: "eaves",
    high: "high side",
    "wall-top": "wall top",
  };
  for (const m of rp.marks) {
    const figure = levelFigure(m.z - zero);
    // A wall standing through the roofs is named by its id, never called a chimney (§ 4.6).
    const text = m.kind === "wall-top" && m.wall ? `${m.wall.id} ${figure}` : figure;
    const [ax, ay] = P(m.at);
    const line = lineOf(m, rp, scene);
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
    const placed = placer.beside(ax, ay, v, slide, text, TEXT.dim, ok);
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
    if (!at) return;
    const placed = placer.beside(at.x, at.y, at.v, at.slide, at.text, TEXT.dim);
    if (placed) marks.push(placed);
    else
      assume(
        "roof-plan-text-omitted",
        "pitch",
        { text: at.text, plane: `L${f.roof.level},${f.roof.roof},${f.plane}` },
        f.roof.id,
      );
  });
  if (rp.faces.length > 0) assume("roof-plan-pitch-rounded", "pitch", "degrees to one decimal, from the plane");
  assume("roof-plan-height-tolerance", "hide_um", 1);
  assume("roof-plan-not-drawn", "not_drawn", [
    "gutters and downpipes",
    "tiles and membranes",
    "rafters and purlins",
    "dormers",
    "parapets",
  ]);

  const layers: Layer[] = [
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
        { t: "lines", pen: "outline", name: "ridge", segs: roofSegs.ridge },
        { t: "lines", pen: "outline", name: "wall-top", segs: roofSegs.wallTop },
      ],
    },
    {
      name: "annotation",
      marks: [{ t: "lines", pen: "thin", name: "arrows", segs: arrows }, ...northMarks, ...marks, ...laid.marks],
    },
  ];
  const title = ROOF_PLAN_TITLE;
  const svg = writeSvg({
    w: sheet.w,
    h: sheet.h,
    title: `${scene.meta.name}: ${title.zh} ${title.en} (${NOT_FOR_CONSTRUCTION.zh}; ${NOT_FOR_CONSTRUCTION.en})`,
    data: { view: "roof-plan", scale: `1:${sheet.denom}` },
    layers,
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

/**
 * Whether a plan point at height `z` is strictly under a surface of another roof, or a wall's own top, standing more
 * than {@link HIDE_UM} higher there: the rule `roofPlan` hides by (§ 5), for where an eaves figure may stand.
 */
function coverOf(scene: Scene3D): (p: Pt, z: Um, roof: RoofRef) => boolean {
  const surfaces = scene.levels.flatMap((l) => [
    ...l.roofs.flatMap((r, i) =>
      (r.planes ?? []).flatMap((p) => {
        const h = heightOf(
          p.ring,
          p.z.map((v) => v + l.elevation),
        );
        return h ? [{ level: l.level, roof: i, rings: [p.ring], h }] : [];
      }),
    ),
    ...l.walls
      .filter((w) => w.heightAuthored)
      .flatMap((w) =>
        w.footprint.map((f) => ({
          level: l.level,
          roof: -1,
          rings: [f.outer, ...(f.holes ?? [])],
          h: { gx: 0, gy: 0, c: l.elevation + w.height },
        })),
      ),
  ]);
  return (p, z, roof) =>
    surfaces.some(
      (s) =>
        !(s.level === roof.level && s.roof === roof.roof) &&
        sideOf(s.rings[0] as Pt[], p[0], p[1]) === 1 &&
        s.rings.slice(1).every((r) => sideOf(r, p[0], p[1]) === -1) &&
        heightAt(s.h, p[0], p[1]) - z > HIDE_UM,
    );
}

/** The refusal of a plan that declares no roof planes, with a line it could carry (§ 6). */
function noRoof(scene: Scene3D, storeys: readonly Storey[]): DrawResult {
  const wall = storeys.flatMap((s) => s.ir.walls).find((w) => w.category === "exterior" && w.closed);
  const ring = scene.levels.flatMap((l) => l.footprint)[0] ?? [];
  const mm = (v: Um): number => Math.round(v / MM);
  const line = wall
    ? `roof overhang 400 wall ${wall.id} ridge x pitch 35`
    : `roof polygon ${ring.map((p) => `(${mm(p[0])},${mm(p[1])})`).join(" ")} rise up pitch 10`;
  return refuse(
    "E3D_NO_ROOF",
    `the plan declares no roof planes, so there is no roof plan to draw; a roof declares them with, for example: ${line}`,
  );
}
