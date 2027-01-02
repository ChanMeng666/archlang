/**
 * The analysis commands — `describe`, `validate` (incl. `--graph`/`--intent`),
 * `lint`, and `score`. Render-free: they resolve/lint the plan and report facts or
 * gate on an intent contract. Split out of the former monolithic `src/cli.ts`
 * (mechanical; behavior unchanged).
 */

import { diagnosticsForDisplay } from "../diagnostics-format.js";
import { resolvePlan } from "../resolve-full.js";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { fmt2, fmtWritten, plainDigits } from "../num-format.js";
import {
  describeLevel,
  describeKeys,
  describeRooms,
  unknownDescribeKey,
  DESCRIBE_FACTS,
  lintForValidation,
  LINT_PROFILE_NAMES,
  ERROR_CODES,
  diagnosticToJson,
  checkGraph,
  validateIntent,
  intentScope,
  intentFromJson,
  feedbackForResult,
  impact,
  applyLetOverride,
  taste,
  TASTE_PROFILE_NAMES,
  nextDiagnostic,
  offsetToLineCol,
  parseLockList,
  strictDiagnostics,
} from "../index.js";
import type {
  LockSpan,
  DescribeFact,
  LayerSymmetry,
  WoflvFacts,
  Diagnostic,
  World,
  Intent,
  IntentCheckResult,
  IntentScope,
  GraphCheck,
  SceneSummary,
  LintCoverage,
  TasteReport,
  NextInput,
  NextItem,
} from "../index.js";
import { DESCRIBE_KEYS, SOURCES_KEY } from "../describe/select-keys.js";
import { diffReport } from "../diff-report.js";
import { keepResultsOf } from "../ir/side-table-reads.js";
import { withSee } from "../spec-reference.js";
import { cell, doorSizeColumns, takeoffCsv, takeoffStoreys, takeoffSummary } from "../analyze/takeoff.js";
import { MAX_WASTE_PCT } from "../describe.js";
import { describeForLevel } from "../describe-full.js";
import type { QuantityFacts } from "../index.js";
import { diagnosticsSummary, plural, validateSummary } from "./summary.js";
import type { KeepResult } from "../keep.js";
import { keepValidateRow } from "../keep-validate.js";
import { ambiguousRoomLine, selfConnectionLine } from "../next.js";
import {
  AUTHORING_STAGES,
  type AuthoringStage,
  atStage,
  diagnosticStage,
  isAuthoringStage,
  type KindOf,
  kindsOf,
  violationStage,
} from "../stages.js";
// Internal (not part of the public surface): parse → link → resolve without
// rendering — validate/lint need only the diagnostics, never the SVG.
import type { PlanNode } from "../ast.js";
// Shared by lint and validation when a warning expectation could not be judged.
import { coverageLine, type SkippedCheck } from "../lint/coverage.js";
// Where each ruleset number comes from (internal: only `lint --rules` reads it, never the compile path).
import { diagnosticRule, type EffectiveRule, effectiveRuleset } from "../lint/provenance.js";
// What `lint` reports for a source, shared with the hosted `POST /check` (card CR10).
import { lintFindings, withThemeWord } from "../lint/report.js";

// What a `W_ANNOTATION_OVERLAP` warning says is printed over what (card AL6).
import { diagnosticOverprint } from "../lint/overprint-ref.js";
// The figures a warning states (card AF125).
import { diagnosticValues } from "../lint/values-ref.js";

/**
 * `lint --json` and `validate --json` attach each warning's ruleset number and its provenance
 * (`rule`, card RM1.6b), and to a `W_ANNOTATION_OVERLAP` warning what it says is printed over what
 * (`overprint`, card AL6), and the figures a warning states (`values`, card AF125). `report` and `reportWithChecks` read the diagnostics `lint()` returned in
 * this process, so what it keeps beside each one is still there. A compile diagnostic has none.
 */
const WITH_RULE = { rule: diagnosticRule, overprint: diagnosticOverprint, values: diagnosticValues } as const;
// The zero-dep levenshtein behind every "did you mean" hint the CLI prints.
import { parse } from "../parser.js";
import { closedGroundNote } from "../../site-shared/closed-ground-note.js";
import { adjacencyOmittedNote } from "../../site-shared/adjacency-note.js";
import { CLI_NAME } from "../manifest.js";
import {
  type Args,
  type CliIo,
  EXIT,
  baseDirOf,
  displayName,
  didYouMean,
  echoList,
  emitDiagnosticsHuman,
  emitHiddenExpected,
  emitJson,
  ioError,
  isRecord,
  makeNodeWorld,
  readInput,
  usageError,
  usageErrorFor,
  withSource,
} from "./io.js";
import { pushAll } from "../many.js";

// ---------------------------------------------------------------------------
// Bounded output — the narrowing filters behind `describe --room/--select`
// and `lint`/`validate` `--code/--severity`.
//
// These live beside the commands on purpose: `describe()` and `lint()` stay pure, whole-plan fact
// producers, and narrowing is a display filter over what they return. The `describe` filters the MCP
// `describe` tool shares, `describeLevel`, `describeRooms` and `describeKeys`, live in the core.
// ---------------------------------------------------------------------------

/** Split a `a,b , c` flag value into trimmed, non-empty parts. */
const csv = (v: string): string[] =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

type ZonesAndRooms = Pick<SceneSummary, "rooms" | "zones">;

const zonesOf = (s: ZonesAndRooms): string[] => (s.zones ?? []).map((z) => z.path);

/** Does `s` have every zone and every room asked for, each room inside one of the zones? */
function hasAll(s: ZonesAndRooms, zones: readonly string[], rooms: readonly string[]): boolean {
  const inZones = roomsIn(s, zones);
  return zones.every((z) => zonesOf(s).includes(z)) && rooms.every((r) => inZones.includes(r));
}

/** Ids of the rooms of `s`, or of those in the zones asked for. */
const roomsIn = (s: ZonesAndRooms, zones: readonly string[]): string[] =>
  zones.length > 0
    ? (s.zones ?? []).filter((z) => zones.includes(z.path)).flatMap((z) => z.rooms)
    : s.rooms.map((r) => r.id);

/**
 * The refusal of a `--zone` or `--room` the storey in view does not have, else `undefined`. Ids are
 * scoped to a storey and without `--level` the lowest is in view, so the storey is read whole: an id
 * it has is never called unknown, one another storey has is placed there before its spelling is
 * guessed at, and only a storey with everything asked for is advised.
 */
function notInView(
  full: SceneSummary,
  view: SceneSummary,
  level: number | undefined,
  zones: readonly string[],
  rooms: readonly string[],
): string | undefined {
  if (hasAll(view, zones, rooms)) return undefined;
  const levels = full.levels ?? [];
  const inView = level ?? levels[0]?.level;
  const on = inView === undefined ? "" : ` on level ${inView}`;
  const fits = levels.find((l) => hasAll(l, zones, rooms));
  const advice = fits
    ? `level ${fits.level} has all you asked for: use \`--level ${fits.level}\``
    : "no level has all you asked for";
  for (const [what, ids, idsOf] of [
    ["zone", zones, zonesOf],
    ["room", rooms, (s: ZonesAndRooms) => roomsIn(s, [])],
  ] as const) {
    const have = idsOf(view);
    const id = ids.find((x) => !have.includes(x));
    if (id === undefined) continue;
    const others = levels.filter((l) => idsOf(l).includes(id)).map((l) => l.level);
    if (others.length > 0) return `unknown ${what} "${id}"${on}: it is on level ${echoList(others)}; ${advice}`;
    const has = on ? `level ${inView}` : "plan";
    return `unknown ${what} "${id}"${on}${didYouMean(id, have)} (${has} has ${have.length}: ${echoList(have)})`;
  }
  const inZones = roomsIn(view, zones);
  const out = rooms.find((r) => !inZones.includes(r));
  return `room "${out}"${on} is not in zone ${echoList(zones)}${fits ? `; ${advice}` : ""} (${inZones.length} there: ${echoList(inZones)})`;
}

export { DESCRIBE_KEYS };

/** Why a `--waste` value is refused, or `null` when it is a percentage `describe()` takes. */
function wasteError(w: number): string | null {
  return Number.isFinite(w) && w >= 0 && w <= MAX_WASTE_PCT
    ? null
    : `--waste takes a percentage from 0 to ${MAX_WASTE_PCT} (e.g. --waste 10)`;
}

/**
 * `describe --zone west,east` — read one wing/department of a zoned plan.
 *
 * A zone is a DECLARED grouping with no geometry of its own, so this is defined entirely
 * in terms of the rooms the zone lists (nested zones roll up — see `ZoneSummary`): it
 * resolves the selection to member room ids and then narrows exactly as `--room` does, so
 * the two filters can never disagree about what "the elements touching these rooms" means.
 * `zones` itself narrows to the selected zones and anything nested inside them.
 *
 * A DISPLAY filter like every other: `ok`, `diagnostics` and the exit code still come from
 * the whole plan.
 */
function narrowToZones(s: SceneSummary, paths: string[]): SceneSummary {
  const want = new Set(paths);
  const inSelection = (p: string): boolean => want.has(p) || paths.some((sel) => p.startsWith(`${sel}.`));
  const roomIds = [...new Set((s.zones ?? []).filter((z) => want.has(z.path)).flatMap((z) => z.rooms))];
  return { ...describeRooms(s, roomIds), zones: (s.zones ?? []).filter((z) => inSelection(z.path)) };
}

