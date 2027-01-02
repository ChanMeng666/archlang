/**
 * The EXECUTABLE half of the error catalog — every `example` that claims to raise a code
 * is run, and must raise it.
 *
 * ## The hole this closes
 *
 * `src/error-catalog.ts` gives every code a `cause`, a `fix` and an `example`, and until
 * this file **nothing ever executed one of them.** The checks that looked like they might:
 *
 *  - `test/explain.test.ts` asserts each field is non-EMPTY. A wrong example is non-empty.
 *  - `test/explain.test.ts`'s drift check compares `renderErrorCodes()` to the committed
 *    `docs/error-codes.md`. That proves reproducibility, never correctness — the exact
 *    blindness of a reflexive drift gate, one layer out from the generators.
 *  - `test/docs-fences.test.ts` compiles published ```` ```arch ```` fences, but
 *    `scripts/gen-error-codes.ts` emits them as `arch static` **on purpose** (otherwise 104
 *    error examples each render a generic parse-error card on the public page), so the
 *    one gate that runs doc snippets deliberately skips exactly these.
 *  - `test/spec-forms.test.ts` has a NEGATIVE corpus, but its snippets are hand-written in
 *    that file. It never reads `ERROR_CATALOG[code].example`.
 *
 * So a catalog example could claim `# error: …` and raise nothing at all, for as long as
 * anyone cared to leave it there. **`E_HEIGHT_RANGE` shipped exactly that** in this
 * branch's first commit: `wall … height 3 { … }`, commented "3 mm, not 3 m", which is a
 * perfectly legal three-millimetre wall. The compiler was right and the catalog was
 * wrong, and every green gate in the repository agreed with the catalog.
 *
 * ## What is asserted, and what is excused
 *
 * `CatalogEntry.example` is documented as "a minimal snippet illustrating the cause (or
 * the fix)" — a FRAGMENT, not a program — so "every example must compile and raise" was
 * never the contract and imposing it would rewrite two thirds of the catalog. The claim
 * made here is the weaker true one, in the `NOT_REPRODUCED_HERE` idiom
 * `test/spec-forms.test.ts` already uses:
 *
 * > An example either **raises its own code** when wrapped in the smallest legal plan, or
 * > it is named below with the reason it cannot.
 *
 * And the excuse list is pruned in BOTH directions, which is what stops it rotting into a
 * place to hide a bad example: an entry that starts reproducing goes red as loudly as one
 * that stops.
 */

import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  ERROR_CATALOG,
  ERROR_CODES,
  type Intent,
  lint,
  makeVirtualWorld,
  planFromJson,
  toDxf,
  validateIntent,
} from "../src/index.js";
import { toPdf } from "../src/export/pdf.js";

/**
 * The reasons an example legitimately cannot reproduce its own code.
 *
 * There is deliberately no "contains a literal `…`" excuse. Four examples do
 * (`E_ARGCOUNT`, `E_ASSIGN_UNDEF`, `E_RANGE_LIMIT`, `E_STRIP_NEST`) and the first draft of
 * this file excused all four on sight — then the both-directions check below caught them
 * REPRODUCING anyway: the ellipsis sits inside a body the parser walks past, and the error
 * is raised regardless. Excusing them would have been four codes silently ungated on a
 * guess. Prove it, do not assume it.
 */
const INTENT =
  "raised by `validateIntent()` on the intent channel, which `compile()`/`lint()` never run: there is no `.arch` source that produces it";
const IMPORT = "needs a `World` serving the named module; a bare snippet cannot have one";
const FOREIGN =
  "raised by `openPlan3dToArch()` (`arch import --from openplan3d`) on a foreign JSON plan, never by compile()/lint(); pinned in test/import-openplan3d.test.ts";
const JSON_EXPORT =
  "raised by `planToJson()` (`compile -f json`) on a plan that compiled, never by compile()/lint(); pinned in test/walls-from-rooms.test.ts";
const DEP = "raised only when an OPTIONAL native dependency is absent, which a test process cannot arrange";
const PLUGIN =
  "needs a third-party `ElementDef` passed through `compile(src, { plugins })`, which a bare snippet cannot have; pinned in test/transform-seam.test.ts";
const PLUGIN_SHAPE =
  "needs a third-party `ElementDef` whose `resolve` returns a built-in kind without its shape, passed through `compile(src, { plugins })`, which a bare snippet cannot have; raised for each of the fifteen kinds in test/plugin-shape.test.ts";
const RENDER =
  "raised by the PDF/PNG backends at render time (a glyph no embedded font covers), never by compile()/lint(); pinned in test/export-font-cjk.test.ts";
const ROOTED =
  "raised by the CLI's file-system World (`makeNodeWorld`, src/cli/io.ts) when it refuses an `import`, never by compile() over a virtual World; pinned in test/import-rooted.test.ts";
const HOSTED =
  "raised by a HOST before compile() runs (the hosted MCP Worker's byte cap and rate limit, `inputTooLarge()`/`rateLimited()`), never by compile()/lint(), which have neither; pinned in test/input-limit.test.ts";
const IMPACT =
  "raised by `applyLetOverride()` (`arch impact --set`) before anything compiles, never by compile()/lint(); the example is executed in test/impact.test.ts";
const LOCK =
  "raised by `impact()` with a lock (`arch impact --against old.arch --lock <id,…>`) on two versions of a plan, never by compile()/lint(); pinned in test/lock.test.ts";
