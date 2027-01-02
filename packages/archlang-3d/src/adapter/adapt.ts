/**
 * `.arch` source → Scene3D, or a NAMED refusal. The one input path is the core's
 * `resolvePlan(source, { world })` (ADR 0031): parse → link → resolve, so imported and placed
 * content is present. Some facts the resolved plan keeps only in underscore fields come from the
 * core's other public outputs, and only for a plan that needs them: a reflected piece's `mirror`
 * (Plan JSON, `mirroredIds`), which windows write a `reveal` or `frame` (Plan JSON, `revealedWindows`), a reflected sliding door's (its drawing, `mirroredDoors`), a storey's `slab`
 * (`describe()`, `authoredSlabs`) and the wall a flat `roof overhang` or a joined wing's follows (`describe()`, `followedWalls`)
 * and the height of an `outdoor` surface's `steps` (`describe()`, `stepsFacts`). So do the stools of an island
 * (`describe()`, `seatedIslands`) and the back line of a worktop that turns a corner (`describe()`, `bentWorktops`). A plan the
 * core does not resolve, or one with nothing to raise, is refused with a code and the reason;
 * nothing is guessed.
 */
import * as core from "@chanmeng666/archlang";
import type { Diagnostic, PlanJson, PlanNode, Point, RDoor, RWall, World } from "@chanmeng666/archlang";
import { assetFor, isHandedAsset } from "../mesh/t0.js";
import { assembleScene, isBypass, type SheetFacts, type StepsFact, type Storey } from "../scene3d/build.js";
import type { MixedHeightJoint } from "../walls/ownership.js";
import { type FloorOverlap, floorOverlaps } from "../scene3d/overlap.js";
import { writtenPolygons } from "../scene3d/polygon-carry.js";
import { type TerrainIncomplete, type TerrainTooLarge, terrainTooLarge } from "../scene3d/terrain.js";
import type { BackLine, Pt, Scene3D, SeatedSide } from "../scene3d/types.js";
import { um, umPoint } from "../units.js";

/** A warning of the package's own, on one storey. */
export type Warning3D = (MixedHeightJoint | FloorOverlap | TerrainTooLarge | TerrainIncomplete) & { level: number };

/** A core diagnostic with the line and column (from 1) its `span` starts at, in `file` when it names one. */
export type LocatedDiagnostic = Diagnostic & { line?: number; col?: number };

export type RefusalCode = "E3D_CORE_TOO_OLD" | "E3D_PLAN_ERRORS" | "E3D_NO_WALLS";

export interface Refusal {
  code: RefusalCode;
  message: string;
  /** The core's error diagnostics, for `E3D_PLAN_ERRORS`, each with its place where it has one. */
  diagnostics?: LocatedDiagnostic[];
}

export type AdaptResult =
  | {
      ok: true;
      scene: Scene3D;
      storeys: Storey[];
      /** The core's diagnostics (warnings only: an error refuses). */
      diagnostics: Diagnostic[];
      /** The package's own warnings, per storey (`W3D_MIXED_HEIGHT_JOINT`, `W3D_FLOOR_OVERLAP`,
       *  `W3D_TERRAIN_TOO_LARGE`). */
      warnings: Warning3D[];
    }
  | { ok: false; refusal: Refusal };

export interface AdaptOptions {
  /** Where `import`s resolve; default: nothing resolves. */
  world?: World;
  /** The core version to stamp; default: `unknown`. */
  coreVersion?: string;
  /** Largest sagitta (mm) of an arc's chords; default 2 (plan §4.1, `--curve-tol`). */
  curveTolMm?: number;
}

/**
 * The supported peer floor. Later optional exports are feature-detected. The seam (`resolvePlan`,
 * ADR 0031) arrived in 1.44.0, `hatchKey`/`hatchOf` (card A0b) in 1.45.0, `treadCount` (the
 * stairs, amendment 2026-11-06 to ADR 0031) in 1.57.0, `winderTreads` (a `winders` landing's
 * treads, amendment 2026-11-14) in 1.61.0, `roofValleys` (card RM9.314) and `dormeredSurfaces` (card
 * RM9.430) in 1.76.0. Without `windowFloorSide`, window trim uses the floor polygons.
 * Only a core without `resolvePlan` or `hatchKey` is refused, `E3D_CORE_TOO_OLD`. Kept equal to the
 * `peerDependencies` floor (`test/package-meta.test.ts`).
 */