export function cmdDescribe(args: Args, io: CliIo): number {
  // Narrowing flags are validated BEFORE any work: a typo'd room id or key is a
  // usage error (exit 3), not a silently empty result.
  const selected = args.select === undefined ? null : csv(args.select);
  if (selected?.length === 0) return usageError(io, "--select needs at least one field");
  const badKey = unknownDescribeKey(selected ?? []);
  if (badKey) {
    const hint = badKey.suggestion === undefined ? "" : ` (did you mean "${badKey.suggestion}"?)`;
    return usageError(io, `unknown --select key "${badKey.key}"${hint} (available: ${echoList(badKey.available)})`);
  }
  const wantRooms = args.room === undefined ? null : csv(args.room);
  if (wantRooms?.length === 0) return usageError(io, "--room needs at least one room id");
  const wantZones = args.zone === undefined ? null : csv(args.zone);
  if (wantZones?.length === 0) return usageError(io, "--zone needs at least one zone");
  // `--facts` names opt-in derived facts; like `--select`, an unknown name is a usage error.
  const facts = args.facts === undefined ? [] : csv(args.facts);
  if (args.facts !== undefined && !facts.length) return usageError(io, "--facts needs at least one fact");
  const given = new Set<string>();
  for (const f of facts) {
    if (!(DESCRIBE_FACTS as readonly string[]).includes(f)) {
      return usageError(
        io,
        `unknown --facts name "${f}"${didYouMean(f, DESCRIBE_FACTS)} (available: ${echoList(DESCRIBE_FACTS)})`,
      );
    }
    given.add(f);
  }
  // An opt-in fact is absent unless computed, so selecting one without asking for it would
  // silently print nothing — a usage error with the fix, rather than an empty answer.
  const needed = new Set<string>();
  for (const k of selected ?? []) {
    if ((DESCRIBE_FACTS as readonly string[]).includes(k)) needed.add(k);
  }
  const missingSelection = [...needed].some((k) => !given.has(k));
  const missingWaste = args.waste !== undefined && !given.has("quantities");
  if (missingSelection || missingWaste) {
    if (missingWaste) needed.add("quantities");
    for (const f of given) needed.add(f);
    const action = args.facts === undefined ? "add" : "replace the existing --facts list with";
    const flag = missingSelection ? "--select" : "--waste";
    return usageError(io, `${flag} requires more facts, ${action} --facts ${[...needed].join(",")}`);
  }
  // The same for the sources, which a flag of their own asks for.
  if (selected?.includes(SOURCES_KEY) && !args.sources)
    return usageError(io, `--select ${SOURCES_KEY} requires --sources, add it`);
  // `--waste` feeds the quantities fact alone; asked for without it, it would silently do nothing.
  if (args.waste !== undefined) {
    const bad = wasteError(args.waste);
    if (bad) return usageError(io, bad);
  }

  return withSource(io, args, (source, input) => {
    const full = describeForLevel(
      source,
      {
        captionAreaBasis: args.json,
        netFloorRings: args.json && facts.includes("quantities"),
        world: makeNodeWorld(baseDirOf(io, input)),
        ...(facts.length > 0 ? { facts: facts as DescribeFact[] } : {}),
        ...(args.sources ? { sources: true } : {}),
        ...(args.waste !== undefined ? { wastePct: args.waste } : {}),
      },
      args.level,
    );

    // A plan that failed to resolve has no rooms to narrow: report ITS diagnostics
    // rather than a misleading `unknown room` (the room list is empty for a reason).
    let summary = full;
    let filtered = false;
    // `--level` is applied FIRST: it picks which storey the rest of the read is about, so a
    // following `--room` narrows within that storey rather than across floors.
    if (args.level !== undefined && full.ok) {
      const have = (full.levels ?? []).map((l) => l.level);
      if (!have.includes(args.level)) {
        return usageError(
          io,
          have.length === 0
            ? `--level ${args.level} was given but this plan declares no \`level\` blocks (it is single-storey) — drop --level`
            : `unknown --level ${args.level} (plan has ${echoList(have)})`,
        );
      }
      summary = describeLevel(full, args.level);
      filtered = true;
    }
    // `--zone` sits between `--level` and `--room`: it picks the wing, `--room` may then
    // pick rooms within it. Both are looked up before either narrows.
    if (summary.ok && (wantZones || wantRooms)) {
      if (wantZones && !(full.levels ?? [full]).some((l) => zonesOf(l).length > 0))
        return usageError(
          io,
          `--zone ${wantZones[0]} was given but this plan declares no \`zone\` blocks — drop --zone`,
        );
      const refusal = notInView(full, summary, args.level, wantZones ?? [], wantRooms ?? []);
      if (refusal) return usageError(io, refusal);
      if (wantZones) summary = narrowToZones(summary, wantZones);
      if (wantRooms) summary = describeRooms(summary, wantRooms);
      filtered = true;
    }

    if (args.json) {
      const base: Record<string, unknown> = {
        ...summary,
        diagnostics: summary.diagnostics.map((d) => diagnosticToJson(source, d)),
      };
      const shaped = selected ? describeKeys(base, selected) : base;
      // The markers ride OUTSIDE `--select` — a narrowed read must always be able to
      // tell that it is narrowed.
      emitJson(
        io,
        filtered
          ? {
              ...shaped,
              filtered: true,
              ...(wantZones ? { selected_zones: wantZones } : {}),
              ...(wantRooms ? { selected_rooms: wantRooms } : {}),
              ...(args.level !== undefined ? { selected_level: args.level } : {}),
            }
          : shaped,
      );
    } else if (!summary.ok) {
      emitDiagnosticsHuman(io, source, summary.diagnostics, args.quiet);
      if (!args.quiet) io.stderr.write("✗ could not describe (plan has errors)\n");
    } else {
      const storey = args.level !== undefined ? ` [level ${args.level}]` : "";
      const levels = full.levels ?? [];
      const roomsArea = (rooms: number, m2: number): string => `${rooms} room(s), ${m2} m²`;
      // RM9.2: on two or more storeys the building's figures lead, then the storey's, by level.
      const inView = levels.find((l) => l.level === (args.level ?? levels[0]?.level));
      const head =
        levels.length > 1 && inView
          ? `${summary.plan} — ${levels.length} levels, ${roomsArea(
              levels.reduce((n, l) => n + l.totals.rooms, 0),
              full.totals.floor_area_all_levels_m2!,
            )}; level ${inView.level}${inView.name !== undefined ? ` "${inView.name}"` : ""}: `
          : `${summary.plan}${storey} — `;
      // With room/zone filters count only the displayed rooms, even on a selected level.
      const ground = closedGroundNote(summary);
      const omitted = adjacencyOmittedNote(wantRooms || wantZones ? { rooms: summary.rooms } : summary, "cli");
      const lines = [
        `${head}${roomsArea(summary.totals.rooms, summary.totals.floor_area_m2)}${filtered ? ` (showing ${summary.rooms.length})` : ""}`,
        ...summary.rooms.map(
          (r) =>
            `  ${r.id}${r.label ? ` "${r.label}"` : ""}: ${r.area_m2} m²${r.adjacent.length ? ` — adj: ${r.adjacent.join(", ")}` : ""}`,
        ),
        ...(omitted ? [omitted] : []),
        ...(ground ? [ground] : []),
        ...(summary.levels ?? [summary]).flatMap((s) =>
          s.access.open_runs_omitted
            ? [
                `access${"level" in s ? ` on level ${s.level}` : ""}: which rooms are reached omitted, too many demolished walls to read (step budget)`,
              ]
            : [],
        ),
        ...(summary.levels ?? [summary]).flatMap((s) =>
          s.circulation?.sides_omitted
            ? [
                `circulation${"level" in s ? ` on level ${s.level}` : ""}: the walls and columns beside the halls were too many to read, so a walk may be narrower (budget)`,
              ]
            : [],
        ),
        ...(summary.levels ?? [summary]).flatMap((s) =>
          s.circulation?.ways_around_omitted
            ? [
                `circulation${"level" in s ? ` on level ${s.level}` : ""}: no wider way around the passages demolished walls leave was looked for, too many cells to read (budget)`,
              ]
            : [],
        ),
        ...factLines(summary),
      ];
      io.stdout.write(lines.join("\n") + "\n");
    }
    return summary.ok ? EXIT.OK : EXIT.USER;
  });
}

