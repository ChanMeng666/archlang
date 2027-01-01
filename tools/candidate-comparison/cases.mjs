// The search space is exactly the edits below, on these single-storey plans.
import { readFileSync } from "node:fs";
import {
  applyLetOverride,
  compile,
  describe,
  impact,
  lintWithCoverage,
  parse,
  resolvePlan,
  strictDiagnostics,
  validateIntent,
} from "@chanmeng666/archlang";
import { compareAreas, netCoverage } from "./area.mjs";

const fixture = (name) => readFileSync(new URL(`example/${name}.arch`, import.meta.url), "utf8");
export const bedroom = fixture("window");
export const studio = fixture("studio");
const partition = fixture("span");

function edit(source, name, value) {
  const change = applyLetOverride(source, name, String(value));
  if (!change.ok) throw new Error(`Could not set ${name} to ${value}`);
  return change.source;
}

function check(original, source, fixed, softCode) {
  const drawing = compile(source);
  const plan = describe(source);
  const lint = lintWithCoverage(source);
  const findings = lint.diagnostics.filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? ""));
  const diagnostics = strictDiagnostics([...drawing.diagnostics, ...findings], true);
  if (!drawing.svg || !plan.ok) {
    return {
      facts: { diagnostics: diagnostics.map((d) => d.code), strict: false, lock: false },
      reasons: [],
      unknown: ["draft does not compile"],
    };
  }
  const { lock } = impact(original, source, { lock: fixed });
  const reasons = [];
  const unknown = [];
  if (!lint.coverage) unknown.push("lint coverage");
  if (!lock.checked || lock.refused.length || (!lock.ok && !lock.violations.length)) unknown.push("lock");
  for (const v of lock.violations) reasons.push(`${v.id}: ${v.detail}`);
  if (plan.levels?.length) unknown.push("expected a single unlevelled plan");
  for (const { code, severity } of diagnostics) {
    if (severity === "error" || (severity === "warning" && code !== softCode)) reasons.push(code);
  }
  return {
    plan,
    reasons,
    unknown,
    facts: {
      diagnostics: diagnostics.map((d) => d.code),
      strict:
        Boolean(drawing.svg && lint.coverage) &&
        !diagnostics.some((d) => d.severity === "error" || d.severity === "warning"),
      lock: lock.ok && lock.checked,
    },
  };
}

const paneX = (s) => resolvePlan(s).ir?.elements.find((e) => e.kind === "window" && e.id === "pane")?.at.x;
const initialX = paneX(bedroom);
const inventory = describe(bedroom).furniture;
const inventoryIds = new Set(inventory.map((item) => item.id));
const obstruction = "W_FURNITURE_OVER_WINDOW";

// The authority is supplied by the caller. The original list never grows with a trial draft.
export function inspectBedroom(source, { remove, rename, allowObstruction = false, maxMoveMm = 1500 } = {}) {
  const { plan, reasons, unknown, facts } = check(bedroom, source, ["entry"], allowObstruction ? obstruction : null);
  if (!plan) return { ...facts, reasons, unknown };
  const pane = plan.windows.find((w) => w.id === "pane");
  const x = paneX(source) ?? null;
  const moveMm = x === null ? null : Math.abs(x - initialX);
  if (!pane || !Number.isFinite(moveMm)) unknown.push("pane position");
  else {
    if (pane.facing !== "N" || pane.room !== "sleep" || pane.width !== 1200) reasons.push("north window changed");
    if (moveMm > maxMoveMm) reasons.push(`move ${moveMm} > ${maxMoveMm} mm`);
  }
  // Even with a removal grant, one original id cannot stand in for another.
  const collision = rename && inventoryIds.has(rename.to);
  if (collision) reasons.push(`rename target ${rename.to} already in inventory`);
  const missing = [];
  for (const item of inventory) {
    const id = !collision && rename?.from === item.id ? rename.to : item.id;
    if (!plan.furniture.some((f) => f.id === id && f.category === item.category && f.room === item.room)) {
      missing.push(item.id);
      if (remove !== item.id) reasons.push(`missing ${item.category} ${item.id}`);
    }
  }
  const pieces = plan.furniture.map((f) => f.id);
  return { ...facts, x, moveMm, pieces, missing, reasons, unknown };
}

