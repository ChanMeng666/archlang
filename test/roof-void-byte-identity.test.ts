/**
 * The byte-identity law for `roof` and `void`.
 *
 * **Every new language form ships with a byte-identity law, pinned by test: a plan that
 * does not use it renders, describes and lints exactly as before.** `site`, the door
 * kinds, `zone`, `paper`, `polygon` and `arc` each have one; these are theirs.
 *
 * ## Why the hashes are hardcoded rather than computed from a baseline
 *
 * A test that compiled each example twice and compared would prove determinism, not
 * identity — it would stay green through a change that moved every byte. The numbers
 * below were measured against **`main`'s `src/`** (the branch point), by
 * checking that tree out into this worktree and running the exact `digest()` below on
 * it, so they are a genuine before-and-after: if one moves, the two new elements changed
 * a drawing that never mentions them, and that is a finding to explain rather than a diff
 * to bless. (`git stash` is shared across worktrees, so `git checkout main -- src/` and
 * back is the safe form of the same measurement.)
 *
 * A note for whoever measures the next one: take the baseline with the SAME `digest()`
 * body the test will run, not a lookalike written in a throwaway script. The first
 * attempt here used a scratch script whose payload separator differed by one character,
 * which produced four digests that all "failed" while every underlying artifact — SVG,
 * `describe()`, `lint()` — was in fact byte-identical to main. The scare cost more time
 * than the law it was checking.
 *
 * The payload is deliberately the WHOLE agent-facing surface — the SVG, `describe()` and
 * `lint()` — not just the drawing. A new element that quietly appended an empty key to
 * every summary, or that shifted a diagnostic's order, would leave the SVG untouched and
 * still be a behaviour change for every consumer of `arch describe --json`.
 *
 * The four examples are the ones this track does NOT edit (`bungalow` gains a `roof` and
 * `two-storey` a `void`, so both are excluded on purpose) and are import-free, so no
 * `World` is needed. They span the shapes most likely to be disturbed: an all-rectangle
 * dwelling, the flagship, a CONCAVE polygon plan (whose ring code the roof's offset shares
 * a module with) and a CURVED sheet plan on `paper` (whose auto-fit reads the same
 * `planBounds` the roof now contributes to).
 *
 * ## RE-MEASURED for the furniture pass, and how it was proved
 *
 * All four digests below moved, and it is not this law breaking. The furniture pass redraws FOURTEEN symbols across both furniture tracks — `island`,
 * `upper_cabinet`, `dishwasher`, `oven`, `fridge` and `washer` in the kitchen and bath
 * modules, and `coffee_table`, `table`, `stool`, `bench`, `chair`, `tv_unit`, `nightstand`
 * and `desk` in the living, bedroom and office ones, so every plan that places one draws different bytes ON
 * PURPOSE. Which track moved which is itself a useful reading: `studio` places only bath and
 * kitchen fixtures and moved under that track alone; `gallery-l` and `aquarium` place none of
 * those six and moved only under the living/bedroom/office one; `laneway-house` moved under
 * both.
 *
 * That was proved by SUBSTITUTION rather than assumed, and the proof is reproducible. The
 * committed `examples/<name>.svg` files are the compiler's own output, drift-gated as such,
 * so the BASE drawing of any of these plans is `git show <the commit before the redraw>:`
 * `examples/<name>.svg`. Feeding that into this file's digest body — with `describe()` and
 * `lint()` taken from the MERGED code — reproduces the OLD hex exactly, for every plan here.
 * Only the drawing moved.
 *
 * So that the next such release need not repeat the argument, each example now also carries a
 * pin over the SUMMARY half alone (`semanticDigestWith`: the same payload with the SVG
 * removed). Those numbers are the original measurement, unchanged, and a drawing change can
 * never move them. If one of THEM moves, the finding is real.
 *
 * Re-measured for the visual-polish symbol redraw: SVG only, describe/lint/diagnostics unchanged
 * (substitution check reproduces the old digests).
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { sha256 } from "./helpers/digest.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, planToJson } from "../src/index.js";
import { type CompilerApi, semanticDigestWith } from "./helpers/byte-identity-digest.js";

/**
 * SHA-256 over the SVG + `describe()` + `lint()` of one example, as measured on main.
 *
 * Two changes for the gallery refresh:
 *
 * `laneway-house` and `aquarium` kept their slot but got new CONTENT unrelated to
 * `roof`/`void` — a rug (laneway-house) and furniture (aquarium) — so their digests were
 * RE-MEASURED against that new content. The law the test protects — a plan that does not
 * use `roof`/`void` renders, describes and lints exactly as before its own last commit —
 * still holds; the digest moving is the content edit, not a src regression.
 *
 * `courtyard-house` was DROPPED from this set: the refresh gave it its own `roof overhang`
 * (eaves on its own gallery, not the neighbouring form this test exists to rule out), so
 * it now legitimately fails the "contains neither keyword" assertion below and no longer
 * belongs here. `gallery-l` — the other CONCAVE polygon plan, import-free, and untouched
 * by `roof`/`void` — takes its slot; its digest is a fresh measurement, not a carry-over
 * (the refresh gave it furniture too).
 *
 * `studio` is untouched by the refresh and its digest is unchanged from the branch-point
 * measurement.
 *
 * ## The wall-joinery re-measurement — the ONLY sanctioned cause so far
 *
 * All four moved again, and this time for a reason that is neither a content
 * edit nor a regression: **the wall-lowering pipeline was replaced.** One `joinWalls` pass
 * now produces a plan's poché and its single outline, every opening is cut on every host
 * (so the cased opening's two dashed lintel lines are gone and no cover is painted), and
 * `wall.bounds` measures the band rather than each segment's square-capped box. Every
 * shipped drawing moves; see ADR 0018.
 *
 * That is what makes this the right place to say what the law still guarantees, because
 * the digests alone no longer say it: **`describe()` and `lint()` were held SHA-256
 * identical for all 29 examples across the whole change**, measured example by example
 * before and after. The bytes that moved here are SVG bytes. If a future digest moves,
 * that separation is the first thing to re-measure — a drawing change is explicable, a
 * `describe()`/`lint()` change on a plan that mentions neither keyword is not.
 *
 *
 * ## The furniture-pass re-measurement — six furniture symbols were REDRAWN
 *
 * Three of the four moved again, and `studio` did NOT — which is the whole shape of the
 * finding and the reason to read it before touching a number. The living/bedroom/office track redraws six
 * living-room symbols (`coffee_table`, `table`, `stool`, `bench`, `chair`, `tv_unit`) plus
 * `nightstand` and `desk`, so any plan that draws one of those eight renders different bytes
 * and every plan that does not is untouched. `studio` places only bath and kitchen fixtures,
 * so its digest is UNCHANGED from the wall-joinery measurement — the same number, not a re-blessing —
 * which is the control that says the redraw stayed inside the glyph layer.
 *
 * **`describe()` and `lint()` were held SHA-256 identical across the whole change**, measured
 * example by example against `8fc432a`'s `src/` (extracted with `git archive`) for all 28
 * import-free examples: 22 SVGs moved, 0 summaries and 0 diagnostic sets. So the bytes that
 * moved here are SVG bytes, and net lint change across the shipped examples is zero. A future
 * digest move on a plan that draws none of the redrawn families would be a different finding
 * and is not covered by this note.
 *
 * Do not read this entry as permission. The rule is unchanged: find out WHICH shared path
 * moved before touching a number here, and write down what it was.
 *
 *
 * ## The circulation-fix re-measurement — the SUMMARY moved, and that is the point
 *
 * This is the case the message on the summary half describes: **a moved lint rule and a
 * changed `describe()` value**, not a drawing. Nothing in the circulation fix touches a
 * glyph, and the SVG half moved only because its payload contains `describe()`.
 *
 * Exactly what changed on `studio.arch`, measured field by field against the previous
 * commit: **one number.** `circulation.rooms[r_bath].bottleneckClearWidthMm` and the
 * `r_bed -> r_bath` route's copy of it both go **700 -> 740**. Every other key of the whole
 * summary — rooms, areas, adjacency, openings, freedom, totals — is byte-identical, and
 * `lint(studio)` is unchanged (still empty). 740 is the interior door's own clear width
 * (800 - 60); the old 700 was a FURNITURE pinch reported one body diameter short, so the
 * flagship sat exactly on the 700 mm minimum by arithmetic accident and one cell of drift
 * would have made it warn.
 *
 * `furnished-flat.arch`, where this suite also pins one: `circulation` gains an `r_bath`
 * entry and the two bedroom->bath routes that depend on it (the room was silently dropped
 * because its label point sat in a pocket the entrance could not reach), and gains
 * `blockedRoomIds: ["r_kitchen"]` — a real, previously unreported finding about that plan.
 * Nothing else in its summary moved.
 *
 * Do not read this entry as permission either. A summary digest still moves only for a
 * named, measured reason, written down here.
 *
 * ## Amendment — the threshold carve, and why more plans moved
 *
 * The connector carve was centre-first-then-stop: if the opening's midpoint happened to
 * be walkable, ONE cell of the threshold was opened and the rest of its width was never
 * tried. Every walkable part is now carved. That is strictly MORE free cells, so a route
 * can only gain options, and the measured effect across the shipped examples is exactly
 * that: **every `walkDistanceMm` and `detourRatio` on the affected plans falls or stays
 * equal, and every `bottleneckClearWidthMm` is unchanged — with one exception**,
 * `aquarium`'s `rotunda_r`, 2340 -> 1740. That one is the carve's stamp, not the route: a
 * carved cell is stamped with `min(existing, connector clear width)`, so opening more of
 * a narrower connector's threshold stamps more cells at its width. It is a lower number
 * for a real reason and it moves no diagnostic.
 *
 * **`lint()` over all 30 shipped examples is byte-identical across this amendment** —
 * the only two diagnostics this branch adds were already added before it.
 *
 * ## The curved-wall re-measurement — a curved wall stopped being rasterised as its chord
 *
 * ONE example moved: `aquarium`, on BOTH halves. `studio`, `gallery-l` and `laneway-house`
 * are unchanged, and that is the control — none of them has an `arc`.
 *
 * The nav grid blocked every wall segment against the straight CHORD between its endpoints,
 * ignoring the `arcs[]` solve `resolve` had already done. For a curve that is not a coarser
 * version of the same wall, it is a DIFFERENT wall somewhere else: `aquarium`'s rotunda is
 * two semicircular `arc` edges sharing endpoints, so it rasterised to a bar along its own
 * DIAMETER — a route could walk through the masonry, while the round room inside was severed
 * into two caps and the `plant` room beyond one of them dropped out of the facts with nothing
 * said. Segments now block against `distPointToArc`.
 *
 * Field by field against the previous commit, `aquarium`'s summary changes ONLY inside
 * `circulation`: a new `rooms[]` entry for `plant` (walk 36 900, bottleneck 1140 — exactly
 * `d_rot_n`'s own clear width, which is the narrowest thing on the only route in), and
 * `rotunda_r`'s walk 25 600 -> 25 700, one cell, for having to use the carved threshold
 * instead of walking through the wall. Every other key — rooms, areas, adjacency, openings,
 * freedom, totals — is byte-identical.
 *
 * **The SVG is byte-identical**, which is the constructive half of the argument: the DRAWING
 * always had the arc. Only the nav grid had a chord. And `lint()` over all 30 shipped
 * examples is byte-identical across the change.
 *
 * Do not read this entry as permission either.
 *
 * ## Stepped-facade dimensions — two example SOURCES gained hand dimensions
 *
 * `aquarium` and `gallery-l` moved in the DRAWING half only, and not because the compiler
 * changed under them: each example gained hand-written `dim`s on the openings no
 * `dims auto` chain can measure (two windows on the curve, a door on the angled face).
 * That is the remedy the new `W_OPENING_NOT_DIMENSIONED` asks for, and the dims draw. The
 * SEMANTIC rows below did not move: the dims do not appear in `describe()`, and they close
 * the warning, so both plans lint exactly as before. `studio` and `laneway-house` are the
 * control and are unchanged.
 *
 * ## `aquarium` again, on BOTH halves: its rooms stopped overhanging the curve
 *
 * The example's `cafe` and `concourse` rectangles ran into the bowed south-east corner and
 * claimed floor outside the curved wall (cafe 200 m² against about 169 m² inside it). They
 * are now polygons following the arc, so the SUMMARY moves, and only by what that implies:
 * cafe 167.97 m², concourse 479.8 m², total 2028.83 m², the two arc windows now lighting
 * `cafe`, and two walk distances one nav-grid cell different. The compiler did not change;
 * `test/byte-identity-baseline.ts` has the field-by-field account.
 *
 * Do not read this entry as permission either.
 *
 * ## `laneway-house` and `aquarium` re-measured for circulation (W3b)
 *
 * Only `describe().circulation` moved; SVG and `lint()` are byte-identical. `laneway-house`
 * has two entrances and each room now walks from its nearest (r_bed 9200 → 4400); `aquarium`'s
 * rotunda detour 1.01 → 1 is the nav grid sampling in its own snapped frame.
 * `test/byte-identity-baseline.ts` has the account ("Fourteen rows re-measured").
 */
