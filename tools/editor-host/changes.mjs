// What an edit does to the diagnostics, listed before the author confirms it: what is new, what was
// fixed, how many stayed, and what neither draft's check looked at. Built on `impact()`'s own
// `diagnostics` (`broke`, `healed`, `unchanged_count`) and on each draft's check coverage
// (`lintWithCoverage()`); this file pairs nothing across the drafts itself.
//
// Imports only the package root, `@chanmeng666/archlang`.
import { compile, impact, lintWithCoverage, resolvePlan } from "@chanmeng666/archlang";

/**
 * The rules `impact()` checks both drafts with: the package's own `lint()`, default ruleset. A
 * label, not a version: no ruleset version or digest is exposed, so `rules-differ` compares the
 * labels the host gives each draft's check, and a check labelled `"default"` is taken at its word.
 */
export const IMPACT_RULES = "default";

/**
 * The coverage skips that say what a plan lacks (no site, no use, one storey, no entrance), not
 * that a count or a cap stopped a rule part way, nor that a rule passed over one element it does
 * not measure. The package exports `LintSkipReason` as a type only, so this host cannot read the
 * list of reasons; every skip not named here, a reason added later among them, counts as a check
 * cut short (`check-truncated`): the budgets (`enclosure-budget`, `stair-budget`,
 * `annotation-budget`, `chain-line-budget`, `outdoor-budget`, `hint-budget`, `net-area-budget`,
 * `slope-budget`, `roof-line-budget`, `roof-conflict-budget`, `front-budget`, `furniture-budget`, `opening-budget`,
 * `plan-budget`), the caps (`net-area-cap`, `enclosure-pieces`, `block-stair`'s riser tries), a
 * floor that could not be measured (`unmeasured-floor`), and the skips filed for one element the
 * rule does not measure (`unsupported-host-geometry`, `curved-approach`, `curved-window-host`, `curved-wc-wall`,
 * `curved-landing-wall`, `wide-wc-pan`, `no-roof-plane`, `roof-junction`, `curved-opening-host`,
 * `curved-room-under-roof`, `overlapping-roofs`, `stair-roof-unclear`, `roof-outline`,
 * `curved-front-wall`, `unsized-column`, `landing-door`, `roof-not-carried`), and the checks the
 * calling program left out (`caller-skipped`):
 * the coverage folds those per storey, so a window that moves onto a curved wall beside another
 * leaves it the same, and the finding over it would read as fixed. Fail closed: a reason wrongly
 * left out of this list refuses an edit, never lets one through.
 */
export const PLAN_SKIPS = Object.freeze([
  "no-uses",
  "no-site",
  "no-orientation",
  "single-storey",
  "arc-window-unattributed",
  "window-onto-open-porch",
  "non-rectangular-room",
  "no-entrance",
  "no-brief",
  "no-dwelling",
  "no-operable-window-data",
  "balcony-only-entrance",
  "no-kitchen-fixtures",
  "open-exterior-run",
  "no-main-entrance",
  "non-dwelling",
  "no-bed",
  "no-storey-height",
  "no-vehicle-door",
]);

/**
 * Why the list says less than "new, fixed, unchanged", each with the host's explanation. A closed
 * set, read from codes, spans, levels, whether a step ran, and whether a message's text is the same
 * in both drafts; never from what a message says.
 */
export const NOTES = Object.freeze({
  "not-resolved":
    "this draft does not parse or resolve, so impact() paired nothing in it; both drafts' results are kept as returned, and no difference is shown as new or fixed",
  "check-skipped":
    "this draft's check did not run, so an empty list says nothing about it; no difference is shown as new or fixed",
  "out-of-range":
    "this draft holds a coordinate, length or drawing setting outside the modelling range: a value was refused, not a count or a cap that stopped the check part way, and what this draft's compile and check returned does not cover what was refused; no difference is shown as new or fixed",
  "check-truncated":
    "this draft's check stopped part way (it failed, or a count, a cap or a skip this host does not know cut a rule family short), so what it returned is not all there is; no difference is shown as new or fixed",
  "coverage-missing":
    "this draft's check ran but reported no coverage (or coverage this host cannot read), so what it did not look at is unknown; no difference is shown as new or fixed",
  "rules-differ":
    "the drafts' checks carry different rule labels (or a label other than the one impact() compares with), so a code that came or went may be the rules, not the edit; no difference is shown as new or fixed",
  unpairable:
    "this diagnostic cannot be tied to one object by what it says (its code, span and storey), so this list shows no difference as new or fixed; where impact() can tell the copy a finding was raised on, new-diagnostics names one that moved",
  "coverage-changed":
    "the two drafts' checks skipped different things, so a finding that came or went may be a rule that stopped or started judging, not the edit; no difference is shown as new or fixed",
  "finding-changed":
    "both drafts hold this finding, and its text is not the same in both, so it may be worse (a door that now swings further into a chair); it is not shown as unchanged, and no difference is shown as new or fixed",
  "fixed-or-skipped":
    "a finding is gone, but the candidate's check skipped rooms, and what it skips in a room is listed once however many objects stand there, so the object may have moved where nobody judges it; no difference is shown as new or fixed",
});