export const MIN_CORE = "1.76.0";

/** Whether any storey holds a piece of a handed T0 family, whose reflection the model must know. */
const hasHanded = (storeys: readonly Storey[]): boolean =>
  storeys.some((s) => s.ir.elements.some((e) => e.kind === "furniture" && isHandedAsset(assetFor(e.category))));

/**
 * Per storey, the ids of the furniture the plan reflects (its own `mirror`, or a reflecting
 * `place`), read from the core's Plan JSON — `planToJson`'s `mirror` is a public field, where the
 * resolved IR's `_mirror` is outside the core's promise (ADR 0031). Each storey `null` (unknown)
 * when the core cannot project the plan or its pages do not match the storeys. Called only for a
 * plan that holds a handed piece, so every other plan is resolved once, as before.
 */
export function mirroredIds(source: string, world: World | undefined, n: number): Array<ReadonlySet<string> | null> {
  return idsOfPages(source, world, n, (j) =>
    j.furniture.flatMap((f) => (f.mirror === true && f.id !== undefined ? [f.id] : [])),
  );
}

/**
 * Per storey, the ids of the windows that write `reveal` or `frame` (card RM9.1112), read from the core's Plan JSON
 * as {@link mirroredIds} reads a reflection, and `null` (unknown) where that is. Called only for a plan that writes
 * one of the two ({@link writesReveal}). A core without the clauses writes neither field.
 */
export function revealedWindows(
  source: string,
  world: World | undefined,
  n: number,
): Array<ReadonlySet<string> | null> {
  return idsOfPages(source, world, n, (j) =>
    j.openings.flatMap((o) =>
      o.kind === "window" && o.id !== undefined && ("reveal" in o || "frame" in o) ? [o.id] : [],
    ),
  );
}

/** What `idsOf` finds on each storey's page of the core's Plan JSON; each `null` where the pages are not the storeys'. */
function idsOfPages(
  source: string,
  world: World | undefined,
  n: number,
  idsOf: (page: PlanJson) => string[],
): Array<ReadonlySet<string> | null> {
  const unknown = Array.from({ length: n }, (): ReadonlySet<string> | null => null);
  const planToJson = (core as Partial<typeof core>).planToJson;
  if (typeof planToJson !== "function") return unknown;
  const r = planToJson(source, world ? { world } : {});
  const pages = r.pages ? r.pages.map((p) => p.json) : r.json ? [r.json] : [];
  if (pages.length !== n) return unknown;
  return pages.map((j) => new Set(idsOf(j)));
}

/**
 * Per storey (by level number, in `levels` order), its own `level … slab` in mm (card RM6.1b), read
 * from the core's public `describe()` (`heights.slab`, the value the core resolved). The resolved
 * plan's own copy is an underscore field, outside the core's promise (ADR 0031), so it is not read.
 * `undefined` where the storey writes none or the core gives no summary for it: never guessed.
 * Called only for a plan whose `level` blocks write a `slab`, so every other plan is resolved once,
 * as before.
 */
export function authoredSlabs(
  source: string,
  world: World | undefined,
  levels: readonly number[],
): Array<number | undefined> {
  const d = core.describe(source, world ? { world } : {});
  return levels.map((n) => d.levels?.find((l) => l.level === n)?.heights?.slab);
}

/**
 * Whether a roof names a list (including a pitched roof), or any storey keeps a flat roof that follows a wall: written `roof overhang`, without a slope and not
 * `status demolish`. The parsed statement tells the form, found by its span as in {@link writtenHeights}; where
 * two files of one plan give two roofs the same span, a `roof polygon` may count too, which costs a question and
 * changes no answer.
 */
