/**
 * The EXECUTABLE-SPEC gate — every form `spec.llm.md` teaches must actually compile,
 * and every illegality it names must actually be refused.
 *
 * ## Why this file exists
 *
 * `spec.llm.md` is generated from hand-typed grammar strings in
 * `scripts/gen-llm-spec.ts`. Because the generator faithfully reproduces whatever was
 * typed, `npm run check:drift` stayed green for releases while **seven of nineteen
 * grammar lines were factually wrong and four taught forms that do not compile**
 * (`7377a65`); the sibling GBNF generator had eleven more (`2ac49ef`). Measured
 * downstream, 11 of 18 LLM generations failed. The drift gate cannot see any of it:
 * it compares a generator's OUTPUT to the committed file, which proves reproducibility,
 * never correctness.
 *
 * **Only execution can close that gap.** So this file runs the spec through the real
 * compiler:
 *
 *  1. **Every documented form compiles clean.** A minimal snippet per form, written by
 *     copying its grammar line. This is what catches a WRONG ORDER: a snippet copied
 *     from a line that lies does not compile.
 *  2. **Every illegality the spec names is refused with its catalogued code.** With the
 *     distinction that matters kept explicit — a diagnostic with **no `code`** is a parse
 *     error, a catalogued `E_*` is a resolve-time refusal — so a form that quietly
 *     downgrades from one to the other is a failure, not a pass.
 *  3. **The binding.** Set-equality between documented and covered KEYWORDS catches a new
 *     keyword; {@link clauseAtoms} coverage catches a new CLAUSE on an existing keyword.
 *     `clauseAtoms` is the exact inverse of `assertDoorEnumsRendered` /
 *     `assertVocabRendered`: those assert "a table entry has a rendering", this asserts
 *     "a rendering has an exercise".
 *  4. **Anti-vacuity.** `clauseAtoms` is pinned against a synthetic line, and a planted
 *     new clause with no snippet is PROVED to be caught.
 *
 * ## When this goes red
 *
 * A failing positive snippet means **the spec is wrong — fix the generator, not the
 * corpus.** (Unless you conclude the PARSER is wrong, in which case stop and raise it:
 * changing compiler behaviour to match a doc is how a doc becomes the spec by accident.)
 * A failing coverage assertion means a keyword or clause was added to the spec with no
 * snippet proving it works: add the snippet.
 *
 * The "compiles clean" definition and the collect-then-`expect([])` shape are borrowed
 * verbatim from `test/docs-fences.test.ts`, so one run reports the FULL list rather than
 * aborting on the first failure. The corpus is inline (the `test/door-enums.test.ts`
 * precedent): ~50 one-line `.arch` files in a directory would be far worse to review.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  lint,
  resolvedToJson,
  formatDiagnostic,
  ERROR_CATALOG,
} from "../src/index.js";
import {
  assertScriptingKeywordsTaught,
  clauseAtoms,
  CLAUSE_ATTRIBUTES,
  ELEMENT_GRAMMAR,
  LEAD_EXAMPLE,
  renderLlmSpec,
  SCRIPTING_KEYWORDS,
  SETTING_GRAMMAR,
  SPEC_EXAMPLES,
  STATEMENT_GRAMMAR,
} from "../scripts/gen-llm-spec.js";
import { AUTO_DIMS_MODES, AXIS_ALIGNS, FURNITURE_ANCHORS, OUTDOOR_KINDS, REL_ALIGNS } from "../src/ast.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { travelVector, verticalsOf } from "../src/vertical.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** `test/docs-fences.test.ts`'s definition of clean, verbatim: errors only. A doc
 *  example may be architecturally imperfect (warnings are fine); it may not fail to
 *  compile. `noCache` so a snippet is never served from a sibling test's memo. */
const errorsOf = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");

/** Wrap a body in the smallest legal plan. */
const plan = (body: string): string => `plan "Spec" {\n  units mm\n${body}\n}\n`;

