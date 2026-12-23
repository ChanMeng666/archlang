/** Human text shared by the CLI and the playground Facts tab. No compiler or DOM dependency. */
type Storey = { rooms: readonly { adjacent_omitted?: "budget" }[] };

export function adjacencyOmittedNote(facts: Storey & { levels?: readonly (Storey & { level: number })[] }): string {
  // The top-level rooms repeat the lowest storey. Count each storey once, including those off screen.
  const notes: string[] = [];
  function note({ rooms }: Storey, level?: number): void {
    let omitted = 0;
    for (const room of rooms) if (room.adjacent_omitted) omitted++;
    if (!omitted) return;
    const where = level === undefined ? "" : ` on level ${level}`;
    const inspect =
      level === undefined ? "" : ` Select level ${level} in the playground or use --level ${level} to inspect it.`;
    notes.push(
      `adjacency left out for ${omitted} of ${rooms.length} room(s)${where}: the plan is too large to measure every pair.${inspect} Simplify the plan to measure more pairs.`,
    );
  }
  if (facts.levels?.length) {
    for (const storey of facts.levels) note(storey, storey.level);
  } else note(facts);
  return notes.join("\n");
}