const STALE =
  "raised by the CLI's write-back guard (`--expected-hash`, `src/cli/source-hash.ts`) on a file's bytes, never by compile()/lint(); pinned in test/cli-expected-hash.test.ts";
const FLOOD =
  "needs more than 500 warnings and no error, which takes hundreds of lines (a loop of overlapping rooms stops at 201 `W_ROOM_OVERLAP`), so the example shows two of the 600; the full flood is pinned in test/diagnostics-volume.test.ts";
const RULESET_OPTION =
  "raised by `lint()` on a caller's `ruleset` option before the plan is resolved, never by `.arch` source (a profile, all a comment can name, holds no bad number); pinned in test/lint-ruleset-values.test.ts";
const PROFILE_OPTION =
  "raised by `lint()` on a caller's `profile` option before the plan is resolved, never by `.arch` source, and the example is the library call; pinned in test/lint-unknown-profile.test.ts";
const SKIP_OPTION =
  "raised by `lint()` on a caller's `skip` option before the plan is resolved, never by `.arch` source, and the example is the library call; pinned in test/lint-skip.test.ts";
const LABEL_CROWD =
  "needs some 2,000 rooms whose labels crowd one another, seconds of work to compile and lint, so the example shows 20 of them; the full crowd is compiled to the cap in test/drawing-meter.test.ts";
const FRAGMENT =
  "a one-line fragment: the code needs a building around it (a wall to be off, rooms to be unreachable between, a sheet to overflow), and the whole-plan spatial rules are owned by test/lint.test.ts";

/**
 * Every code whose example does not reproduce it, with why.
 *
 * The coverage test counts the examples outside this list and caps the list's size.
 * Each of those examples must raise its own code. Adding a building to every fragment
 * would make the snippets in `arch explain` longer than the prose they illustrate.
 */
const NOT_REPRODUCED: ReadonlyMap<string, string> = new Map([
  ["E_INTENT_FIXTURE_COUNT", INTENT],
  ["E_INTENT_GROSS_AREA", INTENT],
  ["E_INTENT_INFEASIBLE", INTENT],
  ["E_INTENT_NO_DOOR", INTENT],
  ["E_INTENT_NO_SITE", INTENT],
  ["E_INTENT_NO_WINDOW", INTENT],
  ["E_INTENT_NOT_ADJACENT", INTENT],
  ["E_INTENT_ROOM_AREA", INTENT],
  ["E_INTENT_ROOM_COUNT", INTENT],
  ["E_INTENT_ROOM_DIMENSION", INTENT],
  ["E_INTENT_ROOM_MISSING", INTENT],
  ["E_INTENT_TOTAL_AREA", INTENT],
  ["E_INTENT_UNMEASURED", INTENT],
  ["E_INTENT_UNREACHABLE", INTENT],

  ["E_IMPORT_CONFLICT", IMPORT],
  ["E_IMPORT_CYCLE", IMPORT],
  ["E_IMPORT_NOT_EXPORTED", IMPORT],
  ["E_IMPORT_PARSE", IMPORT],
  ["W_IMPORT_EMPTY_FILE", IMPORT],

  ["E_IMPORT_FORMAT", FOREIGN],
  ["E_IMPORT_LIMIT", FOREIGN],
  ["W_IMPORT_DROPPED", FOREIGN],

  ["E_JSON_DERIVED_IN_INSTANCE", JSON_EXPORT],

  ["E_INSTANCE_NO_TRANSFORM", PLUGIN],
  ["E_PLUGIN_SHAPE", PLUGIN_SHAPE],
  ["E_SET_OVERRIDE", IMPACT],
  ["E_LOCKED_ELEMENT_CHANGED", LOCK],
  ["E_LOCK_UNNAMED", LOCK],
  ["E_STALE_SOURCE", STALE],

  ["E_PNG_DEPENDENCY", DEP],
  ["E_INPUT_TOO_LARGE", HOSTED],
  ["E_IMPORT_NOT_ARCH", ROOTED],
  ["E_IMPORT_OUTSIDE_ROOT", ROOTED],
  ["E_IMPORT_TOO_LARGE", ROOTED],
  ["E_RATE_LIMITED", HOSTED],
  ["E_RULESET_VALUE", RULESET_OPTION],
  ["E_UNKNOWN_LINT_CODE", SKIP_OPTION],
  ["E_UNKNOWN_PROFILE", PROFILE_OPTION],
  ["W_CJK_FONT_MISSING", RENDER],
  ["W_GLYPH_UNSUPPORTED", RENDER],

  ["E_ATTACH_POS_RANGE", FRAGMENT],
  ["E_CALL_DEPTH", FRAGMENT],
  ["E_DOTTED_DECL", FRAGMENT],
  ["E_FURN_FLUSH", FRAGMENT],
  ["E_RECURSION", FRAGMENT],
  ["W_BATH_VIA_BEDROOM", FRAGMENT],
  ["W_CIRCUITOUS_PATH", FRAGMENT],
  ["W_DIM_INSIDE", FRAGMENT],
  ["W_DOORWAY_BLOCKED", FRAGMENT],
  ["W_FIXTURE_BACK_TO_ROOM", FRAGMENT],
  ["W_FIXTURE_WRONG_ROOM", FRAGMENT],
  ["W_FURNITURE_WALL_COLLISION", FRAGMENT],
  ["W_NO_ENTRANCE", FRAGMENT],
  ["W_PATH_TOO_NARROW", FRAGMENT],
  ["W_ROOM_NO_CLEAR_PATH", FRAGMENT],
  ["W_ROOM_NOT_ENCLOSED", FRAGMENT],
  ["W_ROOM_NOT_EQUATOR_FACING", FRAGMENT],
  ["W_ROOM_UNREACHABLE", FRAGMENT],
  ["W_SCALE_OVERFLOW", FRAGMENT],
  ["W_SWING_OBSTRUCTED", FRAGMENT],

  ["W_DIAGNOSTIC_LIMIT", FLOOD],
  ["W_LABEL_LIMIT", LABEL_CROWD],
]);

