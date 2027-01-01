/**
 * `door … on <stair>.landing [<n>]`: the door stands on a landing of a turning stair, not on the
 * storey's floor (card RM9.478).
 *
 * The landing's height is never written: it is the stair's own ({@link landingRise}), the level
 * `describe --facts stairs` reports, so a change to the stair moves the door. The door is written on
 * the storey the stair climbs from (`dir up`) and its `head` stays the height of the doorway itself.
 *
 * Stairs resolve after doors, so the clause is noted at resolve ({@link landingNote}) and settled
 * after the group's last pass ({@link settleLanding}), in the frame it is written in. The settled door
 * carries `on`, `sill`, `head` and the foot of the stair (`_foot`), where whoever comes in by it reaches
 * this storey's floor; one that is refused (`E_DOOR_LANDING`) stays a door on the floor.
 *
 * A storey resolves before the ones above it, so the door first stands on a stair that climbs its own
 * storey. Once every storey has resolved, {@link landingsOnClimb} asks the one reading of how far a
 * stair climbs ({@link climbRise}, `src/lint/shaft-neighbours.ts`: `lint()`'s and `describe --facts
 * stairs`'s) and moves the door of a stair that passes a storey (card RM9.576).
 *
 * Settling charges the step meter one step per element of the door's group, before it looks at them, and one per landing
 * when a hint has to find the one the door is at. {@link landingsOnClimb} charges one per element of the building
 * once, and one per element of the storey for each door on a landing; nothing where no door stands on one.
 */

import type { DoorNode } from "../ast.js";
import type { TailClause } from "../clause-order.js";
import { atMicron, hostHeightAuthored, hostWallHeight } from "../datum.js";
import { chargeSteps } from "../expr.js";
import { type NearName, nearName } from "../near-name.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { Diagnostic } from "../diagnostics.js";
import type { RDoor, ResolvedLevel, RStair, RStairPiece } from "../ir.js";
import { climbRise, shaftNeighbours } from "../lint/shaft-neighbours.js";
import { fmt3, fmtMessage } from "../num-format.js";
import type { ElementDef, ParseCtx, ResolveCtx } from "../registry.js";
import { drawnRisers, landingRise, risersBelow } from "../stair-rise.js";
import { flightEnd, isBlockStair, verticalRect } from "../vertical.js";

type OnLanding = NonNullable<DoorNode["landing"]>;

const SUFFIX = ".landing";

/** The clause, read only as `on <name>.landing` on the statement's own line, so a binding or a
 *  component named `on` or `landing` parses as it did. It looks at the tokens, not through
 *  `isKeyword`, which would add `on` to what a syntax error after any door says it expected. */
export function landingClause(ctx: ParseCtx, rank: number, keep: (on: OnLanding) => void): TailClause {
  return {
    word: "on",
    rank,
    at: () => {
      const name = ctx.peek(1);
      return (
        ctx.peek().type === "ident" &&
        ctx.peek().value === "on" &&
        name.type === "ident" &&
        name.value.endsWith(SUFFIX) &&
        name.line === ctx.peek(-1).line
      );
    },
    read(first) {
      const { start, line } = ctx.next();
      const stair = ctx.next().value.slice(0, -SUFFIX.length);
      const t = ctx.peek();
      const n = t.type === "number" && t.line === line ? { n: ctx.next().num! } : {};
      if (first) keep({ stair, ...n, span: { start, end: ctx.peek(-1).end } });
    },
  };
}

/** Does one face of the door's wall touch an edge of `l`, `slack` off at most, along the whole doorway? */
function against(d: RDoor, l: RStairPiece, slack: number): boolean {
  const s = d.host;
  if (!s || s.arc) return false;
  const r = verticalRect(l);
  const [c, deep, u, wide] = s.a.y === s.b.y ? (["y", "h", "x", "w"] as const) : (["x", "w", "y", "h"] as const);
  const t = s.thickness / 2;
  const gap = Math.min(Math.abs(s.a[c] + t - r[c]), Math.abs(s.a[c] - t - r[c] - r[deep]));
  const half = r[wide] / 2;
  return s.a[c] === s.b[c] && gap <= slack && Math.abs(d.at[u] - r[u] - half) + d.width / 2 <= half + VERTEX_EPS;
}