export function windows(maxMoveMm = 1500) {
  return {
    inputs: [1500, 2500, 3300].map((x) => ({ id: `x=${x}`, x })),
    screen: ({ x }) => (Math.abs(x - initialX) > maxMoveMm ? "over move limit" : null),
    exact: ({ x }) => inspectBedroom(edit(bedroom, "pane_x", x), { maxMoveMm }),
  };
}

export function inventoryTrials() {
  const clear = edit(bedroom, "pane_x", 2500);
  const without = (s, id) =>
    s
      .split("\n")
      .filter((line) => !line.includes(`furniture id=${id} `))
      .join("\n");
  const extra = clear.replace(/\}(?=[^}]*$)/, "  furniture id=spare wardrobe at (3300,100) size 900x600 in sleep\n}");
  const renamed = clear.replace("id=closet", "id=robe");
  const trials = [
    ["keep", bedroom],
    ["drop-bed", without(clear, "chosen")],
    ["drop-wardrobe", without(bedroom, "closet")],
    ["reuse-bed-id", without(clear, "chosen"), { rename: { from: "chosen", to: "guest" } }],
    ["approved-bed-removal", without(clear, "chosen"), { remove: "chosen" }],
    ["approved-removal", without(bedroom, "closet"), { remove: "closet" }],
    ["rename", renamed],
    ["approved-rename", renamed, { rename: { from: "closet", to: "robe" } }],
    ["temporary", extra],
    ["restored", without(extra, "spare")],
    ["unmeasured", clear.replace("id=pane", "id=other")],
  ];
  return trials.map(([id, source, grant]) => {
    const facts = inspectBedroom(source, { allowObstruction: true, ...grant });
    // Show what a penalty-only comparison would have paid, even on disqualified drafts.
    const penalty = facts.missing
      ? 10 * facts.diagnostics.filter((code) => code === obstruction).length + 5 * facts.missing.length
      : null;
    return { id, grant: grant ?? null, ...facts, penalty };
  });
}

// On this 100 mm grid every net side is a multiple of 100 mm, so whole hundredths are exact.
const area = (plan, id) => Math.round(plan.rooms.find((r) => r.id === id)?.net_area_m2 * 100);
const before = describe(studio);
const hall = area(before, "r_hall");
const bath = area(before, "r_bath");
export const minGainM2 = 0.5;
const minGain = 100 * minGainM2;
const minClear = 2750;

/** `original` is what the locks compare with: the studio, or the studio with a rewrite that is granted. */
export function inspectStudio(source, original = studio) {
  const { plan, reasons, unknown, facts } = check(original, source, ["d_front", "w_main"]);
  if (!plan) return { ...facts, reasons, unknown };
  const gain = area(plan, "r_hall") - hall;
  const loss = bath - area(plan, "r_bath");
  const { measures } = validateIntent(source, {
    roomDimensions: [{ room: "r_main", clearSpanMm: { min: minClear, source: "Original living room minimum" } }],
  });
  const clearMm = measures?.find((m) => m.path === "/roomDimensions/0/clearSpanMm")?.measured?.[0];
  const keeps = plan.keeps?.filter((k) => k.form === "min clear" && k.targets[0] === "r_main");
  if (keeps?.length !== 1 || keeps[0].grade !== "hard" || keeps[0].measured_mm - keeps[0].residual_mm !== minClear) {
    reasons.push("original living room keep changed or missing");
  }
  if (!Number.isFinite(clearMm)) unknown.push("living room clear span");
  else if (clearMm < minClear) reasons.push(`clear ${clearMm} < ${minClear} mm`);
  if (!Number.isFinite(gain)) unknown.push("hall net gain");
  else if (gain < minGain) reasons.push(`net gain ${gain / 100} < ${minGain / 100} m²`);
  if (!Number.isFinite(loss)) unknown.push("bath net loss");
  return { ...facts, gainM2: gain / 100, bathLossM2: loss / 100, clearMm, reasons, unknown };
}

