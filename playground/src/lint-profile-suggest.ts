/**
 * Soft lint-profile recommendation from the plan on screen (Priority 3 UX): infer a sensible
 * profile from room uses and storey count so Checks does not leave a first-time visitor guessing.
 * Never picks a jurisdiction profile (`cn-`/`uk-`/`us-`); those need an explicit locale. Pure: no
 * DOM, no storage.
 */

/** The slice of `describe()` this decision reads. */
export interface ProfileTraits {
  rooms: ReadonlyArray<{ uses: readonly string[]; label?: string }>;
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
  // Positive non-residential evidence: office / retail / clinical uses without a home core.
  const nonRes =
    (uses.has("office") || uses.has("retail") || uses.has("clinic") || uses.has("classroom")) &&
    !(uses.has("bedroom") || uses.has("living"));

  if (nonRes || !dwelling) return null;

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
