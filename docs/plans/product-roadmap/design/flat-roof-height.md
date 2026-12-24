# The height of a flat roof (RM9.464)

A design note only: it changes no source byte. Card RM9.464 (`../cards.md`), asked for by SunboX in [#2062](https://github.com/ChanMeng666/archlang/issues/2062). Baseline `main` `b82bf61`.

## Today

A `roof` without planes states no height. The 3D preview lays its 150 mm slab, underside down, on what carries it (`packages/archlang-3d/src/mesh/flat-roof.ts`). Behind a parapet that is the storey height: in the reporter's garage (storey 2600, walls 4000) it lies at 2600 to 2750. Their workaround, `rise up pitch 1 eaves 3700`, has its top at 3700 on the low side.

## Options

```arch static
wall id=garage exterior thickness 300 height 4000 { (0,0) (6000,0) (6000,5000) (0,5000) close }
roof polygon (150,150) (5850,150) (5850,4850) (150,4850) eaves 3700                    # A
roof polygon (150,150) (5850,150) (5850,4850) (150,4850) flat 3700                     # B
roof polygon (150,150) (5850,150) (5850,4850) (150,4850) rise up pitch 0 eaves 3700    # C
roof polygon (150,150) (5850,150) (5850,4850) (150,4850) height 3700                   # D
```

| | Refused today as | `spec.llm.md` | For and against |
|---|---|---|---|
| **A** (recommended) | `E_PARSE` | +30 | What the reporter tried first. `eaves` already is the height of a roof's outer surface where it bears; without a pitch that surface is level. |
| B | `E_PARSE` | +29 | `flat` already means the level part of the *lining* (`ceiling 1340 flat 2240`): one word for a roof's top and a room's ceiling. |
| C | `E_ROOF_PITCH` | +41 | No new clause, but `up` says nothing, and every reader that divides by a plane's rise (lining, valleys, dormers, opening hints) must learn a rise of 0. |
| D | `E_PARSE` | +31 | Reads as the slab's thickness or the ridge's height. |

A's text is `` | flat: `eaves <mm>`, its top``. The spec has 29,351 characters against a cap of 30,000.

## What A means

- **Beside `rise up pitch 1 eaves 3700`.** `eaves` is the slab's top in both, so taking the pitch out leaves the low side at 3550 to 3700. Without `eaves` a flat roof stays as it is: on walls of 2600, what `eaves 2750` would say.
- **Parapet.** It stays the wall's own `height`, here 300 mm above the roof, whose outline ends at the wall's inner face. A wall higher than a `roof overhang … eaves` goes through it, as a taller wall does today.
- **Drainage falls.** `eaves` says level. A fall that matters is a pitch: `pitch 1` rises 82 mm over these 4700 mm. Falls to a gully inside the roof have no form, and this adds none.
- **Clause.** On the roof's line, after either outline. 0, less, or over 100 m is `E_HEIGHT_RANGE`. A `ceiling` after it is refused: a level ceiling is the storey's `clear`.

## Who must change

The resolved roof gains one optional number and no `surfaces`, so a reader that asks for planes finds none, as now, and a plan without the clause is byte-identical.

- Core: parser, printer, the range check in `src/elements/roof.ts`, syntax tables, generated grammars.
- `diffPlans` and `impact`: the height, in `eavesBeforeMm` and its pair.
- 3D: the adapter, `Roof` in `scene3d` (types, schema, validation), and `flatHeight`, which takes a written height first. A test each for section, elevation and roof plan.
- Not in a first version: `describe()`, `lint()`, clear heights and the SVG, which read no height from a flat roof today.

## For the owner

Answered 2026-12-24 ([RM-D416](../rulings.md#rm-d416)): form **A**, and the height is the slab's **top**.

1. Which form? Recommended: **A**.
2. Is the height the slab's top or its underside? Recommended: the **top**, as on a pitched roof. The underside matches where an unwritten flat roof lies, but then `eaves 3700` would differ by 150 mm with and without a pitch.