export function followsWall(plan: PlanNode | undefined, storeys: readonly Storey[]): boolean {
  const flat = storeys.flatMap((s) =>
    s.ir.elements.filter((e) => e.kind === "roof" && !e.surfaces?.length && e.status !== "demolish"),
  );
  if (!flat.length && !storeys.some((s) => s.ir.elements.some((e) => e.kind === "roof"))) return false;
  const at = new Set(flat.map((r) => (r.span ? `${r.span.start}:${r.span.end}` : "")));
  // Nothing says how a roof without its span was written, so the core is asked.
  // Imported roofs may have no matching local statement. Ask the public report in that case too.
  if (at.has("") || plan?.imports.length) return true;
  const seen = new Set<object>();
  const work: unknown[] = [plan];
  while (work.length > 0) {
    const v = work.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    const n = v as { kind?: unknown; walls?: unknown; overhang?: unknown; span?: { start: number; end: number } };
    if (n.kind === "roof" && Array.isArray(n.walls)) return true;
    if (n.kind === "roof" && n.overhang !== undefined && n.span && at.has(`${n.span.start}:${n.span.end}`)) return true;
    for (const x of v instanceof Map ? v.values() : Object.values(v)) work.push(x);
  }
  return false;
}

/**
 * Per storey (by level number, in `levels` order), the wall or ordered walls each `roof overhang` follows, by the roof's id
 * (card RM9.417), read from the core's public `describe()` (`depends`: a roof's `hostWallIds` or `hostWallId`, the walls the
 * plan names or the core infers). The resolved plan's own copy is an underscore field, outside the core's
 * promise (ADR 0031), so it is not read, and the roof's ring alone cannot tell: it may run parallel to more
 * walls than one. A `roof polygon` follows none. Called only where {@link followsWall} says so
 * or a wing's roof, always a `roof overhang`, meets a main one.
 */
export function followedWalls(source: string, world: World | undefined, levels: readonly number[]) {
  const d = core.describe(source, { ...(world ? { world } : {}), facts: ["depends"] });
  const roofWallLists: Map<string, string[]>[] = [];
  const roofWalls = levels.map((n) => {
    const depends = d.levels ? d.levels.find((l) => l.level === n)?.depends : d.depends;
    const lists = new Map<string, string[]>();
    for (const row of depends?.elements ?? [])
      if (row.kind === "roof" && row.hostWallIds) lists.set(row.id, row.hostWallIds);
    roofWallLists.push(lists);
    return new Map(
      (depends?.elements ?? []).flatMap(
        (e): Array<[string, string]> => (e.kind === "roof" && e.hostWallId !== undefined ? [[e.id, e.hostWallId]] : []),
      ),
    );
  });
  return { roofWalls, roofWallLists };
}

/**
 * Per storey of `levels`, the height of each surface's `steps` by its id (card RM9.432), as the core's `describe()`
 * reports it: `drop`, or why there is none. Nothing is worked out here. Where the core gives a `drop` and no
 * `foot_level`, it does not know the level the steps start at. Called only for a plan that writes `steps`.
 */
export function stepsFacts(
  source: string,
  world: World | undefined,
  levels: readonly number[],
): Array<ReadonlyMap<string, StepsFact>> {
  const d = core.describe(source, world ? { world } : {});
  return levels.map((n) => {
    const outdoor = d.levels ? d.levels.find((l) => l.level === n)?.outdoor : d.outdoor;
    return new Map(
      (outdoor ?? []).flatMap(({ id, steps }): Array<[string, StepsFact]> => {
        if (!steps) return [];
        if (steps.drop === undefined) return [[id, { omitted: steps.drop_omitted ?? "not-read" }]];
        return [
          [
            id,
            {
              drop: um(steps.drop),
              ...(steps.drop_from ? { from: steps.drop_from } : {}),
              ...(steps.foot_level === undefined ? { startUnknown: true as const } : {}),
            },
          ],
        ];
      }),
    );
  });
}

/**
 * Per storey of `levels`, the cabinets, the seated side and the stools of each island with a `seating`, by its id (card
 * RM9.957), from the core's public `describe()`. Called only for a plan that may write one ({@link mayBeSeated}).
 */
export function seatedIslands(
  source: string,
  world: World | undefined,
  levels: readonly number[],
): Array<ReadonlyMap<string, SeatedSide>> {
  const d = core.describe(source, world ? { world } : {});
  return levels.map((n) => {
    const pieces = d.levels ? d.levels.find((l) => l.level === n)?.furniture : d.furniture;
    return new Map(
      (pieces ?? []).flatMap(({ id, cabinet, seating }): Array<[string, SeatedSide]> => {
        const side = seating?.[0];
        if (!side || !cabinet) return [];
        const edge: [Pt, Pt] = [umPoint(side.from), umPoint(side.to)];
        return [[id, { cabinet: cabinet.map(umPoint), edge, stools: side.stools.map(umPoint) }]];
      }),
    );
  });
}

