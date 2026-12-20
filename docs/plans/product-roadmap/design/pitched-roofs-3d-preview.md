# Pitched roofs in the 3D preview (backlog 3D.4)

This is the design note behind the gate in backlog 3D.4. It says which roof forms the core states
and how the replay shows them, and it was written before any code. It was written on
2026-12-11 against `main` `8c9f537`, and it changes no source byte. Card RM9.77 implements it
downstream. It depends on RM9.72, which declares the roof surfaces in the core.

Read it with [`sloped-ceilings.md`](sloped-ceilings.md) (the surface model and RM9.71–RM9.78) and
ruling RM-D188 (`rulings.md` §6.77). Under that ruling, heights stay data, and on a floor plan they
appear only on explicit request. Sections, elevations, roof views and 3D meshes remain downstream.
3D lives only in `packages/archlang-3d` and never becomes a core dependency (ADR 0030,
`.claude/rules/archlang-3d.md`). The public name is "3D preview".

## 0. Today

- **Core.** `roof` is one dashed eaves outline: drawing-only, with no pitch, ridge or fall, and no
  `describe()` key (`src/elements/roof.ts:5-17`). The 3D package reads it through `resolvePlan` as
  an `RRoof` ring.
- **Scene3D.** A roof's form is `"flat"` and nothing else (`packages/archlang-3d/src/scene3d/types.ts:205-211`).
  Each roof is ledgered `roof-default-flat` (`scene3d/build.ts:500-515`).
- **Mesh3D.** The roof is a hidden 150 mm slab on the roof ring, at the top of the storey's tallest
  wall. A top storey with no `roof` gets one on its wall footprint (`mesh/build.ts:55`, `:1123-1141`;
  ledger rows `roof-flat-150` and `roof-default-footprint`).
- **Replay and GLB.** The roof is in drafting group 3, after the walls, and it stays hidden
  (`replay/timeline.ts:13`, `:130`). The GLB writes it with `extras.archlang.hidden`
  (`glb/write.ts:15`).
- **Public text.** `PREVIEW_LIMITS` says "no pitched roofs or balcony railings yet"
  (`replay/payload.ts:88-89`). The package README carries the same line, held by
  `test/package-meta.test.ts`.

## 1. Which forms the core states

The 3D preview builds a pitched roof only from surfaces the plan declares. Those are the forms
RM9.72 adds to the core, and no others:

| Form | What the plan states (RM9.72) | What 3D builds |
|---|---|---|
| Symmetric gable on a rectangle | Two parallel support lines and a ridge direction. The core resolves the two planes and the ridge line. | Two sloped slabs meeting at the ridge, with eaves and verges, and gable-wall tops (§4). |
| Mono-pitch | One plane with a directed rise. | One sloped slab, with a high wall top on the upper side (§4). |

Each surface is a bounded polygon in plan with an affine height `z(x, y)`. It carries its storey,
roof id, kind (exterior plane or interior lining), reference line, datum and source, as described
in [`sloped-ceilings.md`](sloped-ceilings.md). Hips, half-hips, valleys, dormers, roof windows and
chimneys belong to RM9.78, which is parked behind a trigger. Until then a chimney drawn as a closed wall with an authored `height` passes through the roof (§4, RM-D291). Since RM9.312 the roof opens around it.

**Recommended (decision R1): 3D never infers a pitch.** It reads no ridge from the eaves
outline, and it does not use the inferred ridges of backlog M.16. ADR 0030 rule 5 would allow a
pitch as an explicit 3D-side parameter ("a pitch only when asked for"); we recommend against
it. A pitch that
exists only in 3D would be a second roof truth. Under RM-D188, one roof edit moves the
clear-height line and the counted area together. A 3D-only pitch would then disagree with both,
and nothing would report it.

## 2. The seam: what the core exports

The core already has to compute the resolved planes, because RM9.73 needs them for the
clear-height bands. So it exports them, and 3D does no plane geometry of its own except meshing.
That is the one-geometric-truth rule of ADR 0030 §4.

- **Owner of the seam.** RM9.72 ships this export together with the declared forms, with its
  byte-identity proof. Neither the RM9.72 card nor the RM9.73 card names it today, so the card
  record should add it to RM9.72. RM9.77 does not start until the export exists.
- `resolvePlan`'s `RRoof` gains an optional `surfaces` field, present only on a roof with declared
  planes. Each entry holds the plane's ring in plan millimetres, its `z` at each ring vertex, its
  kind, and the shared ridge segment where there is one. Adding the field must not change any
  existing output: it is an additive public export under ADR 0031, with its own byte-identity
  proof. On every plan that declares no surfaces, `RRoof` and every core output stay the same.
- **z datum.** Plane heights are exported relative to the finished floor of the roof's storey,
  the same datum RM9.72's clear-height work uses. 3D adds the storey elevation, just as it does for
  the flat roof at `e + tallest` (`mesh/build.ts:1123`). On a multi-storey plan, a pitched roof on a
  lower storey follows the existing `stops-under-slab-above` rule (`mesh/build.ts:16`, `:500`) for
  the walls beneath it.
