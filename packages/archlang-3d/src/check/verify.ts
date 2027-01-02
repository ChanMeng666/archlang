/**
 * The checks `archlang3d build` and `check` run (archlang-3d plan §8.1), each a named verdict:
 *
 * - V-SCH-01  the Scene3D passes its validator (the schema's verdicts, `scene3d/validate.ts`);
 * - V-GEO-02  every Mesh3D shell is closed, consistently wound and of positive volume;
 * - V-GLTF-01 Khronos glTF-Validator: 0 errors and 0 warnings (infos and hints are reported, not failed);
 * - V-GLTF-02 the GLB's nodes are the Mesh3D's nodes, one for one, named `<kind>:<id>[:<part>]`
 *   under `level:L<n>`, each `extras.archlang` naming its own key, kind, id and storey; the storeys stand
 *   where they were written, every node has its mesh and every primitive its material; and nothing in the
 *   file carries an absolute path or a time (plan §8.5 L7).
 *
 * For a GLB alone (`checkGlbFile`) V-GEO-02 reads the solids back from the file (`check/glb-file.ts`), and what only
 * the plan can answer is listed as not run.
 *
 * Node-only (it loads glTF-Validator, a Dart program compiled to JavaScript, on first use).
 */
import { type Mesh3D, nameOf, type Shell } from "../mesh/types.js";
import { validateScene3D } from "../scene3d/validate.js";
import { maxOf } from "../many.js";
import type { Scene3D } from "../scene3d/types.js";
import { type GlbNode, levelNodeName } from "../glb/write.js";
import {
  bareMeshes,
  fileFaults,
  type FileTree,
  fileTree,
  GLB_LIMITS,
  type GlbParts,
  glbParts,
  glbTooLarge,
  meshSolids,
  said,
  TooLarge,
} from "./glb-file.js";

export type CheckId = "V-SCH-01" | "V-GEO-02" | "V-GLTF-01" | "V-GLTF-02";

export interface CheckResult {
  id: CheckId;
  ok: boolean;
  /** What failed, one line each (at most 20, then a count). */
  failures: string[];
  /** Counts the check measured (shells, nodes, issues by severity). */
  facts?: Record<string, number | string>;
}

/** A check, or a part of one, that did not run on this input, and why. */
export interface NotRun {
  id: CheckId;
  what: string;
  reason: string;
}

const capped = (xs: string[]): string[] => (xs.length > 20 ? [...xs.slice(0, 20), `… and ${xs.length - 20} more`] : xs);

/** Directed edges not matched by exactly one reverse edge: 0 = closed and consistently wound. */
export function openEdges(s: Shell): number {
  const m = new Map<string, number>();
  for (let t = 0; t < s.indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const key = `${s.indices[t + k]}>${s.indices[t + ((k + 1) % 3)]}`;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const [e, n] of m) {
    const [a, b] = e.split(">");
    if (n !== 1 || m.get(`${b}>${a}`) !== 1) bad++;
  }
  return bad;
}

