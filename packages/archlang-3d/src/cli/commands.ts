/**
 * `archlang3d build | check | section | elevation | roof-plan | manifest | schema | doctor` (cards A4, DS13, DS23;
 * archlang-3d plan §7). Flags are
 * parsed from `manifest.ts`'s table, so a flag works exactly when the manifest lists it. Exit codes
 * as the core's (ADR 0015, plan §7.3): 0 ok · 1 IO, internal or environment · 2 the plan is refused
 * (`E3D_*`), a check failed (`E3D_VERIFY_FAILED`) or, under `build --strict`, the build has a
 * warning (`E3D_STRICT`); nothing is written then · 3 bad usage. With `--json` the result goes
 * to stdout and messages to stderr. No output echoes an absolute path the user did not type, and
 * none carries a time (plan §8.5 L7).
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import { writeArtifact } from "../artifact.js";
import { adaptPlan, type LocatedDiagnostic, planErrorsMessage } from "../adapter/adapt.js";
import {
  type CheckResult,
  checkGlb,
  checkGlbFile,
  checkScene,
  checkShells,
  type GlbReport,
  glbOversize,
  type NotRun,
} from "../check/verify.js";
import { GLB_LIMITS } from "../check/glb-file.js";
import { glbOmissions } from "../glb/notes.js";
import { writeGlb } from "../glb/write.js";
import { TERRAIN_PART } from "../materials.js";
import { buildMesh, DOOR_POSES, type DoorPose } from "../mesh/build.js";
import type { Mesh3D } from "../mesh/types.js";
import { worldForInput } from "../world.js";
import { loadChromium, PLAYWRIGHT_MISSING } from "../replay/chromium.js";
import { type ReplayView, storeysOf, viewLabel } from "../replay/timeline.js";
import { SWIFTSHADER_ARGS } from "../replay/video.js";
import { ARCHLANG_3D_VERSION } from "../scene3d/build.js";
import { meshWarnings } from "../scene3d/terrain.js";
import type { Scene3D } from "../scene3d/types.js";
import { drawView, type Side, SIDES, type ViewAsk } from "../section/draw.js";
import { buildManifest, COMMANDS } from "./manifest.js";
import { pushAll } from "../many.js";

const HERE = dirname(fileURLToPath(import.meta.url));

/** `true` in `dist/` (tsup's `define`); undeclared when this module runs from the source tree. */
declare const __ARCHLANG3D_BUILT__: boolean | undefined;

export class Usage extends Error {}

type Parsed = { positional: string[]; flags: Map<string, string | true> };

/** argv after the verb, parsed against the command's manifest flags (`--flag` is the key). */
export function parseFlags(cmd: string, argv: readonly string[]): Parsed {
  const spec = COMMANDS.find((c) => c.name === cmd);
  if (!spec) throw new Usage(`unknown command "${cmd}"`);
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a.startsWith("-") && a !== "-") {
      const f = spec.flags.find((x) => x.flag === a || x.alias === a);
      if (!f) throw new Usage(`${cmd}: unknown flag "${a}"`);
      if (f.arg) {
        const v = argv[++i];
        if (v === undefined) throw new Usage(`${cmd}: ${f.flag} takes ${f.arg}`);
        flags.set(f.flag, v);
      } else flags.set(f.flag, true);
    } else positional.push(a);
  }
  return { positional, flags };
}

const say = (s: string): void => {
  process.stderr.write(`${s}\n`);
};
const emit = (v: unknown): void => {
  process.stdout.write(`${JSON.stringify(v, null, 2)}\n`);
};
const sha256 = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");

/** A package's directory, found the way Node finds it: `node_modules/<name>` from here upward. */
export function packageDir(name: string, from: string = HERE): string | undefined {
  for (let d = from; ; ) {
    const p = join(d, "node_modules", name);
    if (existsSync(join(p, "package.json"))) return p;
    const up = dirname(d);
    if (up === d) return undefined;
    d = up;
  }
}

