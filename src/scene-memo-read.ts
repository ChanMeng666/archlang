/**
 * The readers of the Scene memo (`src/scene-memo.ts`): `lint()` and `impact()`.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { noteAnalysisSteps } from "./analysis-steps.js";
import { labelSteps, MAX_LABEL_WORK, meterDraw, CAPS, TOTALS } from "./draw-meter.js";
import type { ResolvedPlan } from "./ir.js";
import { type Runtime, BUILTIN_RUNTIME } from "./registry.js";
import { copyScene } from "./scene-copy.js";
import { toScene } from "./scene-plain.js";
import { type SharedScene, type DrawKey, tally, asked, drawKey, sameKey, find, keep } from "./scene-memo.js";
import type { Scene } from "./scene.js";
import type { CompileOptions } from "./types.js";

/** Distinct draw keys remembered as asked for (each is two references and a string). */
const ASKED_MAX = 8;

/**
 * `toScene(ir, opts, runtime)`, drawn once per key. The result is the memo's own: read it, never
 * mutate it, never return it to a caller.
 */
export function memoScene(
  ir: ResolvedPlan,
  opts: CompileOptions = {},
  runtime: Runtime = BUILTIN_RUNTIME,
): SharedScene {
  const key = drawKey(opts, runtime);
  if (key === undefined) return toScene(ir, opts, runtime);
  ask(key);
  const hit = find(ir, key);
  if (hit) {
    tally.hits++;
    return hit.scene;
  }
  const scene = toScene(ir, opts, runtime);
  keep(ir, key, scene);
  return scene;
}

/** Remember `key` as asked for, so the pipeline offers what it draws under it. */
function ask(key: DrawKey): void {
  if (!asked.some((k) => sameKey(k, key))) {
    if (asked.length >= ASKED_MAX) asked.shift();
    asked.push({ ...key, copy: copyScene });
  }
}

/**
 * Ask for the Scenes drawn under `opts` before a compile whose `lint()` follows, so that the very
 * first compile of a process offers its Scene too (`impact()`, card RM9.458): `ask` is otherwise
 * first called by the lint that comes after it.
 */
export function expectScene(opts: CompileOptions, runtime: Runtime = BUILTIN_RUNTIME): void {
  const key = drawKey(opts, runtime);
  if (key !== undefined) ask(key);
}

/**
 * {@link memoScene} held to the drawing's caps (`src/draw-meter.ts`, card RM9.130), for `lint()`'s own
 * drawing: the storey counts against a storey's caps, and against what the whole caps leave after
 * `spent`, the counts of the storeys this `lint()` run drew before it. Within them, the counts are
 * added to `spent` and the Scene returned; past one, `null`, nothing is added and nothing kept. Never
 * throws. A Scene the memo already holds is held to the counts it was drawn with (`compile()`'s offer
 * keeps them), so the verdict is the same whether it is drawn here or handed back; one held without
 * them (offered outside a drawing) is drawn here again.
 *
 * Held to the room-label relocation's cap as well (`MAX_LABEL_WORK`, card RM9.152), past which
 * `compile()` only stops relocating; what that count reached, to the cap at most, is noted in steps to the analysis tally
 * (`src/analysis-steps.ts`), on a hit as on a drawing, so `reroll()` charges each proof the relocation
 * its twin's `lint()` repeats.
 */
export function meteredScene(
  ir: ResolvedPlan,
  opts: CompileOptions,
  runtime: Runtime,
  spent: number[],
): SharedScene | null {
  const key = drawKey(opts, runtime);
  if (key !== undefined) ask(key);
  const hit = key === undefined ? undefined : find(ir, key);
  if (hit?.used) {
    noteLabels(hit.used);
    if (!drawFits(hit.used, spent)) return null;
    tally.hits++;
    add(spent, hit.used);
    return hit.scene;
  }
  let scene: Scene | undefined;
  const { used, signal } = meterDraw(
    () => {
      scene = toScene(ir, opts, runtime);
    },
    undefined,
    spent,
    true,
  );
  noteLabels(used);
  if (signal || scene === undefined) return null;
  add(spent, used);
  if (hit) hit.used = used;
  else if (key !== undefined) keep(ir, key, scene, used);
  return scene;
}

/** Note a drawing's room-label relocation count, to its cap at most, in steps. */
function noteLabels(used: readonly number[]): void {
  noteAnalysisSteps(labelSteps(Math.min(used[3] ?? 0, MAX_LABEL_WORK)));
}

function add(spent: number[], used: readonly number[]): void {
  for (let k = 0; k < spent.length; k++) spent[k] = spent[k]! + (used[k] ?? 0);
}

/**
 * Whether a storey that counted `counts` stays within a storey's caps and within what the whole caps
 * leave after `spent`, {@link MAX_LABEL_WORK} among them: the verdict {@link meterDraw} reaches drawing
 * it held (`hold`) with `total` = `spent`, since every charge is a count of zero or more. A count
 * missing from `counts` or `spent` is 0.
 */
export function drawFits(counts: readonly number[], spent: readonly number[]): boolean {
  return CAPS.every((c, k) => !((counts[k] ?? 0) > Math.min(c, TOTALS[k]! - (spent[k] ?? 0))));
}