/** The smallest legal plan an example fragment can be dropped into. */
const wrap = (body: string): string => `plan "E" {\n  units mm\n${body}\n}\n`;

/**
 * Serve the modules used by the section and package examples. The missing-file example
 * must still refer to a path outside this World.
 */
const WORLD = makeVirtualWorld({
  "@local/name/1.0.0/index.arch": 'plan "Library" { component a() { room at (0,0) size 3000x3000 } }',
  "wing.arch":
    'plan "Wing" {\n  units mm\n  section A (500,-900)->(500,1900) look east\n  room id=r at (0,0) size 1000x1000\n}\n',
});

/** The JSON document of a snippet that is one: all of it before its trailing comment. */
const jsonOf = (snippet: string): unknown => JSON.parse(snippet.split("   # ")[0]!);

/** What `toPdf` reports on each example that says `# compile -f pdf`. Run ahead, since it is async. */
const PDF_CODES = new Map<string, string[]>();
for (const example of Object.values(ERROR_CATALOG).flatMap((e) => [e.example, e.fixed ?? ""])) {
  if (!example.includes("# compile -f pdf")) continue;
  const codes: string[] = [];
  const { scene } = compile(wrap(example), { noCache: true, world: WORLD });
  await toPdf(scene!, { onDiagnostic: (d) => codes.push(d.code ?? "<uncoded>") });
  PDF_CODES.set(example, codes);
}

/** Every code an example raises through both channels a `.arch` source has, through `lint()`
 *  under the profile its comment names (`# lint --profile <name>: …`), when it names one, and through
 *  `compile()` with the opt-in headroom overlay when its comment asks for it
 *  (`# compile --overlay headroom: …`, RM-D242: a warning only that option raises). An example that is
 *  a JSON document, up to its trailing comment, is what `planFromJson()` reads (RM9.548). */
function codesRaisedBy(example: string): string[] {
  if (example.startsWith("{")) return planFromJson(jsonOf(example)).diagnostics.map((d) => d.code ?? "<uncoded>");
  const src = /^\s*plan\b/.test(example) ? example : wrap(example);
  const profile = /# lint --profile ([a-z-]+)/.exec(example)?.[1];
  const options = /# compile\(source, (\{.*?\})\)/.exec(example)?.[1];
  const headroom = /# compile --overlay headroom\b/.test(example);
  try {
    const result = compile(src, { noCache: true, world: WORLD });
    const rendered: string[] = [];
    if (result.scene && example.includes("# compile -f dxf"))
      toDxf(result.scene, { roomAreas: true, onDiagnostic: (d) => rendered.push(d.code ?? "<uncoded>") });
    if (result.scene && example.includes("# compile -f pdf")) rendered.push(...PDF_CODES.get(example)!);
    return [
      ...rendered,
      ...result.diagnostics.map((d) => d.code ?? "<uncoded>"),
      ...lint(src, { world: WORLD }).map((d) => d.code ?? "<uncoded>"),
      ...(profile ? lint(src, { profile }).map((d) => d.code ?? "<uncoded>") : []),
      ...(options ? compile(src, JSON.parse(options)).diagnostics.map((d) => d.code ?? "<uncoded>") : []),
      ...(headroom
        ? compile(src, { noCache: true, overlays: ["headroom"] }).diagnostics.map((d) => d.code ?? "<uncoded>")
        : []),
    ];
  } catch (e) {
    return [`<threw: ${(e as Error).message}>`];
  }
}