/** The installed core's version, read from its package.json (`unknown` if not found). */
export function coreVersion(): string {
  const d = packageDir("@chanmeng666/archlang");
  if (!d) return "unknown";
  return (JSON.parse(readFileSync(join(d, "package.json"), "utf8")) as { version: string }).version;
}

function curveTol(p: Parsed): number | undefined {
  const v = p.flags.get("--curve-tol");
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Usage("--curve-tol takes a positive number of mm");
  return n;
}

/** `--doors <closed|plan>`, `closed` when not given. */
export function doorPose(v: string | true | undefined): DoorPose {
  if (v === undefined) return "closed";
  if (typeof v === "string" && (DOOR_POSES as readonly string[]).includes(v)) return v as DoorPose;
  throw new Usage(`--doors takes ${DOOR_POSES.join(" or ")}`);
}

/** The same one-based ordinal for a replay and a GLB, independent of the plan's level numbers. */
export function parseStorey(value: string | true | undefined): ReplayView {
  if (value === "all") return value;
  // Past the safe integers a number is no longer the one typed, and past 1e308 it is Infinity.
  if (typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)))
    return Number(value);
  throw new Usage("--storey takes a storey number (1 = the lowest level with visible nodes) or all");
}

/** Both commands number the replay's visible levels. A GLB can also contain a whole group of hidden roofs. */
export function cliStoreys(mesh: Mesh3D, view: ReplayView): { storeys: number[]; error?: string } {
  const storeys = storeysOf(mesh);
  if (view === "all") return { storeys };

  // Name each skipped level once, in mesh order, even for a roof built of many parts.
  const seen = new Set(storeys);
  const skipped: string[] = [];
  for (const node of mesh.nodes) {
    if (!node.hidden || node.kind !== "roof" || seen.has(node.level)) continue;
    seen.add(node.level);
    if (skipped.length < 20) skipped.push(`level ${node.level}`);
  }
  const more = seen.size - storeys.length - skipped.length;
  if (more > 0) skipped.push(`and ${more} more`);
  const note = skipped.length ? `skipped ${skipped.join(", ")} (hidden roof nodes only)` : "";
  const n = storeys.length;
  if (view > n) {
    const count = `the plan has ${n} ${n === 1 ? "storey" : "storeys"}`;
    return { storeys, error: `--storey ${view}: ${count}${note ? ` with visible nodes — ${note}` : ""}` };
  }
  if (note) say(`archlang3d: --storey ${view}: ${note}`);
  return { storeys };
}

function onePlan(cmd: string, p: Parsed): string {
  if (p.positional.length === 0) throw new Usage(`${cmd}: no input given`);
  if (p.positional.length > 1) throw new Usage(`${cmd}: unexpected argument "${p.positional[1]}"`);
  return p.positional[0] as string;
}

const readInput = (input: string): Buffer => readFileSync(input === "-" ? 0 : input);

/**
 * A refusal as stderr says it. The plan's own errors give the file with the line, and the core's command that lists
 * them all, by the package's full name: the short `archlang` on npm is not this project's.
 */