export function entrances() {
  const inputs = [];
  for (let depth = 1500; depth <= 1800; depth += 100) {
    for (let split = 3000; split <= 3600; split += 100) {
      for (const door of split === 3000 ? ["center"] : ["center", "fixed"]) {
        if (depth === 1500 && split === 3000) continue;
        inputs.push({ id: `${depth}/${split}/${door}`, depth, split, door });
      }
    }
  }
  return {
    inputs,
    screen({ depth, split }) {
      // Each net dimension loses half an exterior wall and half a partition.
      if (4500 - depth - 200 < minClear) return "short living room";
      if ((split - 200) * (depth - 200) < (hall + minGain) * 10000) return "small hall gain";
      return null;
    },
    exact({ depth, split, door }) {
      const s = edit(edit(studio, "hall_d", depth), "split", split);
      if (door === "center") return inspectStudio(s);
      // The same spot in the original, by another rule: a lock reports that, so it is granted first.
      const fix = (text) => text.replace("bottom at center", "bottom at 1500 from start");
      return inspectStudio(fix(s), fix(studio));
    },
  };
}

const minimum = 3600;
const banned = 200;

// Change the actual position independently of the target in the fixed keep.
function spanPoint(d, placementError = 0) {
  const source = edit(edit(partition, "d", d), "placement_error", placementError);
  const plan = describe(source);
  const { measures } = validateIntent(source, {
    roomDimensions: [
      {
        room: "west",
        widthMm: { min: minimum, source: "Centreline control" },
        clearSpanMm: { min: minimum, source: "West clear width" },
      },
    ],
  });
  const read = (key) => measures?.find((m) => m.path === `/roomDimensions/0/${key}`)?.measured?.[0];
  const clear = read("clearSpanMm");
  const centre = read("widthMm");
  const fixed = plan.keeps?.find((k) => k.form === "fixed" && k.targets[0] === "west.right");
  if (!plan.ok || !Number.isFinite(fixed?.residual_mm) || !Number.isFinite(clear) || !Number.isFinite(centre)) {
    throw new Error(`Missing or inconsistent measurements at d=${d}`);
  }
  const margin = clear - minimum;
  const clearance = margin < 0 ? `short by ${-margin} mm` : margin === 0 ? "at minimum" : "above minimum";
  const reason = fixed.holds ? clearance : `fixed line off by ${fixed.residual_mm} mm, ${clearance}`;
  const pass = fixed.holds && margin >= 0;
  return {
    d,
    placementError,
    direction: "west (-x)",
    basis: "horizontal between wall faces",
    unit: "mm",
    clear,
    centre,
    solverResidual: fixed.residual_mm,
    margin,
    reason,
    pass,
    centrePass: fixed.holds && centre >= minimum,
    withBan: d !== banned && pass,
    reasonWithBan: d === banned ? "excluded" : reason,
  };
}

export function scan() {
  const points = [];
  for (let d = 0; d <= 600; d += 50) points.push(spanPoint(d));
  return {
    placementControls: [spanPoint(350, -25), spanPoint(450, 25), spanPoint(450, 50)],
    minimum,
    banned,
    points,
    passes: points.filter((p) => p.pass).length,
    centreOnly: points.filter((p) => p.centrePass && !p.pass).map((p) => p.d),
    passesWithBan: points.filter((p) => p.withBan).length,
  };
}

// Replay both directions from the actual sources. The short shell leaves
// 5000 mm between its inner faces once the two half-thicknesses come off.
export function areaTrials() {
  const original = fixture("transfer");
  const moved = edit(original, "split", 5000);
  const short = edit(original, "depth", 5240);
  const shifted = edit(short, "split", 4800);
  return {
    gr5: compareAreas(original, moved),
    restored: compareAreas(moved, original),
    forward: compareAreas(short, shifted),
    reverse: compareAreas(shifted, short),
    overlap: netCoverage(fixture("overlap")),
  };
}

export const interrupted = `
plan "Interrupted" {
  room id=a at (0,0) size 9000x3000
  wall id=w exterior thickness 200 { (0,0) (2200,0) (2200,-1000) (7600,-1000) (7600,0) (9000,0) (9000,3000) (0,3000) close }
  room id=b at (2200,-1000) size 5400x1000
  wall partition thickness 100 { (2200,0) (7600,0) }
  door between a and b at center width 900 swing into a
  window on w at 1100 width 1200
}
`.trim();