suite("error catalog — examples in context", () => {
  const errorCodes = (body: string) =>
    compile(wrap(body), { world: WORLD })
      .diagnostics.filter((d) => d.severity === "error")
      .map((d) => d.code);

  it("names the right windowless-room warning for each use", () => {
    for (const use of ["living", "dining", "bedroom"]) {
      const src = wrap(`site { street north } room id=a at (0,0) size 4000x4000 uses ${use}
        walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward`);
      const code = use === "bedroom" ? "W_BEDROOM_NO_WINDOW" : "W_HABITABLE_NO_WINDOW";
      expect(lint(src).map((d) => d.code)).toEqual([code]);
      expect(ERROR_CATALOG.W_ROOM_NOT_EQUATOR_FACING!.cause).toContain(code);
      const fixed = src.slice(0, src.lastIndexOf("}")) + "window on a.bottom at center width 1200 }";
      expect(compile(fixed).errors).toEqual([]);
      expect(lint(fixed)).toEqual([]);
    }
  });

  it("requires a garage door head only for standard and high lift", () => {
    const door = "wall id=w exterior thickness 200 { (0,0) (4000,0) } door garage on w at center width 2400 lift ";
    expect(errorCodes(door + "vertical")).toEqual([]);
    expect(describe(wrap(door + "vertical")).doors[0]?.lift?.overhead_depth_mm).toBe(0);
    for (const kind of ["standard", "high 300"]) {
      expect(errorCodes(door + kind)).toEqual(["E_DOOR_LIFT"]);
      expect(compile(wrap(door + kind)).diagnostics[0]?.hints?.[0]).toContain("`lift vertical`");
      expect(errorCodes(door + kind + " head 2400")).toEqual([]);
    }
    expect(ERROR_CATALOG.E_DOOR_LIFT!.message).toContain("`lift vertical`");
    expect(ERROR_CATALOG.E_DOOR_LIFT!.message).toContain("and `lift high` a length below it");
    expect(errorCodes(door + "high 2400 head 2400")).toEqual(["E_DOOR_LIFT"]);
  });

  it("the suggested package spec resolves the named file and binds its component", () => {
    const entry = ERROR_CATALOG.E_IMPORT_BAD_SPEC!;
    expect(errorCodes(entry.example)).toEqual([entry.code]);
    expect(entry.fix).toContain('"@local/name:1.0.0"');
    expect(entry.fix).toContain("@local/name/1.0.0/index.arch");
    const repaired = wrap(`${entry.fixed}\na()`);
    expect(compile(repaired, { world: WORLD }).diagnostics).toEqual([]);
    expect(describe(repaired, { world: WORLD }).totals.rooms).toBe(1);
  });

  it.each(["E_SITE_BOUNDARY_DEGENERATE", "E_STRIP_SIZE"])("%s gets past the parser", (code) => {
    expect(errorCodes(ERROR_CATALOG[code]!.example)).toEqual([code]);
  });

  it.each(["bath", "store"])("the suggested door to the %s clears the intent violation", (room) => {
    const bath = room === "bath";
    const code = bath ? "E_INTENT_NOT_ADJACENT" : "E_INTENT_UNREACHABLE";
    const intent: Intent = bath
      ? { adjacency: { requiredEdges: { hall: ["bathroom"] }, source: "hall door to bathroom" } }
      : { reachable: true };
    const body = `room id=${bath ? "a" : "hall"} at (0,0) size 3000x4000 label "Hall" uses hall
      room id=${bath ? "b" : room} at (3000,0) size 3000x4000 ${bath ? 'label "Bathroom" uses bath' : 'label "Store" uses storage'}
      wall id=front exterior thickness 200 { (0,0) (3000,0) }
      door on front at 50% width 900
      wall id=wall_hall_${room} partition thickness 100 { (3000,0) (3000,4000) }`;
    expect(compile(wrap(body)).diagnostics).toEqual([]);
    expect(validateIntent(wrap(body), intent).violations.map((v) => v.code)).toEqual([code]);
    if (bath) expect(ERROR_CATALOG[code]!.example).toBe("door between a and b at center width 800");
    const repaired = wrap(`${body}\n${ERROR_CATALOG[code]!.example}`);
    expect(compile(repaired).diagnostics).toEqual([]);
    expect(validateIntent(repaired, intent).violations).toEqual([]);
  });

  it("the datum lookup works on the lowest storey and on each declared level, even a sole level", () => {
    const cause = ERROR_CATALOG.E_DATUM_LEVEL!.cause;
    expect(cause).toContain("`heights.elevation`");
    expect(cause).toContain("`levels[i].heights.elevation`");
    const room = "room at (0,0) size 3000x3000";
    const pair = describe(wrap(`datum level 0 level -1 height 2350 { ${room} } level 0 { ${room} }`));
    expect(pair.diagnostics).toEqual([]);
    expect(pair.heights?.elevation).toBe(-2350);
    expect(pair.levels?.map((l) => [l.level, l.heights?.elevation])).toEqual([
      [-1, -2350],
      [0, 0],
    ]);
    const single = describe(wrap(`datum level 2 level 2 { ${room} }`));
    expect(single.diagnostics).toEqual([]);
    expect(single.levels?.map((l) => [l.level, l.heights?.elevation])).toEqual([[2, 0]]);
    expect(errorCodes(`datum level 2 ${room}`)).toEqual(["E_DATUM_LEVEL"]);
  });
});