export function refusalText(
  refusal: { code: string; message: string; diagnostics?: LocatedDiagnostic[] },
  input: string,
): string {
  const errors = refusal.diagnostics;
  if (!errors?.length) return `${refusal.code}: ${refusal.message}`;
  const message = planErrorsMessage(errors, input === "-" ? undefined : input);
  // A name a shell would read as more than one word, or as anything but text, goes in quotes; one that quotes do not
  // hold in every shell is left to the reader.
  const plain = /^(?![-~])[\p{L}\p{N}_@%+=:,./\\~-]+$/u.test(input);
  const file =
    plain || input === "-" ? input : /^(?![-~])[^"$`!%\p{C}]+(?<!\\)$/u.test(input) ? `"${input}"` : "<plan.arch>";
  return `${refusal.code}: ${message} For every error with its fix, run \`npx -y @chanmeng666/archlang validate ${file}\`.`;
}

type Built =
  | { ok: true; scene: Scene3D; mesh: Mesh3D; warnings: Array<{ code: string; level: number; message: string }> }
  | { ok: false; code: 2; refusal: unknown; message: string };

function buildFrom(input: string, source: string, tol: number | undefined, doors: DoorPose): Built {
  const world = worldForInput(input);
  const r = adaptPlan(source, {
    world,
    coreVersion: coreVersion(),
    ...(tol !== undefined ? { curveTolMm: tol } : {}),
  });
  if (!r.ok) return { ok: false, code: 2, refusal: r.refusal, message: refusalText(r.refusal, input) };
  const mesh = buildMesh(r.scene, { doors });
  return {
    ok: true,
    scene: r.scene,
    mesh,
    warnings: [...r.warnings, ...meshWarnings(mesh)].map((w) => ({ code: w.code, level: w.level, message: w.message })),
  };
}

const summary = (checks: CheckResult[]) => ({
  passed: checks.filter((c) => c.ok).length,
  failed: checks.filter((c) => !c.ok).length,
  checks: checks.map((c) => c.id),
  results: checks,
});

/** Per storey: elevation, storey height and the element counts (distinct ids per kind). */
function sceneFacts(storeys: Scene3D["levels"], mesh: Mesh3D) {
  const levels = storeys.map((lv) => {
    const ids = (kind: string, but?: string) =>
      new Set(
        mesh.nodes.filter((n) => n.level === lv.level && n.kind === kind && (!but || n.part !== but)).map((n) => n.id),
      ).size;
    return {
      level: lv.level,
      elevation_mm: lv.elevation / 1000,
      storey_height_mm: lv.storeyHeight / 1000,
      counts: {
        wall: ids("wall"),
        floor: ids("floor"),
        door: ids("door"),
        window: ids("window"),
        furniture: ids("furniture"),
        column: ids("column"),
        stair: ids("stair"),
        // The surfaces the plan writes; the bare ground of a `site { terrain }` is one node of the same kind.
        outdoor: ids("outdoor", TERRAIN_PART),
        fence: ids("fence"),
      },
    };
  });
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const n of mesh.nodes) {
    for (const s of n.shells) {
      for (let i = 0; i < s.positions.length; i++) {
        const k = i % 3;
        const v = (s.positions[i] as number) / 1000;
        if (v < (min[k] as number)) min[k] = v;
        if (v > (max[k] as number)) max[k] = v;
      }
    }
  }
  return { levels, bbox_mm: { min, max } };
}

