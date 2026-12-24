/**
 * One Scene per resolved plan and drawing options, shared by `compile()` and `lint()`.
 *
 * `annotation-overlap` (`lint/rules/annotations.ts`) reads the annotated Scene of each storey,
 * and the playground's render has just drawn that very Scene in `compile()` (same source, so
 * the parse and resolve memos hand both the same `ResolvedPlan`). Rebuilding it inside lint was
 * the largest single cost of the rule. So `lint()` asks here ({@link memoScene}) and the
 * pipeline offers what it drew ({@link offerScene}); output is byte-identical, because a hit
 * returns a Scene equal, field for field, to the one a miss draws (less the `walls` projection).
 *
 * The key is IDENTITY: the `ResolvedPlan` object, the registry and the `themes` list, plus
 * the three options that change the Scene, as booleans: `annotate` (spans and labels on each
 * node), `accessible` (the Scene's `name`/`caption`) and the `circulation` overlay. `width`
 * and `onError` are the SVG's alone; `view` is drawn by `toIso`, never here. A Scene drawn under
 * an API `theme` is never kept: its key would be the theme's content, and no reader asks for
 * one; nor is one drawn with `drawingOnly` (no sheet furniture), since lint reads the sheet. A
 * fresh resolve is a fresh object, so it can never hit a Scene drawn for another plan.
 *
 * The memo never hands out a Scene that anybody else holds. `compile().scene` is public and a
 * caller may mutate it, so the pipeline's offer is stored as a deep copy of its data, taken
 * before the SVG is written; and a Scene the memo draws itself is only ever read by lint, never
 * returned to a caller. The copy has no `walls`/`parts` (the lazy DXF projections), hence
 * {@link SharedScene}. Copying costs about a tenth of drawing, so the pipeline pays it only for
 * options some `memoScene` call has asked for in this process: a compile-only caller never pays it.
 *
 * Bounded by count AND weight, because the hosted MCP tools call `lint()` with no compile before
 * it, in 128 MB isolates: at most {@link SCENE_MEMO_MAX} Scenes and {@link SCENE_MEMO_MAX_NODES}
 * Scene nodes across them, oldest out first until both hold; a Scene of more than
 * {@link SCENE_MEMO_MAX_SCENE_NODES} nodes is never kept (it is drawn, read and dropped, as before).
 * Weight is `scene.nodes.length`, which costs nothing to read. `clearCache()` (`src/index.ts`)
 * empties it. A hit changes no budget: the drawing budget is estimated from the IR before anything
 * is drawn, by `compile()` and by the rule alike.
 *
 * The memo assumes `toScene` is a pure function of its key; a test that swaps a drawing module by
 * mock must `clearCache()` around the swap. The one Scene that is not: an accessible page of a plan
 * of two or more storeys, whose `<desc>` states the whole building (RM9.2, `levelCaptions`), so the
 * pipeline never offers one.
 */

import type { ResolvedPlan } from "./ir.js";
import type { Registry, Runtime } from "./registry.js";
import { BUILTIN_RUNTIME } from "./registry.js";
import { AREA_BASIS_NOTE, type Scene } from "./scene.js";
import { carryDrawnAutoDims, carryDrawnLeaders, toScene } from "./scene-build.js";
import type { CompileOptions } from "./types.js";
import { drawFits, labelSteps, labelsStopped, MAX_LABEL_WORK, meterDraw, storeyDrawn } from "./draw-meter.js";
import { noteAnalysisSteps } from "./analysis-steps.js";

/** A memoised Scene: read-only, without the DXF projections a copy does not carry. */
export type SharedScene = Omit<Scene, "walls" | "parts">;

/** Scenes kept: the storeys of the last plan or two. */
export const SCENE_MEMO_MAX = 4;
/** The most Scene nodes kept across all entries (a hosted isolate has 128 MB). */
export const SCENE_MEMO_MAX_NODES = 150_000;
/** A Scene with more nodes than this is never kept. */
export const SCENE_MEMO_MAX_SCENE_NODES = 60_000;

/** Distinct draw keys remembered as asked for (each is two references and a string). */
const ASKED_MAX = 8;

/** Everything but the plan that a Scene's key holds. */
interface DrawKey {
  registry: Registry;
  themes: Runtime["themes"];
  /** `annotate`, `accessible`, the `circulation` overlay, as `0`/`1`. */
  flags: string;
}

interface Entry extends DrawKey {
  ir: ResolvedPlan;
  scene: SharedScene;
  /** What drawing it counted on the drawing's meter (`src/draw-meter.ts`), when it was drawn under one. */
  used?: readonly number[];
}

