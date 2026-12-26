/**
 * The replay's renderer (card A3), browser-only: `mountReplay(canvas, payload)` draws the frame at
 * replay time `t` into `canvas`, synchronously, and hashes the composed frame (plan §6.5). Two
 * hosts use it: the single-file replay HTML (`viewer.ts`, which reads the payload the file
 * carries) and the playground's 3D preview tab (card A5, which builds the payload in the browser
 * with `replayPayload`). Everything drawn is a function of `t`; no clock or random source reaches
 * a frame.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  boxOfNodes,
  cameraPosition,
  cameraStops,
  distanceLimits,
  drawingFrame,
  ELEVATION_RANGE,
  END_AZIMUTH,
  END_FOV,
  fitEndCamera,
  type Box,
  type FrameCamera,
  frameCamera,
  pivotAbove,
  type PresetName,
  presetCamera,
  START_FOV,
  settledLift,
  stopCount,
  takenLens,
  targetBounds,
  type Vec3,
  type ViewScene,
} from "./camera.js";
import {
  finishColour,
  GLASS_KEYS,
  GROUND_PLANE,
  KIND_PALETTE,
  type KindMaterial,
  LIGHT,
  PALETTE,
  replaySiteColour,
  slotColour,
  THEMES,
} from "../materials.js";
import { replayGeometry } from "./batches.js";
import { type DepthOffset, GROUND_DEPTH, OUTDOOR_DEPTH, pushedBack, SLAB_DEPTH, stackLevels } from "./ground-depth.js";
import type { ReplayPayload } from "./payload.js";
import type { Mesh3D } from "../mesh/types.js";
import { presentation, type Presentation, type PresentationOptions } from "./presentation.js";
import { type Inspection, inspectionLayer } from "./inspection.js";
import { leafRuns } from "./leaves.js";
import { aimRay } from "./pick.js";
import type { WalkPose } from "./walk.js";
import { stripAt } from "./strip.js";
import { paintStrip } from "./strip-dom.js";

import { stateAt } from "./timeline.js";
import { flatLines, seamShown, takesFlatLines } from "./floor-lines.js";
import { faceParts, joinedGroups, slopedTop, steppedTop, wallFaces, wallOutline } from "./wall-lines.js";
import { maxOf, pushAll } from "../many.js";

export type { ReplayNode, ReplayPayload } from "./payload.js";

export interface ReplayHandle {
  presentation?: Presentation;
  inspection?: Inspection;
  /** Render the frame at replay time `t` (clamped to [0, 1]) into the canvas, synchronously. */
  seek: (t: number) => void;
  /** SHA-256 (hex) of the canvas's composed RGBA pixels. */
  frameHash: () => Promise<string>;
  /** Settles once the core's drawing has loaded (or failed to); `seek` draws it from then on. */
  ready: Promise<void>;
  /** Release the WebGL context and the GPU buffers. The handle draws nothing afterwards. */
  dispose: () => void;
  /**
   * Whether the WebGL context behind the frames is lost (card RM9.14): from `onContextLost` until
   * `onContextRestored`. Meanwhile nothing is drawn and the canvas keeps its last frame, at the size
   * it had: a `resize` is taken when the context is back.
   */
  readonly contextLost: boolean;
  /** The camera the user moves (card CR4); present when mounted with `interactive: true`. */
  view?: ViewControl;
  /**
   * Give the canvas a new drawing size (a host whose canvas follows its container, playground card
   * PG1) and redraw the last frame at it. Everything the frame reads from the size (the drawing's
   * frame, the cameras' aspect, the stops' framing, the presets) is worked out again as a mount at
   * that size works it out, so after `resize(w, h)` the frame at `t` is the frame a fresh mount at
   * `w`×`h` draws at `t`. Never called, nothing changes: the payload's size is the canvas's. While
   * the WebGL context is lost (`contextLost`) the canvas keeps its size and its frame, and the last
   * size asked for is taken when the context is back.
   */
  resize: (width: number, height: number) => void;
}

export type { PresetName } from "./camera.js";

/** Who holds the camera: the replay, a preset, the user's orbit or an eye-level view. */
export type CameraHolder = "replay" | PresetName | "free" | "walk";

/** A view to carry over to a new mount of an edited plan (`ViewControl.state`, `restore`). */
export type ViewState = (
  | { camera: "replay" | PresetName; storeys: Shown }
  | { camera: "walk"; pose: WalkPose; storeys: Shown }
  | { camera: "free"; position: Vec3; target: Vec3; fov: number; storeys: Shown }
) & {
  /** Whether the roof is shown (card RM9.77); left out, a restore leaves it as it is. */
  roof?: boolean;
};
/** The storeys shown: 1…n, or every one (so an edit that adds a storey shows it too). */
type Shown = number | "all";

/**
 * The free camera (card CR4, decision CR-D2), browser side. `seek(t)` still draws the replay's own
 * frame at `t` and hands a taken camera back to the replay; `at(t)` draws `t` from whatever camera
 * holds the view. The storeys shown persist across both. Nothing here reaches the default path: a
 * handle nobody touches draws exactly the frames it drew before.
 */
export interface ViewControl {
  /** First visible floor hit in the settled view. Screen coordinates are fractions from top left. */
  floorAt: (x: number, y: number) => Vec3 | undefined;
  project: (position: Vec3) => [number, number] | undefined;
  /** Look from a point inside the assembled building. The host supplies each movement. */
  walk: (pose: WalkPose) => void;
  /** Draw replay time `t` (always 1 while walking) from the current camera, without handing it back. */
  at: (t: number) => void;
  /** Draw the current `t` from a preset camera (`presetCamera`); `iso` is the end camera exactly. */
  preset: (name: PresetName) => void;
  /**
   * The replay's own camera, every storey and the roof as the replay starts with it (hidden, unless
   * the payload's `roofShown`): at t = 1 the end frame, byte for byte.
   */
  reset: () => void;
  /** How many storeys the replay has (1: nothing to hide). */
  readonly storeys: number;
  /** Show storeys 1…`upTo` (1-based, clamped) and hide those above; the camera stays. */
  showStoreys: (upTo: number) => void;
  /** How many storeys are shown, from the lowest. */
  readonly shown: number;
  /** Whether the view has a roof to show (card RM9.77). */
  readonly roofs: boolean;
  /** Whether the roof is shown. */
  readonly roof: boolean;
  /**
   * Show or hide the roof; the camera and its framing stay. A storey's roof is drawn once its walls
   * and columns stand at full height, so the replay still builds the storey in the open.
   */
  showRoof: (on: boolean) => void;
  readonly camera: CameraHolder;
  state: () => ViewState;
  /**
   * Take over a state from an earlier mount (an edit rebuilt the replay); draws nothing. A held view
   * (a preset, the user's orbit) is taken as a preset is: `onTake`.
   */
  restore: (s: ViewState) => void;
  /** Hear when `camera`, `shown` or `roof` changes (a drag, a preset, a seek, a restore); returns the unsubscribe. */
  onChange: (fn: () => void) => () => void;
  /**
   * Turn the view `degrees` about its pivot, as a drag across would (a host's turntable, playground
   * card PG1), and draw it. The host chooses each step; nothing here reads a clock. The first step
   * takes the view from the replay or a preset (the camera becomes "free", `onTake`), from the
   * frame on the canvas. A host that never calls it draws exactly what it drew before.
   */
  spin: (degrees: number) => void;
}