async function cmdBuild(p: Parsed): Promise<number> {
  const input = onePlan("build", p);
  const format = (p.flags.get("--format") as string | undefined) ?? "glb";
  if (format !== "glb" && format !== "scene3d") throw new Usage("--format takes glb or scene3d");
  const json = p.flags.has("--json");
  const strict = p.flags.has("--strict");
  const storey = parseStorey(p.flags.get("--storey") ?? "all");
  // Scene3D is the input to meshing. A carried roof can refer to a different storey.
  if (format === "scene3d" && storey !== "all")
    throw new Usage("build: --storey <n> selects GLB nodes (use -f glb). Scene3D needs the whole plan.");
  const tol = curveTol(p);
  const doors = doorPose(p.flags.get("--doors"));
  let out = p.flags.get("--out") as string | undefined;
  if (out === undefined) {
    if (input === "-") throw new Usage("build: reading stdin needs -o <file|->");
    // One storey never lands on the whole building's file by default.
    const part = storey === "all" ? "" : `.storey-${storey}`;
    out = input.replace(/\.arch$/i, "") + part + (format === "glb" ? ".glb" : ".scene3d.json");
  }
  if (out === "-" && json) throw new Usage("build: -o - and --json both write stdout; pick one");
  // A Scene3D carries no pose (each leaf's closed and open points both): the pose is the model's.
  if (format === "scene3d" && doors !== "closed")
    throw new Usage("build: --doors plan poses the model; a Scene3D carries no pose (use -f glb)");

  let source: string;
  try {
    source = readInput(input).toString("utf8");
  } catch (e) {
    say(`archlang3d: cannot read ${input}: ${(e as Error).message}`);
    return 1;
  }
  const b = buildFrom(input, source, tol, doors);
  if (!b.ok) {
    if (json) emit({ ok: false, refusal: b.refusal });
    say(`archlang3d: ${b.message}`);
    return 2;
  }
  const checks: CheckResult[] = [checkScene(b.scene)];
  // Build once with all neighbours present. Keep the chosen level's original coordinates, order and hidden roof.
  let mesh = b.mesh;
  let levels = b.scene.levels;
  if (storey !== "all") {
    const { storeys, error } = cliStoreys(mesh, storey);
    if (error) throw new Usage(error);
    const level = storeys[storey - 1];
    mesh = { ...mesh, nodes: mesh.nodes.filter((node) => node.level === level) };
    levels = levels.filter((lv) => lv.level === level);
  }
  let bytes: Uint8Array;
  if (format === "glb") {
    checks.push(checkShells(mesh));
    bytes = await writeGlb(mesh);
    pushAll(checks, await checkGlb(bytes, mesh));
  } else {
    bytes = new TextEncoder().encode(`${JSON.stringify(b.scene, null, 2)}\n`);
  }
  const failed = checks.filter((c) => !c.ok);
  const tool = { name: "archlang3d", version: ARCHLANG_3D_VERSION, archlang: coreVersion() };
  const diagnostics: { code: string; severity: "warning"; level?: number; message: string }[] = b.warnings.map((w) => ({
    code: w.code,
    severity: "warning",
    level: w.level,
    message: w.message,
  }));
  // The count belongs to the exported GLB, which can span several storeys.
  const lost = checks.find((c) => c.id === "V-GLTF-02")?.facts?.float32LostFaces;
  if (typeof lost === "number" && lost > 0) {
    diagnostics.push({
      code: "W3D_GLB_PRECISION",
      severity: "warning",
      message: `GLB single-precision rounding flattened or reversed ${lost} ${lost === 1 ? "face" : "faces"}.`,
    });
  }
  if (failed.length > 0) {
    // Nothing is written from a model that failed a check (plan §8.1).
    if (json) emit({ ok: false, code: "E3D_VERIFY_FAILED", tool, diagnostics, verify: summary(checks) });
    for (const c of failed) say(`archlang3d: E3D_VERIFY_FAILED ${c.id}: ${c.failures.join("; ")}`);
    return 2;
  }
  if (strict && diagnostics.length > 0) {
    // --strict: a warning refuses the build like a failed check; nothing is written.
    if (json) emit({ ok: false, code: "E3D_STRICT", tool, diagnostics, verify: summary(checks) });
    for (const d of diagnostics) say(`archlang3d: E3D_STRICT ${d.code}: ${d.message}`);
    return 2;
  }
  try {
    if (out === "-") process.stdout.write(bytes);
    else writeArtifact(out, bytes);
  } catch (e) {
    say(`archlang3d: cannot write ${out}: ${(e as Error).message}`);
    return 1;
  }
  const report = {
    ok: true,
    tool,
    input: { path: input, levels: b.scene.levels.length },
    ...(storey === "all" ? {} : { view: viewLabel(storey) }),
    doors,
    outputs: [{ path: out, format, bytes: bytes.byteLength, sha256: sha256(bytes) }],
    scene: sceneFacts(levels, mesh),
    // What the GLB drops of the storeys it holds; a Scene3D keeps each wall's `material`.
    assumptions: format === "glb" ? [...b.mesh.assumptions, ...glbOmissions(levels)] : b.mesh.assumptions,
    diagnostics,
    verify: { ...summary(checks), warnings: diagnostics.length },
  };
  if (json) emit(report);
  else if (out !== "-") say(`archlang3d: wrote ${out} (${bytes.byteLength} bytes, ${checks.length} checks passed)`);
  for (const d of diagnostics) say(`archlang3d: ${d.code}: ${d.message}`);
  return 0;
}

