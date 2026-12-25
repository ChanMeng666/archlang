/**
 * What the accessible drawing's `<desc>` must say, worked out from `describe()`'s public facts
 * alone (backlog A.3): the storey's caption, with each id it prints said in words. A second
 * statement of the rule, so a test that compares the compiler's `<desc>` with it catches the
 * compiler drifting from `describe()` in a figure, an order, a room or a way in.
 *
 * The rule: a room with no name (no `label`, or an empty one) is `Room <n>`, its position among
 * such rooms of the storey; the ways in are told by kind and room, those that sound the same (one kind, one room name)
 * said once with their number, the first two such groups said and the rest counted.
 */
/** Stop the test: the caption is not built the way this helper reads it. */
function must(holds: boolean, why: string): void {
  if (!holds) throw new Error(`spoken-caption helper: ${why}`);
}

/** The slice of a `describe()` summary (or of one of its `levels[]`) this reads. */
export interface CaptionFacts {
  caption: string;
  rooms: readonly { id: string; label?: string }[];
  access: {
    entrances: readonly string[];
    edges: readonly {
      doorId: string;
      kind: string;
      between: readonly string[];
      exterior: boolean;
      ambiguous: boolean;
    }[];
  };
}

const WORDS = ["two", "three", "four"];
/** How many rooms a caption names before it counts the rest. */
const ROOM_CAP = 8;

/** The clause `describe()`'s caption prints for these ids; `""` for none. */
export function idEntranceClause(ids: readonly string[]): string {
  if (ids.length === 0) return "";
  if (ids.length === 1) return `entrance via ${ids[0]}`;
  const extra = ids.length - 2;
  return `entrances via ${ids.slice(0, 2).join(", ")}${extra > 0 ? `, and ${extra} more` : ""}`;
}

/** The same ways in, in words. `names` gives each room's spoken name. */
export function spokenEntranceClause(facts: CaptionFacts, names: ReadonlyMap<string, string>): string {
  const ids = facts.access.entrances;
  if (ids.length === 0) return "";
  // The edges that are ways in: joining, with the outside at exactly one end. describe() lists
  // one entrance per such edge, in edge order.
  const ways = facts.access.edges.filter(
    (e) =>
      e.exterior && !e.ambiguous && !e.between.includes("") && e.between.filter((n) => n === "exterior").length === 1,
  );
  must(
    ways.map((e) => e.doorId).join("\n") === ids.join("\n"),
    `the entrances are the exterior edges, in order: ${ids.join(", ")}`,
  );
  // Ways in that sound the same (one kind, one room name) are one group.
  const groups: { kind: string; room: string; n: number }[] = [];
  for (const edge of ways) {
    const room = names.get(edge.between.find((n) => n !== "exterior") as string);
    must(room !== undefined, `a way in leads to a room of the storey: ${edge.doorId}`);
    const g = groups.find((x) => x.kind === edge.kind && x.room === room);
    if (g) g.n++;
    else groups.push({ kind: edge.kind, room: room as string, n: 1 });
  }
  const said = groups
    .slice(0, 2)
    .map((g) => (g.n > 1 ? `${WORDS[g.n - 2] ?? g.n} ${g.kind}s to ${g.room}` : `the ${g.kind} to ${g.room}`));
  const rest = groups.slice(2).reduce((n, g) => n + g.n, 0);
  return `entrance${ids.length === 1 ? "" : "s"} via ${said.join(", ")}${rest > 0 ? `, and ${rest} more` : ""}`;
}

/**
 * The spoken caption of a storey: `facts.caption` with its ids said in words. `plan` is the
 * summary's `plan` (the name the sentence opens with), so nothing in a name is mistaken for a
 * clause. Throws when the caption is not built the way this reads it.
 */
export function spokenCaption(facts: CaptionFacts, plan: string): string {
  const caption = facts.caption;
  const head = plan ? `"${plan}" — a` : "A";
  must(caption.startsWith(head), `the caption opens with the plan's name: ${caption}`);
  const names = new Map<string, string>();
  let unnamed = 0;
  for (const r of facts.rooms) names.set(r.id, r.label !== undefined && r.label !== "" ? r.label : `Room ${++unnamed}`);
  const ids = idEntranceClause(facts.access.entrances);
  const said = spokenEntranceClause(facts, names);
  const building = /^ \d+-level floor plan, /.test(caption.slice(head.length));

  // Before the room list: on a building's storey the ways in stand in the level clause there.
  const shown = facts.rooms.slice(0, ROOM_CAP);
  const opener = building ? "): " : " total: ";
  const open = shown.length === 0 ? -1 : caption.indexOf(opener, head.length);
  if (shown.length > 0) must(open > -1, `the caption lists its rooms: ${caption}`);
  let before = shown.length === 0 ? caption : caption.slice(0, open + opener.length);
  let after = "";
  let list = "";
  if (shown.length > 0) {
    // The room list: each of the first ROOM_CAP rooms as `<name> (<figure>)`, in order. A room
    // with no name printed its id (or its empty label) there; a figure holds no bracket.
    let cursor = before.length;
    for (const [i, r] of shown.entries()) {
      const printed = `${r.label ?? r.id} (`;
      must(caption.startsWith(printed, cursor), `room ${i + 1} of the list is "${printed}": ${caption}`);
      const close = caption.indexOf(")", cursor + printed.length);
      list += `${names.get(r.id)} (${caption.slice(cursor + printed.length, close + 1)}`;
      cursor = close + 1;
      if (i < shown.length - 1) {
        must(caption.startsWith(", ", cursor), `a comma parts the rooms: ${caption}`);
        list += ", ";
        cursor += 2;
      }
    }
    after = caption.slice(cursor);
  }
  if (ids === "") return before + list + after;
  if (building) {
    const at = before.indexOf(`; ${ids})`, head.length);
    must(at > -1, `a storey's ways in stand in its level clause: ${caption}`);
    before = `${before.slice(0, at)}; ${said})${before.slice(at + ids.length + 3)}`;
    return before + list + after;
  }
  // One storey: the sentence ends with its ways in.
  const tail = shown.length === 0 ? before : after;
  must(tail.endsWith(`${ids}.`), `the sentence ends with its ways in: ${caption}`);
  const spoken = `${tail.slice(0, tail.length - ids.length - 1)}${said}.`;
  return shown.length === 0 ? spoken : before + list + spoken;
}

/** The decoded text of an accessible SVG's `<desc>`. */
export function descOf(svg: string, id = "arch-desc"): string {
  const open = `<desc id="${id}">`;
  const from = svg.indexOf(open);
  must(from > -1, "the drawing has no <desc>");
  return svg
    .slice(from + open.length, svg.indexOf("</desc>", from))
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}