/**
 * What {@link settleLanding} needs of the clause once the group's stairs have resolved. The wall's
 * face may stand off the landing by half a `grid`, at least 1 mm, as the foot of outdoor steps may
 * (`lowerLandings`).
 */
export function landingNote(on: OnLanding, host: RDoor["host"], ctx: ResolveCtx): NonNullable<RDoor["_landing"]> {
  const rise = ctx.storeyHeight;
  const wall = hostWallHeight(host, ctx.walls, rise);
  const low = wall < rise && hostHeightAuthored(host, ctx.walls);
  return { ...on, rise, slack: Math.max(1, ctx.grid / 2), ...(low ? { wall } : {}) };
}

/** A landing doorway can rise past a storey, but not past a lower, explicitly sized host. */
export const landingAboveWall = (head: number, top: number, storeyHeight: number): boolean =>
  top < storeyHeight && head > top;

/** The doorway on its landing passes the top of a host wall that writes its own `height`. */
const aboveWall = (door: string, stair: string, sill: number, head: number, wall: number): Diagnostic => ({
  code: "E_OPENING_ABOVE_WALL",
  severity: "error",
  message: `Door "${door}" on "${stair}${SUFFIX}": its head is at ${fmt3(head)} mm but its host wall is only ${fmtMessage(wall)} mm tall`,
  hints: [`Raise the host wall's own \`height\`${wall > sill ? ", or lower this `head`" : ""}.`],
});

/**
 * Stand the door on its landing, or say why it cannot (`E_DOOR_LANDING`); nothing for any other door.
 * The doorway may pass its host wall's top into the storey above, unless that wall writes a `height`
 * below the storey's.
 */
export const settleLanding: NonNullable<ElementDef["settle"]> = (el, own, diag) => {
  const d = el as RDoor;
  const note = d._landing;
  if (!note) return;
  chargeSteps(1 + own.length);
  const { stair: id, span, rise, slack, wall } = note;
  const say = (why: string, hint: string) => ({
    severity: "error" as const,
    message: `Door "${d.id}" on "${id}${SUFFIX}": ${why}`,
    span,
    hints: [hint],
  });
  const refuse = (why: string, hint: string, near?: NearName): void => {
    const d = say(why, hint);
    diag({ code: "E_DOOR_LANDING", ...d, hints: [...(near?.hints ?? []), ...d.hints] });
  };
  delete d._landing;
  const v = own.find((e): e is RStair => e.kind === "stair" && e.id === id);
  if (!v || !isBlockStair(v)) {
    // A turning stair that was refused keeps no pieces and no width: its own error is the report.
    if (v?.width !== 0)
      refuse(
        "no turning stair here has that id",
        "Name a stair with a `landing`, written on this storey and in the door's own component.",
        v
          ? undefined
          : nearName(id, own, (e) =>
              e.kind === "stair" && isBlockStair(e) && e.dir !== "down" && e.landings.length && !/^stair_\d+_*$/.test(e.id)
                ? [e.id]
                : [],
            ),
      );
    return;
  }
  if (v.dir === "down")
    return refuse("the stair is `dir down` here", "Write the door on the storey below, where it is `dir up`.");
  const { landings } = v;
  const n = note.n ?? (landings.length === 1 ? 1 : 0);
  const landing = landings[n - 1];
  const level = landing?.winders === undefined ? landing : undefined;
  if (!level || !against(d, level, slack)) {
    chargeSteps(landings.length);
    // The landing the door already stands at, if any: following the hint must not move the door.
    const fits = 1 + landings.findIndex((l) => l.winders === undefined && against(d, l, slack));
    const here = fits ? `Write \`on ${id}${SUFFIX} ${fits}\`, the landing the door is at.` : undefined;
    if (!level)
      return refuse(
        landing ? "that landing is `winders`" : `the stair's landings are numbered 1 to ${landings.length}`,
        here ??
          (landings.some((l) => l.winders === undefined)
            ? `Write the number of a level landing, from 1 to ${landings.length} as you climb, and put the door at it.`
            : "This stair has no level landing: take the clause off, or give the stair one."),
      );
    const { at, size } = level;
    return refuse(
      "the wall does not touch the landing along the whole doorway",
      here ??
        `The landing is \`at (${fmtMessage(at.x)},${fmtMessage(at.y)}) size ${fmtMessage(size.w)}x${fmtMessage(size.h)}\`: put a face of the wall on its edge, and the doorway between the edge's ends.`,
    );
  }
  const sill = landingRise(risersBelow(v)[n - 1]!, rise, drawnRisers(v));
  const head = sill + d.head;
  const { flight, edge } = flightEnd(v, false);
  const { at, size } = flight;
  const across = edge === "top" || edge === "bottom" ? size.w : size.h;
  const l = verticalRect(level);
  const stood: NonNullable<RDoor["_landingLow"]>["stood"] = {
    on: { stair: id, landing: n },
    _landingSpan: span,
    _foot: {
      at,
      size,
      edge,
      width: Math.min(across, v.width || across),
      landing: { x: l.x + l.w / 2, y: l.y + l.h / 2 },
    },
    sill,
    head,
  };
  if (wall !== undefined && landingAboveWall(head, wall, rise)) {
    // Judged on this storey's own height. Where the stair turns out to climb past a storey, the landing is
    // higher: `landingsOnClimb` takes this report back and judges the doorway where it then stands.
    const low = aboveWall(d.id, id, sill, head, wall);
    d._landingLow = { message: low.message, stood };
    return diag({ ...low, span });
  }
  Object.assign(d, stood);
};