suite("error catalog — every example that can raise its code does", () => {
  it("no example silently raises nothing (or the wrong code) while claiming to", () => {
    const broken = ERROR_CODES.filter((c) => !NOT_REPRODUCED.has(c))
      .map((c) => ({ c, got: codesRaisedBy(ERROR_CATALOG[c]!.example) }))
      .filter((r) => !r.got.includes(r.c))
      .map((r) => `${r.c}: example raised [${r.got.join(", ") || "nothing"}]`);
    expect(
      broken,
      "These catalog examples do not raise the code they document. `arch explain <CODE>` and " +
        "docs/error-codes.md are both showing a reader a snippet that does not do what it says. " +
        "Fix the EXAMPLE (not the compiler) — or, if the code genuinely cannot be reached from a " +
        "one-line snippet, add it to NOT_REPRODUCED with the reason.",
    ).toEqual([]);
  }, 30_000);

  it("the excuse list does not rot — every entry is still a real code, and still unreproduced", () => {
    const known = new Set<string>(ERROR_CODES);
    const gone = [...NOT_REPRODUCED.keys()].filter((c) => !known.has(c));
    expect(gone, "NOT_REPRODUCED names codes the catalog no longer has — delete them.").toEqual([]);

    // The direction that matters most: an entry whose example was IMPROVED and now works
    // must leave the list, or the list becomes the place a future bad example hides.
    const nowWorking = [...NOT_REPRODUCED.keys()].filter((c) => codesRaisedBy(ERROR_CATALOG[c]!.example).includes(c));
    expect(
      nowWorking,
      "These examples DO now reproduce their code — remove them from NOT_REPRODUCED so the gate " +
        "starts holding them to it.",
    ).toEqual([]);
  });

  it("is not vacuous: a planted bad example is caught", () => {
    // The gate's whole value is that it fails on a plausible-looking snippet that raises
    // nothing — which is precisely what `E_HEIGHT_RANGE` shipped with. This is that exact
    // snippet, kept as the specimen.
    const planted = "wall id=w1 exterior thickness 200 height 3 { (0,0) (4000,0) close }";
    expect(codesRaisedBy(planted)).not.toContain("E_HEIGHT_RANGE");
    // …and the corrected one does raise it, so the fix is what closed it, not the wording.
    expect(codesRaisedBy(ERROR_CATALOG.E_HEIGHT_RANGE!.example)).toContain("E_HEIGHT_RANGE");
  });

  it("covers a majority of the catalog, so the excuse list cannot quietly swallow it", () => {
    // A count, not a target. If a future change pushes many codes onto the excuse list the
    // gate has been hollowed out, and this is what says so out loud.
    const reproduced = ERROR_CODES.length - NOT_REPRODUCED.size;
    expect(reproduced).toBeGreaterThan(ERROR_CODES.length / 2);
    // The cap includes W_CJK_FONT_MISSING and W_GLYPH_UNSUPPORTED, which are raised by the
    // PDF/PNG backends at render time, which compile() never reaches. They are not excused
    // untested: test/export-font-cjk.test.ts raises both through toPdf/renderPng. Likewise
    // E_INSTANCE_NO_TRANSFORM (a plugin), which no `.arch` snippet can reach, is raised in
    // test/transform-seam.test.ts; it and E_JSON_MIRROR took the cap from 46 to 48. E_INPUT_TOO_LARGE and
    // E_RATE_LIMITED took it to 50: a host raises them BEFORE compile() runs, so no source compiled
    // here can; they are raised in test/input-limit.test.ts and by the hosted MCP Worker's tests.
    // E_JSON_DERIVED_IN_INSTANCE took it to 51: `planToJson` raises it on a plan that compiles
    // cleanly, so no compile()/lint() of a snippet can; raised in test/walls-from-rooms.test.ts.
    // E_SET_OVERRIDE took it to 52: `arch impact --set` raises it on the override, before any
    // compile; its example is executed in test/impact.test.ts. E_INTENT_GROSS_AREA,
    // E_INTENT_ROOM_DIMENSION and E_INTENT_UNMEASURED took it to 55: like every E_INTENT_* code,
    // `validateIntent()` raises them on the intent channel; each is raised in
    // test/brief-bound.test.ts. E_LOCKED_ELEMENT_CHANGED and E_LOCK_UNNAMED took it to 57: the
    // lock compares two versions of a plan, so no single snippet can raise either; both are
    // raised in test/lock.test.ts. E_STALE_SOURCE took it to 58: the CLI's `--expected-hash` guard
    // raises it on a file's bytes before anything compiles; raised in test/cli-expected-hash.test.ts.
    // E_IMPORT_FORMAT, E_IMPORT_LIMIT and W_IMPORT_DROPPED took it to 61: `openPlan3dToArch()` raises
    // them on a foreign JSON file before any `.arch` source exists; each is raised in
    // test/import-openplan3d.test.ts. W_DIAGNOSTIC_LIMIT took it to 62: it needs more than 500
    // warnings and no error, hundreds of lines no example can carry (a loop raising an error
    // per pass gives the E_ form, which IS executed here); raised in
    // test/diagnostics-volume.test.ts. E_IMPORT_NOT_ARCH, E_IMPORT_OUTSIDE_ROOT and E_IMPORT_TOO_LARGE
    // took it to 65: the CLI's file-system World raises them when it refuses an `import` (EH-D7), and
    // no virtual World a snippet runs under can; each is raised in test/import-rooted.test.ts.
    // E_RULESET_VALUE took it to 66: `lint()` raises it on the caller's `ruleset` option before
    // the plan resolves, and no source compiled here carries one; raised in
    // test/lint-ruleset-values.test.ts. E_INTENT_INFEASIBLE took it to 67: like every E_INTENT_*
    // code, `validateIntent()` raises it on the intent channel, from the contract alone; raised
    // in test/intent-infeasible.test.ts. E_INTENT_FIXTURE_COUNT took it to 68: the same channel;
    // raised in test/intent-fixtures.test.ts. W_LABEL_LIMIT took it to 69: crossing the room-label
    // relocation's cap takes some 2,000 crowded labels, seconds of work in every test that runs the
    // catalogue's examples, so its example shows the shape at 20 rooms; the full crowd is compiled
    // to the cap, drawn and noted in test/drawing-meter.test.ts. E_PLUGIN_SHAPE took it to 70
    // (RM-D331, for this one code): like E_INSTANCE_NO_TRANSFORM it needs a third-party
    // `ElementDef` handed to `compile(src, { plugins })`, here one whose `resolve` returns a
    // built-in kind without that kind's fields, and no `.arch` snippet can carry a plugin; it is
    // raised for each of the fifteen checked kinds in test/plugin-shape.test.ts.
    // Running the JSON examples through `planFromJson` took it down to 67 (card RM9.548): E_JSON_KIND,
    // E_JSON_MIRROR and E_JSON_SCHEMA are executed here now. E_UNKNOWN_PROFILE
    // (the caller's `profile` option, raised in test/lint-unknown-profile.test.ts) did not raise it:
    // E_DUP_INSTANCE's example now holds the component it places, so it is executed and left the list.
    // E_IMPORT_BAD_SPEC, E_SITE_BOUNDARY_DEGENERATE and E_STRIP_SIZE now reproduce their codes, leaving 64.
    expect(NOT_REPRODUCED.size).toBeLessThanOrEqual(64);
  });
});