// Rows re-measured for circulation v2 (backlog E.6–E.10) with this file's own digest body:
// SVG and lint() byte-identical, only describe().circulation moved — each field, and the
// rule that moved it, in ./byte-identity-baseline.ts ("Circulation v2").
// `laneway-house`, `gallery-l` and `aquarium` re-measured again for the thickness call-out
// station, the drawing only: the OLD SVG put back into the new payload reproduces each old
// row, and SEMANTIC_BASELINE did not move. Each moved call-out in ./byte-identity-baseline.ts
// ("thickness call-outs keep off doorways and fixtures").
// Every row re-measured once for net internal area (owner decision 2): describe() gains
// net_area_m2 / totals.net_floor_area_m2; SVG and lint unchanged except room schedules.
// A hybrid run of this file, unedited, with describe() from the pre-change tree (1eb1bf9)
// reproduces every old SUMMARY row and every old whole-surface row but `aquarium`'s, which
// set `schedule rooms` and gain the NET AREA column; with compile() too from that tree
// they reproduce as well. The account is in ./byte-identity-baseline.ts ("EVERY row
// re-measured, once"). Those schedule rows were re-measured once more, alone, when the
// AREA column took the label `AREA (CENTRELINE, m²)`; SEMANTIC_BASELINE did not move.
// Re-measured once more when net area became the room less every wall band on it (ADR
// 0027): `aquarium`'s two rows, because the curved shell's band covers 0.28 + 1.14 m² of
// the concourse and cafe; its SUMMARY row moves with describe(). Field by field in
// ./byte-identity-baseline.ts ("Six plans re-measured again").
// `aquarium`'s two rows re-measured for plan-soundness PS2.4: its source was fixed (the galleries
// reach the north wall, the concourse takes the bay round the drum), and the new rules move lint() only —
// the new SVG and describe() with the previous lint() reproduce both rows on the previous
// source. ./byte-identity-baseline.ts ("the space-enclosure rules").
// `laneway-house`'s two rows re-measured for plan-soundness PS0.10: describe().access gains the
// appended `mainEntrance` and each room's `depthFromMainEntrance`; SVG and lint() byte-identical,
// and the previous describe() put back reproduces both previous rows
// (./byte-identity-baseline.ts, "`describe().access` names the main entrance").
// Re-measured 2026-10-23 (PS3.7): aquarium, gallery-l (both tables): chairs turned to the table they sit at, a real
// defect `W_SEAT_FACING_AWAY` found (ADR 0029 §6); the cause and the proof that nothing else
// moved are in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (aquarium); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-25 (PS2.11a/b): laneway-house (its WC moved off the corner); why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PS2.11e/PS2.46): laneway-house and studio (hob and fridge apart, whole payload only), gallery-l and aquarium (their wide leaves now `door double` pairs, so `describe()` names the kind: both tables); why, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PR #283 red-team round 1): gallery-l and aquarium widen a `double` pair to 2000 and `describe()` reads one leaf's clear width (both tables); why, in `test/byte-identity-baseline.ts`'s header.
// Re-measured for AL1 (the north arrow keeps off the dimension bands): aquarium, gallery-l and laneway-house, whole payload only. On each exactly one SVG line moved, the arrow's `<g>`; `describe()` and `lint()` are byte-identical, and `main`'s (`a9db286e`) SVG put back reproduces each old digest.
const BASELINE: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  // Both laneway-house rows re-measured 2026-10-20 (PS2.17): its kitchen gained a worktop; the new
  // compiler on the previous source, the worktop finding removed, reproduces 1e163ea9… and f3afd6b5….
  ["laneway-house", "157360bb1c08115bae0f33525c441125e2177e6c19c4809cfda1e79d4172515e"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was eb509b2d). RM9.299: fridge redrawn (was 843da0f2). net room stamps and basis note (was bf4ed552); PS2.11e, see header; CV13 (was 230ec0c6): example source edited (chairs added); CV11-examples (was 5fba9a6c): example source edited (hob landings added)
  ["studio", "bc4a2c36092f46bad91f7d020082b5b8f9c51a270d97bd8a32efca57c9a041da"], // RM9.299: fridge redrawn (was 0dada0d4). net room stamps and basis note (was 4d32ce0a); PS2.11e, see header; CV11-examples (was 7dac86ce): example source edited (hob landings added)
  ["gallery-l", "7c7eaab20ff976eb8e837a2ae59082d3f571cc3bc574300709dbacefad33b6dc"], // Net stamp precision (was d8a1bac0). single rounding of room stamps (was 7c7eaab2); net room stamps and basis note (was b523d020); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header
  ["aquarium", "b0938238cb3aa586cd93d2dc26103f9b9a0970876cf5ed58608ac5bdf7020b5d"], // Net stamp precision (was b0938238). net room stamps and basis note (was c943f344); re-measured for PS2.4, see header; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header. RM9.45 round 4: half-up net rounding (was 790a74f6)
];