/** One compact human line per requested opt-in fact (`--facts` without `--json`). */
function factLines(s: SceneSummary): string[] {
  const out: string[] = [];
  if (s.symmetry?.omitted) out.push("symmetry: omitted (step budget)");
  else if (s.symmetry) {
    const g = (l: LayerSymmetry | null): string =>
      l === null ? "—" : `${l.group}${l.axis ? ` ${l.axis}` : ""}${l.axes ? ` ${l.axes.join("/")}` : ""}`;
    const { shell, rooms, full } = s.symmetry.layers;
    out.push(`symmetry: shell ${g(shell)} · rooms ${g(rooms)} · full ${g(full)}; repeats ${s.symmetry.repeats.length}`);
  }
  if (s.syntax?.omitted) out.push("syntax: omitted (step budget)");
  else if (s.syntax) out.push(`syntax: k=${s.syntax.k} cycleRank=${s.syntax.cycleRank}`);
  if (s.depends) {
    const linked = s.depends.elements.filter(
      (e) =>
        e.on.length > 0 ||
        e.params.length > 0 ||
        e.axes.length > 0 ||
        e.hostWallId !== undefined ||
        e.hostWallIds !== undefined,
    ).length;
    // The top level repeats the lowest storey; a plan's rows run out on any of them (RM9.513).
    const storeys = s.levels ? s.levels.flatMap((l) => l.depends ?? []) : [s.depends];
    const unlisted = storeys.flatMap((d) => [...d.elements, ...d.derived_walls]).filter((r) => r.omitted).length;
    out.push(
      `depends: ${linked} of ${s.depends.elements.length} element(s) depend on another id, a name, an axis or a host wall; ${s.depends.derived_walls.length} derived wall(s)${s.depends.unknown ? `; ${s.depends.unknown.length} element(s) whose dependencies are unknown (depends.unknown gives why)` : ""}${unlisted > 0 ? `; ${unlisted} row(s) without their lists (step budget; each says omitted)` : ""} (--json for the lists)`,
    );
  }
  if (s.provenance) {
    // Every figure is the whole plan's: the top level repeats the lowest storey (or is the one
    // `--level` kept), so each storey is counted once.
    const storeys = s.levels ? s.levels.flatMap((l) => l.provenance ?? []) : [s.provenance];
    const rows = storeys.flatMap((p) => p.elements);
    const count = (how: string): number => rows.filter((e) => e.how === how).length;
    const walls = storeys.reduce((n, p) => n + p.derived_walls.length, 0);
    const hints = storeys.reduce((n, p) => n + (p.hints?.length ?? 0), 0);
    out.push(
      `provenance: ${rows.length} element(s)${storeys.length > 1 ? ` on ${storeys.length} storeys` : ""}: ${count("literal")} at written numbers, ${count("computed")} computed, ${count("relative")} relative, ${count("derived")} derived${count("unknown") > 0 ? `, ${count("unknown")} unknown` : ""}; ${walls} derived wall(s); ${hints} room(s) a relation would place exactly${storeys.some((p) => p.omitted) ? "; lists omitted on some rows (step budget)" : ""} (--json for the rows)`,
    );
  }
  if (s.sources) {
    const storeys = s.levels ? s.levels.flatMap((l) => l.sources ?? []) : [s.sources];
    const rows = storeys.flatMap((p) => p.elements);
    const repeats = rows.filter((e) => e.repeats).length;
    const files = new Set(rows.flatMap((e) => e.file ?? [])).size;
    const unknown = rows.filter((e) => e.written_as === "unknown").length;
    out.push(
      `sources: ${rows.length} element(s)${storeys.length > 1 ? ` on ${storeys.length} storeys` : ""}, ${repeats} from a statement in a loop or a component${files > 0 ? `, ${files} imported file(s)` : ""}${unknown > 0 ? `, ${unknown} whose statement is not known` : ""}${storeys.some((p) => p.omitted) ? "; some rows have no span (step budget)" : ""} (--json for the spans)`,
    );
  }
  if (s.clearances) {
    const c = s.clearances;
    out.push(
      `clearances: ${c.wcs.length} WC(s), ${c.tall_units.length} tall unit(s), ${c.low_units ? `${c.low_units.length} low unit(s) against a floor-length window, ` : ""}${c.hobs.length} hob(s), ${c.doorways.length} doorway(s), ${c.stairs === null ? "stairs not measured (budget)" : `${c.stairs.length} stair(s)`} measured${c.furniture ? `; ${c.furniture.length} piece(s) of furniture, each with the catalogue's front clearance where it lists one (a listed number, not a measure)` : ""} (--json for the figures)`,
    );
  }
  if (s.quantities) {
    const q = s.quantities;
    const centre = q.walls.reduce((n, w) => n + w.length_centreline_mm, 0);
    out.push(
      `quantities: ${q.walls.length} wall categor${q.walls.length === 1 ? "y" : "ies"}, ${fmt2(centre)} mm of wall centreline, ${q.rooms.length} room(s), ${q.doors.reduce((n, d) => n + d.count, 0)} door(s), ${q.windows.reduce((n, w) => n + w.count, 0)} window(s) (--json or \`${CLI_NAME} takeoff\` for the figures)`,
    );
  }
  if (s.stairs) {
    const winders = s.stairs.reduce((n, st) => n + st.landings.filter((l) => l.winders !== undefined).length, 0);
    out.push(
      `stairs: ${s.stairs.length} stair(s), ${s.stairs.reduce((n, st) => n + st.risers, 0)} riser(s) drawn${winders > 0 ? `, ${winders} winder landing(s)` : ""} (--json for the figures)`,
    );
  }
  if (s.walls) {
    const derived = s.walls.filter((w) => w.source === "rooms").length;
    // A run `open between` voids over its whole clear span is a row with nothing built along it.
    const open = s.walls.filter((w) => w.open?.whole).length;
    out.push(
      s.walls.length === 0
        ? "walls: none drawn on this storey"
        : `walls: ${s.walls.length} wall(s) as drawn, ${derived === 0 ? "none derived by `walls from rooms`" : `${derived} derived by \`walls from rooms\``}${open > 0 ? `, ${open} of them open over the whole clear span (\`open between\`: no wall built there)` : ""} (--json for the rows)`,
    );
  }
  // Human output normally only gives the lowest storey's figures. Report an
  // omission even when it occurred higher up and the lowest floor is complete.
  if (s.stairs || s.symmetry || s.syntax) {
    for (const storey of s.levels ?? [s]) {
      const where = "level" in storey ? ` on level ${storey.level}` : "";
      if (storey.symmetry?.omitted && !s.symmetry?.omitted) out.push(`symmetry${where}: omitted (step budget)`);
      if (storey.syntax?.omitted && !s.syntax?.omitted) out.push(`syntax${where}: omitted (step budget)`);
      if (storey.stairs?.some(({ under_roof: r }) => r && "omitted" in r && r.omitted === "budget"))
        out.push(`stairs${where}: roof headroom omitted (step budget)`);
    }
  }
  if (s.headroom) {
    const measured = s.headroom.rooms.filter((r) => r.bands).length;
    const lines = s.headroom.rooms.reduce((n, r) => n + (r.lines?.length ?? 0), 0);
    out.push(
      `headroom: ${measured} of ${s.headroom.rooms.length} room(s) measured under a lining, ${lines} line(s) at ${s.headroom.thresholds_mm.join("/")} mm (--json for the figures)`,
    );
  }
  if (s.woflv) pushAll(out, woflvLines(s.woflv));
  if (s.egress?.omitted)
    out.push(
      s.egress.omitted === "budget"
        ? "egress: omitted (step budget)"
        : "egress: omitted (a storey has too many walls to tell what they close in)",
    );
  else if (s.egress) {
    const e = s.egress;
    const two = e.rooms.filter((r) => r.second_route).length;
    const none = e.rooms.filter((r) => r.hops === null).length;
    const bare = (e.not_walked ?? []).filter((n) => n.reason === "no-ground-drawn").length;
    const free = e.rooms.filter((r) => r.second_route && r.next_must_pass === null).length;
    out.push(
      `egress: ${e.rooms.length} room(s), ${e.exits.length} way(s) out: ${two} room(s) with a second route that shares no door (${free} of them with no room on both), ${e.rooms.length - two - none} with one route, ${none} with none${e.not_walked ? `; ${e.not_walked.length} connector(s) or shaft(s) not walked` : ""}${bare > 0 ? `, ${bare} of them outside door(s) on an upper storey with no ground drawn outside` : ""} (--json for what each room must pass and its routes)`,
    );
  }
  return out;
}

/** The `woflv` fact as text: a head line, a line per room and the totals, each withheld figure with its reason. */
function woflvLines(f: WoflvFacts): string[] {
  const bands = (b: { from_2_m2?: number; from_1_to_2_m2?: number; under_1_m2?: number }): string =>
    `from 2 m ${b.from_2_m2} m², 1–2 m ${b.from_1_to_2_m2} m², under 1 m ${b.under_1_m2} m²`;
  const counted = f.rooms.filter((r) => r.counted_m2 !== undefined).length;
  const t = f.totals;
  const left =
    f.totals_withheld === "overlap"
      ? `overlapping rooms: ${f.overlapping_rooms!.join(", ")}`
      : f.totals_withheld === "rooms"
        ? `rooms: ${f.withheld_rooms!.join(", ")}`
        : "budget: overlapping rooms not known";
  return [
    `woflv (${f.profile}): ${counted} of ${f.rooms.length} room(s) counted`,
    ...f.rooms.map(
      (r) =>
        `  ${r.id}: ${r.bands ? bands(r.bands) : "not measured"}; ${
          r.counted_m2 !== undefined
            ? `counted ${r.counted_m2} m²`
            : `counted withheld (${r.withheld}${r.withheld_by?.length ? `: ${r.withheld_by.join(", ")}` : ""})`
        }`,
    ),
    `  totals: ${t.from_2_m2 !== undefined ? bands(t) : `bands withheld (${left})`}; ${
      t.counted_m2 !== undefined ? `counted ${t.counted_m2} m²` : `counted withheld (${left})`
    }`,
  ];
}

// ---------------------------------------------------------------------------
// `takeoff` — the quantities block as a table (preview-and-remodel B4, D9).
// ---------------------------------------------------------------------------

/** The formats `takeoff --format` writes. */
const TAKEOFF_FORMATS = ["csv", "md"] as const;

/** A Markdown table: the header row from `cols`, one row per object, `|` escaped. */
function mdTable(cols: readonly string[], rows: ReadonlyArray<Record<string, number | string | undefined>>): string[] {
  // Backslashes first, so a `\` in a value can never turn the escape of a following `|` into a
  // literal backslash and a live column break.
  const esc = (s: string): string => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
  return [
    `| ${cols.join(" | ")} |`,
    `| ${cols.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${cols.map((c) => esc(cell(r[c], c))).join(" | ")} |`),
  ];
}

/** The columns a list of rows carries, in first-seen order (an absent figure is no column). */
const columnsOf = (rows: readonly object[]): string[] => [...new Set(rows.flatMap((r) => Object.keys(r)))];

function takeoffMd(plan: string, storeys: ReadonlyArray<{ title?: string; q: QuantityFacts }>): string {
  const out = [
    `# Takeoff: ${plan}`,
    "",
    "Geometric quantities measured from the plan; each column's convention is in its name.",
  ];
  const split = storeys.some(({ q }) => q.walls.some((w) => w.status !== undefined));
  for (const { title, q } of storeys) {
    const h = title ? `## ${title}: ` : "## ";
    // A demolition row can precede the first row with a face length or area.
    const wallCols = columnsOf(q.walls).filter((c) => c !== "status");
    if (split) wallCols.push("status");
    pushAll(out, ["", `${h}walls`, "", ...mdTable(wallCols, q.walls as unknown as Record<string, number | string>[])]);
    if (q.faces_omitted) out.push("", `Face lengths omitted: ${q.faces_omitted}.`);
    pushAll(out, ["", `${h}rooms`, "", ...mdTable(columnsOf(q.rooms), q.rooms as unknown as Record<string, number>[])]);
    const floor = {
      floor_area_net_m2: q.floor_area_net_m2,
      ...(q.waste_pct !== undefined ? { waste_pct: q.waste_pct } : {}),
      ...(q.floor_area_with_waste_m2 !== undefined ? { floor_area_with_waste_m2: q.floor_area_with_waste_m2 } : {}),
    };
    pushAll(out, ["", `${h}floor`, "", ...mdTable(Object.keys(floor), [floor])]);
    pushAll(out, [
      "",
      `${h}doors`,
      "",
      // A size that no door here writes is no column, as in `schedule openings`.
      ...mdTable(
        ["kind", "width_mm", ...doorSizeColumns(q.doors), "count"],
        q.doors as unknown as Record<string, number>[],
      ),
    ]);
    pushAll(out, [
      "",
      `${h}windows`,
      "",
      ...mdTable(["width_mm", "count"], q.windows as unknown as Record<string, number>[]),
    ]);
  }
  return `${out.join("\n")}\n`;
}

export function cmdTakeoff(args: Args, io: CliIo): number {
  const format = args.format ?? "md";
  if (args.json && args.format !== undefined)
    return usageErrorFor(
      io,
      "takeoff",
      "--json writes the quantities as JSON; --format picks a table — give one of them",
    );
  if (!(TAKEOFF_FORMATS as readonly string[]).includes(format))
    return usageErrorFor(
      io,
      "takeoff",
      `unknown --format "${format}"${didYouMean(format, TAKEOFF_FORMATS)} (available: ${TAKEOFF_FORMATS.join(", ")})`,
    );
  if (args.waste !== undefined) {
    const bad = wasteError(args.waste);
    if (bad) return usageErrorFor(io, "takeoff", bad);
  }
  return withSource(io, args, (source, input) => {
    const s = takeoffSummary(source, { world: makeNodeWorld(baseDirOf(io, input)), wastePct: args.waste });
    if (!s.ok || !s.quantities) {
      if (args.json)
        emitJson(io, { ok: false, plan: s.plan, diagnostics: s.diagnostics.map((d) => diagnosticToJson(source, d)) });
      else {
        emitDiagnosticsHuman(io, source, s.diagnostics, args.quiet);
        if (!args.quiet) io.stderr.write("✗ could not take off (plan has errors)\n");
      }
      return EXIT.USER;
    }
    if (args.json) {
      const storeys = takeoffStoreys(s);
      emitJson(io, {
        ok: true,
        plan: s.plan,
        units: s.units,
        quantities: storeys[0]!.q,
        ...(s.levels
          ? {
              levels: storeys.map((st) => ({
                level: st.level,
                ...(st.name !== undefined ? { name: st.name } : {}),
                quantities: st.q,
              })),
            }
          : {}),
        diagnostics: s.diagnostics.map((d) => diagnosticToJson(source, d)),
      });
    } else if (format === "csv") {
      io.stdout.write(takeoffCsv(s));
    } else {
      io.stdout.write(
        takeoffMd(
          s.plan,
          takeoffStoreys(s).map((st) => ({
            ...(st.level !== undefined ? { title: `Level ${st.level}${st.name ? ` (${st.name})` : ""}` } : {}),
            q: st.q,
          })),
        ),
      );
    }
    return EXIT.OK;
  });
}

/**
 * A validated `--code`/`--severity` DISPLAY filter. It narrows what a caller READS,
 * never what the command DECIDES: {@link report} computes `ok` and the exit code from
 * the unfiltered diagnostic set before applying this. An agent that runs
 * `lint --code W_X` on a plan whose only problem is `E_Y` still gets exit 2.
 */
interface DiagFilter {
  codes?: Set<string>;
  severity?: "error" | "warning";
}
const filterActive = (f: DiagFilter): boolean => f.codes !== undefined || f.severity !== undefined;

const matchesFilter = (f: DiagFilter) => (d: Diagnostic) =>
  (f.codes === undefined || (d.code !== undefined && f.codes.has(d.code))) &&
  (f.severity === undefined || d.severity === f.severity);

/** Parse + validate `--code`/`--severity`, or return the emitted usage exit code. */
function parseDiagFilter(io: CliIo, args: Args): DiagFilter | CheckError {
  const f: DiagFilter = {};
  if (args.code !== undefined) {
    const codes = csv(args.code).map((c) => c.toUpperCase());
    if (!codes.length) return { exit: usageError(io, "--code needs at least one diagnostic code") };
    for (const c of codes) {
      if (!ERROR_CODES.includes(c)) {
        return {
          exit: usageError(
            io,
            `unknown diagnostic code "${c}"${didYouMean(c, ERROR_CODES)} — see \`${CLI_NAME} explain <CODE>\` or \`${CLI_NAME} manifest --json\` for all ${ERROR_CODES.length}`,
          ),
        };
      }
    }
    f.codes = new Set(codes);
  }
  if (args.severity !== undefined) {
    if (args.severity !== "error" && args.severity !== "warning") {
      return { exit: usageError(io, `unknown --severity "${args.severity}" (available: error, warning)`) };
    }
    f.severity = args.severity;
  }
  return f;
}

/**
 * Shared reporter for `validate` and `lint`: emit diagnostics, pick exit code.
 * `--strict` (alias `--fail-on-warning`) makes advisory warnings count toward failure
 * too — the gate a generator pipeline runs so it can't ship a plan that lint flagged.
 *
 * `filter` narrows only what is PRINTED. `e`/`w`/`ok` are computed from `diags` — the
 * unfiltered set — so a display filter can never turn a failing plan into exit 0.
 *
 * `coverage` (for lint or an unfinished expectation check) is APPENDED: a `coverage`
 * key after `diagnostics` in JSON, and in human mode one line on stderr when something was
 * skipped, nothing otherwise. Every byte before it is what it was without it.
 */
function report(
  io: CliIo,
  source: string,
  diags: Diagnostic[],
  args: Args,
  filter: DiagFilter = {},
  coverage?: Pick<LintCoverage, "families">,
  next?: NextItem | null,
  keeps?: readonly KeepResult[],
  staged?: Staged,
): number {
  const e = diags.filter((d) => d.severity === "error").length;
  const w = diags.length - e;
  const ok = e === 0 && (!args.strict || diags.every((d) => d.expectation));

  const active = filterActive(filter);
  const { shown, hidden } = diagnosticsForDisplay(diags, args.hideExpected, active ? matchesFilter(filter) : undefined);
  // PS7.6: the count and the codes, of the whole set like `ok`. A function of the diagnostics
  // alone, so `validate`'s `next` stays purely additive (test/cli-validate-next.test.ts).
  const summary = stagedSummary(diagnosticsSummary(diags), staged);

  if (args.json) {
    emitJson(
      io,
      {
        // First, so a reader who cuts the output short still sees the count and the codes.
        summary,
        ok,
        strict: args.strict ?? false,
        ...(active ? { filtered: true, total_diagnostics: diags.length } : {}),
        diagnostics: shown.map((d) => withStage(diagnosticToJson(source, d, WITH_RULE), staged?.stageOf(d))),
        hidden_expected: hidden,
        ...(coverage ? { coverage } : {}),
        // RM9.998: a strict pass says which checks it did not make.
        ...(args.strict && staged?.skippedChecks ? { skipped_checks: staged.skippedChecks } : {}),
        // PS7.1: only under `--stage`, before `keeps` and `next`.
        ...(staged?.at ? { at_stage: atStageJson(staged.at) } : {}),
        // ADR 0033: the plan's keeps, only when it declares one, before `next`.
        ...(keeps ? { keeps: keeps.map(keepValidateRow) } : {}),
        // `validate` only (PS5.3): appended LAST, so every byte before it is what it was; its own
        // `see` (AF43), the spec topics that teach its code, is last inside it.
        ...(next !== undefined ? { next: withSee(next) } : {}),
      },
      staged ? "verdict" : "source",
    );
  } else {
    // PS7.6: the first line of the report, only when there is something to count. The filter
    // note sits under it too, so the line cannot be read as describing the shown set.
    if ((diags.length || staged?.at) && !args.quiet) {
      const shownNote = active ? `  (display filter: showing ${shown.length} of ${diags.length} diagnostics)\n` : "";
      io.stderr.write(`${summary}\n${shownNote}\n`);
    }
    // Validate always passes stage metadata. The other caller, score, only reports errors here.
    const example = emitDiagnosticsHuman(io, source, shown, args.quiet, !staged);
    if (!args.quiet) {
      if (active) io.stderr.write(`  (display filter: showing ${shown.length} of ${diags.length} diagnostics)\n`);
      const skipped = coverage ? coverageLine({ unclassifiedRooms: [], ...coverage }) : null;
      if (skipped) io.stderr.write(`  ${skipped}\n`);
      if (next) io.stderr.write(`${nextLine(source, next)}\n`);
      if (staged?.at) io.stderr.write(`${stageLine(staged.at)}\n`);
      if (ok) io.stdout.write(`✓ ok${w ? ` (${w} warning${w === 1 ? "" : "s"})` : ""}\n`);
      else if (e === 0) io.stdout.write(`✗ ${w} warning${w === 1 ? "" : "s"} (--strict)\n`);
      else io.stdout.write(`✗ ${e} error${e === 1 ? "" : "s"}, ${w} warning${w === 1 ? "" : "s"}\n`);
      if (example) io.stderr.write(`${example}\n`);
      emitHiddenExpected(io, hidden);
    }
  }
  return ok ? EXIT.OK : EXIT.USER;
}

/**
 * What `validate` knows about stages (PS7.1). `stageOf` is always there on `validate`, so every
 * JSON diagnostic carries its `stage`; `at` only under `--stage`.
 */
interface Staged {
  stageOf: (d: Diagnostic) => AuthoringStage;
  /** The rule families that did not fully run, printed by `--strict --json`; absent when none ran. */
  skippedChecks?: readonly SkippedCheck[];
  /** `intent`: with `--intent`, the assertions of this stage or an earlier one (satisfied/total). */
  at?: {
    stage: AuthoringStage;
    held: number;
    clean: boolean;
    /** The north hint is `next` (RM1.2a); read by the human stage line only, never in JSON. */
    north?: boolean;
    intent?: { satisfied: number; total: number };
  };
}

/** A JSON object with its `stage` appended last (additive: every key before it is as it was). */
function withStage<T extends object>(j: T, stage: AuthoringStage | undefined): T {
  return stage === undefined ? j : { ...j, stage };
}

/** The summary under `--stage`: the stage first, the held-back count last; unchanged without it. */
function stagedSummary(line: string, staged: Staged | undefined): string {
  const at = staged?.at;
  if (!at) return line;
  const held = at.held ? ` (${plural(at.held, "later-stage finding")} held back)` : "";
  return `stage ${at.stage}: ${line}${held}`;
}

const atStageJson = (at: NonNullable<Staged["at"]>): Record<string, unknown> => ({
  stage: at.stage,
  held_back: at.held,
  clean: at.clean,
  ...(at.intent ? { intent: at.intent } : {}),
});

/** The human stage line (stderr): whether the stage is clean, and where to go next. */
function stageLine(at: NonNullable<Staged["at"]>): string {
  const after = AUTHORING_STAGES[AUTHORING_STAGES.indexOf(at.stage) + 1];
  const held = at.held ? `; ${plural(at.held, "later-stage finding")} held back` : "";
  if (!at.clean && after === undefined && at.north) {
    // The last stage, held by the north hint: there is nothing to advance to, and it is informational.
    return `  (stage ${at.stage} is the last: the north hint is informational; write \`north <dir>\` or \`north hidden\` to answer it)`;
  }
  if (!at.clean) return `  (stage ${at.stage}: fix what it shows before advancing${held})`;
  return after === undefined
    ? `  (stage ${at.stage} is clean, and it is the last)`
    : `  (stage ${at.stage} is clean: advance to --stage ${after}${held})`;
}

/**
 * The drafting stage's north hint (product roadmap RM1.2a). At `--stage drafting`, a plan that
 * writes no `north` statement has one `info` item for `next`: a plan with none still draws a north
 * arrow, pointing up the page, so the item says what the sheet assumes. It ranks after the
 * tiers from error to profile and above `taste` and the compile-channel `info` warnings
 * (`W_GRID_SNAPPED`), so `next` carries it for as long as it is outstanding. It is no
 * diagnostic, so `ok`, the exit code and the summary never move; but it keeps the stage from being
 * clean until it is answered, whatever ranks above it (a taste item included, though taste never
 * gates). A plan that writes any `north` (`north … hidden` too) gets nothing; `arch fmt` prints
 * `north` only where the plan writes it (RM1.2d), so formatting never answers it. `plan` is the
 * resolved plan's parse, present only when the plan resolves.
 */
const northUnstated = (stage: AuthoringStage | undefined, plan: PlanNode | undefined): boolean =>
  stage === "drafting" && plan !== undefined && plan.northSpan === undefined;

/** The north hint as a `next` item (see {@link northUnstated}). */
const NORTH_HINT: NextItem = {
  tier: "info",
  code: null,
  message: "The plan writes no `north`, so the sheet's north arrow assumes the top of the page is north.",
  hint: "Write `north up` (or `down`, `left`, `right`, or a bearing in degrees) to say which way north is, or `north hidden` to draw no arrow.",
};

/** `next`, with the north hint ranked after the tiers from error to profile and above taste and `info`. */
function draftingNext(input: NextInput, unstated: boolean): NextItem | null {
  const found = nextDiagnostic(input);
  if (!unstated) return found;
  const { taste: _taste, ...rest } = input;
  const gating = nextDiagnostic(rest);
  return gating === null || gating.tier === "info" ? NORTH_HINT : found;
}

/** The stage block at `--stage`: clean when no tier of `next` but taste has an item left and the
 *  north hint is not outstanding; `north` when the hint is `next` (read by the stage line). */
function stageAt(stage: AuthoringStage, held: number, input: NextInput, unstated: boolean) {
  const north = draftingNext(input, unstated) === NORTH_HINT;
  return { stage, held, clean: isClean(input) && !north, north };
}

/** A stage is clean when no tier of `next` but taste has an item left (taste never gates). */
function isClean(input: NextInput): boolean {
  const { taste: _taste, ...rest } = input;
  return nextDiagnostic(rest) === null;
}

/**
 * The human `next:` line (PS5.3), for stderr: tier, code, where, and what is wrong, then the
 * hint on a second, indented `= help:` line when there is one.
 */
function nextLine(source: string, n: NextItem): string {
  let where = "";
  if (n.file !== undefined) where = ` in ${n.file}`;
  else if (n.span) {
    const { line, col } = offsetToLineCol(source, n.span[0]);
    where = ` at ${line}:${col}`;
  }
  const head = `next (${n.tier}): ${n.code === null ? "" : `${n.code}${where}: `}${n.message}`;
  return n.hint ? `${head}\n  = help: ${n.hint}` : head;
}

export function cmdValidate(args: Args, io: CliIo): number {
  // Unknown profile names are bad usage (exit 3) before any work, as on `lint` and `score`.
  if (args.profile !== undefined && !LINT_PROFILE_NAMES.includes(args.profile)) {
    return usageError(
      io,
      `unknown lint profile "${args.profile}"${didYouMean(args.profile, LINT_PROFILE_NAMES)} (available: ${echoList(LINT_PROFILE_NAMES)})`,
    );
  }
  if (args.taste !== undefined && !TASTE_PROFILE_NAMES.includes(args.taste)) {
    return usageError(
      io,
      `unknown taste profile "${args.taste}"${didYouMean(args.taste, TASTE_PROFILE_NAMES)} (available: ${echoList(TASTE_PROFILE_NAMES)})`,
    );
  }
  // `--stage` with no value parses to no value at all: refused, never read as "no stage".
  if (Object.hasOwn(args, "stage") && (args.stage === undefined || args.stage === "")) {
    return usageError(io, `--stage needs a value: ${echoList(AUTHORING_STAGES)}`);
  }
  if (args.stage !== undefined && !isAuthoringStage(args.stage)) {
    return usageError(
      io,
      `unknown stage "${args.stage}"${didYouMean(args.stage, AUTHORING_STAGES)} (available: ${echoList(AUTHORING_STAGES)})`,
    );
  }
  const stage = args.stage as AuthoringStage | undefined;
  const filter = parseDiagFilter(io, args);
  if (isCheckError(filter)) return filter.exit;
  return withSource(io, args, (source, input) => {
    const world = makeNodeWorld(baseDirOf(io, input));
    // resolvePlan yields compile()'s parse, import and resolve diagnostics (toScene/renderSvg never
    // emit any) without paying for the render; the errors only `compile()` adds (a pen from its
    // options, the drawing budget) are not among them; lint() then reuses the warm
    // parse/resolve stage memos, so the whole command resolves once, renders never.
    const resolved = resolvePlan(source, { world });
    const { ir, levels } = resolved;
    // RM1.4b: `W_UNKNOWN_THEME` is compile()'s, and the CLI registers no theme, so it is THEMES's.
    const diagnostics = strictDiagnostics(withThemeWord(source, resolved.diagnostics), args.strict);
    // ADR 0033: the plan's keeps, measured by the same resolve (absent when it declares none).
    const keeps = ir ? keepResultsOf(ir, levels) : undefined;
    // `--profile` lints under the named advisory ruleset too, and its warnings are the ones
    // reported (as `lint --profile` reports them); the default run still ranks `next`.
    const {
      lint: lintDiags,
      profileLint,
      taste: tasteReport,
      coverage,
      skippedChecks,
    } = lintForValidation(source, {
      world,
      profile: args.profile,
      // Taste feeds next only. A plan with compile errors is never scored.
      taste: resolved.diagnostics.some((d) => d.severity === "error") ? undefined : args.taste,
    });
    const diags = [...diagnostics, ...(profileLint ?? lintDiags)];
    const nextInput: NextInput = {
      diagnostics,
      lint: lintDiags,
      ...(keeps ? { keeps } : {}),
      ...(profileLint ? { profileLint } : {}),
      ...(tasteReport ? { taste: tasteReport } : {}),
    };
    // `--graph` and/or `--intent` layer an intent check onto plain validate; both
    // blocks may appear in one call, and either failing gates the exit code. Plain
    // validate (neither flag) is `report`, byte-identical to before but for `next`.
    // PS7.1: every diagnostic's stage, read off its code (a broken hard keep off its measure).
    const kindOf = kindsOf(levels.length > 0 ? levels.map((l) => l.ir) : ir ? [ir] : []);
    const stageOf = (d: Diagnostic): AuthoringStage => diagnosticStage(d, keeps, kindOf);
    if (args.graph !== undefined || args.intent !== undefined)
      return reportWithChecks(io, source, diags, args, world, filter, nextInput, keeps, {
        coverage,
        skippedChecks,
        stage,
        stageOf,
        kindOf,
        plan: resolved.plan,
      });
    if (stage === undefined)
      return report(io, source, diags, args, filter, coverage, nextDiagnostic(nextInput), keeps, {
        stageOf,
        skippedChecks,
      });
    // `--stage`: the report, `next` and `ok` read the stage's view; errors always stay.
    const view = atStage(stage, diags, nextInput, kindOf);
    const unstated = northUnstated(stage, resolved.plan);
    const next = draftingNext(view.input, unstated);
    const at = stageAt(stage, view.held, view.input, unstated);
    return report(io, source, view.diagnostics, args, filter, coverage, next, keeps, {
      stageOf,
      skippedChecks,
      at,
    });
  });
}

/** An IO/usage error that a check-loader hit — the exit code is already emitted, so
 *  the caller just propagates it. Distinct from a resolved check result. */
interface CheckError {
  exit: number;
}
const isCheckError = (v: unknown): v is CheckError => isRecord(v) && typeof v.exit === "number";

/**
 * Read + parse a `--graph <graph.json>` file and compare it to the plan's compiled
 * connections: doors, cased openings, and stairs or lifts between storeys. The file is a bare adjacency dict (`{ "room": ["room", …] }`)
 * or wrapped under `input_graph`. On an IO/usage problem the message is written and the
 * exit code returned (as {@link CheckError}); otherwise the {@link GraphCheck} block.
 */
function loadGraphCheck(
  io: CliIo,
  source: string,
  graphPath: string,
  args: Args,
  world: World,
): GraphCheck | CheckError {
  let graphText: string;
  try {
    graphText = readFileSync(resolvePath(graphPath), "utf8");
  } catch {
    return { exit: ioError(io, `cannot read graph file ${graphPath}`, args.json) };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(graphText);
  } catch (e) {
    return { exit: usageError(io, `invalid --graph JSON: ${(e as Error).message}`) };
  }
  // Accept a bare adjacency dict or a `{ input_graph: {…} }` wrapper.
  const intentRaw = isRecord(raw) && isRecord(raw.input_graph) ? raw.input_graph : raw;
  if (!isRecord(intentRaw)) {
    return {
      exit: usageError(io, "--graph must be an adjacency object { room: [neighbours] } (optionally under input_graph)"),
    };
  }
  const rows: [string, string[]][] = [];
  for (const [k, v] of Object.entries(intentRaw)) {
    if (!Array.isArray(v))
      return { exit: usageError(io, `--graph: ${JSON.stringify(k)} must be an array of neighbouring rooms`) };
    const bad = v.findIndex((x) => typeof x !== "string");
    if (bad !== -1) {
      const path = `${intentRaw === raw ? "" : "input_graph"}[${JSON.stringify(displayName(k))}][${bad}]`;
      const error = `--graph: ${path} must be a string`;
      if (!args.json) return { exit: usageError(io, error) };
      emitJson(io, { ok: false, error }, "arguments");
      return { exit: EXIT.USAGE };
    }
    rows.push([k, v]);
  }
  // `fromEntries` defines each key, where an assignment to `__proto__` would drop the room.
  return checkGraph(source, Object.fromEntries(rows), { world });
}

/**
 * Read + parse an intent JSON file (`--intent`/`--brief`) into a validated {@link Intent}.
 * Mirrors {@link loadGraphCheck}'s error ladder: an unreadable file → IO error (exit 1); a
 * JSON syntax error or an `intentFromJson` shape error → usage error (exit 3) listing the
 * pathed messages. `flag` names the option in the messages.
 */
function loadIntent(io: CliIo, intentPath: string, flag: string, args: Args): Intent | CheckError {
  let text: string;
  try {
    text = readFileSync(resolvePath(intentPath), "utf8");
  } catch {
    return { exit: ioError(io, `cannot read intent file ${intentPath}`, args.json) };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { exit: usageError(io, `invalid ${flag} JSON: ${(e as Error).message}`) };
  }
  const { intent, errors } = intentFromJson(raw);
  if (intent === null) return { exit: usageError(io, `invalid ${flag}: ${errors.join("; ")}`) };
  return intent;
}

/** The agent-facing projection of a single intent violation (the predicate objects
 *  are dropped — `maxM2` can be `Infinity`, which `JSON.stringify` would null). */
const violationJson = (v: IntentCheckResult["violations"][number]): Record<string, unknown> => ({
  code: v.code,
  message: v.message,
  gate: v.gate,
  // `E_INTENT_INFEASIBLE` only, appended after the other keys, so every other violation prints
  // the same bytes as before.
  ...(v.conflicts ? { conflicts: v.conflicts } : {}),
});

/** The brief-bound measure rows (PS4.4), present on the intent block only when the intent
 *  asserts one, so every other `--json` payload is byte-identical. */
const measuresJson = (r: IntentCheckResult): Record<string, unknown> => (r.measures ? { measures: r.measures } : {});

/** One human line per brief-bound measure: what, the value, the residual, the verdict. */
function measureLine(m: NonNullable<IntentCheckResult["measures"]>[number]): string {
  const unit = m.unit === "m2" ? " m²" : " mm";
  // A clear span is judged to half a micrometre, so it is printed in full.
  const num = m.path.endsWith("/clearSpanMm") ? plainDigits : fmt2;
  const sign = (n: number): string => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : "0");
  const body =
    m.measured && m.residual
      ? `${m.measured.map(num).join(" × ")}${unit}${m.turned ? " (turned)" : ""}, residual ${m.residual.map(sign).join(" × ")}${unit}`
      : `unmeasured (${m.level !== undefined ? `level ${m.level}: ` : ""}${m.clearSpanIssue ?? m.reason})`;
  return `  measure ${m.path}: ${m.what} ${body} · ${m.pass ? "ok" : "miss"}\n`;
}