function insertDoor(original, x) {
  return `${original.slice(0, -1)}  door at (${x},0) width 900 wall w\n}`;
}

function doorDiagnostics(source, drawing = compile(source)) {
  const lint = lintWithCoverage(source);
  const diagnostics = [...drawing.diagnostics, ...lint.diagnostics]
    .filter((d) => d.severity === "error" || d.severity === "warning")
    .map((d) => d.code);
  return { diagnostics, unknown: lint.coverage ? [] : ["lint coverage"] };
}

// Only a semantic rejection located inside the appended door is evidence
// against this placement. A recovered syntax tree cannot establish that, nor
// can E_OPENING_DATUM: the door has no position that could be read, so no
// position was tried.
export function rejectedDoor(source, drawing) {
  const prefix = interrupted.slice(0, -1);
  if (!source.startsWith(prefix)) return [];
  const { plan, diagnostics } = parse(source);
  const door = plan?.body.at(-1);
  if (diagnostics.some((d) => d.severity === "error") || door?.kind !== "door") return [];
  if (source.slice(prefix.length, door.span.start).trim() || door.span.start < prefix.length) return [];
  return drawing.diagnostics
    .filter(
      (d) =>
        d.severity === "error" &&
        /^E_(DOOR|OPENING)_/.test(d.code) &&
        d.code !== "E_OPENING_DATUM" &&
        d.span.start >= door.span.start &&
        d.span.end <= door.span.end,
    )
    .map((d) => d.code);
}

export function doorPositions() {
  const original = doorDiagnostics(interrupted);
  const before = describe(interrupted).doors.length;
  return {
    original,
    inputs: [500, 1100, 4500, 8300].map((x) => ({ id: x })),
    generate: ({ id }) => insertDoor(interrupted, id),
    exact(source) {
      const drawing = compile(source);
      const { diagnostics, unknown } = doorDiagnostics(source, drawing);
      const plan = describe(source);
      if (!plan.ok || !drawing.svg) {
        const reasons = rejectedDoor(source, drawing);
        return { diagnostics, reasons, unknown: reasons.length ? [] : ["draft does not compile"] };
      }
      const reasons = [...diagnostics];
      const between = plan.doors[before]?.between;
      if (plan.doors.length !== before + 1 || !between) unknown.push("new door");
      else if (between.length !== 2 || !between.includes("exterior") || !between.includes("a")) {
        reasons.push("wrong connection");
      }
      return { diagnostics, between, reasons, unknown };
    },
  };
}

// A separate fit-only experiment on the first horizontal leg of the open wall.
// The two grid points bracketing its midpoint maximise the smaller end clearance.
function gridSource(leg, grid) {
  return `plan "Grid" {
    ${grid}
    room id=a at (0,0) size 6000x3000
    wall id=w exterior thickness 200 { (0,0) (${leg},0) (${leg},-1000) (6000,-1000) }
  }`;
}

// Without snapping, both jambs must lie on the leg. Intersect the two
// half-lines for the centre instead of inferring an interval from samples.
export function continuousFit(leg) {
  const draft = insertDoor(gridSource(leg, ""), leg / 2);
  const door = resolvePlan(draft).ir?.elements.at(-1);
  if (door?.kind !== "door") return { unknown: ["door width"] };
  const lower = door.width / 2;
  const upper = leg - lower;
  return { lower, upper, shortfall: Math.max(0, lower - upper), fits: lower <= upper, unknown: [] };
}

export function gridPositions(leg = 1000) {
  const source = gridSource(leg, "grid 200");
  return {
    inputs: [400, 600].map((x) => ({ id: x })),
    generate: ({ id }) => insertDoor(source, id),
    exact(draft) {
      const door = resolvePlan(draft).ir?.elements.at(-1);
      if (door?.kind !== "door") return { reasons: [], unknown: ["snapped door"] };
      const margin = Math.min(door.at.x, leg - door.at.x) - door.width / 2;
      return { width: door.width, margin, reasons: margin < 0 ? ["past leg"] : [], unknown: [] };
    },
  };
}