/** The SUMMARY half of the same law — see the header. Re-measured for `aquarium` twice, both times because its rooms were wrong (the second: PS2.4). */
const SEMANTIC_BASELINE: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["laneway-house", "2a39a820248883d090b38472ec9821a0aef85ae7d38c0861dce24f847ddc9b38"], // CV13 (was 55f68cc6): example source edited (chairs added); CV11-examples (was 505ec5dc): example source edited (hob landings added)
  ["studio", "6509e91238c9700df2f7f66be02dff2a62421390d53f2e28ca77a172c725dcdb"], // CV11-examples (was 8ec08c91): example source edited (hob landings added); RM9.41 (was b37613ed): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  ["gallery-l", "5dec4904ac00c1d5a20747336ec0acaa4b6682f40b02008aad554ccfa87f0025"], // PS2.11e, see header
  ["aquarium", "323cc760461ca7f9461d99e3cae6d38943e844b31a4308a7830d47cc7d1ae841"], // re-measured for PS2.4, see header; PS2.11e, see header
];

/** The compiler surface the summary-half pins are taken over. */
const API: CompilerApi = { compile, describe: describePlan, lint };

/** The exact payload the baseline digests were taken over — do not change its shape. */
function digest(src: string): string {
  const { svg } = compile(src, { noCache: true });
  const payload = [svg, JSON.stringify(describePlan(src)), JSON.stringify(lint(src))].join("\n \n");
  return sha256(payload);
}