/**
 * # The fixed half (card AF5)
 *
 * Each executed example is paired with `fixed`: the example edited as the entry's own `fix` says.
 * What is checked mechanically: the edit compiles with no error and without the code; a warning's
 * correction raises nothing its example did not; and the correction is tied to its example (it has
 * statements, keeps at least half of the example's statements verbatim, uses every statement kind
 * the example uses, is not the example with lines deleted, and changes a bounded number of lines).
 * Those rules refuse an empty or comment-only `fixed`, a deletion of the offending line (with or
 * without its spacing changed), and an unrelated snippet or a replacement plan.
 *
 * What cannot be checked mechanically, and is reviewed instead: whether the edit is the one the
 * entry's `fix` describes. A correction that relabels a room the fix says never to relabel, or
 * silences a check by thinning a wall, compiles clean and passes every rule here.
 */

/**
 * Executed codes whose entry has no `fixed`, with why. A code excused from running above has no
 * `fixed` at all, since a snippet this file cannot run raising the code proves nothing by running
 * clean of it. Capped, as NOT_REPRODUCED is: the list only shrinks.
 */
const NO_FIXED: ReadonlyMap<string, string> = new Map([
  [
    "E_IMPORT_NOT_FOUND",
    "the fix is a module that exists, and a bare snippet has no World to serve one (the IMPORT excuse above); every import compiled here is not found",
  ],
]);
const NO_FIXED_CAP = 1;

/**
 * The pairs whose fix IS a deletion: the entry's own `fix` says to delete the repeated statement or
 * the authored wall, so the corrected snippet is the example less some of its lines. Exempt from
 * the deletion, survival and statement-kind rules. Capped: it only shrinks.
 */
const DELETION_IS_THE_FIX: ReadonlyMap<string, string> = new Map([
  ["E_SITE_DUP", "fix: delete one of the blocks"],
  ["E_WALLS_FROM_ROOMS_DUP", "fix: keep one statement per plan"],
  ["W_DUP_ACC_METADATA", "fix: delete the extra line(s)"],
  ["E_OPENING_HOST_AMBIGUOUS", "fix: drop the authored wall lying on the derived line"],
  ["W_SETTING_REPEATED", "fix: delete the earlier or later line; RM-D145"],
]);
// RM-D145 raised the cap from 4 to 5 for `W_SETTING_REPEATED` alone; it only shrinks after this.
const DELETION_CAP = 5;

/**
 * The pairs whose fix replaces a statement with one of another kind, so the example's statement
 * cannot survive verbatim and its keyword goes. Exempt from the survival and statement-kind rules
 * only. Capped: it only shrinks.
 */
const REWRITE_IS_THE_FIX: ReadonlyMap<string, string> = new Map([
  [
    "W_WHILE_DEPRECATED",
    "fix: rewrite the loop as `for I in A..B { … }`; the `let`, the `while` and the reassignment go",
  ],
  ["E_DATUM_BEFORE_ROOMS", "fix: write the datum in the statement that uses it; the `let` becomes a wall point"],
  [
    "E_CLEAR_SCOPE",
    "fix: move the clause into the `level` header; both the plan's `height` line and the header change",
  ],
]);
const REWRITE_CAP = 3;

/**
 * The most lines a correction may change, removed plus added (an edited line counts twice): two
 * more than the example has, and at least four. A fix edits its example's lines and may add the
 * one or two statements a fragment needs around it (the wall an opening stands on, the room a
 * piece names): one line edited and two added is four. A correction that changes more lines than
 * that is a new plan, not an edit.
 */
const maxChangedLines = (exampleStatements: number): number => Math.max(4, exampleStatements + 2);

/** The error-severity diagnostics `compile()` returns for a snippet wrapped as {@link codesRaisedBy} wraps it. */
function errorsRaisedBy(snippet: string): string[] {
  if (snippet.startsWith("{")) {
    const { source, diagnostics } = planFromJson(jsonOf(snippet));
    return [...diagnostics, ...(source === undefined ? [] : compile(source, { noCache: true }).diagnostics)]
      .filter((d) => d.severity === "error")
      .map((d) => `${d.code ?? "<uncoded>"}: ${d.message}`);
  }
  const src = /^\s*plan\b/.test(snippet) ? snippet : wrap(snippet);
  return compile(src, { noCache: true, world: WORLD })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code ?? "<uncoded>"}: ${d.message}`);
}

/**
 * A snippet's statements: each line with its `#` comment cut (a `#` inside a string literal is
 * kept, and so is a `\"` escaped quote inside one) and trimmed, blank lines dropped. What a
 * snippet says, apart from what its comments claim.
 */