/**
 * `validate --graph`/`--intent` — normal validate plus an optional graph-adjacency
 * comparison and/or an intent check. Both blocks may appear together (`--graph` and
 * `--intent` compose). Base diagnostics behave exactly as plain validate; a graph
 * mismatch or a failing intent GATE additionally fails the command (exit 2). `--feedback`
 * appends the deterministic per-violation correction prompts to the intent block.
 *
 * `filter` is the same DISPLAY-only narrowing {@link report} applies: the diagnostic
 * counts that feed `ok` and the exit code are taken from the unfiltered `diags`.
 */
function reportWithChecks(
  io: CliIo,
  source: string,
  diags: Diagnostic[],
  args: Args,
  world: World,
  filter: DiagFilter,
  nextInput: NextInput,
  keeps: readonly KeepResult[] | undefined,
  stages: {
    coverage?: Pick<LintCoverage, "families">;
    skippedChecks?: readonly SkippedCheck[];
    stage?: AuthoringStage;
    stageOf: (d: Diagnostic) => AuthoringStage;
    kindOf: KindOf;
    plan?: PlanNode;
  },
): number {
  const loaded = args.graph !== undefined ? loadGraphCheck(io, source, args.graph, args, world) : undefined;
  if (isCheckError(loaded)) return loaded.exit;
  let graph: GraphCheck | undefined = loaded;

  let intentResult: IntentCheckResult | undefined;
  // What the check covered (AF31), read off the whole result; not under `--stage`, whose block
  // holds some assertions back, so its counts would not be this block's.
  let scope: IntentScope | undefined;
  if (args.intent !== undefined) {
    const it = loadIntent(io, args.intent, "--intent", args);
    if (isCheckError(it)) return it.exit;
    intentResult = validateIntent(source, it, { world });
    if (stages.stage === undefined) scope = intentScope(source, it, intentResult, { world });
  }

  // PS7.1 `--stage`: the stage's view of everything measured; errors always stay. A `--graph`
  // check reads the door graph, so before `openings` its block is held back with the rest.
  let at: Staged["at"];
  if (stages.stage !== undefined) {
    const view = atStage(
      stages.stage,
      diags,
      { ...nextInput, ...(intentResult ? { intent: intentResult } : {}), ...(graph ? { graph } : {}) },
      stages.kindOf,
    );
    diags = view.diagnostics;
    nextInput = view.input;
    intentResult = view.input.intent;
    graph = view.input.graph;
    at = {
      ...stageAt(stages.stage, view.held, view.input, northUnstated(stages.stage, stages.plan)),
      ...(view.intent ? { intent: view.intent } : {}),
    };
  }
  const feedback = intentResult && args.feedback ? feedbackForResult(intentResult) : undefined;

  const e = diags.filter((d) => d.severity === "error").length;
  const w = diags.length - e;
  const diagsOk = e === 0 && (!args.strict || diags.every((d) => d.expectation));
  const graphOk = graph ? graph.ok : true;
  const intentOk = intentResult ? intentResult.ok : true;
  const ok = diagsOk && graphOk && intentOk;

  const active = filterActive(filter);
  const { shown, hidden } = diagnosticsForDisplay(diags, args.hideExpected, active ? matchesFilter(filter) : undefined);
  // Weighs everything, like `ok`: a display filter never changes what comes next.
  const next = draftingNext(
    { ...nextInput, ...(intentResult ? { intent: intentResult } : {}), ...(graph ? { graph } : {}) },
    northUnstated(stages.stage, stages.plan),
  );

  const summary = stagedSummary(validateSummary(diags, ok), { stageOf: stages.stageOf, at });

  if (args.json) {
    const o: Record<string, unknown> = {
      summary,
      ok,
      strict: args.strict ?? false,
      ...(active ? { filtered: true, total_diagnostics: diags.length } : {}),
      diagnostics: shown.map((d) => withStage(diagnosticToJson(source, d, WITH_RULE), stages.stageOf(d))),
      hidden_expected: hidden,
      ...(stages.coverage ? { coverage: stages.coverage } : {}),
      ...(args.strict && stages.skippedChecks ? { skipped_checks: stages.skippedChecks } : {}),
    };
    if (graph) o.graph = graph;
    if (intentResult) {
      const block: Record<string, unknown> = {
        ok: intentResult.ok,
        satisfied: intentResult.satisfied,
        total: intentResult.total,
        subscores: intentResult.subscores,
        violations: intentResult.violations.map((v) => withStage(violationJson(v), violationStage(v))),
        ...measuresJson(intentResult),
      };
      if (feedback) block.feedback = feedback;
      // AF31: appended last, so every byte before it is what it was.
      if (scope) block.scope = scope;
      o.intent = block;
    }
    if (at) o.at_stage = atStageJson(at);
    if (keeps) o.keeps = keeps.map(keepValidateRow);
    // PS5.3: appended LAST, so every byte before it is what it was; `see` (AF43) last inside it.
    o.next = withSee(next);
    emitJson(io, o, "verdict");
  } else {
    // As in `report`: under `--stage` the summary line is always printed, so the stage is said.
    if ((diags.length || at) && !args.quiet) {
      const shownNote = active ? `  (display filter: showing ${shown.length} of ${diags.length} diagnostics)\n` : "";
      io.stderr.write(`${summary}\n${shownNote}\n`);
    }
    emitDiagnosticsHuman(io, source, shown, args.quiet);
    if (!args.quiet) {
      if (active) io.stderr.write(`  (display filter: showing ${shown.length} of ${diags.length} diagnostics)\n`);
      const skipped = stages.coverage && coverageLine({ unclassifiedRooms: [], ...stages.coverage });
      if (skipped) io.stderr.write(`  ${skipped}\n`);
      if (graph) {
        for (const id of graph.self_connections ?? []) io.stderr.write(`  ${selfConnectionLine(id)}\n`);
        for (const rm of graph.missing_rooms) io.stderr.write(`  graph: room "${rm}" not found in plan\n`);
        for (const r of graph.ambiguous_rooms ?? []) io.stderr.write(`  ${ambiguousRoomLine(r)}\n`);
        for (const [a, b] of graph.missing_connections) io.stderr.write(`  graph: missing connection ${a} — ${b}\n`);
        for (const [a, b] of graph.extra_connections) io.stderr.write(`  graph: unexpected connection ${a} — ${b}\n`);
        for (const [a, b] of graph.unread_connections ?? [])
          io.stderr.write(`  graph: connection ${a} — ${b} not checked: too many demolished walls to read\n`);
      }
      if (intentResult) {
        for (const m of intentResult.measures ?? []) io.stderr.write(measureLine(m));
        for (const v of intentResult.violations) io.stderr.write(`  ${v.code}: ${v.message}\n`);
        if (feedback) for (const f of feedback) io.stderr.write(`  ${f}\n`);
      }
      if (next) io.stderr.write(`${nextLine(source, next)}\n`);
      if (at) io.stderr.write(`${stageLine(at)}\n`);
      if (ok) {
        const extras: string[] = [];
        if (graph) extras.push("graph matches");
        if (intentResult) extras.push("intent satisfied");
        io.stdout.write(
          `✓ ok${w ? ` (${w} warning${w === 1 ? "" : "s"})` : ""}${extras.length ? `, ${extras.join(", ")}` : ""}\n`,
        );
      } else {
        const parts: string[] = [];
        if (e) parts.push(`${e} error${e === 1 ? "" : "s"}`);
        if (w) parts.push(`${w} warning${w === 1 ? "" : "s"}`);
        if (graph && !graph.ok) parts.push("graph mismatch");
        if (intentResult && !intentResult.ok) parts.push("intent violated");
        io.stdout.write(`✗ ${parts.join(", ")}\n`);
      }
      emitHiddenExpected(io, hidden);
    }
  }
  return ok ? EXIT.OK : EXIT.USER;
}

