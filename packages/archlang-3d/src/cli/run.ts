/**
 * `archlang3d` (cards A3, A4, DS13, DS23; archlang-3d plan §7): `build`, `check`, `section`, `elevation`,
 * `roof-plan`, `manifest`, `schema` and `doctor` live in `commands.ts` (their flags in `manifest.ts`); `view` is here:
 *
 *   archlang3d view <plan.arch|-> --replay -o plan.html [--video out.mp4] [--seconds 15] [--fps 30]
 *                   [--size 1920x1080] [--theme light|dark] [--storey <n>|all] [--curve-tol <mm>]
 *                   [--doors closed|plan] [--roof] [--json]
 *
 * `--storey all` (the default) replays the storeys combined; `--storey <n>` (1-based, lowest first)
 * replays storey n on its own over its own page of the core's drawing. `--doors plan` stands each
 * leaf as the plan draws it, swung or slid (Q11: closed by default; `mesh/build.ts`); the
 * timing is the same either way, since the event table reads no geometry. `--roof` starts with the roof
 * shown (card RM9.77; hidden by default, with a "Roof" button in the page), ledgered `roof-view-shown`. With `--json` the report
 * carries the key frames of EVERY view (`views`), the rendered one's also at the top level.
 *
 * Exit codes as the core's (ADR 0015, plan §7.3): 0 ok · 2 the plan is refused (`E3D_*`, with the
 * core's diagnostics) · 1 IO or environment (no Chromium, no ffmpeg) · 3 bad usage. With `--json`
 * the result goes to stdout and messages to stderr.
 */
import { readFileSync } from "node:fs";
import { compile } from "@chanmeng666/archlang";
import { writeArtifact } from "../artifact.js";
import { adaptPlan } from "../adapter/adapt.js";
import { buildMesh, type DoorPose, ROOF_VIEW_SHOWN_RULE } from "../mesh/build.js";
import type { Mesh3D } from "../mesh/types.js";
import { worldForInput } from "../world.js";
import { replayFacts } from "../replay/facts.js";
import { replayHtml } from "../replay/html.js";
import type { ReplayFacts } from "../replay/strip.js";
import { type ReplayView, timeline, viewLabel, viewMesh } from "../replay/timeline.js";
import { PLAYWRIGHT_MISSING } from "../replay/chromium.js";
import { type KeyFrame, renderReplay, type VideoReport } from "../replay/video.js";
import { ARCHLANG_3D_VERSION } from "../scene3d/build.js";
import { meshWarnings } from "../scene3d/terrain.js";
import { cliStoreys, doorPose, HANDLERS, parseFlags, parseStorey, refusalText, Usage } from "./commands.js";
import { COMMANDS, renderCommandHelp, renderHelp } from "./manifest.js";

export const VIEW_USAGE =
  "usage: archlang3d view <plan.arch|-> --replay -o <out.html> [--video <out.mp4>] [--seconds <n>] [--fps <n>] [--size <W>x<H>] [--theme light|dark] [--storey <n>|all] [--curve-tol <mm>] [--doors closed|plan] [--roof] [--json]";
const USAGE = `usage: archlang3d <build|check|view|section|elevation|roof-plan|manifest|schema|doctor> … (archlang3d manifest --json lists every flag)\n${VIEW_USAGE}\n       archlang3d --version | -V`;

interface Args {
  input: string;
  out: string;
  video?: string;
  seconds: number;
  fps: number;
  width: number;
  height: number;
  theme: "light" | "dark";
  storey: ReplayView;
  curveTol?: number;
  doors: DoorPose;
  roof: boolean;
  json: boolean;
}

