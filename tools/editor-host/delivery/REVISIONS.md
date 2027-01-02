# The revision sheet

Somebody gets a new draft and has to know what is different, whether the rest stayed, and what nobody looked at.
This sheet answers that for two drafts, row by row. It approves nothing. It reads files, prints, and writes nothing.
The worked example is [the two-door flat](README.md), from A to B and from B to C. Run it from the repository root
after `npm run build`:

```sh
node tools/editor-host/delivery/revision.mjs B
node tools/editor-host/delivery/revision.mjs C --json
```

From B to C the partition goes back and the two rooms trade 3.80 m². The total does not move, so it names the rooms:

```text
  quantity.1.net-total.floor  87.40 m² → 87.40 m², change 0.0000 m²
    made of 1.net.bedroom −3.8000 m², 1.net.living +3.8000 m²
    on Q301
```

## Your own drafts

```sh
node tools/editor-host/delivery/revision.mjs new.arch paving.jsonl --parent old.arch --brief brief.json
node tools/editor-host/delivery/revision.mjs new.arch --parent old.arch --brief brief.json --record calls.json --record-digest 3f5a…
node tools/editor-host/delivery/revision.mjs new.arch --parent old.arch --brief brief.json --check sheet.json
```

- The record files are those of [the quantities](README.md#the-quantities-row-by-row). `--parent-records` gives the
  earlier draft its own.
- `--record` is the `text` that `save()` returned in [receipts.mjs](../README.md#when-a-client-stops-a-check), and
  `--record-digest` its `digest`. Send the two by different routes. Without a record every check is unknown.
- `--check` works the sheet out again from what you hold and names every row that differs. Give the same files.
- Exit code 1 means there is something under `To settle first`, or that the sheet sent back differs. `--check` says which:
  a sheet that agrees and still has something to settle ends with 1 too, and lists it. A check that did not run stands
  under `Still to check` and does not change the code. Exit code 2 means a wrong command, or a file that cannot be read.

## The brief

The brief is what the host holds, not what came with the draft. See [brief-C.json](example/brief-C.json).

| Key | What it says |
|---|---|
| `revision`, `parent`, `reason` | The two names and why there is a new draft. These three are needed |
| `selected`, `parent_hash` | The SHA-256 of each text, without a byte order mark. Without `selected`, or with another one, the draft is a candidate |
| `changes` | What was asked for: a `parameter`, or an `object` and its `field`, each with `from` and `to` |
| `keep` | What has to stay: an `object`, or one `field` of it. `value` is the agreed figure |
| `sheets` | Each sheet's `no` and what it `shows`: `"plan"`, `"quantities"` or a list of objects |

An object has an `id` and, above level 1, a `level`. A position is `{"x": 4500, "y": 4000}` in mm, x to the right and y
down the page. A parameter's `to` is the text after its `=`. A key that nobody reads, or that is written twice, is refused.

## The rows

Each row has a number, and the same object and field keep it in the next revision.

| Number starts with | What it holds |
|---|---|
| `change` | One field of one object: both values, the difference, the line in each draft, the sheets to issue again |
| `unpaired` | Objects without an id of their own that only one draft has. They are never paired by the number the compiler gave them. `asked` is true when the changes asked for give just these |
| `quantity` | A [quantity](README.md#the-quantities-row-by-row) that moved or is not known. A total whose parts moved is listed with the parts |
| `keep` | `same`, `changed` or `not compared` |
| `warning` | Every warning of the new draft, and those that went. One that stood before still has its row |
| `check` | What the record says of this very draft: `passed`, `failed`, `not run` or `unknown` |

A zone is listed by its path, as in `change.1.zone.north.wing.fill`, and an object by the zone it is in. A placed
component is `place`, with its position, its turn and its `arguments` as they are written.

To say why a change is there, the sheet makes the parent over with what the brief asks for and nothing else. In the line
of an object that was asked about, only the words the brief gives are changed. Any other word that differs in that line
is `statement-has-more`, with the words. `cause.how` is what comes of it:

| `how` | Meaning |
|---|---|
| `asked` | The brief asks for just this, from and to. A parameter is the plan's own, never one of that name in a component |
| `follows` | The parent made over that way has the same value, and the change is not in a line that was asked about |
| `not asked` | It does not. The text says which changed line it comes from, if that is known |
| `unexplained` | It does not, the object's own line is the same, and what moved it is not known |

The last two stand under `To settle first`, and so does an `unpaired` row that the parent made over does not give.

`last_checked` keeps the text to go back to: this draft if every check in the record passed, else the last one that
did, else the parent. `locked` is what the lock check was given. If that is nothing, the sheet says no lock was checked.
It is not an approval either.

## What would otherwise go wrong unseen

| The case | What the sheet does |
|---|---|
| Two rooms change and their total does not | Lists both rooms. A returned sheet without them gets `hidden-by-total` |
| A row is left out, repeated or has its sign turned | `--check` names the row |
| A check was cancelled, refused or never asked for | `not run`. A returned sheet that says `passed` gets `not-passed` |
| A call went out and no answer came | `unknown`, neither passed nor failed |
| An answer about an earlier draft arrives late | It stays with that draft, under `requests` |
| The calls compared with another parent, or the record was changed | `record-other-parent`, `record-changed-record`, and the checks are `unknown` |
| The lock check passed and did not name a kept object | Listed under `Still to check` |
| The old door width comes back with the moved wall | A `not asked` row of its own, and `keep-changed` |
| One door moves and gets wider | Two rows |
| A zone gets another name or fill, or an object another zone | A row for each |
| An object without an id goes, and its words still stand in a comment or on another storey | `change-not-asked` |
| A component's own `let` is changed in place of the plan's | `asked-not-done`, and the change is `not asked` |
| A placed component moves, and the lines inside it stay | A `place` row, and `change-not-asked` |
| A component is moved as asked and is given another value too | An `arguments` row, and `statement-has-more` |
| A line that was asked about gets a `mirror`, a hinge or an `open between` as well | `statement-has-more`, and a row for what it changes |
| A new object was asked for, and something else changed with it | The new object is taken out again and the rest compared |
| A warning is new | `new-warning`, unless the plan gives its reason with `expect` |
| The drawing differs on any storey and no row says where | `drawing-differs` |
| The parent cannot be drawn with just what was asked for | `drawing-not-compared` |
| What was asked for did not happen | `asked-not-done` |
| The text is not the one the host selected, though it draws the same | `not-the-selected-draft`, and the draft stays a candidate |
| The brief names an object or a field that is not there | `keep-not-compared`, never `same` |
| A leaf turns into the other room while its words stay | A `swing` row, read from the open leaf |

## Limits

- It reads the two texts. It measures no site and opens no PDF, and the sheet has a `not run` row for each.
  The receipt for the issued PDF is kept outside it.
- It compares what the drawing holds. A line that changes none of that is listed by its number only, under `Still to
  check`, and does not change the exit code. Comments are like that, and so are the `slab` and `clear` of a `level`
  and every `keep` line. Read those lines yourself.
- A new object is asked for as `{"object": "bed", "field": "exists", "from": false, "to": true}`, and one that goes with
  the two the other way round. The brief cannot say what a new object is like, so the sheet sends you to its line.
- When in doubt it reports. These stand under `To settle first` though they may be just what was wanted:
  - a value the line writes another way than the brief: an expression, a parameter's name, or a door's place measured
    along a wall that does not start at 0. Ask for the parameter where there is one, and else read the line yourself
  - what changes with the line that was asked about, such as the rooms a moved door joins, until the brief asks for it too
  - each wall that `walls from rooms` makes, until the brief names it, as in `"object": "bedroom|living"`
  - what a new object changes in others, and a field of the whole drawing, such as its name
- Two drawings with the same marks in another order are under `Still to check`.
- Up to 2000 objects in a draft, and the limits of the quantities. A brief has up to 200 changes, 200 kept objects and 32 sheets.
- No file imports, as in the other examples here.
