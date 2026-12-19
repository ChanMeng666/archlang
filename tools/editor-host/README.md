# editor-host

A minimal host for an editor that embeds ArchLang: a document whose source the author keeps
changing, a drawing beside it, and a check. The host has three questions to answer for each
revision, and it must not answer them wrong: **can it be drawn**, **did the check finish**, and
**what is left to handle**. `host.mjs` answers them from the public `compile()` and `lint()` alone,
and keeps each revision's source, compile, drawing and check results together. The design case it
follows is [editing a door in a document](../../docs/plans/product-roadmap/design/agent-design.md#editor-host).

Written against this repository's source after `@chanmeng666/archlang` 1.74.1; it uses only
`compile()` and `lint()`. Copy `host.mjs` into your own project and install the package beside it:

```sh
npm install @chanmeng666/archlang
node host.mjs example/1-valid.arch example/2-unclosed.arch example/3-empty.arch example/4-notes.arch
node host.mjs --no-check example/1-valid.arch
node host.mjs --locale zh example/names/habitacion.arch
```

Each file is the next revision of one document. The command prints one line per revision and exits
0 only when the last one is `clean`. What it prints is in `example/session.txt` and
`example/session-no-check.txt`.

## The four states

| State | When | What the editor shows |
|---|---|---|
| `cannot-draw` | `compile()` returned an error, or no SVG | The last drawing, marked with the revision it came from, as a reference only. The new source stays in the editor to copy out |
| `unchecked` | Drawn, but the check did not run: none is available, or it failed part way | The drawing; no pass |
| `needs-attention` | Drawn and checked, and the compiler or the check returned a diagnostic | The drawing, and each diagnostic's code, byte span, storey and file |
| `clean` | Drawn and checked, and neither returned anything | The drawing |

The state is read from each diagnostic's `severity` and from whether a step ran, never from a
message's words: messages are prose and change between releases. The host keeps each diagnostic
whole, as returned. Its list of what to handle names the `code`, `severity`, byte `span`, `level`
(a multi-storey plan reports a shared problem once per storey) and `file` (set when the span is in
an imported file, not in the editor's buffer: never paint it over the editor's text).

**`clean` means `lint()` returned nothing, not that every rule applied.** A rule about bedrooms
judges only a room whose use is known. A room whose label names no use, and that writes no `uses`,
is outside those rules, and `lint()` says nothing about it (see the name table below). `lint()`
does not report what it skipped; `lintWithCoverage()` does, but this example keeps to `compile()`
and `lint()`.

## Traps this host avoids

- **`lint()` returns `[]` for a plan that does not resolve.** It checked nothing, so that empty
  list is not a pass. The host does not run the check on a revision that cannot be drawn, and
  records `check.ran: false`, `diagnostics: null`, never `[]`.
- **An empty plan draws.** `plan "x" {}` compiles with `W_EMPTY_PLAN` and `lint()` returns `[]`.
  The compile warning stays in the list of what to handle; the check's empty list does not erase
  it. An empty file cannot be drawn (`E_PARSE`), and it keeps its `W_EMPTY_PLAN` too.
- **A stale drawing is not the new draft.** When a revision cannot be drawn, `viewOf()` still
  returns the last drawing, with `fromRevision` and `current: false`, so the screen can say so.
- **Nothing throws a draft away.** A broken or empty source, a check that throws, or a `compile`
  the host passes in that throws, each give a record with the source kept as it was typed. (The
  command itself still fails on a file it cannot read, or a package that does not load.)

## A room with no window, under different names

The check reads a room's use from its label when the plan does not say it with `uses`. Only the
name changes in `example/names/`; the room has no window in all four.

| File | Label | What `lint()` returns |
|---|---|---|
| `room.arch` | `Room` | nothing: no use is read from the name |
| `habitacion.arch` | `Habitación` | `W_BEDROOM_NO_WINDOW` and `W_ALIAS_MATCH`: read as a bedroom, and flagged as a guess |
| `estancia.arch` | `Estancia` | nothing: no use is read from the name |
| `estancia-uses-bedroom.arch` | `Estancia`, `uses bedroom` | `W_BEDROOM_NO_WINDOW` only |

The host shows the difference as returned. `Room` and `Estancia` read `clean` because no rule
about bedrooms looked at them, not because the room passed one. The use guessed for `Habitación`
is kept: `W_ALIAS_MATCH` carries a fix that writes `uses bedroom`. To get the same answer for every
name, the author writes the use; the host does not hide the bedroom warnings to make the rows
agree.
Switching the host's own language (`--locale`) changes only its state words: the source, the codes,
the spans and the state are the same in every language.

## Changing one door's width

`edit.mjs` adds one narrow edit to the same host: set one number, see what it reaches, then cancel,
confirm or take it back. It uses the public `applyLetOverride()` to make the candidate and
`impact()` to compare it with the original, and `host.mjs`'s `runRevision()` to draw each side.

```sh
node edit.mjs --set front_w=1000 --target d_front --protect d_inner example/doors/independent.arch
```

The command previews each file and never writes; `example/doors/session.txt` is what it prints for
the six files there. Writing is `openEditor(store)`'s, over a store the host owns
(`{ read(), write(text) }`): `preview(request)`, `view("original" | "candidate")`, `cancel()`,
`confirm()` and `revert()`. Only `confirm()` and `revert()` write, once each.

**What it can write.** One door's width, set by one top-level `let` whose value is one numeric
literal, which that door alone reads. The door changes by its width only: `impact()` calls it a
resize, its `describe()` row keeps every other field, and its drawn opening (the scene node
`compile(…, { annotate: true })` tags with its id) widens by the same amount at both jambs, so it
does not move. `impact()` calls a door whose position reads the width (`at (600 + front_w / 2)
from start`) a resize all the same; the jambs tell it apart. Every protected element is checked by
`impact()`'s lock and unchanged; nothing else changes or holds still; no `keep` breaks, names the
door, appears or vanishes; and neither `impact()` nor the candidate's own compile and check report
anything new. The source then differs from the original only in that number.

**How it finds the number.** `applyLetOverride()` returns the new text and the old and new value,
but no offset. The host compares the original and the candidate: their common start and common end
bound a window, and only the placements of the old value that this window allows are tried, each
checked against both whole texts. A placement that is not unique is refused. The old and the new
value must hold no blank and no comment (the override's own check lets a comment through, since
the lexer drops it), and the override must take the old value back as a numeric literal, giving
the original byte for byte. In `example/doors/independent.arch`, the first of two 900 mm doors
becomes 1000 mm and the second stays 900 mm, in LF or CRLF; a Chinese comment and the same number
in other text stand ahead of the parameter, so a search for the first `900` would edit a comment.

**What it will not write**, and why (`REASONS` in `edit.mjs`, read from codes, ids and grades,
never from a message's words). Each leaves the document untouched:

- `shared.arch`, where both doors read `front_w`: `also-changes d_inner`, and
  `protected-changed d_inner` when it is protected.
- `reassigned.arch`, a name that is not a top-level `let`, or a value that is not a number:
  `not-a-parameter`, with `applyLetOverride()`'s `E_SET_OVERRIDE`.
- The value the parameter already has: `no-change`.
- `comment-in-value.arch` (a comment between `=` and the number), an expression (`2 * 450`,
  `2*450`), or a new value given with a comment (`1000 # x`): `not-only-the-number`.
- A width the wall cannot take (`4000`): `candidate-cannot-draw` and `new-diagnostics`, with
  `E_OPENING_NIB`.
- `kept-equal.arch` (`keep equal width d_front d_inner`): `keep-broken`, and for a hard keep also
  `new-findings W_KEEP_VIOLATED`. A soft or advisory keep is refused too: `impact()` reports a
  broken keep under `keeps`, not under `diagnostics`. A keep that still holds but names the door
  is `keep-touched`.
- An element that reads the parameter but holds still (a window `max(front_w, 1200)` wide):
  `scope-unproven`.
- A parameter the target does not read: `target-unchanged`. A target that is not a door, or that
  changes other than by its width: `not-a-door-width`. A door that moves as it widens:
  `door-moved`.
- A `keep` inside an `if` that reads the parameter, so the edit adds or removes it:
  `keep-added-or-removed`.
- A request with no target, a target that is also protected, or a `protect` that is not a list of
  ids: `request`.
- An original that does not draw: `original-cannot-draw`. `two-storey.arch`: `multi-storey`.
- The document changed after the preview, even with the same widths, or after the confirm:
  `stale`, and the later text stays.

**View-only plans.** A plan the host can draw but not write in is still shown: one that has
`level` blocks (`impact()` compares the lowest storey only, so it cannot show that the upper door
reads the same parameter), one whose door width is not a top-level numeric `let`, or one where the
number cannot be replaced alone. This is an example of one narrow edit, not an editor for the
whole language.

**Getting the original back.** Every preview keeps the original verbatim (`preview.original`, and
the `original` side of `view()`). After a confirm, `revert()` writes it back byte for byte, from
the editor's own copy (not the object `confirm()` returned, which the host may change), but only
while the document still holds what the confirm wrote; if it has changed since, `revert()` writes
nothing and returns the original to copy out. A missing or malformed preview or commit is refused
(`nothing-to-confirm`, `nothing-to-revert`), never thrown.

## What an edit does to the diagnostics

Before a confirm, every preview with a candidate carries `preview.diagnostics`, the list
`changes.mjs` makes (`diagnosticList(original, candidate)`; `presentDiagnostics()` gives its lines,
and `node edit.mjs --list …` prints them under each file; `example/changes/session.txt`). It
pairs nothing itself: its entries are `impact()`'s own `diagnostics`, and what is unchecked is
each draft's own `lintWithCoverage()` coverage.

- **New**: `impact()`'s `broke`, each in the candidate draft, with the object (room, door, …) it
  names and its storey.
- **Fixed**: `impact()`'s `healed`, each in the original draft.
- **Unchanged**: a count only. `impact()` reports how many, not which, so no code is listed.
- **Unchecked**: per draft, the rule families that did not fully run and why, and the rooms with
  no use.

In `example/changes/two-bedrooms.arch`, moving the window from Bedroom A to Bedroom B lists
`W_BEDROOM_NO_WINDOW` once as new (Bedroom A, in the candidate) and once as fixed (Bedroom B, in
the original). Both drafts hold the same codes the same number of times, so a count by code would
see nothing; the list does not net them out.

When the list cannot say that much, it says why (`NOTES` in `changes.mjs`), keeps both drafts'
compile and check results as returned (`raw`), and lists nothing as new, fixed or unchanged
(`null`, never an empty list). The preview is then refused (`diagnostics-not-compared`): an empty
list is never a pass.

- `not-resolved`: a draft does not parse or resolve (a width the wall cannot take).
- `check-skipped`: a draft's check did not run. `check-truncated`: it failed part way, or a
  budget cut a rule family short.
- `rules-differ`: the drafts were checked by different rules, or by rules other than the ones
  `impact()` compares with (a host that kept the original's result from an older release).
- `unpairable`: a diagnostic cannot be tied to one object. `shared-statement`: its statement
  draws several elements (`example/changes/row.arch`, two bedrooms from one `for`: `impact()`
  names both by the statement, so the window's move reads as unchanged). `same-span`: its draft
  returns it twice at one span (`example/changes/shaft.arch`: moving the ground floor's flight
  files the warnings on the upper storey's copy). `no-element`: a plan-level diagnostic with no
  span (`W_NO_ENTRANCE`); it is still listed, with no object, and the list still stands.
- `coverage-changed`: the drafts' checks skipped different things; the preview is refused.

A check is `{ rules, run(source) }` per draft (`previewEdit(source, request, { checks })`,
`openEditor(store, { checks })`); absent, it is the package's `lintWithCoverage()`; `null` means
none.

## What this does not do

- It does not edit anything but one top-level number, as above.
- It does not check that a brief's requirements are met; that is another report.
- Imports come from `@chanmeng666/archlang` only: `host.mjs` takes `compile` and `lint`,
  `edit.mjs` takes `applyLetOverride`, `compile`, `describe` and `impact` (and `host.mjs` and
  `changes.mjs`), and `changes.mjs` takes `compile`, `impact` and `lintWithCoverage`. No editor,
  no reformatting of the plan, no Plan JSON.

`test/tools-editor-host.test.ts` holds the session output, the four states, the stale-drawing
reference, the traps above, records with a failure cleared (each caught by an independent run of
`compile()` and `lint()`), messages that are never read, storey levels, the name table and the
language switch; `test/tools-editor-host-edit.test.ts` holds the edit above, and
`test/tools-editor-host-changes.test.ts` the list of what it does to the diagnostics. Under
vitest the package name resolves to `src/index.ts`. The case that runs `host.mjs` as a process
needs a build (`dist/`) and is skipped without one; the case that runs `edit.mjs` as a process
runs the source through tsx, so it needs no build. Nothing here is part of the npm package, and
the core never reads it.