function parse(argv: string[]): Args {
  const [cmd, ...rest] = argv;
  if (cmd !== "view") throw new Usage(cmd ? `unknown command "${cmd}"` : "no command");
  const a: Partial<Args> & { replay?: boolean } = {
    seconds: 15,
    fps: 30,
    width: 1920,
    height: 1080,
    theme: "light",
    storey: "all",
    doors: "closed",
    roof: false,
    json: false,
  };
  const num = (flag: string, v: string | undefined): number => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) throw new Usage(`${flag} takes a positive number`);
    return n;
  };
  for (let i = 0; i < rest.length; i++) {
    const f = rest[i] as string;
    const v = (): string | undefined => rest[++i];
    if (f === "--replay") a.replay = true;
    else if (f === "-o" || f === "--out") a.out = v();
    else if (f === "--video") a.video = v();
    else if (f === "--seconds") a.seconds = num(f, v());
    else if (f === "--fps") a.fps = num(f, v());
    else if (f === "--curve-tol") a.curveTol = num(f, v());
    else if (f === "--json") a.json = true;
    else if (f === "--roof") a.roof = true;
    else if (f === "--doors") a.doors = doorPose(v() ?? true);
    else if (f === "--storey") a.storey = parseStorey(v());
    else if (f === "--theme") {
      const t = v();
      if (t !== "light" && t !== "dark") throw new Usage("--theme takes light or dark");
      a.theme = t;
    } else if (f === "--size") {
      const m = /^(\d+)x(\d+)$/.exec(v() ?? "");
      if (!m) throw new Usage("--size takes <W>x<H>, e.g. 1920x1080");
      a.width = Number(m[1]);
      a.height = Number(m[2]);
    } else if (f.startsWith("-") && f !== "-") throw new Usage(`unknown flag "${f}"`);
    else if (a.input === undefined) a.input = f;
    else throw new Usage(`unexpected argument "${f}"`);
  }
  if (!a.replay) throw new Usage("view needs --replay (the only view so far)");
  if (!a.input) throw new Usage("no plan given");
  if (!a.out) throw new Usage("-o <out.html> is required");
  return a as Args;
}

/** The command, without exiting: resolves to its exit code (`main.ts` runs it). */
export async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  // `--version` (`-V`): the package version alone on stdout, as the core CLI prints its own. It is
  // not a command, so the manifest lists no entry for it (the core's rule, `src/cli/run.ts`).
  if (cmd === "--version" || cmd === "-V") {
    process.stdout.write(`${ARCHLANG_3D_VERSION}\n`);
    return 0;
  }
  // Asking for help succeeds, on stdout (the core's rule); bad usage below is stderr and exit 3.
  if (cmd === "--help" || cmd === "-h") {
    process.stdout.write(renderHelp());
    return 0;
  }
  const asked = rest.some((a) => a === "--help" || a === "-h") ? COMMANDS.find((c) => c.name === cmd) : undefined;
  if (asked) {
    process.stdout.write(renderCommandHelp(asked));
    return 0;
  }
  const handler = cmd !== undefined && cmd !== "view" ? HANDLERS[cmd] : undefined;
  try {
    if (handler) return await handler(parseFlags(cmd as string, rest));
    return await view(parse(argv));
  } catch (e) {
    if (e instanceof Usage) {
      process.stderr.write(`archlang3d: ${e.message}\n${USAGE}\n`);
      return 3;
    }
    throw e;
  }
}

/** What a view says of its roof: `none` when it has none (a storey with another over it), whatever `--roof` asks. */
export function roofOfView(mesh: Mesh3D, view: ReplayView, asked: boolean): "shown" | "hidden" | "none" {
  if (!viewMesh(mesh, view).nodes.some((n) => n.kind === "roof")) return "none";
  return asked ? "shown" : "hidden";
}

