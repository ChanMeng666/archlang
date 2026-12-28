# Which side of the partition still carries the door?

The opening in [partition.arch](partition.arch) follows the wall 500 mm to the right.
Reverse the wall instead and the opening stays put, but the same `swing in` hangs
the panel on the opposite face. The [offline replay](replay.mjs) prints both readings
and the evidence for each match. It writes no files.

From the repository root with workspace dependencies installed, run

```sh
npm run build
node tools/host-side/replay.mjs 15
node tools/host-side/replay.mjs 16
```

The single argument is the caller's nonnegative decimal tolerance in mm (up to 32 characters) for movement
**along the wall**. Equality passes. The command prints JSON for the fixed edits below.
Exit 0 includes expected changes and requests for confirmation. An incomplete reading
exits 1 and bad arguments exit 2. The [tests](../../test/tools-host-side.test.ts)
exercise the command's `main` and call `compare(beforeSource, afterSource, toleranceMm)`
on other small variations.

## Work it out by hand

The outer wall follows a 12000 × 8000 rectangle and is 240 thick. The 1200 window
stays on the east side at (12000, 4000). The partition runs from (4500, 0) to
(4500, 8000). Plan y increases downwards. Looking along that run, right is west.
Its 120 mm band has faces at 4500 ± 60. The single barn panel hangs on the right
(`swing in`). The cut is 900 wide, so the two jambs are at 4000 ± 450.

These are the expected readings at **15 mm**, in mm. Each row starts from the original
unless it names a second storey or neighbour. The centres and jambs are plan coordinates.
Jamb y values follow the drawn direction. The last column compares the same opening
and wall face in the original direction.

| Edit | Host and local reading | Centre (x, y) | Jamb y values | Result |
| --- | --- | --- | --- | --- |
| Original L1 `link` | `mid` down, right x=4440, along 4000 | (4500, 4000) | 3550, 4450 | Reference |
| `translated` move partition to x=5000 | `mid` down, right x=4940, opposite x=5060, along 4000 | (5000, 4000) | 3550, 4450 | tracked, global (+500, 0), local 0 |
| `reversed` exchange endpoints | `mid` up, right x=4560, along 4000 | (4500, 4000) | 4450, 3550 | changed, panel now east |
| `sameFace` also use `swing out slide left` | `mid` up, left x=4440, along 4000 | (4500, 4000) | 4450, 3550 | tracked, panel still west |
| `split` insert a point at y=6000 | `mid` runs 0–6000 and 6000–8000, resolved on segment 0 at 4000 | (4500, 4000) | 3550, 4450 | confirm, two candidate runs |
| `storeys` copy L1 to L2, move L1 door only | Both named `link` on `mid`, along 4016 and 4000 | (4500, 4016) and (4500, 4000) | 3566, 4466 and 3550, 4450 | L1 changed, L2 tracked |
| `lost` replace L1 `link` with `other` in the two-storey original | Both levels still have `mid`, along 4000 | (4500, 4000) each | 3550, 4450 each | confirm both unmatched L1 keys, L2 tracked |
| `replaced` substitute another wall on the same line | `newWall` down, right x=4440, along 4000 | (4500, 4000) | 3550, 4450 | confirm, different host |
| `offset` add 16 along the wall | `mid` down, right x=4440, along 4016 | (4500, 4016) | 3566, 4466 | changed, both jambs +16 |
| `leaf` change only `open 0` to `open 1` | `mid` down, right x=4440, along 4000 | (4500, 4000) | 3550, 4450 | tracked, panel projection y=4000 + 900 = 4900 |
| `swapped` exchange stations with 900-wide `next` at 6000 | `link` along 6000, `next` along 4000 on `mid` | (4500, 6000) and (4500, 4000) | 5550, 6450 and 3550, 4450 | confirm both, +2000 and −2000 |

At **16 mm**, the +16 rows pass and still show the full displacement. The tolerance
does not excuse a different face, thickness, width or identity. For the single panel
here, `leaf.projectedCentre` projects its centre onto the wall axis. Signed travel is
width × open towards the end for `slide right`, towards the start for `slide left`.
The opening always comes from the resolved door's `at`.

## What identifies the same place?

- Join each storey's `describe` door and provenance rows to `resolvePlan` by id.
  Require the written `on` target and the resolved host to agree. Pair by level,
  instance path and full door id. Check the host path and id separately.
  `impact` coverage must include the level on both sides of a measured comparison.
- Compare a single straight run of equal length on the same axis. On reversal,
  convert the new distance from the start to length minus distance. Compare the
  plan normals of the two panel faces. `face` and `oppositeFace` sample the two
  wall lines at the opening station.
- The same calculation explains the jambs. In the original direction their shifts
  are the centre shift minus and plus half the width change. A separate test starts
  at 3000, reverses the 8000 run and measures 5000 from the other end. Both shifts
  are zero. With 4984 and width 920 instead, the centre shifts +16 and the jambs
  shift +6 and +26.
- `tracked` and `changed` both have a mapping. `confirm` leaves correspondence
  unresolved. Even a resolved segment or an exact position match cannot restore a
  missing key. An exact match to the old station of an equal-width neighbour on the
  same host also needs confirmation, as do two doors sharing a station in one draft.
  A jamb may touch the end of a run (centre 7550 + 450 = 8000). One millimetre
  farther needs confirmation. The replay never chooses a nearest segment.

This example assumes the named objects in the table. It cannot detect deleting
and recreating an identical object under the same key. It checks single-panel barn
doors on explicit, open, axis-aligned walls. It does not check stairs or roofs.
`unknown` covers missing readings, unsupported inputs and omitted tolerance in
`compare`. Door names like `door_1` and wall names ending in an underscore and
a number (also with trailing underscores) are treated as potentially positional.

Each source is limited to 8192 UTF-16 code units, two numbered storeys, 16 elements
and 16 provenance entries per storey, two doors per storey and
64 code units per door or host id. Larger inventories are left unknown as a whole.