/** Why an `unpairable` diagnostic cannot be tied to one object. */
export const UNPAIRABLE_CAUSES = Object.freeze({
  "no-element": "it names no element (a plan-level diagnostic, with no UTF-16 span)",
  "same-span": "its draft returns it more than once at the same code, UTF-16 span and storey",
  "shared-statement":
    "its statement makes several elements (a `for` loop's body, or `walls from rooms`), walls included, listed by id",
  renumbered:
    "an id names a different statement in each draft (one the resolver assigned, moved by an element added or removed ahead of it; or one written in two statements, such as both branches of an `if`, when the edit switches which one stands), so impact() pairs the wrong objects; the ids are listed",
});

/** A draft's check: `{ rules, run(source) → { diagnostics, coverage } }`, `null` for none. */
const DEFAULT_CHECK = Object.freeze({ rules: IMPACT_RULES, run: (source) => lintWithCoverage(source) });

/**
 * The rooms whose net area changed though their own row did not, on every storey. `impact()` keeps them
 * out of `changed`, in a list of their own: a wall on or in the room changed, its outline did not.
 * `level` is the storey as `impact()` names it, `null` in a plan without `level` blocks.
 */
export function netAreaRows(report) {
  const lowest = report?.coverage?.elements?.after?.[0] ?? null;
  const rows = (level, list) => (list ?? []).map(({ id, name, net_area_m2 }) => ({ level, id, name, net_area_m2 }));
  return [
    ...rows(lowest, report?.net_areas),
    ...(report?.other_storeys ?? []).flatMap((s) => rows(s.level, s.net_areas)),
  ];
}

/** Words of a plan on one line: they cannot pass for a line of a report. */
const oneLine = (x) => String(x).replace(/\s+/g, " ");

/** Those rooms in words, for a report: `hall on storey 2 (23.6 → 23.4 m²)`. */
export const netAreasText = (rows) =>
  rows
    .map(({ level, id, name, net_area_m2: net }) => {
      const storey = level === null ? "" : ` on storey ${level}`;
      return `${oneLine(id ?? name)}${storey} (${net.before} → ${net.after} m²)`;
    })
    .join(", ");

/** Compare the same reports as impact(), without changing the raw check kept for the editor. */
function combinedDiagnostics(compiled, checked) {
  return [...compiled, ...(checked ?? []).filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? ""))];
}

/** What a check result holds when a part of it is absent. */
const NOTHING = Object.freeze({ diagnostics: null, coverage: null, unchecked: null });

/**
 * Run one draft's check; never throws. A check that throws, or returns no list of diagnostics, is
 * `truncated`; one that returns diagnostics with no coverage (a plain `lint()`), or coverage this
 * host cannot read, ran with `coverage: null`, and `coverageMissing` says which.
 */
function runCheck(check, source) {
  if (check === null) return { ran: false, reason: "skipped", rules: null, ...NOTHING };
  const c = check ?? DEFAULT_CHECK;
  const rules = typeof c?.rules === "string" ? c.rules : null;
  try {
    const out = c.run(source);
    const diagnostics = Array.isArray(out) ? out : out?.diagnostics;
    if (!Array.isArray(diagnostics))
      return { ran: false, reason: "truncated", failure: "no list of diagnostics", rules, ...NOTHING };
    const given = Array.isArray(out) ? null : (out.coverage ?? null);
    let coverage = null;
    let unchecked = null;
    let coverageMissing = given === null ? "none" : null;
    if (given !== null)
      try {
        unchecked = uncheckedOf(given);
        coverage = structuredClone(given);
      } catch {
        coverageMissing = "malformed";
      }
    return {
      ran: true,
      reason: null,
      rules,
      diagnostics: structuredClone(diagnostics),
      coverage,
      unchecked,
      ...(coverageMissing ? { coverageMissing } : {}),
    };
  } catch (e) {
    return { ran: false, reason: "truncated", failure: String(e), rules, ...NOTHING };
  }
}