const entries: Entry[] = [];
/** `scene.nodes.length` summed over {@link entries}. */
let nodesKept = 0;
let hits = 0;
/** The draw keys {@link memoScene} has been asked for, so an offer copies only what may be read. */
const asked: DrawKey[] = [];

/** The draw key, or `undefined` for options the memo does not keep (an API `theme`). */
function drawKey(opts: CompileOptions, runtime: Runtime): DrawKey | undefined {
  // A Scene without its sheet furniture (`drawingOnly`) is never kept: lint reads the sheet.
  if (opts.theme !== undefined || opts.drawingOnly) return undefined;
  const flags = `${opts.annotate ? 1 : 0}${opts.accessible ? 1 : 0}${opts.overlays?.includes("circulation") ? 1 : 0}`;
  return { registry: runtime.registry, themes: runtime.themes, flags };
}

const sameKey = (a: DrawKey, b: DrawKey): boolean =>
  a.registry === b.registry && a.themes === b.themes && a.flags === b.flags;

function find(ir: ResolvedPlan, key: DrawKey): Entry | undefined {
  return entries.find((e) => e.ir === ir && sameKey(e, key));
}

/** Too heavy to keep on its own: {@link SCENE_MEMO_MAX_SCENE_NODES}. */
const tooHeavy = (scene: { nodes: readonly unknown[] }): boolean => scene.nodes.length > SCENE_MEMO_MAX_SCENE_NODES;

/** Keep `scene`, then drop the oldest until both bounds hold (the newest always fits on its own). */
function keep(ir: ResolvedPlan, key: DrawKey, scene: SharedScene, used?: readonly number[]): void {
  if (tooHeavy(scene)) return;
  entries.push({ ...key, ir, scene, ...(used ? { used } : {}) });
  nodesKept += scene.nodes.length;
  while (entries.length > SCENE_MEMO_MAX || nodesKept > SCENE_MEMO_MAX_NODES) {
    nodesKept -= entries.shift()!.scene.nodes.length;
  }
}

/**
 * `toScene(ir, opts, runtime)`, drawn once per key. The result is the memo's own: read it, never
 * mutate it, never return it to a caller. It is `scene-build.ts`'s `toScene`, which draws no
 * circulation overlay: `lint()` asks for none.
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
    hits++;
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
    asked.push(key);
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
    hits++;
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
 * Offer a Scene the pipeline has just drawn with `toScene(ir, opts, runtime)` and is about to
 * hand out. Kept as a deep copy, and only when a {@link memoScene} call has asked for this key.
 * Call it before anything reads or writes the Scene. Never kept when the storey's room-label
 * relocation stopped at its cap (`labelsStopped`, card RM9.178): no other caller draws it that way.
 */
export function offerScene(ir: ResolvedPlan, opts: CompileOptions, runtime: Runtime, scene: Scene): void {
  const key = drawKey(opts, runtime);
  if (key === undefined || tooHeavy(scene) || !asked.some((k) => sameKey(k, key)) || find(ir, key)) return;
  if (labelsStopped()) return;
  // What the storey counted on the drawing's meter, which `compile()` is drawing it under.
  keep(ir, key, copyScene(scene), storeyDrawn());
}

/**
 * A deep copy of the Scene's data without `walls`, whose enumerable getter projects every wall on
 * first read: copying it would run that projection on the caller's Scene, which no lint reads. The
 * `dims auto` layout kept beside the Scene (`drawnAutoDims`, card AL5) is copied over too, deeply.
 */
function copyScene(scene: Scene): SharedScene {
  const data = scene as unknown as Record<string, unknown>;
  const out: Record<PropertyKey, unknown> = {};
  for (const k of Object.keys(data)) if (k !== "walls") out[k] = copyData(data[k]);
  if (scene[AREA_BASIS_NOTE] !== undefined) out[AREA_BASIS_NOTE] = scene[AREA_BASIS_NOTE];
  carryDrawnAutoDims(scene, out, copyData);
  carryDrawnLeaders(scene, out, copyData);
  return out as unknown as SharedScene;
}

/** A deep copy of plain data (objects, arrays, primitives: all a Scene holds). */
function copyData<T>(v: T): T {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    const out: unknown[] = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = copyData(v[i]);
    return out as T;
  }
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v)) out[k] = copyData((v as Record<string, unknown>)[k]);
  return out as T;
}

/** Empty the memo and its record of asked keys (`clearCache()`). */
export function clearSceneMemo(): void {
  entries.length = 0;
  nodesKept = 0;
  asked.length = 0;
  hits = 0;
}

/** Test seam: the Scenes kept, their nodes, and how many `memoScene` calls were answered from them. */
export function sceneMemoStats(): { size: number; nodes: number; hits: number } {
  return { size: entries.length, nodes: nodesKept, hits };
}