async function cmdCheck(p: Parsed): Promise<number> {
  const input = onePlan("check", p);
  const json = p.flags.has("--json");
  const doorsFlag = p.flags.get("--doors");
  const doors = doorPose(doorsFlag);
  let raw: Buffer | undefined;
  let oversize: GlbReport | undefined;
  try {
    oversize = oversizeGlb(input);
    if (!oversize) raw = input === "-" ? readBounded(0) : readPath(input);
    if (!raw) oversize ??= glbOversize(Number.POSITIVE_INFINITY);
  } catch (e) {
    say(`archlang3d: cannot read ${input}: ${(e as Error).message}`);
    return 1;
  }
  let checks: CheckResult[];
  let notRun: NotRun[] = [];
  let diagnostics: Array<{ code: string; severity: string; message: string }> = [];
  const isGlb = !raw || isGlbHead(raw);
  // A GLB's pose was chosen when it was built; checking it applies none.
  if (isGlb && doorsFlag !== undefined)
    throw new Usage("check: --doors applies to a plan; a GLB's doors were posed when it was built");
  if (!raw || isGlb) {
    // A GLB the reader cannot open fails the validator's check, not the tool.
    ({ checks, notRun } = oversize ?? (await checkGlbFile(new Uint8Array(raw ?? []))));
  } else {
    const b = buildFrom(input, raw.toString("utf8"), curveTol(p), doors);
    if (!b.ok) {
      if (json) emit({ ok: false, refusal: b.refusal });
      say(`archlang3d: ${b.message}`);
      return 2;
    }
    checks = [checkScene(b.scene), checkShells(b.mesh), ...(await checkGlb(await writeGlb(b.mesh), b.mesh))];
    diagnostics = b.warnings.map((w) => ({ code: w.code, severity: "warning", message: w.message }));
  }
  const ok = checks.every((c) => c.ok);
  if (json)
    emit({
      ok,
      input: { path: input },
      ...(isGlb ? {} : { doors }),
      diagnostics,
      verify: { ...summary(checks), notRun },
    });
  for (const c of checks) {
    say(`archlang3d: ${c.ok ? "pass" : "FAIL"} ${c.id}${c.ok ? "" : ` E3D_VERIFY_FAILED: ${c.failures.join("; ")}`}`);
  }
  for (const n of notRun) say(`archlang3d: not run ${n.id}: ${n.what} (${n.reason})`);
  return ok ? 0 : 2;
}

/** The report on a GLB file past the size the checks read, by its length and its first bytes alone. */
function oversizeGlb(input: string): GlbReport | undefined {
  const report = input === "-" ? undefined : glbOversize(statSync(input).size);
  if (!report) return undefined;
  const head = Buffer.alloc(4);
  const fd = openSync(input, "r");
  try {
    readSync(fd, head, 0, 4, 0);
  } finally {
    closeSync(fd);
  }
  return isGlbHead(head) ? report : undefined;
}

/** A file whole; a pipe or a device (`/dev/stdin`, a FIFO), whose size nobody knows, as `readBounded`. */
function readPath(path: string): Buffer | undefined {
  if (statSync(path).isFile()) return readInput(path);
  const fd = openSync(path, "r");
  try {
    return readBounded(fd);
  } finally {
    closeSync(fd);
  }
}

/** All of `fd`, or nothing once what has come is a GLB of more than `most` bytes: the rest is not waited for. */
export function readBounded(fd: number, most: number = GLB_LIMITS.bytes): Buffer | undefined {
  const chunks: Buffer[] = [];
  let bytes = 0;
  let isGlb: boolean | undefined;
  for (;;) {
    const chunk = Buffer.allocUnsafe(1 << 16);
    let n = 0;
    try {
      n = readSync(fd, chunk, 0, chunk.length, null);
    } catch (e) {
      // How Windows ends a pipe.
      if ((e as NodeJS.ErrnoException).code !== "EOF") throw e;
    }
    if (n === 0) return Buffer.concat(chunks);
    // A writer of a few bytes at a time does not hold a whole chunk for each.
    chunks.push(n < chunk.length / 2 ? Buffer.from(chunk.subarray(0, n)) : chunk.subarray(0, n));
    bytes += n;
    if (isGlb === undefined && bytes >= 4) isGlb = isGlbHead(Buffer.concat(chunks));
    if (isGlb && bytes > most) return undefined;
  }
}

