/**
 * Annotation-quality advisories over the plan's HAND-WRITTEN dimensions: `W_DIM_INSIDE`
 * (a dimension line landing inside the building) and `W_DIM_OVERLAP` (two dimensions
 * drawn on top of each other). Both are advisory with a machine-applicable fix — the
 * compiler never re-stages an author's `dim` on its own (ADR 0005). The third rule here,
 * `W_OPENING_NOT_DIMENSIONED`, is the one exception to "hand-written only": it reports an
 * opening the `dims auto all` chains leave out (see {@link openingNotDimensioned}).
 *
 * `W_DIM_INSIDE` — a hand-written dimension line lands inside the building.
 *
 * A `dim`'s line is drawn `offset` away along the LEFT normal of from→to, so the
 * ENDPOINT ORDER is what chooses which side it lands on — reversing a dim mirrors it
 * across the measured segment. The classic mistake is writing the two points in the
 * order they read on screen and getting the line pushed back INTO the plan, where it
 * crosses room labels, furniture and wall poché instead of reading in the page margin.
 *
 * The rule fires only when the middle of the dimension LINE (not its witness lines), or a point a
 * quarter or an eighth of the way in from either end, falls inside the room-extents bounding box AND on a room's floor or in a wall (the notch of an L-shaped
 * house and a courtyard are open ground, card RM9.530), and only for dims that came from source — the
 * `dims auto` chains are synthesized at scene-build and never enter the IR, so a
 * wall-thickness call-out can never trip it. A hand-written zero-offset dim is skipped
 * too: it sits ON its measured segment by definition.
 *
 * Advisory, with a machine-applicable fix that swaps the endpoints **when the swap
 * actually moves the line out**. The predicate is `dimReadsInside` in `geometry.ts`,
 * and the fix producer re-asks it of the mirrored geometry rather than keeping a
 * second copy — see {@link import("../../fix-producers.js").dimSwapFix}. A dimension
 * that runs THROUGH the building reads inside either way: it keeps the warning and
 * gets no edit (offering one made `arch fix` oscillate forever), so the hint says what
 * is actually wrong instead of advising a swap that would not help.
 */

import { openingClauseOf } from "../../wall-ref.js";
import type { Diagnostic, Span } from "../../diagnostics.js";
import { pointInRoomBox } from "../../analyze.js";
import type { Bounds } from "../../geometry.js";
import { distPointToWallSegment, emptyBounds, extendBounds, length, normal, sub, unit } from "../../geometry.js";
import { arcExtremes } from "../../geometry/arc.js";
import { type DimBuilding, dimLineMid, dimReadsInside, dimSwapped } from "../../geometry/dim-side.js";
import { type GridBox, overlapIndex } from "../../geometry/grid-index.js";
import { det } from "../../algebra/d4-ops.js";
import type { Point } from "../../ast.js";
import type { RDim, RDoor, ROpening, RWindow } from "../../ir.js";
import { unchainedOpenings } from "../unchained-openings.js";
import { fixesFrom } from "../../fix-producers.js";
import { dimBumpFix, dimSwapFix, dimTextFix } from "../../lint-fix-producers.js";
import { CHAIN_STEP, SHEET_MM } from "../../sheet.js";
import { fmt2, fmt3, fmtMessage, fmtMm, MODEL_RANGE_MM } from "../../num-format.js";
import { textWidth } from "../../text-metrics.js";
import type { LintContext, LintRule } from "../context.js";
import { openingName, wallPhrase } from "../element-phrases.js";
import { capFirst } from "../../naming.js";
import { storeyAllowance } from "../storey-allowance.js";
import { unfitForAll } from "../fix-for-all.js";

export const dimInside: LintRule = {
  name: "dim-inside",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_DIM_INSIDE"],
  check(ctx: LintContext): Diagnostic[] {
    const dims = ctx.ir.elements.filter((e): e is RDim => e.kind === "dim");
    if (dims.length === 0 || ctx.roomRects.size === 0) return [];

    // Room extents (the building box a dimension should read outside of).
    const box: Bounds = emptyBounds();
    for (const r of ctx.roomRects.values()) {
      extendBounds(box, r.x, r.y);
      extendBounds(box, r.x + r.w, r.y + r.h);
    }

    const building: DimBuilding = { box, holds: floorOrWall(ctx) };

    const out: Diagnostic[] = [];
    const seen = new Set<string>();
    const swapClears = (dm: RDim): boolean => dimReadsInside(dm, building) && !dimReadsInside(dimSwapped(dm), building);
    const drawnBy = byStatement(dims);
    for (const dm of dims) {
      if (!dm.span || dm.offset === 0) continue;
      // One warning per SOURCE statement: a dim inside a `for` loop resolves many
      // times over one span, and the fix would otherwise be offered N times. The FILE is
      // part of that identity — two modules' spans are offsets into different sources, so
      // an equal `start:end` pair is not the same statement. Per PLACEMENT, though
      // ({@link reportKey}): each `place`d instance of the statement answers for itself.
      const key = reportKey(dm);
      if (seen.has(key)) continue;
      // Asked of the middle, quarter and eighth points of the offset line, not the endpoints: a
      // dimension legitimately runs corner to corner, so its endpoints sit ON the box edges.
      // (`dimReadsInside`.)
      if (!dimReadsInside(dm, building)) continue;
      seen.add(key);
      // The swap mirrors the line ACROSS the measured segment, so it only reaches the
      // outside when the segment is at the building's edge. A dimension running through
      // the plan is inside either way — the same predicate, asked of the swapped
      // geometry, is what `dimSwapFix` withholds the edit on, and it is what the hint
      // must agree with: advising a swap that cannot help would be false either way.
      const swapHelps = !dimReadsInside(dimSwapped(dm), building);
      // The edit swaps every dimension the statement draws, so each must need it (RM9.538).
      const drawn = drawnBy.get(key)!;
      const d: Diagnostic = {
        severity: "warning",
        code: "W_DIM_INSIDE",
        ...ctx.at(dm),
        // The offset as WRITTEN: a reflecting frame negated it on the way into plan space.
        message: `The dimension from ${pointWords(dm.from)} to ${pointWords(dm.to)} draws its line inside the building — the \`offset ${fmtMessage((offsetSign(ctx, dm) ?? 1) * dm.offset)}\` pushes it into the plan, not out to the margin.`,
        hints: [
          swapHelps
            ? "Swap the two endpoints (or negate the offset) so the dimension reads outside the building."
            : "This dimension runs THROUGH the building, so neither endpoint order puts its line outside — swapping or negating the offset only mirrors it to the other interior side. Measure along a facade instead, or raise the `offset` until the line clears the plan; leave the warning if the interior dimension is deliberate.",
        ],
        ...fixesFrom(dimSwapFix(dm, building)),
      };
      if (d.fixes && !drawn.every(swapClears)) unfitForAll.set(d, "they do not all need the same edit");
      out.push(d);
    }
    return out;
  },
};

