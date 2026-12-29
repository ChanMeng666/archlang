/**
 * Describe, the Facts tab's first section: a compact access-graph diagram from `describe().access` with
 * the raw describe JSON tucked into a <details>. Zero-dep — pure DOM/CSS strings,
 * no graph library.
 */
import { closedGroundNote } from "./describe-core.js";
import { adjacencyOmittedNote } from "../../site-shared/adjacency-note.js";
import { escapeHtml } from "./escape.js";
import { roomName } from "./room-facts.js";
import type { SceneSummary } from "archlang";

/** A room node in describe()'s access graph (the type is not exported directly). */
type AccessRoomNode = SceneSummary["access"]["rooms"][number];

/** describe() facts with the diagnostics list stripped (as rendered in the Facts tab). */
type Facts = Omit<SceneSummary, "diagnostics">;

/**
 * Access-graph visual: rooms laid out in flex columns by `depthFromEntrance`
 * (exterior/entrance on the left), unreachable rooms flagged at the end.
 */
function renderAccessGraph(facts: Facts): string {
  const access = facts.access;
  if (!access) return `<p class="ag-note">No access graph available for this plan.</p>`;
  if (access.open_runs_omitted) {
    return `<p class="ag-note">Which rooms are reached is not shown: this storey has too many demolished walls to read.</p>`;
  }
  // hasEntrance counts this storey's doors. A stair or lift can still seed depth 1.
  // Group once so a long chain of doors never rescans every room for each depth.
  const byDepth = new Map<number, AccessRoomNode[]>();
  const unreachable: AccessRoomNode[] = [];
  for (const room of access.rooms) {
    const depth = room.depthFromEntrance;
    if (!room.reachable || depth === null) {
      unreachable.push(room);
    } else {
      const group = byDepth.get(depth);
      if (group) group.push(room);
      else byDepth.set(depth, [room]);
    }
  }
  if (!access.hasEntrance && byDepth.size === 0) {
    return `<p class="ag-note">No way in from outside — add a <code>door</code> on an exterior wall the street reaches to model reachability.</p>`;
  }
  // Circulation names the first arrival even when this storey has no exterior doors.
  const arrival = facts.verticals?.find((v) => v.id === facts.circulation?.entranceId);
  const door = (id: string) => `<div class="ag-door">⮕ ${escapeHtml(id)}</div>`;
  const outside = new Map<string, string[]>();
  if (arrival && access.hasEntrance) {
    // A balcony door is an exterior edge, but the walk starts at the arriving run.
    const entrances = new Set(access.entrances);
    for (const { exterior, between, doorId } of access.edges) {
      if (!exterior || !entrances.has(doorId)) continue;
      const room = between[1]; // The outside is always first on an exterior edge.
      const doors = outside.get(room);
      if (doors) doors.push(door(doorId));
      else outside.set(room, [door(doorId)]);
    }
  }
  const labelOf = new Map((facts.rooms ?? []).map((r) => [r.id, roomName(r)]));
  const card = (r: AccessRoomNode) => {
    const label = String(labelOf.get(r.id) ?? r.id);
    const un = r.reachable === false;
    const bn = r.bottleneckClearWidth != null ? `↔ ${r.bottleneckClearWidth} mm` : "↔ —";
    const meta = un ? "unreachable" : `depth ${r.depthFromEntrance} · ${bn}`;
    return `<div class="ag-card${un ? " ag-unreachable" : ""}"><div class="ag-card-label">${escapeHtml(label)}</div><div class="ag-card-meta">${escapeHtml(meta)}</div>${outside.get(r.id)?.join("") ?? ""}</div>`;
  };

  const cols: string[] = [];
  if (arrival) {
    const kind = { stair: "Stair", elevator: "Elevator", escalator: "Escalator" }[arrival.kind];
    cols.push(`<div class="ag-col"><div class="ag-col-h">${kind}</div>${escapeHtml(arrival.id)}</div>`);
  } else if (access.hasEntrance) {
    const doors = access.entrances.map(door).join("");
    cols.push(`<div class="ag-col"><div class="ag-col-h">Exterior / entrance</div>${doors}</div>`);
  }

  for (const [d, rooms] of [...byDepth].sort(([a], [b]) => a - b)) {
    cols.push(`<div class="ag-col"><div class="ag-col-h">Depth ${d}</div>${rooms.map(card).join("")}</div>`);
  }

  // Trailing column for anything the entrance can't reach.
  if (unreachable.length) {
    cols.push(
      `<div class="ag-col"><div class="ag-col-h ag-col-h-bad">Unreachable</div>${unreachable.map(card).join("")}</div>`,
    );
  }
  return `<div class="ag">${cols.join(`<div class="ag-arrow">→</div>`)}</div>`;
}

export { adjacencyOmittedNote };

/** Render the whole Describe section into `el` (or an empty-state hint on errors). */
export function renderDescribe(el: HTMLElement, facts: Facts, ok: boolean, whole: Facts = facts): void {
  if (ok) {
    const ground = closedGroundNote(whole);
    const omitted = adjacencyOmittedNote(whole, "playground");
    el.innerHTML =
      (omitted ? `<p class="ag-note">${escapeHtml(omitted)}</p>` : "") +
      (ground ? `<p class="ag-note">${escapeHtml(ground)}</p>` : "") +
      `<div class="ag-wrap">${renderAccessGraph(facts)}</div>` +
      `<details class="describe-json"><summary>Raw describe JSON</summary>` +
      `<pre>${escapeHtml(JSON.stringify(facts, null, 2))}</pre></details>`;
  } else renderNoFacts(el, false);
}

/** The section with nothing to show: a plan with errors, or one whose facts did not load. */
export function renderNoFacts(el: HTMLElement, ok: boolean): void {
  el.innerHTML = `<p class="empty">${ok ? "The plan facts did not load. Reload the page." : "Fix the errors to see the plan's semantic summary."}</p>`;
}