/**
 * Per storey of `levels`, the back line of each worktop that turns a corner, by its id (card RM9.1130), from the core's
 * public `describe()`. Called only for a plan that may write one ({@link mayBend}).
 */
export function bentWorktops(
  source: string,
  world: World | undefined,
  levels: readonly number[],
): Array<ReadonlyMap<string, BackLine>> {
  const d = core.describe(source, world ? { world } : {});
  return levels.map((n) => {
    const pieces = d.levels ? d.levels.find((l) => l.level === n)?.furniture : d.furniture;
    return new Map(
      (pieces ?? []).flatMap(
        ({ id, category, back }): Array<[string, BackLine]> =>
          back && back.points.length > 2 && assetFor(category) === BENT_ASSET
            ? [[id, { points: back.points.map(umPoint), depth: um(back.depth), side: back.side }]]
            : [],
      ),
    );
  });
}

/** Per storey of `levels`, the ids of the showers that write `drain channel`, from the core's public `describe()`. */
export function drainedShowers(
  source: string,
  world: World | undefined,
  levels: readonly number[],
): Array<ReadonlySet<string>> {
  const d = core.describe(source, world ? { world } : {});
  return levels.map((n) => {
    const pieces = d.levels ? d.levels.find((l) => l.level === n)?.furniture : d.furniture;
    return new Set((pieces ?? []).flatMap(({ id, drain }) => (drain ? [id] : [])));
  });
}

/** Whether the plan may write one: it holds a shower, and the word is in its text or could be in a file it imports. */
const mayDrain = (source: string, plan: PlanNode | undefined, storeys: readonly Storey[]): boolean =>
  (source.includes("drain") || !!plan?.imports.length) &&
  storeys.some((s) => s.ir.elements.some((e) => e.kind === "furniture" && assetFor(e.category) === "t0:shower"));

/** What a worktop is built with, whatever its outline. */
const BENT_ASSET = assetFor("worktop");

/** Whether the plan may draw a worktop round a corner: it holds one with an outline, and the word that draws it so is in
 *  its text or could be in a file it imports. */
const mayBend = (source: string, plan: PlanNode | undefined, storeys: readonly Storey[]): boolean =>
  (source.includes("back") || !!plan?.imports.length) &&
  storeys.some((s) =>
    s.ir.elements.some((e) => e.kind === "furniture" && e.poly !== undefined && assetFor(e.category) === BENT_ASSET),
  );

/** Whether the plan may seat an island: it holds one, and the word is in its text or could be in a file it imports. */
const mayBeSeated = (source: string, plan: PlanNode | undefined, storeys: readonly Storey[]): boolean =>
  (source.includes("seating") || !!plan?.imports.length) &&
  storeys.some((s) => s.ir.elements.some((e) => e.kind === "furniture" && assetFor(e.category) === "t0:island"));

/**
 * Per storey, the ids of the `sliding` and `glazed_sliding` doors a `place` reflects (card RM9.145):
 * their two panels swap tracks. The core's drawing says it (`toScene`, each node under its element's
 * id): it draws the fixed panel first, on the track `slide` times the wall's normal unless the door is
 * reflected. Plan JSON says it too, but refuses some plans that place mirrored storeys
 * (`E_JSON_DERIVED_IN_INSTANCE`). Only those doors are drawn, on a bare sheet, so the cost is theirs
 * whatever else the storey holds. `null` (unknown) where a door's panels are not found in the drawing.
 * Called only for a plan that has such a door and writes a `mirror` (`writesMirror`); every other plan
 * reflects no door.
 */
