/**
 * An imported component sees its OWN module's plan-level `let`s (backlog M.5, owner decision:
 * the old `E_UNKNOWN_REF` was a defect).
 *
 * The rule, as built (`moduleFallback`, `src/ir/expand.ts`; `moduleBindings`, `src/import.ts`): inside
 * the body of a component imported from module M — by name, or reached through a whole-file
 * `import … as` — a name that no parameter, no `let` of the body, no root plan `let` and no
 * built-in binds resolves against M's own plan-level `let`s (and value-functions), evaluated in
 * M's own scope. The rule is ADDITIVE: the fallback is consulted only by a lookup that would
 * otherwise be `E_UNKNOWN_REF` / `E_UNKNOWN_FN`, so no plan that compiles today can change, the
 * root's `let` still wins, and the importer's own statements never see M's names.
 *
 * The byte-identity law closes the file: every shipped example (incl. `lib`), fixture, recovery
 * plan and eval plan, every storey, with `compile().diagnostics`, against digests measured on
 * `main`'s `src/` at `25c053d` (a `git archive` of the branch point, through the same
 * `allStoreysDigestWithDiagnostics` body this test runs).
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 31 digests, of the
 * 31 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { worldFor } from "./helpers/world.js";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, makeVirtualWorld } from "../src/index.js";
import type { Diagnostic, World } from "../src/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** The backlog's reproduction module: a plan-level `let` and a component written in it. */
const M = `plan "m" {
  units mm
  let W = 5000
  component s1() {
    room id=r at (0,0) size W x 3000
  }
}
`;

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

/** Compile with the given modules in a virtual World; never cached. */
function run(src: string, files: Record<string, string> = { "m.arch": M }) {
  return compile(src, { world: makeVirtualWorld(files), noCache: true });
}

/** `lint()` with each diagnostic's `file` dropped: an imported body's findings name the module
 *  they were written in (`Diagnostic.file`), which is the one way an import may differ. */
const lintNoFile = (src: string, world?: World) => lint(src, world ? { world } : {}).map(({ file: _file, ...d }) => d);

const errors = (ds: readonly Diagnostic[]) => ds.filter((d) => d.severity === "error");

/** The resolved size of one room, from `describe()`. */
function roomBox(src: string, id: string, files: Record<string, string> = { "m.arch": M }) {
  const s = describePlan(src, { world: makeVirtualWorld(files) });
  if (!s.ok) throw new Error(JSON.stringify(s.diagnostics));
  const room = s.rooms.find((r) => r.id === id);
  if (!room) throw new Error(`no room ${id} in ${s.rooms.map((r) => r.id).join(", ")}`);
  return room.bbox;
}

suite("the reproduction (backlog M.5)", () => {
  const imported = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
  const inline = plan(
    `  let W = 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n  place s1() as g at (0,0)`,
  );

  it('compiles — it used to fail with E_UNKNOWN_REF Unknown name "W"', () => {
    const r = run(imported);
    expect(r.diagnostics).toEqual([]);
    expect(r.svg).not.toBe("");
  });

  it("draws, describes and lints exactly what the inline form does", () => {
    const world = makeVirtualWorld({ "m.arch": M });
    expect(compile(imported, { world, noCache: true }).svg).toBe(compile(inline, { noCache: true }).svg);
    expect(describePlan(imported, { world })).toEqual(describePlan(inline));
    expect(lintNoFile(imported, world)).toEqual(lintNoFile(inline));
    expect(roomBox(imported, "g.r")).toEqual({ x: 0, y: 0, w: 5000, h: 3000 });
  });

  it("a bare call sees the module's `let` too", () => {
    const src = plan(`  import "m.arch": s1\n  s1()`);
    expect(run(src).diagnostics).toEqual([]);
    expect(roomBox(src, "r")).toEqual({ x: 0, y: 0, w: 5000, h: 3000 });
  });

  it("an aliased import is the same component", () => {
    const src = plan(`  import "m.arch": s1 as wing\n  place wing() as g at (0,0)`);
    expect(roomBox(src, "g.r").w).toBe(5000);
  });
});