/** A closed exterior box every opening/fixture snippet can host onto. */
const BOX = `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
/** …plus the room that fills it, for `swing into` / `in <room>` clauses. */
const ROOM = `  room id=r1 at (0,0) size 8000x5000 uses living`;

/** A relational direction that actually aligns on `edge`'s own cross axis — `right-of`
 *  for a vertical edge, `below` for a horizontal one. Derived from `AXIS_ALIGNS`, so a
 *  seventh edge added there is paired with a direction that takes it without anyone
 *  editing this file, and a REORDERED table cannot quietly re-pair the existing six. */
const dirForAlign = (edge: string): string =>
  (AXIS_ALIGNS.v as readonly string[]).includes(edge) ? "right-of" : "below";

interface Snippet {
  /** The documented keyword this snippet exercises. */
  keyword: string;
  /** What form it is copied from — printed on failure. */
  note: string;
  src: string;
}

// ---------------------------------------------------------------------------
// 1. The positive corpus — every documented form, copied from its grammar line
// ---------------------------------------------------------------------------

const POSITIVE: Snippet[] = [
  // --- wall -----------------------------------------------------------------
  {
    keyword: "wall",
    note: "id= leads, material + scale/angle, close",
    src: plan(
      `  wall id=w1 exterior thickness 200 material brick scale 2 angle 30 { (0,0) (6000,0) (6000,4000) (0,4000) close }`,
    ),
  },
  {
    // Once a PARSE_ERRORS row (rule 6 said id= leads); since card CO-1 `id=` may follow the category.
    keyword: "wall",
    note: "`id=` after the category (rule 6)",
    src: plan(`  wall exterior id=w1 thickness 200 { (0,0) (4000,0) close }`),
  },
  {
    keyword: "wall",
    note: "arc edge: radius + cw + major",
    src: plan(`  wall id=drum exterior thickness 200 { (0,0) arc (6000,0) radius 4000 cw major (6000,4000) }`),
  },
  {
    keyword: "wall",
    note: "arc edge: the ccw default, spelled",
    src: plan(`  wall id=bow exterior thickness 200 { (0,0) arc (6000,0) radius 4000 ccw }`),
  },
  {
    keyword: "wall",
    note: "`scale`/`angle`: either order, each once — the reverse order the line promises",
    src: plan(`  wall id=w1 exterior thickness 200 material concrete angle 30 scale 2 { (0,0) (4000,0) close }`),
  },
  {
    keyword: "wall",
    note: "the vertical `height` clause, before the body and after `material`",
    src: plan(`  wall id=w1 exterior thickness 200 material brick height 2400 { (0,0) (4000,0) close }`),
  },
  {
    keyword: "wall",
    note: "`status` (B3a) after `height`, before the body or the pairwise form: each of the three",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n` +
        `  wall id=e exterior thickness 200 height 2400 status existing around [a b]\n` +
        `  wall id=p partition thickness 100 status demolish between a and b\n` +
        `  wall id=n partition thickness 100 status new { (0,2500) (4000,2500) }`,
    ),
  },
  {
    keyword: "wall",
    note: "a measured face on either side, after the wall's other clauses",
    src: plan(
      `  wall exterior thickness 720 retaining left face left { (0,0) (7520,0) }\n` +
        `  wall exterior thickness 660 face right { (7520,8000) (7520,0) }`,
    ),
  },
  {
    keyword: "wall",
    // BW15.4: an annotation of the side earth lies on, after `status`, before the point body.
    note: "`retaining left|right` after `status`, and alone",
    src: plan(
      `  wall id=t garden thickness 300 status new retaining right { (0,6000) (6000,6000) }\n` +
        `  wall id=u garden thickness 300 retaining left { (0,7000) (6000,7000) }`,
    ),
  },
  {
    keyword: "wall",
    // RM9.63: the author's annotation, a bare word anywhere among the head clauses.
    note: "`load_bearing` after the other head clauses, before them, and on a pairwise wall",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n` +
        `  wall id=t garden thickness 300 status new retaining right load_bearing { (0,6000) (6000,6000) }\n` +
        `  wall id=u garden thickness 300 load_bearing material brick { (0,7000) (6000,7000) }\n` +
        `  wall id=p partition thickness 100 load_bearing between a and b`,
    ),
  },
  {
    keyword: "wall",
    note: "the pairwise forms (ADR 0028 §4): `between <A> and <B>`, `around [<A> …]`",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n` +
        `  wall id=e exterior thickness 200 around [a b]\n  wall id=p partition thickness 100 between a and b`,
    ),
  },

  // --- room -----------------------------------------------------------------
  {
    keyword: "room",
    note: "absolute: at + size + label at + uses (several)",
    src: plan(`  room id=r1 at (0,0) size 6000x4000 label "Living" at (3000,2000) uses living kitchen`),
  },
  {
    keyword: "room",
    note: "relational: right-of + align + gap",
    src: plan(
      `  room id=a at (0,0) size 3000x3000\n  room id=b right-of a align top gap 200 size 3000x3000\n  room id=c below a align center gap 100 size 3000x2000`,
    ),
  },
  {
    keyword: "room",
    note: "polygonal ring with a label override",
    src: plan(
      `  room id=p polygon (0,0) (6000,0) (6000,4000) (3000,4000) (3000,2000) (0,2000) label "L" at (1500,1000)`,
    ),
  },
  {
    keyword: "room",
    note: "floor_offset on a rectangle",
    src: plan(`  room id=k at (0,0) size 3000x3000 floor_offset 300`),
  },
  {
    keyword: "room",
    note: "floor boards with every clause: joint, along by axis and by angle, origin",
    src: plan(
      `  room id=a at (0,0) size 4000x3000 floor boards 240x7000 joint 1 along y origin (1845,0)\n` +
        `  room id=b at (4000,0) size 3000x3000 floor boards 180x2000 along 30`,
    ),
  },
  {
    keyword: "room",
    note: "by its clear size: both edge classes named, the placement's edge left to the default",
    src: plan(
      `  room id=a at (0,0) clear 3000x3000 faces bottom exterior\n` +
        `  room id=b right-of a clear 2000x3000 faces left partition\n  walls from rooms exterior 200 partition 100`,
    ),
  },
  {
    keyword: "room",
    note: "relational: the other three directions and the other four alignments",
    src: plan(
      `  room id=a at (4000,4000) size 3000x3000\n  room id=b left-of a align bottom size 2000x2000\n` +
        `  room id=c above a align right size 2000x2000\n  room id=d below a align left size 2000x2000\n` +
        `  room id=e right-of a align middle size 2000x2000`,
    ),
  },
  {
    // Generated from `REL_ALIGNS`, so the day a seventh edge is added this snippet types
    // it — and if the parser's accept-set (`E_ROOM_ALIGN`) was not extended with it, this
    // goes red. The counterpart negative is the `E_ROOM_ALIGN` entry below: together they
    // pin the set from both sides, which is the whole reason the cast was a bug.
    //
    // The DIRECTION is generated too, and was not always. This snippet used to pin all six
    // edges to `right-of`, which made two of its own rows — `align left` and `align right`
    // on a HORIZONTAL relation — cross-axis. They passed, and could only have passed,
    // because `alignOffset` dropped a cross-axis edge on the floor in silence: the fixture
    // written to prove the accept-set was itself the repo's only specimen of the defect
    // `E_ROOM_ALIGN_AXIS` closes, and it asserted the silence was fine. Pairing each edge
    // with a direction of ITS OWN axis is what makes "accepted" mean accepted rather than
    // ignored; the two negatives below now own the mismatches this no longer covers.
    keyword: "room",
    note: "every alignment in REL_ALIGNS is accepted, each on a direction of its own cross axis",
    src: plan(
      `  room id=a at (20000,20000) size 3000x3000\n` +
        REL_ALIGNS.map((e, i) => `  room id=r${i} ${dirForAlign(e)} a align ${e} size 1000x1000`).join("\n"),
    ),
  },
  {
    // The 4/4 overlap, pinned positively. `alignOffset` tests `align === "middle" ||
    // align === "center"` before it tests anything axis-specific, so the centring edge is
    // honoured under BOTH spellings on BOTH axes — the per-direction accept-sets are four
    // words each, not a clean 3/3 split. That asymmetry is the one thing an axis check can
    // most easily get wrong (refusing `right-of … align center` would break working plans
    // that draw correctly today), so it is asserted here rather than left to inference.
    keyword: "room",
    note: "`middle`/`center` are the same instruction spelled twice — both legal on both axes",
    src: plan(
      `  room id=a at (0,0) size 3000x3000\n  room id=b right-of a align center size 1000x1000\n` +
        `  room id=c below a align middle size 1000x1000`,
    ),
  },
  { keyword: "room", note: "circular floor", src: plan(`  room id=c circle at (5000,5000) radius 3000`) },
  { keyword: "room", note: "a floor finish", src: plan(`  room id=c at (0,0) size 4000x3000 uses bath floor tile`) },
  {
    keyword: "room",
    note: "rule 1 — the metric unit suffixes fold to mm (4m, 3.5m, 40cm, 20mm)",
    src: plan(`  room id=r1 at (0,0) size 4mx3.5m\n  column id=c1 at (40cm,20mm) size 300x300`),
  },
  {
    keyword: "room",
    note: "rule 1 — the imperial suffixes fold to whole mm (12ft6in=3810, 1in=25)",
    src: plan(`  room id=r1 at (0,0) size 12ft6inx10ft\n  column id=c1 at (1in,6in) size 300x300`),
  },
  {
    keyword: "room",
    note: "rule 3 — `<expr> x <expr>` with spaces is the other size form",
    src: plan(`  let W = 4000\n  room id=r1 at (0,0) size W x 3000`),
  },

  // --- door -----------------------------------------------------------------
  {
    keyword: "door",
    note: "on-wall placement + hinge + swing",
    src: plan(`${BOX}\n  door id=d1 on w1 at 50% width 900 hinge left swing in`),
  },
  {
    keyword: "door",
    note: "hinge near <vertex>, both ends",
    src: plan(`${BOX}\n  door on w1 at 20% width 900 hinge near start\n  door on w1 at 30% width 900 hinge near end`),
  },
  {
    keyword: "door",
    note: "absolute placement + the at-form-only `wall` clause + swing into",
    src: plan(`${BOX}\n${ROOM}\n  door at (4000,0) width 900 wall w1 swing into r1`),
  },
  {
    keyword: "door",
    note: "every kind, with the clauses each one accepts",
    src: plan(
      `${BOX}\n  door hinged on w1 at 5% width 900 hinge right\n  door sliding on w1 at 15% width 900 slide left open 0.5\n  door barn on w1 at 25% width 900 swing out slide right\n  door bifold on w1 at 35% width 900 swing in\n  door pocket on w1 at 45% width 900 slide left\n  door garage on w1 at 60% width 2400`,
    ),
  },
  {
    keyword: "door",
    note: "a door's own `leaf` and what it leaves, `clear opening`",
    src: plan(`${BOX}\n  door on w1 at 50% width 900 leaf 826 clear opening 765`),
  },
  {
    keyword: "door",
    note: "garage `lift`: where the open panel goes",
    src: plan(
      `${BOX}\n  door garage on w1 at 20% width 1200 lift standard head 2400\n  door garage on w1 at 50% width 1200 lift high 900 head 2400\n  door garage on w1 at 80% width 1200 lift vertical`,
    ),
  },
  {
    keyword: "door",
    note: "barn/pocket `slide both` = two leaves of width/2, one per jamb",
    src: plan(
      `${BOX}\n  door barn on w1 at 25% width 1600 swing in slide both open 0.5\n  door pocket on w1 at 75% width 1200 slide both`,
    ),
  },
  {
    keyword: "door",
    note: "glazed_sliding `slide both`: the inner 2 of 4 panels slide",
    src: plan(`${BOX}\n  door glazed_sliding on w1 at 50% width 2700 slide both open 0.5`),
  },
  {
    keyword: "door",
    note: "a `double` pair takes `swing` (in, out or into a room), never `hinge`",
    src: plan(`${BOX}\n${ROOM}\n  door double on w1 at 70% width 1800 swing into r1`),
  },
  {
    keyword: "door",
    note: "relational placement: `between <A> and <B> at …`, `on <room>.<edge>`, the datum positions",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n  walls from rooms exterior 200 partition 100\n` +
        `  door between a and b at 800 from end width 800\n  door on a.bottom at 1000 from start width 900\n  opening between a and b at 1200 from a.top width 900\n  window on b.top width 1500`,
    ),
  },
  {
    keyword: "door",
    note: "mm and `center` positions along a wall",
    src: plan(`${BOX}\n  door on w1 at center width 900\n  door on w1 at 1200 width 800`),
  },
  {
    keyword: "door",
    // AFTER `open`, which is where the grammar puts every vertical clause on all three
    // opening elements. A snippet that wrote it earlier would pass by accident only if the
    // parser were order-insensitive, which it is not.
    note: "the vertical `head`, trailing even `open` on a sliding leaf",
    src: plan(
      `${BOX}\n  door on w1 at 50% width 900 hinge left swing in head 2100\n` +
        `  door sliding on w1 at 20% width 900 slide left open 0.5 head 2400`,
    ),
  },
  {
    keyword: "door",
    note: "a door on the one landing of a turning stair",
    src: plan(
      `  wall id=n exterior thickness 200 { (0,900) (4000,900) }\n  stair id=s dir up width 1000 {\n    flight at (0,2000) size 1000x1400\n    landing at (0,1000) size 2000x1000\n    flight at (1000,2000) size 1000x1400\n  }\n  door on n at 1000 width 900 on s.landing 1`,
    ),
  },
  {
    keyword: "door",
    note: "<pos> is an EXPRESSION — a `for`-generated run places itself along the wall",
    src: plan(
      `${BOX}\n  let bay = 1200\n  for i in 0..4 { door on w1 at bay * i + 600 width 800 }\n` +
        `  window on w1 at 10 + 15% width 900\n  opening on w1 at (bay % 500) + 4000 width 800`,
    ),
  },

  // --- window / opening ------------------------------------------------------
  {
    keyword: "window",
    note: "both placement forms; `wall` pairs with `at` only",
    src: plan(`${BOX}\n  window id=win1 on w1 at 30% width 1200\n  window at (6000,0) width 1000 wall w1`),
  },
  {
    keyword: "window",
    note: "a kind leads, after any `id=`; `hinge` on the kinds that hang on a jamb, before the heights",
    src: plan(
      `${BOX}\n  window id=win1 fixed on w1 at 20% width 1200\n  window tilt on w1 at 40% width 900 sill 900\n` +
        `  window casement on w1 at 60% width 900 hinge left\n  window tilt_turn on w1 at 70% width 900 hinge right sill 900\n` +
        `  window sliding at (6000,0) width 1000 wall w1`,
    ),
  },
  {
    keyword: "window",
    // `sill 0` is in here on purpose: it is the one height the language lets be zero, and
    // a range check written `> 0` for every clause alike would refuse a floor-length
    // window.
    note: "the vertical clauses, trailing everything — incl. the legal `sill 0`",
    src: plan(
      `${BOX}\n  window id=win1 on w1 at 30% width 1200 sill 600 head 2100\n` +
        `  window on w1 at 70% width 1000 sill 0\n  window at (6000,0) width 1000 wall w1 head 2400`,
    ),
  },
  {
    keyword: "door",
    note: "where the frame stands in the wall, from each face that can be named, and a frame alone",
    src: plan(
      `${BOX}\n${ROOM}\n  door id=d1 on w1 at 20% width 900 reveal outside 50 frame 70\n` +
        `  door sliding on w1 at 50% width 1600 reveal inside 50\n  door double on w1 at 80% width 900 reveal r1 0 frame 60`,
    ),
  },
  {
    keyword: "window",
    note: "where the frame stands in the wall, from each face that can be named, and a frame alone",
    src: plan(
      `${BOX}\n${ROOM}\n  window id=win1 on w1 at 20% width 900 reveal outside 50 frame 70\n` +
        `  window on w1 at 40% width 900 reveal inside 50\n  window on w1 at 60% width 900 reveal r1 0 frame 60\n` +
        `  window on w1 at 80% width 900 frame 60`,
    ),
  },
  {
    keyword: "opening",
    note: "both placement forms; `wall` pairs with `at` only",
    src: plan(`${BOX}\n  opening id=o1 on w1 at 60% width 1000\n  opening at (2000,0) width 1000 wall w1`),
  },
  {
    keyword: "opening",
    note: "the vertical `head`, trailing everything — no `sill`, it starts at the floor",
    src: plan(`${BOX}\n  opening id=o1 on w1 at 60% width 1000 head 2400`),
  },

  // --- furniture -------------------------------------------------------------
  {
    keyword: "furniture",
    note: "all four placement forms + size/label/rotate/in",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses bedroom\n` +
        `  furniture id=f1 bed at (1000,1000) size 1600x2000 label "Bed" rotate 90 in r1\n` +
        `  furniture id=f2 wc against wall w1 segment 0 offset 3000 side right size 400x600\n` +
        `  furniture id=f3 sofa in r1 centered size 2000x800\n` +
        `  furniture id=f4 desk in r1 anchor bottom-left flush inset 100 size 1200x600`,
    ),
  },
  {
    // Once a PARSE_ERRORS row (rule 6 said id= leads); since card CO-1 `id=` may follow the category,
    // and the clauses after the placement come in any order.
    keyword: "furniture",
    note: "`id=` after the category (rule 6); clauses in another order",
    src: plan(`  furniture bed id=b1 at (0,0) rotate 90 label "Bed" size 1600x2000`),
  },
  {
    keyword: "furniture",
    note: "a catalogued fixture against a wall may omit `size` (multi-segment ⇒ `segment <n>`)",
    src: plan(
      `${BOX}\n  room id=bath at (0,0) size 3000x2500 uses bath\n  furniture basin against wall w1 segment 0 offset 1500 side right in bath`,
    ),
  },
  {
    keyword: "furniture",
    note: "any placement may omit `size` for a catalogued fixture: `at`, `in … anchor`, `in … centered`",
    src: plan(
      `${BOX}\n  room id=bath at (0,0) size 3000x2500 uses bath\n  furniture wc in bath anchor top\n  furniture basin at (2000,1500) rotate 90\n  furniture shower in bath centered`,
    ),
  },

  {
    keyword: "furniture",
    note: "every one of the nine anchors the line lists",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000\n` +
        FURNITURE_ANCHORS.map((a, i) => `  furniture id=a${i} box in r1 anchor ${a} size 400x400`).join("\n"),
    ),
  },
  {
    keyword: "furniture",
    note: "`flush` on an anchored edge measures from the wall's inner FACE",
    src: plan(`${BOX}\n${ROOM}\n  furniture id=f1 counter in r1 anchor bottom flush inset 100 size 1200x600`),
  },
  { keyword: "furniture", note: "one piece mirrored", src: plan(`  furniture sofa_l at (0,0) size 2600x1600 mirror`) },
  {
    keyword: "furniture",
    note: "the relations (ADR 0029): `against <room>.<edge>`, `facing <id>`, `clear front|sides`",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses bedroom\n` +
        `  furniture id=b bed against r1.top offset 2000 clear sides 500\n` +
        `  furniture id=tv tv_unit at (1250,4500) size 1500x400 facing b clear front 600`,
    ),
  },
  {
    keyword: "furniture",
    note: "what may stand in a clear zone: `allow <kind> [within <mm>]`",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses bedroom\n` +
        `  furniture id=b bed against r1.top offset 2000 clear front 700 allow bench clear sides 500 allow nightstand within 600`,
    ),
  },
  {
    keyword: "furniture",
    note: "one clear side: `clear left|right <mm>`",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses bedroom\n` +
        `  furniture id=b bed against r1.top offset 2000 clear left 700 clear right 500 allow nightstand within 600`,
    ),
  },
  {
    keyword: "furniture",
    note: "the corners between the front and the sides: `clear corners`",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses bedroom\n` +
        `  furniture id=b bed against r1.top offset 2000 clear front 700 clear sides 600 clear corners allow bench`,
    ),
  },

  {
    keyword: "furniture",
    note: "stools along one side of an island: `seating`, on a rectangle and on a polygon's edge",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses kitchen\n` +
        `  furniture island at (600,600) size 2000x1000\n    seating bottom stools 3 overhang 300 clear behind 900\n` +
        `  furniture island polygon (4000,1483) (4000,1000) (6007,1000) (6007,2422) (4940,2422)\n` +
        `    seating edge from (4940,2422) to (4000,1483) stools 2 overhang 300`,
    ),
  },

  {
    keyword: "furniture",
    note: "what a tall cabinet holds from the floor up: `sections`, one of each kind",
    src: plan(
      `${BOX}\n  room id=r1 at (0,0) size 8000x5000 uses kitchen\n` +
        `  furniture tall_cabinet at (600,600) size 600x600 clear front 900\n    sections height 2400 {\n` +
        `      drawer height 300\n      oven height 600\n      microwave height 450\n      cabinet height 1050\n    }`,
    ),
  },

  // --- dim -------------------------------------------------------------------
  {
    keyword: "dim",
    note: "plain, faces and clear; offset optional; text override",
    src: plan(
      `${BOX}\n  dim (0,-800)->(8000,-800)\n  dim faces (0,-500)->(8000,-500) offset 300 text "8.0 m"\n  dim clear (0,2500)->(8000,2500) offset 0`,
    ),
  },
  {
    keyword: "dim",
    note: "the two curve call-outs derive geometry + text from the named element",
    src: plan(
      `  wall id=drum exterior thickness 200 { (0,0) arc (6000,0) radius 4000 }\n  room id=rot circle at (3000,6000) radius 2000\n  dim radius drum\n  dim diameter rot`,
    ),
  },

  // --- plan-level SETTINGS (the `SETTING_GRAMMAR` table) -----------------------
  // The attribute keywords the parser's statement switch leads with. Until the third
  // table existed, three of these (`dims`, `accTitle`, `accDescr`) had no syntax on the
  // page and so no way to appear here either — the D12 hole, from the corpus side.
  { keyword: "units", note: "the only unit", src: plan(`  room id=r1 at (0,0) size 4000x3000`) },
  { keyword: "grid", note: "snap grid", src: plan(`  grid 50\n  room id=r1 at (0,0) size 4000x3000`) },
  {
    keyword: "paper",
    note: "size + orientation, the form the Structure block prints",
    src: plan(`  paper A3 landscape\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "scale",
    note: "`1:<n>` — operative because `paper` is present",
    src: plan(`  paper A3\n  scale 1:50\n  room id=r1 at (0,0) size 4000x3000`),
  },
  { keyword: "north", note: "one of the four page directions", src: plan(`  north up`) },
  {
    keyword: "height",
    note: "the plan-level storey datum, an EXPRESSION like `thickness` rather than a literal",
    src: plan(`  let h = 3200\n  height h\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "level",
    // BW11: `datum level <n>`, taught on the `level` line; the upper storey is ±0, so the lower one
    // reports a negative elevation.
    note: "`datum level <n>` names a declared storey, beside the `level` blocks",
    src: plan(
      `  datum level 1
  level 0 "Basement" { room id=r0 at (0,0) size 4000x3000 }
  level 1 "Ground" { room id=r1 at (0,0) size 4000x3000 }`,
    ),
  },
  {
    keyword: "accTitle",
    note: "plan-level accessible name",
    src: plan(`  accTitle "Studio"\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "accDescr",
    note: "plan-level accessible description",
    src: plan(`  accDescr "A one-room studio."\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "sheet",
    note: "the sheet's words, by key, and its decimal mark",
    src: plan(`  sheet text { decimal "," total "SUMME" }\n  room id=r1 at (0,0) size 4000x3000`),
  },

  ...AUTO_DIMS_MODES.map((m) => ({
    // Keyed `dims`, not `dim`: the mode set is the plan SETTING's, and printing it on the
    // element line as well is the duplication the third table let us delete.
    keyword: "dims",
    note: `\`dims auto ${m}\` — one of the modes the setting line prints`,
    src: plan(
      `  dims auto ${m}\n  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=r1 at (0,0) size 6000x4000`,
    ),
  })),

  // --- column / vertical circulation -----------------------------------------
  { keyword: "column", note: "at + size", src: plan(`  column id=c1 at (3000,2000) size 300x300`) },
  {
    keyword: "stair",
    note: "dir up + the optional flight width",
    src: plan(`  stair id=s1 at (1000,1000) size 1200x3000 dir up width 1000`),
  },
  {
    keyword: "stair",
    note: "rail, one long side",
    src: plan(`  stair id=s1 at (1000,1000) size 1200x3000 dir up width 1000 rail left`),
  },
  {
    keyword: "stair",
    note: "rail on the block form, before its brace",
    src: plan(
      `  stair id=s dir up width 1000 rail none {\n    flight at (2630,1100) size 1000x1530\n    landing at (2630,100) size 1000x1000\n    flight at (1100,100) size 1530x1000\n  }`,
    ),
  },
  { keyword: "stair", note: "dir down", src: plan(`  stair id=s2 at (1000,1000) size 1200x3000 dir down`) },
  {
    keyword: "stair",
    note: "the entry swapped by a mirrored place",
    src: plan(
      `  component flight() {\n    stair id=s at (0,0) size 1000x3300 dir up\n  }\n` +
        `  place flight() as s1 at (900,4300) mirror y`,
    ),
  },
  { keyword: "elevator", note: "no dir", src: plan(`  elevator id=e1 at (3000,1000) size 2000x2000`) },
  { keyword: "escalator", note: "dir down", src: plan(`  escalator id=x1 at (1000,1000) size 1500x4000 dir down`) },

  // --- statement keywords -----------------------------------------------------
  {
    keyword: "axes",
    note: "both lists of positions, expressions allowed",
    src: plan(`  let W = 6000\n  axes { x at 0, W, 2 * W y at 0, 4000 }\n  room id=r1 at (0,0) size 6000x4000`),
  },
  {
    keyword: "level",
    note: "a whole plan of storeys, plan-global settings outside them",
    src: plan(
      `  north up\n  level 1 "Ground" { room id=r1 at (0,0) size 4000x3000 }\n  level 2 "Upper" { room id=r2 at (0,0) size 4000x3000 }`,
    ),
  },
  {
    keyword: "level",
    // The whole fallback chain in one plan, which is the part a reader most needs to see
    // work: the wall's own clause beats the storey's, which beats the plan's — and the
    // header `height` sits after the optional name, where the grammar puts it.
    note: "`level … height` in the header, overriding the plan's and overridden by a wall's",
    src: plan(
      `  height 3000\n` +
        `  level 1 "Ground" height 3600 {\n` +
        `    wall id=w1 exterior thickness 200 height 2400 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n` +
        `    room id=r1 at (0,0) size 6000x4000 uses living\n` +
        `  }\n` +
        `  level 2 "Upper" { room id=r2 at (0,0) size 6000x4000 uses bedroom }`,
    ),
  },
  {
    keyword: "level",
    // RM6.1 (MF-D1, RM-D17): the header's fixed order `height`, `slab`, `clear`.
    note: "`slab` under a storey's floor, `clear` its clear height, after `height`",
    src: plan(
      `  level 1 "Ground" height 2750 { room id=r1 at (0,0) size 6000x4000 }\n` +
        `  level 2 "Upper" height 2750 slab 320 clear 2340 { room id=r2 at (0,0) size 6000x4000 }`,
    ),
  },
  {
    keyword: "strip",
    note: "a right-running row with the shared cross `height`, one child overriding it",
    src: plan(
      `  strip right at (0,0) gap 200 height 3000 {\n    room id=a size 3000 label "A" uses living\n    room id=b size 2000x2500\n  }`,
    ),
  },
  {
    keyword: "strip",
    note: "a down-running column uses `width` as the shared cross",
    src: plan(`  strip down at (0,0) gap 100 width 2500 {\n    room id=p size 2000\n    room id=q size 3000\n  }`),
  },
  {
    keyword: "strip",
    note: "the shared cross dimension really is optional (`[height|width <mm>]`)",
    src: plan(`  strip left at (9000,0) gap 200 {\n    room id=m size 3000x2000\n    room id=n size 2000x2000\n  }`),
  },
  {
    keyword: "zone",
    note: "labelled and nested",
    src: plan(`  zone west "West wing" {\n    zone galleries {\n      room id=g1 at (0,0) size 4000x3000\n    }\n  }`),
  },
  {
    keyword: "zone",
    note: "`fill` colours the zone's ground surfaces, with a legend row; a nested zone with its own wins",
    src: plan(
      `  legend\n  zone west "West wing" fill "#b9d9fa" {\n    outdoor paving at (0,0) size 2500x5000\n    zone garden fill "#ffd5a3" {\n      outdoor lawn at (2500,0) size 2500x5000\n    }\n  }`,
    ),
  },
  {
    keyword: "schedule",
    note: "`rooms` subject",
    src: plan(`  paper A3\n  room id=r1 at (0,0) size 4000x3000 label "Hall"\n  schedule rooms`),
  },
  {
    keyword: "schedule",
    note: "`openings` subject, beside `rooms` (the two compose)",
    src: plan(
      `  paper A3\n  schedule rooms\n  schedule openings\n  wall id=w1 exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=r1 at (0,0) size 4000x3000 label "Hall"\n  door on w1 at 1000 width 900\n  window on w1 at 5000 width 1200`,
    ),
  },
  {
    keyword: "schedule",
    note: "`outdoor` subject, beside `rooms` and `openings`: named surfaces grouped by zone",
    src: plan(
      `  paper A3\n  schedule outdoor\n  schedule rooms\n  room id=r1 at (0,0) size 4000x3000 label "Hall"\n  zone u8 "Unit 8" {\n    outdoor paving at (0,4000) size 2500x5000 label "S12"\n  }\n  outdoor driveway id=aisle at (2500,4000) size 6000x5000`,
    ),
  },
  {
    keyword: "schedule",
    note: "`fixtures` subject, beside `rooms`",
    src: plan(
      `  paper A3\n  schedule fixtures\n  schedule rooms\n  room id=b at (0,0) size 3000x3000\n  furniture wc in b centered label "Guest"`,
    ),
  },
  {
    keyword: "notes",
    note: "one or more strings; repeats append",
    src: plan(
      `  paper A3\n  notes "Do not scale." "Check on site."\n  notes "Third note."\n  room id=r1 at (0,0) size 4000x3000`,
    ),
  },
  {
    keyword: "legend",
    note: "nothing to configure; derived from what is drawn",
    src: plan(`  paper A3\n  wall id=w1 exterior thickness 200 material brick { (0,0) (4000,0) close }\n  legend`),
  },
  {
    keyword: "legend",
    note: "`all` adds a row per fixture symbol",
    src: plan(
      `  paper A3\n  wall id=w1 exterior thickness 200 material brick { (0,0) (4000,0) close }\n  furniture wc at (1000,500) size 400x700\n  legend all`,
    ),
  },
  {
    keyword: "site",
    note: "every field optional, at least one written (RM-D144): a street and its hemisphere",
    src: plan(`  site { street north hemisphere south }\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "site",
    // RM-D144: a site with no street, only its lot and ground.
    note: "no street: a `boundary` and a `ground` alone",
    src: plan(
      `  site { boundary (-1000,-1000) (5000,-1000) (5000,4000) (-1000,4000) ground -300 }\n  room id=r1 at (0,0) size 4000x3000`,
    ),
  },
  { keyword: "site", note: "street alone (hemisphere defaults)", src: plan(`  site { street west }`) },
  {
    keyword: "site",
    // BW11: one constant outdoor ground level, relative to the datum, signed.
    note: "`ground <mm>` below ±0",
    src: plan(`  site { street south ground -450 }
  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "site",
    // BW15.1: ±0's absolute elevation and its vertical datum's name, a label.
    note: '`datum <mm> "<system>"` alone',
    src: plan(`  site { datum 680960 "DHHN2016" }
  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "site",
    // BW15.2: the ground as surveyed triangles, whole mm, z against ±0; two faces sharing an edge.
    note: "`terrain { tri (x,y,z) (x,y,z) (x,y,z) … }` alone",
    src: plan(`  site { terrain { tri (0,0,0) (4000,0,0) (0,3000,-120) tri (4000,0,0) (4000,3000,0) (0,3000,-120) } }
  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    keyword: "place",
    note: "as + at required; rotate and mirror",
    src: plan(
      `  component wing() {\n    room id=main at (0,0) size 4000x3000\n  }\n` +
        `  place wing() as west at (0,0) rotate 90 mirror x\n  place wing() as east at (6000,0) mirror y`,
    ),
  },
  // --- roof ------------------------------------------------------------------
  {
    keyword: "roof",
    note: "the `overhang` sugar, inferring the plan's one closed exterior ring",
    src: plan(`${BOX}\n  roof overhang 600`),
  },
  {
    keyword: "roof",
    note: "…and naming the ring explicitly",
    src: plan(`${BOX}\n  roof overhang 600 wall w1`),
  },
  {
    keyword: "roof",
    note: "the explicit ring — no wall needed at all",
    src: plan(`  roof polygon (0,0) (9000,0) (9000,6000) (0,6000)`),
  },
  {
    keyword: "roof",
    note: "declared planes: a gable `ridge x|y` with every optional clause (`eaves`, `ceiling`, `flat`)",
    src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 35 eaves 2400 ceiling 900 flat 2200`),
  },
  {
    keyword: "roof",
    note: "…the lining at its own rise over run (`slope`, after `ceiling`), exact as written",
    src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 45 eaves 2400 ceiling 900 slope 3/4 flat 2200`),
  },
  {
    keyword: "roof",
    note: "…a gable whose sides differ: common values, then `up|down|left|right` with that side's own; `ceiling` = `flat` is level there",
    src: plan(
      `${BOX}\n  roof overhang 600 ridge x pitch 35 eaves 2400 ceiling 900 flat 2200 up pitch 25 eaves 2600 ceiling 2200`,
    ),
  },
  {
    keyword: "roof",
    note: "…a wall dormer on one eave, between two coordinates along it, with its own `eaves`, `pitch` and `ceiling`",
    src: plan(
      `${BOX}\n  roof overhang 600 wall w1 ridge x pitch 40 eaves 1720 ceiling 1500 dormer up 2000 5000 eaves 2600 pitch 10 ceiling 2400`,
    ),
  },
  {
    keyword: "roof",
    note: "…its own projection past the two gable ends (`verge`, after `overhang`)",
    src: plan(`${BOX}\n  roof overhang 600 verge 300 wall w1 ridge x pitch 35`),
  },
  {
    keyword: "roof",
    note: "…a mono-pitch `rise`, on the explicit ring (no `ceiling` there)",
    src: plan(`  roof polygon (0,0) (9000,0) (9000,6000) (0,6000) rise left pitch 15`),
  },
  {
    keyword: "roof",
    note: "…faces by wall segment, with a lined hip roof and a collar",
    src: plan(
      `${BOX}\n  roof overhang 400 wall w1 edges eave eave eave eave pitch 37 eaves 1250 ceiling 800 slope 3/4 flat 2240`,
    ),
  },
  {
    keyword: "roof",
    note: "…faces by edge on the explicit ring (`edges eave|verge|wall`, one word per point), hips drawn dashed",
    src: plan(
      `  roof polygon (5020, 13140) (5020, 17140) (-1797, 17140) (-4140, 14797) (-4140, 12740) (-140, 12740) (-140, 13140) edges verge eave eave eave verge wall wall pitch 7 eaves 2500`,
    ),
  },
  // --- void ------------------------------------------------------------------
  {
    keyword: "void",
    note: "at + size, top-left",
    src: plan(`${ROOM}\n  void id=well at (2000,1500) size 2000x2000`),
  },
  {
    keyword: "void",
    note: "the ring, horizontal and vertical edges only (an L), railed by edge number",
    src: plan(
      `${ROOM}\n  void id=well polygon (1000,1000) (4000,1000) (4000,2000) (2000,2000) (2000,4000) (1000,4000) rail 1 2 3`,
    ),
  },
  {
    keyword: "void",
    note: "a rectangle railed by side",
    src: plan(`${ROOM}\n  void id=well at (2000,1500) size 2000x2000 rail top left`),
  },
  // --- outdoor ---------------------------------------------------------------
  {
    keyword: "outdoor",
    note: "the rectangle spelling, with a label",
    src: plan(`  outdoor id=g lawn at (-4000,-4000) size 16000x13000 label "Garden"`),
  },
  {
    keyword: "outdoor",
    note: "the ring spelling — every kind that is not a balcony may take one",
    src: plan(`  outdoor paving polygon (0,0) (6000,0) (6000,3000) (2000,3000)`),
  },
  {
    keyword: "outdoor",
    note: "an authored rail, naming edges; `all`/`none` are the whole-rectangle answers",
    src: plan(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600 rail bottom left right`),
  },
  {
    keyword: "outdoor",
    note: "…and the derived rail — no clause at all is the common case",
    src: plan(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600 label "Terrace"`),
  },
  {
    keyword: "outdoor",
    note: "steps off a landing, with and without the whole height",
    src: plan(
      `  outdoor paving at (0,0) size 1200x1500 label "Podest" steps down left risers 2 going 300 drop 340\n  outdoor deck at (4000,0) size 3000x2000 steps up top risers 5 going 280`,
    ),
  },
  // Every remaining kind, so the accept-set is EXERCISED and not merely rendered. The
  // four above cover `lawn`/`paving`/`balcony`; these are the other six, one statement
  // each, in one plan.
  {
    keyword: "outdoor",
    note: "the rest of the closed kind set compiles",
    src: plan(
      OUTDOOR_KINDS.filter((k) => k !== "lawn" && k !== "paving" && k !== "balcony")
        .map((k, i) => `  outdoor ${k} at (${i * 5000},0) size 4000x4000`)
        .join("\n"),
    ),
  },
  // --- fence -----------------------------------------------------------------
  {
    keyword: "fence",
    note: "the style word leads and is optional; the body is a point list",
    src: plan(`  fence id=f picket { (0,0) (12000,0) (12000,9000) close }`),
  },
  {
    keyword: "fence",
    note: "…omitted, it defaults, and an open run needs no `close`",
    src: plan(`  fence { (0,0) (12000,0) }`),
  },
  {
    keyword: "fence",
    note: "the other two styles",
    src: plan(`  fence panel { (0,0) (9000,0) }\n  fence post { (0,3000) (9000,3000) }`),
  },
  // --- walls from rooms --------------------------------------------------------
  {
    keyword: "walls",
    note: "derives the ring and the partitions; `except` leaves a room out",
    src: plan(
      `  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n` +
        `  room id=t at (7000,0) size 2000x3000\n  walls from rooms exterior 200 partition 100 { except t }`,
    ),
  },
  {
    keyword: "walls",
    note: "the pair clauses: `open between` (with and without `width`) and `between … thickness`",
    src: plan(
      `  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n  room id=c at (0,3000) size 7000x2000\n` +
        `  walls from rooms exterior 200 partition 100 { open id=ab between a and b  open between a and c width 900  between b and c thickness 150 }`,
    ),
  },
  {
    keyword: "walls",
    note: "`status <s>` (B3a) after the thicknesses: every derived wall takes it",
    src: plan(
      `  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n` +
        `  walls from rooms exterior 200 partition 100 status new { open between a and b }`,
    ),
  },
  // --- section mark (RM6.1) ------------------------------------------------------
  {
    keyword: "section",
    note: "a name or a whole number, a vertical and a horizontal cut, `look` across each",
    src: plan(
      `  room id=a at (0,0) size 6000x4000\n  section A (3000,-1000)->(3000,5000) look east\n  section 1 (-1000,2000)->(7000,2000) look north`,
    ),
  },
  {
    keyword: "section",
    note: "the other two compass words",
    src: plan(
      `  room id=a at (0,0) size 6000x4000\n  section B (2000,-1000)->(2000,5000) look west\n  section 2 (-1000,1000)->(7000,1000) look south`,
    ),
  },
  // --- route (RM9.79) ----------------------------------------------------------
  {
    keyword: "route",
    note: "the id, a kind word, a point list and a label; drawn by `show route <kind>`",
    src: plan(
      `  room id=a at (0,0) size 6000x4000\n  route id=t service (0,5000) (6000,5000) (6000,6000) label "Trench"\n  show route service`,
    ),
  },
  {
    keyword: "route",
    note: "the other three kinds, hidden: no `show`",
    src: plan(
      `  room id=a at (0,0) size 6000x4000\n  route ped (0,-500) (6000,-500)\n  route veh (0,-1000) (6000,-1000)\n  route fire (0,-1500) (6000,-1500)`,
    ),
  },
  {
    keyword: "roof_window",
    note: "in a gable's plane, found by its centre; and one naming its roof",
    src: plan(
      `${BOX}\n  roof overhang 600 ridge x pitch 35\n  roof_window id=rw1 at (2000,1200) width 780 length 1180\n  roof_window at (6000,3800) width 680 length 980 roof roof_1 status new`,
    ),
  },
  // --- site boundary ---------------------------------------------------------
  {
    keyword: "site",
    note: "the lot line — the one part of `site` that draws anything",
    src: plan(`  site {\n    street south\n    boundary (0,0) (20000,0) (20000,16000) (0,16000)\n  }`),
  },
  // --- keep (ADR 0033): one snippet per form, as the line teaches it ------------
  ...((): Snippet[] => {
    const two = `  axes { x at 0, 4000, 8000 }\n${BOX}\n  wall id=p partition thickness 100 { (4000,0) (4000,5000) }\n  room id=a at (0,0) size 4000x5000\n  room id=b right-of a align top gap 0 size 4000x5000\n  door id=d on p at 2500 width 800`;
    const keep = (note: string, line: string): Snippet => ({ keyword: "keep", note, src: plan(`${two}\n  ${line}`) });
    return [
      keep("align, several datums: room edges and a straight wall", "keep align a.right b.left p"),
      keep("equal width of rooms, soft", "keep equal width a b soft"),
      keep("equal depth of rooms, advisory", "keep equal depth a b advisory"),
      keep("offset of an opening from a datum, hard spelled", "keep offset d from b.top 2500 hard"),
      keep("min clear of a room", "keep min clear b 3800"),
      keep("on axis <label> <wall|column>, a wall", "keep on axis 2 p"),
      keep("on axis <label> <wall|column>, a column", "column id=c at (3800,2000) size 400x400\n  keep on axis 2 c"),
      keep("fixed <d> at <mm>, the axis datum", "keep fixed axis 2 at 4000"),
      keep(
        "site setback, each side once",
        "site { street south boundary (-5000,-5000) (13000,-5000) (13000,12000) (-5000,12000) }\n  keep site setback front 3000 side 2000 rear 3000",
      ),
      keep(
        "site coverage max <n>%",
        "site { street south boundary (-5000,-5000) (13000,-5000) (13000,12000) (-5000,12000) }\n  keep site coverage max 40%",
      ),
      keep(
        "site far max <n>, hard spelled",
        "site { street south boundary (-5000,-5000) (13000,-5000) (13000,12000) (-5000,12000) }\n  keep site far max 1.2 hard",
      ),
      {
        keyword: "keep",
        note: "stacked at the root of a multi-storey plan, a stair on levels 1 and 2",
        src: plan(
          `  level 1 {\n${BOX}\n    stair id=st at (300,3800) size 2400x900 dir up\n  }\n  level 2 {\n${BOX}\n    stair id=st at (300,3800) size 2400x900 dir down\n  }\n  keep stacked st on levels 1 2`,
        ),
      },
    ];
  })(),
];

// ---------------------------------------------------------------------------
// 2. The negative corpus — every illegality the spec names
// ---------------------------------------------------------------------------

/**
 * A refusal the spec promises. `channel` records WHERE it is raised, because that is
 * the fact a reader needs: `compile` covers parse + resolve, `lint` is the separate
 * soundness pass an agent reaches through `arch lint` / `arch validate`.
 */
interface Negative {
  code: string;
  channel: "compile" | "lint";
  note: string;
  src: string;
}

const NEGATIVE: Negative[] = [
  {
    code: "W_SET_VALUE_WORD",
    channel: "compile",
    note: "a `set door` key other than `hinge` and `swing`, which nothing reads (RM9.555)",
    src: plan(`  set door(width: 900)\n  room id=r1 at (0,0) size 4000x3000`),
  },
  {
    code: "E_ZONE_FILL_CONFLICT",
    channel: "compile",
    note: "one zone path has one colour, however many blocks write it (RM9.80b)",
    src: plan(`  zone west fill "#b9d9fa" { }\n  zone west fill "#ffd5a3" { }`),
  },
  {
    code: "E_DUP_CLAUSE",
    channel: "compile",
    note: "the clauses after the placement come in any order, but each once (card CO-1)",
    src: plan(`  furniture bed at (0,0) size 1600x2000 label "Bed" size 1800x2000`),
  },
  {
    code: "E_CLEAR_SCOPE",
    channel: "compile",
    note: "a `clear` on a multi-storey plan's `height` line (RM-D17): each storey writes its own",
    src: plan(`  height 3000 clear 2400\n  level 1 { room id=r1 at (0,0) size 4000x3000 }`),
  },
  {
    code: "E_DATUM_LEVEL",
    channel: "compile",
    note: "a `datum level` that names no declared storey (BW11)",
    src: plan(`  datum level 3
  level 1 { room id=r1 at (0,0) size 4000x3000 }`),
  },
  {
    code: "E_GROUND_RANGE",
    channel: "compile",
    note: "a site `ground` more than 100 m from the datum (BW11)",
    src: plan(`  site { street south ground -450000 }`),
  },
  {
    code: "E_SITE_DATUM",
    channel: "compile",
    note: "a site `datum` with no vertical datum named (BW15.1): the spec's `<system>` is not optional",
    src: plan(`  site { datum 680960 }`),
  },
  {
    code: "E_TERRAIN_POINT",
    channel: "compile",
    note: "a terrain point written in metres (BW15.2): the spec says whole mm",
    src: plan(`  site { terrain { tri (0,0,0) (4,0,0) (0,3,0.12) } }`),
  },
  {
    code: "E_TERRAIN_OVERLAP",
    channel: "compile",
    note: "two terrain faces over the same ground (BW15.2): they are surveyed faces, one surface",
    src: plan(`  site { terrain { tri (0,0,0) (4000,0,0) (0,3000,0) tri (100,100,0) (5000,100,0) (100,5000,0) } }`),
  },
  {
    code: "E_RETAINING_SIDE",
    channel: "compile",
    note: "`retaining` with no side (BW15.4): the spec's `left|right` is not optional",
    src: plan(`  wall id=t garden thickness 300 retaining { (0,6000) (6000,6000) }`),
  },
  {
    code: "E_RETAINING_SIDE",
    channel: "compile",
    note: "`retaining` on a pairwise wall (BW15.4): its direction comes from the rooms",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n` +
        `  wall id=p partition thickness 100 retaining left between a and b`,
    ),
  },
  {
    code: "W_CLEAR_HEIGHT_MISMATCH",
    channel: "compile",
    note: "a written `clear` against the storey's height less the slab above (3000 - 300 = 2700)",
    src: plan(
      `  level 1 height 3000 clear 2400 { room id=r1 at (0,0) size 4000x3000 }\n` +
        `  level 2 slab 300 { room id=r2 at (0,0) size 4000x3000 }`,
    ),
  },
  {
    code: "W_KEEP_VIOLATED",
    channel: "compile",
    note: "a broken hard keep (the default grade) is a compile-channel warning with a signed residual",
    src: plan(`  room id=a at (0,0) size 3000x3000\n  keep fixed a.left at 100`),
  },
  {
    code: "E_STAIR_RAIL",
    channel: "compile",
    note: "a straight stair has two long sides; the other two are its ends",
    src: plan(`  stair id=s at (1000,1000) size 1200x3000 dir up rail top`),
  },
  {
    code: "E_STAIR_PIECES",
    channel: "compile",
    note: "a turning stair's pieces must make one stair: two flights with no landing between",
    src: plan(
      `  stair id=s dir up width 1000 {\n    flight at (0,1000) size 1000x1000\n    flight at (0,0) size 1000x1000\n  }`,
    ),
  },
  {
    code: "E_ARC_RADIUS",
    channel: "compile",
    note: "R < chord/2 has no circle",
    src: plan(`  wall id=w1 exterior thickness 200 { (0,0) arc (6000,0) radius 1000 }`),
  },
  {
    code: "E_ROOM_ARC_RADIUS",
    channel: "compile",
    note: "a room ring's arc with R < chord/2 has no circle",
    src: plan(`  room id=p polygon (0,0) (4000,0) arc (4000,4000) radius 1000 cw (0,4000)`),
  },
  {
    code: "E_ROOM_POLY_SELF_INTERSECT",
    channel: "compile",
    note: "a crossing (bow-tie) ring",
    src: plan(`  room id=p polygon (0,0) (4000,4000) (4000,0) (0,4000)`),
  },
  {
    code: "E_ROOM_POLY_DEGENERATE",
    channel: "compile",
    note: "an all-collinear ring",
    src: plan(`  room id=p polygon (0,0) (2000,0) (4000,0)`),
  },
  {
    code: "E_ROOM_CLEAR",
    channel: "compile",
    note: "a clear size needs the thicknesses of a `walls from rooms` beside the room",
    src: plan(`  room id=a at (0,0) clear 3000x3000`),
  },
  {
    code: "E_ROOM_CLEAR_EDGE",
    channel: "compile",
    note: "an edge taken as a partition that carries the exterior wall",
    src: plan(
      `  room id=a at (0,0) clear 3000x3000 faces top partition\n  walls from rooms exterior 200 partition 100`,
    ),
  },
  {
    code: "E_ROOM_ALIGN",
    channel: "compile",
    note: "the `align` value set is closed — an out-of-set word USED to draw as `align top` in silence",
    src: plan(`  room id=a at (0,0) size 3000x3000\n  room id=b right-of a align sideways size 2000x2000`),
  },
  {
    // The other half of the same defect, and the likelier half: `right` is spelled
    // correctly and is a real edge, so membership passes and nothing about the source
    // looks wrong — but a HORIZONTAL relation aligns on the VERTICAL axis, so it matched
    // no branch of `alignOffset` and the room was drawn against `top`. Chosen as the
    // TRAILING mismatch on purpose: it is the one where the silent fallback was actually
    // drawing the wrong plan (a leading mismatch like `align left` fell through to `top`,
    // which is what it should have meant anyway).
    code: "E_ROOM_ALIGN_AXIS",
    channel: "compile",
    note: "`right` is a real edge, but of the other axis — a horizontal relation takes top|middle|bottom",
    src: plan(`  room id=a at (0,0) size 3000x3000\n  room id=b right-of a align right size 2000x2000`),
  },
  {
    // …and the mirror, so the check cannot be one direction's special case.
    code: "E_ROOM_ALIGN_AXIS",
    channel: "compile",
    note: "…and symmetrically, a vertical relation refuses `bottom`",
    src: plan(`  room id=a at (0,0) size 3000x3000\n  room id=b below a align bottom size 2000x2000`),
  },
  {
    code: "E_ACC_PLACEMENT",
    channel: "compile",
    note: "`accTitle`/`accDescr` describe the whole plan, so they are plan-level only",
    src: plan(`  component c() { accDescr "x" }\n  room id=r1 at (0,0) size 3000x3000`),
  },
  {
    code: "W_UNKNOWN_THEME_KEY",
    channel: "compile",
    note: "an unknown theme key warns and is dropped — colour is never a hard error",
    src: plan(`  theme { nosuchkey "#fff" }\n  room id=r1 at (0,0) size 3000x3000`),
  },
  {
    code: "W_UNKNOWN_STYLE_KEY",
    channel: "compile",
    note: "…and the same per element kind",
    src: plan(`  style room { nosuchkey "#fff" }\n  room id=r1 at (0,0) size 3000x3000`),
  },
  {
    code: "E_PLACE_POLY",
    channel: "compile",
    note: "relational placement REFUSES a slanted polygon rather than approximating it",
    src: plan(`  room id=p polygon (0,0) (4000,0) (2000,3000)\n  room id=q right-of p size 3000x3000`),
  },
  {
    code: "E_DATUM_BEFORE_ROOMS",
    channel: "compile",
    note: "a `let` is evaluated before any room is placed, so it cannot read a datum",
    src: plan(`  room id=h at (0,0) size 4000x3000\n  let x = h.right`),
  },
  {
    code: "E_DATUM_COMPASS",
    channel: "compile",
    note: "a compass datum is refused unless the root's `north` is `up`",
    src: plan(
      `  north right\n  room id=h at (0,0) size 4000x3000\n  wall interior thickness 100 { (0, h.north) (4000, 0) }`,
    ),
  },
  {
    code: "E_ROOM_NOT_RECTANGLE",
    channel: "compile",
    note: "a slanted polygon room exposes no datum",
    src: plan(
      `  room id=p polygon (0,0) (4000,0) (2000,3000)\n  wall interior thickness 100 { (p.left, 0) (0, 4000) }`,
    ),
  },
  {
    code: "E_DOOR_KIND_CLAUSE",
    channel: "compile",
    note: "`slide both` is barn/pocket/glazed_sliding only",
    src: plan(`${BOX}\n  door sliding on w1 at 50% width 1600 slide both`),
  },
  {
    code: "E_DOOR_KIND_CLAUSE",
    channel: "compile",
    note: "`hinge` is hinged-only",
    src: plan(`${BOX}\n  door pocket on w1 at 50% width 900 hinge left`),
  },
  {
    code: "E_DOOR_KIND_CLAUSE",
    channel: "compile",
    // The only kind whose clause row is entirely `false`: a sectional door parks overhead,
    // so `open` has no intermediate position to name and the projection side is derived.
    note: "`garage` takes `lift` and no other clause — not even `open`",
    src: plan(`${BOX}\n  door garage on w1 at 50% width 2400 open 0.5`),
  },
  {
    code: "E_OPENING_NIB",
    channel: "compile",
    note: "a relational door whose jamb lands on the ring's face is refused, never slid",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n  walls from rooms exterior 200 partition 100\n  door between a and b at 500 from start width 800`,
    ),
  },
  {
    code: "E_OPENING_HOST_AMBIGUOUS",
    channel: "compile",
    note: "`at center` on an L wrapped round a room does not pick one of the edges they share",
    src: plan(
      `  room id=liv polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)\n  room id=bed at (3000,3000) size 3000x3000\n  walls from rooms exterior 200 partition 100\n  door between liv and bed at center width 800`,
    ),
  },
  {
    code: "E_DOOR_LANDING",
    channel: "compile",
    note: "`on <stair>.landing` on the storey the stair comes down to: the door is written on the one below",
    src: plan(
      `  wall id=n exterior thickness 200 { (0,900) (4000,900) }\n  stair id=s dir down width 1000 {\n    flight at (0,2000) size 1000x1400\n    landing at (0,1000) size 2000x1000\n    flight at (1000,2000) size 1000x1400\n  }\n  door on n at 1000 width 900 on s.landing`,
    ),
  },
  {
    code: "E_SWING_SIDE",
    channel: "compile",
    note: "`swing inward` on a wall with floor on both faces has no inside",
    src: plan(
      `  room id=a at (0,0) size 4000x5000\n  room id=b at (4000,0) size 4000x5000\n  walls from rooms exterior 200 partition 100\n  door between a and b at center width 800 swing inward`,
    ),
  },
  {
    code: "E_DOOR_KIND_CURVED",
    channel: "compile",
    note: "a non-hinged kind on an `arc` wall",
    src: plan(
      `  wall id=drum exterior thickness 200 { (0,0) arc (6000,0) radius 4000 }\n  door sliding on drum at 50% width 900 slide left`,
    ),
  },
  {
    code: "E_DOOR_LEAF",
    channel: "compile",
    note: "a leaf has to fit in its hole",
    src: plan(`${BOX}\n  door on w1 at 50% width 900 leaf 926`),
  },
  {
    code: "E_DOOR_LIFT",
    channel: "compile",
    note: "`lift standard` needs the door's own `head`",
    src: plan(`${BOX}\n  door garage on w1 at 50% width 1200 lift standard`),
  },
  {
    code: "E_DOOR_OPEN_RANGE",
    channel: "compile",
    note: "`open` is [0,1]",
    src: plan(`${BOX}\n  door sliding on w1 at 50% width 900 slide left open 2`),
  },
  {
    code: "E_FURN_AGAINST",
    channel: "compile",
    note: "an `against` piece takes rotation FROM the wall, so writing `rotate` refuses",
    src: plan(`${BOX}\n  furniture id=f1 wc against wall w1 size 400x600 rotate 90`),
  },
  {
    code: "E_SEGMENT_SELECT",
    channel: "compile",
    note: "a selector must name exactly one segment: an open wall has no outward face",
    src: plan(
      `  wall id=w2 exterior thickness 200 { (0,0) (4000,0) (4000,3000) }\n  furniture id=f1 wardrobe against wall w2 segment north side right`,
    ),
  },
  {
    code: "E_FURN_FLUSH",
    channel: "compile",
    note: "`flush` needs an anchored edge",
    src: plan(`${BOX}\n${ROOM}\n  furniture id=f1 sofa in r1 centered flush size 1000x600`),
  },
  {
    code: "E_FACING_MISS",
    channel: "compile",
    note: "`facing` turns a piece only toward a target its front ray can enter",
    src: plan(
      `${BOX}\n  furniture id=t table at (500,500) size 800x800\n  furniture chair at (2000,2000) size 450x450 facing t`,
    ),
  },
  {
    code: "W_SEAT_FACING_AWAY",
    channel: "lint",
    note: "a chair at a table drawn with its back to it",
    src: plan(`${BOX}\n  furniture table at (500,500) size 800x800\n  furniture chair at (675,1350) size 450x450`),
  },
  {
    code: "W_SEAT_DRAWN_TWICE",
    channel: "lint",
    note: "a chair pulled up to a dining table, whose symbol draws its own chairs",
    src: plan(
      `${BOX}\n  furniture dining_table at (500,1000) size 1800x1000\n  furniture chair at (800,550) size 450x450`,
    ),
  },
  {
    code: "E_LEVEL_MIX",
    channel: "compile",
    note: "a drawable statement beside a `level` block",
    src: plan(`  level 1 { room id=r1 at (0,0) size 4000x3000 }\n  room id=stray at (0,5000) size 1000x1000`),
  },
  {
    code: "E_SITE_NO_STREET",
    channel: "compile",
    note: "an empty `site` says nothing — never a silent default (RM-D144)",
    src: plan(`  site { }`),
  },
  {
    code: "E_SITE_DUP",
    channel: "compile",
    note: "one `site` block per plan",
    src: plan(`  site { street north }\n  site { street south }`),
  },
  {
    code: "W_UNKNOWN_MATERIAL",
    channel: "compile",
    note: "an unlisted material falls back to the default hatch, loudly",
    src: plan(`  wall id=w1 exterior thickness 200 material marble { (0,0) (4000,0) close }`),
  },
  {
    code: "E_ATTACH_POS_RANGE",
    channel: "compile",
    note: "an attachment position past the end of the wall run it walks",
    src: plan(`${BOX}\n  door on w1 at 150% width 900`),
  },
  {
    code: "E_PARSE",
    channel: "compile",
    note: "a SHAPE refusal — resolution never ran, so no semantic code can apply",
    src: plan(`${BOX}\n  door on w1 at 40% width 900 wall w1`),
  },
  {
    code: "W_DOOR_OFF_WALL",
    channel: "compile",
    note: "rule 4 — an `at` door must sit on a wall centerline",
    src: plan(`${BOX}\n  door at (4000,2500) width 900`),
  },
  {
    code: "W_WINDOW_OFF_WALL",
    channel: "compile",
    note: "rule 4 — the same for a window",
    src: plan(`${BOX}\n  window at (4000,2500) width 900`),
  },
  {
    code: "W_SCALE_OVERFLOW",
    channel: "compile",
    note: "a declared scale is never silently overridden",
    src: plan(`  paper A4\n  scale 1:50\n  room id=r1 at (0,0) size 60000x40000`),
  },
  {
    code: "W_DIM_INSIDE",
    channel: "lint",
    note: "endpoint ORDER + the offset sign choose the side; a reversed pair lands inside",
    src: plan(`${BOX}\n${ROOM}\n  dim (0,0)->(8000,0) offset 300`),
  },
  {
    code: "W_POCKET_RUN",
    channel: "lint",
    note: "a pocket needs its own width of wall past the slide-side jamb",
    src: plan(
      `  wall id=w1 partition thickness 100 { (0,0) (2000,0) }\n  door pocket on w1 at 80% width 900 slide right`,
    ),
  },
  {
    code: "W_DOOR_NEAR_CORNER",
    channel: "lint",
    note: "the nib between a jamb and a corner must be at least the wall's own thickness",
    src: plan(`  wall id=w1 exterior thickness 250 { (0,0) (5000,0) (5000,4000) }\n  door on w1 at 4400 width 900`),
  },
  {
    code: "W_OPENING_NOT_DIMENSIONED",
    channel: "lint",
    note: "`dims auto all` chains skip an angled facade, so an opening on one is undimensioned until you `dim` it",
    src: plan(
      `  dims auto all\n  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (2000,6000) (0,4000) close }\n` +
        `  window id=win on w1 at 12000 width 1200`,
    ),
  },
  // --- roof + void: every refusal the two new lines name ---------------------
  {
    code: "E_ROOF_OVERHANG",
    channel: "compile",
    note: "an overhang is a projection PAST the wall face, so it must be positive",
    src: plan(`${BOX}\n  roof overhang 0`),
  },
  {
    code: "E_ROOF_DORMER",
    channel: "compile",
    note: "a wall dormer's two coordinates run from the smaller to the larger",
    src: plan(
      `${BOX}\n  roof overhang 600 wall w1 ridge x pitch 40 eaves 1720 dormer up 5000 2000 eaves 2600 pitch 10`,
    ),
  },
  {
    code: "E_ROOF_AMBIGUOUS",
    channel: "compile",
    note: "no closed `exterior` wall to infer the ring from",
    src: plan(`${ROOM}\n  roof overhang 600`),
  },
  {
    code: "E_ROOF_WINDOW_HOST",
    channel: "compile",
    note: "a roof window sits in a declared plane: an outline alone has none",
    src: plan(`${BOX}\n  roof overhang 600\n  roof_window at (4000,1200) width 780 length 1180`),
  },
  {
    code: "E_ROOF_WINDOW_FACE",
    channel: "compile",
    note: "the footprint must stay in one face: this one crosses the ridge",
    src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 35\n  roof_window at (4000,2300) width 780 length 1180`),
  },
  {
    code: "E_ROOF_WALL",
    channel: "compile",
    note: "an open polyline is not a ring — an overhang is offset from a loop",
    src: plan(`  wall id=w1 exterior thickness 200 { (0,0) (8000,0) }\n  roof overhang 600 wall w1`),
  },
  {
    code: "E_ROOF_CURVED",
    channel: "compile",
    note: "an `arc` edge refuses rather than being faceted",
    src: plan(
      `  wall id=drum exterior thickness 200 { (0,0) arc (6000,0) radius 4000 (6000,4000) (0,4000) close }\n` +
        `  roof overhang 600 wall drum`,
    ),
  },
  {
    code: "E_ROOF_SELF_INTERSECT",
    channel: "compile",
    note: "a bow-tie ring encloses no single area",
    src: plan(`  roof polygon (0,0) (4000,4000) (4000,0) (0,4000)`),
  },
  {
    code: "E_ROOF_POLY_DEGENERATE",
    channel: "compile",
    note: "three collinear points are a line, not an outline",
    src: plan(`  roof polygon (0,0) (4000,0) (8000,0)`),
  },
  {
    code: "E_ROOF_PLACEMENT",
    channel: "compile",
    note: "a component has no building-scale wall ring to offset from",
    src: plan(`  component wing() { roof overhang 600 }\n  wing()`),
  },
  {
    code: "E_ROOF_PITCH",
    channel: "compile",
    note: "declared planes need a rectangle (the spec's `Pitch (rectangle; …)`)",
    src: plan(`  roof polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,5000) (0,5000) rise up pitch 20`),
  },
  {
    code: "E_ROOF_SIDE",
    channel: "compile",
    note: "a side word names one of the two sides of the `ridge`",
    src: plan(`${BOX}\n  roof overhang 600 ridge x pitch 35 left eaves 2600`),
  },
  {
    code: "E_ROOF_CEILING",
    channel: "compile",
    note: "`ceiling` is `overhang` only: a `polygon` has no wall face to measure the kneewall from",
    src: plan(`  roof polygon (0,0) (9000,0) (9000,6000) (0,6000) ridge x pitch 30 ceiling 800`),
  },
  {
    code: "E_VOID_SIZE",
    channel: "compile",
    note: "a hole with no extent is not a hole",
    src: plan(`${ROOM}\n  void at (2000,1500) size 0x2000`),
  },
  {
    code: "E_VOID_POLY",
    channel: "compile",
    note: "a slanted edge: the walking grid and the stair checks read a hole as rectangles",
    src: plan(`${ROOM}\n  void polygon (1000,1000) (4000,1000) (3000,3000) (1000,3000)`),
  },
  {
    code: "E_VOID_RAIL",
    channel: "compile",
    note: "a ring's edges are numbered, not named",
    src: plan(
      `${ROOM}\n  void polygon (1000,1000) (4000,1000) (4000,2000) (2000,2000) (2000,4000) (1000,4000) rail top`,
    ),
  },
  // --- the vertical datum: all three refusals it names ------------------------
  {
    code: "E_HEIGHT_RANGE",
    channel: "compile",
    // A wall at zero, not the unit slip that motivates the code. The slip a reader thinks
    // of — `height 3` for three metres — is NOT caught and must not be implied to be:
    // 3 mm is inside the range, and a compiler that guessed the author meant metres would
    // be inventing a number. The range guards the ends; the units are the author's.
    note: "a wall at zero height is not a low wall, it is a missing one",
    src: plan(`  wall id=w1 exterior thickness 200 height 0 { (0,0) (4000,0) (4000,3000) (0,3000) close }`),
  },
  {
    code: "E_SILL_ABOVE_HEAD",
    channel: "compile",
    note: "glazing whose bottom is above its top has no glass in it",
    src: plan(`${BOX}\n  window on w1 at 50% width 1200 sill 2400 head 2100`),
  },
  {
    code: "E_OPENING_ABOVE_WALL",
    channel: "compile",
    note: "a 2400 head runs out through the top of a 2200 parapet",
    src: plan(
      `  wall id=w1 exterior thickness 200 height 2200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n` +
        `  door on w1 at 50% width 900 head 2400`,
    ),
  },
  {
    code: "E_OPENING_ON_DEMOLISHED_WALL",
    channel: "compile",
    note: "a door in a wall the remodel takes out stands in nothing",
    src: plan(
      `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n` +
        `  wall id=p partition thickness 100 status demolish { (4000,0) (4000,5000) }\n` +
        `  door on p at 50% width 800`,
    ),
  },
  // --- outdoor / fence / the lot line: every refusal the three lines name -----
  {
    code: "E_OUTDOOR_SIZE",
    channel: "compile",
    note: "ground with no extent is not ground",
    src: plan(`  outdoor lawn at (0,0) size 0x4000`),
  },
  {
    code: "E_OUTDOOR_POLY_SELF_INTERSECT",
    channel: "compile",
    note: "a crossing (bow-tie) ring encloses no single surface",
    src: plan(`  outdoor deck polygon (0,0) (4000,4000) (4000,0) (0,4000)`),
  },
  {
    code: "E_OUTDOOR_POLY_DEGENERATE",
    channel: "compile",
    note: "three collinear points are a line, not a surface",
    src: plan(`  outdoor paving polygon (0,0) (2000,0) (4000,0)`),
  },
  {
    code: "E_OUTDOOR_RAIL",
    channel: "compile",
    note: "`rail` on a kind that has no railing is refused, never ignored",
    src: plan(`  outdoor deck at (0,0) size 3000x2000 rail all`),
  },
  {
    code: "E_OUTDOOR_STEPS",
    channel: "compile",
    note: "one riser has no tread between risers",
    src: plan(`  outdoor paving at (0,0) size 1200x1500 steps down left risers 1 going 300`),
  },
  {
    code: "E_FENCE_CURVED",
    channel: "compile",
    note: "the post pitch and the reported length are measured along a straight run",
    src: plan(`  fence picket { (0,0) arc (3000,3000) radius 3000 }`),
  },
  {
    code: "E_SITE_BOUNDARY_DEGENERATE",
    channel: "compile",
    note: "an all-collinear lot line encloses no lot",
    src: plan(`  site {\n    street north\n    boundary (0,0) (5000,0) (10000,0)\n  }`),
  },
  {
    code: "E_SITE_BOUNDARY_SELF_INTERSECT",
    channel: "compile",
    note: "a bow-tie lot line has no single area to report",
    src: plan(`  site {\n    street north\n    boundary (0,0) (10000,10000) (10000,0) (0,10000)\n  }`),
  },
  {
    code: "W_OUTDOOR_OVERLAPS_ROOM",
    channel: "lint",
    note: "ground over a room's floor is double-counted by anything adding the two totals",
    src: plan(`${BOX}\n${ROOM}\n  outdoor paving at (1000,1000) size 3000x2000`),
  },
  {
    code: "W_BALCONY_NO_DOOR",
    channel: "lint",
    note: "a slab with no opening within a wall thickness cannot be reached",
    src: plan(`${BOX}\n${ROOM}\n  outdoor balcony at (0,9000) size 4000x1600`),
  },
  {
    code: "W_STAIR_UNMATCHED",
    channel: "lint",
    note: "a shaft id on one storey only",
    src: plan(
      `  level 1 { room id=r1 at (0,0) size 6000x5000\n    stair id=s1 at (1000,1000) size 1200x3000 dir up }\n` +
        `  level 2 { room id=r2 at (0,0) size 6000x5000 }`,
    ),
  },
  {
    code: "W_STAIR_NO_VOID",
    channel: "lint",
    note: "the storey above draws no `void` over the flight",
    src: plan(
      `  level 1 { room id=r1 at (0,0) size 6000x5000\n    stair id=s1 at (1000,1000) size 1200x3000 dir up }\n` +
        `  level 2 { room id=r2 at (0,0) size 6000x5000\n    stair id=s1 at (1000,1000) size 1200x3000 dir down }`,
    ),
  },
  {
    code: "W_WHILE_DEPRECATED",
    channel: "compile",
    note: "`while` (W7) is deprecated — a `for` over a range replaces every counted loop",
    src: plan(`  let i = 0\n  while i < 3 {\n    column at (i * 300, 0) size 100x100\n    i = i + 1\n  }`),
  },
  {
    code: "W_REASSIGN_DEPRECATED",
    channel: "compile",
    note: "reassigning a `let` binding (W7) is deprecated outside a `while`'s own progress step",
    src: plan(`  let total = 0\n  total = total + 100`),
  },
];

/**
 * Illegalities the spec names as **parse errors** — no catalogued code, by design. Each
 * one is a form an agent reaches for by analogy and the spec explicitly warns against,
 * so "it is refused" is a claim this file has to execute like any other.
 */
const PARSE_ERRORS: { note: string; src: string }[] = [
  {
    note: "the trailing `wall` clause after `on <wall>` — the host is already named",
    src: plan(`${BOX}\n  door on w1 at 50% width 900 wall w1`),
  },
  // `wall exterior id=w1 …` and `furniture bed id=b1 …` were parse errors here until card CO-1
  // made `id=` legal after the kind word (spec rule 6); they are accepted forms now, in POSITIVE.
  {
    note: "`id=` after the kind word of a statement rule 6 does not name (a fence's style word)",
    src: plan(`  fence picket id=f1 { (0,0) (4000,0) }`),
  },
  {
    note: "a clause before the placement: only the clauses AFTER it come in any order",
    src: plan(`  furniture bed size 1600x2000 at (0,0)`),
  },
  {
    note: "`schedule` takes only its closed subjects (`rooms`, `openings`, `outdoor`, `fixtures`)",
    src: plan(`  schedule doors`),
  },
  {
    note: "only the rooms chain can carry clear sizes",
    src: plan(`  dims auto all clear`),
  },
  {
    note: "a size is WxH — `size 4000` alone is not one",
    src: plan(`  room id=r1 at (0,0) size 4000`),
  },
];

/**
 * Codes the spec names that this file deliberately does NOT reproduce, each with the
 * reason — a `Map`, never a bare `Set`, because the reason is what stops it becoming a
 * dumping ground. Every member here is a whole-plan ANALYSIS outcome (or another
 * channel entirely): reproducing it means building a plan whose spatial properties are
 * the point, which is `test/lint.test.ts`'s job and where each already has ± coverage.
 */
const NOT_REPRODUCED_HERE = new Map<string, string>([
  ["W_ROOM_UNREACHABLE", "circulation flood-fill outcome — a whole-plan spatial property, owned by test/lint.test.ts"],
  ["W_NO_ENTRANCE", "access-graph outcome over the whole building — test/lint.test.ts"],
  ["W_BEDROOM_NO_WINDOW", "room-programme rule keyed on classification + openings — test/lint.test.ts"],
  ["W_BATH_VIA_BEDROOM", "access-graph topology rule between classified rooms — test/lint.test.ts"],
  [
    "E_INTENT_NO_SITE",
    "not a compile diagnostic at all: it is raised by validateIntent() on the intent channel — test/intent.test.ts",
  ],
]);

// ---------------------------------------------------------------------------
// The suites
// ---------------------------------------------------------------------------

const DOCUMENTED: Record<string, string> = { ...ELEMENT_GRAMMAR, ...STATEMENT_GRAMMAR, ...SETTING_GRAMMAR };

function specText(): string {
  const examples: Record<string, string> = {};
  for (const name of SPEC_EXAMPLES) examples[name] = readFileSync(resolve("examples", name), "utf8");
  return renderLlmSpec(examples);
}

describe("spec.llm.md — every documented form compiles", () => {
  it("the corpus is real (so a green run cannot be vacuous)", () => {
    expect(POSITIVE.length).toBeGreaterThan(25);
    expect(Object.keys(DOCUMENTED).length).toBe(
      KEYWORDS.element.length + Object.keys(STATEMENT_GRAMMAR).length + Object.keys(SETTING_GRAMMAR).length,
    );
    expect(NEGATIVE.length).toBeGreaterThan(15);
    expect(PARSE_ERRORS.length).toBeGreaterThan(3);
  });

  // Keep every snippet and the full failure report, with one test per grammar line.
  const keywords = [...new Set(POSITIVE.map((s) => s.keyword))];
  it.each(keywords)("every snippet copied from the %s grammar line compiles", (keyword) => {
    const snippets = POSITIVE.filter((s) => s.keyword === keyword);
    const broken = snippets.map((s) => ({ s, errors: errorsOf(s.src) })).filter((r) => r.errors.length > 0);
    const report = broken
      .map(({ s, errors }) => {
        const e = errors[0]!;
        return `  [${s.keyword}] ${s.note}\n        ${e.code ? `[${e.code}] ` : ""}${e.message}\n${s.src.replace(/^/gm, "        | ")}`;
      })
      .join("\n\n");
    expect(
      broken.map(({ s }) => `${s.keyword}: ${s.note}`),
      broken.length === 0
        ? ""
        : `These snippets were written by copying a grammar line out of spec.llm.md, and each ` +
            `one fails to compile:\n\n${report}\n\n` +
            `FIX THE SPEC, NOT THE CORPUS. The line in scripts/gen-llm-spec.ts is what an agent ` +
            `reads to author ArchLang; if the snippet is a faithful copy and does not compile, the ` +
            `line is wrong. Correct it and run \`npm run gen:spec && npm run gen:llms\`. The one ` +
            `exception is a snippet that is NOT a faithful copy — fix the snippet then. If you ` +
            `conclude the PARSER is wrong, stop and raise it rather than changing behaviour here.`,
    ).toEqual([]);
  });
});