/**
 * `score <file.arch|-> --brief <intent.json>` — the continuous intent-satisfaction
 * METER (the H4 reward projection): reports satisfied/total, a scalar `score` in [0,1],
 * the four subscores, and the violations. It measures, it does NOT gate — a successful
 * measurement exits 0 even with failing assertions (`validate --intent` is the gate).
 * IO/usage problems still exit 1/3. `ok` mirrors the intent gate so a caller can still
 * read pass/fail, but never changes the exit code.
 */
export function cmdScore(args: Args, io: CliIo): number {
  if (args.taste !== undefined && args.brief !== undefined)
    return usageError(io, "score takes one of --brief <intent.json> and --taste <profile>, not both");
  if (args.taste !== undefined) return cmdScoreTaste(io, args, args.taste);
  if (args.brief === undefined) return usageError(io, "score needs --brief <intent.json> or --taste <profile>");
  return withSource(io, args, (source, input) => {
    const it = loadIntent(io, args.brief!, "--brief", args);
    if (isCheckError(it)) return it.exit;
    const world = makeNodeWorld(baseDirOf(io, input));
    const result = validateIntent(source, it, { world });
    // score = fraction of assertions satisfied (an empty intent scores a perfect 1),
    // rounded to 4 decimals so the meter is deterministic across runs.
    const score = result.total === 0 ? 1 : Math.round((result.satisfied / result.total) * 10000) / 10000;
    if (args.json) {
      emitJson(
        io,
        {
          ok: result.ok,
          satisfied: result.satisfied,
          total: result.total,
          score,
          subscores: result.subscores,
          violations: result.violations.map(violationJson),
          ...measuresJson(result),
          // AF31: what was checked, apart from the score; last, so every byte before it is unchanged.
          scope: intentScope(source, it, result, { world }),
        },
        "verdict",
      );
    } else if (!args.quiet) {
      const pct = Math.round(score * 100);
      io.stdout.write(`score ${result.satisfied}/${result.total} (${pct}%) · ${result.ok ? "ok" : "gated"}\n`);
      for (const v of result.violations) io.stderr.write(`  ${v.code}: ${v.message}\n`);
    }
    // The meter always exits 0 on a successful measurement, gated or not.
    return EXIT.OK;
  });
}