describe("roof/void byte-identity — a plan that uses neither is unchanged", () => {
  for (const [name, sha] of BASELINE) {
    it(`${name}.arch renders, describes and lints exactly as on main`, () => {
      const src = readFileSync(`examples/${name}.arch`, "utf8");
      expect(src).not.toMatch(/(?<![\w-])(roof|void)(?![\w-])/);
      expect(
        digest(src),
        `${name}.arch changed. Nothing on this branch touches it, so either a shared code path ` +
          `moved (the label-placement obstacle set, the nav-grid obstacle list, planBounds, the ` +
          `describe() key order) or an element table grew a field every plan pays for. Find out ` +
          `WHICH before updating this digest — the point of the number is that it does not move.`,
      ).toBe(sha);
    }, 30_000);
  }

  for (const [name, sha] of SEMANTIC_BASELINE) {
    it(`${name}.arch describes and lints exactly as on main — no drawing in the payload`, () => {
      expect(
        semanticDigestWith(API, readFileSync(`examples/${name}.arch`, "utf8")),
        `${name}.arch's SUMMARY changed. A redrawn symbol cannot do this; a new describe() key, ` +
          `a moved lint rule or a catalog flag that changed an existing category's semantics can. ` +
          `This number is not re-measured for a drawing change.`,
      ).toBe(sha);
    }, 30_000);
  }
});