describe("spec.llm.md — every illegality it names is refused", () => {
  it("names only codes that exist in the catalog", () => {
    const named = [...new Set(specText().match(/\b[EW]_[A-Z0-9_]+/g) ?? [])].sort();
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((c) => !(c in ERROR_CATALOG))).toEqual([]);
  });

  it("raises the catalogued code for every refusal the corpus reproduces", () => {
    const misses = NEGATIVE.map((n) => {
      const got = n.channel === "compile" ? compile(n.src, { noCache: true }).diagnostics : lint(n.src);
      return { n, codes: got.map((d) => d.code).filter(Boolean) as string[] };
    }).filter((r) => !r.codes.includes(r.n.code));
    expect(
      misses.map((r) => `${r.n.code} (${r.n.channel}): ${r.n.note} — got [${r.codes.join(", ") || "nothing"}]`),
      `The spec promises each of these codes for the form beside it, and the compiler did not ` +
        `produce it. Either the spec over-promises (fix the generator) or the check regressed.`,
    ).toEqual([]);
  });

  it("keeps parse errors parse errors — E_PARSE, not a semantic code", () => {
    // The distinction is load-bearing for an agent: a semantic `E_*` carries a `fix` and
    // a catalog entry describing what the plan MEANS; `E_PARSE` means the SHAPE is wrong,
    // resolution never ran, and there is nothing to correct because the compiler has no
    // reading of the text. A form that silently swaps one for the other has changed what
    // the spec's advice is worth. The marker was once the ABSENCE of a code,
    // which made the distinction real but unnameable — `--code` could not select it and
    // the catalog did not document it.
    const wrong = PARSE_ERRORS.map((p) => ({ p, errors: errorsOf(p.src) })).filter(
      (r) => r.errors.length === 0 || !r.errors.some((e) => e.code === "E_PARSE"),
    );
    expect(
      wrong.map((r) => `${r.p.note} — got [${r.errors.map((e) => e.code ?? "<uncoded>").join(", ") || "nothing"}]`),
      `The spec says each of these is a PARSE ERROR. A run that produced no error at all means ` +
        `the spec forbids something the parser accepts; a run that produced no E_PARSE ` +
        `means the refusal moved to resolve, and the spec's wording is now wrong.`,
    ).toEqual([]);
  });

  it("accounts for every code the spec names — reproduced here, or excused with a reason", () => {
    const named = new Set(specText().match(/\b[EW]_[A-Z0-9_]+/g) ?? []);
    const reproduced = new Set(NEGATIVE.map((n) => n.code));
    const unaccounted = [...named].filter((c) => !reproduced.has(c) && !NOT_REPRODUCED_HERE.has(c)).sort();
    expect(
      unaccounted,
      `spec.llm.md names these codes and nothing here proves the compiler raises them. Add a ` +
        `negative snippet, or — only if it is a whole-plan ANALYSIS outcome owned by another ` +
        `suite — add it to NOT_REPRODUCED_HERE with the reason.`,
    ).toEqual([]);
    // …and the excuse list may not rot: every entry must still be named, and still unproved.
    const stale = [...NOT_REPRODUCED_HERE.keys()].filter((c) => !named.has(c) || reproduced.has(c)).sort();
    expect(
      stale,
      `NOT_REPRODUCED_HERE entries the spec no longer names, or that ARE now reproduced — delete them.`,
    ).toEqual([]);
  });
});

