// Run with node shared-wall.mjs. All four records stay in memory.
import { fileURLToPath } from "node:url";
import { applyLetOverride, compile, describe, impact, validateIntent } from "@chanmeng666/archlang";
import { byHand } from "./by-hand.mjs";

const clear = "shorter clear span between wall faces";
export const request = Object.freeze({
  living: Object.freeze({ minMm: 3800, measure: clear }),
  study: Object.freeze({ minMm: 3650, measure: clear }),
  fixed: Object.freeze(["entry", "west", "east"]),
  connectingDoor: "inner",
});

export const dimensions = Object.freeze({ width: 8000, exterior: 200, partition: 100 });

export function startingPlan({ width, exterior, partition } = dimensions) {
  return `plan "Shared wall" {
  units mm
  let wall_x = 4300
  room id=living at (0,0) size wall_x x 5000 label "Living"
  room id=study at (wall_x,0) size (${width} - wall_x) x 5000 label "Study"
  walls from rooms exterior ${exterior} partition ${partition}
  door id=entry on living.bottom at 1200 from start width 900 swing into living
  door id=inner between living and study at center width 900 swing into study
  window id=west on living.left at center width 1500
  window id=east on study.right at center width 1500
  keep min clear living 3800
  keep min clear study 3300
}
`;
}

export function candidate(original, x) {
  const edit = applyLetOverride(original, "wall_x", String(x));
  if (!edit.ok) throw new Error(edit.diagnostics.map((d) => d.code).join(", "));
  return { x, source: edit.source };
}

const rooms = ["living", "study"];

function limit(summary, room) {
  const rows = (summary.keeps ?? []).filter((k) => k.form === "min clear" && k.targets[0] === room);
  return rows.length === 1 ? rows[0] : null;
}

// A min-clear residual is the signed margin, even when the keep holds. Both are decimals: drop the float noise.
const minimum = (row) => Math.round((row.measured_mm - row.residual_mm) * 1000) / 1000;

export function check(original, { x, source }, brief = request) {
  const drawing = compile(source);
  const before = describe(original);
  const after = describe(source);
  const change = impact(original, source, { lock: brief.fixed });
  const { lock } = change;
  const { measures = [] } = validateIntent(source, {
    roomDimensions: rooms.map((room) => ({
      room,
      widthMm: { min: brief[room].minMm, source: `${room} minimum applied to centreline width` },
      ...(brief[room].measure === clear
        ? { clearSpanMm: { min: brief[room].minMm, source: `${room} minimum between wall faces` } }
        : {}),
    })),
  });
  const centre = measures.filter((m) => m.path.endsWith("/widthMm"));

  const faults = [];
  const reasons = [];
  if (!drawing.svg || drawing.errors.length || !after.ok) reasons.push("could not draw");
  if (!lock.checked) faults.push("lock not checked");
  for (const item of [...lock.violations, ...lock.refused]) faults.push(`${item.id} ${item.code}`);
  const connected = after.access.edges.some(
    (e) =>
      e.kind === "door" &&
      (e.leaves ?? [e.doorId]).includes(brief.connectingDoor) &&
      !e.ambiguous &&
      rooms.every((r) => e.between.includes(r)),
  );
  const disconnected = change.diagnostics.broke.find((d) => d.code === "W_ROOM_DISCONNECTED");
  if (!connected || disconnected) faults.push(`inner door: ${disconnected?.code ?? "no connection"}`);

  const spans = {};
  const sourceHolds = (after.keeps ?? []).every((k) => k.holds);
  for (const room of rooms) {
    const old = limit(before, room);
    const row = limit(after, room);
    if (!old) throw new Error(`Expected one original limit for ${room}`);
    if (!row) faults.push(`${room} limit missing or ambiguous`);
    else if (row.grade !== old.grade || minimum(row) !== minimum(old)) {
      faults.push(`${room} limit changed from ${minimum(old)} to ${minimum(row)} (${row.grade})`);
    }

    // The candidate supplies a reading, never the requested minimum. A deleted keep is not
    // read past: no span is given. Do not fill a gap with a centreline or the hand calculation.
    const { minMm, measure } = brief[room];
    // The intent check gives no number for a room open on a side, or with a wall it cannot read.
    // The drawing's own keep does.
    const read = measures.find((m) => m.path === `/roomDimensions/${rooms.indexOf(room)}/clearSpanMm`);
    const mm = measure === clear && row ? read?.measured?.[0] : undefined;
    spans[room] = mm ?? null;
    if (mm == null) reasons.push(`${room} ${measure} not checked`);
    else if (mm < minMm) reasons.push(`${room} ${mm} < ${minMm}`);
    else if (mm < minimum(old)) reasons.push(`${room} ${mm} < original ${minimum(old)}`);
  }
  const nominal = Boolean(drawing.svg) && !drawing.errors.length && sourceHolds && centre.every((m) => m.pass);
  reasons.push(...faults);
  return {
    x,
    spans,
    centre,
    sourceHolds,
    nominal,
    qualifies: reasons.length === 0,
    faults,
    reasons,
    lock,
    diagnostics: drawing.diagnostics,
  };
}

export function run(size = dimensions, brief = request) {
  const original = startingPlan(size);
  const candidates = [];
  for (let x = 3700; x <= 4800; x += 50) candidates.push(candidate(original, x));
  const results = candidates.map((c) => {
    const result = check(original, c, brief);
    if (rooms.some((room) => brief[room].measure !== clear)) return { ...result, hand: null };
    const hand = byHand(c.x, size.width, size.exterior, size.partition, brief.living.minMm, brief.study.minMm);
    if (
      result.spans.living !== hand.living ||
      result.spans.study !== hand.study ||
      result.nominal !== hand.nominal ||
      result.qualifies !== hand.qualifies
    ) {
      throw new Error(`x=${c.x}: check the readings ${JSON.stringify(result)} against ${JSON.stringify(hand)}`);
    }
    return { ...result, hand };
  });
  return { request: brief, original, candidates, results };
}

export function present({ request: brief, results }) {
  const nominal = results.filter((r) => r.nominal);
  const qualified = results.filter((r) => r.qualifies);
  const refused = nominal.filter((r) => !r.qualifies);
  const places = (rows) => rows.map((r) => r.x).join(", ") || "none";
  return [
    `Minimum (mm)   living ${brief.living.minMm}   study ${brief.study.minMm}`,
    "Clear spans: checked in intent. The keep min clear limits must stay as drawn.",
    "x     living  study  decision",
    ...results.map(
      ({ x, spans, reasons }) =>
        `${x}  ${spans.living ?? "   -"}    ${spans.study ?? "   -"}   ${reasons.join(", ") || "qualifies"}`,
    ),
    results.every((r) => r.hand)
      ? `${results.length} positions agree with the hand calculation.`
      : "Hand calculation: not checked.",
    `Centrelines + source limits (${nominal.length}): ${places(nominal)}`,
    `Kept request (${qualified.length}): ${places(qualified)}`,
    `Refused on clear span: ${places(refused)}`,
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(present(run()));