/**
 * What a check's coverage says it did not look at: families that did not fully run, and
 * unclassified rooms. Throws on coverage of another shape; `runCheck()` catches it.
 */
function uncheckedOf(coverage) {
  if (!Array.isArray(coverage?.families) || !Array.isArray(coverage.unclassifiedRooms))
    throw new TypeError("coverage without families or unclassifiedRooms");
  return {
    families: coverage.families
      .filter((f) => f.status !== "ran")
      .map((f) => ({
        family: f.family,
        status: f.status,
        skipped: (f.skipped ?? []).map((s) => ({
          reason: s.reason,
          ...(s.cap ? { cap: s.cap } : {}),
          ...(s.roomIds ? { rooms: [...s.roomIds] } : {}),
          ...(s.level !== undefined ? { level: s.level } : {}),
          ...(s.levels ? { levels: [...s.levels] } : {}),
        })),
      })),
    unclassifiedRooms: coverage.unclassifiedRooms.map((u) => ({
      id: u.id,
      ...(u.level !== undefined ? { level: u.level } : {}),
    })),
  };
}

/** A `check-truncated` note for every skip in a draft's coverage that is not a plan skip. */
function cutShort(draft, unchecked) {
  const plan = new Set(PLAN_SKIPS);
  const notes = [];
  for (const f of unchecked?.families ?? [])
    for (const s of f.skipped)
      if (!plan.has(s.reason))
        notes.push({
          kind: "check-truncated",
          draft,
          cause: s.reason,
          family: f.family,
          ...(s.cap ? { cap: s.cap } : {}),
        });
  return notes;
}

/** Diagnostics one draft returns more than once at the same code, UTF-16 span, storey and file. */
function sameSpan(draft, diagnostics) {
  const seen = new Map();
  for (const d of diagnostics) {
    if (!d.span) continue;
    const key = JSON.stringify([d.code ?? d.severity, d.span.start, d.span.end, d.level ?? null, d.file ?? null]);
    const hit = seen.get(key);
    if (hit) hit.count++;
    else
      seen.set(key, {
        kind: "unpairable",
        cause: "same-span",
        draft,
        code: d.code ?? null,
        span: { start: d.span.start, end: d.span.end },
        level: d.level ?? null,
        count: 1,
      });
  }
  return [...seen.values()].filter((n) => n.count > 1);
}

/**
 * How `impact()` names an element in its diagnostics: by its id, except an opening `walls from
 * rooms` derives for `open between a and b` with no written id, named by that clause, and the
 * `walls from rooms` statement itself (its `nameOf`). Read from the resolved element's
 * `_derived` record, as `statementsOf()` reads `_file`.
 */
function impactName(e, id) {
  if (e.kind === "walls") return e._instance ? `walls from rooms in ${e._instance}` : "walls from rooms";
  const d = e.kind === "opening" ? e._derived : undefined;
  if (d && !d.idAuthored && Array.isArray(d.between)) return `opening between ${d.between[0]} and ${d.between[1]}`;
  return id;
}

/**
 * Where each element's statement stands, over the elements `impact()` names diagnostics by
 * (`resolvePlan()`'s, every storey's together, an imported one left out), and over every wall
 * the plan resolves to as well: `walls from rooms` is one element to `impact()`, but the walls it
 * makes are many, each with that statement's span. `[start, end, id, name]` rows, `name` being
 * how `impact()` names the element (`impactName()`; a wall's is its id: `impact()` names no
 * diagnostic by a wall); empty when the plan does not resolve.
 */
function statementsOf(source) {
  const { ir, levels } = resolvePlan(source);
  if (!ir) return [];
  const plans = levels.length > 0 ? levels.map((l) => l.ir) : [ir];
  const rows = [];
  for (const plan of plans)
    for (const [i, e] of [...plan.elements, ...(plan.walls ?? [])].entries()) {
      if (!e.span || e._file !== undefined) continue;
      const id = e.id ?? `${e.kind} #${i}`;
      rows.push([e.span.start, e.span.end, id, i < plan.elements.length ? impactName(e, id) : id]);
    }
  return rows;
}