- The core resolves exactness questions, such as whether the ridge lies on both planes, and
  reports them as catalogued diagnostics. 3D receives planes that already agree. If RM9.8's
  imperial unit lands, these numbers are still millimetres at the `resolvePlan` seam.

## 3. Scene3D and the mesh

- **Scene3D.** `Roof.form` gains `"gable"` and `"mono"` beside `"flat"`. A pitched roof carries its
  planes as rings with integer-micrometre z, and its eaves ring. Provenance is recorded per field.
  The support lines and the stated pitch or rise are `"authored"`, and the resolved planes are
  `"derived"`. Its thickness is the build-up RM9.72 declares, or a ledgered default (rule
  `roof-pitched-buildup-default`, 150 mm like the flat slab). The schema
  (`scene3d/scene3d.schema.json`) grows only additively. Widening the `Roof.form` union is
  a change an old reader can misread, so the Scene3D `version` moves from 0 to 1
  (`scene3d/types.ts:241`). The scene pins move once, and the reason is stated in the commit and in
  the test comment. A pitched roof does not reuse the `roof-flat-150` ledger row, which
  `mesh/build.ts:1315` pushes unconditionally. It gets its own row.
- **Mesh.** Each plane becomes a sloped slab with the declared exterior plane as its top face. The
  build-up is measured **vertically**, so the 150 mm default means the same as it does for the flat
  slab. A slab of normal thickness `t` would be `t / cos θ` thick vertically, about 25 % more at
  37°. Because both offsets are vertical, the two gable slabs meet in a vertical plane through the
  ridge, and their underside edges coincide. If RM9.72 declares a build-up measured along the
  normal instead, RM9.72's own direction wins, and this paragraph is updated with it. It gets a fascia face along the eaves and a verge face along each
  gable edge. The two gable planes share the core's ridge segment exactly, so the seam is closed by
  construction, not by snapping. Node ids follow the canonical order: `roof:<id>:plane:<i>`, then
  `:fascia`, then `:verge`.
- **Checks** (`check/verify.ts`): the planes cover the eaves ring; the ridge seam is watertight; the
  glTF validator passes. The triangle count per plane is bounded by the ring's vertex count, and
  the mesh build counts it against the package's existing limits.

## 4. Wall tops under a pitched roof

- **Gable ends.** An exterior wall that runs under a verge, parallel to the slope, gets a top that
  follows the underside of the planes above it. Under a gable that top is a pentagon, and on a
  mono-pitch's side walls it is a trapezoid. The footprint stays the one the core's joinery owns
  (ADR 0030 §3, H1).
- **This is real work, not a parameter.** Walls are single-height prisms today. A sloped top
  affects:
  - the joinery pieces (each owned region needs the same top);
  - mitred corners where a sloped top meets a level one;
  - mixed-height joints at partition T-junctions (`W3D_MIXED_HEIGHT_JOINT`);
  - openings cut into a sloped top;
  - the checks that every solid is closed.
- **Eaves walls** follow the same rule as every other wall. One that writes no `height` follows the
  underside of the planes above it, up as well as down, so it meets the roof whether the eaves sit
  above or below the storey height (`top-follows-roof`). One that writes a `height` keeps it. If a gap
  then remains between its top and the roof underside, the gap stays open and is ledgered
  (`wall-below-roof`), never closed silently.
- **A wall that pierces the roof.** An **authored** height wins (RM-D291): the wall keeps its full
  height through the roof and the crossing is ledgered (`wall-through-roof`), with no warning, so
  a chimney drawn as a small closed wall with a `height` keeps its top. The roof opens around it since RM9.312;
  the hole and the chimney's flashing are RM9.78's. A gable wall's top follows the roof planes; an authored height above the roof keeps the wall above it, as for a chimney. A defaulted height (the storey height,
  `mesh/build.ts:1000`) follows the roof underside, up or down, with a ledger row and no warning.
  Otherwise every plan whose eaves sit below the storey height would show walls through its roof.
  Mixed heights are reported, not repaired, as `W3D_MIXED_HEIGHT_JOINT` already is.
