# reusable-parts

Two parts to reuse in a plan, a wet room and a bedroom, with inputs that work and inputs that must
be refused. A part is `.arch` text: using one runs none of its author's code. Everything here is
made up. It is an internal sample, and outside contributions are not open.

Written against this repository's source after `@chanmeng666/archlang` 1.77.0. From the repository
root, with Node 20 or later and after `npm ci && npm run build`:

```sh
node tools/reusable-parts/replay.mjs
```

It writes each input to a new folder outside the repository, runs the `archlang` command there and
exits 0 when the answers are those in [results.txt](results.txt).

| File | What it holds |
|---|---|
| [parts/wet-room.arch](parts/wet-room.arch), [parts/bedroom.arch](parts/bedroom.arch) | The parts. Copy these |
| [parts.json](parts.json) | The size range and ids of each part, as `check.mjs` reads them |
| [guest-pair.arch](guest-pair.arch), [cabin.arch](cabin.arch) | Two projects that use both parts |
| [cases.json](cases.json) | The right and the wrong inputs, each with what it shows |
| [task.json](task.json) | One edit to make, with its limits and the answers to refuse |
| `check.mjs`, `replay.mjs` | The check and the replay |
| [SUBMIT.md](SUBMIT.md), [REVIEW-SHEET.md](REVIEW-SHEET.md) | How to prepare a part, and what a reviewer reads |

## The two parts

All sizes are clear, between wall faces, in millimetres.

| | `wet_room(w, d, rail)` | `bedroom(w, d, bw, stands)` |
|---|---|---|
| Clear width `w` | 2350 to 3200 | 3300 to 4500 |
| Clear depth `d` | 1700 to 2600 | 2800 to 4200 |
| Origin (0,0) | The inner corner at the left end of the near wall | The same |
| Entry | A door up to 800 wide in the near wall, `y = 0` | A door up to 800 wide in the near wall, towards its right end |
| Wet wall | The far wall, `y = d`. All three fixtures back onto it | None |
| Head of the bed | | The left wall, `x = 0` |
| Choices | None | `bw`: 1400, 1600 or 1800 |
| Ids | `shower`, `wc`, `basin` | `bed`, `wardrobe` |
| Optional | `rail` | `near`, `far` (the nightstands) |

At the ends of each range the part draws no warning of its own with an 800 mm door that opens
inward, in all eight turns and reflections. The rooms, walls, doors and windows are the plan's.
The ranges say what fits on the drawing. They are no statement about a building code, drainage or
accessibility.

## Use a part in another project

1. Copy the `parts` folder beside your plan. Keep the comment at the top of each file.
2. Import the part, then place it with the room's clear size:

   ```arch static
   import "parts/wet-room.arch": wet_room
   place wet_room(2450, 1900, true) as bath at (3850, 2750)
   ```

3. Run `archlang validate plan.arch --strict` in that folder.
4. Compare the parts with their rooms. This step is worth having: `validate` cannot know which size
   you gave a part, so it passes `size-of-a-smaller-room`, whose fixtures stand 100 mm off the wall.

   ```sh
   node tools/reusable-parts/check.mjs --same-wet-wall bath_a,bath_b path/to/plan.arch
   ```

   Leave the option out when no two bathrooms are meant to share a wall.

`at` is where the part's own (0,0) lands. After `mirror y` the part extends upwards from there, so
name the room's lower left corner. After `mirror x` name the upper right corner, and after
`rotate 90` the upper right corner too, with the part's `w` running down the page. Where one side of a
room has walls of two thicknesses, as in the cabin's bedroom, take the thicker one off.

`check.mjs` prints one line for each thing it finds:

| Code | Meaning |
|---|---|
| `size` | The part was made for another clear size |
| `origin` | The part does not start at the right corner, or its turn or reflection is wrong |
| `out-of-range` | The room is smaller or larger than the part is for |
| `entry` | No door in the wall the part is entered from |
| `wet-wall` | Two bathrooms named with `--same-wet-wall` do not share the wall their fixtures back onto |
| `missing-id` | A piece lost its id, so no lock can hold it |
| `no-room` | The pieces do not stand in one room |
| `not-measured` | The room is no plain rectangle, or a side has no straight wall from end to end |
| `no-parts`, `cannot-resolve` | Nothing was compared |

It knows a part by its component name, reads the two part files beside the plan and compares
rectangular rooms only. A wall that stands inside the room, the width of the bed and everything the plan
draws itself are left to `validate`. A silent check is no review of the design.

## Change one thing and check it again

[task.json](task.json) is a complete task: the start, the goal, the one number that may change, the
ids that must hold still, and six answers with the grounds each is refused on. To do it yourself:

1. Copy this folder to a new place.
2. Edit the copy until it meets `goal`. Change only the number named in `mayChange`.
3. From the repository root run `node tools/reusable-parts/replay.mjs --candidate <your folder>`.

It prints `accepted`, or a line for each reason:

| Reason | Ground |
|---|---|
| `outside-scope <file>` | Text other than that number changed. This catches a new label, which no lock reports |
| `goal-not-met` | The bed in unit A is not 1800 mm wide |
| `locked <id>` | `archlang impact --lock` found that the named object changed |
| `drawing <code>` | `archlang validate --strict` returned that code |
| `part <code>` | `check.mjs` found that |
| `cannot-check <code>` | The plan has an error, so the rest was not checked |

To change the sample itself, edit a part or a plan here and run `replay.mjs`. It says which input no
longer answers as before. Read the difference, then run it with `--record` to write
`results.txt` again. `--record` still refuses a right input that fails, a wrong input that passes and
a candidate whose reasons differ from `task.json`. `--save <new folder>` keeps every input as
files you can open.

## When a part changes, or its author leaves

All of this works offline, from the files you copied.

- **Another configuration.** Change the arguments in your own `place` line, not the part. The
  `other-bed-width` input does it. Editing the part changes every room made from it.
- **Without the optional content.** Pass `false`. In `optional-content-removed` the other pieces stay
  where they were. A lock or a `facing` that names a removed piece must go too.
- **A new revision.** Your copy does not update itself. Compare the two files, copy the new one, run
  the two checks and look at `archlang impact plan.arch --against old.arch`, with each version in a
  folder with its own `parts`.
- **The author withdraws their name.** Replace the name in the comment, as `credit-withdrawn` does.
  The drawing does not change. For this sample the licence is MIT, whose notice stays with copies.
- **The part is withdrawn, or nobody maintains it any more.** Take its row out of `parts.json` and
  its inputs out of `cases.json`, and say why in the changelog. Copies in other projects keep working
  with the version of the package they use. Whoever keeps a copy maintains it.

Ask for a correction or a withdrawal in the
[issue tracker](https://github.com/ChanMeng666/archlang/issues).

These runs are the maintainers' own. They are no evidence that another project has reused a part.