/**
 * Diagnostics whose innermost statement makes more than one element (a `for` loop's body, the
 * walls of `walls from rooms`): the span both copies share does not tell them apart, so this list
 * refuses. `impact()` knows the copy a finding was raised on (RM2.3), but not one of `walls from rooms`
 * or one read back from JSON.
 */
function sharedStatement(draft, statements, diagnostics) {
  const notes = [];
  for (const d of diagnostics) {
    if (!d.span || d.file !== undefined) continue;
    const rows = statements.filter(([a, b]) => a <= d.span.start && b >= d.span.end);
    if (rows.length === 0) continue;
    const inner = Math.min(...rows.map(([a, b]) => b - a));
    const ids = [...new Set(rows.filter(([a, b]) => b - a === inner).map(([, , id]) => id))].sort();
    if (ids.length > 1)
      notes.push({
        kind: "unpairable",
        cause: "shared-statement",
        draft,
        code: d.code ?? null,
        span: { start: d.span.start, end: d.span.end },
        level: d.level ?? null,
        ids,
      });
  }
  return notes;
}

/**
 * The keeps that broke, healed, appeared or vanished, from `impact()`'s own `keeps` (it takes a
 * broken hard keep's `W_KEEP_VIOLATED` out of its diagnostics once both sides resolve, and a soft
 * or advisory keep is never a diagnostic): each in the draft where it stands broken or written,
 * with the targets it names whose element changed. Empty when neither draft has a keep (`impact()`
 * then reports no `keeps`); `null` when the sides were not compared (a draft does not resolve).
 */
function keepsOf(report) {
  if (!report.keeps) return report.ok ? [] : null;
  const where = { broke: "candidate", healed: "original", added: "candidate", removed: "original" };
  return Object.entries(where).flatMap(([status, draft]) =>
    (report.keeps[status] ?? []).map((k) => ({
      status,
      draft,
      keep: k.keep,
      grade: structuredClone(k.grade),
      level: k.level ?? null,
      occurrence: k.occurrence,
      changed: [...k.changed],
    })),
  );
}

/**
 * The window one edit stands in: the two texts' common start `p` and common end `s` (taken after
 * the start, so they never overlap). A statement wholly before the window is at the same offsets
 * in both texts, one wholly after it is shifted by the change in length, and one that overlaps it
 * is the statement the edit changed.
 */
export function editWindow(a, b) {
  let p = 0;
  const shorter = Math.min(a.length, b.length);
  while (p < shorter && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let s = 0;
  while (s < shorter - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  return { p, s };
}

/**
 * Ids that name a different statement in each draft. An id the resolver assigned (`room_2`) moves
 * to another element when an element ahead of it comes or goes, and `impact()` pairs by id, so a
 * warning on Bedroom B reads as fixed at `room_3` and new at `room_4`: read from the statement's
 * text, which a one-number edit does not change. An id written in its statement (`id=bed_b`) is the
 * author's and stays with it, so a change to that statement's own text is not a renumbering; but
 * the author can write one id in two statements (both branches of an `if`), and an edit that
 * switches the branch moves the id to the other statement with a warning that reads the same. A
 * written id is read from where its statements stand instead: each one outside the edit's window
 * (`editWindow()`) must stand, carried across it, where a statement with that id stands in the
 * other draft. `null` when there is none.
 */
function renumbered(sources, statements) {
  // `id=<id>` in the statement, the id as a whole word: the author wrote it.
  const written = (text, id) => [...text.matchAll(/\bid\s*=\s*([\w|-]+)/g)].some((m) => m[1] === id);
  const texts = (draft) => {
    const out = new Map();
    for (const [a, b, id] of statements[draft]) {
      const text = sources[draft].slice(a, b);
      if (written(text, id)) continue;
      out.set(id, [...new Set([...(out.get(id) ?? []), text])].sort());
    }
    return out;
  };
  const before = texts("original");
  const after = texts("candidate");
  const ids = new Set(
    [...before.keys()].filter(
      (id) => after.has(id) && JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id)),
    ),
  );
  // Written ids: where their statements stand, carried across the edit's window.
  const { p, s } = editWindow(sources.original, sources.candidate);
  const shift = sources.candidate.length - sources.original.length;
  const ends = { original: sources.original.length - s, candidate: sources.candidate.length - s };
  const spansOf = (draft) => {
    const out = new Map();
    for (const [a, b, id] of statements[draft])
      if (written(sources[draft].slice(a, b), id)) out.set(id, [...(out.get(id) ?? []), [a, b]]);
    return out;
  };
  const spans = { original: spansOf("original"), candidate: spansOf("candidate") };
  const carried = (from, [a, b]) => {
    const k = from === "original" ? shift : -shift;
    if (b <= p) return [a, b];
    if (a >= ends[from]) return [a + k, b + k];
    return null; // the statement the edit changed
  };
  for (const [from, to] of [
    ["original", "candidate"],
    ["candidate", "original"],
  ])
    for (const [id, rows] of spans[from]) {
      const there = spans[to].get(id);
      if (!there) continue; // gone or new: impact() lists its findings as fixed or new
      for (const row of rows) {
        const at = carried(from, row);
        if (at && !there.some(([a, b]) => a === at[0] && b === at[1])) ids.add(id);
      }
    }
  const sorted = [...ids].sort();
  return sorted.length > 0 ? { kind: "unpairable", cause: "renumbered", draft: null, ids: sorted } : null;
}