describe("roof/void and the Plan JSON projection", () => {
  const PLAN = (extra: string): string =>
    `plan "J" {\n  units mm\n` +
    `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n` +
    `  room id=r1 at (0,0) size 8000x5000 label "Hall" uses living\n` +
    `  door id=d on w1 at 50% width 900\n` +
    `${extra}}\n`;

  it("adding a roof does not change one byte of `planToJson`; a void adds its `voids` row and nothing else", () => {
    // The strongest available form of "the schemas are byte-unchanged": a projection that
    // had learned about the roof would differ here, and `schemas/plan.schema.json`
    // is generated from the same `PLAN_JSON_SCHEMA` the projection is written against.
    // Since card RM9.12 the document lists a void, output-only, under one key of its own: every
    // other byte is the bare plan's.
    const bare = planToJson(PLAN(""));
    const roofed = planToJson(PLAN(`  roof overhang 600\n`));
    const both = planToJson(PLAN(`  roof overhang 600\n  void id=well at (2000,1500) size 1500x1500\n`));
    for (const r of [bare, roofed, both]) expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(JSON.stringify(roofed.json)).toBe(JSON.stringify(bare.json));
    const { voids, ...rest } = both.json!;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(bare.json));
    expect(voids).toEqual([
      {
        id: "well",
        footprint: [
          [
            { x: 2000, y: 1500 },
            { x: 3500, y: 1500 },
            { x: 3500, y: 3000 },
            { x: 2000, y: 3000 },
          ],
        ],
      },
    ]);
  });

  it("neither committed schema has a `roof` or a `void` member; the plan's lists voids under `voids`", () => {
    for (const f of ["schemas/plan.schema.json", "schemas/intent.schema.json"]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/"(roof|void)"/);
    }
    // Card RM9.12: the one member a void has, output-only. The intent schema has none.
    expect(Object.keys(JSON.parse(readFileSync("schemas/plan.schema.json", "utf8")).properties)).toContain("voids");
    expect(readFileSync("schemas/intent.schema.json", "utf8")).not.toMatch(/"voids"/);
  });
});