/**
 * Is a point on a room's floor or in a wall's body? Read off the shapes, through an index of their
 * boxes built at the first question: each dimension asks at most fifteen times (five
 * points of its line, of the swapped one for the hint, and of that for the fix), and reads the rooms and
 * walls whose boxes hold its point.
 */
function floorOrWall(ctx: LintContext): (p: Point) => boolean {
  let near: { rooms: (q: GridBox) => number[]; walls: (q: GridBox) => number[] } | undefined;
  const boxes = [...ctx.roomRects.values()];
  return (p) => {
    near ??= {
      rooms: overlapIndex(boxes.map((r) => ({ minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h }))),
      walls: overlapIndex(
        ctx.wallSegs.map((s) => {
          const b = emptyBounds();
          for (const q of s.arc ? arcExtremes(s.arc) : [s.a, s.b]) {
            extendBounds(b, q.x - s.thickness / 2, q.y - s.thickness / 2);
            extendBounds(b, q.x + s.thickness / 2, q.y + s.thickness / 2);
          }
          return b;
        }),
      ),
    };
    const at = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
    return (
      near.rooms(at).some((i) => pointInRoomBox(p, boxes[i]!)) ||
      near.walls(at).some((i) => {
        const s = ctx.wallSegs[i]!;
        return distPointToWallSegment(p, s) <= s.thickness / 2;
      })
    );
  };
}

/* ---------------------------------------------------------------------------
 * W_DIM_OVERLAP — two hand-written dimensions drawn on top of each other.
 * ------------------------------------------------------------------------- */

/**
 * `W_DIM_OVERLAP` — advisory: two hand-written dimensions collide on the sheet.
 *
 * ArchLang never re-staggers a `dim`: the author's `offset` **is** the tier control, and a
 * layout pass that silently moved a dimension would be exactly the invisible architect
 * ADR 0005 forbids. So a collision is reported, with a machine-applicable fix that bumps
 * the offset out by whole {@link CHAIN_STEP} tiers — the author accepts it or doesn't.
 *
 * **What "overlap" means here.** A dimension's *drawn extent* is an oriented band in the
 * frame of its own measured segment: the dimension line and its two station ticks, plus
 * the length text riding above the line's midpoint. Two dims collide when those bands
 * intersect. Three deliberate restrictions keep the rule honest:
 *
 *  - **Only PARALLEL pairs.** Two chains meeting at a building corner cross by
 *    construction; that is correct drafting, and an offset bump could not separate them
 *    anyway. Non-parallel dims are never compared.
 *  - **The station ticks are excluded from the ALONG extent.** Adjacent members of a
 *    dimension chain (`0→4000`, `4000→7000`) deliberately *share* the tick where they
 *    meet — the touching case must not warn — so the along-extent is the measured run
 *    itself (unioned with the text box, which can overhang a short run) and the overlap
 *    test is strict.
 *  - **Only across DIFFERENT source statements.** Two instances of one `dim` inside a
 *    `for` share an `offset` expression, so no bump can separate them; flagging them
 *    would offer a fix that does not fix.
 *
 * Each statement is reported once per placement, over one dimension it collides with
 * ({@link overlapTree}), so a group drawn over each other gets one report fewer than it has
 * members, in whatever order the statements are written.
 *
 * A zero-offset dim is skipped for the same reason `dimInside` skips it — it sits ON its
 * measured segment by contract (the canonical wall-thickness call-out), and a bump would
 * have no side to move to. `dims auto` chains are synthesized at scene-build, never enter
 * the IR, and already tier themselves; see the note at the top of this file.
 */