/**
 * The codes of the catalogue's limits family (`src/error-catalog/limits.ts`: budgets and caps; the
 * package exports the catalogue, not its families, so the list is written here and a test holds
 * it to that family): what a compile files when a count or a cap stopped it or cut its report short
 * (`W_DIAGNOSTIC_LIMIT`: further diagnostics were not collected; `W_LABEL_LIMIT`: the rest of the
 * labels were not moved). One in a draft's compile is a check cut short.
 */
export const LIMIT_CODES = Object.freeze([
  "E_DIAGNOSTIC_LIMIT",
  "E_ELEMENT_LIMIT",
  "E_DRAWING_LIMIT",
  "E_INPUT_TOO_LARGE",
  "E_OUT_OF_RANGE",
  "E_RANGE_LIMIT",
  "E_RATE_LIMITED",
  "E_RULESET_VALUE",
  "E_STEP_LIMIT",
  "E_WHILE_LIMIT",
  "W_DIAGNOSTIC_LIMIT",
  "W_LABEL_LIMIT",
]);

/**
 * The limits-family codes that refuse a value rather than say a count or a cap stopped the work part
 * way: a coordinate, length or drawing setting outside the modelling range (`E_OUT_OF_RANGE`). One
 * in a draft's compile is an `out-of-range` note, not `check-truncated`. The other limits codes that
 * are not a count never reach this host's compile list: `E_INPUT_TOO_LARGE` and `E_RATE_LIMITED`
 * are a hosted server's refusals, and `E_RULESET_VALUE` is `lint()`'s, in a check that then reports
 * no coverage (`coverage-missing`).
 */
export const RANGE_CODES = Object.freeze(["E_OUT_OF_RANGE"]);

/**
 * A `finding-changed` note for every object whose findings under one code `impact()` calls unchanged
 * though their text differs between the drafts: it pairs by code and object, so a shortfall that grew
 * reads as the same finding. What it lists as new or fixed is taken out first. The object is the
 * innermost statement's element, named as `impact()` names it (`impactName()`: a room-derived
 * opening by its `open between` clause, not its resolved id), so what it lists is taken out at its
 * own object, and two rooms that trade the same two texts are two changes, not none. A
 * text that differs only because the edited number stands in it is refused too: whether it is worse is
 * the author's to judge. A hard keep's `W_KEEP_VIOLATED` is left to `keepsOf()` when the edit changes
 * which keeps hold.
 */
