/**
 * Soft lint-profile recommendation from the plan on screen (Priority 3 UX): infer a sensible
 * profile from room uses and storey count so Checks does not leave a first-time visitor guessing.
 * Never picks a jurisdiction profile (`cn-`/`uk-`/`us-`); those need an explicit locale. Pure: no
 * DOM, no storage.
 *
 * Whether the plan is a home at all is the default rules' own judgement, read from its one source (RM9.1056): a second
 * list of shop and office words here had none for a café or a staff room, and the editor then asserted a home.
 */
import { dwellingReading } from "../../src/analyze/dwelling.js";

type JudgedRoom = Parameters<typeof dwellingReading>[0] extends Iterable<infer R> ? R : never;

/** The slice of `describe()` this decision reads. */
export interface ProfileTraits {
  /** Every storey's rooms: the rules judge the building, not the storey on screen. */
  rooms: ReadonlyArray<{ id?: string; uses: readonly string[]; label?: string }>;
  /** Present when the plan has `level` blocks. */
  storeys?: readonly unknown[];
}

export interface ProfileSuggestion {
  /** A built-in profile name, never `""` (default). */
  profile: string;
  /** One short line for the caption under the selector. */
  reason: string;
}

/**
 * Suggest a profile, or `null` when the default ruleset is already the right starting point
 * (non-residential plans, empty plans).
 */
export function suggestLintProfile(traits: ProfileTraits): ProfileSuggestion | null {
  const uses = new Set<string>();
  for (const r of traits.rooms) for (const u of r.uses) uses.add(u);

  const dwelling = uses.has("bedroom") || uses.has("living") || uses.has("kitchen") || uses.has("bath");
  if (!dwelling) return null;
  const rooms = traits.rooms.map((r) => ({ id: r.id ?? "", label: r.label, uses: r.uses as JudgedRoom["uses"] }));
  if (dwellingReading(rooms) === "non-residential") return null;

  const storeys = traits.storeys?.length ?? 0;
  if (storeys >= 2) {
    return {
      profile: "residential-basic",
      reason: "Suggested: residential-basic — a multi-storey home is judged as a dwelling.",
    };
  }
  return {
    profile: "residential-basic",
    reason: "Suggested: residential-basic — this plan reads as a home.",
  };
}