export const dimOverlap: LintRule = {
  name: "dim-overlap",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_DIM_OVERLAP"],
  check(ctx: LintContext): Diagnostic[] {
    const dims = ctx.ir.elements.filter((e): e is RDim => e.kind === "dim");
    if (dims.length < 2) return [];
    const { dimFont, tick } = annotationSizes(ctx);
    // Cross-axis reach of one dim's band, measured from its own drawn line: BACK past the
    // line is the station tick (a unit 45° slash of length `tick`, so `tick/√2` across),
    // FORWARD is the text — `dimFont * 0.7` of standoff (elements/dim.ts) plus half a cap
    // height. Identical for every dim, so it is computed once rather than stored per band.
    const back = tick * Math.SQRT1_2;
    const fore = dimFont * 1.2;
    const step = CHAIN_STEP * dimFont;

    // Rank each file at its first drawn dimension in expansion order. Comparing
    // individual placements across files can cycle when a component is placed late.
    const files = new Map<string | undefined, number>();
    const bands = dims.filter(hasDrawnBand).map((dm) => {
      const rank = files.get(dm._file) ?? files.size;
      files.set(dm._file, rank);
      return band(dm, dimFont, rank);
    });
    // The boxes first, as most pairs are far apart: along the line a band ends at `half`, and across it
    // within `back + fore`.
    const slack = 2 * (back + fore) + 1;
    const near = (a: Band, b: Band): boolean =>
      Math.abs(a.mid.x - b.mid.x) <= a.halfX + b.halfX + slack &&
      Math.abs(a.mid.y - b.mid.y) <= a.halfY + b.halfY + slack;
    const meet = (a: Band, b: Band): boolean => near(a, b) && parallel(a, b) && collide(a, b, back, fore);
    const out: Diagnostic[] = [];
    const tree = overlapTree();
    // A single edit moves every copy, even across placements. Count the zero-offset
    // and degenerate copies too: if one does not need the edit, it cannot be shared.
    const drawnBy = byStatement(dims, dimKey);
    const shared = (b: Band) => drawnBy.get(b.key)!.length > 1 || ctx.building.sharedDims?.has(b.key);
    const size = { back, fore, step };
    const reserved: Band[] = [];
    const search = storeyAllowance(ctx.building.planSteps);
    // Check the rounded source edit, both on its own and with the other edits. Each retry
    // jumps past the blocker. Charge a whole scan before building even one candidate.
    const cutShort = "The offset search reached its step limit. Check the remaining hand-written dimensions by eye.";
    const freeTier = (b: Band, other: Band, sign: 1 | -1): number | "budget" | null => {
      let k = tiersPast(b, other, size);
      const off = b.dm.offset;
      const dir = Math.sign(off);
      while (search.take(1 + bands.length + reserved.length)) {
        const offset = Math.round(sign * (off + dir * k * step));
        if (Math.abs(offset) > MODEL_RANGE_MM) return null;
        if (Math.abs(offset) <= Math.abs(off)) {
          k++;
          continue;
        }
        const now = movedBand(b, sign * offset);
        const blocks = (a: Band) => a.key !== b.key && meet(now, a);
        const hit = bands.find(blocks) ?? reserved.find(blocks);
        if (!hit) {
          reserved.push(now);
          return offset;
        }
        k = Math.max(k + 1, tiersPast(b, hit, size));
      }
      return "budget";
    };
    /** The first dimension each one is drawn over. */
    const over = new Map<RDim, Band>();
    /** The reports whose fix may bump several dimensions, held until every pair is read. */
    const bumps = new Map<string, { offset: number | null; reports: Diagnostic[] }>();
    for (let i = 0; i < bands.length; i++) {
      for (let j = i + 1; j < bands.length; j++) {
        const a = bands[i]!;
        const b = bands[j]!;
        if (a.key === b.key || !meet(a, b)) continue;
        // Within each file keep written order, including single-file plans.
        const later = a.rank > b.rank || (a.rank === b.rank && a.span.start > b.span.start) ? a : b;
        const other = later === b ? a : b;
        if (!over.has(later.dm)) over.set(later.dm, other);
        tree.add(later, other);
      }
    }
    for (const { later, other } of tree.reports(over)) {
      // Every offset below is quoted or written in its statement's OWN source. A frame
      // that reflects negated `offset` on the way into plan space (`dim.transform`), so
      // the source value is the plan value times det(g); a turn leaves it alone. At root
      // the sign is 1, and `1 * x` is `x` exactly.
      const sLater = offsetSign(ctx, later.dm);
      const sOther = offsetSign(ctx, other.dm);
      const proposed =
        sLater === null ? null : shared(later) ? retier(later, other, size, sLater) : freeTier(later, other, sLater);
      const newOffset =
        typeof proposed === "number" && proposed !== 0 && Math.abs(proposed) <= MODEL_RANGE_MM ? proposed : null;
      const d: Diagnostic = {
        severity: "warning",
        code: "W_DIM_OVERLAP",
        ...ctx.at(later.dm, undefined, other.dm.id),
        message: `The dimension from ${pointWords(later.dm.from)} to ${pointWords(later.dm.to)} is drawn over the one from ${pointWords(other.dm.from)} to ${pointWords(other.dm.to)} — both land in the same chain tier (\`offset ${fmt2((sLater ?? 1) * later.dm.offset)}\` and \`offset ${fmt2((sOther ?? 1) * other.dm.offset)}\`), so their lines and texts collide.`,
        hints: [
          proposed === "budget"
            ? cutShort
            : newOffset === null
              ? "No free tier was verified. Move the dimension to a clear margin or change its endpoints."
              : `Move one of them out a tier — \`offset ${fmt2(newOffset)}\` clears the other's line and text.`,
        ],
        // Offered only when the colliding dim was written in the diagnostic's own source, and
        // measured where it was written (`ctx.at` names its `file`, `RelatedSpan.file`).
        ...(later.dm._file === other.dm._file
          ? { relatedSpans: [{ ...ctx.at(other.dm), span: other.span, message: "overlaps this dimension" }] }
          : {}),
        ...(newOffset === null ? {} : fixesFrom(dimBumpFix(later.dm, newOffset))),
      };
      out.push(d);
      if (d.fixes && shared(later)) {
        const group = bumps.get(later.key);
        if (!group) bumps.set(later.key, { offset: newOffset, reports: [d] });
        else {
          if (group.offset !== newOffset) group.offset = null;
          group.reports.push(d);
        }
      }
    }
    // One proposal per source statement (RM9.538). Disagreeing edits are already
    // refused by reconcileSharedFixes. Compare siblings with each other once, then
    // reserve them together so no placement pays again for all of its own siblings.
    const bandOf = new Map(bands.map((b) => [b.dm, b]));
    for (const [key, { offset, reports }] of bumps) {
      if (offset === null) continue;
      const drawn = drawnBy.get(key)!;
      const needs = (dm: RDim): boolean => {
        const other = over.get(dm);
        const sign = offsetSign(ctx, dm);
        return other !== undefined && sign !== null && retier(bandOf.get(dm)!, other, size, sign) === offset;
      };
      if (!drawn.every(needs)) {
        unfitForAll.set(reports[0]!, "they do not all need the same edit");
        continue;
      }
      // Pay for the reservation checks and both list entries before building any moves.
      if (!search.take(drawn.length * (2 + reserved.length))) {
        for (const d of reports) {
          delete d.fixes;
          d.hints = [cutShort];
        }
        continue;
      }
      const siblings: Moved[] = drawn.map((dm) => {
        const was = bandOf.get(dm)!;
        const now = movedBand(was, offsetSign(ctx, dm)! * offset);
        return { was, now, dx: now.mid.x - was.mid.x, dy: now.mid.y - was.mid.y };
      });
      const clears = (own: Moved): boolean => {
        if (bands.some((b) => b.key !== key && meet(own.now, b))) return false;
        if (reserved.some((b) => meet(own.now, b))) return false;
        // Two that go the same way as far stand to each other as they did.
        return siblings.every(
          (m) =>
            (Math.abs(m.dx - own.dx) < FLOAT_EPS_MM && Math.abs(m.dy - own.dy) < FLOAT_EPS_MM) ||
            !meet(own.now, m.now) ||
            meet(own.was, m.was),
        );
      };
      if (!siblings.every(clears)) {
        for (const d of reports) d.hints = ["Move these dimensions to clear margins or give them separate offsets."];
        unfitForAll.set(reports[0]!, "that edit would draw one of them over another dimension");
      } else {
        for (const m of siblings) reserved.push(m.now);
      }
    }
    if (search.refused.has("budget")) ctx.skip("hint-budget");
    if (search.refused.has("plan-budget")) ctx.skip("plan-budget");
    return out;
  },
};