describe("spec.llm.md — the binding between what is documented and what is exercised", () => {
  it("every documented keyword has a snippet, and every snippet a documented keyword", () => {
    // Set-equality (not one-way containment) is what catches a NEW keyword: the generator's
    // own guards already prove KEYWORDS.element/.control each have a grammar line, and this
    // is the other half — that the line was ever run.
    const documented = Object.keys(DOCUMENTED).sort();
    const covered = [...new Set(POSITIVE.map((s) => s.keyword))].sort();
    expect(covered).toEqual(documented);
  });

  it("the scripting keywords are the exact complement, and each is exercised too", () => {
    // `SCRIPTING_KEYWORDS` is the generator's "prose covers it" bucket. It has no grammar
    // line, so `clauseAtoms` cannot reach it — but each is still real syntax, so pin that
    // the two buckets partition KEYWORDS.control and that the Structure/Scripting forms run.
    expect([...Object.keys(STATEMENT_GRAMMAR), ...SCRIPTING_KEYWORDS].sort()).toEqual([...KEYWORDS.control].sort());
    const scripting = plan(
      `  grid 50\n  paper A3 landscape\n  scale 1:100\n  north up\n  dims auto all\n` +
        `  theme blueprint { bg "#101820" }\n  style room { fill "#182430" }\n  let W = 4000\n` +
        `  let f(a, b) = min(a, b) + abs(-1)\n` +
        `  let xs = [1, 2, 3]\n  let n = 0\n  component unit(w) {\n    room at (0,0) size w x 2000\n  }\n` +
        `  set door(swing: out)\n  for i in 0..2 {\n    room at (0, i * 2500) size W x 2000 label "Unit {i}"\n  }\n` +
        `  if len(xs) > 2 { room id=big at (5000,0) size W x 2000 } else { room id=small at (5000,0) size 1000x1000 }\n` +
        `  while n < 1 { n = n + 1 }\n  unit(3000)\n  title { project "P" drawn_by "D" date "2026-01-01" number "A-101" revision "B" }`,
    );
    expect(errorsOf(scripting)).toEqual([]);
    // The other two `theme` forms the new Scripting bullet teaches — a bare named base
    // with no block, and the derive-a-palette-from-one-colour form.
    expect(errorsOf(plan(`  theme mono\n  room id=r1 at (0,0) size 3000x3000`))).toEqual([]);
    expect(errorsOf(plan(`  theme from "#3355aa"\n  room id=r1 at (0,0) size 3000x3000`))).toEqual([]);
  });

  it("the plan SETTINGS and the element CLAUSES exactly partition KEYWORDS.attribute", () => {
    // The third guard, from the test side — the one `dims` fell through. `renderLlmSpec`
    // throws on a mismatch, so this is belt-and-braces; what it adds is DISJOINTNESS,
    // which set-equality of the concatenation would also catch only because a duplicate
    // would make the lengths differ. Stated explicitly so the intent survives an edit.
    const settings = Object.keys(SETTING_GRAMMAR);
    expect([...settings, ...CLAUSE_ATTRIBUTES].sort()).toEqual([...KEYWORDS.attribute].sort());
    expect(settings.filter((k) => CLAUSE_ATTRIBUTES.includes(k))).toEqual([]);
  });

  it("the scripting-keyword claim is a CHECK, and it is not vacuous", () => {
    // `assertScriptingKeywordsTaught` exists because "the prose covers these" was an
    // unfalsifiable comment that happened to be false. Prove the check bites: a keyword
    // the document genuinely never shows must be reported…
    expect(() => assertScriptingKeywordsTaught(specText(), ["flange"])).toThrow(/flange/);
    // …and — the load-bearing half — a real keyword must NOT be rescued by the generated
    // `## Keyword reference` section, whose bullets are rendered from `KEYWORDS` itself. If
    // the excision ever broke, every keyword would pass by construction and the check
    // would be testing its own input. A made-up word planted into the section's own
    // bullet is the probe. (Every control keyword is now shown in code elsewhere, so the
    // section lists only the untaught enum values.)
    const planted = specText().replace(/(- \*\*Enums \/ values[^*]*:\*\*)/, "$1 `flange`,");
    expect(planted).toContain("`flange`");
    expect(() => assertScriptingKeywordsTaught(planted, ["flange"])).toThrow(/flange/);
    // And the real list passes, which is the postcondition the generator relies on.
    expect(() => assertScriptingKeywordsTaught(specText(), SCRIPTING_KEYWORDS)).not.toThrow();
  });

  it("every clause a grammar line TEACHES is exercised by a snippet for that keyword", () => {
    // The inverse of `assertVocabRendered`: that asserts a table entry has a rendering,
    // this asserts a rendering has an exercise. An alternation counts as covered when ANY
    // arm is exercised — the spec teaches the clause; the per-value tables have their own
    // per-value tests (test/door-enums.test.ts, test/site.test.ts).
    //
    // Scope note, deliberately loose: the exercise text is the WHOLE source of every
    // snippet tagged with that keyword, not just its `<keyword> …` statements. Tightening
    // it to the statement would mis-handle the block forms (`strip`/`zone`/`level`), whose
    // clauses live on child lines. What this still catches — and what it exists for — is a
    // clause word that appears in NO snippet of that keyword at all.
    const uncovered: string[] = [];
    for (const [keyword, line] of Object.entries(DOCUMENTED)) {
      const exercise = POSITIVE.filter((s) => s.keyword === keyword)
        .map((s) => s.src)
        .join("\n");
      for (const atom of clauseAtoms(line, keyword)) {
        if (!atom.split("|").some((arm) => exercised(exercise, arm))) {
          uncovered.push(`${keyword}: \`${atom}\``);
        }
      }
    }
    expect(
      uncovered,
      `These clauses are printed in a spec.llm.md grammar line and no snippet in this file ` +
        `types them, so nothing proves the language still accepts them. Add a snippet for each ` +
        `— or, if the clause is gone, take it out of scripts/gen-llm-spec.ts and regenerate.`,
    ).toEqual([]);
  });
});

