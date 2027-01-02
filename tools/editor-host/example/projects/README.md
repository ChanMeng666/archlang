# Was only the agreed change made?

You agreed to one change in a floor plan: "move this wall to 4400 mm". Someone else makes it, perhaps
an AI agent or another program, and sends back a new file. It opens, and it looks right. But did a
window get narrower on the way? Did a door disappear? Did they start from last week's plan?

This check answers that. You give it the plan you have, the plan you were sent, a list of what must
stay true, and the one change you agreed to. It gives one of three answers:

| Answer | What it means | What to do |
|---|---|---|
| **Accepted** | The new plan makes the agreed change, and everything else on your list still holds | You can use the new plan |
| **Refused** | The new plan was checked and something is wrong. It says what | Keep the plan you have |
| **Not run** | The check could not be done. A file is missing, say, or the agreement was for an older plan | Keep the plan you have. This says nothing about the new one |

It only reads. It never changes your files, and it needs no network once it is installed.

```text
REFUSED. The draft was checked and does not pass. Keep the current plan.
  because: the draft is not the granted change. Line 10 should be "  window id=west on work.left at center width 1600\n" and is "  window id=west on work.left at center width 1400\n"
  because: west: width 1600 mm → 1400 mm
```

It does not say whether the plan is a good one, safe, or allowed by a building code.

## Set it up

The plans are [ArchLang](https://github.com/ChanMeng666/archlang) files and you need
[Node.js](https://nodejs.org) 18.3 or later. From a checkout of this repository, copy four files into your own project and
install one package:

```sh
mkdir my-check
cp tools/editor-host/check-draft.mjs tools/editor-host/wall-check.mjs \
  tools/editor-host/changes.mjs tools/editor-host/digest.mjs my-check/
cp -r tools/editor-host/example/projects/house tools/editor-host/example/projects/workshop my-check/
cd my-check
npm init -y
npm install @chanmeng666/archlang
```

Then make one call for each new plan:

```sh
node check-draft.mjs --current workshop/current.arch --draft workshop/draft.arch \
  --constraints workshop/constraints.json --grant workshop/grant.json
```

| From one call | Where |
|---|---|
| The answer | Exit status: `0` accepted, `2` refused, `3` not run |
| The differences, to read | Standard error |
| The same, for a program | Standard output, one JSON object |

Any other exit status, or a process that was stopped, also means not run. Treat only `0` as a yes.

## The second project

`house` moves a wall between a bedroom and a living room. `workshop` has other rooms, other sizes, its
door on another side and no bedroom. Both use the same four files. Only the data differs.

**`constraints.json`** says what must stay true. Write it once for each project:

```json
{
  "wall": { "between": ["work", "hall"], "axis": "x", "parameter": "divider", "sense": 1 },
  "openings": {
    "link": { "rooms": ["work", "hall"], "width": 800, "stays": false },
    "north": { "rooms": ["exterior", "hall"], "width": 1000, "stays": true },
    "west": { "rooms": ["work"], "width": 1600, "stays": true }
  },
  "entrance": "north"
}
```

- `wall` is the wall that may move: the two rooms it separates, the direction it moves in (`x` is
  left and right, `y` is up and down) and the `let` in the plan that places it. `sense` is `-1` when
  a larger number moves it left or up.
- `openings` has one row for every door, window and opening in the plan. One without a row stops the
  check, so none is forgotten. `width` is in mm, or as the plan writes it, such as `"3ft"`. `stays` says whether
  it must stay where it is. It needs an `id` in the plan if so.
- `entrance` is the way in from outside, or `null`.

Every field is needed, and one it does not know stops the check.

**`grant.json`** is the change you agreed to, for one exact version of the plan:

```json
{ "current": "68185e5ec366387579fecece31d172753a89548cd9b391f4084477d2ef0f891f", "change": { "to": 4400 } }
```

`current` is the SHA-256 of the current file. `sha256sum workshop/current.arch` prints it, and so does
`shasum -a 256` on a Mac. When you adopt a new plan the old grant stops working by itself. `to` is
the new number, or a length such as `"14ft6in"`. The file is yours to write. Never take it from whoever
sent the draft.

## What it refuses

| What was sent | Answer |
|---|---|
| A window or door with its old or another width, or a missing one | Refused. The line and the opening are named |
| Any other change to the text, even a comment or a line ending | Refused (`outside-grant`) |
| The agreed number, where it makes a door too close to a corner | Refused. Nothing was drawn, so the other checks read `not checked` |
| The agreed number, which the plan's grid rounds to another | Refused. It says how far the wall and each opening moved |
| A draft made from the previous plan | Refused. It still has the old text |
| The previous plan as `--current`, or a grant for it | Not run (`stale-current`) |
| The other project's constraints | Not run (`current-not-readable` or `constraints-do-not-match`) |
| A missing package or file, or a misspelt option | Not run (`tool-missing`, `unreadable-file`, `usage`) |

`inputs` in the JSON has the SHA-256 of each file as it was read. To be sure you adopt the draft that
was checked, compare its `inputs.draft.sha256` with the file you are about to use.

## What you write, and what you can leave out

| | Lines |
|---|---|
| JavaScript | 0 |
| The call | 1 command |
| `constraints.json`, once for each project | 9 for these plans: 1 for each opening and 6 around them |
| `grant.json`, for each change | 1 |

To use the answer in a program of your own takes a few lines more:

```js
import { spawnSync } from "node:child_process";
const args = ["current.arch", "draft.arch", "constraints.json", "grant.json"];
const flags = ["--current", "--draft", "--constraints", "--grant"].flatMap((flag, i) => [flag, `workshop/${args[i]}`]);
const run = spawnSync(process.execPath, ["check-draft.mjs", ...flags], { encoding: "utf8", timeout: 60_000 });
const accepted = run.status === 0 && JSON.parse(run.stdout).verdict === "accepted";
```

The package's own commands may already be enough. Then you need none of these files:

| What you need | Command |
|---|---|
| Named doors and windows did not change | `npx archlang impact draft.arch --against current.arch --lock north,west --json` (exit 2 if one did) |
| See what a number would move, before anyone draws it | `npx archlang impact current.arch --set divider=4400 --lock north,west --json` |
| The file is the version you think | `sha256sum current.arch` |

They do not know which change was agreed, which version it was agreed for, or what a door that moves
with its wall must keep. In this example `impact` with both locks passes a `house` draft whose inner door went from
1049 back to 900 mm. That is what `check-draft.mjs` adds.

Once it runs, you can delete:

- the `house` and `workshop` folders;
- all four files, if you stop using the check. Your plans stay ordinary ArchLang files, and
  `npx archlang describe current.arch` still reads them.

## Limits

One storey, no imported files, and one straight wall between two rooms made by `walls from rooms`. The
position must be one top-level `let` holding one length. At most 32 openings and 65,536 characters in each
plan. A plan outside these gives not run. It does not approve a wider door or a new window. Make that
change yourself and write the new width in `constraints.json`.

`reasons` in the JSON lists codes for a program to read. The messages can change. The measuring is the
same as in [Why a wall move failed](https://github.com/ChanMeng666/archlang/blob/main/tools/editor-host/README.md#why-a-wall-move-failed).
These two plans are made up by the maintainers. They show that the data can change without the code. They do
not show that another team uses it.