function changedFindings(report, raw, statements) {
  const { broke, healed, added, removed } = report.keeps ?? {};
  const keepsMoved = [broke, healed, added, removed].some((k) => k?.length > 0);
  const objectOf = (draft, d) => {
    if (!d.span || d.file !== undefined) return null;
    const rows = statements[draft].filter(([a, b]) => a <= d.span.start && b >= d.span.end);
    if (rows.length === 0) return null;
    return rows.reduce((x, y) => (y[1] - y[0] < x[1] - x[0] ? y : x))[3];
  };
  // A plan without `level` blocks is the other's lowest storey, as `impact` compares them: that one has no number here.
  const { before: was, after: now } = report.coverage?.elements ?? {};
  const flat = was?.length === 1 && now?.length === 1 && (was[0] === null) !== (now[0] === null);
  const storey = (level) => (flat && level === (was[0] ?? now[0]) ? null : (level ?? null));
  const texts = (draft, gone) => {
    const rows = combinedDiagnostics(raw[draft].compile, raw[draft].check.diagnostics)
      .filter((d) => !(keepsMoved && d.code === "W_KEEP_VIOLATED"))
      .map((d) => ({ d, object: objectOf(draft, d) }));
    for (const g of gone) {
      const same = ({ d }) => d.code === g.code && d.message === g.message && (d.level ?? null) === (g.level ?? null);
      // One that says no element (`among`) stands at its statement, which is named by its first copy.
      const object = g.element ?? g.among?.[0];
      const named = rows.findIndex((r) => same(r) && r.object === object);
      const at = named >= 0 ? named : rows.findIndex(same);
      if (at >= 0) rows.splice(at, 1);
    }
    const out = new Map();
    for (const { d, object } of rows) {
      const key = JSON.stringify([d.code ?? null, object, storey(d.level)]);
      out.set(key, [...(out.get(key) ?? []), String(d.message)].sort());
    }
    return out;
  };
  const before = texts("original", report.diagnostics.healed);
  const after = texts("candidate", report.diagnostics.broke);
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((k) => JSON.stringify(before.get(k)) !== JSON.stringify(after.get(k)))
    .sort()
    .map((k) => {
      const [code, object, level] = JSON.parse(k);
      return { kind: "finding-changed", draft: null, code, ...(object === null ? {} : { ids: [object] }), level };
    });
}

/**
 * A `fixed-or-skipped` note for every skip the candidate's coverage files for named rooms, when a
 * check finding is gone. The coverage names a room once however many pieces or doors the rule passed
 * over in it, so a piece moved into a room already skipped leaves both drafts' coverage the same, and
 * its finding goes because nothing judged it. The package does not export which family a code belongs
 * to, so any family's skip counts. `widthOnly` is the caller's word that the edit changes one door's width in
 * place and nothing else (`previewEdit()` proves it first): that carries nothing into another room, so
 * what it cures is listed as fixed. `report.changed` cannot say so: it is the lowest storey's (the others are in
 * `report.other_storeys`), and
 * calls a door that moved as it widened a resize.
 */
function fixedOrSkipped(report, unchecked, widthOnly) {
  if (widthOnly || !report.diagnostics.healed.some((d) => d.channel === "lint")) return [];
  return unchecked.candidate.families.flatMap((f) =>
    f.skipped
      .filter((s) => s.rooms?.length > 0)
      .map((s) => ({
        kind: "fixed-or-skipped",
        draft: "candidate",
        cause: s.reason,
        family: f.family,
        ids: [...s.rooms],
        level: s.level ?? null,
      })),
  );
}

/** One entry of the list: which draft it stands in, the object it names, and its code. */
function itemOf(draft, d) {
  return {
    draft,
    object: d.element ?? null,
    // One statement made several objects and the diagnostic says none of them: all it could be about.
    ...(d.among ? { among: d.among, among_count: d.among_count } : {}),
    code: d.code,
    severity: d.severity,
    level: d.level ?? null,
    channel: d.channel,
  };
}

/**
 * The list of what an edit does to the diagnostics, from `original` to `candidate`. Pure; writes
 * nothing.
 *
 * - `new`: `impact()`'s `diagnostics.broke`, each in the candidate draft, with the object it names.
 * - `fixed`: `impact()`'s `diagnostics.healed`, each in the original draft.
 * - `unchanged`: `{ count }` only: `impact()` reports how many, not which.
 * - `keeps`: the keeps that broke or healed, or that the edit makes appear or vanish (`keepsOf`).
 * - `unchecked`: each draft's own, from its check's coverage (`null` when it has none).
 * - `notes`: every reason the list says less (`NOTES`).
 * - `raw`: both drafts' compile and check results, as returned, always kept.
 *
 * `compared` is false when either draft does not resolve, holds a value out of the modelling
 * range (`out-of-range`), either check did not run, stopped part way (it failed, a skip other
 * than a `PLAN_SKIPS` one, or a limit code in its compile) or reported no coverage, the rule
 * labels differ, the two drafts' coverage differs, a finding in both drafts reads differently in each
 * (`finding-changed`), a finding is gone while the candidate's check skipped rooms, unless
 * `opts.widthOnly`
 * (`fixed-or-skipped`), or a diagnostic cannot be tied to one copy (the same diagnostic twice at one span, a statement that
 * makes several elements, such as a `for` loop's body or `walls from rooms`, or an id that names a
 * different statement in each draft); `new`, `fixed`
 * and `unchanged` are then `null`, never an empty list, and only `raw` stands.
 *
 * `opts.impact` is an `impact(original, candidate)` report already made; `opts.checks` gives each
 * draft's check (`{ original, candidate }`, each `{ rules, run }` or `null` for none; absent: the
 * package's `lintWithCoverage()` under `IMPACT_RULES`); `opts.widthOnly` says the caller has shown that
 * one door's width changed in place and nothing else did.
 */