/** Whole-word (hyphen-aware) presence, so `left` never matches inside `right-of`. */
function exercised(haystack: string, word: string): boolean {
  return new RegExp(`(?<![\\w-])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(haystack);
}

describe("spec.llm.md — the gate is not vacuous", () => {
  it("clauseAtoms reads the syntax half only, and drops every non-literal", () => {
    const line =
      `widget [id=<name>] <category> (at (x,y) | on <host> at <pos>) size <W>x<H> [label "…"] ` +
      `[tilt 0|90|180|270] [mode fast|slow] { (x,y) … [close] }   # prose only: rivet, gusset, 42`;
    expect(clauseAtoms(line, "widget")).toEqual(["at", "on", "size", "label", "tilt", "mode", "fast|slow", "close"]);
    // The prose half is invisible — a word that appears only after the `#` is not a clause.
    expect(clauseAtoms(line, "widget")).not.toContain("rivet");
    // …and so are the allow-listed universals and bare digits.
    for (const dropped of ["id", "x", "name", "category", "0", "90"]) {
      expect(clauseAtoms(line, "widget")).not.toContain(dropped);
    }
    // The leading keyword itself is dropped; a DIFFERENT keyword would not be.
    expect(clauseAtoms("widget foo bar", "widget")).toEqual(["foo", "bar"]);
    expect(clauseAtoms("widget foo bar", "gadget")).toEqual(["widget", "foo", "bar"]);
    // A 3D point template is a coordinate template too; its clause word is not.
    expect(clauseAtoms("widget { tri (x,y,z) (x, y, z) … }", "widget")).toEqual(["tri"]);
  });

  it("a planted new clause with no snippet is actually caught", () => {
    // The whole point of the coverage case above. Plant a clause on a real grammar line and
    // prove the same computation reports it — if this passes vacuously, so does the gate.
    const keyword = "column";
    const planted = DOCUMENTED[keyword]!.replace(/(?=\s+#|$)/, " [bollard <mm>]");
    const exercise = POSITIVE.filter((s) => s.keyword === keyword)
      .map((s) => s.src)
      .join("\n");
    const uncovered = clauseAtoms(planted, keyword).filter(
      (atom) => !atom.split("|").some((arm) => exercised(exercise, arm)),
    );
    expect(uncovered).toEqual(["bollard"]);
    // …and the unplanted line is clean, so the miss above is the plant and not a pre-existing hole.
    expect(
      clauseAtoms(DOCUMENTED[keyword]!, keyword).filter(
        (atom) => !atom.split("|").some((arm) => exercised(exercise, arm)),
      ),
    ).toEqual([]);
  });

  it("the positive corpus would notice a broken compiler (the snippets really run)", () => {
    // A guard against the corpus degenerating into strings nobody compiles: at least one
    // snippet must produce real geometry, and a deliberately malformed one must fail.
    expect(compile(POSITIVE[0]!.src, { noCache: true }).svg).toContain("<svg");
    expect(errorsOf(plan(`  room id=r1 at (0,0) size`)).length).toBeGreaterThan(0);
  });
});

