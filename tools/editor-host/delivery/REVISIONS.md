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
- Exit code 1 means there is something under `To settle first`, or that the sheet differs. A check that did not run
  stands under `Still to check` and does not change the code. Exit code 2 means a wrong command, or a file that cannot be read.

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
| `unpaired` | Objects without an id of their own that only one draft has. They are never paired by the number the compiler gave them |
| `quantity` | A [quantity](README.md#the-quantities-row-by-row) that moved or is not known. A total whose parts moved is listed with the parts |
| `keep` | `same`, `changed` or `not compared` |
| `warning` | Every warning of the new draft, and those that went. One that stood before still has its row |
| `check` | What the record says of this very draft: `passed`, `failed`, `not run` or `unknown` |

`cause.how` says why a change is there:

| `how` | Meaning |
|---|---|
| `asked` | The brief asks for just this, from and to |
| `follows` | It comes from a change in another line, or the parent gives the same value once the parameters asked for are set |
| `unexplained` | Its own line is the same, and what moved it is not known |
| `not asked` | Nobody asked. It stands under `To settle first` |

`last_checked` keeps the text to go back to: this draft if every check in the record passed, else the last one that
did, else the parent. It is not an approval either.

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
| What was asked for did not happen | `asked-not-done` |
| The text is not the one the host selected, though it draws the same | `not-the-selected-draft`, and the draft stays a candidate |
| The brief names an object or a field that is not there | `keep-not-compared`, never `same` |
| A leaf turns into the other room while its words stay | A `swing` row, read from the open leaf |

## Limits

- It reads the two texts. It measures no site and opens no PDF, and the sheet has a `not run` row for each.
  The receipt for the issued PDF is kept outside it.
- It compares what the drawing holds. A line that changes none of that, such as a comment, is listed by its number only.
- If the walls made by `walls from rooms` change because its own line did, that is `not asked`. The brief cannot name that line.
- Up to 2000 objects in a draft, and the limits of the quantities. A brief has up to 200 changes, 200 kept objects and 32 sheets.
- No file imports, as in the other examples here.