/**
 * Once the building has resolved: a door on a landing of a stair that climbs further than its own storey
 * (it passes a storey that does not draw it) stands at that climb's landing, the height `lint()` measures.
 * Every other door keeps what {@link settleLanding} gave it, to the bit. Absolute, so a second run over the
 * same storeys changes nothing; a doorway that would pass a wall's written `height` is reported and not moved.
 */
export function landingsOnClimb(levels: readonly ResolvedLevel[]): void {
  let near: ReturnType<typeof shaftNeighbours> | undefined;
  levels.forEach((l, i) => {
    const { elements, walls, storeyHeight } = l.ir;
    for (const d of elements) {
      if (d.kind !== "door") continue;
      // Kept on the door: a second run over the same storeys finds the first report there again.
      const low = d._landingLow;
      if (!(low ?? d.on) || (!low && d.sill === undefined)) continue;
      // The lookups below are each one pass over the storey; the stops, one over the building, once.
      chargeSteps(elements.length + (near ? 0 : levels.reduce((n, x) => n + x.ir.elements.length, 0)));
      near ??= shaftNeighbours(levels);
      const { stair, landing } = (low?.stood.on ?? d.on)!;
      const v = elements.find((e): e is RStair => e.kind === "stair" && e.id === stair);
      const rise = v ? climbRise(v, l.ir, near[i]!.get(stair)) : storeyHeight;
      if (!v || rise === storeyHeight) continue;
      const stood = low?.stood ?? { sill: d.sill!, head: d.head! };
      const sill = landingRise(risersBelow(v)[landing - 1]!, rise, drawnRisers(v));
      const head = sill + atMicron(stood.head - stood.sill);
      // The storey's own landing was already too high for the wall, and that was reported: of a landing the
      // stair does not have. It is judged here instead, once; a door refused here too stays on the floor.
      const first = low ? l.diagnostics.findIndex((x) => x.message === low.message) : -1;
      if (first >= 0) l.diagnostics.splice(first, 1);
      const wall = walls.find((w) => w.id === d.host?.wallId);
      const top = wall?._heightAuthored ? wall.height! : storeyHeight;
      if (landingAboveWall(head, top, storeyHeight)) {
        // Stamped as the resolver stamps its own (`stampProvenance`): the clause, its file and its instance.
        const at = low?.stood._landingSpan ?? d._landingSpan ?? d.span;
        l.diagnostics.push({
          ...aboveWall(d.id, stair, sill, head, top),
          ...(at ? { span: at } : {}),
          ...(d._file === undefined ? {} : { file: d._file }),
          ...(d._instance === undefined ? {} : { instance: d._instance }),
          ...(d._component === undefined ? {} : { component: d._component }),
          level: l.level,
        });
        continue;
      }
      if (low) Object.assign(d, low.stood);
      const cut = wall?.openings.find((o) => o.ownerId === d.id && o.kind === "door");
      if (cut) [cut.sill, cut.head] = [sill, head];
      [d.sill, d.head] = [sill, head];
    }
  });
}
