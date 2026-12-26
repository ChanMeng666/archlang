/**
 * The copy of a Scene its memo keeps (`src/scene-memo.ts`), handed to it with each key a reader asks for.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no drawing reads this (card RM9.627).
 */
import { AREA_BASIS_NOTE, type Scene } from "./scene.js";
import { carryDrawnAutoDims, carryDrawnLeaders } from "./scene-build.js";
import type { SharedScene } from "./scene-memo.js";

/**
 * A deep copy of the Scene's data without `walls`, whose enumerable getter projects every wall on
 * first read: copying it would run that projection on the caller's Scene, which no lint reads. The
 * `dims auto` layout kept beside the Scene (`drawnAutoDims`, card AL5) is copied over too, deeply.
 */
export function copyScene(scene: Scene): SharedScene {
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