async function view(args: Args): Promise<number> {
  const say = (s: string) => process.stderr.write(`${s}\n`);
  let source: string;
  try {
    source = readFileSync(args.input === "-" ? 0 : args.input, "utf8");
  } catch (e) {
    say(`archlang3d: cannot read ${args.input}: ${(e as Error).message}`);
    return 1;
  }
  const world = worldForInput(args.input);
  const r = adaptPlan(source, { world, ...(args.curveTol !== undefined ? { curveTolMm: args.curveTol } : {}) });
  if (!r.ok) {
    if (args.json) process.stdout.write(`${JSON.stringify({ ok: false, refusal: r.refusal }, null, 2)}\n`);
    say(`archlang3d: ${refusalText(r.refusal, args.input)}`);
    return 2;
  }
  const built = buildMesh(r.scene, { doors: args.doors, roofShown: args.roof });
  const { storeys, error } = cliStoreys(built, args.storey);
  if (error) {
    say(`archlang3d: ${error}\n${VIEW_USAGE}`);
    return 3;
  }
  const roof = roofOfView(built, args.storey, args.roof);
  // Nothing is shown, so nothing is ledgered as shown.
  const mesh =
    roof === "shown"
      ? built
      : { ...built, assumptions: built.assumptions.filter((a) => a.rule !== ROOF_VIEW_SHOWN_RULE) };
  if (args.roof && roof === "none") say("archlang3d: --roof: this view has no roof to show");
  const compiled = compile(source, { world });
  // A storey's own page of the core's drawing, matched by level; the combined view draws page 1.
  const svgOf = (view: ReplayView): string =>
    view === "all" ? compiled.svg : (compiled.pages?.find((pg) => pg.level === storeys[view - 1])?.svg ?? compiled.svg);
  // The metrics strip's numbers: the core's describe() and lint() of this source (card G4).
  const facts = (view: ReplayView): { facts?: ReplayFacts } => {
    const f = replayFacts(source, { world, storeys, view });
    return f ? { facts: f } : {};
  };
  // The package's own warnings of the shown view, as the replay writes them (card RM8.10).
  const warnings = [...r.warnings, ...meshWarnings(mesh)];
  const noticesOf = (view: ReplayView) =>
    warnings
      .filter((w) => view === "all" || w.level === storeys[view - 1])
      // The combined view of several storeys says which storey each is about.
      .map((w) => ({
        code: w.code,
        message: w.message,
        ...(view === "all" && storeys.length > 1 ? { level: w.level } : {}),
      }));
  const htmlOf = (view: ReplayView): Promise<string> =>
    replayHtml(viewMesh(mesh, view), {
      title: r.scene.meta.name,
      svg: svgOf(view),
      width: args.width,
      height: args.height,
      seconds: args.seconds,
      theme: args.theme,
      roof: args.roof,
      ...facts(view),
      notices: noticesOf(view),
    });
  const html = await htmlOf(args.storey);
  try {
    writeArtifact(args.out, html);
  } catch (e) {
    say(`archlang3d: cannot write ${args.out}: ${(e as Error).message}`);
    return 1;
  }
  const allViews: ReplayView[] = ["all", ...storeys.map((_, i) => i + 1)];
  let video: VideoReport;
  const views: Array<{ view: string; keyFrames: KeyFrame[] }> = [];
  try {
    video = await renderReplay({
      html,
      events: timeline(viewMesh(mesh, args.storey)),
      width: args.width,
      height: args.height,
      fps: args.fps,
      seconds: args.seconds,
      ...(args.video ? { mp4: args.video } : {}),
    });
    // Every view's key frames; a view whose HTML is the rendered one's (a one-storey plan's
    // combined view and storey 1) shares its hashes.
    const byHtml = new Map<string, KeyFrame[]>([[html, video.keyFrames]]);
    for (const view of allViews) {
      const h = view === args.storey ? html : await htmlOf(view);
      let keys = byHtml.get(h);
      if (!keys) {
        keys = (
          await renderReplay({
            html: h,
            events: timeline(viewMesh(mesh, view)),
            width: args.width,
            height: args.height,
            fps: args.fps,
            seconds: args.seconds,
          })
        ).keyFrames;
        byHtml.set(h, keys);
      }
      views.push({ view: viewLabel(view), keyFrames: keys });
    }
  } catch (e) {
    const why = (e as Error).message;
    // No browser to start: none installed (`browserType.launch`), or no playwright-core (an optional peer).
    if (args.video || !(why.includes("browserType.launch") || why === PLAYWRIGHT_MISSING)) {
      say(`archlang3d: rendering failed (Chromium through Playwright, ffmpeg): ${why}`);
      return 1;
    }
    // The HTML is whole and on disk, and only a video needs the browser. With none that starts the
    // key frames are simply not measured; any other failure above is a broken replay.
    say(`archlang3d: wrote ${args.out}; its key frames were not measured: ${why.split(/\r?\n/)[0]}`);
    if (args.json) {
      const report = {
        ok: true,
        html: args.out,
        rendered: false,
        view: viewLabel(args.storey),
        doors: args.doors,
        roof,
        storeys: storeys.length,
        warnings: warnings.map((w) => ({ code: w.code, level: w.level, message: w.message })),
        assumptions: mesh.assumptions.length,
      };
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    }
    return 0;
  }
  const report = {
    ok: true,
    html: args.out,
    ...(video.mp4 ? { mp4: video.mp4 } : {}),
    frames: video.frames,
    fps: video.fps,
    seconds: video.seconds,
    size: [video.width, video.height],
    view: viewLabel(args.storey),
    doors: args.doors,
    roof,
    storeys: storeys.length,
    keyFrames: video.keyFrames,
    ...(video.strips ? { strips: video.strips } : {}),
    views,
    seekRoundTrip: video.seekRoundTrip,
    warnings: warnings.map((w) => ({ code: w.code, level: w.level, message: w.message })),
    assumptions: mesh.assumptions.length,
  };
  if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else say(`archlang3d: wrote ${args.out}${video.mp4 ? ` and ${video.mp4} (${video.frames} frames)` : ""}`);
  return 0;
}