- **A roof over the storey above.** A roof declared on a storey whose planes rise past the next
  storey's floor is also that storey's roof (RM9.199 decides the core side and exports which storeys a roof covers; 3D reads that and does no plane geometry of its own; #1731): its planes cut
  the upper storey's gable walls, and the upper storey gets no default flat roof where the
  declared roof covers it.
- **Openings in a gable top.** A window high in a gable cuts the extended wall like any opening.
  The plausibility of its head against the roof is the core's question (RM9.76), not the preview's.

- **Roofs not over the building.** RM9.72's acceptance case includes an entrance mono-pitch
  canopy. A canopy is a pitched roof with no walls beneath it. Its z comes from its own declared
  plane, and it belongs to the storey RM9.72 assigns. It must not suppress the building's default
  flat roof. Today the default footprint roof is added only when a storey has no `roof` at all
  (`mesh/build.ts:1125`). Under this design, the default is added when no declared roof covers the
  wall footprint.

## 5. How the replay shows it

| Option | Replay and viewer | Pins |
|---|---|---|
| **(A) Hidden by default, with a "Roof" toggle.** A pitched roof is hidden like today's flat one. The gable-wall tops rise with their walls in group 1, because they are walls. The toolbar gains a "Roof" button beside the storey buttons, off by default, with the same `aria-pressed` behaviour. The end frame is unchanged. | The drafting-order replay keeps showing the interior from above, as it does today. | Laneway declares no surfaces, so its Mesh3D and GLB SHA-256, its event table and its key frames stay as they are. |
| (B) The roof drops in as the last beat, then fades. | The roof is in the end frame. | Laneway's pins hold only if flat roofs stay hidden. Flat and pitched roofs would then behave differently, so (B) would also have to decide that. |

We recommend **(A)**. It is decision R2, and it is the owner's to make, because it decides what
the public end frame shows. The preview's purpose is to show the plan in three
dimensions, and a roof over the end frame hides exactly what the plan says. A still of the outside
can switch the roof on through the toggle's view state.

**What the toggle takes.** The replay is a pure function of `t` (`stateAt`, `replay/timeline.ts:359`),
and a `hidden` node is never visible (`:371`). A toggle therefore needs:

- a view parameter outside `t`;
- a split between "hidden" and "optional, off";
- a rule that leaves the camera fit and `__frameHash` unchanged while the toggle is off.

Today the storey buttons appear only when more than one storey is shown
(`replay/view-dom.ts:138`). So "Roof" needs a place in the single-storey toolbar, in the compact
form and in the playground tab. A command-line option for `archlang3d view` that starts with the
roof on is wanted (#1731); it is an explicit parameter and is ledgered.

A new fixture, a small gable cottage that declares its planes, carries its own Mesh3D and GLB
pins. Its key frames are pinned from CI's printed hashes, following `e2e/fixtures/README.md`.

## 6. Public text

When RM9.77 ships, `PREVIEW_LIMITS` changes from "no pitched roofs" to say that pitched roofs
appear only where the plan declares them, as gable and mono-pitch. The same sentence, or a copy
of it, appears in more places, and all of them change together:

- `packages/archlang-3d/README.md:11`, held by `test/package-meta.test.ts`;
- the root `README.md:56`, held by `test/readme-3d.test.ts:88-90`;
- `editors/vscode/README.md:27`;
- `packages/mcp/README.md:32`;
- `docs/furniture.md:160`;
- `playground/e2e/preview3d.spec.ts:48`;
- `docs-site/3d.md:59` ("The roof is a flat slab, and it is hidden. Pitched roofs are not built
  yet.");
- `docs-site/.vitepress/theme/IsIsntTable.vue:12`;
- the lines in `docs/plans/public-surfaces/3d.md`.

A generated copy changes through its generator, never by hand. The wording follows `docs/plans/public-surfaces/3d.md`:
it says "3D preview", never "roof view", "elevation", "render" or "model". Side views keep their
"View from north" names. Decision R3 is the exact wording at ship time.

## 7. Byte identity and pins

- **Core.** Every example keeps its SVG, `describe()` and `lint()` SHA-256. Without declared
  surfaces, `resolvePlan`'s `RRoof` is byte-identical.
- **Package.** Laneway's Mesh3D and GLB SHA-256, its event table and its key-frame baseline do not
  move. Flat-roof ledger rows stay the same for flat roofs.
- **No new runtime dependency.** If one turns out to be needed (a triangulator, for example), it
  passes the licence gate (`licences.json`, `THIRD_PARTY_NOTICES`).

## 8. Dependencies and order

RM9.71 (the measured section) comes first, then RM9.72 (declared surfaces in the core), then
RM9.77 (this note, downstream). Nothing in this note is useful before RM9.72, because without
declared planes there is no pitch to show. Sections (DS12, DS13) consume the same planes later.
RM9.78's compound roofs follow single-roof acceptance.

## 9. Decisions

Decided by owner-delegated ruling RM-D197 (`../rulings.md` §6.83): R1 no, R2 (A), R3 names the two
declared forms (final sentence in RM9.77's PR), R4 not in the first step.

These are for the owner:

| # | Question | Recommended |
|---|---|---|
| R1 | Add a 3D-side pitch parameter as a fallback when the plan declares no planes (ADR 0030 rule 5 allows one)? | **No.** One roof truth, from the core's declared planes. |
| R2 | How does the replay show the roof? | **(A):** hidden by default, with a "Roof" toggle. This is the owner's decision, because it changes what the public end frame shows. |
| R3 | What should the `PREVIEW_LIMITS` line say at ship time? | Name the two declared forms. Owner wording, because it is public text. |
| R4 | Should the interior lining (a sloped ceiling) be shown in 3D? | **Not in the first step.** The preview cuts away from above, and the lining matters for clear-height lines and sections, not for this view. |

## 10. Not proposed

- Hips, valleys, dormers, roof windows, chimneys and gutters (RM9.78).
- Roof materials beyond the plain roof colour (`KIND_PALETTE`, `materials.ts`).
- IFC roof aggregation.
- Inferred ridges (M.16).
- Section or elevation views.
- Any 3D option, command or drawing in the core.