export interface MountOptions {
  presentation?: PresentationOptions;
  /** Optional inspection of the same assembled mesh used to build the payload. */
  inspection?: { mesh: Mesh3D; onFrame: () => void };
  /** Interactive hosts can lower only the GPU buffer while moving, keeping output dimensions. */
  renderScale?: () => number;
  /** Animate a settled orbit change. The host owns time and must finish or cancel on input. */
  transition?: (frame: (fraction: number) => void) => void;
  /**
   * Drag to turn, wheel or pinch to zoom, right-drag or two fingers to pan, arrow keys and + / −
   * on the focused canvas (three.js's `OrbitControls`). Off by default.
   */
  interactive?: boolean;
  /**
   * The user took the view (the first movement of a drag, the wheel or a key, a preset, a restored
   * held view): a host that is playing pauses, or its next `seek` hands the camera back.
   */
  onTake?: () => void;
  /**
   * The browser took the WebGL context away (card RM9.14: a GPU reset, too many contexts on the
   * page, a tab set aside). The canvas keeps the frame it shows, at the size it has, and nothing is
   * drawn until the context is back; `seek`, the view's calls and `resize` are remembered and taken
   * then (a canvas cannot change size without losing its picture), so the host goes on as it was, or
   * says that the preview is paused. A `dispose` is not a loss and calls nothing.
   */
  onContextLost?: () => void;
  /**
   * The context is back and the handle has drawn again what it was last asked for: the replay time,
   * the camera, the storeys, the roof and the size it held when the context went, or whatever was
   * asked of it meanwhile. Never called, the browser did not give the context back: mount again and carry the
   * view over (`view.state`, `view.restore`).
   */
  onContextRestored?: () => void;
}

/** One arrow-key press turns the view this far (degrees); one + or − dollies by this factor. */
const KEY_TURN_DEG = 5;
const KEY_DOLLY = 0.9;

/**
 * A footprint stands this many millimetres high while flat: above the 5 mm floor finish, so a door
 * leaf or a wall shows in the top-down phase (a fraction of the height hid a door under the floor;
 * red-team, PR #330).
 */
const FOOTPRINT_MM = 12;

/**
 * The near plane (mm) of a camera `dist` from its target, everything drawn lying within `r` of that
 * target: at the scene's edge, and inside the scene a fiftieth of the distance. A depth buffer's
 * step grows with 1 / near, and where two site surfaces overlap the upper one stands only 0.5 mm
 * higher (`outdoor-overlap-lift`): a fixed 10 mm let the lower one through (card RM9.419).
 *
 * That is what the depth buffer can tell apart, and it holds up to a size. The worst distance is about `r`,
 * where a 24-bit buffer parts the two by some 169,500 / `dist` steps: 5.3 at 32 m, 2 at 85 m, 1 at 170 m. The
 * rasteriser moves them by more, so the surfaces are pushed apart as well (`ground-depth.ts`, card RM9.437).
 * Only front faces are drawn, so a wall whose face lies nearer the eye than the plane is left out.
 */
export const nearPlane = (dist: number, r: number): number => Math.max(10, dist / 50, dist - r);

/**
 * The near plane (mm) at eye level, inside the walker's body (`walk.ts`), so no wall is cut. The
 * lower the eye, the further apart in depth two level surfaces are: 0.5 mm is 2 steps of a 24-bit
 * buffer or more within about 65 m of an eye 1.6 m above them. From upstairs, an eye at 4.6 m, it is 2
 * steps at 23 m and less than 1 beyond 46 m; what keeps a road 50 m away whole is `ground-depth.ts`.
 */
export const WALK_NEAR = 25;

/**
 * A plan that measures more than this corner to corner (mm) is a wide one (`spread`). Every example with site
 * surfaces is smaller, so its replay keeps its frames.
 */
const WIDE_SITE_MM = 60_000;

/**
 * Mount the replay `p` on `out`: sizes the canvas to `p.width`×`p.height` and draws nothing yet.
 * `strip`, an element the host lays over the canvas, receives the metrics strip (card G4) as DOM
 * text at every `seek`; it is never drawn into the canvas, so `frameHash` is the same with and
 * without it. `opts.interactive` adds the free camera (`handle.view`, card CR4); until someone
 * drags, scrolls, presses a key or calls `view`, every frame is the one it is without it.
 */