suite("precedence: everything that resolved before still wins", () => {
  it("the root plan's `let` shadows the module's", () => {
    const src = plan(`  let W = 4000\n  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r").w).toBe(4000);
  });

  it("a parameter and the body's own `let` shadow the module's", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  let H = 3000\n  component s1(W) {\n    let H = 2000\n    room id=r at (0,0) size W x H\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1(6000) as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod })).toEqual({ x: 0, y: 0, w: 6000, h: 2000 });
  });

  it("a built-in shadows a module `let` of the same name (it resolved before, so it still does)", () => {
    const mod = `plan "m" {\n  units mm\n  let min(a, b) = 9000\n  component s1() {\n    room id=r at (0,0) size min(5000, 6000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("the module's `let`s are NOT exported: the importer's own statements cannot see them", () => {
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)\n  room id=x at (0,4000) size W x 3000`);
    const errs = errors(run(src).diagnostics);
    expect(errs.map((d) => d.code)).toContain("E_UNKNOWN_REF");
    const unknown = errs.find((d) => d.code === "E_UNKNOWN_REF")!;
    expect(unknown.message).toBe('Unknown name "W"');
    // Reported in the importer's own source, not the module.
    expect(unknown.file).toBeUndefined();
    expect(src.slice(unknown.span!.start, unknown.span!.end)).toBe("W");
  });

  it("a component declared in the root still does not see a module's `let`s", () => {
    const src = plan(
      `  import "m.arch": s1\n  component mine() {\n    room id=q at (0,0) size W x 3000\n  }\n  place s1() as g at (0,0)\n  place mine() as h at (0,4000)`,
    );
    expect(errors(run(src).diagnostics).map((d) => d.code)).toContain("E_UNKNOWN_REF");
  });
});

suite("what a module `let` can be", () => {
  it("a value-function, called from the component", () => {
    const mod = `plan "m" {\n  units mm\n  let half(x) = x / 2\n  component s1() {\n    room id=r at (0,0) size half(10000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("a value-function that uses another module `let` (evaluated in the module's scope, not the root's)", () => {
    const mod = `plan "m" {\n  units mm\n  let K = 1000\n  let wide(n) = n * K\n  component s1() {\n    room id=r at (0,0) size wide(5) x 3000\n  }\n}\n`;
    // The root's K is a different number: the function must close over the MODULE's.
    const src = plan(`  let K = 7\n  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("a function written in the component body reaches the module's `let`s too", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component s1() {\n    let w2(n) = W - n\n    room id=r at (0,0) size w2(1000) x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(4000);
  });

  it("a `let` that depends on another module `let`", () => {
    const mod = `plan "m" {\n  units mm\n  let A = 2000\n  let W = A + 3000\n  component s1() {\n    room id=r at (0,0) size W x A\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod })).toEqual({ x: 0, y: 0, w: 5000, h: 2000 });
  });

  it("a `let` inside a top-level `zone` (a zone is not a scope)", () => {
    const mod = `plan "m" {\n  units mm\n  zone z {\n    let W = 5000\n  }\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });
});

suite("composition", () => {
  it("a module's component calling another of the same module's components", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component s2() {\n    room id=r2 at (0,3000) size W x 2000\n  }\n  component s1() {\n    room id=r at (0,0) size W x 3000\n    place s2() as k at (0,0)\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1, s2\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.k.r2", { "m.arch": mod })).toEqual({ x: 0, y: 3000, w: 5000, h: 2000 });
  });

  it("nested import: each component sees the module it was WRITTEN in", () => {
    const n = `plan "n" {\n  units mm\n  let D = 1000\n  component n1() {\n    room id=q at (0,0) size D x D\n  }\n}\n`;
    const m = `plan "m" {\n  units mm\n  import "n.arch": n1\n  let W = 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n    place n1() as k at (W, 0)\n  }\n}\n`;
    const files = { "n.arch": n, "m.arch": m };
    const src = plan(`  import "m.arch": *\n  place s1() as g at (0,0)`);
    expect(run(src, files).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", files).w).toBe(5000);
    expect(roomBox(src, "g.k.q", files)).toEqual({ x: 5000, y: 0, w: 1000, h: 1000 });
  });

  it("nested import: N's component does not see M's `let`s (M only imports it)", () => {
    const n = `plan "n" {\n  units mm\n  component n1() {\n    room id=q at (0,0) size W x 1000\n  }\n}\n`;
    const m = `plan "m" {\n  units mm\n  import "n.arch": n1\n  let W = 5000\n  component s1() {\n    place n1() as k at (0,0)\n  }\n}\n`;
    const src = plan(`  import "m.arch": *\n  place s1() as g at (0,0)`);
    const errs = errors(run(src, { "n.arch": n, "m.arch": m }).diagnostics);
    expect(errs.find((d) => d.code === "E_UNKNOWN_REF")?.file).toBe("n.arch");
  });

  it("a component reached through a whole-file import sees its module's `let`s", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  component helper() {\n    room id=r at (0,0) size W x 3000\n  }\n  helper()\n}\n`;
    const src = plan(`  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("whole-file import is unchanged: the file's own body still binds its `let`s locally (over the root's)", () => {
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  room id=r at (0,0) size W x 3000\n}\n`;
    const src = plan(`  let W = 4000\n  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
    expect(roomBox(src, "g.r", { "m.arch": mod }).w).toBe(5000);
  });

  it("whole-file import is unchanged: a use before the file's `let` is still unknown (no forward reference)", () => {
    const mod = `plan "m" {\n  units mm\n  room id=r at (0,0) size W x 3000\n  let W = 5000\n}\n`;
    const src = plan(`  import "m.arch" as whole\n  place whole() as g at (0,0)`);
    const unknown = errors(run(src, { "m.arch": mod }).diagnostics).find((d) => d.code === "E_UNKNOWN_REF");
    expect(unknown?.file).toBe("m.arch");
  });

  const FRAMES: string[] = [];
  for (const r of [0, 90, 180, 270]) for (const m of ["", " mirror x", " mirror y"]) FRAMES.push(`rotate ${r}${m}`);
  it.each(FRAMES)("the same component under `place … %s` draws what the inline form draws", (frame) => {
    const body = `component s1() {\n    wall id=shell exterior thickness 200 { (0,0) (W,0) (W,3000) (0,3000) close }\n    room id=r at (0,0) size W x 3000\n    door id=d on shell at 25% width 900\n  }`;
    const mod = `plan "m" {\n  units mm\n  let W = 5000\n  ${body}\n}\n`;
    const world = makeVirtualWorld({ "m.arch": mod });
    const imported = plan(`  import "m.arch": s1\n  place s1() as g at (10000,10000) ${frame}`);
    const inline = plan(`  let W = 5000\n  ${body}\n  place s1() as g at (10000,10000) ${frame}`);
    const a = compile(imported, { world, noCache: true });
    expect(a.diagnostics).toEqual([]);
    expect(a.svg).toBe(compile(inline, { noCache: true }).svg);
    expect(describePlan(imported, { world })).toEqual(describePlan(inline));
    expect(lintNoFile(imported, world)).toEqual(lintNoFile(inline));
  });
});

suite("a module `let` that fails reports as it does in the module", () => {
  it("same code and span as compiling the module itself, with `file` naming the module", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q + 5000\n  component s1() {\n    room id=r at (0,0) size W x 3000\n  }\n  room id=own at (0,0) size W x 3000\n}\n`;
    const own = errors(compile(mod, { noCache: true }).diagnostics).find((d) => d.code === "E_UNKNOWN_REF")!;
    expect(own.message).toBe('Unknown name "Q"');
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const errs = errors(run(src, { "m.arch": mod }).diagnostics);
    expect(errs.map((d) => d.code)).toEqual(["E_UNKNOWN_REF"]);
    expect(errs[0]!.file).toBe("m.arch");
    expect(errs[0]!.span).toEqual(own.span);
    expect(errs[0]!.message).toBe(own.message);
    expect(mod.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("Q");
  });

  it("is reported once, however many instances look into the module", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q\n  component s1() {\n    room id=r at (0,0) size 3000 x 3000\n    room id=s at (0,3000) size 3000 x (W + 1000)\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as a at (0,0)\n  place s1() as b at (10000,0)`);
    const errs = errors(run(src, { "m.arch": mod }).diagnostics);
    expect(errs.filter((d) => d.code === "E_UNKNOWN_REF" && d.file === "m.arch")).toHaveLength(1);
  });

  it("a module that is never looked into is never evaluated: a broken `let` the component does not use reports nothing", () => {
    const mod = `plan "m" {\n  units mm\n  let W = Q\n  component s1() {\n    room id=r at (0,0) size 3000 x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    expect(run(src, { "m.arch": mod }).diagnostics).toEqual([]);
  });

  it("a module `let` past the step budget still returns E_STEP_LIMIT, at the module's `let`", () => {
    const mod = `plan "m" {\n  units mm\n  let f(n) = if n < 2 { 1 } else { f(n - 1) + f(n - 2) }\n  let X = f(40)\n  component s1() {\n    room id=r at (0,0) size X x 3000\n  }\n}\n`;
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const r = run(src, { "m.arch": mod });
    const errs = errors(r.diagnostics);
    expect(errs.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(errs[0]!.message).toContain(String(MAX_EVAL_STEPS));
    expect(errs[0]!.file).toBe("m.arch");
    expect(mod.slice(errs[0]!.span!.start, errs[0]!.span!.end)).toBe("let X = f(40)");
    expect(r.svg).toBe("");
  }, 60_000);
});

/**
 * The byte-identity law. Digests measured on `main`'s `src/` at `25c053d` (`git archive`, the
 * same digest body); the module's new names can only ever be reached by a lookup that failed
 * there, so not one row may move. A move is a finding, never a re-measure.
 *
 * Seven rows re-measured for a DRAWING change, not this rule: a room name too wide for its room
 * on one line is now drawn on several when that fits (`wrapLabels`, `src/label-placement.ts`).
 * `examples/clinic.arch` and `test/recovery-corpus/clinic.arch` ("Accessible WC"),
 * `eval/fidelity-plans/wide-doorways.{faithful,laundered}.arch` ("Wet Room"),
 * `eval/goldens/core-and-shell.arch` ("Circulation Core"), `three-bed-2bath.arch` ("Master
 * Bedroom", "Main Bathroom") and `two-bed-hall.arch` ("Kitchen / Living"). In each only that
 * room's name and area figure move: the old SVG put back into the new payload reproduces the
 * old row, so `describe()`, `lint()` and `compile().diagnostics` are byte-identical.
 *
 * Six rows re-measured for a LINT change, not this rule: `W_BATH_VIA_BEDROOM` no longer names
 * an en-suite on a storey with another wet room reached without passing through a bedroom,
 * and its hint says so ("… add a second bathroom or WC on the same storey that is reached
 * without passing through a bedroom."). In every row the SVG, `describe()` and
 * `compile().diagnostics` are byte-identical and no other diagnostic moves:
 *   - `examples/hillside-villa.arch`: `lint()` loses that one diagnostic (the master ensuite,
 *     span 2564); put back at its old index in the new payload it reproduces the old row.
 *   - `eval/fidelity-plans/min-bedroom-flat.{faithful,laundered}.arch`,
 *     `over-programmed-flat.laundered.arch` and `wide-doorways.{faithful,laundered}.arch`:
 *     each plan's only wet room is behind a bedroom, so the warning stays; only its `hints[0]`
 *     sentence moves. The old sentence put back into the new payload reproduces the old row.
 *
 * Twenty-one rows re-measured for a deliberate diagnostic-TEXT change, not this rule (case (3)
 * in `./byte-identity-baseline.ts`'s header; `test/lint-fix-texts.test.ts`). In every row the
 * SVG, `describe()` and `compile().diagnostics` are byte-identical, and hashing the new payload
 * with the OLD `lint()` reproduces the old row:
 *   - `W_ROOM_NO_FIXTURE`'s hint no longer suggests importing the unshipped `lib/fixtures.arch`
 *     and gives a pasteable built-in statement: `test/fixtures/diff-{a,b}.arch`,
 *     `eval/goldens/core-and-shell.arch`, and `eval/fidelity-plans/capped-wet-room.laundered`,
 *     `min-bedroom-flat.{faithful,laundered}`, `over-programmed-flat.laundered`,
 *     `two-bed-min-area.{faithful,laundered}` and `wide-doorways.{faithful,laundered}`.
 *   - `W_FIXTURE_BACK_TO_ROOM`, where the size's aspect rules out every walled edge, now says to
 *     swap the size (with the `rotate` that follows): `eval/goldens/l-shaped-flat`,
 *     `reception-suite`, `sized-office-mix`, `three-bed-2bath`, `two-bath-flat`, `two-bed-hall`.
 *   - `W_FURNITURE_WALL_COLLISION` names the wall it crosses and how deep:
 *     `eval/faults/furniture-through-wall.arch`.
 *   - `arch repair` -> `archlang repair` in the `W_SWING_OBSTRUCTED`/`W_DOORWAY_BLOCKED` hints:
 *     `eval/faults/blocked-doorway.arch`, `eval/faults/combined.arch` (and `capped-wet-room`).
 *   - `W_PATH_TOO_NARROW` names the en-suite doors and withdraws the duplicate Master Suite ->
 *     Ensuite route: `examples/hillside-villa.arch` (the same row as
 *     `./while-byte-identity-baseline.ts`).
 * Ten of those rows re-measured a second time, after the red team's review, again `lint()` text
 * only (the previous `lint()` put back reproduces each previous row): `hillside-villa` (the
 * named en-suite door is now the one on the widest door path); `core-and-shell` and
 * `two-bed-min-area.{faithful,laundered}` (the `W_ROOM_NO_FIXTURE` statement is now placed
 * clear of doors, swings and furniture, so its anchor moved); and the six back-to-room goldens
 * (`W_FIXTURE_BACK_TO_ROOM`'s size hint no longer adds "or, placed `in <room> anchor`" to a
 * piece placed `at`, and asks no `rotate` of an anchored one). `hillside-villa` re-measured a
 * third time when every named door became re-measured before it is quoted: the same three
 * doors, hint wording only; the previous `lint()` put back reproduces the previous row.
 *
 * Two rows ADDED, not re-measured: `test/fixtures/star30.arch` and `test/fixtures/chain30.arch`,
 * new fixtures pinning `W_PATH_TOO_NARROW`'s re-measure count; first measured with the same
 * digest body on the tree that adds them (the same rows as `./while-byte-identity-baseline.ts`).
 * `test/fixtures/off-path-bypass.arch` likewise (the doorway-band bypass repro).
 * `test/fixtures/lock-before.arch`, `lock-partition-moved.arch` and `lock-window-moved.arch`
 * likewise (preview-and-remodel B1, the `impact --lock` acceptance pair; `test/lock.test.ts`).
 * `examples/remodel.arch` likewise (preview-and-remodel B3b, the wall-status drawing example;
 * `test/wall-status-drawing.test.ts`).
 * `examples/turning-stair.arch` likewise (issue #362, S2: the block stair's example).
 * `examples/knob-flat.arch` likewise (public-surfaces P4: the playground's knobs example).
 * `examples/courtyard-family.arch` likewise (product-roadmap RM8.5: the vocabulary showcase).
 * `test/fixtures/storeys-eaves-overflow.arch` likewise (PS2.77, the multi-storey eaves overflow;
 * the same digest on `e432c24a`'s `src/`).
 *
 * Twenty-two rows re-measured for the thickness call-out station, the drawing only: every
 * corpus plan that draws a `dims auto all`/`walls` call-out (the sixteen examples,
 * `test/fixtures/axes-grid` and `schedule-sheet`, the `test/recovery-corpus/` copies of
 * `clinic`, `materials` and `two-storey`, and `eval/goldens/dims-auto-cottage`). Hashing the
 * new payload with the OLD SVG put back reproduces each old row. Each moved call-out in
 * `./byte-identity-baseline.ts`, "thickness call-outs keep off doorways and fixtures".
 *
 * EVERY row re-measured once for net internal area (owner decision 2): `describe()` gains
 * `net_area_m2` / `totals.net_floor_area_m2`; SVG and lint unchanged except room schedules.
 * A hybrid run of this file, unedited, with `describe()` from the pre-change tree (`1eb1bf9`)
 * and `compile()`/`lint()` from the new one reproduces every old row except the plans that
 * set `schedule rooms`: the twelve examples (`aquarium`, `bungalow`, `clinic`,
 * `courtyard-house`, `furnished-flat`, `garden-house`, `hillside-villa`, `library`,
 * `materials`, `museum-wings`, `sheet-notes`, `transit-hall`),
 * `test/fixtures/schedule-sheet.arch` and `zones-wings.arch`, and the `test/recovery-corpus/`
 * copies of `clinic` and `materials`, whose SVG gains the
 * ROOM SCHEDULE's NET AREA column; their `compile().diagnostics` is byte-identical, and with
 * `compile()` too from the old tree they reproduce as well. The account is in
 * `./byte-identity-baseline.ts`, "EVERY row re-measured, once". The same schedule rows,
 * and only they, were re-measured once more when the AREA column took its owner-given label
 * `AREA (CENTRELINE, m²)`; no other row moved.
 *
 * Re-measured once more when net area became the room less every wall band on it (ADR 0027):
 * the rows of `aquarium`, `hexagon-pavilion`, `hillside-villa`, `materials`, `tiny-house` and
 * `townhouse` (and the `test/recovery-corpus/` copy of `materials`), whose `describe()`
 * moves in its net figures only. Field by field in `./byte-identity-baseline.ts`, "Six
 * plans re-measured again".
 *
 * Five rows re-measured when two lint messages stopped quoting element ids (a consumer may show
 * `message` to someone who never sees the source; the id stays in the hint), `lint()` `message`
 * text only. Hashing the new payload with the previous `lint()` reproduces each previous row:
 *   - `W_PATH_TOO_NARROW` names a bottleneck door by the rooms it joins:
 *     `examples/hillside-villa.arch` (field by field in `./byte-identity-baseline.ts`, "names a
 *     door by its rooms"), `test/fixtures/chain30.arch`, `star30.arch` and
 *     `off-path-bypass.arch` (the same rows as `./while-byte-identity-baseline.ts`;
 *     `off-path-bypass` also moves in the collision below, `penetrates exterior wall "w_s" at
 *     y 2000` → `penetrates the exterior wall at y 2000`).
 *   - `W_FURNITURE_WALL_COLLISION` names the wall by its kind and line:
 *     `eval/faults/furniture-through-wall.arch`, `penetrates partition wall "partition_2" at
 *     x 4000` → `penetrates the partition wall at x 4000`.
 *
 * Three rows re-measured when a connector on a wall began to join the space off each face of
 * that wall, with an additive `straddles` (backlog C.4, plan-soundness PS0.1; field by field
 * in `./byte-identity-baseline.ts`, "read off the host wall's faces"). Hashing the new
 * `compile()` with the previous `describe()` and `lint()` reproduces each previous row: every
 * storey's SVG and `compile().diagnostics` are byte-identical.
 *   - `examples/hillside-villa.arch`: `describe()` gains `straddles` on `o_entry_dining` only.
 *   - `eval/goldens/strip-attach-clean.arch`: `d_bath` (800 mm at y 3750 on `w_bath`, which
 *     starts at y 3500) runs 150 mm past its host's end across the `w_mid` T, so `doors[4]`
 *     and `access.edges[4]` gain `straddles: ["r_live", "r_bed2", "r_hall", "r_bath"]`.
 *     `between` and `lint()` unchanged.
 *   - `test/fixtures/schedule-sheet.arch`: `door on shell at 20%` is centred on the T where
 *     `part` meets the shell, (4000, 0). It used to join `living` and `bath` and the plan had no
 *     entrance. It is now `between ["exterior", "living"]` (each room covers 400 mm of the inner
 *     face's clear span, so room order breaks the tie), `exterior: true`, `straddles ["living",
 *     "bath"]`; `access` gains the entrance, both rooms' depths and bottlenecks, `circulation`
 *     is measured (it was `null`) and the caption names the entrance. `lint()` withdraws
 *     `W_NO_ENTRANCE`, its only diagnostic, and gains nothing.
 *     Two surfaces no digest here pins move with it, on this row and on
 *     `test/plans/plan-soundness/repro/door-on-tee.arch` (no row): Plan JSON (`compile -f json`),
 *     whose edge for that door goes from `living`→`bath`, `interior` to `exterior`→`living`,
 *     `front`; and `lint()` under `accessibility-advisory`, which gains `W_PATH_TOO_NARROW` twice
 *     (one walk per room, 840 and 740 mm clear against the 900 mm minimum) now that a route exists.
 *   - 2026-10-18, plan-soundness PS2.5–PS2.7 (three circulation-and-privacy lint rules
 *     appended): `examples/two-bed`, `examples/garden-house`, `test/fixtures/axes-grid` and
 *     `chain30` as in `./while-byte-identity-baseline.ts`; and four eval plans, `lint()` only, each
 *     reproduced by hashing with `lint()` minus the three new codes:
 *     `eval/goldens/reception-suite` (`W_WET_ROOM_DOOR`: the WC door opens into "Kitchenette"),
 *     `relational-studio` (`W_WET_ROOM_DOOR`: the bathroom door opens into "Kitchen"),
 *     `strip-attach-clean` (`W_ROOM_VIA_PRIVATE`: "Bedroom 2" is reached only through
 *     "Bathroom", depth 3) and `eval/fidelity-plans/four-bed-cap.laundered` (three
 *     `W_ROOM_VIA_PRIVATE`: bedrooms 2 and 3 only through bedroom 1, bedroom 4 through 1 then 3).
 *     After the rules' review, `two-bed` and the three goldens moved again on their hint wording
 *     alone (see `./byte-identity-baseline.ts`): the first commit's `lint()` reproduces each row.
 *
 * Fifteen rows re-measured on 2026-10-18 for the opening rules (plan-soundness PS2.1–PS2.3),
 * each with a held swap-back proof:
 *   - SOURCE fixed, `lint()` unchanged (field by field in `./byte-identity-baseline.ts`, "Six
 *     examples fixed for the opening rules"): `examples/` courtyard-house, furnished-flat,
 *     hillside-villa, library, terrace-row, two-storey, and `test/fixtures/axes-grid.arch`
 *     (`door on shell at 20%` → `25%`: the door ran x 3950–4850 across the partition at x 4000;
 *     the right room's walk 2800 → 1700) and `schedule-sheet.arch` (`20%` → `17%`: the door was
 *     centred on the T; it loses `straddles`, two walks move, 3000 → 2600 and 2800 → 3300).
 *     The new `lint()` with the previous SVG, `describe()` and `compile().diagnostics`
 *     reproduces each previous row.
 *   - SOURCE unchanged, `lint()` gains the new codes (true positives, left as written):
 *     `test/recovery-corpus/` terrace-row and two-storey (frozen copies, never edited), and
 *     `eval/goldens/` against-wall-bath, anchor-furniture, strip-attach-clean, three-bed-2bath
 *     and `eval/fidelity-plans/two-bed-min-area.faithful.arch` (holdout, never edited). The new
 *     SVG, `describe()` and `compile().diagnostics` with the previous `lint()` reproduce each
 *     previous row.
 *
 * Five of them re-measured again in the opening rules' review round, against `bc5c55f`, each
 * with a held swap-back proof: `examples/terrace-row.arch` (`win_bath` moved, the drawing only,
 * see `./byte-identity-baseline.ts`), and four whose `lint()` alone moved. The move hints now say
 * what the move was measured to open into ("still opens between …"), which rewords the hints
 * of `test/recovery-corpus/terrace-row.arch`, `eval/goldens/against-wall-bath.arch` and
 * `anchor-furniture.arch`; and `strip-attach-clean.arch` loses its `W_CONNECTOR_AMBIGUOUS`
 * (each straddled sliver is 100 mm, 50 mm net of the partition's body, under the 100 mm a
 * jamb's nib needs), keeping its `W_OPENING_AT_JUNCTION`.
 *
 * The rows moved by both plan-soundness branches are re-measured on their merge, as recorded
 * in `./byte-identity-baseline.ts` (the last paragraph of its header).
 * Thirty-two rows re-measured on 2026-10-18 (plan-soundness PS2.8 + PS2.9), with this test's own
 * digest body: the eleven of `./while-byte-identity-baseline.ts` (same reason), plus rows that
 * move on `lint()` alone. Hashing the new SVG, `describe()` and `compile().diagnostics` with the
 * previous `lint()` reproduces every previous row of those, measured with each payload separately.
 *   - `test/recovery-corpus/terrace-row.arch`, `two-storey.arch` (frozen copies, never edited):
 *     `W_ROOM_MISSING_DEFINING` — four "Living" rooms tagged dining with no table; a kitchen with
 *     a sink and no hob, a bath with a WC and basin and no bathtub or shower.
 *   - `eval/goldens/*` (never edited; holdout): `against-wall-bath`, `attach-openings`,
 *     `compact-studio` (kitchen without a hob), `core-and-shell`, `l-shaped-flat`,
 *     `relational-studio`, `sized-bedrooms`, `sized-kitchen-flat` (living room or kitchen with no
 *     window), `office`, `reception-suite`, `sized-office-mix` (both); `core-and-shell` also
 *     `W_ROOM_NO_FIXTURE`'s hint.
 *   - `eval/fidelity-plans/*` (eight rows): `W_ROOM_NO_FIXTURE`'s hint only.
 * Six rows re-measured on 2026-10-19 (plan-soundness PS2.4), with this test's own digest body:
 * the six of `./while-byte-identity-baseline.ts`, for the same reasons (the space-enclosure
 * rules move `lint()` only; three examples' sources fixed). No eval golden, fidelity plan or
 * recovery copy raises the three new codes.
 * `examples/hillside-villa.arch` re-measured for plan-soundness PS0.12, with this test's own
 * digest body, as `./while-byte-identity-baseline.ts` records (the bay window's `describe()`
 * `room`; the previous `describe()` put back reproduces the previous row).
 * Nineteen rows re-measured for plan-soundness PS0.10 (`describe().access` names the main
 * entrance; `describe()` only, the previous `describe()` put back reproduces each previous row):
 * the fifteen examples `./while-byte-identity-baseline.ts` lists, plus
 * `eval/goldens/scripting-units.arch` and `test/recovery-corpus/materials.arch`, `parametric.arch`
 * and `terrace-row.arch` (frozen copies, never edited), each a storey with more than one
 * entrance whose fact is refused (`tie`, `kind-conflict`): `access.mainEntrance` appended.
 * Fifteen re-measured again in the PS0.10 review round (width no longer decides; `kind-conflict`
 * is gone), `describe()` only, the first measurement's `describe()` put back reproducing each.
 * Eight again in review round 2 (the seven examples `./while-byte-identity-baseline.ts` names, and
 * `test/recovery-corpus/terrace-row.arch`), `describe()` only, the same way.
 *
 * 2026-10-20, plan-soundness PS2.17 (the kitchen row requires a worktop): the eleven examples
 * that gained one, as `./while-byte-identity-baseline.ts` says; and, `lint()` only, rows whose
 * SOURCE did not change (`test/recovery-corpus/terrace-row.arch` and `two-storey.arch`,
 * `eval/goldens/core-and-shell.arch`, seven `eval/fidelity-plans`): they gain the worktop
 * finding or a `W_ROOM_NO_FIXTURE` hint that quotes the worktop, and the new SVG, `describe()`
 * and `compile().diagnostics` with the PREVIOUS `lint()` reproduce each previous row.
 * Review round 1 (same card): the hint's placement search tries the worktop's 400 mm module
 * too, as `finish` does, so `core-and-shell` and five `eval/fidelity-plans` quote paste-able
 * statements again (sink, stove and worktop) where the first commit's hint said "make room
 * first"; `lint()` only, and the first commit's `lint()` put back reproduces each of its rows.
 * The same size fallback reaches every defining piece with more than one size: a bed's hint
 * now tries 1500 then 900 mm (`test/plans/plan-soundness/repro/family-apartment.arch`'s "no
 * bed" quotes `bed … size 900x2000`; not a row here). Review round 2: a hint's set is linted
 * with its pieces standing and is not quoted if it would raise any other finding, and a corner
 * worktop the resolver would not turn quotes its `rotate`; `two-bed-min-area.laundered`'s kitchen
 * hint now says its placement would raise another finding (pasted, its pieces opened the
 * bathroom straight onto the kitchen, `W_WET_ROOM_DOOR`); `lint()` only, round 1's `lint()` put
 * back reproduces its row (e621f33b…).
 *
 * 2026-10-20, plan-soundness PS2.18 (dwelling-reading rules decline on a non-residential plan):
 * `eval/goldens/core-and-shell.arch`, `office.arch`, `reception-suite.arch` and
 * `sized-office-mix.arch` read as offices, so `W_HABITABLE_NO_WINDOW` no longer asks their
 * kitchenette for a window. `lint()` only: the new SVG, `describe()` and `compile().diagnostics`
 * with the PREVIOUS `lint()` reproduce each previous row (ddcdc0c9…, f4725500…, 2d52aba1…,
 * 019a62d8…).
 *
 * 2026-10-26, plan-soundness PS2.11e/PS2.34/PS2.15 (six stair-safety lint rules): four examples
 * fixed for a real stair defect (`garden-house`, `hillside-villa`, `library`, `two-storey`; the
 * account is in `./byte-identity-baseline.ts`, "Four examples fixed: stair safety"), whose SVG,
 * `describe()` and `lint()` move; and `test/fixtures/zones-levels.arch` (no floor beyond its stair)
 * and `test/recovery-corpus/two-storey.arch` (the old example's head void and short run), which
 * only gain the new warnings: the new SVG, `describe()` and `compile().diagnostics` with `lint()`
 * stripped of the six new codes reproduce their previous rows (0d1a1bf3…, 309aae8f…).
 */
// Re-measured 2026-10-23 (PS3.7): aquarium, corner-cafe, furnished-flat, gallery-l, hillside-villa, materials, museum, themed: chairs turned to the table they sit at, a real
// defect `W_SEAT_FACING_AWAY` found (ADR 0029 §6); the cause and the proof that nothing else
// moved are in `test/byte-identity-baseline.ts`'s header.
// The two `test/recovery-corpus/` rows are copies of `materials` and `themed`: the same chairs,
// left unedited because the recovery metric reads those copies as frozen inputs. Re-measured
// once more for PS3.7's red team round 1: the seat hint was reworded (`On "<chair>", add
// `facing <id>``, or name an id-less desk first); the message, code and span are unchanged.
// Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (seven fixed examples, townhouse redrawn, eval/goldens/l-shaped-flat gains the warning); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header. l-shaped-flat's row again in PR #245's red-team rounds 1 and 2: only its warning's hint moved (it now names room `r_bath`, an authored id, and keeps "the basin" for the piece, whose id is assigned); the message is unchanged.
// Re-measured 2026-10-25 (PS2.11a/b): the twelve examples fixed for WC side clearance and tall units over windows; ten eval goldens, test/fixtures/schedule-sheet and three recovery-corpus plans gain a warning and are not edited; why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-25 (PS2.11c, PS2.11d): hillside-villa, relational and tiny-house fixed; eval/goldens/against-wall-bath gains `W_FOOTPRINT_TRANSPOSED` (holdout, not edited); why, and the swap-back proof, in `test/byte-identity-baseline.ts`s header.
// Re-measured 2026-10-26 (PS2.50): hillside-villa and tiny-house each lose one `W_FIXTURE_BACK_TO_ROOM` (a piece side-on or end-on to a wall); nothing else moved, see `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PS2.11e, PS2.46, PS2.54): the twenty examples fixed for a hob under a window, a hob beside a fridge, a hinged leaf over 1219 mm (now `door double` pairs) and a doorway approach read from the wall's face; why, in `test/byte-identity-baseline.ts`'s header. Not edited, gaining a warning (or a hint): test/fixtures/off-path-bypass (its cabinet 250 mm off d_d's face: `W_DOORWAY_BLOCKED`); the recovery-corpus copies of studio (`W_HOB_FRIDGE_GAP`, 150 mm) and themed (its bed 250 mm off the bedroom door's face); the holdout goldens compact-studio (a sink 250 mm off the kitchenette opening's face), core-and-shell (one 1500 mm leaf), dims-auto-cottage and galley-kitchen (a WC and a basin 250 mm off a door's face), sized-kitchen-flat, sized-wet-room and three-bed-2bath (a hob 100, 100 and 150 mm from the fridge), and against-wall-bath and attach-openings (the stove hint's anchored statement would now stand under a window, so it is no longer quoted); and eval/faults blocked-doorway and combined (the chest's gap now from the face: 100 → 0 mm). `lint()` and these hints only, per a sweep of every `.arch` against `8c2d6150` (the as-built note's table).
// Re-measured 2026-10-26 (PR #283 red-team round 1): the examples edited by its rulings (relational, hillside-villa, tiny-house, garden-house, terrace-row, and the widened `double` pairs of gallery-l, classroom-block and aquarium) and the summary of every example writing a `double` door (a person passes one leaf, so `describe()`'s clear width halves); why, in `test/byte-identity-baseline.ts`'s header Not edited, `lint()` only (the cited 305 mm hob figure): the recovery-corpus copies of studio (its message) and terrace-row (four hobs 300 mm from their fridges), and the holdout goldens sized-kitchen-flat, sized-wet-room and three-bed-2bath (their message).
// Re-measured 2026-10-26 (merging main@e432c24a, PR #280, into PR #283): garden-house, hillside-villa and library carry both PRs' example edits (the stair fixes and this PR's), each row the measurement with this suite's body; two-storey (and its recovery-corpus copy) is `main`'s row, unedited by this PR; why, in `test/byte-identity-baseline.ts`'s header.
// Re-measured 2026-10-26 (PR #283 red-team round 2): eval/goldens/core-and-shell, `lint()` only: `W_LEAF_TOO_WIDE`'s hint now quotes widths rounded down to the plan grid.
// Re-measured 2026-10-27 (PS2.74): museum and practice-office, each accessible-WC pan moved into the 400–500 mm band by one line; why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header. Not edited, gaining `W_ACCESSIBLE_WC_SIDE_WALL` (`lint()` only): test/recovery-corpus/clinic, the frozen copy of the clinic before PR #305 (its pan 900 mm from the nearer side wall); with the rule off its previous row (8321ab6d…) reproduces.
// Re-measured 2026-11-01 (H4, #362): `test/recovery-corpus/two-storey.arch` only; the `W_STAIR_TOO_STEEP` hint no longer says "turn the climb into two flights with a landing". Old vs new `lint()` and `compile().diagnostics` differ in that one `hints[0]` string (no span, code, severity or count); the SVG and `describe()` do not read it. The old tree reproduces the old row.
// Re-measured 2026-11-01 (S2, #362, D24): the same row and the same one `hints[0]` string; the hint offers a block stair again, now that a landing replaces one going. Field by field against the old tree, nothing else moved.
const BASELINE: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"], // net room stamps and basis note (was 5f69fe78)
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229); re-measured for PS2.4, see header; PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header. RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); PS2.11e, see header; CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill); SR.15 (was cca7c3df); added with the example, re-measured for net area, see header; PS2.11e, see header
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); added with the example, re-measured for net area, see header; #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); re-measured for PS2.4, see header; PS2.11e, see header; CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
  // Re-measured 2026-10-20 (PS2.19), `describe()` only: "Utility" reads `utility` (`byte-identity-baseline.ts`).
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); PS2.11e, see header; CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1); PS2.10 dims fixed (byte-identity-baseline.ts); PS2.11e, see header
  // Re-measured because the EXAMPLE changed (backlog D.1, its doubled chairs removed), and again
  // for the legend's ground swatches (backlog D.3, level 1's SVG only): the same row, with the
  // same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); PS2.11e, see header; CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  // Re-measured for the facade-probe fix (level 2's `dims auto` chains only), and again because
  // the EXAMPLE changed (backlog D.2, its piano turned and moved): the same row, with the same
  // digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); re-measured, see header; PS2.11e, see header; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"], // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf); new example (P4, the knobs example), see header; CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); PS2.11e, see header; CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); SR.15 (was acbc3325); PS2.11e, see header; CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e); PS2.11e, see header
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c); PS2.11e, see header; PS2.74 source edit, see header. RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); SR.15 (was f655cd0d); added with the example, re-measured for net area, see header; PS2.11e, see header; PS2.74 source edit, see header; CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); re-measured for PS2.4, see header; PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e, see header; `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added)
  // ADDED with the new example (the issued-sheet statements), then re-measured once when the
  // thickness call-out change met it (drawing only): the same row, with the same digest body,
  // as `./while-byte-identity-baseline.ts`, whose header has both.
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); new example (B3b), see header; `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); PS2.11e, see header; CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b); PS2.11e, see header
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); PS2.11e, see header; CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); PS2.11e, see header; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3); PS2.11e, see header
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see header; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  // Re-measured 2026-10-18 (PS0.7, the label classifier emits living; `describe()` only): the
  // same row, with the same digest body, as `./while-byte-identity-baseline.ts`, whose header has the reasons.
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); PS3.6 source rewrite, see ./byte-identity-baseline.ts; PS2.11e, see header; `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"], // net room stamps and basis note (was 32dad3e2)
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"], // net room stamps and basis note (was ce81264e); new fixture, see header; #367, see test/byte-identity-baseline.ts
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007). net room stamps and basis note (was 9f4ad453)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"], // RM9.299: fridge redrawn (was 25edd3ce). Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0); SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see ./byte-identity-baseline.ts
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"], // net room stamps and basis note (was 33a377ed); re-measured for PS2.4, see header
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"], // net room stamps and basis note (was 1d4aaeba)
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"], // net room stamps and basis note (was e5bebcb2)
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"], // net room stamps and basis note (was e52a2d0d)
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"], // net room stamps and basis note (was 23d883d8); new fixture (B1), see header
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"], // net room stamps and basis note (was 8a18c466); new fixture (B1), see header
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"], // net room stamps and basis note (was 5178ac32); new fixture (B1), see header
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f). net room stamps and basis note (was 3c4ca1f8); new fixture, see header; PS2.11e, see header; AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"], // net room stamps and basis note (was 9ab39419); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c); re-measured, see header; PS2.29: message text only, same code, same span
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"], // net room stamps and basis note (was 13122e9c); SR.15 (was 5104211c); new fixture, see header; #367, see test/byte-identity-baseline.ts
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b). RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); new fixture (PS2.77), see header; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  // was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"], // re-measured for PS2.4, see header; RM9.2, see ./byte-identity-baseline.ts
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"], // net room stamps and basis note (was 392675a2); re-measured for PS2.4, see header
  ["test/recovery-corpus/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["test/recovery-corpus/clinic.arch", "ec668c04ae35258788c0374c32ffe3378cf2688a2d819815c79b5705e0df695e"], // single rounding of room stamps (was ec668c04); net room stamps and basis note (was 1b10115f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was db090e0b); SR.15 (was 46e1dfe1); PS2.74: the frozen clinic gains W_ACCESSIBLE_WC_SIDE_WALL, see header. RM9.45 round 4: half-up net rounding (was cb8a5f59)
  ["test/recovery-corpus/materials.arch", "ab47e6b06764b66476b422fb2220c317e21e677df9917bfacfae8274c6f59b39"], // net room stamps and basis note (was cd44f311); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dd084498); RM9.424: the corner of two walls is mitred (was a87f36ff); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 7faad0c0)
  ["test/recovery-corpus/parametric.arch", "d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf"], // net room stamps and basis note (was 90631722)
  ["test/recovery-corpus/studio.arch", "5e572408630ff6ae2211ebb78f164d8f5aada472a62db50c67490558412e5547"], // RM9.551: lint hints name a change that was tried (was 28b186d2). RM9.438: lint gains W_FURN_CLEARANCE (was 1c832c85). RM9.299: fridge redrawn (was f33d2325). net room stamps and basis note (was 717178d9); PS2.11e, see header; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was cf29579b)
  ["test/recovery-corpus/terrace-row.arch", "673d162a4313452a0327235e5da48b78cf77f26c2523b07becb10d607b79c7d1"], // RM1.5b: a printed negative half rounds away from zero (was 02ae5307). RM9.299: fridge redrawn (was e675c101). Net stamp precision (was 144ca41c). single rounding of room stamps (was e675c101); net room stamps and basis note (was a6d9d6ac); RM9.6 CV08 (was 776d912f): lint() gains W_SEAT_FACING_WALL x4 (this copy keeps the sofa the example turned); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 2ba32fb8)
  // Re-measured 2026-10-18 (PS0.7): a copy of `examples/themed.arch`, the same cause and value.
  ["test/recovery-corpus/themed.arch", "4e6e014353cf19e2868d42f7854fbdc127632d532245656cf77117941b91711e"], // RM1.5b: a printed negative half rounds away from zero; RM9.551: lint hints name a change that was tried (was 15fd06ad). net room stamps and basis note (was 03129395); PS2.11e, see header
  ["test/recovery-corpus/two-storey.arch", "dbf62d32ee3a013a0c423a332e671cf3affb090a6c87c29b4734f064781cb36f"], // RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 64704cb6). RM9.438: the suggested shower stands clear of the basin (was 367887b6). net room stamps and basis note (was 8065e049); re-measured for S2 (#362): `W_STAIR_TOO_STEEP`'s hint reworded, nothing else; was 2102a710477b9a23e3eb5a99256840119629b128297515d9603ec459c800ff99; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ea270416); CV-F1 (was 98124d8d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // CV11 (was d92fb8bf and 3809f585): W_HOB_NO_LANDING registered. The note sits above these two rows so each
  // stays a bare table row, the one form the secret scan admits for a plan named access* (`.gitleaks.toml`).
  ["eval/goldens/accessible-bath.arch", "c452bc67828c096a39d7bb8402e03f6e464936c9b8eb5eb696fcc860fad284c4"], // net room stamps and basis note (was 8c08093c)
  ["eval/goldens/accessible-flat.arch", "85b88928c6ef7c3f1ae2cdd974f7854f6d824b48b16bef438cde3cc862b1bf6d"], // RM1.5b: a printed negative half rounds away from zero (was 90fe151e). net room stamps and basis note (was 569cf7c8)
  ["eval/goldens/against-wall-bath.arch", "0beb00aa8d53097b094015641cf405ffc51906c0d8e73ffed9ca0d0d53cdb591"], // net room stamps and basis note (was fcc465ad); PS2.11e, see header
  ["eval/goldens/anchor-furniture.arch", "862dfa7d543af28ec851022ebc58e4ccbc6051850d99435d5ddbb4b407b23b8a"], // RM1.5b: a printed negative half rounds away from zero (was d0cdcc64). Net stamp precision (was 1e39bd2b). single rounding of room stamps (was d0cdcc64); net room stamps and basis note (was 3c33e40f); RM9.6 CV13 (was 9be77fd0): W_TABLE_NO_SEAT reports its table (a table in a home's day room with nothing to sit on); with the rule taken out the old digest returns
  ["eval/goldens/attach-openings.arch", "617ce2770236f6bb3cb5f7c17985c8fa7e7491266392a2f407fddd466f7d3864"], // net room stamps and basis note (was 658dd5a6); PS2.11e, see header
  ["eval/goldens/bungalow.arch", "2dd3b1c94834fe56f913b8d569de45d9c535352989f0be2b1d2ec5c0c7542916"], // net room stamps and basis note (was 6b6a7e99); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was 4271ab6f); RM1.4: the W_GRID_SNAPPED span points at the written value (was a85eb29f); steps 465 -> 593, +128 = two DIAGNOSTIC_STEPS; CV11 (was 8c685c18): W_HOB_NO_LANDING registered
  ["eval/goldens/compact-studio.arch", "5d7e60b1763fd345f349cd2686414b4c6caa3ae553932d066735e48a6e642767"], // RM9.551: lint hints name a change that was tried (was a7ccfca0). single rounding of room stamps (was 3724a180); net room stamps and basis note (was 478f5aab); PS2.11e, see header; CV-F1 (was 36b588ea): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was ff0a845b)
  ["eval/goldens/core-and-shell.arch", "1d99d6d026eaeb2d2397681bde0f781eb450267ab0793411268b5db6f63855f7"], // RM9.551: lint hints name a change that was tried (was c8a9da40). net room stamps and basis note (was 03c83efb); SR.15 (was d9b566a0); PS2.11e, see header; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x2) (was b84aa455); RM1.4: the W_GRID_SNAPPED span points at the written value (was e036e8fc); steps 284 -> 412, +128 = two DIAGNOSTIC_STEPS; CV-F1 (was 5a5529c3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/dims-auto-cottage.arch", "aa24306ab0568a7cc4f90ea56556c6b7daaad4ebefd96bca00d9f25fd7334847"], // RM9.551: lint hints name a change that was tried (was fc95c51a). net room stamps and basis note (was 5e37da59); PS2.11e, see header; CV11 (was a26077dd): W_HOB_NO_LANDING registered
  ["eval/goldens/galley-kitchen.arch", "7a9bb352745980a0a51740e05028102dc6719cd9fa38f684702b4df73e35b558"], // RM9.551: lint hints name a change that was tried (was dd437cf1). RM9.299: fridge redrawn (was 312847c1). Net stamp precision (was c781142d). single rounding of room stamps (was 312847c1); net room stamps and basis note (was adf155f3); PS2.11e, see header; CV11 (was 34aeb256): W_HOB_NO_LANDING registered
  ["eval/goldens/l-shaped-flat.arch", "a7b3ecdc3e464a43f00a52bd3e0247e0ed6889e121f3a20e98ce18225daca46e"], // net room stamps and basis note (was f0b3fd0f); #367, see test/byte-identity-baseline.ts; CV11 (was 432dd9f0): W_HOB_NO_LANDING registered
  // Re-measured 2026-10-20 for PS2.19 (`describe()` only: "Open Office" reads `office`) and again for
  // PS2.18 (`lint()` only: the kitchenette's daylight warning declines); see header.
  ["eval/goldens/office.arch", "f394aabe8b4a39dc550664503f87cb696134bb27f429996408675bfbdb922a70"], // net room stamps and basis note (was e7c677f4); CV-F1 (was 1a973564): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/open-plan-loft.arch", "0f64c0a0516dd18e74f7444d7001d963219213b7d53414b56bf7ffa8d6764fa6"], // net room stamps and basis note (was 8884aa13); CV11 (was 63b2581c): W_HOB_NO_LANDING registered
  ["eval/goldens/reception-suite.arch", "6f0bea0ee8fa5a9fc77bba7c1784f4c80112dc408632e9d91f9bc7c329b1bd1c"], // net room stamps and basis note (was 08e6ae57); #367, see test/byte-identity-baseline.ts; RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 439 -> 503, +64 = one DIAGNOSTIC_STEPS) (was 01663fc8); CV-F1 (was 9def9ad2): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/relational-studio.arch", "77457febe1ff4821f7899bcbe084b1375699367e66acdb1fea53ff31123dc64a"], // Net stamp precision (was 2b373eee). single rounding of room stamps (was 77457feb); net room stamps and basis note (was 2533aaeb); CV11 (was e4eec5ae): W_HOB_NO_LANDING registered
  ["eval/goldens/scripting-units.arch", "9d273c352fca9afad0b8187f8f09899c7cd36451199bbd2be27f94ba01ba7f0e"], // net room stamps and basis note (was d60c4a28)
  ["eval/goldens/sized-bedrooms.arch", "0d6cb81a6a118b56fdffcad61ecfe06a24a6a8fd8250bf4ff47d528762db1359"], // Net stamp precision (was 3ac49247). single rounding of room stamps (was 0d6cb81a); net room stamps and basis note (was 2760820b)
  ["eval/goldens/sized-kitchen-flat.arch", "eaac3d542d4a09e260e24024b40bbfd1cfce631647360e2261c698ec300f110d"], // RM9.299: fridge redrawn (was b9aec50d). Net stamp precision (was 9a3a5caa). single rounding of room stamps (was b9aec50d); net room stamps and basis note (was 2511975d); PS2.11e, see header; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 701f4a73)
  ["eval/goldens/sized-office-mix.arch", "387742a2399f2bd52a51874546e89ad08d23a2013eb65efc277feb0c03c88503"], // RM9.299: fridge redrawn (was 23e512a1). net room stamps and basis note (was 91dc14b9); RM1.4: snapping is now reported (eval golden, not edited: W_GRID_SNAPPED x1; steps 325 -> 389, +64 = one DIAGNOSTIC_STEPS) (was d129cf5e); CV-F1 (was 8991b392): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["eval/goldens/sized-wet-room.arch", "57e628bb6a1ffa2462e7612c0e3d9e4a1d19b7e49e4a2ba324708674283d3435"], // RM9.299: fridge redrawn (was c4a3f22b). net room stamps and basis note (was 8d6896db); PS2.11e, see header; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 6de77e3d)
  ["eval/goldens/strip-attach-clean.arch", "8c2005bcb8f883157bba82d621c2289f3bd515123406351cab46c4380e2eb003"], // net room stamps and basis note (was de82e3e6); re-measured, see header
  ["eval/goldens/strip-corridor.arch", "96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088"], // net room stamps and basis note (was 3f4df475)
  ["eval/goldens/three-bed-2bath.arch", "7f08a6b51413a3d062894cd495c67dfe3abbce412f783f269cf7ad7d0f29b9a7"], // RM1.5b: a printed negative half rounds away from zero (was 0c979d3c). RM9.299: fridge redrawn (was 627e3d8e). net room stamps and basis note (was a2bbd5ab); SR.15 (was 03d290c7); PS2.11e, see header; RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was ab24c116)
  ["eval/goldens/two-bath-flat.arch", "931439dd0c739e954ba79a5723c552119047042b4dcdd794d6a2a1e945147b91"], // Net stamp precision (was bd45306e). single rounding of room stamps (was 931439dd); net room stamps and basis note (was c0d88bc6); CV11 (was f080683e): W_HOB_NO_LANDING registered
  ["eval/goldens/two-bed-hall.arch", "cd4d436c3d42988f559f77668bb9d5d8062d569c30433d4af9352d1e6de4ea53"], // net room stamps and basis note (was 2b1b6de5); CV11 (was fdabacbc): W_HOB_NO_LANDING registered
  [
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
    "3440cb9bb4c0f1eaa0eca42eb2b49db9f0dc51d9d6cdca54ba4f48d3e9556c09", // RM1.5b: a printed negative half rounds away from zero (was b480ecc6). RM9.552: door hints offer only what fits (was 7c298139). net room stamps and basis note (was 03b236fb); PS2.29: message text and the new door-id hint of W_SWING_OBSTRUCTED, same codes, same spans
  ],
  [
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
    "7525664fdfbc475e349688370a01847126943c7d26483d31e7a1c29a9e19ded8", // Net stamp precision (was 25f8d4e2).
  ], // single rounding of room stamps (was 7525664f); net room stamps and basis note (was 6846f91e)
  [
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
    "6e8ae65bfd5460f13e0b71a9c735ca3055b193bf18ce2b8e6b6f739ac7e790ee", // net room stamps and basis note (was 5c98e61c); #367, see test/byte-identity-baseline.ts; CV-F1 (was 5ccd03f6): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
    "caf68eb87bb0adc1656ebc9fc14291568e9fe4f87385d81cbafa5d1e5526efd7", // Net stamp precision (was caf68eb8). net room stamps and basis note (was b5df0a5a); CV-F1 (was 144db7eb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns. RM9.45 round 4: half-up net rounding (was 18a797c5)
  ],
  [
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
    "c90343386ad0401fd4dc52357c14783b264e00e5ce8db0a0791c5e1c50cab3da", // net room stamps and basis note (was 08052b9b); CV-F1 (was bd25f8cb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
    "fc39790ad0866896d9ed268fbe8457374d96851b050197467ffffa494363c75d", // Net stamp precision (was f5f8e225). single rounding of room stamps (was fc39790a); net room stamps and basis note (was 5b189415); CV-F1 (was b12281ae): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
    "72254b54feb01c6d6db6a523968090e011b30647624b6912476497d1fa019726", // Net stamp precision (was eee85c23).
  ], // single rounding of room stamps (was 72254b54); net room stamps and basis note (was 5d728d9e)
  [
    "eval/fidelity-plans/wide-doorways.faithful.arch",
    "c1426b13fafdc78a243d7ab69df80af192ae687450b7ef0289ec2433e01e155e", // net room stamps and basis note (was 29e4afbf); CV-F1 (was df29e492): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "eval/fidelity-plans/wide-doorways.laundered.arch",
    "3402f681ffa3c1539560e5264060501a1b581b3aedb320b17ee02ccbe900f23c", // net room stamps and basis note (was 5299e8a6); CV-F1 (was 5e6c84fb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  ["eval/faults/blocked-doorway.arch", "a7e55e7886860c7dc5fd7138fe0cb19152346c64c9584ac895f73d330ff62e56"], // RM9.551: lint hints name a change that was tried (was b76de272). RM9.552: door hints offer only what fits (was 9b28603c). net room stamps and basis note (was 84a24569); PS2.11e, see header
  ["eval/faults/combined.arch", "54cdadde679bd4170fc5aef568ab00c204ce4e5990573dbd1df8c7d95d55b6cb"], // RM9.551: lint hints name a change that was tried (was 1ac07baa). RM9.552: door hints offer only what fits (was f6a73b0a). net room stamps and basis note (was a6b4816b); PS2.11e, see header
  ["eval/faults/furniture-through-wall.arch", "967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572"], // net room stamps and basis note (was 20190dd1)
  ["eval/faults/off-wall-door.arch", "e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce"], // net room stamps and basis note (was b213f8bb)
  ["eval/faults/off-wall-opening.arch", "f9bacff6744869c593495aeaf70bbad14fd83120ea1f6ac68b707689c0a93377"], // net room stamps and basis note (was 43fb1307)
  ["eval/faults/off-wall-window.arch", "d7d4661ff74975a2165205c68bc0d9f10d8e7ead04c17322e2674408cd84caae"], // net room stamps and basis note (was 49231dd8)
];

const ROOT = resolvePath(__dirname, "..");
// EH3.4: not corpusFiles(): the corpus plus examples/lib, each directory listed non-recursively (the byte-identity table pins this exact set).
const CORPUS_DIRS = [
  "examples",
  "examples/lib",
  "test/fixtures",
  "test/recovery-corpus",
  "eval/goldens",
  "eval/fidelity-plans",
  "eval/faults",
];

suite("byte identity — every corpus plan, every storey, with compile().diagnostics", () => {
  it("covers the whole corpus — it cannot silently shrink", () => {
    const corpus = CORPUS_DIRS.flatMap((d) =>
      readdirSync(join(ROOT, d))
        .filter((f) => f.endsWith(".arch"))
        .sort()
        .map((f) => `${d}/${f}`),
    );
    expect(BASELINE.map(([n]) => n)).toEqual(corpus);
  });

  it.each(BASELINE)(
    "digest unchanged: %s",
    (name, hash) => {
      const path = join(ROOT, name);
      expect(allStoreysDigestWithDiagnostics(API, readFileSync(path, "utf8"), { world: worldFor(dirname(path)) })).toBe(
        hash,
      );
    },
    30_000,
  );

  it("is not vacuous: the reproduction's digest is not the one it had before this rule", () => {
    // Measured on the same `main`: the plan failed with E_UNKNOWN_REF there.
    const src = plan(`  import "m.arch": s1\n  place s1() as g at (0,0)`);
    const world = makeVirtualWorld({ "m.arch": M });
    expect(allStoreysDigestWithDiagnostics(API, src, { world })).not.toBe(
      "5697a839c36ae7e89b6ef97ef927f6dd216e1ea7023a8dffe459e67209ded731",
    );
  });
});