/**
 * `score <file.arch|-> --taste <profile>` — the TASTE meter (ADR 0032, PS5.1): a separate,
 * sourced score in [0, 1], capped at 0.5 while a validity-layer lint warning stands. Like the
 * intent meter it measures and never gates: a measurement exits 0 whatever the score. A plan
 * with compile errors exits 2 and prints them (the `lint` path); an unknown profile exits 3.
 */
function cmdScoreTaste(io: CliIo, args: Args, profile: string): number {
  if (!TASTE_PROFILE_NAMES.includes(profile)) {
    return usageError(
      io,
      `unknown taste profile "${profile}"${didYouMean(profile, TASTE_PROFILE_NAMES)} (available: ${echoList(TASTE_PROFILE_NAMES)})`,
    );
  }
  return withSource(io, args, (source, input) => {
    const world = makeNodeWorld(baseDirOf(io, input));
    const { diagnostics } = resolvePlan(source, { world });
    const errs = diagnostics.filter((d) => d.severity === "error");
    if (errs.length) return report(io, source, errs, args);
    const r = taste(source, { profile, world });
    if (args.json) emitJson(io, r, "verdict");
    else if (!args.quiet) printTaste(io, r);
    // The meter always exits 0 on a successful measurement: taste never gates.
    return EXIT.OK;
  });
}