/**
 * `W_OPENING_NOT_DIMENSIONED` — `dims auto all` promises an openings chain on every
 * facade, and an opening on the outside of the building that no chain measures is a
 * silent gap in that promise. The auto-dimensioner cannot place every
 * opening. A chain measures along x or y, so an opening on a curved or angled wall has no
 * coordinate on it. An opening on a face that is not the building's outline, such as a
 * courtyard or a recess another wall stands in front of, is on no facade chain at all.
 * An author can draw their own `dim` for any of these; what they cannot do is notice the
 * gap without this warning.
 *
 * Unlike the two rules above, this one IS about the `dims auto` chains, which never enter
 * the IR. It does not re-derive them: {@link unchainedOpenings} is the SAME facade model
 * `scene-build.ts` synthesizes the chains from, so the warning fires exactly when the
 * drawing leaves an opening out. Advisory, with no machine-applicable fix: the remedy is a
 * dimension only the author can stage.
 */
export const openingNotDimensioned: LintRule = {
  name: "opening-not-dimensioned",
  family: "annotation",
  layer: "drafting",
  category: "style",
  stage: "drafting",
  codes: ["W_OPENING_NOT_DIMENSIONED"],
  check(ctx: LintContext): Diagnostic[] {
    const { ir, doors, windows, openings, at } = ctx;
    if (ir.autoDims !== "all") return [];
    const missed = unchainedOpenings(ir);
    if (missed.length === 0) return [];
    const byId = new Map<string, RDoor | RWindow | ROpening>();
    for (const el of [...doors, ...windows, ...openings]) byId.set(el.id, el);
    const out: Diagnostic[] = [];
    for (const m of missed) {
      const el = byId.get(m.ownerId);
      if (!el) continue;
      const why =
        m.reason === "curve"
          ? "it sits on a curved wall, and a chain measures along x or y, so a curve has no coordinate to tick (the drawing shows the radius instead)"
          : m.reason === "angled"
            ? "it sits on an angled wall, and the facade chains measure along x or y only"
            : "its wall is not the building's outer outline there (a courtyard or a recessed face), so no facade chain runs past it";
      // By the rooms it joins; a connector that joins none is already named by its wall.
      const on = el.host ? wallPhrase(el.host) : "its wall";
      const joins = openingClauseOf(el) ? `the ${el.kind} derived by an \`open between\` clause` : openingName(ctx, el);
      const named = joins.endsWith(on) ? joins : `${joins} on ${on}`;
      out.push({
        severity: "warning",
        code: "W_OPENING_NOT_DIMENSIONED",
        ...at(el),
        message: `${capFirst(named)} is not on any automatic dimension chain: ${why}.`,
        hints: [
          `Dimension it by hand: a \`dim\` from the nearest corner to each jamb of ${openingClauseOf(el) ? `the opening ${openingClauseOf(el)} derives` : `"${el.id}"`} states the position the auto chains cannot.`,
        ],
      });
    }
    return out;
  },
};

/* ---------------------------------------------------------------------------
 * W_DIM_TEXT_MISMATCH — a hand-written dimension whose number contradicts its span.
 * ------------------------------------------------------------------------- */

/** Micrometres per written unit: the 0.001 mm lattice every length is decided on (ADR 0022). */
const UNIT_UM: Readonly<Record<string, number>> = { "": 1000, mm: 1000, cm: 10_000, m: 1_000_000 };