export function diagnosticList(original, candidate, opts = {}) {
  const report = opts.impact ?? impact(original, candidate);
  const sources = { original, candidate };
  const raw = {};
  for (const draft of ["original", "candidate"]) {
    const compiled = compile(sources[draft]);
    raw[draft] = {
      compile: structuredClone(compiled.diagnostics),
      check: runCheck(opts.checks?.[draft], sources[draft]),
    };
  }
  const notes = [];
  const statements = { original: statementsOf(original), candidate: statementsOf(candidate) };
  for (const draft of ["original", "candidate"]) {
    const { compile: c, check } = raw[draft];
    if (!report.ok && c.some((d) => d.severity === "error")) notes.push({ kind: "not-resolved", draft });
    if (check.reason === "skipped") notes.push({ kind: "check-skipped", draft });
    if (check.reason === "truncated") notes.push({ kind: "check-truncated", draft, cause: "failed" });
    // A draft that does not resolve has no coverage to give, and its own note says so.
    if (check.ran && check.coverageMissing && !c.some((d) => d.severity === "error"))
      notes.push({ kind: "coverage-missing", draft, cause: check.coverageMissing });
    notes.push(...cutShort(draft, check.unchecked));
    for (const d of c)
      if (RANGE_CODES.includes(d.code)) notes.push({ kind: "out-of-range", draft, cause: d.code });
      else if (LIMIT_CODES.includes(d.code)) notes.push({ kind: "check-truncated", draft, cause: d.code });
    const all = combinedDiagnostics(c, check.diagnostics);
    notes.push(...sameSpan(draft, all), ...sharedStatement(draft, statements[draft], all));
  }
  if (!report.ok && !notes.some((n) => n.kind === "not-resolved")) notes.push({ kind: "not-resolved", draft: null });
  const moved = renumbered(sources, statements);
  if (moved) notes.push(moved);
  // Labels only: a check that was not run has none; one with no string label differs.
  const checks = [raw.original.check, raw.candidate.check].filter((c) => c.reason !== "skipped");
  if (checks.some((c) => c.rules !== IMPACT_RULES))
    notes.push({
      kind: "rules-differ",
      original: raw.original.check.rules,
      candidate: raw.candidate.check.rules,
      impact: IMPACT_RULES,
    });
  const unchecked = { original: raw.original.check.unchecked, candidate: raw.candidate.check.unchecked };
  // A draft with no coverage (it did not resolve, its check did not run, or it reported none) has
  // its own note above.
  if (
    unchecked.original !== null &&
    unchecked.candidate !== null &&
    JSON.stringify(unchecked.original) !== JSON.stringify(unchecked.candidate)
  )
    notes.push({ kind: "coverage-changed" });
  const blocking = new Set([
    "not-resolved",
    "out-of-range",
    "check-skipped",
    "check-truncated",
    "coverage-missing",
    "rules-differ",
    "coverage-changed",
  ]);
  let compared = notes.every((n) => !blocking.has(n.kind) && !(n.kind === "unpairable" && n.cause !== "no-element"));
  if (compared) {
    const doubts = [
      ...changedFindings(report, raw, statements),
      ...fixedOrSkipped(report, unchecked, opts.widthOnly === true),
    ];
    notes.push(...doubts);
    compared = doubts.length === 0;
  }
  let items = { new: null, fixed: null, unchanged: null };
  if (compared) {
    items = {
      new: report.diagnostics.broke.map((d) => itemOf("candidate", d)),
      fixed: report.diagnostics.healed.map((d) => itemOf("original", d)),
      unchanged: { count: report.diagnostics.unchanged_count },
    };
    for (const i of [...items.new, ...items.fixed])
      if (i.object === null)
        notes.push(
          i.among
            ? // Its statement made several objects and it says none: not a plan-level diagnostic.
              {
                kind: "unpairable",
                cause: "shared-statement",
                draft: i.draft,
                code: i.code,
                level: i.level,
                ids: i.among,
              }
            : { kind: "unpairable", cause: "no-element", draft: i.draft, code: i.code, level: i.level },
        );
  }
  // One note per distinct finding: a diagnostic listed twice gives the same note twice.
  const distinct = [...new Map(notes.map((n) => [JSON.stringify(n), n])).values()];
  return { compared, ...items, keeps: keepsOf(report), unchecked, notes: distinct, raw };
}

