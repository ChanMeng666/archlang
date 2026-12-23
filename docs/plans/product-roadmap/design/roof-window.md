# Roof windows (RM9.146)

This note is in English for the contributor who asked in [issue #1608](https://github.com/ChanMeng666/archlang/issues/1608); it also covers the roof window of #405. Card RM9.146 (`../cards.md`), ruling RM-D244. Rafters, the ridge beam and trimmers stay out of ArchLang (RM-D245). A design note only: it changes no source byte. Baseline `main` `b8c5c6ff2`.

## Today

Declared roof planes exist: RM9.72's gable and mono on a rectangle, and RM9.140's proposed `edges` faces ([roof polygon pitches](roof-polygon-pitches.md)). Nothing can sit in a plane. An attic bedroom lit only by roof windows reads `W_BEDROOM_NO_WINDOW` today.

## Options

| Label | Form | Spec units |
|---|---|---|
| **A. New element** (recommended) | `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]` | +132 |
| B. Window on a roof | `window roof <id> at (x,y) … length <mm>` | +50 |
| C. Roof clause | `roof … window at (x,y) width <mm> length <mm>`, repeatable | +106 |

A is one module registered in `defs.ts`, as the hard rules ask. It has its own id, and its readers opt in, so nothing that reads `window` moves. B is cheapest in spec, but every window reader (facing, off-wall, `sill`/`head`, kinds, the schedule, the legend, daylight rules, `describe().windows`) must learn or skip a host that is not a wall. That would help daylight and surprise everything else. C puts several openings in one statement without ids of their own.

## Grammar (A)

`roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]`

- `at` is the centre in plan. On an oblique face (RM9.140's chamfer) a window has no top-left corner, so it is centred, as every opening is.
- `width` runs along the plane's level line. `length` runs up the slope, as true length in the plane, so a maker's 780 × 1180 is `width 780 length 1180`. Its plan footprint is `width × length · cos(pitch)`.
- `roof <id>` names the host. When omitted, the host is the one roof on the statement's storey whose declared exterior face contains `at`. None, several, or a roof without declared planes is `E_ROOF_WINDOW_HOST`. A footprint that is not inside one face (it crosses a ridge or hip, or leaves the outline) is `E_ROOF_WINDOW_FACE`. Sizes go through `checkDrawnSizes`. Inside a `component` it is refused, as a `roof` is (`E_ROOF_PLACEMENT`).
- The statement belongs to the roof's storey, the attic under the roof. That is the plan the issue means by "the storey below the roof".

```arch static
roof overhang 1200 ridge x pitch 26 ceiling 900
roof_window id=rw1 at (4200, 2100) width 680 length 1180
```

## Plan drawing

On the roof's storey the footprint is drawn as a thin dashed rectangle, above the cut plane like the eaves line, on `A-ROOF`. Label placement already skips that layer. One node, so `drawCost: () => 1`. `bounds()` and `measures()` are its four corners, inside the roof outline and so inside `MODEL_RANGE_MM`. A `legend` row "roof window" appears only when the plan has one and writes `legend`. There is no tag in v1. The rectangle has no hand: the pairing test of `test/glyph-chirality.test.ts` (plain against `mirror x`) holds byte for byte.

## Heights and clear height (RM9.73, RM9.74)

The window lies in the exterior plane, and ArchLang models no reveal through the lining. The clear-height facts and lines read the lining exactly as before, so a roof window moves neither. Its sill and head are the plane's height at its lower and upper edges: `z(at) ∓ (length / 2) · sin(pitch)`.

## describe()

`roof_windows[]` is present only when the plan has one, so every other plan is byte-identical. Each entry has `id`, `roof`, `at`, `width`, `length`, and `sill` and `head` (mm above the storey's finished floor) behind the same gate as a door's `head`. Named readers: the reporter's `archlang-section` draws sections from `describe --json`; the 3D package reads `resolvePlan`. v1 adds no lint rule and no row in `schedule openings`. Plan JSON's scope table gains the element, projected or listed as dropped.

## 3D (after RM9.77)

These go in the roof slab RM9.77 builds:

- a cut through the slab at the footprint;
- a frame of four members with the window frame's 40 mm face and material;
- a glass pane in the plane;
- ledger rows (`roof-window-frame-default`) and node ids `roof:<id>:frame` and `:glass`, with `extras.element` `roof_window`:
  of the roof's own kind, so that whatever hides a roof hides them.

The window is hidden with the roof behind RM-D197's toggle. There is no lining reveal, since the lining is not in 3D (RM-D197, R4). Laneway has no roof window, so its pins hold.

## Steps and range

Charge one step per window, plus the faces read to find its host at `RING_READS_PER_STEP`, before the search. Heights pass `isDrawableHeight`.

## Spec bytes

Cap and baseline as in [two-leaf sliding doors](two-leaf-sliding-door.md#spec-bytes): 29,995 of < 30,000; no open PR moves it. Every figure is the rendered spec with the edit applied.

New text (+132): a line after `opening`, reading "roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]  # in the declared roof plane over it: `length` up the slope; dashed". `test/llm-spec-drift.test.ts` requires a line starting with every element keyword. A bare line with "`length` up the slope; dashed" costs +96. Option B costs +50 and C +106.

Cuts, both in `examples/parametric.arch`, embedded verbatim, each the same fact as its header, a Scripting bullet and the code:

- **C6b** "  # A value-function (pure closure) — area in square metres." (−61). The header says "a value-function", Scripting says "`let f(a, b) = expr` — a pure value-function", and the code `let aream2(w, h) = w * h / 1000000` is labelled "m² each" where it is used.
- **C6c** "  # Per-unit names, indexed by the loop variable." (−50). The header says "an array indexed per unit", Scripting says "Arrays: `[a, b, c]`, indexed `arr[i]`", and the code reads `names[i]`.

Without both lines, and RM9.140's C6a, the plan's SVG and `describe()` are byte-identical (checked), and it has no lint findings to move.

**All three designs, in card order:** RM9.144 leaves 2 units, RM9.140 leaves 34 and this leaves 34 + 111 − 132 = 13. Measured on one render with all three texts and cuts C1, C2, C3 and C6a–c applied, the spec is 29,986 of < 30,000. On today's base alone this design has a gap of 17 (4 + 111 − 132). It would be paid by RM9.140's cuts or by the reserve C4 and C5 (−74). The owner is asked for no raise.

## Byte identity

`test/roof-window-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan that writes no `roof_window`, baseline from `main`'s `src/` with the test's own digest body. The headroom facts and overlay of `test/headroom-byte-identity.test.ts`'s plans stay byte-identical when a roof window is added to them.

## Who does what

**The contributor's PR:** the element module and its registration, the two error codes, the drawing and legend row, `describe()`, the Plan JSON scope row, the language reference, the generated files and the tests below. The 3D part comes after RM9.77.

**We keep:** the spec text and cuts in a maintainer PR first, the owner's sign-off, review and RM9.77.

Acceptance tests:

1. On a 26° slope, `width 680 length 1180`: plan depth 1060.58, sill and head at `z(at) ∓ 258.64`.
2. The host found by default, the host named, none, two, and a plane-less roof. Crossing a ridge or leaving the outline is `E_ROOF_WINDOW_FACE`.
3. With and without a window, `describe --facts headroom` and `--overlay headroom` output are byte-identical.
4. An imported file placed turned and mirrored (`test/helpers/d4-oracle.ts`).
5. The legend row only when used. The byte-identity law. `test/spec-forms.test.ts` covers the form and its refusals.

## Owner decisions (RM-D248, RM-D249)

1. Option A, the `roof_window` element.
2. `describe()` reports roof windows (`roof_windows[]`).
3. Credit towards `W_BEDROOM_NO_WINDOW` and `W_HABITABLE_NO_WINDOW` is a later card, with fixture evidence.
4. A `schedule openings` row and tag come later, as a card.
5. Cuts C6b and C6c are approved.