/**
 * A dimension text read as a length, or `null` when it is not one.
 *
 * Accepted, as the WHOLE text (surrounding spaces allowed): digits, an optional decimal part,
 * and an optional unit `mm`, `cm` or `m` (one space before it allowed) — `4000`, `4000mm`,
 * `3.5m`, `3.5 m`, `350 cm`. A bare number is millimetres, the plan's unit. Thousands may be
 * grouped with commas in strict groups of three (`4,000`, `12,500.5`). The printer never groups
 * (`fmtMm` never inserts separators), but authors copy numbers from schedules that do, and a strict
 * group cannot be misread as a decimal comma unless the text also carries a unit, which is why
 * a grouped number with a unit is not read at all (`1,500 m` may be a European 1.5 m). The
 * mirror case is not read either: one to three digits, a dot and exactly three decimals with NO
 * unit (`4.000`, `12.500`) may be a European thousands dot or metres without the `m`; with a
 * unit (`4.000 m`) it is read. For a leading-zero text such as `0.500` only the metres reading
 * applies (no thousands group starts with 0), but it is still not read: 0.5 m and 0.5 mm are
 * both possible.
 *
 * Everything else is exempt, because it is not a claim this rule can check: a word (`VARIES`,
 * `EQ`), a prefix or suffix (`R9000`, `φ5000`, `~4000`, `2300 clear`, `4000 min`), a sign, an
 * interpolation that evaluated to prose. A number written finer than the lattice (more than
 * three decimals in mm, four in cm, six in m) is exempt too: it states a precision the
 * language does not have, so no decision about it would be exact. So is one past 2^53 µm
 * (`Number.isSafeInteger`), a length beyond the modelling range no plan can draw.
 *
 * `um` is the written length in micrometres, `stepUm` the precision it is written to (one unit
 * in its last written digit), both integers. `fmt` re-letters a micrometre length in the same
 * unit, precision and grouping, with the author's own spacing.
 */
export function readDimText(
  text: string,
): { um: number; stepUm: number; unit: string; fmt: (um: number) => string } | null {
  const m = /^(\s*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:( ?)(mm|cm|m))?(\s*)$/.exec(text);
  if (!m) return null;
  const [, lead, intPart, frac = "", gap = "", unit = "", trail] = m;
  const grouped = intPart!.includes(",");
  if (grouped && unit !== "") return null;
  // `4.000`, `1.500`, `12.500` with no unit: a European thousands dot (4000 mm) or metres
  // written without the `m` (4 m)? Neither reading is safe, so it is not read; with a unit
  // (`4.000 m`) it is unambiguous and checked.
  if (unit === "" && !grouped && intPart!.length <= 3 && frac.length === 3) return null;
  const perUnit = UNIT_UM[unit]!;
  const scale = 10 ** frac.length;
  if (perUnit % scale !== 0) return null; // finer than the 0.001 mm lattice
  const stepUm = perUnit / scale;
  const digits = Number(intPart!.replaceAll(",", "") + frac);
  const um = digits * stepUm;
  if (!Number.isSafeInteger(um)) return null;
  const fmt = (len: number): string => {
    const raw = String(Math.round(len / stepUm)).padStart(frac.length + 1, "0");
    let whole = raw.slice(0, raw.length - frac.length);
    if (grouped) {
      // Comma every three digits from the right, by a plain loop (no regex over the digits).
      const groups: string[] = [];
      for (let end = whole.length; end > 0; end -= 3) groups.unshift(whole.slice(Math.max(0, end - 3), end));
      whole = groups.join(",");
    }
    const dec = frac.length > 0 ? `.${raw.slice(raw.length - frac.length)}` : "";
    return `${lead}${whole}${dec}${gap}${unit}${trail}`;
  };
  return { um, stepUm, unit, fmt };
}

/**
 * `W_DIM_TEXT_MISMATCH` — a hand-written `dim … text "<number>"` whose number is not the span
 * its line measures (plan-soundness PS2.10; the annotation rung of the hold-fixed ladder: a
 * dimension follows what it measures and never holds anything).
 *
 * **The rounding rule.** The text is read at its OWN written precision: it agrees with the
 * span when the span, rounded to the last digit the author wrote, is that number — i.e. when
 * `2 · |span − written| ≤ one unit of the last written digit`, decided in integers on the
 * 0.001 mm lattice (the span is snapped to whole micrometres first; ADR 0022: no floating
 * tolerance). So `4000` stands for any span in [3999.5, 4000.5] mm, `4 m` for [3500, 4500] mm
 * and `3.5 m` for [3450, 3550] mm; a tie is accepted either way. This contains the printer's
 * own rounding. Without `text`, `fmtMm(span)` prints up to two decimals, treating misses
 * of less than a millionth of a millimetre as ties. Those misses snap to the tie on the
 * micrometre lattice, so copying the printed length clears the rule. A text that does not
 * read as a length ({@link readDimText}) is exempt.
 *
 * The measured span is `|to − from|` of the RESOLVED dim — after `faces`/`clear` pushed its
 * endpoints onto the walls, and for a `dim radius|diameter` the radius or diameter the call-out
 * draws — the same length the renderer letters when there is no text. `dims auto` chains never
 * enter the IR and letter their own measured spans, so only source dims are judged.
 *
 * Reported once per resolved element: a `for` that draws one literal text at several spans can
 * be right at some and wrong at others. The fix ({@link dimTextFix}) is offered only when the
 * text is a single literal and the statement draws this one element, since one rewrite of a
 * statement drawn at several spans cannot be right for all of them (`reconcileSharedFixes`
 * asks the same across storeys and placements).
 */
