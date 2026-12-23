/**
 * The storey-switcher arithmetic — which page of a multi-storey plan the preview is
 * showing, what its button says, and what a download of it is called.
 *
 * Pure and DOM-free on purpose, the way `pan-zoom.ts`'s geometry and `share.ts`'s codec
 * are: everything here is exercised by `playground/test/levels.test.ts` in Node, so the
 * selection rules are proved without a browser. `level-switcher.ts` owns the buttons and
 * `main.ts` owns the state; this module owns only the answers.
 *
 * It deliberately imports NOTHING — not even the core's `CompilePage` type. The whole
 * input is `{ level, name? }`, which keeps the module compilable in both the playground's
 * program and the root one (`test/level-filename-lockstep.test.ts` imports it), and keeps
 * a `?raw`/bundler concern out of a file that is just arithmetic.
 */

/** The part of the core's `CompilePage` the selector needs: a storey and its name. */
export interface LevelPage {
  /** The authored storey number (integer; 0 and negative are legal — a basement). */
  level: number;
  /** The storey's name (`level 1 "Ground floor"`), when the source gave one. */
  name?: string;
}

/**
 * The page to draw: the selected storey, else the LOWEST one.
 *
 * `pages` is `undefined` for a single-storey plan — the core omits the key entirely —
 * and this returns `undefined` for it, which is the signal to leave `compile()`'s own
 * `svg`/`scene` alone and hide the control. The `?? pages[0]` fallback matters beyond
 * first load: editing a 3-storey plan down to 2 while level 3 is selected must land on a
 * real page rather than a blank preview.
 */
export function selectPage<T extends LevelPage>(
  pages: readonly T[] | undefined,
  selected: number | null,
): T | undefined {
  if (!pages || pages.length === 0) return undefined;
  if (selected !== null) {
    const want = pages.find((p) => p.level === selected);
    if (want) return want;
  }
  return pages[0];
}

/** Read a storey only for the document decoded from this link. Old 3D links open all storeys. */
export function levelFromHash(hash: string): number | null {
  const match = /[#&]level=(-?\d+)(?:&|$)/.exec(hash);
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null;
}

/** Name the page in an address, for the full link and the address bar alike (RM9.352), replacing
 * the one it named. The existing 3D flag alone means All, and a single-storey link stays as it was. */
export function withLinkLevel(href: string, level: number | null | undefined): string {
  const at = href.indexOf("#");
  if (level === undefined) return href;
  if (at < 0) return level === null ? href : `${href}#level=${level}`;
  // A saved camera also names a storey. Keep it for the initial view and its reload,
  // but never let it put back a floor the reader has left (including a switch to All).
  const hash = href.slice(at);
  const previous = levelFromHash(hash);
  const dropCamera = previous !== null && previous !== level;
  const params = hash
    .slice(1)
    .split("&")
    .filter((p) => !p.startsWith("level=") && !(dropCamera && p.startsWith("camera=")));
  // Before the view flags, where `updateHash` writes it, so an address is spelled one way.
  const flags = params.findIndex((p) => p === "3d" || p === "edit");
  if (level !== null) params.splice(flags < 0 ? params.length : flags, 0, `level=${level}`);
  return params.length ? href.slice(0, at + 1) + params.join("&") : href.slice(0, at);
}

/** Only a multi-storey full link names a view. In 3D, no selection means the existing All view. */
export function linkLevel(
  pages: readonly LevelPage[] | undefined,
  selected: number | null,
  lastPicked: number | null,
  view3d: boolean,
): number | null | undefined {
  if (!pages || pages.length < 2) return undefined;
  if (view3d && selected === null) return null;
  // The unpicked Plan already opens at the lowest page without changing the legacy URL.
  const pick = selected ?? lastPicked;
  return pick === null ? undefined : selectPage(pages, pick)!.level;
}

/** What a short link carries after its id (RM9.352): the storey, unless it opens there anyway (the
 * lowest, or All, which a short link never opened). A fragment never reaches the server, so the id
 * and what is stored name the plan alone; the page `/s/<id>` answers hands it on. */
export function shortLinkLevel(pages: readonly LevelPage[] | undefined, level: number | null | undefined): string {
  return typeof level !== "number" || level === pages?.[0]?.level ? "" : `#level=${level}`;
}

export function linkLevelNote(level: number | null | undefined): string {
  if (level === undefined) return "";
  return level === null
    ? "The full link and a reload show all storeys in 3D. The short link opens the drawing at the lowest storey."
    : `Both links and a page reload open L${level}.`;
}

/** The compact button face — `L1`, `L-1` for a basement. The name goes in the title. */
export function levelButtonLabel(page: LevelPage): string {
  return `L${page.level}`;
}

/**
 * The full storey name for a `title`/`aria-label`, in the source's own vocabulary:
 * `level 1 "Ground floor"`, or just `level 1` when the plan named no storey. Quoting it
 * the way the language does is the point — the label is a pointer back into the source.
 */
export function levelButtonTitle(page: LevelPage): string {
  return page.name === undefined ? `level ${page.level}` : `level ${page.level} "${page.name}"`;
}

/**
 * The per-storey download name — `floorplan.svg` becomes `floorplan.L3.svg`.
 *
 * This is the CLI's own scheme, and it is one scheme on purpose: a plan exported from
 * the playground and the same plan run through `arch compile -o floorplan.svg` must
 * produce files with the same names, so a reader cannot be looking at `floorplan-3.svg`
 * in one place and `floorplan.L3.svg` in the other. The rule lives in
 * `src/cli/io.ts`'s `levelTarget`, which is Node-only (it is part of the CLI's path
 * layer), so this is a deliberate MIRROR rather than an import —
 * `test/level-filename-lockstep.test.ts` welds the two together so the copy cannot drift.
 *
 * `null` means "no storey selected" (a single-storey plan): the name is returned
 * untouched, which is what keeps every existing download byte-for-byte as it was.
 */
export function levelFileName(target: string, level: number | null): string {
  if (level === null) return target;
  const i = target.lastIndexOf(".");
  const slash = Math.max(target.lastIndexOf("/"), target.lastIndexOf("\\"));
  // No extension (or the only dot is in a directory name) → just append the suffix.
  if (i <= slash) return `${target}.L${level}`;
  return `${target.slice(0, i)}.L${level}${target.slice(i)}`;
}
