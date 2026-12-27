/** The access graph can still show entrances when the street check ran out of steps. */
type Storey = { access: { closed_ground_omitted?: "budget" } };

/** Name the first affected storey once, including one outside the current Facts tab. */
export function closedGroundNote(facts: Storey & { levels?: readonly (Storey & { level: number })[] }): string {
  let where = "";
  if (facts.levels?.length) {
    let count = 0;
    for (const s of facts.levels) {
      if (!s.access?.closed_ground_omitted) continue;
      if (++count === 1) where = ` on level ${s.level}`;
    }
    if (!count) return "";
    if (count > 1) where += ` and ${count - 1} other ${count === 2 ? "storey" : "storeys"}`;
  } else if (!facts.access?.closed_ground_omitted) return "";
  return `Access${where}: the street or path check reached its step limit. Doors onto walkable ground may count as entrances even behind a barrier.`;
}