export function mirroredDoors(storeys: readonly Storey[]): Array<ReadonlySet<string> | null> {
  return storeys.map(({ ir }) => {
    const doors = ir.elements.filter((e): e is RDoor => e.kind === "door" && isBypass(e));
    const ids = new Set<string>();
    if (doors.length === 0) return ids;
    // Each door carries its own host, so it draws the same with nothing else on the page. These are
    // the fields `ResolvedPlan` requires; `_heightsAuthored` is handed on for its type, never read.
    const { name, units, grid, north, storeyHeight, elevation, _heightsAuthored } = ir;
    const base = { name, units, grid, north, storeyHeight, elevation, _heightsAuthored };
    const bare = { ...base, walls: [], elements: doors };
    const panels = new Map<string, Point[]>();
    for (const n of core.toScene(bare, { annotate: true }).nodes) {
      if (n.elementId === undefined || panels.has(n.elementId)) continue;
      if (n.prim.t === "polygon" && n.paint.stroke !== undefined) panels.set(n.elementId, n.prim.pts);
    }
    for (const d of doors) {
      // A door on no wall cuts none, so the scene has no opening for it.
      if (!d.host) continue;
      const s = core.doorSwing({ at: d.at, width: d.width, hinge: "left", swing: "in", host: d.host });
      const fixed = panels.get(d.id);
      if (!s || !fixed) return null;
      const [ux, uy] = [s.farJamb.x - s.hinge.x, s.farJamb.y - s.hinge.y];
      const side = fixed.reduce((m, p) => m + (p.y - s.hinge.y) * ux - (p.x - s.hinge.x) * uy, 0);
      if (side > 0 !== (d.slide === "right")) ids.add(d.id);
    }
    return ids;
  });
}

/** Whether the parsed plan, its components and imports included, writes a `mirror` anywhere. */
export function writesMirror(plan: PlanNode | undefined): boolean {
  return writes(plan, (n) => "mirror" in n && n.mirror !== undefined);
}

/** Whether the parsed plan, its components and imports included, writes a window's `reveal` or `frame` anywhere. */
export function writesReveal(plan: PlanNode | undefined): boolean {
  return writes(
    plan,
    (n) =>
      "kind" in n &&
      n.kind === "window" &&
      (("reveal" in n && n.reveal !== undefined) || ("frame" in n && n.frame !== undefined)),
  );
}

/** Whether `is` holds for any node of the parsed plan. */
function writes(plan: PlanNode | undefined, is: (node: object) => boolean): boolean {
  const seen = new Set<object>();
  const work: unknown[] = [plan];
  while (work.length > 0) {
    const v = work.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    if (is(v)) return true;
    for (const x of v instanceof Map ? v.values() : Object.values(v)) work.push(x);
  }
  return false;
}

/** A wall statement: its place in its source and its category. */
const wallKey = (w: { span?: { start: number; end: number }; category: string }): string | undefined =>
  w.span ? `${w.span.start}:${w.span.end}:${w.category}` : undefined;

/**
 * Which walls the plan writes a `height` on (card RM9.77, ruling RM-D291), read off the core's parsed
 * plan: a `wall` statement's `height` is there only when written (`WallNode.height`), and a resolved
 * wall keeps its statement's span. The resolved wall's own flag is an underscore field, outside the
 * core's promise (ADR 0031), so it is not read. A height that is not its storey's is the wall's own
 * whatever the source says. One case stays open: two files of one plan (an `import`) whose wall
 * statements take the same span and category, one written with a height equal to the storey's; that
 * wall is read as the storey's.
 */
export function writtenHeights(
  plan: PlanNode | undefined,
  heads?: Set<object>,
): (w: RWall, storeyHeight: number) => boolean {
  const written = new Set<string>();
  const plain = new Set<string>();
  const seen = new Set<object>();
  const work: unknown[] = [plan];
  while (work.length > 0) {
    const v = work.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    if (v instanceof Map) {
      for (const x of v.values()) work.push(x);
      continue;
    }
    const n = v as {
      kind?: unknown;
      category?: unknown;
      height?: unknown;
      head?: unknown;
      span?: { start: number; end: number };
    };
    // A resolved passage keeps its statement's span, including in a loop or a placed component.
    // Compare the span objects so equal offsets in different imported files stay distinct.
    if (heads && n.kind === "opening" && n.head !== undefined && n.span) heads.add(n.span);
    if (n.kind === "wall" && typeof n.category === "string") {
      const key = wallKey({ ...(n.span ? { span: n.span } : {}), category: n.category });
      if (key) (n.height !== undefined ? written : plain).add(key);
      continue;
    }
    for (const x of Object.values(v)) if (typeof x === "object" && x !== null) work.push(x);
  }
  return (w, storeyHeight) => {
    if (w.height !== storeyHeight) return true;
    const key = wallKey(w);
    return key !== undefined && written.has(key) && !plain.has(key);
  };
}

