# Does a roof window count for a bedroom? (RM9.169)

**Yes. Keep the current rule.** An attic bedroom can receive daylight through the roof alone.
Requiring a wall window as well would flag that bedroom in error. Passing this check gives no
assurance of adequate daylight or safe egress.

[RM-D248](../rulings.md#rm-d248) approved a separate `roof_window` element and its `describe()`
entry. [RM9.146, decision 3](roof-window.md#owner-decisions-rm-d248-rm-d249) deferred credit for
both daylight warnings pending examples. [RM9.528, item 4](../cards.md#rm9-528) implemented it
in [#2428](https://github.com/ChanMeng666/archlang/pull/2428).
[RM9.569](../cards.md#rm9-569) aligned the intent and taste checks.

## Three CLI readings on main `c46b0d14a` (2026-12-27)

Save this as `attic.arch`. Keep or remove the last two statements as shown below.

```arch
plan "Attic" {
  units mm
  room id=bed at (0,0) size 5000x4000 uses bedroom
  walls from rooms exterior 300 partition 100
  door on bed.left at center width 900 swing into bed
  roof overhang 500 ridge x pitch 35
  roof_window at (2500,1000) width 780 length 1180
  window on bed.top width 1200
}
```

```sh
npm run -s cli -- compile attic.arch -o attic.svg --json
npm run -s cli -- describe attic.arch --json --select windows,roof_windows
npm run -s cli -- lint attic.arch --json
```

All three compiled without diagnostics. The table gives `describe` counts and all default lint findings.

| Statements kept | `roof_windows` | `windows` | Lint today and proposed |
| --- | ---: | ---: | --- |
| Roof window only | 1 | 0 | None |
| Roof window and wall window | 1 | 1 | None |
| Neither | Field absent | 0 | `W_BEDROOM_NO_WINDOW` ×1 on `bed` (line 3), “The bedroom has no window.” |

## Which findings change?

**None relative to current main.** [`roomHasWindow`](../../../../src/lint/rules/per-room.ts)
accepts a wall window serving the room, a `glazed_sliding` door to open air or a roof window.
[`roofLitRooms`](../../../../src/analyze/daylight.ts) requires a resolved footprint and excludes
`status demolish`. It looks down from the window midpoint and stops at the first floor strictly
below it where a room contains the projected centre. On a shared edge both rooms get credit.

- [`W_BEDROOM_NO_WINDOW`](../../../error-codes.md#w_bedroom_no_window) clears with either
  window alone. Adding the second window changes nothing further.
- [`W_HABITABLE_NO_WINDOW`](../../../../src/lint/rules/room-contents.ts) skips bedrooms. Changing
  `uses bedroom` to `uses living` gave one such warning with neither window and none with the roof window alone.
- [`W_ROOM_NOT_EQUATOR_FACING`](../../../../src/lint/rules/site.ts) ignores roof windows. With
  `north up` and `site { street south }`, the roof window alone gave no warning. Adding the
  north wall window gave this warning once, counting only the wall window.

## Regression tests worth adding

`test/lint-light-and-way-in.test.ts` and `test/one-reading-of-daylight.test.ts` already cover
neighbouring rooms, demolition, shared edges and lofts above the storey declaring the roof.
Add the three rows above and the two site cases to the former. Assert clean compilation first,
then the exact diagnostic lists. Also pin the measured boundary pair with only the roof window.
At `(0,1000)` lint was silent. At `(-1,1000)` the pane still overlapped the room but its centre
was outside, and `W_BEDROOM_NO_WINDOW` returned once, just as it did with `status demolish`.