function codeLines(snippet: string): string[] {
  return snippet
    .split("\n")
    .map((line) => {
      let inString = false;
      let end = 0;
      for (; end < line.length; end++) {
        if (inString && line[end] === "\\") end++;
        else if (line[end] === '"') inString = !inString;
        else if (line[end] === "#" && !inString) break;
      }
      return line.slice(0, end).trim();
    })
    .filter((l) => l !== "");
}

/** A statement with ALL its whitespace removed: two lines that differ only in spacing are one line. */
const squashed = (line: string): string => line.replace(/\s+/g, "");

/** The words (names and keywords) of a snippet's statements. */
const codeWords = (snippet: string): string[] =>
  codeLines(snippet)
    .join(" ")
    .match(/[A-Za-z_]\w*/g) ?? [];

/** A statement's kind: its first word (`room`, `wall`, `let`, `furniture` …). */
const statementKind = (line: string): string | undefined => /^[A-Za-z_]\w*/.exec(line)?.[0];

/** How `fixed` fails to be an edit of `code`'s example, or nothing. Compiles nothing. */
function editProblems(
  code: string,
  fixed: string,
  rewrites: ReadonlyMap<string, string> = REWRITE_IS_THE_FIX,
): string[] {
  const example = ERROR_CATALOG[code]!.example;
  const before = codeLines(example);
  const after = codeLines(fixed);
  if (after.length === 0) return ["has no statement, only comments"];
  const problems: string[] = [];
  const was = before.map(squashed);
  const now = after.map(squashed);
  const exampleWords = new Set(codeWords(example));
  if (!codeWords(fixed).some((w) => exampleWords.has(w))) problems.push("shares no word with its example");
  const deletion = DELETION_IS_THE_FIX.has(code);
  if (now.every((l) => was.includes(l)) && !deletion) problems.push("is its example with lines deleted (or unchanged)");
  if (!deletion && !rewrites.has(code)) {
    // At least half of the example's statements survive verbatim (spacing aside). A line holding
    // the catalogue's `…` placeholder is no statement to keep.
    const statements = was.filter((l) => !l.includes("…"));
    const kept = statements.filter((l) => now.includes(l)).length;
    const need = Math.floor(statements.length / 2);
    if (kept < need) problems.push(`keeps ${kept} of its example's ${statements.length} statements, under ${need}`);
    // Every kind of statement the example writes is still written.
    const fixedWords = new Set(codeWords(fixed));
    const lost = [...new Set(before.map(statementKind))].filter((k) => k !== undefined && !fixedWords.has(k));
    if (lost.length) problems.push(`drops the example's ${lost.map((k) => `\`${k}\``).join(", ")} statement`);
  }
  const changed = was.filter((l) => !now.includes(l)).length + now.filter((l) => !was.includes(l)).length;
  if (changed > maxChangedLines(before.length))
    problems.push(
      `changes ${changed} lines, over ${maxChangedLines(before.length)} for a ${before.length}-line example`,
    );
  return problems;
}

/** What is wrong with `fixed` as the correction of `code`'s example, or nothing. */
function fixedProblems(code: string, fixed: string): string[] {
  const entry = ERROR_CATALOG[code]!;
  const problems = editProblems(code, fixed);
  const raised = codesRaisedBy(fixed);
  if (raised.includes(code)) problems.push(`still raises ${code}`);
  for (const e of errorsRaisedBy(fixed)) problems.push(`raises the error ${e}`);
  // A warning's correction may not trade one warning for another: whatever else it raises, the
  // example raised too. An error's example stops at the error (`lint()` reads no plan that does not
  // resolve), so its correction is held to compiling clean of errors and of its code.
  if (entry.severity === "warning") {
    const before = new Set(codesRaisedBy(entry.example));
    for (const c of new Set(raised)) if (!before.has(c)) problems.push(`raises ${c}, which the example did not`);
  }
  return problems;
}

suite("error catalog — every example is paired with a fixed one (card AF5)", () => {
  const withFixed = ERROR_CODES.filter((c) => ERROR_CATALOG[c]!.fixed !== undefined);

  it("every `fixed` is an edit of its example that compiles with no error and without its code", () => {
    const broken = withFixed.flatMap((c) => fixedProblems(c, ERROR_CATALOG[c]!.fixed!).map((p) => `${c}: fixed ${p}`));
    expect(
      broken,
      "These `fixed` snippets do not correct their example: `arch explain` shows them as the way out. " +
        "Fix the snippet, never the compiler, or drop `fixed` and add the code to NO_FIXED with the reason.",
    ).toEqual([]);
  }, 30_000);

  it("only an executed example has a `fixed`, and every executed example has one or a reason", () => {
    const excused = withFixed.filter((c) => NOT_REPRODUCED.has(c));
    expect(excused, "A `fixed` for an example this file cannot run is unchecked: drop it.").toEqual([]);
    const unpaired = ERROR_CODES.filter(
      (c) => !NOT_REPRODUCED.has(c) && ERROR_CATALOG[c]!.fixed === undefined && !NO_FIXED.has(c),
    );
    expect(unpaired, "Give these entries a `fixed` (the 5th argument of e()/w()), or a NO_FIXED reason.").toEqual([]);
    const stale = [...NO_FIXED.keys()].filter(
      (c) => !(c in ERROR_CATALOG) || ERROR_CATALOG[c]!.fixed !== undefined || NOT_REPRODUCED.has(c),
    );
    expect(stale, "NO_FIXED names a code that is gone, has a `fixed` now, or is excused above: delete it.").toEqual([]);
    expect(NO_FIXED.size).toBeLessThanOrEqual(NO_FIXED_CAP);
    // A count, not a target, as the cap above: the pairs only grow.
    expect(withFixed.length).toBeGreaterThanOrEqual(204);
  });

  it("the exemption lists do not rot: each entry still needs its exemption", () => {
    expect(DELETION_IS_THE_FIX.size).toBeLessThanOrEqual(DELETION_CAP);
    expect(REWRITE_IS_THE_FIX.size).toBeLessThanOrEqual(REWRITE_CAP);
    const isDeletion = (c: string): boolean => {
      const fixed = ERROR_CATALOG[c]?.fixed;
      if (fixed === undefined) return false;
      const was = codeLines(ERROR_CATALOG[c]!.example).map(squashed);
      return codeLines(fixed).every((l) => was.includes(squashed(l)));
    };
    const staleDeletions = [...DELETION_IS_THE_FIX.keys()].filter((c) => !isDeletion(c));
    expect(staleDeletions, "DELETION_IS_THE_FIX names a code whose fixed is no longer a deletion: delete it.").toEqual(
      [],
    );
    // A rewrite entry that would pass without its exemption no longer needs it.
    const staleRewrites = [...REWRITE_IS_THE_FIX.keys()].filter((c) => {
      const fixed = ERROR_CATALOG[c]?.fixed;
      if (fixed === undefined) return true;
      const without = new Map([...REWRITE_IS_THE_FIX].filter(([k]) => k !== c));
      return editProblems(c, fixed, without).length === 0;
    });
    expect(staleRewrites, "REWRITE_IS_THE_FIX names a code whose fixed passes without it: delete it.").toEqual([]);
  });

  it("is not vacuous: each rule refuses the shortcut it is there for", () => {
    const example = (c: string): string => ERROR_CATALOG[c]!.example;
    // The example itself, its comment rewritten: no edit, and the code is still raised.
    const height = fixedProblems("E_HEIGHT_RANGE", example("E_HEIGHT_RANGE").replace(/#.*$/, "# fixed"));
    expect(height).toContain("is its example with lines deleted (or unchanged)");
    expect(height).toContain("still raises E_HEIGHT_RANGE");
    // Empty, and comment-only: compiles clean of every code, says nothing.
    for (const nothing of ["", "# fixed: nothing to see"])
      expect(fixedProblems("E_ROOM_SIZE", nothing)).toEqual(["has no statement, only comments"]);
    // The offending line deleted, for a one-line and a two-line example; and the space trick: the
    // line that survives respaced (`(0, 0)`), which is still the example's line.
    expect(editProblems("E_DUP_ID", "room id=a at (0,0) size 1x1")).toContain(
      "is its example with lines deleted (or unchanged)",
    );
    expect(editProblems("E_DUP_ID", "room id=a at (0, 0) size 1x1")).toContain(
      "is its example with lines deleted (or unchanged)",
    );
    expect(editProblems("E_ROOMS_OVERLAP", "room id=a at (0, 0) size 4000x3000")).toContain(
      "is its example with lines deleted (or unchanged)",
    );
    // An unrelated statement that shares words with the example: another kind of statement.
    expect(editProblems("E_ROOM_SIZE", "furniture bed at (0,0) size 1500x2000")).toEqual([
      "drops the example's `room` statement",
    ]);
    // A filler binding for a two-line example: none of its statements kept.
    expect(editProblems("E_INDEX", "let zz = 0")).toEqual(["keeps 0 of its example's 2 statements, under 1"]);
    // Nothing in common at all.
    expect(editProblems("E_ROOM_SIZE", "column at (0,0) size 300x300").length).toBeGreaterThan(0);
    expect(editProblems("E_ROOM_SIZE", "theme rendered")).toContain("shares no word with its example");
    // Four unrelated lines for a one-line example: only the line-change bound catches it, since
    // it keeps the example's `let`, needs to keep none of a one-line example, and is no deletion.
    expect(editProblems("E_UNKNOWN_FN", "let a = 1\nlet b = 2\nlet c = 3\nlet x = 4")).toEqual([
      "changes 5 lines, over 4 for a 1-line example",
    ]);
    // A 1 mm room is no longer 1 m², but it is a length in metres now.
    expect(fixedProblems("W_ROOM_TOO_SMALL", 'room at (0,0) size 1x1 label "Nook"')).toContain(
      "raises W_LENGTH_IN_METRES, which the example did not",
    );
    // The code is gone, but another error came in: only the "raises the error" branch fires.
    expect(fixedProblems("E_ROOM_SIZE", "room at (0,0) size 3000x4000\nlet x = 1 / 0")).toEqual([
      expect.stringMatching(/^raises the error E_DIV_ZERO: /),
    ]);
    // An escaped quote inside a string does not end it, so a `#` after it is still in the string.
    expect(codeLines('room at (0,0) size 1x1 label "a \\" # b"   # note')).toEqual([
      'room at (0,0) size 1x1 label "a \\" # b"',
    ]);
  });
});