/** Per storey, whether the plan writes its `height`: on its `level`, or on the plan for every storey without one. */
export function writtenStoreyHeights(plan: PlanNode, storeys: readonly Storey[]): boolean[] {
  const blocks = new Map(core.levelBlocks(plan).map((b) => [b.level, b]));
  return storeys.map((s) => (blocks.get(s.level)?.height ?? plan.height) !== undefined);
}

/** `d` with the line and column of its place. A place in an imported module is counted in that module's text. */
function located(source: string, world: World | undefined, d: Diagnostic): LocatedDiagnostic {
  if (!d.span) return d;
  const text = d.file === undefined ? source : world?.read(d.file);
  if (typeof text !== "string") return d;
  const at = core.offsetToLineCol(text, d.span.start);
  return { ...d, ...at };
}

/** Where a diagnostic stands, after `entry` (the plan's own file) when a caller has one: `b.arch:2:3`, or `2:3`. */
export function placeOf(d: LocatedDiagnostic, entry?: string): string {
  return [d.file ?? entry, d.line, d.col].filter((part) => part !== undefined).join(":");
}

/** The first error in words with its place, and how many more there are. */
export function planErrorsMessage(errors: readonly LocatedDiagnostic[], entry?: string): string {
  const [first] = errors;
  if (!first) return "The plan does not resolve.";
  const place = placeOf(first, entry);
  const more = errors.length - 1;
  return `The plan does not resolve. ${place ? `${place}: ` : ""}${first.message}${first.code ? ` (${first.code})` : ""}${
    more ? `, and ${more} more error${more === 1 ? "" : "s"}` : ""
  }.`;
}

export function adaptPlan(source: string, opts: AdaptOptions = {}): AdaptResult {
  return adaptForDrawing(source, opts);
}

/** A drawing can retain the exact wall outline and distinguish an explicit
 * passage head from the wall-height default without changing Scene3D. */
