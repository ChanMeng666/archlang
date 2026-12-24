/** Human text shared by the CLI and the playground Facts tab. No compiler or DOM dependency. */
type Storey = { rooms: readonly { adjacent_omitted?: string }[] };

/** How each reader picks one storey to look at. */
const SELECT = {
  cli: (level: number) => `Use --level ${level}`,
  playground: (level: number) => `Select level ${level}`,
};

/**
 * `reader` is who the note is printed for: each is told only what it can do. A storey left out because the
 * whole plan's total ran out (`plan-budget`) is left out when it is looked at alone too, so no reader is
 * sent there for it.
 */
export function adjacencyOmittedNote(
  facts: Storey & { levels?: readonly (Storey & { level: number })[] },
  reader: keyof typeof SELECT,
): string {
  // The top-level rooms repeat the lowest storey. Count each storey once, including those off screen.
  const notes: string[] = [];
  function note({ rooms }: Storey, level?: number): void {
    let omitted = 0;
    let byPlan = 0;
    for (const room of rooms) {
      if (room.adjacent_omitted) omitted++;
      if (room.adjacent_omitted === "plan-budget") byPlan++;
    }
    if (!omitted) return;
    const where = level === undefined ? "" : ` on level ${level}`;
    const inspect = level === undefined || byPlan === omitted ? "" : ` ${SELECT[reader](level)} to inspect it.`;
    const why =
      byPlan === omitted
        ? "the storeys together are too large to measure every pair"
        : "the plan is too large to measure every pair";
    notes.push(
      `adjacency left out for ${omitted} of ${rooms.length} room(s)${where}: ${why}.${inspect} Simplify the plan to measure more pairs.`,
    );
  }
  if (facts.levels?.length) {
    for (const storey of facts.levels) note(storey, storey.level);
  } else note(facts);
  return notes.join("\n");
}