/** The human taste report: one summary line on stdout, one line per criterion on stderr. */
function printTaste(io: CliIo, r: TasteReport): void {
  const w = r.coverage.weight;
  const score =
    r.score === null ? "not assessable" : `${r.score}${r.capped ? ` (capped; uncapped ${r.uncapped})` : ""}`;
  io.stdout.write(`taste ${r.profile}: ${score} · judged ${w.assessable}/${w.total} of the weight\n`);
  if (!r.validity.pass)
    io.stderr.write(
      `  validity: ${r.validity.warnings} warning${r.validity.warnings === 1 ? "" : "s"} (${r.validity.codes.join(", ")}) cap the score at 0.5\n`,
    );
  if (r.validity.drafting.warnings > 0)
    io.stderr.write(`  drafting (does not cap): ${r.validity.drafting.codes.join(", ")}\n`);
  if (r.advisory.length > 0)
    io.stderr.write(
      `  advisory, ${r.profile} only (does not cap): ${r.advisory.map((a) => `${a.code} ×${a.warnings}`).join(", ")} (see \`lint --profile ${r.profile}\`)\n`,
    );
  for (const c of r.criteria) {
    const head = `${c.id} ${c.name} ${c.score === null ? "—" : c.score}${c.advice ? ` ${c.advice}` : ""}`;
    io.stderr.write(`  ${head}: ${c.message}\n`);
  }
}

export function cmdLint(args: Args, io: CliIo): number {
  // An unknown profile is a bad-usage error like every other one: `error: …` on stderr,
  // exit 3, with a did-you-mean and the real profile names from LINT_PROFILE_NAMES (this
  // path used to hand-roll its own message and a bare `return 3`).
  if (args.profile !== undefined && !LINT_PROFILE_NAMES.includes(args.profile)) {
    return usageError(
      io,
      `unknown lint profile "${args.profile}"${didYouMean(args.profile, LINT_PROFILE_NAMES)} (available: ${echoList(LINT_PROFILE_NAMES)})`,
    );
  }
  if (args.rules) return cmdLintRules(args, io);
  const filter = parseDiagFilter(io, args);
  if (isCheckError(filter)) return filter.exit;
  return withSource(io, args, (source, input) => {
    const world = makeNodeWorld(baseDirOf(io, input));
    // The resolve errors alone, or the compile's furniture and theme words then lint()'s warnings,
    // with the coverage report of the same run: the one list `POST /check` reports too (CR10).
    const { diagnostics: diags, coverage } = lintFindings(source, {
      world,
      profile: args.profile,
      includeExpectationReason: !args.json && !args.quiet && !args.hideExpected,
    });
    return report(io, source, diags, args, filter, coverage);
  });
}

/**
 * `lint --rules [--profile X] [--json]`: the ruleset `lint` runs under that profile (none: the
 * default one), each key with its value, units and provenance (`effectiveRuleset`,
 * `src/lint/provenance.ts`). It reads no plan, so an input or a diagnostic option with it is bad
 * usage (exit 3). The caller has validated the profile. Exits 0.
 */
