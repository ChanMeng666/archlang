# Can the guest bed change?

The [original](parent.arch) has one 1500 × 2000 mm bed on level 1. Run the four
trials from the repository root after `npm ci` and `npm run build`.

```sh
node --import tsx tools/bed-review/review.mjs
```

The command prints JSON and writes no files. With no arguments it runs the four
trials below and exits with **1** because `narrow` violates the width requirement.

| Trial | Host agreement | Bed in the proposed file | Original retained | Decision |
| --- | --- | --- | --- | --- |
| `original` | `keep` | `west.guest`, unchanged | Yes | Keep the file |
| `narrow` | `replace` | `west.spare`, 1000 mm wide | No | Refuse. One bed meets the count but falls short of 1400 mm |
| `replacement` | `replace` | `west.spare`, 1500 mm wide | No | Accept the replacement |
| `resized` | `width` | `west.guest`, 1000 mm wide | Yes | Accept the width edit |

Pass one trial name to print just that report. The additional `relabeled` trial
changes the original label from `床` to `Sofa - remove` under `keep`. It needs a
manual check and leaves the original in place.

```sh
node --import tsx tools/bed-review/review.mjs original
node --import tsx tools/bed-review/review.mjs narrow
node --import tsx tools/bed-review/review.mjs relabeled
```

| Exit code | Meaning |
| --- | --- |
| 0 | Passed (`original`, `replacement`, `resized`) |
| 1 | At least one clause was violated (`narrow`) |
| 2 | Usage error, including an unknown name or more than one argument |
| 3 | No violation found, but evidence needs review (`relabeled`) |

The host chooses one of three fixed agreements. Each permits leaving the original
alone. Only `replace` permits a different bed. Its minimum width is fixed at
1400 mm inclusive in [review.mjs](review.mjs). Passing a `minimum` option is an
error. Only `width` permits changing the original's width. All three preserve the
2000 mm depth and placement. A successful scale operation grants no permission.

## Try the boundary

```js
import { readFileSync } from "node:fs";
import { openGrant } from "./tools/bed-review/review.mjs";

const source = readFileSync("tools/bed-review/parent.arch", "utf8");
const original = { source, revision: 1 };
const file = {
  source: source.replace("id=guest", "id=spare").replace("1500x2000", "1.4m x 200cm"),
  revision: 2,
};
const review = openGrant(file, { agreement: "replace", expires: 10, choose: true });
const { report, draft } = review(original, file, 9);
console.log(report.checked.rows, report.adopt, draft.revision);
```

At 1400 mm this prints a passing width row, `true` and `2`. Try `139.99cm x 2m`
in a fresh run. At 1399.9 mm the width row fails and the host returns revision 1.
Changing the file after calling `openGrant` invalidates the selection, even at the same revision.

## Read the report

- Like the [cross-storey example](../cross-storey/README.md), the host reports each clause
  as `satisfied`, `violated` or `unverified`. An unverified row gives a reason and a next
  step. Every row counts toward the decision. The operation row covers the host's permission
  for that kind of edit. A permitted replacement can still fail the width row.
- `checked.retained` records whether the drawing still identifies the original.
  The reader checks level, written id, instance, component, category and entry-file origin.
  A new id counts as a replacement. A different component can replace
  the bed even when the ordinary diff is empty and the lock passes. A physical swap that
  leaves all these facts unchanged cannot be inferred from a drawing.
- When the resolved label changes, a separate `label` row gives `measured.before`
  and `measured.after`. A missing label is `null` and an empty label is `""`.
  Under `keep` the row is `unverified` even when the bed's identity and dimensions
  still match. Under `replace` and `width` this row is informational and passes.
- The lock row shows the raw `impact` lock result. An expected disappearance and appearance
  or resize can pass that row. The host separately checks position, orientation, mirroring
  and placement details because a resize can hide a second change. Width and depth come
  from `resolvePlan` in plan axes, in mm, after checking that the statement specifies
  `size`. A catalogue default alone leaves the dimensions unverified.
- `unchecked.topics` lists limits on every report. For an identified bed,
  `unchecked.otherElements` counts the other resolved elements and shows up to four
  examples. It is `null` when the bed could not be identified. A wall or sofa can
  overlap the bed even in a passing trial. This review does not test for collisions.
- As in the [editor grant](../editor-host/grant.mjs), the host supplies the clock,
  expiry and choice permission. It pins the original and the selected text and revision.
  File records contain only `source` and `revision`. A candidate cannot sign its own
  approval. `keep` is the default. The clock must be strictly below `expires`. Even a
  qualified trial needs `choose: true` to become `ready`. Only a ready change replaces
  the returned in-memory `draft`. There is no write permission.

This example checks one bed in a single entry file with one explicit level numbered 1.
Use a written furniture id at level scope or in a single placement. Multiple beds, loops
around the bed or its placement, nested placements and incomplete comparisons require
manual review. Each inventory is limited to 64 entries and each file to 65,536 UTF-16
code units. The report clips long names and labels to 96 code units for display.
Other objects, room usability and whole-plan approval are outside this check. See the
[paired tests](../../test/tools-bed-review.test.ts) for the counterexamples.