export function adaptForDrawing(source: string, opts: AdaptOptions, sheet?: SheetFacts): AdaptResult {
  // Feature-detect the export instead of failing with a TypeError on a published core that
  // predates ADR 0031 (its downstream contract, item 3).
  const resolvePlan = (core as Partial<typeof core>).resolvePlan;
  const hatches = (core as Partial<typeof core>).hatchKey;
  if (typeof resolvePlan !== "function" || typeof hatches !== "function") {
    return {
      ok: false,
      refusal: {
        code: "E3D_CORE_TOO_OLD",
        message: `@chanmeng666/archlang is too old (no resolvePlan or hatchKey); archlang-3d needs ${MIN_CORE} or later.`,
      },
    };
  }
  const res = resolvePlan(source, opts.world ? { world: opts.world } : {});
  const errors = res.diagnostics.filter((d) => d.severity === "error");
  if (!res.ir || errors.length > 0) {
    const diagnostics = errors.map((d) => located(source, opts.world, d));
    return { ok: false, refusal: { code: "E3D_PLAN_ERRORS", message: planErrorsMessage(diagnostics), diagnostics } };
  }
  const storeys: Storey[] =
    res.levels.length > 0
      ? res.levels.map((l) => ({ level: l.level, ...(l.name ? { name: l.name } : {}), ir: l.ir }))
      : [{ level: 1, ir: res.ir }];
  if (storeys.every((s) => s.ir.walls.length === 0)) {
    return {
      ok: false,
      refusal: { code: "E3D_NO_WALLS", message: "The plan has no walls, so there is nothing to raise." },
    };
  }
  // The roofs the core carries onto a storey above their own (card RM9.77): feature-detected, so a core
  // that cannot say builds as before, the storey above left as it stands (`roof-over-storey-above-not-read`).
  const carriedRoofs = (core as Partial<typeof core>).carriedRoofs;
  const carried =
    storeys.length > 1 && typeof carriedRoofs === "function" ? carriedRoofs(storeys.map((s) => s.ir)) : [];
  // Where a wing's roof meets the main one (card RM9.314), feature-detected too: a core that cannot say leaves
  // each roof as the plan declares it, one passing through the other.
  const roofValleys = (core as Partial<typeof core>).roofValleys;
  const valleys = typeof roofValleys === "function" ? storeys.map((s) => roofValleys(s.ir)) : undefined;
  // And a roof as its wall dormers leave it (card RM9.430): without it the main roof is built unbroken there.
  const dormeredSurfaces = (core as Partial<typeof core>).dormeredSurfaces;
  // How far each stair climbs (card RM9.576): a core that cannot say leaves every stair its own storey.
  const stairClimbs = (core as Partial<typeof core>).stairClimbs;
  const climbs = storeys.length > 1 && typeof stairClimbs === "function" ? stairClimbs(storeys) : undefined;
  const joints: Array<MixedHeightJoint & { level: number }> = [];
  const scene = assembleScene(
    storeys,
    {
      coreVersion: opts.coreVersion ?? "unknown",
      ...(carried.length > 0 ? { carried } : {}),
      ...(valleys ? { valleys } : {}),
      ...(climbs ? { climbs } : {}),
      ...(typeof dormeredSurfaces === "function" ? { dormered: dormeredSurfaces } : {}),
      readHeadroom: () =>
        core.describe(source, { world: opts.world, facts: ["headroom"] }).levels?.map((l) => l.headroom),
      ...(opts.curveTolMm !== undefined ? { curveTolMm: opts.curveTolMm } : {}),
      ...(hasHanded(storeys) ? { mirrored: mirroredIds(source, opts.world, storeys.length) } : {}),
      ...(storeys.some((s) => s.ir.elements.some((e) => e.kind === "door" && isBypass(e)))
        ? {
            mirroredDoors: writesMirror(res.plan ?? undefined)
              ? mirroredDoors(storeys)
              : storeys.map(() => new Set<string>()),
          }
        : {}),
      ...(writesReveal(res.plan ?? undefined) ? { revealed: revealedWindows(source, opts.world, storeys.length) } : {}),
      heightAuthored: writtenHeights(res.plan ?? undefined, sheet?.written),
      sheet,
      // Only a roof with planes below another storey can reach it (card RM9.420).
      ...(res.plan && storeys.slice(0, -1).some((s) => s.ir.elements.some((e) => e.kind === "roof" && e.surfaces))
        ? { writtenRoofs: { isPolygon: writtenPolygons(res.plan), heights: writtenStoreyHeights(res.plan, storeys) } }
        : {}),
      ...(valleys?.some((v) => v.meetings.length > 0) || followsWall(res.plan ?? undefined, storeys)
        ? {
            ...followedWalls(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
      ...(res.plan?.datum ? { datumLevel: res.plan.datum.level } : {}),
      ...(storeys.some((s) => s.ir.elements.some((e) => e.kind === "outdoor" && e.steps))
        ? {
            steps: stepsFacts(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
      ...(mayBeSeated(source, res.plan ?? undefined, storeys)
        ? {
            seated: seatedIslands(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
      ...(mayBend(source, res.plan ?? undefined, storeys)
        ? {
            bent: bentWorktops(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
      ...(mayDrain(source, res.plan ?? undefined, storeys)
        ? {
            drained: drainedShowers(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
      // Only a plan whose `level` blocks write a `slab` asks the core for its values (card RM6.1b).
      ...(res.plan && core.levelBlocks(res.plan).some((b) => b.slab !== undefined)
        ? {
            slabs: authoredSlabs(
              source,
              opts.world,
              storeys.map((s) => s.level),
            ),
          }
        : {}),
    },
    joints,
  );
  return {
    ok: true,
    scene,
    storeys,
    diagnostics: res.diagnostics,
    warnings: [
      ...joints,
      ...scene.levels.flatMap((lv) => floorOverlaps(lv.floors).map((w) => ({ ...w, level: lv.level }))),
      ...terrainTooLarge(scene.meta.assumptions).map((w) => ({ ...w, level: storeys[0]?.level ?? 0 })),
    ],
  };
}