describe("spec.llm.md — the stair line's entry sentence (issue #370)", () => {
  it("the arrow's direction is the one the run has: N/W up, S/E down, portrait and landscape", () => {
    const stairLine = specText()
      .split("\n")
      .find((l) => l.startsWith("stair "));
    expect(stairLine).toContain("(arrow points N/W), `dir down` at the opposite end (arrow S/E).");
    const travel = (size: string, dir: string) => {
      const { ir } = resolvePlan(plan(`  stair id=s at (0,0) size ${size} dir ${dir}`));
      return travelVector(verticalsOf(ir!)[0]!);
    };
    expect(travel("1000x3000", "up")).toEqual({ x: 0, y: -1 }); // north
    expect(travel("3000x1000", "up")).toEqual({ x: -1, y: 0 }); // west
    expect(travel("1000x3000", "down")).toEqual({ x: 0, y: 1 }); // south
    expect(travel("3000x1000", "down")).toEqual({ x: 1, y: 0 }); // east
  });

  /** A hall with a flight pressed against one wall, so the landing lint names the end it blames. */
  const pressed = (size: string, hall: string, placeAt: string, mirror: "x" | "y"): string =>
    plan(
      `  component flight() { stair id=s at (0,0) size ${size} dir up }\n` +
        `  room id=hall at (0,0) size ${hall} uses hall\n` +
        `  walls from rooms exterior 200 partition 100\n` +
        `  place flight() as s1 at ${placeAt} mirror ${mirror}`,
    );
  const noLanding = (src: string): string[] =>
    lint(src)
      .filter((d) => d.code === "W_STAIR_NO_LANDING")
      .map((d) => d.message);

  it("says which axis swaps which orientation, and teaches no `entry` clause (D24)", () => {
    const stairLine = specText()
      .split("\n")
      .find((l) => l.startsWith("stair "));
    expect(stairLine).toContain("`mirror y` if portrait (`dir up` entered from the north; `at` = its bottom-left)");
    expect(stairLine).toContain("`mirror x` if landscape (from the west; `at` = its top-right)");
    expect(stairLine).not.toMatch(/`entry\b|\[entry\b/);
  });

  it("`mirror y` puts a portrait flight's foot on the north, and `at` names its bottom-left", () => {
    const src = pressed("1000x3300", "2000x4500", "(900,3400)", "y");
    expect(describePlan(src).verticals?.[0]?.bbox).toEqual({ x: 900, y: 100, w: 1000, h: 3300 });
    expect(noLanding(src)).toEqual([expect.stringMatching(/no landing at its foot: .* at y 0 /)]);
  });

  it("`mirror x` puts a landscape flight's foot on the west, and `at` names its top-right", () => {
    const src = pressed("3300x1000", "4500x2000", "(3400,900)", "x");
    expect(describePlan(src).verticals?.[0]?.bbox).toEqual({ x: 100, y: 900, w: 3300, h: 1000 });
    expect(noLanding(src)).toEqual([expect.stringMatching(/no landing at its foot: .* at x 0 /)]);
  });

  it("the other axis leaves the entry where it was: the control for the two above", () => {
    // The same two footprints against the same walls, the mirror on the other axis: the foot stays
    // south or east, so nothing blocks it and the pressed end is not the entry.
    expect(noLanding(pressed("1000x3300", "2000x4500", "(1900,100)", "x"))).toEqual([]);
    expect(noLanding(pressed("3300x1000", "4500x2000", "(100,1900)", "y"))).toEqual([]);
  });
});

describe("spec.llm.md — the dim line's offset sentence (TR64)", () => {
  it("a positive offset lands right of from→to as drawn, a negative one left, whichever way it runs", () => {
    const dimLine = specText()
      .split("\n")
      .find((l) => l.startsWith("dim "));
    expect(dimLine).toContain(
      "A positive offset lands RIGHT of from→to as drawn, a negative one LEFT; inside the building: `W_DIM_INSIDE`.",
    );
    const inside = (ends: string, offset: number): boolean =>
      lint(
        plan(
          `  room id=r at (0,0) size 4000x4000\n  walls from rooms exterior 200 partition 100\n` +
            `  dim ${ends} offset ${offset}`,
        ),
      ).some((d) => d.code === "W_DIM_INSIDE");
    // Each run has the building on its left: north side going west, east going north, and so on.
    for (const ends of ["(4000,0)->(0,0)", "(4000,4000)->(4000,0)", "(0,4000)->(4000,4000)", "(0,0)->(0,4000)"]) {
      expect(
        [600, -600].map((o) => inside(ends, o)),
        ends,
      ).toEqual([false, true]);
    }
  });
});

describe("spec.llm.md — the lead example and every fence", () => {
  /** Every ```arch fence of a Markdown page, in order. */
  const archFences = (doc: string): string[] =>
    [...doc.replace(/\r\n/g, "\n").matchAll(/^```arch\n([\s\S]*?)\n```$/gm)].map((m) => m[1]!);

  it("the page leads with the room-graph example (ADR 0028 §7): its first fence, before the grammar", () => {
    const doc = specText();
    expect(archFences(doc)[0]).toBe(LEAD_EXAMPLE);
    expect(doc.indexOf(LEAD_EXAMPLE)).toBeLessThan(doc.indexOf("## Structure"));
    // The chain it exists to teach, each step present: absolute then relational rooms, the derived
    // walls with an open pair, openings hosted by rooms, then furniture.
    for (const form of [
      /room id=\w+ at \(/,
      /room id=\w+ right-of /,
      /walls from rooms .*open between /,
      /door between /,
      /window on \w+\.(top|bottom|left|right) /,
      /furniture /,
    ]) {
      expect(LEAD_EXAMPLE).toMatch(form);
    }
  });

  it("the lead example compiles and lints with no diagnostic at all", () => {
    expect(compile(LEAD_EXAMPLE, { noCache: true }).diagnostics).toEqual([]);
    expect(lint(LEAD_EXAMPLE)).toEqual([]);
  });

  it("every ```arch fence on the page compiles with no error", () => {
    const doc = specText();
    const fences = archFences(doc);
    expect(fences.length).toBe(1 + SPEC_EXAMPLES.length);
    // The Structure fence is a skeleton with `…` placeholders, not a plan, so it is `arch static`:
    // the docs site publishes this page as /spec, where a plain `arch` fence becomes a live widget,
    // and the skeleton rendered an empty plan there (W_EMPTY_PLAN). Every plain fence compiles.
    expect(fences.some((f) => f.includes("# … elements and scripting …"))).toBe(false);
    const lf = doc.replace(/\r\n/g, "\n");
    const skeleton = lf.indexOf('\n```arch static\nplan "Title" {\n');
    expect(skeleton, "the Structure skeleton is an `arch static` fence").toBeGreaterThan(0);
    const placeholder = lf.indexOf("# … elements and scripting …", skeleton);
    expect(placeholder).toBeGreaterThan(skeleton);
    const close = lf.indexOf("\n```\n", skeleton + 1);
    expect(placeholder, "the placeholder sits inside that fence").toBeLessThan(close);
    // Static on the site, still concrete: its setting forms compile, with no error.
    const body = lf.slice(lf.indexOf("\n", skeleton + 1) + 1, close);
    expect(errorsOf(body).map((d) => d.message)).toEqual([]);
    expect(fences.map((f) => errorsOf(f).map((d) => d.message))).toEqual(fences.map(() => []));
  });

  it("skills/archlang/SKILL.md leads with the same example, verbatim", () => {
    expect(archFences(readFileSync(resolve("skills/archlang/SKILL.md"), "utf8"))[0]).toBe(LEAD_EXAMPLE);
  });
});

describe("reference examples and their boundaries", () => {
  const reference = readFileSync("docs/language-reference.md", "utf8").replaceAll("\r\n", "\n");

  it("keeps the storey number when moving height to the level header", () => {
    expect(SETTING_GRAMMAR.height).toContain("body: E_PARSE");
    for (const [level, height] of [
      [1, 2700],
      [2, 3200],
    ] as const) {
      const [error] = errorsOf(plan(`level ${level} { height ${height} ${ROOM} }`));
      expect(error?.code).toBe("E_PARSE");
      const header = error?.hints?.[0]?.split("`").find((s) => s.startsWith("level "));
      expect(header).toBe("level <n> height <mm> { … }");
      const src = plan(header!.replace("<n>", String(level)).replace("<mm>", String(height)).replaceAll("…", ROOM));
      expect(errorsOf(src)).toEqual([]);
      const result = describePlan(src);
      expect(result.levels?.[0]?.level).toBe(level);
      expect(result.heights?.storey_height).toBe(height);
    }
  });

  it("moves a component or zone height to the plan without losing rooms", () => {
    for (const [body, ids] of [
      ["component C() { height 2700 room id=r at (0,0) size 3000x3000 } place C() as a at (0,0)", ["a.r"]],
      ["zone z { height 2700 room id=a at (0,0) size 3000x3000 } room id=b at (3000,0) size 3000x3000", ["a", "b"]],
    ] as const) {
      const errors = errorsOf(`plan "p" { ${body} }`);
      expect(errors).toMatchObject([{ code: "E_PARSE" }]);
      const hint = errors[0]!.hints![0]!;
      expect(hint).toContain("`height <mm>` at plan level");
      const clause = hint.split("`").find((s) => s === "height <mm>")!;
      for (const mm of [2700, 3200]) {
        const fixed = `plan "p" { ${clause.replace("<mm>", String(mm))} ${body.replace("height 2700 ", "")} }`;
        expect(errorsOf(fixed)).toEqual([]);
        const result = describePlan(fixed);
        expect(result.heights?.storey_height).toBe(mm);
        expect(result.rooms.map((room) => room.id)).toEqual(ids);
      }
    }
  });

  it("explains misplaced height in walls, openings, zones and components without prescribing level 1", () => {
    const wall = "wall id=w exterior thickness 200";
    const line = "{ (0,0) (4000,0) }";
    const host = `${wall} ${line}`;
    const window = "window on w at center width 900";
    const door = "door on w at center width 900";
    const opening = "opening on w at center width 900";
    for (const body of [
      `level 2 { ${host} height 2700 }`,
      `level 2 { ${host} ${window} height 1200 }`,
      `level 2 { ${host} ${door} height 2100 }`,
      `level 2 { ${host} ${opening} height 2100 }`,
      `zone z { height 2700 ${ROOM} }`,
      `component C() { height 2700 ${ROOM} }`,
    ]) {
      const errors = errorsOf(plan(body));
      expect(errors, body).toMatchObject([{ code: "E_PARSE" }]);
      const hint = errors[0]!.hints?.[0];
      expect(hint).toContain("level <n> height <mm> { … }");
      expect(hint).toContain("`height` before `{` for a wall");
      expect(hint).toContain("`head` for a door or opening");
      expect(hint).toContain("`sill` and `head` for a window");
      expect(hint).not.toContain("level 1");
    }
    for (const body of [
      `${wall} height 2700 ${line}`,
      `${host} ${window} sill 900 head 2100`,
      `${host} ${door} head 2100`,
      `zone z { ${ROOM} }`,
    ]) {
      expect(errorsOf(plan(`level 2 height 2700 { ${body} }`)), body).toEqual([]);
    }
    for (const head of [2100, 2200]) {
      const fixed = plan(`level 2 { ${host} ${opening} head ${head} }`);
      expect(errorsOf(fixed)).toEqual([]);
      expect(describePlan(fixed).openings[0]?.head).toBe(head);
    }
    expect(errorsOf(plan(`level 2 { ${host} ${door} sill 900 head 2100 }`))).toMatchObject([{ code: "E_PARSE" }]);
  });

  it("normalizes whole quarter-turns before checking furniture rotation", () => {
    const source = (angle: number) => plan(`furniture wc at (0,0) rotate ${angle}`);
    for (const [angle, turn] of [
      [-90, 270],
      [360, 0],
      [450, 90],
    ] as const) {
      expect(errorsOf(source(angle))).toEqual([]);
      expect(describePlan(source(angle)).furniture[0]?.rotate ?? 0).toBe(turn);
    }
    expect(errorsOf(source(45))).toMatchObject([
      { code: "E_FURN_ROTATE", message: expect.stringContaining("multiple of 90") },
    ]);
    expect(ERROR_CATALOG.E_FURN_ROTATE!.cause).toContain("multiple of 90");
    expect(ELEMENT_GRAMMAR.furniture).toContain("multiple of 90");
    expect(ELEMENT_GRAMMAR.furniture).toContain("[clear front|sides|left|right <mm> [allow <kind> [within <mm>]]…]");
    expect(reference).toContain(
      "[rotate <degrees> | facing <id>] [mirror] [clear front|sides|left|right <mm> [<allow>]…]…",
    );
    expect(reference).toContain("<allow> = allow <kind> [within <mm>]");
    expect(
      errorsOf(plan("furniture bed at (0,0) size 1500x2000 rotate -90 clear sides 750 allow bedside_table within 600")),
    ).toEqual([]);
    expect(reference).toContain("`rotate -90`");
    expect(readFileSync("docs/furniture.md", "utf8")).toContain("[rotate <degrees>]");
  });

  it("reports ground without turning on opening heights or Plan JSON defaults", () => {
    const body = `${BOX} window on w1 at 2000 width 900`;
    const ground = plan(`site { ground -100 } ${body}`);
    expect(describePlan(plan(body)).heights).toBeUndefined();
    expect(describePlan(ground).heights).toMatchObject({ ground: -100, storey_height: 3000 });
    expect(describePlan(ground).windows[0]).not.toHaveProperty("head");
    expect(resolvedToJson(resolvePlan(ground).ir!)).not.toHaveProperty("storey_height");
    expect(describePlan(plan(`height 3000 ${body}`)).windows[0]).toMatchObject({ head: 2100, sill: 900 });
    expect(SETTING_GRAMMAR.height).toContain("ground");
    expect(reference).toContain("`site { ground -100 }`");
  });

  it("distinguishes the heights summary from the stair checks", () => {
    const stair = "stair id=s at (200,200) size 1000x2000 dir up";
    for (const [setting, judged] of [
      ["site { ground -100 }", false],
      ["height 3000", true],
      [`${BOX} window on w1 at 2000 width 900 sill 700`, true],
    ] as const) {
      const src = plan(`${setting} ${stair}`);
      expect(errorsOf(src)).toEqual([]);
      expect(describePlan(src).heights?.storey_height).toBe(3000);
      expect(lint(src).some((d) => d.code === "W_STAIR_TOO_STEEP")).toBe(judged);
    }
    for (const code of ["W_STAIR_TOO_STEEP", "W_STAIR_RISER_TOO_HIGH"] as const) {
      expect(ERROR_CATALOG[code]!.cause).toContain("`height`, `sill` or `head`");
    }
    expect(reference.split("| Heights | `heights` in `facts.json`")[1]?.split("\n")[0]).toContain("`ground`");
  });

  it("makes the position optional only for a window on a room edge", () => {
    const grammar = reference.split("\n").filter((s) => s.includes("on <room>.<edge>") && s.includes("<pos>"));
    expect(grammar).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^door\|opening .*on <room>\.<edge> at <pos> width/),
        expect.stringMatching(/^window .*on <room>\.<edge> \[at <pos>\] width/),
      ]),
    );
    const src = (clause: string) => plan(`${ROOM} walls from rooms exterior 200 partition 100 ${clause} width 900`);
    expect(errorsOf(src("window on r1.top"))).toEqual([]);
    expect(reference).toContain("<mm> from [face] (start|end|<room>.<edge>) to jamb");
    expect(errorsOf(src("window on r1.top at 600 from face end to jamb"))).toEqual([]);
    for (const kind of ["door", "opening"]) {
      expect(errorsOf(src(`${kind} on r1.top`))).toMatchObject([{ code: "E_OPENING_DATUM" }]);
      expect(errorsOf(src(`${kind} on r1.top at center`))).toEqual([]);
    }
  });

  it("gives the off-wall check's reach and skips a storey with no walls", () => {
    const codes = (y: number, wall = "wall exterior thickness 200 { (0,0) (4000,0) }") =>
      compile(plan(`${wall} door at (1000,${y}) width 900 window at (3000,${y}) width 900`)).diagnostics.map(
        (d) => d.code,
      );
    expect(codes(300)).toEqual([]);
    expect(codes(301)).toEqual(["W_DOOR_OFF_WALL", "W_WINDOW_OFF_WALL"]);
    expect(codes(301, ROOM)).toEqual([]);
    const rule = specText().split("\n4. ")[1]!.split("\n5. ")[0]!;
    expect(rule).toMatch(/^Put doors and windows on a wall's centreline/);
    expect(rule).toContain("max(t,1)");
    expect(rule).toContain("Not checked on a storey without walls.");
  });

  it("allows status after wall height and either order of sill and head", () => {
    const wall = "wall id=w exterior thickness 200 height 2700 status new { (0,0) (4000,0) }";
    for (const clauses of ["head 2000 sill 800", "sill 800 head 2000"]) {
      const src = plan(`${wall} window on w at center width 1200 ${clauses}`);
      expect(errorsOf(src)).toEqual([]);
      expect(describePlan(src).heights?.walls).toMatchObject([{ height: 2700 }]);
      expect(describePlan(src).windows).toMatchObject([{ head: 2000, sill: 800 }]);
    }
    expect(reference.includes("`height 2700 status new`")).toBe(true);
    expect(reference.includes("`head 2000 sill 800`")).toBe(true);
  });

  it("excludes zero from the storey height range and includes its upper endpoint", () => {
    const codes = (h: number) => errorsOf(plan(`height ${h} ${ROOM}`)).map((d) => d.code);
    expect([0, 1, 100000, 100001].map(codes)).toEqual([["E_HEIGHT_RANGE"], [], [], ["E_HEIGHT_RANGE"]]);
    expect(SETTING_GRAMMAR.height).toContain("(0,100000]");
  });

  it("distinguishes a minus sign on north from an out-of-range bearing", () => {
    const codes = (n: number) => errorsOf(plan(`north ${n} ${ROOM}`)).map((d) => d.code);
    expect([-33554433, -30, 0, 33554432, 33554433].map(codes)).toEqual([
      ["E_PARSE"],
      ["E_PARSE"],
      [],
      [],
      ["E_OUT_OF_RANGE"],
    ]);
    expect(reference).toContain("`north -30`");
    expect(errorsOf(plan(`north 33554433 ${ROOM}`))[0]?.message).toContain("0 to 33554432");
    expect(ERROR_CATALOG.E_OUT_OF_RANGE!.cause).toContain("`north` bearing from 0 to 33,554,432");
    expect(ERROR_CATALOG.E_OUT_OF_RANGE!.cause).toContain("hatch `angle` within ±33,554,432");
  });

  it("shows the compiler's actual room size diagnostic", () => {
    const src = 'plan "P" {\nroom id=a at (0,0) size 0x4000\n}';
    const [error] = errorsOf(src);
    expect(error?.code).toBe("E_ROOM_SIZE");
    const frame = reference.split("`formatDiagnostic(source, d)`")[1]!.split("```text\n")[1]!.split("\n```")[0];
    expect(frame).toBe(formatDiagnostic(src, error!));
  });

  it("makes size optional at a point for pieces with a footprint", () => {
    const src = (kind: string) => plan(`furniture ${kind} at (0,0)`);
    expect(resolvedToJson(resolvePlan(src("wc")).ir!).furniture).toMatchObject([{ width: 400, height: 700 }]);
    const [error] = errorsOf(src("sofa"));
    expect(error?.code).toBe("E_FURN_SIZE");
    expect(error?.hints?.[0]).toContain("plan width × height under `at`");
    expect(errorsOf(plan("furniture sofa at (0,0) size 1800x900"))).toEqual([]);
    expect(reference).toContain("furniture <kind> [id=<id>] at (x,y) [size <w>x<h>]");
  });
});