export const dimTextMismatch: LintRule = {
  name: "dim-text-mismatch",
  family: "annotation",
  layer: "drafting",
  category: "correctness",
  stage: "drafting",
  codes: ["W_DIM_TEXT_MISMATCH"],
  check(ctx: LintContext): Diagnostic[] {
    const dims = ctx.ir.elements.filter((e): e is RDim => e.kind === "dim" && !!e.span && e.text !== undefined);
    if (dims.length === 0) return [];
    // How many resolved elements each source statement draws in this storey (per placement:
    // `reconcileSharedFixes` arbitrates between placements).
    const drawn = new Map<string, number>();
    for (const dm of dims) drawn.set(reportKey(dm), (drawn.get(reportKey(dm)) ?? 0) + 1);
    const out: Diagnostic[] = [];
    for (const dm of dims) {
      const read = readDimText(dm.text!);
      if (!read) continue;
      const span = length(sub(dm.to, dm.from));
      const spanUm = Math.round(span * 1000);
      if (2 * Math.abs(spanUm - read.um) <= read.stepUm) continue;
      const lettered = read.fmt(spanUm);
      const writtenMm = fmt3(read.um / 1000);
      const shown = dm.text!.trim();
      // A text in millimetres is quoted as written; one in cm or m also gives its millimetres.
      const reads = read.unit === "cm" || read.unit === "m" ? `${shown}, ${writtenMm} mm` : shown;
      // The hint always quotes the length the drawing prints without the override. The
      // message keeps micrometres for finer text so a real discrepancy stays visible.
      // Subtract the two quoted values in whole micrometres so the numbers agree.
      const printed = fmtMm(span);
      const spanShown = read.stepUm < 10 ? fmt3(spanUm / 1000) : printed;
      const shownUm = Math.round(Number(spanShown) * 1000);
      const diff = fmt3(Math.abs(read.um - shownUm) / 1000);
      const single = (drawn.get(reportKey(dm)) ?? 0) === 1;
      const fix = single ? dimTextFix(dm, lettered) : null;
      const remedy = !single
        ? "This statement draws more than one dimension, so no fix is offered: one rewrite of its text cannot be right for every span it draws."
        : dm._textSpan
          ? `Letter dim "${dm.id}" with what it measures, \`text "${lettered}"\` (or drop the \`text\` clause and the drawing prints ${printed}); if the number is right, the endpoints are wrong: move them so they span ${writtenMm} mm.`
          : `Make dim "${dm.id}"'s text evaluate to what it measures, ${lettered.trim()} (or drop the \`text\` clause and the drawing prints ${printed}); if the number is right, the endpoints are wrong: move them so they span ${writtenMm} mm.`;
      out.push({
        severity: "warning",
        code: "W_DIM_TEXT_MISMATCH",
        ...ctx.at(dm),
        message: `The dimension from ${pointWords(dm.from)} to ${pointWords(dm.to)} is lettered ${reads}, but its line spans ${spanShown} mm: the text is ${diff} mm ${read.um > shownUm ? "longer" : "shorter"} than what it measures.`,
        hints: [remedy],
        ...fixesFrom(fix),
      });
    }
    return out;
  },
};

/** A plan point as the message quotes it: `(x,y)` in whole-hundredth millimetres. */
const pointWords = (p: Point): string => `(${fmt2(p.x)}, ${fmt2(p.y)})`;

/** A hand-written dim with a drawn band worth testing: it came from source, it is offset
 *  off its measured segment, and that segment has a direction (a failed `dim radius` ref
 *  collapses to a zero-length placeholder). */
function hasDrawnBand(dm: RDim): boolean {
  return !!dm.span && dm.offset !== 0 && length(sub(dm.to, dm.from)) > 0;
}

/** A dimension and the one it is reported over. */
interface Overlap {
  later: Band;
  other: Band;
}

/** Does `a`'s statement stand before `b`'s in the order the rule reads them? */
const before = (a: Band, b: Band): boolean => a.rank < b.rank || (a.rank === b.rank && a.span.start < b.span.start);

/**
 * Which collisions the rule reports. Each statement is first reported over the earliest one it
 * meets that is written before it. Where that joins a whole group of colliding dimensions it is all
 * there is. Statements written in another order can leave a group in parts, each with a first member
 * nothing names (A and C, then B drawn over both): a collision between two parts then joins
 * them, and every statement but the group's first is reported over its neighbour on the way to it. So
 * a group of `n` always gets `n - 1` reports, and never one per pair.
 *
 * Holds at most one collision per statement beyond the first reports: one between two statements
 * the held ones already join adds nothing.
 */
function overlapTree(): { add(later: Band, other: Band): void; reports(over: Map<RDim, Band>): Iterable<Overlap> } {
  /** What each statement is reported over, in the order the collisions were met. */
  const found = new Map<string, Overlap>();
  const spare: Overlap[] = [];
  const held = unionOf();
  return {
    add(later, other) {
      if (!found.has(later.report)) found.set(later.report, { later, other });
      else if (held.join(later.report, other.report)) spare.push({ later, other });
    },
    reports(over) {
      const joined = unionOf();
      for (const { later, other } of found.values()) joined.join(later.report, other.report);
      const between = spare.filter(({ later, other }) => joined.join(later.report, other.report));
      if (between.length === 0) return found.values();
      // Each group is a tree now. Walk it once, from the first member of its earliest part, and report
      // each statement over its neighbour on the way there. Parts that stood alone keep their reports.
      const met = new Map<string, Overlap[]>();
      const firsts: Band[] = [];
      for (const o of [...found.values(), ...between])
        for (const b of [o.later, o.other]) {
          const list = met.get(b.report);
          if (list) list.push(o);
          else met.set(b.report, [o]);
          if (!found.has(b.report)) firsts.push(b);
        }
      const seen = new Set<string>();
      for (const first of firsts.sort((a, b) => Number(before(b, a)) - Number(before(a, b)))) {
        if (seen.has(first.report)) continue;
        seen.add(first.report);
        const walk = [first.report];
        for (let at = walk.pop(); at !== undefined; at = walk.pop())
          for (const o of met.get(at)!) {
            const away = o.later.report === at ? { later: o.other, other: o.later } : o;
            if (seen.has(away.later.report)) continue;
            seen.add(away.later.report);
            walk.push(away.later.report);
            if (found.get(away.later.report) === o) continue;
            found.set(away.later.report, away);
            over.set(away.later.dm, away.other);
          }
      }
      return found.values();
    },
  };
}