/** Signed volume (µm³) of a shell: positive when every face points out. */
export function signedVolume(s: Shell): number {
  const p = s.positions;
  let v = 0;
  for (let t = 0; t < s.indices.length; t += 3) {
    const [i, j, k] = [
      3 * (s.indices[t] as number),
      3 * (s.indices[t + 1] as number),
      3 * (s.indices[t + 2] as number),
    ];
    const [ax, ay, az] = [p[i] as number, p[i + 1] as number, p[i + 2] as number];
    const [bx, by, bz] = [p[j] as number, p[j + 1] as number, p[j + 2] as number];
    const [cx, cy, cz] = [p[k] as number, p[k + 1] as number, p[k + 2] as number];
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}

export function checkScene(scene: Scene3D): CheckResult {
  const issues = validateScene3D(scene);
  return { id: "V-SCH-01", ok: issues.length === 0, failures: capped(issues.map((i) => `${i.path}: ${i.message}`)) };
}

export function checkShells(mesh: Mesh3D): CheckResult {
  const bad: string[] = [];
  let shells = 0;
  for (const n of mesh.nodes) {
    n.shells.forEach((s, i) => {
      shells++;
      const open = openEdges(s);
      if (open !== 0) bad.push(`${n.key} shell ${i}: ${open} open edges`);
      else if (!(signedVolume(s) > 0)) bad.push(`${n.key} shell ${i}: volume not positive`);
    });
  }
  return { id: "V-GEO-02", ok: bad.length === 0, failures: capped(bad), facts: { shells } };
}

const NAME = /^[a-z]+:[^:/\s]+(:[^:/\s]+)?$/;
/** An absolute path (POSIX home or root dirs, a Windows drive or share, a file URL): never in an output (L7). */
const PATH_LEAK = /(?:^|["\s(])(?:\/(?:home|Users|tmp|var|root)\/|[A-Za-z]:[\\/]|file:\/\/|\\\\[^\\/\s]+\\[^\\\s])/;
/**
 * The same in the scene's name, which is the plan's own title: only what names a file or a folder. `Option A:/ sea
 * view`, `Typ C:/D:/E` and `Haus (/home/ office)` are titles; `D:/plan.arch`, `C:\plan` and `Haus (C:/Users/me)` hold
 * a path. After a drive's `/` one bare word is not enough (`A:/B`): a second, or a file's ending, is.
 */
const SEG = String.raw`[^\\/:*?"<>|\s][^\\/:*?"<>|]*`;
const TITLE_LEAK = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:file:\/\/|\/(?:home|Users|tmp|var|root)\/+[^\s/]|\\\\[^\\/\s]+\\+[^\\\s]|` +
    String.raw`[A-Za-z]:(?:\/*\\[\\/]*${SEG}|\/+${SEG}[\\/]+[^\s\\/]|\/+[^\\/:*?"<>|\s][^\\/:*?"<>|]{0,200}\.[A-Za-z]\w{0,9}(?!\w)))`,
  "u",
);
/** An ISO 8601 date, with or without its time: never in what the writer stamps (plan §3.7). */
const TIME_LEAK = /\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?/;

const PATH = "the GLB's JSON carries an absolute path (plan §8.5 L7)";
const TIME = "the GLB's asset fields carry a date or time (plan §8.5 L7)";

/**
 * Why a GLB's JSON chunk is not reproducible (plan §8.5 L7); empty when it is. A path is looked
 * for anywhere. In the scene's name, the plan's own title, it is looked for as `TITLE_LEAK` says; where the plan's
 * `title` is known the name must be that title, and then may be anything. A date or time only in `asset` (generator,
 * copyright, version, its extras: what the WRITER stamps), because the scene, node and `extras.archlang` text is the
 * plan's own, and a plan may well be called "Survey 2026-10-28T09:30".
 */
export function glbLeaks(json: string, title?: string): string[] {
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    // not JSON: the validator reports that; look at all of it
    return [...(PATH_LEAK.test(json) ? [PATH] : []), ...(TIME_LEAK.test(json) ? [TIME] : [])];
  }
  return leaksIn(root, title);
}

/** `glbLeaks` of a chunk already parsed. */
function leaksIn(root: unknown, title?: string): string[] {
  const out: string[] = [];
  const { asset, scenes } = (root ?? {}) as { asset?: unknown; scenes?: unknown };
  const named = new Set<unknown>(Array.isArray(scenes) ? scenes : []);
  let leak = false;
  // No recursion: a file's nesting is its author's.
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v === "string") leak ||= PATH_LEAK.test(v);
    else if (typeof v === "object" && v !== null) {
      for (const [k, x] of Object.entries(v)) {
        if (k === "name" && typeof x === "string" && named.has(v)) continue;
        leak ||= PATH_LEAK.test(k);
        stack.push(x);
      }
    }
  }
  if (leak) out.push(PATH);
  const names = [...named].map((s) => {
    const name = (s as { name?: unknown } | null)?.name;
    return typeof name === "string" ? name : "";
  });
  if (title === undefined) {
    if (names.some((name) => TITLE_LEAK.test(name)))
      out.push("the GLB's scene name, the plan's title, is or holds an absolute path (plan §8.5 L7)");
  } else if (names.some((name) => name !== title)) out.push("the GLB's scene name is not the plan's title");
  if (TIME_LEAK.test(JSON.stringify(asset ?? null))) out.push(TIME);
  return out;
}

/** V-GLTF-02 over nodes read back from a GLB; given `mesh`, its node set must equal the Mesh3D's. */
export function checkNaming(nodes: readonly GlbNode[], levels: readonly string[], mesh?: Mesh3D): CheckResult {
  const bad: string[] = [];
  // A level may be below ground (`level -1 "Keller"`): the writer names it `level:L-1`. Only the
  // writer's own spellings pass: no `L-0`, no leading zero.
  for (const lv of levels) {
    const level = Number(lv.slice("level:L".length));
    if (!Number.isInteger(level) || lv !== levelNodeName(level)) bad.push(`group "${said(lv)}" is not level:L<n>`);
  }
  const seen = new Set<string>();
  let float32LostFaces = 0;
  for (const n of nodes) {
    if (!NAME.test(n.name)) bad.push(`node "${said(n.name)}" is not <kind>:<id>[:<part>]`);
    if (seen.has(n.key)) bad.push(`node "${said(n.key)}" twice`);
    seen.add(n.key);
    const [kind, id, part] = n.name.split(":");
    const x = n.extras;
    // Keep residual precision losses visible in build/check --json, even without the source mesh.
    if (typeof x.float32LostFaces === "number" && Number.isSafeInteger(x.float32LostFaces) && x.float32LostFaces > 0)
      float32LostFaces += x.float32LostFaces;
    if (
      x.key !== n.key ||
      x.kind !== kind ||
      nameOf(typeof x.id === "string" ? x.id : "") !== id ||
      (x.part ?? undefined) !== part
    ) {
      bad.push(`node "${said(n.key)}": extras.archlang does not name it (key ${said(x.key)})`);
    }
  }
  if (mesh) {
    const want = new Set(mesh.nodes.map((n) => n.key));
    for (const k of want) if (!seen.has(k)) bad.push(`Mesh3D node "${k}" missing from the GLB`);
    for (const k of seen) if (!want.has(k)) bad.push(`GLB node "${said(k)}" is not a Mesh3D node`);
  }
  return {
    id: "V-GLTF-02",
    ok: bad.length === 0,
    failures: capped(bad),
    facts: { nodes: nodes.length, ...(float32LostFaces ? { float32LostFaces } : {}) },
  };
}

/** The JSON chunk of a GLB, as text. */
export function glbJson(glb: Uint8Array): string {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (glb.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB (no glTF magic)");
  const len = view.getUint32(12, true);
  return new TextDecoder().decode(glb.subarray(20, 20 + len));
}

interface ValidatorReport {
  validatorVersion?: string;
  issues: {
    numErrors: number;
    numWarnings: number;
    numInfos: number;
    numHints: number;
    truncated?: boolean;
    messages: Array<{ code: string; message: string; severity: number; pointer?: string }>;
  };
}

/** V-GLTF-01: Khronos glTF-Validator over the bytes; fails on any error or warning. */
export async function checkValidator(glb: Uint8Array, maxIssues = 0): Promise<CheckResult> {
  const v = (await import("gltf-validator")) as unknown as {
    validateBytes: (d: Uint8Array, o?: object) => Promise<ValidatorReport>;
    version: () => string;
  };
  // 0 = no cap: every issue is counted and listed; a truncated report is a failure regardless.
  // A file from outside gets a cap (`checkGlbFile`).
  const r = await v.validateBytes(glb, { maxIssues });
  const i = r.issues;
  const bad = i.messages
    .filter((m) => m.severity <= 1)
    .map(
      (m) =>
        `${m.severity === 0 ? "error" : "warning"} ${m.code}${m.pointer ? ` at ${said(m.pointer)}` : ""}: ${said(m.message, 400)}`,
    );
  if (i.truncated === true) bad.push(`more than ${maxIssues} issues; the rest was not read`);
  return {
    id: "V-GLTF-01",
    ok: i.numErrors === 0 && i.numWarnings === 0 && i.truncated !== true,
    failures: capped(bad),
    facts: {
      validator: v.version(),
      errors: i.numErrors,
      warnings: i.numWarnings,
      infos: i.numInfos,
      hints: i.numHints,
    },
  };
}

/**
 * V-GLTF-02's second half: what the file holds stands as the exporter writes it. Each storey's group is not moved,
 * turned or scaled and says its own number; each node under it says the same storey, has a mesh, and every primitive of
 * that mesh a material. The building's nodes share one origin (`placement`, `glb/write.ts`), so one moved alone shows.
 */
export function checkPlacing(tree: FileTree, parts: GlbParts): string[] {
  const bad = fileFaults(parts);
  if (tree.groups.length === 0) bad.push("the file has no storey");
  const moved = (name: string, by: readonly string[]): void => {
    if (by.length > 0) bad.push(`${name} carries ${by.map((x) => said(x)).join(", ")}, which can move or hide it`);
  };
  for (const g of tree.groups) {
    const name = `group "${said(g.name)}"`;
    moved(name, g.moves);
    if (g.moved) bad.push(`${name} is moved, turned or scaled`);
    if (g.mesh) bad.push(`${name} has a mesh of its own`);
    if (g.children === 0) bad.push(`${name} has no nodes`);
    if (g.extras.kind !== "level" || !levelIs(g.extras.level, g.name))
      bad.push(`${name}: extras.archlang says level ${said(g.extras.level)}`);
  }
  if (tree.loose > 0) bad.push(`${tree.loose} node${tree.loose === 1 ? "" : "s"} in no scene`);
  if (tree.twice > 0) bad.push(`${tree.twice} node${tree.twice === 1 ? "" : "s"} in the tree twice`);
  const bare = bareMeshes(parts);
  // Where most of the building stands; a piece of furniture has an origin of its own.
  const places = new Map<string, number>();
  const place = (n: FileTree["nodes"][number]): string => n.translation.slice(0, 3).join(",");
  const fixed = (n: FileTree["nodes"][number]): boolean => n.extras.kind !== "furniture";
  for (const n of tree.nodes) if (fixed(n)) places.set(place(n), (places.get(place(n)) ?? 0) + 1);
  const most = maxOf([...places.values()]);
  const home = [...places].find(([, c]) => c === most)?.[0];
  for (const n of tree.nodes) {
    const name = `node "${said(n.key)}"`;
    moved(name, n.moves);
    if (!n.direct) bad.push(`${name} is not directly under its storey`);
    if (!levelIs(n.extras.level, n.group)) bad.push(`${name}: extras.archlang says level ${said(n.extras.level)}`);
    if (n.turned) bad.push(`${name} is turned or scaled`);
    if (fixed(n) && place(n) !== home) bad.push(`${name} is moved from the rest of the building`);
    if (n.mesh === undefined) bad.push(`${name} has no mesh`);
    const b = n.mesh === undefined ? undefined : bare.get(n.mesh);
    if (b)
      bad.push(b.all === 0 ? `${name} has an empty mesh` : `${name}: ${b.bare} of ${b.all} parts have no material`);
  }
  return bad;
}

/**
 * For a file with no plan beside it: the openings whose wall is not in the file. A window with its sill piece or its
 * board shows that the wall under it was built (both lie on it, and an opening that overlaps another gets neither, so
 * nothing else opens the wall there). Any other opening can have taken its whole wall away, as a door as wide and as
 * high as its wall does, and the file cannot say which it was.
 */
function wallsGone(nodes: FileTree["nodes"]): { bad: string[]; notRun: NotRun[] } {
  const wall = (n: FileTree["nodes"][number], id: unknown): string => `${n.storey}/${typeof id === "string" ? id : ""}`;
  const walls = new Set(nodes.filter((n) => n.extras.kind === "wall").map((n) => wall(n, n.extras.id)));
  const gone = new Map<string, { first: FileTree["nodes"][number]; shown: boolean }>();
  for (const n of nodes) {
    if (typeof n.extras.host !== "string") continue;
    const key = wall(n, n.extras.host);
    if (walls.has(key)) continue;
    const shown = n.extras.kind === "window" && (n.extras.part === "sill" || n.extras.part === "board");
    const g = gone.get(key);
    if (!g) gone.set(key, { first: n, shown });
    else if (shown && !g.shown) gone.set(key, { first: n, shown });
  }
  const all = [...gone.values()];
  const bad = all
    .filter((g) => g.shown)
    .map((g) => `node "${said(g.first.key)}" stands on wall "${said(g.first.extras.host)}", which is not in the file`);
  const open = all.filter((g) => !g.shown);
  const one = open[0]?.first;
  return {
    bad,
    notRun: one
      ? [
          {
            id: "V-GLTF-02",
            what: `whether ${open.length} ${open.length === 1 ? "wall is" : "walls are"} missing: "${said(one.extras.host)}" of node "${said(one.key)}" ${open.length === 1 ? "is" : "and others are"} not in the file`,
            reason: "an opening as wide and as high as its wall leaves no wall, and no plan was given",
          },
        ]
      : [],
  };
}

const levelIs = (level: unknown, group: string): boolean =>
  typeof level === "number" && Number.isInteger(level) && levelNodeName(level) === group;

/** V-GEO-02 over the solids read back from a GLB: every node's closed, facing out and of positive volume. */
export function checkSolids(tree: FileTree, parts: GlbParts): { check: CheckResult; notRun: NotRun[] } {
  const solids = meshSolids(parts);
  const bad: string[] = [];
  const skipped = new Map<string, { first: string; nodes: number }>();
  let shells = 0;
  let flatShells = 0;
  for (const n of tree.nodes) {
    const m = n.mesh === undefined ? undefined : solids[n.mesh];
    if (!m) continue; // no mesh: V-GLTF-02 says so
    shells += m.closed;
    flatShells += m.flat;
    const name = said(n.key);
    if (m.skipped) {
      const s = skipped.get(m.skipped);
      if (s) s.nodes++;
      else skipped.set(m.skipped, { first: name, nodes: 1 });
    }
    if (m.fault) bad.push(`${name}: cannot be read as a solid (${m.fault})`);
    if (m.open > 0) bad.push(`${name}: ${m.open} open edges`);
    if (m.inward > 0) bad.push(`${name}: ${m.inward} of ${m.closed} shells inside out`);
    // The exporter counts the faces single precision flattened on the node (`float32LostFaces`).
    const excused = Number(n.extras.float32LostFaces) > 0;
    if (m.flat > 0 && !excused) bad.push(`${name}: ${m.flat} shells enclose no volume`);
    if (m.closed === 0 && !m.fault && !m.open && !m.skipped && (m.flat === 0 || excused))
      bad.push(`${name}: no closed shell`);
  }
  return {
    check: {
      id: "V-GEO-02",
      ok: bad.length === 0,
      failures: capped(bad),
      facts: { shells, ...(flatShells ? { flatShells } : {}) },
    },
    notRun: [...skipped].map(([why, s]) => ({
      id: "V-GEO-02" as const,
      what: `the shells of ${s.nodes === 1 ? "one node" : `${s.nodes} nodes, the first`} "${s.first}"`,
      reason: why,
    })),
  };
}

function checkNodes(tree: FileTree, parts: GlbParts, mesh?: Mesh3D, more: readonly string[] = []): CheckResult {
  const groups = tree.groups.map((g) => g.name);
  const naming = checkNaming(tree.nodes, groups, mesh);
  const rest = [...checkPlacing(tree, parts), ...more, ...leaksIn(parts.json, mesh?.name)];
  return { ...naming, ok: naming.ok && rest.length === 0, failures: [...naming.failures, ...capped(rest)] };
}

/** What a GLB alone cannot answer. */
const PLAN_ONLY: readonly NotRun[] = [
  { id: "V-SCH-01", what: "the Scene3D against its schema", reason: "a GLB carries no Scene3D" },
  {
    id: "V-GLTF-02",
    what: "the nodes and their places against the plan: a wall left out, or one whose corners were moved, is not seen",
    reason: "no plan was given; build the plan again and compare the two files",
  },
  {
    id: "V-GLTF-02",
    what: "where a piece of furniture stands: one moved by its node is not seen",
    reason: "each piece has a place of its own, and no plan was given",
  },
  {
    id: "V-GEO-02",
    what: "how many shells a node should have: one left out is not seen",
    reason: "the file does not say how many it was written with",
  },
  {
    id: "V-GEO-02",
    what: "the normals a viewer shades by: turned round, they are not seen",
    reason: "a face's side is read from the order of its corners",
  },
  {
    id: "V-GLTF-02",
    what: "which material a part has: a wrong one is not seen",
    reason: "only that it has one is read",
  },
];

export interface GlbReport {
  checks: CheckResult[];
  /** What was not looked at, so that a pass does not read as more than it is. */
  notRun: NotRun[];
}

const unread = (why: string | CheckResult, reason: string): GlbReport => ({
  checks: [typeof why === "string" ? { id: "V-GLTF-01", ok: false, failures: [why] } : why],
  notRun: [
    PLAN_ONLY[0] as NotRun,
    { id: "V-GEO-02", what: "the shells read back from the file", reason },
    { id: "V-GLTF-02", what: "the names, storeys, meshes and materials of the nodes", reason },
  ],
});
const TOO_LARGE = "the file is too large";

/** The report on a GLB of more bytes than the checks read, or nothing: asked before the file is read, too. */
export const glbOversize = (bytes: number): GlbReport | undefined =>
  bytes > GLB_LIMITS.bytes
    ? unread(`the GLB is over ${GLB_LIMITS.bytes} bytes, the most the checks read`, TOO_LARGE)
    : undefined;

/**
 * Every check a GLB alone allows (`archlang3d check model.glb`), and what was not run. Never throws on the
 * bytes: a file that cannot be read, or is past `GLB_LIMITS`, fails V-GLTF-01.
 */
export async function checkGlbFile(glb: Uint8Array): Promise<GlbReport> {
  const oversize = glbOversize(glb.byteLength);
  if (oversize) return oversize;
  let valid: CheckResult;
  let parts: GlbParts;
  try {
    parts = glbParts(glb, GLB_LIMITS.json);
    const large = glbTooLarge(parts);
    if (large) return unread(large, TOO_LARGE);
    valid = await checkValidator(glb, 10_000);
  } catch (e) {
    return unread(said((e as Error).message, 400), e instanceof TooLarge ? TOO_LARGE : "the file cannot be read");
  }
  // Warnings alone fail the check, and the rest can still be read.
  if (valid.facts?.errors !== 0) return unread(valid, "the file is not valid glTF");
  try {
    const tree = fileTree(parts);
    const solids = checkSolids(tree, parts);
    const gone = wallsGone(tree.nodes);
    return {
      checks: [valid, checkNodes(tree, parts, undefined, gone.bad), solids.check],
      notRun: [...PLAN_ONLY, ...gone.notRun, ...solids.notRun],
    };
  } catch (e) {
    return unread(said((e as Error).message, 400), "the file cannot be read");
  }
}

/** The checks on a GLB: held to its Mesh3D when given (then V-GEO-02 is `checkShells`'), else the file's own. */
export async function checkGlb(glb: Uint8Array, mesh?: Mesh3D): Promise<CheckResult[]> {
  if (!mesh) return (await checkGlbFile(glb)).checks;
  const parts = glbParts(glb);
  return [await checkValidator(glb), checkNodes(fileTree(parts), parts, mesh)];
}