describe("roof — additive to the drawing, but it does grow the page", () => {
  /** The same plan with and without a `roof overhang 600`. */
  const pair = (settings: string): [string, string] => {
    const body =
      `  units mm\n  north up\n${settings}` +
      `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\n` +
      `  room id=r1 at (0,0) size 8000x5000 label "Hall" uses living\n`;
    return [
      compile(`plan "R" {\n${body}}\n`, { noCache: true }).svg,
      compile(`plan "R" {\n${body}  roof overhang 600\n}\n`, { noCache: true }).svg,
    ];
  };

  /** Every CAD-layer group in the SVG, keyed by layer name. */
  const layers = (svg: string): Map<string, string> =>
    new Map([...svg.matchAll(/<g id="([^"]+)"[\s\S]*?<\/g>/g)].map((m) => [m[1]!, m[0]!]));

  it("on a `paper` plan, every drawn layer is byte-identical and only A-ROOF is new", () => {
    // With a sheet, the render sizes come from the PAPER, so nothing rescales and the
    // claim is exact: the roof adds a group and touches no other. This is the strong
    // form of "additive" — a roof that had moved a label, a wall or a dimension would
    // fail here rather than hide inside a page-size difference.
    const [bare, roofed] = pair(`  paper A3 landscape\n  scale 1:100\n`);
    const a = layers(bare);
    const b = layers(roofed);
    expect([...b.keys()].filter((k) => !a.has(k))).toEqual(["A-ROOF"]);
    for (const [name, group] of a) expect(b.get(name), `layer ${name} moved`).toBe(group);
  });

  it("without `paper`, the eaves rescale the whole drawing — and that is the pre-existing rule", () => {
    // A plan with no sheet sizes every font and stroke from its own reference dimension
    // (`max(drawW, drawH)`), so ANY element that grows the extent rescales the drawing —
    // a far-flung `column` or a wide `dim` offset does exactly the same. Pinned rather
    // than papered over, so nobody reads the sheet-mode test above as a promise the
    // no-sheet path also makes.
    const [bare, roofed] = pair("");
    const fontOf = (svg: string): string => /font-size="([\d.]+)"[^>]*font-weight="600"/.exec(svg)![1]!;
    expect(Number(fontOf(roofed))).toBeGreaterThan(Number(fontOf(bare)));
  });
});