function cmdLintRules(args: Args, io: CliIo): number {
  const plan = args._.length > 0 ? `the plan ${args._[0]}` : undefined;
  const extra = [
    plan,
    args.code !== undefined ? "--code" : undefined,
    args.severity !== undefined ? "--severity" : undefined,
    args.strict ? "--strict" : undefined,
    args.hideExpected ? "--hide-expected" : undefined,
    args.importRoot !== undefined ? "--import-root" : undefined,
  ].filter((x): x is string => x !== undefined);
  if (extra.length > 0)
    return usageErrorFor(io, "lint", `--rules prints the ruleset and lints nothing; drop ${extra.join(", ")}`);
  const r = effectiveRuleset(args.profile);
  if (args.json) {
    emitJson(io, r);
    return 0;
  }
  // The list is the result, so it goes to stdout, and `--quiet` (stderr only) leaves it.
  // A `null` means something different per key (off, exempt, "the same as exitApproachMm"), and
  // its row's note says which (every null row has one), so the line prints the note beside it.
  const shown = (row: EffectiveRule): string =>
    typeof row.value === "number"
      ? fmtWritten(row.value)
      : row.value === null
        ? `null (${row.note ?? "no value"})`
        : String(row.value);
  io.stdout.write(`lint rules: ${r.profile ?? "default ruleset"} (${r.advisory})\n`);
  for (const row of r.rules) {
    const unit = row.units === "mm" || row.units === "m2" ? row.units : null;
    const value = `${shown(row)}${unit !== null && row.value !== null ? ` ${unit}` : ""}`;
    const where = row.document !== null ? ` · ${row.document}${row.clause !== null ? ` ${row.clause}` : ""}` : "";
    const edition = row.edition !== null ? ` (${row.edition})` : "";
    io.stdout.write(`  ${row.key} = ${value} [${row.verification}, ${row.from}]${where}${edition}\n`);
  }
  return 0;
}

/**
 * `arch impact <plan.arch> (--set NAME=value | --against old.arch)` (plan-soundness PS4.2):
 * the {@link impact} report between the plan and its twin. With `--set` the twin is the
 * plan with one top-level `let` overridden (`applyLetOverride`); with `--against` the plan is
 * the after side and the named file the before side. Exactly one is required (exit 3).
 *
 * A report is a measurement, so it exits 0 whatever broke (like `score`), except that a side that
 * does not parse exits 2 with its diagnostics; a refused `--set` is a deterministic user error
 * (exit 2, `E_SET_OVERRIDE`); an unreadable file exits 1.
 * `--lock <id,…>` (card B1) turns the report into a gate: exit 2 when a locked element changed
 * (`E_LOCKED_ELEMENT_CHANGED`), a lock was refused (`E_LOCK_UNNAMED`) or a side does not
 * resolve, so nothing could be checked. The check itself is `impact`'s (`src/lock.ts`).
 */
export function cmdImpact(args: Args, io: CliIo): number {
  const hasSet = args.set !== undefined;
  const hasAgainst = args.against !== undefined;
  if (hasSet === hasAgainst)
    return usageErrorFor(io, "impact", "impact needs exactly one of --set NAME=value and --against <old.arch>");
  if (args._[0] === "-" && args.against === "-")
    return usageErrorFor(io, "impact", "only one side of impact can be read from stdin");
  let setName = "";
  let setValue = "";
  if (hasSet) {
    const eq = args.set!.indexOf("=");
    setName = eq > 0 ? args.set!.slice(0, eq).trim() : "";
    setValue = eq > 0 ? args.set!.slice(eq + 1).trim() : "";
    if (setName === "" || setValue === "")
      return usageErrorFor(io, "impact", `--set takes NAME=value (e.g. --set W=4500), got "${args.set}"`);
  }
  const lock = args.lock !== undefined ? parseLockList(args.lock) : undefined;
  if (lock && lock.length === 0)
    return usageErrorFor(
      io,
      "impact",
      `--lock takes ids separated by commas (e.g. --lock entry,w1), got "${args.lock}"`,
    );
  return withSource(io, args, (source, input) => {
    const world = makeNodeWorld(baseDirOf(io, input));
    let before = source;
    let after = source;
    let set: { name: string; before: string; after: string } | undefined;
    if (hasSet) {
      const o = applyLetOverride(source, setName, setValue);
      if (!o.ok) {
        if (args.json) {
          const kind = o.diagnostics[0]?.code === "E_SET_OVERRIDE" ? "arguments" : "source";
          emitJson(io, { ok: false, diagnostics: o.diagnostics.map((d) => diagnosticToJson(source, d)) }, kind);
        } else emitDiagnosticsHuman(io, source, o.diagnostics, args.quiet);
        return EXIT.USER;
      }
      after = o.source;
      set = { name: o.name, before: o.before, after: o.after };
    } else {
      try {
        before = readInput(io, args.against!);
      } catch {
        return ioError(io, `cannot read ${args.against}`, args.json);
      }
    }
    // Each file resolves its `import`s against its own directory.
    const beforeWorld = hasAgainst ? makeNodeWorld(baseDirOf(io, args.against!)) : world;
    // A side that does not parse cannot be compared: exit 2 with its diagnostics, so a CI gate on
    // `impact` fails on a broken plan. (Resolve errors stay in `diagnostics.broke`.)
    for (const side of [before, after]) {
      const parseErrors = parse(side).diagnostics.filter((d) => d.severity === "error");
      if (parseErrors.length === 0) continue;
      if (args.json) emitJson(io, { ok: false, diagnostics: parseErrors.map((d) => diagnosticToJson(side, d)) });
      else emitDiagnosticsHuman(io, side, parseErrors, args.quiet);
      return EXIT.USER;
    }
    const report = impact(before, after, { world, beforeWorld, ...(lock ? { lock } : {}) });
    if (args.json) {
      // A failed lock on two resolved plans is a verdict, not a source or argument error.
      const { ok: resolved, ...rest } = report;
      const ok = resolved && (report.lock?.ok ?? true);
      const kind = set && report.coverage.storeys.before !== null ? "arguments" : "source";
      emitJson(io, { ok, ...(set ? { set } : {}), ...rest }, resolved ? "verdict" : kind);
    } else if (!args.quiet) {
      const head = set ? `${set.name}: ${set.before} → ${set.after}` : `${args.against} → ${input}`;
      // Where each changed locked element's statement stands on each side (line:col in its file).
      const where = (s: LockSpan | undefined, text: string, file: string): string => {
        if (!s) return "(none)";
        if (s.file !== undefined) return `${s.file} [${s.span[0]}, ${s.span[1]})`;
        const { line, col } = offsetToLineCol(text, s.span[0]);
        return `${file}:${line}:${col}`;
      };
      const beforeFile = hasAgainst ? args.against! : input;
      const afterFile = set ? `${input} (with --set)` : input;
      const spans = (report.lock?.violations ?? []).map(
        (v) => `  ${v.id}: ${where(v.before, before, beforeFile)} → ${where(v.after, after, afterFile)}`,
      );
      const lines = [head, ...report.summary];
      if (spans.length > 0) pushAll(lines, ["Locked elements that changed, before → after:", ...spans]);
      io.stdout.write(`${lines.join("\n")}\n`);
    }
    return report.lock && !report.lock.ok ? EXIT.USER : EXIT.OK;
  });
}

/**
 * `arch diff <a.arch> <b.arch>` (card RM2.2): what differs between two plans, `a` before and `b`
 * after, grouped by rooms, doors/windows/openings, furniture and walls, with how many of each did not
 * change ({@link diffReport}, a view of `impact`'s comparison). A report exits 0 whether or not the
 * plans differ; a side that does not parse or resolve exits 2 with its diagnostics; an unreadable
 * file exits 1. Each file resolves its `import`s against its own directory.
 */
export function cmdDiff(args: Args, io: CliIo): number {
  const [a, b] = args._;
  if (!a || !b || args._.length !== 2)
    return usageErrorFor(io, "diff", "diff needs two plans: diff <a.arch> <b.arch> (one may be `-` for stdin)");
  if (a === "-" && b === "-") return usageErrorFor(io, "diff", "only one side of diff can be read from stdin");
  const read = (path: string): string | null => {
    try {
      return readInput(io, path);
    } catch {
      return null;
    }
  };
  const before = read(a);
  if (before === null) return ioError(io, `cannot read ${a}`, args.json);
  const after = read(b);
  if (after === null) return ioError(io, `cannot read ${b}`, args.json);
  const worlds = [makeNodeWorld(baseDirOf(io, a)), makeNodeWorld(baseDirOf(io, b))] as const;
  // A side that does not parse or resolve cannot be compared: exit 2 with the errors of each such side,
  // each marked with its side (the report counts an error both sides share, it does not list it). The
  // comparison reuses these resolves.
  const failed = (["before", "after"] as const).flatMap((side, k) => {
    const source = k === 0 ? before : after;
    const errors = resolvePlan(source, { world: worlds[k]! }).diagnostics.filter((d) => d.severity === "error");
    return errors.length > 0 ? [{ side, path: k === 0 ? a : b, source, errors }] : [];
  });
  if (failed.length > 0) {
    if (args.json)
      emitJson(io, {
        ok: false,
        side: failed.length === 2 ? "both" : failed[0]!.side,
        diagnostics: failed.flatMap((f) => f.errors.map((d) => ({ side: f.side, ...diagnosticToJson(f.source, d) }))),
      });
    else
      for (const f of failed) {
        if (!args.quiet) io.stderr.write(`${f.path} (the ${f.side} plan) does not resolve:\n`);
        emitDiagnosticsHuman(io, f.source, f.errors, args.quiet);
      }
    return EXIT.USER;
  }
  const report = diffReport(before, after, { world: worlds[1], beforeWorld: worlds[0] });
  if (args.json) emitJson(io, report);
  else if (!args.quiet) io.stdout.write(`${[`${a} → ${b}`, ...report.summary].join("\n")}\n`);
  // Both sides resolved above, so the report compared them; `ok` is `impact`'s own, kept as the gate.
  return report.ok ? EXIT.OK : EXIT.USER;
}