/** Which keys are joined: `join` answers whether it joined two that were apart. */
function unionOf(): { join(a: string, b: string): boolean } {
  const up = new Map<string, string>();
  const root = (k: string): string => {
    let at = k;
    for (let next = up.get(at); next !== undefined; next = up.get(at)) {
      const past = up.get(next);
      if (past !== undefined) up.set(at, past);
      at = next;
    }
    return at;
  };
  return {
    join(a, b) {
      const [p, q] = [root(a), root(b)];
      if (p === q) return false;
      up.set(p, q);
      return true;
    },
  };
}

/** Float noise on how far a dimension moves, mm. */
const FLOAT_EPS_MM = 1e-6;

/** A band before and after the bump, and how far its line goes. */
interface Moved {
  was: Band;
  now: Band;
  dx: number;
  dy: number;
}

/** One dim's drawn band: the frame of its measured segment, the midpoint of the drawn
 *  line, and how far the band runs along that line either side of the midpoint. */
interface Band {
  dm: RDim;
  rank: number;
  /** The dim's own span (non-null by {@link hasDrawnBand}). */
  span: Span;
  /** Identity of the SOURCE STATEMENT — file plus span, since a `for` resolves one
   *  statement many times and two modules' offsets are not comparable. */
  key: string;
  /** What the rule reports ONCE per — {@link reportKey}. */
  report: string;
  /** Unit direction of from→to. */
  u: Point;
  /** Left normal of `u` — the axis `offset` runs along. */
  n: Point;
  /** The normal the NUMBER rides off the line along: `n`, reversed for a negative offset —
   *  the side `dim.render` draws it on (`sign(offset) · n`). */
  m: Point;
  /** Midpoint of the DRAWN line (the measured midpoint pushed out by `offset`). */
  mid: Point;
  /** Half the along-axis extent about `mid`. */
  half: number;
  /** What `half` spans of each plan axis. */
  halfX: number;
  halfY: number;
}

function dimKey(dm: RDim): string {
  return `${dm._file ?? ""}:${dm.span!.start}:${dm.span!.end}`;
}

function band(dm: RDim, dimFont: number, rank: number): Band {
  const span = dm.span!;
  const u = unit(sub(dm.to, dm.from));
  const n = normal(u);
  const m = dm.offset < 0 ? { x: -n.x, y: -n.y } : n;
  const len = length(sub(dm.to, dm.from));
  // The same drawn-line midpoint `dimInside` tests — one formula, both rules.
  const mid = dimLineMid(dm);
  // Measure the authored text or the same rounded length the sheet draws. A decimal
  // comma takes the same space as a point in the shared textWidth estimate.
  const label = dm.text ?? fmtMm(len);
  const half = Math.max(len, textWidth(label, dimFont)) / 2;
  return {
    dm,
    rank,
    span,
    key: dimKey(dm),
    report: reportKey(dm),
    u,
    n,
    m,
    mid,
    half,
    halfX: half * Math.abs(u.x),
    halfY: half * Math.abs(u.y),
  };
}

/**
 * The codes these rules raise at most ONCE per statement per placement, not once per
 * resolved element: the unit `reconcileSharedFixes` (`src/lint.ts`) counts a shared
 * statement's raisers in. Where one placement draws several (a loop, a component called twice),
 * the rule itself asks that they all need the edit, and files `unfitForAll` when they do not.
 */
export const ONCE_PER_PLACEMENT_CODES: ReadonlySet<string> = new Set(["W_DIM_INSIDE", "W_DIM_OVERLAP"]);

/**
 * What a dim rule reports once per: its SOURCE statement (file plus span — a `for` resolves
 * one statement many times, and two modules' offsets are not comparable) and, for a dim a
 * `place` carried in, its instance. Each placement then answers for itself, with its own
 * frame's value, so a statement shared by several placements raises once per placement and
 * `reconcileSharedFixes` can see whether they all need the same edit. A root dim has no
 * `_instance`, so its key is exactly the statement key it always was.
 */
export function reportKey(dm: RDim): string {
  const stmt = dimKey(dm);
  return dm._instance === undefined ? stmt : `${stmt}@${dm._instance}`;
}

/** Dimensions drawn per report (one placement) or per edit (all placements). */
function byStatement(dims: readonly RDim[], key = reportKey): Map<string, RDim[]> {
  const out = new Map<string, RDim[]>();
  for (const dm of dims) {
    if (!dm.span) continue;
    const k = key(dm);
    const g = out.get(k);
    if (g) g.push(dm);
    else out.set(k, [dm]);
  }
  return out;
}

/** Are the two measured segments parallel (either direction)? Both vectors are unit, so
 *  the cross product is the sine of the angle between them. */
function parallel(a: Band, b: Band): boolean {
  return Math.abs(a.u.x * b.u.y - a.u.y * b.u.x) <= 1e-9;
}