export function mountReplay(
  out: HTMLCanvasElement,
  p: ReplayPayload,
  strip?: HTMLElement,
  opts: MountOptions = {},
): ReplayHandle {
  const theme = THEMES[p.theme];
  const furniture = theme.colors.furniture as string;
  // The drawing size: the payload's, until a host resizes the canvas (`resize`).
  let W = p.width;
  let H = p.height;

  const gl = document.createElement("canvas");
  gl.width = W;
  gl.height = H;
  out.width = W;
  out.height = H;
  // Only the replay's pixel sampling needs CPU readback. Interactive blits and
  // recordings can stay on the graphics device where the browser supports it.
  const ctx = out.getContext("2d", { willReadFrequently: !opts.presentation }) as CanvasRenderingContext2D;

  const renderer = new WebGLRenderer({ canvas: gl, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  // Neutral tone mapping rolls a sunlit white off softly instead of clipping it to flat paper.
  renderer.toneMapping = NeutralToneMapping;
  const scene = new Scene();
  scene.background = new Color(theme.background);
  // Soft daylight, fixed in the world (the replay is a function of t alone): a pale sky over a
  // warm-grey ground, one key from high on the camera's left, a cool fill from the far side.
  scene.add(new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi));
  const key = new DirectionalLight(LIGHT.keyColour, LIGHT.key);
  key.position.set(...LIGHT.keyFrom);
  scene.add(key);
  const fill = new DirectionalLight(LIGHT.fillColour, LIGHT.fill);
  fill.position.set(...LIGHT.fillFrom);
  scene.add(fill);

  // Nodes in millimetres. Each node rises about its own base (its lowest point). A node of an
  // exploded storey (`lift`) comes down by it as the storeys settle (`stateAt`'s `settle`).
  const nodes = new Map<string, { g: Group; flat: number; base: number; lift: number }>();
  // Leave the jambs and trim in place while walking, with a clear view through the doorway.
  const doorPanels = new Set<string>();
  const solids: Mesh[] = [];
  const surfaces = new Set<Mesh>();
  const owned: Array<{ dispose: () => void }> = [];
  // The standing walls' and the columns' outlines, worked out across each storey (card RM8.1): a
  // line only where the surface turns, none on the seam between two flat pieces. `undefined` for
  // every other node, which keeps its own outline (`EdgesGeometry`). Their faces are drawn without
  // the inner ones where two prisms meet (`wallFaces`), which would leak along those seams. A line
  // where two nodes meet goes to the one raised last (`rank`, the build order).
  const rankOf = new Map(p.events.map((e) => [e.key, e.rank] as const));
  const { faces: wallFixes, lines: outlines } = wallOutline(
    p.nodes,
    p.nodes.map((n) => rankOf.get(n.key) ?? 0),
  );
  // The floors' and the site surfaces' sides where two meet are left out the same way: drawn, they
  // leak through the floor seen at a grazing angle along the seam `flatLines` no longer outlines.
  const flatFixes = wallFaces(p.nodes, takesFlatLines);
  const faces = wallFixes.map((f, i) => f ?? flatFixes[i]);
  /**
   * The nodes whose faces meet another node's (`FaceFix`): until every node of its `group` stands
   * at full height its own faces there are drawn (`alone`, a closed solid by itself, as the replay
   * raises each node on its own), then the finished storey's (`joined`, the faces they share left
   * out). `draw` shows one of the two, for a whole group at once.
   */
  const patched: Array<{ key: string; group: number; alone?: Mesh; joined?: Mesh }> = [];
  // The floors' and the site surfaces' outlines (`flatLines`): no line on the seam where two of one
  // finish meet at one height (an `open between`); each seam is drawn by its node until the
  // partners it meets all stand at full height (`seams`).
  const flats = flatLines(p.nodes);
  const seams: Array<{ lines: LineSegments; partners: number[] }> = [];
  const leafCounts = new Map(
    opts.presentation?.mesh.nodes.flatMap((n) => {
      const runs = leafRuns(n);
      return runs ? [[n.key, runs] as const] : [];
    }),
  );
  // The site surfaces and slabs others lie over (card RM9.437), and the materials `spread` pushes back.
  const stack = stackLevels(p.nodes, rankOf);
  const stacked: Array<{ mat: MeshLambertMaterial; base: DepthOffset; level: number }> = [];
  for (const [ni, node] of p.nodes.entries()) {
    if (node.kind === "door" && (!node.part || node.part === "frame" || node.part === "glass"))
      doorPanels.add(node.key);
    const outline = outlines[ni];
    const flat = flats[ni];
    const fix = faces[ni];
    const parts = faceParts(node, fix);
    const n = { ...node, positions: parts.positions as number[], indices: parts.base };
    let base = Infinity;
    let topY = -Infinity;
    for (let i = 1; i < n.positions.length; i += 3) {
      base = Math.min(base, (n.positions[i] as number) / 1000);
      topY = Math.max(topY, (n.positions[i] as number) / 1000);
    }
    // A part's own colour where the theme has one (a window's frame, glass, reveal, sill and board, a
    // ghost wall, a cased opening's trim, a stair's rail), else its kind's (a door's lining and
    // casing are its oak, a stair's stringers its treads' wood: card RM8.6).
    const key = n.part ? `${n.kind}:${n.part}` : n.kind;
    const g = new Group();
    g.name = n.key;
    g.position.y = base + (n.lift ?? 0);
    /** A face run with its own material. Glass is translucent and edgeless. */
    const add = (indices: number[], colour: string, glass: boolean, opacity: number, edged = true) => {
      const geo = replayGeometry(n.positions, indices, base);
      // A demolished wall (B3a) is a ghost: translucent, writing no depth, never read as structure.
      const ghost = key === "wall:demolish";
      const flatLaid = n.kind === "floor" || n.kind === "slab";
      const mat = new MeshLambertMaterial({
        color: new Color(colour),
        transparent: glass || ghost,
        opacity: glass ? opacity : ghost ? 0.3 : 1,
        depthWrite: !ghost,
        // Every face is pushed back a little, so the outline drawn on it wins the depth test
        // cleanly instead of stippling into a dashed line. The floor finish sits a few millimetres
        // under every footprint: pushed back further, so a flat footprint never fights it in
        // perspective.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        // A site surface (card RM8.3) lies in the plane of the slab's top and the ground's: pushed
        // back further still, so the slab wins where a lawn runs under the building, and the ground
        // (`GROUND_PLANE`) further than both. One that others lie over goes back further (`spread`).
        polygonOffsetUnits: n.kind === "outdoor" ? OUTDOOR_DEPTH.units : flatLaid ? SLAB_DEPTH.units : 1,
      });
      const level = stack.get(ni);
      if (level) {
        // `motionBatches` draws many with one material: only those pushed back alike.
        mat.userData.stackLevel = level;
        stacked.push({ mat, base: n.kind === "slab" ? SLAB_DEPTH : OUTDOOR_DEPTH, level });
      }
      owned.push(geo, mat);
      const mesh = new Mesh(geo, mat);
      if (opts.interactive) {
        solids.push(mesh);
        if (n.kind === "floor" || n.kind === "slab") surfaces.add(mesh);
      }
      g.add(mesh);
      if (n.kind !== "slab" && !glass && edged) {
        const edges = new EdgesGeometry(geo, 30);
        const line = new LineBasicMaterial({ color: new Color(theme.edge) });
        owned.push(edges, line);
        g.add(new LineSegments(edges, line));
      }
      return mesh;
    };
    // The same shade for the site surface and any sides redrawn as its neighbours rise.
    const site = replaySiteColour(n, p.theme);
    const runs = leafCounts.get(n.key);
    if (runs) {
      // The leaves of a pair, or a lifting panel's sections, share one element id but move each on their own.
      let from = 0;
      for (const [leaf, count] of runs.entries()) {
        const start = g.children.length;
        add(n.indices.slice(from, from + count), theme.colors.door ?? furniture, false, 1);
        for (const part of g.children.slice(start)) part.userData.leaf = leaf;
        from += count;
      }
    } else if (n.groups) {
      // A T0 piece (visual-assets V1): one mesh per material slot, coloured from the one palette
      // the GLB writer reads too; `body` keeps the kind's own colour.
      let at = 0;
      for (const { slot, count } of n.groups) {
        const run = n.indices.slice(at, at + count);
        at += count;
        if (slot === "body") add(run, theme.colors[key] ?? theme.colors[n.kind] ?? furniture, false, 1);
        else {
          const { alpha } = PALETTE[slot];
          add(run, slotColour(slot, p.theme, furniture), alpha < 1, alpha);
        }
      }
    } else if (site) {
      // A fence is edgeless: outlined, a picket fence's dozens of pickets a metre read as one dark
      // smudge at the preview's scale (rendered); its faces' shading tells its pieces apart.
      add(n.indices, site, false, 1, n.kind !== "fence" && flat === undefined);
    } else if (n.finish) {
      // A floor in its finish (visual-assets V9): timber, tile or the neutral one.
      add(n.indices, finishColour(n.finish, p.theme, THEMES.dark.colors.floor as string), false, 1, flat === undefined);
    } else if (key === "wall") {
      // A standing wall: its faces at full height (its cut top, the triangles whose three corners
      // all lie there) drawn apart in the cap colour. Both are edgeless: the wall's outline is
      // `outlines`' (it rims the cap too).
      // The same division as `topY`'s, so the comparison is exact.
      const atTop = (v: number) => (n.positions[v * 3 + 1] as number) / 1000 === topY;
      // Under a declared roof (card RM9.77) the cut top slopes, and may lie at several heights.
      const slopes = slopedTop(n);
      // The part of it under the slab above is cut lower (card RM9.206).
      const step = steppedTop(n);
      const cap: number[] = [];
      const body: number[] = [];
      for (let i = 0; i < n.indices.length; i += 3) {
        const tri = n.indices.slice(i, i + 3);
        pushAll(tri.every(atTop) || slopes?.(tri) || step?.(tri) ? cap : body, tri);
      }
      add(body, theme.colors.wall ?? furniture, false, 1, outline === undefined);
      if (cap.length) add(cap, theme.cap, false, 1, false);
    } else {
      // A column uses the shared storey outline.
      // A window's pane and a glazed door's lites (card SR0b).
      const glass = GLASS_KEYS.has(key as KindMaterial);
      add(
        n.indices,
        theme.colors[key] ?? theme.colors[n.kind] ?? furniture,
        glass,
        glass ? KIND_PALETTE["window:glass"].alpha : 1,
        outline === undefined && flat === undefined,
      );
    }
    if (fix && fix.group >= 0) {
      // A wall's, a column's, a floor's or a site surface's faces where it meets another node
      // (vertical, so never its cap), edgeless like its body; `draw` shows one of the two.
      const colour = n.finish
        ? finishColour(n.finish, p.theme, THEMES.dark.colors.floor as string)
        : (site ?? theme.colors[key] ?? theme.colors[n.kind] ?? furniture);
      patched.push({
        key: n.key,
        ...(parts.alone.length > 0 ? { alone: add(parts.alone, colour, false, 1, false) } : {}),
        ...(parts.joined.length > 0 ? { joined: add(parts.joined, colour, false, 1, false) } : {}),
        group: fix.group,
      });
    }
    if (outline && outline.length > 0) {
      // In the node's own frame, as its faces are: the same divisions, the same base.
      const at = new Float32Array(outline.length);
      for (let i = 0; i < outline.length; i += 3) {
        at[i] = (outline[i] as number) / 1000;
        at[i + 1] = (outline[i + 1] as number) / 1000 - base;
        at[i + 2] = (outline[i + 2] as number) / 1000;
      }
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(at, 3));
      const line = new LineBasicMaterial({ color: new Color(theme.edge) });
      owned.push(geo, line);
      g.add(new LineSegments(geo, line));
    }
    if (flat) {
      // In the node's own frame, as its faces are.
      const lines = (positions: readonly number[]) => {
        const at = new Float32Array(positions.length);
        for (let i = 0; i < positions.length; i += 3) {
          at[i] = (positions[i] as number) / 1000;
          at[i + 1] = (positions[i + 1] as number) / 1000 - base;
          at[i + 2] = (positions[i + 2] as number) / 1000;
        }
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(at, 3));
        const line = new LineBasicMaterial({ color: new Color(theme.edge) });
        owned.push(geo, line);
        const segs = new LineSegments(geo, line);
        g.add(segs);
        return segs;
      };
      if (flat.own.length > 0) lines(flat.own);
      for (const s of flat.shared) seams.push({ lines: lines(s.positions), partners: s.partners });
    }
    g.visible = false;
    scene.add(g);
    nodes.set(n.key, { g, flat: Math.min(1, FOOTPRINT_MM / Math.max(1e-6, topY - base)), base, lift: n.lift ?? 0 });
  }

  // The roofs (card RM9.77): drawn only while shown, never read by a camera's framing.
  const roofs: Array<{ key: string; g: Group; base: number; lift: number }> = [];
  for (const n of p.roofs ?? []) {
    let base = Infinity;
    for (let i = 1; i < n.positions.length; i += 3) base = Math.min(base, (n.positions[i] as number) / 1000);
    const geo = replayGeometry(n.positions, n.indices, base);
    const mat = new MeshLambertMaterial({
      color: new Color(theme.colors.roof ?? furniture),
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const edges = new EdgesGeometry(geo, 30);
    const line = new LineBasicMaterial({ color: new Color(theme.edge) });
    owned.push(geo, mat, edges, line);
    const g = new Group();
    g.name = n.key;
    const solid = new Mesh(geo, mat);
    if (opts.interactive) solids.push(solid);
    g.add(solid, new LineSegments(edges, line));
    g.visible = false;
    scene.add(g);
    roofs.push({ key: n.key, g, base, lift: n.lift ?? 0 });
  }

  // The first frame frames the core drawing's viewBox exactly, letterboxed as the image is.
  const [vx, vy, vw, vh] = p.viewBox;
  let aspect = W / H;
  let { cx, cz, ow, oh } = drawingFrame(p.viewBox, aspect);
  // Everything drawn, ghosts included (exploded storeys too): the cameras' clip range. The fitted
  // cameras (`cameraStops`) frame the standing building only.
  const box = boxOfNodes(p.nodes, { ghosts: true });
  const lo = new Vector3(...box.lo);
  const hi = new Vector3(...box.hi);
  const top = hi.y + 1000;

  // The ground plane (card RM8.3, `GROUND_PLANE`): a backdrop the viewer draws, not an element of the
  // building and not in the Mesh3D or the GLB. One upward quad at the lowest storey's floor level, or at
  // the ground the plan declares,
  // reaching the margin past everything drawn; pushed back behind every face lying in its plane (the
  // slab's top, a lawn's), edgeless. It fades in as the core's drawing fades out
  // (`ReplayState.ground`): translucent while it does, so it is drawn with the translucent faces,
  // first among them (`renderOrder`), and it blends to exactly its own colour once opaque.
  let ground: Mesh | undefined;
  let groundMat: MeshLambertMaterial | undefined;
  if (p.ground) {
    const y = p.ground.y / 1000;
    const m = GROUND_PLANE.marginMm;
    const [x0, z0, x1, z1] = [lo.x - m, lo.z - m, hi.x + m, hi.z + m];
    const geo = new BufferGeometry();
    // Open over what a declared ground has below it (card RM9.427), else the one quad.
    const at = p.ground.area?.positions.map((v) => v / 1000) ?? [x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0];
    geo.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    geo.setAttribute("normal", new BufferAttribute(new Float32Array(at.map((_, k) => (k % 3 === 1 ? 1 : 0))), 3));
    geo.setIndex(p.ground.area?.indices ?? [0, 1, 2, 0, 2, 3]);
    const mat = new MeshLambertMaterial({
      color: new Color(p.theme === "light" ? GROUND_PLANE.light : GROUND_PLANE.dark),
      transparent: true,
      opacity: 0,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: GROUND_DEPTH.factor,
      polygonOffsetUnits: GROUND_DEPTH.units,
    });
    if (stack.size > 0) stacked.push({ mat, base: GROUND_DEPTH, level: maxOf([...stack.values()]) });
    owned.push(geo, mat);
    ground = new Mesh(geo, mat);
    groundMat = mat;
    ground.renderOrder = -1;
    ground.visible = false;
    scene.add(ground);
  }

  const ortho = new OrthographicCamera(-ow / 2, ow / 2, oh / 2, -oh / 2, 1, top + 100000);
  ortho.up.set(0, 0, -1);
  ortho.position.set(cx, top + 50000, cz);
  ortho.lookAt(cx, 0, cz);

  const persp = new PerspectiveCamera(START_FOV, aspect, 10, 1e9);
  // One framing per camera stop (`cameraStops`): the lower floor fills the frame before the floor
  // above rises over it; the last stop is the whole building.
  const fitsAt = (a: number) =>
    cameraStops(p.nodes, p.events, { elevation: p.elevation, azimuth: END_AZIMUTH, fov: END_FOV, aspect: a });
  let fits = fitsAt(aspect);
  const size = hi.clone().sub(lo);
  const mid = lo.clone().add(hi).multiplyScalar(0.5);
  // Every point of the building lies within this of any target the camera aims at (the target moves
  // from the drawing's centre to the stops' targets). `radius` is the rise's (the stops' targets);
  // `endRadius` adds the settle's (several storeys: the assembled building's fit, the last), so a
  // frame before the settle keeps the very clip range it had before the settle existed.
  const radiusOver = (cams: readonly { target: Vec3 }[]): number => {
    const reach = maxOf(cams.map((f) => mid.distanceTo(new Vector3(...f.target))));
    return Math.max(size.length() * 0.75 + reach + Math.hypot(mid.x - (vx + vw / 2), mid.z - (vy + vh / 2)), 1000);
  };
  let radius = radiusOver(fits.slice(0, stopCount(p.events)));
  let endRadius = radiusOver(fits);
  const rad = (d: number) => (d * Math.PI) / 180;

  const img = new Image();
  const ready = new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
  });
  img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(p.svg)))}`;

  let disposed = false;
  /** The WebGL context is lost (`MountOptions.onContextLost`): nothing draws until it is back. */
  let lost = false;
  /** A `resize` asked for while the context was lost, taken on its return (`found`). */
  let resizeLater: [number, number] | undefined;
  /**
   * No frame can be drawn: the context is lost. The browser says so at once and sends the event
   * later, so both are asked: a frame asked for in between would blit an empty buffer.
   */
  const away = (): boolean => lost || renderer.getContext().isContextLost();

  let frameView = { cx, cz, oh, elevation: p.elevation };
  // Each node's storey, 0-based from the lowest (the combined view's events carry it; one storey: 0).
  const storeyOf = new Map(p.events.map((e) => [e.key, e.storey ?? 0] as const));
  const storeys = Math.max(1, maxOf(p.events.filter((e) => !e.hidden).map((e) => (e.storey ?? 0) + 1)));
  /** Storeys 1…shown are drawn; all of them unless the viewer hid some (`view.showStoreys`). */
  let shown = storeys;
  /** Whether the roofs are shown: off, unless the payload starts with them on or the viewer does. */
  const roofAtStart = roofs.length > 0 && p.roofShown === true;
  let roofOn = roofAtStart;
  /** The walls and columns of each storey: its roof is drawn once they all stand at full height. */
  const bearers = new Map<number, string[]>();
  if (roofs.length > 0)
    for (const n of p.nodes) {
      if ((n.kind !== "wall" || n.part !== undefined) && n.kind !== "column") continue;
      const k = storeyOf.get(n.key) ?? 0;
      bearers.set(k, [...(bearers.get(k) ?? []), n.key]);
    }
  /** Who holds the camera; "replay" unless the viewer took it (`view`). */
  let holder: Exclude<CameraHolder, "walk"> | WalkPose = "replay";
  /** A restored camera can precede its first draw. Only reuse geometry prepared for walking. */
  let walkReady = false;
  /** The replay time last drawn. */
  let tNow = 0;
  /** Whether any frame has been drawn yet (a `resize` before the first one draws nothing). */
  let drawn = false;
  const halfDiagonal = size.length() / 2;
  // How much further than the building the roofs reach from its centre: the clip range widens by it
  // while they are shown, and only then.
  const roofReach = ((): number => {
    if (roofs.length === 0) return 0;
    const b = boxOfNodes(p.roofs ?? []);
    return (
      Math.max(0, new Vector3(...b.lo).distanceTo(mid), new Vector3(...b.hi).distanceTo(mid), halfDiagonal) -
      halfDiagonal
    );
  })();
  /**
   * The clip radius round a target the replay never aims at (a preset, the user's orbit): every
   * point drawn lies within half the box's diagonal of its centre. The replay's own `radius` when
   * that is wider, as it is for the end camera's target (`reach` covers it), so a preset that is the
   * end camera draws the end frame's own near and far planes.
   */
  const reachFrom = (target: Vector3): number =>
    Math.max(endRadius, mid.distanceTo(target) + halfDiagonal) + (roofOn ? roofReach : 0);

  /** The ground plane's corners. It reaches past everything drawn, and a written `ground` may lie far below. */
  const groundCorners = ((): Vector3[] => {
    if (!ground) return [];
    ground.geometry.computeBoundingBox();
    const { min, max } = ground.geometry.boundingBox!;
    return [min.x, max.x].flatMap((x) => [min.z, max.z].map((z) => new Vector3(x, min.y, z)));
  })();
  /** The far plane of a camera the user holds: `far`, or as far as the ground plane goes, so none of it is cut off. */
  const pastGround = (far: number): number =>
    groundCorners.reduce((d, corner) => Math.max(d, persp.position.distanceTo(corner)), far);

  /** Aim the perspective camera from `f`, its near and far planes `r` either side of the target. */
  function place(f: FrameCamera, r: number): void {
    const { fov, dist, elevation, azimuth } = f;
    const target = new Vector3(...f.target);
    const el = rad(elevation);
    persp.fov = fov;
    // Near and far hug the scene, so depth precision is spent where the building is.
    persp.near = nearPlane(dist, r);
    persp.far = dist + r;
    persp.updateProjectionMatrix();
    persp.up.set(0, 0, -1);
    if (el < rad(89.99)) persp.up.set(0, 1, 0);
    persp.position.set(...cameraPosition([target.x, target.y, target.z], dist, { elevation, azimuth }));
    persp.lookAt(target);
  }

  // The presets (`presetCamera`), each a pure function of the scene, worked out when first asked for.
  // They frame the building as the end frame shows it: the storeys settled (`ViewScene.box`).
  let viewScene: ViewScene = {
    events: p.events,
    fits,
    frame: frameView,
    box: boxOfNodes(p.nodes, { settle: 1 }),
    aspect,
  };
  const presets = new Map<PresetName, FrameCamera>();
  const presetOf = (name: PresetName): FrameCamera => {
    const known = presets.get(name);
    if (known) return known;
    const f = presetCamera(name, viewScene);
    presets.set(name, f);
    return f;
  };

  /** The orbit controls, when interactive; the user's camera while `holder` is "free". */
  let controls: OrbitControls | undefined;
  /** Stop the orbit's motion (its damping), so a camera set from outside holds still. */
  let halt = (): void => {};
  /** Take the free camera's listeners off the canvas. */
  let unhook = (): void => {};
  /** After a replay frame: re-aim an orbit whose press is down but has not moved yet. */
  let primeAgain = (): void => {};
  /** Who hears that the holder or the storeys shown changed (`view.onChange`: the toolbar). */
  const listeners = new Set<() => void>();
  const notify = (): void => {
    if (controls) controls.enabled = typeof holder !== "object";
    for (const fn of listeners) fn();
  };

  /**
   * The generated posters' and videos' supersampling (`ReplayPayload.supersample`, card RM8.2): `k`
   * × `k` samples per pixel. 1 (every live 3D preview) takes one sample, as before.
   */
  const samples = Math.max(1, Math.min(4, Math.floor(p.supersample ?? 1)));
  /**
   * Draw the scene from `cam` supersampled: `samples` × `samples` renders, each shifted by a fraction
   * of a pixel on a regular grid (`setViewOffset`), and each pixel the rounded mean of its samples,
   * in integers. The samples are those of a render at `samples` times the size box-filtered back,
   * but every render draws its outlines one pixel wide, so they keep their weight (WebGL draws no
   * wider line: SwiftShader takes no `linewidth` but 1).
   */
  function supersampled(cam: OrthographicCamera | PerspectiveCamera): void {
    const n = samples * samples;
    const sum = new Uint32Array(W * H * 4);
    ctx.globalAlpha = 1;
    for (let j = 0; j < samples; j++) {
      for (let i = 0; i < samples; i++) {
        cam.setViewOffset(W, H, (i + 0.5) / samples - 0.5, (j + 0.5) / samples - 0.5, W, H);
        renderer.render(scene, cam);
        ctx.drawImage(gl, 0, 0);
        const d = ctx.getImageData(0, 0, W, H).data;
        for (let q = 0; q < d.length; q++) sum[q] = (sum[q] as number) + (d[q] as number);
      }
    }
    cam.clearViewOffset();
    const mean = ctx.createImageData(W, H);
    for (let q = 0; q < sum.length; q++) mean.data[q] = Math.floor(((sum[q] as number) + (n >> 1)) / n);
    ctx.putImageData(mean, 0, 0);
  }

  /**
   * Whether the stacked site surfaces are drawn apart in depth (`ground-depth.ts`): wherever the user can take
   * the camera, and on a site past `WIDE_SITE_MM` in the replay's own frames and the presets too. A smaller
   * plan's replay keeps its frames pixel for pixel.
   */
  let apart = false;
  function spread(): void {
    const on = holder === "free" || typeof holder === "object" || size.length() > WIDE_SITE_MM;
    if (on === apart) return;
    apart = on;
    for (const { mat, base, level } of stacked) {
      const { factor, units } = pushedBack(base, on ? level : 0);
      mat.polygonOffsetFactor = factor;
      mat.polygonOffsetUnits = units;
    }
  }

  function paint(cam: OrthographicCamera | PerspectiveCamera): void {
    // Without a context three.js renders nothing, and the blit below would be of an empty buffer.
    if (away()) return;
    spread();
    if (samples === 1) {
      if (opts.renderScale) {
        const scale = holder === "free" || typeof holder === "object" ? opts.renderScale() : 1;
        const w = Math.max(1, Math.round(W * scale));
        const h = Math.max(1, Math.round(H * scale));
        if (gl.width !== w || gl.height !== h) renderer.setSize(w, h, false);
      }
      if (studio)
        studio.paint(
          cam,
          typeof holder === "object" ? holder : undefined,
          gl.width < W || gl.height < H,
          shown === storeys,
        );
      else renderer.render(scene, cam);
      ctx.globalAlpha = 1;
      if (gl.width === W && gl.height === H) ctx.drawImage(gl, 0, 0);
      else ctx.drawImage(gl, 0, 0, W, H);
    } else supersampled(cam);
    opts.inspection?.onFrame();
  }

  function look({ position, yaw, pitch, fov }: WalkPose): void {
    persp.position.set(...position);
    persp.up.set(0, 1, 0);
    persp.rotation.set(pitch, -yaw, 0, "YXZ");
    persp.fov = fov ?? Math.min(85, Math.max(50, 90 - 14 * aspect));
    persp.near = WALK_NEAR;
    persp.far = pastGround(reachFrom(persp.position));
    persp.updateProjectionMatrix();
    paint(persp);
  }

  /** Draw replay time `t` from whoever holds the camera. */
  function draw(t: number): void {
    if (away()) {
      // Remembered, and drawn when the context is back (`found`).
      tNow = typeof holder === "object" ? 1 : t;
      drawn = true;
      return;
    }
    walkReady = typeof holder === "object";
    if (walkReady) t = 1;
    tNow = t;
    drawn = true;
    if (strip && p.facts) paintStrip(strip, stripAt(p.facts, p.events, Math.min(1, Math.max(0, t))));
    const s = stateAt(p.events, t);
    if (ground && groundMat) {
      ground.visible = s.ground > 0;
      groundMat.opacity = s.ground;
    }
    for (const [key, { g, flat, base, lift }] of nodes) {
      const st = s.nodes.get(key);
      const visible = g.visible;
      g.visible =
        st?.visible === true &&
        !inspector?.hidden(key) &&
        (storeyOf.get(key) ?? 0) < shown &&
        !(!studio && typeof holder === "object" && doorPanels.has(key));
      if (visible !== g.visible || tNow !== 1 || g.scale.y !== 1) studio?.invalidate();
      g.scale.y = Math.max(flat, st?.rise ?? 0);
      if (lift !== 0) g.position.y = base + settledLift(lift, s.settle);
    }
    for (const { key, g, base, lift } of roofs) {
      const k = storeyOf.get(key) ?? 0;
      const before = g.visible;
      // The inspection layer supplies its own selectable roof and section caps.
      g.visible =
        !inspector?.active &&
        roofOn &&
        k < shown &&
        (bearers.get(k) ?? []).every((b) => (s.nodes.get(b)?.visible && s.nodes.get(b)?.rise) === 1);
      if (before !== g.visible) studio?.invalidate();
      g.position.y = base + settledLift(lift, s.settle);
    }
    // Nodes leave out the faces they share only while their whole group stands at full height
    // (`patched`).
    const together = joinedGroups(faces, (i) => {
      const key = p.nodes[i]?.key ?? "";
      return nodes.get(key)?.g.visible === true && (s.nodes.get(key)?.rise ?? 0) >= 1;
    });
    for (const { group, alone, joined } of patched) {
      const t = together.has(group);
      if (alone) alone.visible = !t;
      if (joined) joined.visible = t;
    }
    for (const { lines, partners } of seams)
      lines.visible = seamShown(partners, (j) => {
        const key = p.nodes[j]?.key ?? "";
        return nodes.get(key)?.g.visible === true && (s.nodes.get(key)?.rise ?? 0) >= 1;
      });
    if (typeof holder === "object") {
      look(holder);
      return;
    }
    let cam: OrthographicCamera | PerspectiveCamera = ortho;
    if (holder === "free" && controls) {
      // The orbit placed and aimed the camera; the clip range follows its target.
      const dist = persp.position.distanceTo(controls.target);
      const r = reachFrom(controls.target);
      persp.near = nearPlane(dist, r);
      persp.far = pastGround(dist + r);
      persp.updateProjectionMatrix();
      cam = persp;
    } else if (holder !== "replay" && holder !== "free") {
      const f = presetOf(holder);
      place(f, reachFrom(new Vector3(...f.target)));
      cam = persp;
    } else if (s.tilt > 0 || s.dolly > 0) {
      place(frameCamera(s, fits, frameView), (s.settle > 0 ? endRadius : radius) + (roofOn ? roofReach : 0));
      cam = persp;
    }
    paint(cam);
    // The core's drawing is laid over the replay's own camera only (it matches the top-down frame).
    if (holder === "replay" && s.svg > 0 && img.complete && img.naturalWidth > 0) {
      const k = Math.min(W / vw, H / vh);
      const dw = vw * k;
      const dh = vh * k;
      ctx.globalAlpha = s.svg;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
    }
  }

  /** The replay's own frame at `t`: a camera the viewer took goes back to the replay. */
  function seek(t: number): void {
    if (disposed) return;
    if (holder !== "replay") {
      halt();
      holder = "replay";
      notify();
    }
    draw(t);
    primeAgain();
  }

  async function frameHash(): Promise<string> {
    const data = ctx.getImageData(0, 0, W, H).data;
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  let focus: (box: Box) => void = () => {};
  const inspector =
    opts.interactive && opts.inspection
      ? inspectionLayer(
          opts.inspection.mesh,
          scene,
          renderer,
          persp,
          out,
          solids,
          () => {
            studio?.invalidate();
            if (!disposed) draw(1);
          },
          (box) => focus(box),
        )
      : undefined;
  const studio =
    opts.interactive && opts.presentation
      ? presentation(
          opts.presentation,
          renderer,
          scene,
          persp,
          key,
          fill,
          solids,
          nodes,
          p.nodes,
          mid,
          Math.max(1000, halfDiagonal * 1.03),
          ground,
          () => {
            if (!disposed) draw(tNow);
          },
          () => tNow === 1 && !inspector?.active,
          (state) => {
            if (state.camera === "walk") return;
            if (state.camera === "free") return state;
            const f = presetOf(state.camera === "replay" ? "iso" : state.camera);
            return {
              camera: "free",
              storeys: state.storeys,
              position: cameraPosition(f.target, f.dist, f),
              target: f.target,
              fov: f.fov,
            };
          },
        )
      : undefined;
  const view = opts.interactive ? interact() : undefined;

  /**
   * The free camera (card CR4): three.js's own `OrbitControls` on the canvas the host shows. Built
   * with damping off and changing nothing the replay's frames read: every replay frame sets the
   * camera's lens, planes, up, position and aim itself (`place`), so the controls' first `update()`
   * (in their constructor) is overwritten before anything is drawn.
   */
  function interact(): ViewControl {
    const c = new OrbitControls(persp, out);
    controls = c;
    c.enableDamping = false;
    // Pan across the ground, not the screen: the target keeps its height, so with the polar limit
    // the camera never drops below it.
    c.screenSpacePanning = false;
    c.minPolarAngle = rad(90 - ELEVATION_RANGE.max);
    c.maxPolarAngle = rad(90 - ELEVATION_RANGE.min);
    const bounds = targetBounds(box);
    c.cursor.set(...bounds.centre);
    const tabIndex0 = out.getAttribute("tabindex");
    out.tabIndex = 0;

    let loop = 0;
    let dragging = false;
    /** Set while `halt` flushes the orbit: its `change` must not draw. */
    let quiet = false;
    const reduced = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    // Damping eases the orbit out over the next animation frames (a frame count, never a clock).
    const settle = (): void => {
      loop = 0;
      if (disposed || holder !== "free") return;
      if (c.update() || dragging) loop = requestAnimationFrame(settle);
    };
    const kick = (): void => {
      if (c.enableDamping && !loop) loop = requestAnimationFrame(settle);
    };
    halt = () => {
      if (loop) cancelAnimationFrame(loop);
      loop = 0;
      dragging = false;
      if (!c.enableDamping) return;
      // An undamped update applies and clears what the damping still owes.
      quiet = true;
      c.enableDamping = false;
      c.update();
      quiet = false;
    };

    /**
     * Line the orbit up from `position` toward `target` through lens `fov`, turning about a pivot on
     * that line of sight no lower than the building (`pivotAbove`). Draws nothing and leaves the
     * holder: the frame on the canvas stays until the orbit actually moves.
     */
    const aim = (position: Vec3, target: Vec3, fov: number): void => {
      persp.fov = fov;
      persp.up.set(0, 1, 0);
      persp.position.set(...position);
      c.target.set(...pivotAbove(position, target, viewScene.box.lo[1]));
      persp.lookAt(c.target);
      const dist = persp.position.distanceTo(c.target);
      const lim = distanceLimits(fits, fov);
      c.minDistance = Math.min(lim.min, dist);
      c.maxDistance = Math.max(lim.max, dist);
      c.maxTargetRadius = Math.max(bounds.radius, c.target.distanceTo(c.cursor));
      c.enableDamping = !reduced();
    };
    /**
     * Line the orbit up with the frame showing: a preset as it is; a replay frame through the end
     * lens with its aim and framing (`takenLens`), so a take in the top-down phase turns a top view at
     * the end lens, not the near-orthographic 1.5° one.
     */
    const prime = (): void => {
      if (holder === "free" || typeof holder === "object") return;
      const f =
        holder === "replay" ? takenLens(frameCamera(stateAt(p.events, tNow), fits, frameView)) : presetOf(holder);
      aim(cameraPosition(f.target, f.dist, f), f.target, f.fov);
    };
    /** The view is the user's now: the host pauses (`onTake`) and the toolbar hears of it. */
    const own = (): void => {
      if (holder === "free") return;
      holder = "free";
      opts.onTake?.();
      notify();
      kick();
    };
    /** A press is down but nothing has moved yet: the replay's frames may still change under it. */
    let armed = false;
    primeAgain = () => {
      if (armed) prime();
    };

    // A press only lines the orbit up; the first real movement (`change`) takes the view, so a
    // plain click on the canvas changes nothing.
    c.addEventListener("start", () => {
      prime();
      armed = true;
      dragging = true;
    });
    c.addEventListener("end", () => {
      armed = false;
      dragging = false;
    });
    c.addEventListener("change", () => {
      if (quiet || disposed) return;
      armed = false;
      own();
      draw(tNow);
    });
    const turn = rad(KEY_TURN_DEG);
    // Arrow keys turn the view, + and − dolly (= and _ are the same keys unshifted and shifted).
    const keys = new Map<string, () => void>([
      ["ArrowLeft", () => c.rotateLeft(turn)],
      ["ArrowRight", () => c.rotateLeft(-turn)],
      ["ArrowUp", () => c.rotateUp(turn)],
      ["ArrowDown", () => c.rotateUp(-turn)],
      ["+", () => c.dollyIn(KEY_DOLLY)],
      ["=", () => c.dollyIn(KEY_DOLLY)],
      ["-", () => c.dollyOut(KEY_DOLLY)],
      ["_", () => c.dollyOut(KEY_DOLLY)],
    ]);
    const onKey = (e: KeyboardEvent): void => {
      const act = keys.get(e.key);
      if (!act || disposed || !c.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      // The move's own `change` takes the view (a key at a limit moves nothing and takes nothing).
      prime();
      act();
      kick();
    };
    out.addEventListener("keydown", onKey);
    // A host reuses its canvas for the next mount (the playground does): leave it as it was.
    unhook = () => {
      out.removeEventListener("keydown", onKey);
      c.dispose();
      if (tabIndex0 === null) out.removeAttribute("tabindex");
      else out.setAttribute("tabindex", tabIndex0);
      listeners.clear();
    };

    const clampStoreys = (k: number): number => Math.min(storeys, Math.max(1, Math.round(k)));
    const shownState = (): Shown => (shown === storeys ? "all" : shown);
    // Stay outside the building on preset changes by interpolating the orbit, not a
    // straight line between cameras on opposite sides. Replay frames remain deterministic.
    function orbit(): FrameCamera | undefined {
      if (!opts.transition || tNow !== 1 || typeof holder === "object") return;
      if (holder !== "free") return presetOf(holder === "replay" ? "iso" : holder);
      const v = persp.position.clone().sub(c.target);
      return {
        target: c.target.toArray() as Vec3,
        dist: v.length(),
        elevation: Math.atan2(v.y, Math.hypot(v.x, v.z)) / rad(1),
        azimuth: Math.atan2(v.x, v.z) / rad(1),
        fov: persp.fov,
      };
    }
    focus = (box) => {
      const flat = box.hi[1] - box.lo[1] < 100;
      const orbit = { aspect, elevation: flat ? 79 : 58, azimuth: 28, fov: 40 };
      const { target, dist } = fitEndCamera(box, orbit);
      changeCamera("free", { ...orbit, target, dist: Math.max(1400, dist * 1.32) });
    };
    function changeCamera(to: PresetName | "replay" | "free", focusView?: FrameCamera) {
      if (disposed) return;
      const from = orbit();
      halt();
      holder = to;
      if (to === "replay") {
        shown = storeys;
        roofOn = roofAtStart;
      } else opts.onTake?.();
      notify();
      const end = to === "free" ? focusView! : presetOf(to === "replay" ? "iso" : to);
      const finish = () => {
        if (to === "free") aim(cameraPosition(end.target, end.dist, end), end.target, end.fov);
        draw(tNow);
      };
      if (!from || !opts.transition) return finish();
      const delta = ((end.azimuth - from.azimuth + 540) % 360) - 180;
      opts.transition((k) => {
        if (disposed || holder !== to) return;
        if (k >= 1) return finish();
        const mix = (a: number, b: number) => a + (b - a) * k;
        const target = from.target.map((n, i) => mix(n, end.target[i]!)) as Vec3;
        place(
          {
            target,
            fov: mix(from.fov, end.fov),
            dist: mix(from.dist, end.dist),
            elevation: mix(from.elevation, end.elevation),
            azimuth: from.azimuth + delta * k,
          },
          reachFrom(new Vector3(...target)),
        );
        paint(persp);
      });
    }
    const ray = new Raycaster();
    return {
      floorAt(x, y) {
        if (disposed || tNow !== 1) return;
        aimRay(ray, persp, x, y);
        const hit = ray.intersectObjects(
          solids.filter((m) => m.visible && m.parent?.visible),
          false,
        )[0];
        // The first surface must itself be a floor. Never select through a wall or furnishing.
        if (hit?.face && hit.face.normal.y > 0.99 && surfaces.has(hit.object as Mesh))
          return hit.point.toArray() as Vec3;
      },
      project(position) {
        if (disposed || tNow !== 1) return;
        const v = new Vector3(...position).project(persp);
        if (v.z >= -1 && v.z <= 1) return [(v.x + 1) / 2, (1 - v.y) / 2];
      },
      walk: (pose) => {
        if (disposed) return;
        if (typeof holder !== "object") {
          halt();
          holder = pose;
          opts.onTake?.();
          notify();
        } else {
          holder = pose;
        }
        // When only the eye moved, the settled geometry, joined outlines and doors are unchanged.
        if (walkReady) look(pose);
        else draw(1);
      },
      at: (t) => {
        if (!disposed) draw(t);
      },
      // A preset takes the view as a drag does: the host pauses, or its next frame would hand the
      // camera straight back to the replay.
      preset: changeCamera,
      reset: () => changeCamera("replay"),
      storeys,
      showStoreys: (k) => {
        if (disposed) return;
        shown = clampStoreys(k);
        notify();
        draw(tNow);
      },
      roofs: roofs.length > 0,
      get roof() {
        return roofOn;
      },
      showRoof: (on) => {
        if (disposed || roofs.length === 0) return;
        roofOn = on;
        notify();
        draw(tNow);
      },
      onChange: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      // One undamped step, so each call lands on its frame at once; the orbit's own `change` takes
      // the view (the first step) and draws. Never under a press: the user's drag holds the view.
      spin: (degrees) => {
        if (disposed || !c.enabled || dragging || !Number.isFinite(degrees) || degrees === 0) return;
        prime();
        const damped = c.enableDamping;
        c.enableDamping = false;
        c.rotateLeft(rad(degrees));
        c.update();
        c.enableDamping = damped;
      },
      get shown() {
        return shown;
      },
      get camera() {
        return typeof holder === "object" ? "walk" : holder;
      },
      state: () =>
        typeof holder === "object"
          ? { camera: "walk", pose: holder, storeys: shownState(), roof: roofOn }
          : holder === "free"
            ? {
                camera: "free",
                position: persp.position.toArray() as Vec3,
                target: c.target.toArray() as Vec3,
                fov: persp.fov,
                storeys: shownState(),
                roof: roofOn,
              }
            : { camera: holder, storeys: shownState(), roof: roofOn },
      restore: (s) => {
        if (disposed) return;
        halt();
        shown = s.storeys === "all" ? storeys : clampStoreys(s.storeys);
        if (s.roof !== undefined) roofOn = s.roof && roofs.length > 0;
        if (s.camera === "free") aim(s.position, s.target, s.fov);
        walkReady = false;
        holder = s.camera === "walk" ? s.pose : s.camera;
        // A view the user held stays held: the host pauses, as for a drag or a preset.
        if (holder !== "replay") opts.onTake?.();
        notify();
      },
    };
  }

  /**
   * A new drawing size: every size-dependent value is worked out again exactly as the mount above
   * works it out, so a resized handle draws what a fresh mount at that size draws. A held view keeps
   * its camera (only its lens's aspect follows), the replay's and the presets' are re-framed.
   * Returns whether it drew a frame. Without a context the size waits (`resizeLater`).
   */
  function resize(width: number, height: number): boolean {
    if (disposed) return false;
    if (away()) {
      // Setting a canvas's size clears it, and no frame can be drawn to fill it: the frame showing
      // stays, at its size, and the last size asked for is taken when the context is back.
      resizeLater = [width, height];
      return false;
    }
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w === W && h === H) return false;
    W = w;
    H = h;
    gl.width = W;
    gl.height = H;
    out.width = W;
    out.height = H;
    renderer.setSize(W, H, false);
    aspect = W / H;
    ({ cx, cz, ow, oh } = drawingFrame(p.viewBox, aspect));
    ortho.left = -ow / 2;
    ortho.right = ow / 2;
    ortho.top = oh / 2;
    ortho.bottom = -oh / 2;
    ortho.position.set(cx, top + 50000, cz);
    ortho.lookAt(cx, 0, cz);
    ortho.updateProjectionMatrix();
    persp.aspect = aspect;
    persp.updateProjectionMatrix();
    fits = fitsAt(aspect);
    radius = radiusOver(fits.slice(0, stopCount(p.events)));
    endRadius = radiusOver(fits);
    frameView = { cx, cz, oh, elevation: p.elevation };
    viewScene = { ...viewScene, fits, frame: frameView, aspect };
    presets.clear();
    if (drawn) draw(tNow);
    return drawn;
  }

  // The context's loss and return (card RM9.14). three.js hears both first (its listeners were added
  // when the renderer was made): it keeps the loss from being final and, on the return, sets its own
  // state up again and uploads every buffer anew at the next render. Here the frame is held, then
  // drawn again.
  const gone = (): void => {
    if (disposed || lost) return;
    lost = true;
    halt();
    // three.js keeps, on every geometry and material it has drawn, a listener that frees that
    // context's buffers and programs. Fired now, while the lost context ignores the calls, they
    // free nothing and take themselves off; left on, they would run at `dispose` against the new
    // context, and the browser would log an error for each. The objects keep their data and are
    // uploaded again when next drawn. (Those the presentation and the inspection own keep theirs.)
    for (const o of owned) o.dispose();
    opts.onContextLost?.();
  };
  const found = (): void => {
    if (disposed || !lost) return;
    lost = false;
    // The shadow map went with the context.
    studio?.invalidate();
    walkReady = false;
    const later = resizeLater;
    resizeLater = undefined;
    // A new size draws the frame itself; without one, or with the size the canvas has, draw it here.
    if (!(later && resize(later[0], later[1])) && drawn) draw(tNow);
    opts.onContextRestored?.();
  };
  gl.addEventListener("webglcontextlost", gone);
  gl.addEventListener("webglcontextrestored", found);

  function dispose(): void {
    if (disposed) return;
    halt();
    disposed = true;
    gl.removeEventListener("webglcontextlost", gone);
    gl.removeEventListener("webglcontextrestored", found);
    unhook();
    for (const o of owned) o.dispose();
    studio?.dispose();
    inspector?.dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  }

  return {
    seek,
    frameHash,
    ready,
    dispose,
    resize: (width, height) => {
      resize(width, height);
    },
    get contextLost() {
      return lost;
    },
    presentation: studio?.control,
    inspection: inspector?.control,
    ...(view ? { view } : {}),
  };
}
