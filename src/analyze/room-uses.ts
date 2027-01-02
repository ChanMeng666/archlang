/**
 * What a room is used for, from its written `uses` or its name.
 * Apart from `./rooms.ts` because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no drawing reads this. Imports no value from the resolver, like `./rooms.ts`.
 */
import type { UseKind } from "../ast.js";
import { classifyLabelUses } from "../vocabulary.js";
import { nameOrId } from "../element-name.js";

/**
 * The function(s) a room is classified as. Explicit `uses …` are authored intent
 * and win; otherwise we fall back to a conservative keyword match on the label (or
 * id). Returns a set (a studio is `living kitchen`).
 *
 * The keyword match is the shared closed vocabulary in `src/vocabulary.ts`
 * ({@link classifyLabelUses}) — the token-bounded, data-driven form of the label
 * regexes that used to live here, and the only label classifier: it emits every kind
 * it has a row for, `living` and `dining` included. Behaviour on the committed corpus
 * is pinned by `test/vocabulary-equivalence.test.ts`.
 */
export function roomUses(room: { label?: string; id: string; uses?: UseKind[] }): Set<UseKind> {
  if (room.uses && room.uses.length > 0) return new Set(room.uses);
  return new Set(classifyLabelUses(nameOrId(room)).uses);
}

/** Does the room read as a bedroom? */
export const isBedroom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean =>
  roomUses(room).has("bedroom");

/** Uses that make a room one people pass through or live in by design, whatever else it is used for. */
export const PUBLIC_USES: ReadonlySet<UseKind> = new Set<UseKind>([
  "living",
  "dining",
  "kitchen",
  "hall",
  "circulation",
  "entry",
]);

/** A bedroom with no {@link PUBLIC_USES} use beside it: the room a route to a bathroom may not cross. A
 *  studio's `uses living bedroom` is where its front door opens, so it is none (card RM9.528). */
export const isPrivateBedroom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const uses = [...roomUses(room)];
  return uses.includes("bedroom") && !uses.some((u) => PUBLIC_USES.has(u));
};

/** Does the room read as a wet room (full bath or WC)? */
export const isWetRoom = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const u = roomUses(room);
  return u.has("bath") || u.has("wc");
};

/** Does the room read as a kitchen? */
export const isKitchen = (room: { label?: string; id: string; uses?: UseKind[] }): boolean =>
  roomUses(room).has("kitchen");

/** Whether a label's text reads as a living or dining space: {@link classifyLabelUses}
 *  emits `living` or `dining` for it. Not a second classifier — the same answer, as a
 *  boolean, for a caller that reads the label even when the room authored its `uses`
 *  (circulation). */
export function matchesLivingDining(text: string): boolean {
  const { uses } = classifyLabelUses(text);
  return uses.includes("living") || uses.includes("dining");
}

/** Does the room read as circulation (hall) or an entry/foyer? */
export const isCirculation = (room: { label?: string; id: string; uses?: UseKind[] }): boolean => {
  const u = roomUses(room);
  return u.has("hall") || u.has("circulation") || u.has("entry");
};
