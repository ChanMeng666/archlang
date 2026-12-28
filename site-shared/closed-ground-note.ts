/** Explain the basis of the entrance list without remeasuring the plan. */
import type { SceneSummary } from "../src/describe.js";
import { groundRoute } from "../src/elements/outdoor.js";

type Storey = Pick<SceneSummary, "access" | "outdoor"> & { level?: number };

/** At most one note per reason, naming the first affected storey even off the current page.
 * The access graph names a closed ground the same way with and without a street. Only the
 * latter is a court inferred from walls, including a court with a named patio. */
export function closedGroundNote(facts: Storey & { levels?: readonly Storey[] }): string {
  let street = 0;
  let courts = 0;
  let inferred = 0;
  let streetLevel: number | undefined;
  let courtLevel: number | undefined;
  let inferredLevel: number | undefined;
  for (const s of facts.levels?.length ? facts.levels : [facts]) {
    const access = s.access;
    if (!access) continue;
    if (access.closed_ground_omitted && ++street === 1) streetLevel = s.level;
    if (access.walled_courts_omitted && ++courts === 1) courtLevel = s.level;
    if (access.edges?.some((e) => e.closedGround !== undefined) && !s.outdoor?.some((o) => groundRoute(o.kind))) {
      if (++inferred === 1) inferredLevel = s.level;
    }
  }
  function prefix(count: number, level: number | undefined): string {
    const where = level === undefined ? "" : ` on level ${level}`;
    const more = count > 1 ? ` and ${count - 1} other ${count === 2 ? "storey" : "storeys"}` : "";
    return `Access${where}${more}: `;
  }
  const notes: string[] = [];
  if (street)
    notes.push(
      prefix(street, streetLevel) +
        "the street or path check reached its step limit. Doors onto walkable ground may count as entrances even behind a barrier.",
    );
  if (courts)
    notes.push(
      prefix(courts, courtLevel) +
        "the courtyard check reached its work limit. A door into a courtyard may count as an entrance.",
    );
  if (inferred)
    notes.push(
      prefix(inferred, inferredLevel) +
        "courtyard closure inferred from walls because no street or path is drawn. Doors into a closed courtyard are excluded from entrances.",
    );
  return notes.join(" ");
}