/** How the list names one entry: its code, the object, and the storey on a multi-storey plan. */
function where(i) {
  const more = i.among && i.among_count > i.among.length ? ` and ${i.among_count - i.among.length} more` : "";
  const at =
    i.object !== null
      ? ` at ${i.object}`
      : i.among
        ? ` at one of ${i.among.length ? `${i.among.join(", ")}${more}` : `${i.among_count} objects`}`
        : " (no object)";
  return `${i.code}${at}${i.level === null ? "" : ` on level ${i.level}`}`;
}

/** The list as lines for the editor, in English: the entries, the count, what is unchecked, and the notes. */
export function presentDiagnostics(list) {
  const lines = [];
  if (!list.compared) {
    const n = (r) => combinedDiagnostics(r.compile, r.check.diagnostics).length;
    lines.push(
      `not compared; kept as returned: original ${n(list.raw.original)} diagnostics, candidate ${n(list.raw.candidate)}`,
    );
  } else {
    for (const i of list.new) lines.push(`new in the candidate: ${where(i)}`);
    for (const i of list.fixed) lines.push(`fixed, was in the original: ${where(i)}`);
    lines.push(`unchanged: ${list.unchanged.count}`);
  }
  const keepWords = { broke: "keep broken", healed: "keep healed", added: "keep added", removed: "keep removed" };
  for (const k of list.keeps ?? []) lines.push(`${keepWords[k.status]}, in the ${k.draft}: ${k.keep}`);
  for (const draft of ["original", "candidate"]) {
    const u = list.unchecked[draft];
    if (u === null) {
      lines.push(`unchecked in the ${draft}: unknown (no coverage)`);
      continue;
    }
    for (const f of u.families)
      lines.push(
        `unchecked in the ${draft}: ${f.family} ${f.status} (${f.skipped
          .map((s) => `${s.reason}${s.rooms ? `: ${s.rooms.join(", ")}` : ""}`)
          .join("; ")})`,
      );
    if (u.unclassifiedRooms.length > 0)
      lines.push(`unchecked in the ${draft}: no use for ${u.unclassifiedRooms.map((r) => r.id).join(", ")}`);
  }
  for (const n of list.notes) {
    const what = [
      n.code ?? "",
      n.span ? `at ${n.span.start}-${n.span.end}` : "",
      n.level === null || n.level === undefined ? "" : `on level ${n.level}`,
      n.count ? `x${n.count}` : "",
      n.ids ? `(${n.ids.join(", ")})` : "",
      n.kind === "out-of-range" ? `(${n.cause})` : "",
      n.kind === "check-truncated" ? `(${n.cause}${n.cap ? `/${n.cap}` : ""}${n.family ? ` ${n.family}` : ""})` : "",
      n.kind === "coverage-missing" ? `(${n.cause})` : "",
      n.kind === "fixed-or-skipped" ? `(${n.cause} ${n.family})` : "",
      n.kind === "rules-differ" ? `original ${n.original}, candidate ${n.candidate}, impact ${n.impact}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const cause = n.kind === "unpairable" ? ` (${n.cause})` : "";
    lines.push(`note: ${n.kind}${cause}${n.draft ? ` in the ${n.draft}` : ""}${what ? `: ${what}` : ""}`);
  }
  // Each kind's explanation once, after the notes that name it.
  for (const kind of new Set(list.notes.map((n) => n.kind))) lines.push(`why ${kind}: ${NOTES[kind]}`);
  for (const cause of new Set(list.notes.filter((n) => n.kind === "unpairable").map((n) => n.cause)))
    lines.push(`why ${cause}: ${UNPAIRABLE_CAUSES[cause]}`);
  return lines;
}