/** A GLB by its magic, whatever its name. */
const isGlbHead = (b: Buffer): boolean => b.byteLength >= 4 && b.readUInt32LE(0) === 0x46546c67;

/** `section`, `elevation` and `roof-plan`: one SVG sheet; what it leaves out is also said on stderr. */
function drawn(cmd: "section" | "elevation" | "roof-plan", p: Parsed, ask: ViewAsk): number {
  const input = onePlan(cmd, p);
  const json = p.flags.has("--json");
  const tol = curveTol(p);
  const asked = p.flags.get("--out") as string | undefined;
  if (asked === undefined && input === "-") throw new Usage(`${cmd}: reading stdin needs -o <file|->`);
  if (asked === "-" && json) throw new Usage(`${cmd}: -o - and --json both write stdout; pick one`);
  let source: string;
  try {
    source = readInput(input).toString("utf8");
  } catch (e) {
    say(`archlang3d: cannot read ${input}: ${(e as Error).message}`);
    return 1;
  }
  const r = drawView(source, ask, {
    world: worldForInput(input),
    coreVersion: coreVersion(),
    ...(tol !== undefined ? { curveTolMm: tol } : {}),
  });
  if (!r.ok) {
    if (json) emit({ ok: false, refusal: r.refusal });
    say(`archlang3d: ${refusalText(r.refusal, input)}`);
    return 2;
  }
  const out = asked ?? `${input.replace(/\.arch$/i, "")}.${r.name}.svg`;
  try {
    if (out === "-") process.stdout.write(r.svg);
    else writeArtifact(out, r.svg);
  } catch (e) {
    say(`archlang3d: cannot write ${out}: ${(e as Error).message}`);
    return 1;
  }
  const bytes = Buffer.byteLength(r.svg);
  const diagnostics = r.warnings.map((w) => ({
    code: w.code,
    severity: "warning",
    level: w.level,
    message: w.message,
  }));
  if (json)
    emit({
      ok: true,
      tool: { name: "archlang3d", version: ARCHLANG_3D_VERSION, archlang: coreVersion() },
      input: { path: input },
      view: r.view,
      sheet: r.sheet,
      outputs: [{ path: out, format: "svg", bytes, sha256: sha256(r.svg) }],
      notes: r.notes,
      assumptions: r.assumptions,
      diagnostics,
    });
  else if (out !== "-") say(`archlang3d: wrote ${out} (${r.sheet.scale}, ${bytes} bytes)`);
  // A storey's name is the plan's own text: no control character of it reaches the terminal.
  for (const n of r.notes) {
    const words = ask.kind === "roof-plan" ? `${n.zh} ${n.en}` : `${n.en} ${n.zh}`;
    say(`archlang3d: ${words}`.replace(/\p{Cc}/gu, " "));
  }
  for (const d of diagnostics) say(`archlang3d: ${d.code}: ${d.message}`);
  return 0;
}

function cmdSection(p: Parsed): number {
  const at = p.flags.get("--at") as string | undefined;
  return drawn("section", p, { kind: "section", ...(at !== undefined ? { at } : {}) });
}

function cmdElevation(p: Parsed): number {
  const side = p.flags.get("--side") as Side | undefined;
  if (side === undefined || !SIDES.includes(side)) throw new Usage(`elevation: --side takes ${SIDES.join(", ")}`);
  return drawn("elevation", p, { kind: "elevation", side });
}

function cmdRoofPlan(p: Parsed): number {
  return drawn("roof-plan", p, { kind: "roof-plan" });
}

