/** The public door/opening lists spell the outside "exterior", always first. Where a room has
 * that id too, read the distinction from access edges. A door onto water or closed ground
 * still names the outside in the door list, even though the edge has a blank end. */
export function outsideConnectors(
  edges: readonly {
    exterior: boolean;
    onto?: string;
    closedGround?: string;
    doorId: string;
    leaves?: [string, string];
  }[],
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const e of edges) {
    if (!e.exterior && e.onto === undefined && e.closedGround === undefined) continue;
    ids.add(e.doorId);
    if (e.leaves) ids.add(e.leaves[1]);
  }
  return ids;
}
