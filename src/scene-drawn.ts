/**
 * What lint reads of a Scene as it was drawn.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import type { ResolvedPlan, RDim, RRoom } from "./ir.js";
import type { DrawnLeader } from "./label-fit.js";
import type { Registry } from "./registry.js";
import { synthDims, type DrawnAutoDims, DRAWN_AUTO_DIMS, DRAWN_LEADERS, underlaid, AREA_ROOMS } from "./scene-build.js";
import type { RenderSizes, Scene, ScenePrim } from "./scene.js";

/**
 * The `dims auto` layout `scene` was drawn with: the dimensions as drawn, every wall-thickness
 * figure where card AL5's re-station left it, and the ones it left out. The lint reads it instead
 * of laying the dimensions out again, so it and the drawing cannot disagree (and a storey is laid
 * out once). `undefined` for an object no {@link toScene} drew.
 */
export function drawnAutoDims(scene: object): DrawnAutoDims | undefined {
  return DRAWN_AUTO_DIMS.get(scene);
}

/**
 * The room labels `scene` led off their floors (card AL3b, `fitLabels`' leader step): each room, the
 * room whose floor its label stands on, and the line. `W_ANNOTATION_OVERLAP` judges a led label on
 * the floor it stands on, never by matching coordinates. `undefined` for an object no
 * {@link toScene} drew; a Scene that led nothing has an empty list.
 */
export function drawnLeaders(scene: object): readonly DrawnLeader[] | undefined {
  return DRAWN_LEADERS.get(scene);
}

/**
 * The dimensions `dims auto` lays out on this storey at `sizes`, in drawing order, before the room
 * labels are placed: the list {@link toScene} starts from. A wall-thickness figure that then meets
 * a room's label is moved or left out (card AL5); {@link drawnAutoDims} is the list as drawn.
 * Pass the Scene's own `sizes` and the compile's registry.
 */
export function autoDimensions(ir: ResolvedPlan, sizes: RenderSizes, registry: Registry): RDim[] {
  return ir.autoDims ? synthDims(ir, sizes, registry).dims : [];
}

/** Whether `prim` was drawn by an {@link isUnderlay} fixture: a rug, which a label may stand on as a sofa does. */
export const drawnUnderlay = (prim: ScenePrim): boolean => underlaid.has(prim);

export const areaRooms = (scene: Scene): readonly RRoom[] | undefined => AREA_ROOMS.get(scene);