function cmdManifest(p: Parsed): number {
  if (p.positional.length > 0) throw new Usage(`manifest: unexpected argument "${p.positional[0]}"`);
  emit(buildManifest());
  return 0;
}

function cmdSchema(p: Parsed): number {
  const name = p.positional[0] ?? "scene3d";
  if (name !== "scene3d" || p.positional.length > 1) throw new Usage(`schema: the only schema is scene3d`);
  const file = typeof __ARCHLANG3D_BUILT__ !== "undefined" ? "scene3d.schema.json" : "../scene3d/scene3d.schema.json";
  process.stdout.write(readFileSync(join(HERE, file), "utf8"));
  return 0;
}

interface Probe {
  name: string;
  ok: boolean;
  /** Whether `build`/`check` need it (a missing required part exits 1). */
  required: boolean;
  for: string;
  detail: string;
}

async function cmdDoctor(p: Parsed): Promise<number> {
  if (p.positional.length > 0) throw new Usage(`doctor: unexpected argument "${p.positional[0]}"`);
  const json = p.flags.has("--json");
  const probes: Probe[] = [];
  const major = Number(process.versions.node.split(".")[0]);
  probes.push({
    name: "node",
    ok: major >= 20,
    required: true,
    for: "everything (engines: node >= 20)",
    detail: process.versions.node,
  });
  const hasSeam = typeof (core as Partial<typeof core>).resolvePlan === "function";
  probes.push({
    name: "@chanmeng666/archlang",
    ok: hasSeam,
    required: true,
    for: "reading the plan (resolvePlan, ADR 0031)",
    detail: `${coreVersion()}${hasSeam ? "" : " (no resolvePlan export)"}`,
  });
  try {
    const v = (await import("gltf-validator")) as { version: () => string };
    probes.push({ name: "gltf-validator", ok: true, required: true, for: "V-GLTF-01", detail: v.version() });
  } catch (e) {
    probes.push({ name: "gltf-validator", ok: false, required: true, for: "V-GLTF-01", detail: (e as Error).message });
  }
  if (major >= 20) {
    // playwright-core exits the process on import under Node < 20; only here, and only then, is it loaded.
    // It is an optional peer: a missing one is reported with how to install it, like a missing browser.
    try {
      const chromium = await loadChromium();
      const browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
      const version = browser.version();
      await browser.close();
      probes.push({
        name: "chromium",
        ok: true,
        required: false,
        for: "view (replay key frames, video)",
        detail: version,
      });
    } catch (e) {
      const first = (e as Error).message.split("\n")[0] ?? "";
      probes.push({
        name: "chromium",
        ok: false,
        required: false,
        for: "view (replay key frames, video)",
        detail: first === PLAYWRIGHT_MISSING ? first : `${first} (install: npx playwright-core install chromium)`,
      });
    }
  } else {
    probes.push({ name: "chromium", ok: false, required: false, for: "view", detail: "needs Node >= 20" });
  }
  const ff = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
  probes.push({
    name: "ffmpeg",
    ok: ff.status === 0,
    required: false,
    for: "view --video",
    detail: ff.status === 0 ? (ff.stdout.split("\n")[0] ?? "") : "not found on PATH",
  });
  const ok = probes.every((x) => x.ok || !x.required);
  if (json) emit({ ok, tool: { name: "archlang3d", version: ARCHLANG_3D_VERSION }, probes });
  else for (const x of probes) say(`${x.ok ? "ok  " : x.required ? "FAIL" : "miss"} ${x.name}: ${x.detail} (${x.for})`);
  return ok ? 0 : 1;
}

/** The commands this module owns, by verb. */
export const HANDLERS: Readonly<Record<string, (p: Parsed) => number | Promise<number>>> = {
  build: cmdBuild,
  check: cmdCheck,
  section: cmdSection,
  elevation: cmdElevation,
  "roof-plan": cmdRoofPlan,
  manifest: cmdManifest,
  schema: cmdSchema,
  doctor: cmdDoctor,
};