const dot = (p: Point, q: Point): number => p.x * q.x + p.y * q.y;

/** Strict interval overlap — touching is not colliding (adjacent chain members share a
 *  station tick, and two tiers that just graze read fine on paper). */
const overlaps = (lo1: number, hi1: number, lo2: number, hi2: number): boolean =>
  Math.min(hi1, hi2) - Math.max(lo1, lo2) > 1e-6;

/** Do two PARALLEL bands intersect? Tested in `a`'s frame, where `b` projects to a single
 *  along-interval and (being parallel) a single cross-coordinate. */
function collide(a: Band, b: Band, back: number, fore: number): boolean {
  const d = sub(b.mid, a.mid);
  const s = dot(d, a.u);
  if (!overlaps(-a.half, a.half, s - b.half, s + b.half)) return false;
  const [lo, hi] = crossBand(dot(d, a.m), dot(b.m, a.m) > 0, back, fore);
  return overlaps(-back, fore, lo, hi);
}

/** A band's cross-axis interval about its line at `t`, expressed on a reference normal. A
 *  dim whose own text normal (`Band.m`) points the other way carries its text on the other side. */
function crossBand(t: number, sameSide: boolean, back: number, fore: number): [number, number] {
  return sameSide ? [t - back, t + fore] : [t - fore, t + back];
}

/**
 * The offset that carries `later`'s band clear of `other`'s: the smallest whole number of
 * {@link CHAIN_STEP} tiers, travelled along the direction `later`'s own offset already
 * points (so the fix never flips a dimension to the far side of what it measures). `k` is
 * 1 in the ordinary case — two dims stacked in one tier — and more only when the
 * neighbour already sits further out. Rounded to whole millimetres, which keeps the
 * rewritten source readable and is orders of magnitude below the clearance it just bought.
 *
 * `sign` is {@link offsetSign}: the value is pulled back into the statement's own frame
 * BEFORE it is rounded, because `Math.round` is not odd (`Math.round(-2.5)` is `-2`), so
 * negating a rounded plan-space value could miss the source value by 1 mm on a tie.
 */
function retier(later: Band, other: Band, size: { back: number; fore: number; step: number }, sign: 1 | -1): number {
  const off = later.dm.offset;
  return Math.round(sign * (off + Math.sign(off) * tiersPast(later, other, size) * size.step));
}

/** A bump farther out preserves the text side, line direction and measured label width. */
function movedBand(b: Band, offset: number): Band {
  return { ...b, mid: dimLineMid({ ...b.dm, offset }) };
}

function tiersPast(later: Band, other: Band, size: { back: number; fore: number; step: number }): number {
  const { back, fore, step } = size;
  const off = later.dm.offset;
  const dir = off > 0 ? 1 : -1;
  // `other`'s band in LATER's offset coordinate: distance along `later.n` from the segment
  // `later` measures, which is where its own `offset` is measured from.
  const t = dot(sub(other.mid, later.dm.from), later.n);
  const [lo, hi] = crossBand(t, dot(other.m, later.n) > 0, back, fore);
  // How far past its current offset the line must travel for the near edge of its band to
  // clear the far edge of the other's, in the direction it is already offset. `floor + 1`
  // (never `ceil`) so an exact multiple still lands strictly beyond, never touching. The
  // near edge is the tick reach `back` either way: the number rides the side it travels to.
  const need = dir > 0 ? hi + back - off : off - (lo - back);
  return Math.max(1, Math.floor(need / step) + 1);
}

/**
 * The factor that takes a dim's plan-space `offset` back to the one written in its source:
 * `det(g)` of its instance frame (`-1` under a reflection, which `dim.transform` negates the
 * offset for; `1` for a turn and at root), or `null` when the frame is unknown.
 */
function offsetSign(ctx: LintContext, dm: RDim): 1 | -1 | null {
  const g = ctx.frameOf(dm);
  return g === null ? null : det(g);
}

/**
 * The two annotation sizes this rule measures against, in plan millimetres.
 *
 * `lint()` never builds a Scene, so there is no {@link import("../../scene.js").RenderSizes}
 * to read — the rule reconstructs the same two formulas `scene-build.ts` uses. With `paper`
 * the reconstruction is EXACT (every size is a fixed sheet millimetre × the scale
 * denominator). Without it, `refDim` is the drawing's own reference dimension, estimated
 * here from the plan's rooms, wall polylines and dimension endpoints rather than from every
 * element's registry `bounds()` — a few percent out at worst, on an advisory threshold.
 */
function annotationSizes(ctx: LintContext): { dimFont: number; tick: number } {
  const denom = ctx.ir.sheet?.denom;
  const refDim = denom !== undefined ? SHEET_MM.ref * denom : drawingRef(ctx);
  return {
    dimFont: denom !== undefined ? SHEET_MM.dimText * denom : refDim * 0.02,
    // The dimension tick is `refDim * 0.012` in elements/dim.ts — one formula, both modes.
    tick: refDim * 0.012,
  };
}

/** `max(width, height, 1)` of the plan's structural extent — the `refDim` a paperless
 *  drawing scales its annotation from. */
function drawingRef(ctx: LintContext): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const put = (p: Point): void => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  };
  for (const r of ctx.roomRects.values()) {
    put({ x: r.x, y: r.y });
    put({ x: r.x + r.w, y: r.y + r.h });
  }
  for (const w of ctx.ir.walls) for (const p of w.points) put(p);
  for (const e of ctx.ir.elements) {
    if (e.kind !== "dim") continue;
    put(e.from);
    put(e.to);
  }
  if (!Number.isFinite(minX)) return 1;
  return Math.max(maxX - minX, maxY - minY, 1);
}
