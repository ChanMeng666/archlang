# Which parts of a two-storey edit have been checked?

Run the example from the repository root after `npm ci` and `npm run build`.

```sh
node --import tsx tools/cross-storey/review.mjs
```

This is a **no-change demo**. The command selects the [original](parent.arch) and reopens that
same file from disk. Both readings should qualify, so the host keeps the original
(`ready: true`, `adopt: false`). The command prints the report and exits with status 0 only when
`ready` is true. A failed check or readback gives status 1. No file is written.

To try an edit, use the same host with a staged copy in memory.

```js
import { choose, parent } from "./tools/cross-storey/review.mjs";

const chosen = { revision: 2, source: parent.replace("4500", "5000") };
const review = await choose(chosen);
const saved = structuredClone(chosen);
const { report } = await review({ canSave: true, read: () => saved });
console.log(report.checked.rows, report.readback.rows, report.adopt);
```

West gains 500 mm. Its shorter clear span grows from 4320 to 4820 mm after deducting half of
each wall thickness (120 and 60 mm). The opening moves to x = 5000 mm. Its centre stays at
y = 4000 mm and the jambs at 3550 and 4450 mm. The host reads the opening on the vertical
partition, independently of the drawn door leaf.

## Reading the evidence

The host calls `choose` when a person selects a version. It keeps the original file, the four
instructions and the selected files and revision outside the delivery. Each call to `review`
checks the chosen source and calls the host's `read` to obtain the revision, source and any
`imports` actually received. A host with imported modules must reopen those files too.
When reopening a session, the host can pass its stored `original` (source and imports) to
`review`. Both readings check it against the seal made at selection. A rewritten original stops
the review and leaves the recovery copy intact.
`canSave` records the host's capability. It grants no permission to overwrite a file.

- The [agreement reader](../../packages/web-component/examples/streamdown/src/recheck.ts)
  seals the commission, records the selection and remeasures the room. Its result for the
  written minimum is separate. Lowering the written 4320 to 4000 fails that clause even
  with 4320 mm available. Pass an earlier `receipt` to compare it with the fresh one. A
  stale receipt blocks adoption. The portable receipt omits import hashes, so on a plan
  with imports always request a fresh check without that receipt.
- The [editor host](../editor-host/README.md) separates drawing and diagnostics. The example
  uses its revision record and plan skips with the imported files available to the compiler.
  `check: false` models an unavailable check. A 20000 mm opening or a centre at y = 7900 mm
  can draw with warnings. A negative width parses and fails with `E_DOOR_WIDTH`.
- `impact` checks the explicit ground-floor `shell` lock even with zero ordinary changes.
  The wall upstairs has the same id and falls outside that lock. A zero count requires a comparison
  of that storey on both sides. A room whose net area changed while its outline did not counts as one.
  Missing coverage gives `null` for that count. The total for
  `newFindings` needs diagnostics and keeps on both storeys because it includes broken keeps.
- Without upstairs coverage both desk rows stay unverified. With coverage, the host checks
  the furniture id, placement, component name and category in `describe`. A shared label
  establishes none of these. The file from `provenance` is informational. Neither the component
  definition nor its source file is compared with the original. A desk can turn, change size
  or move into an imported module and still meet this brief. Once selected, the entry file
  and imports must match the delivery.
- The host inspects up to 64 entries per inventory (walls, resolved elements, furniture or
  provenance). A larger inventory leaves its clauses unverified, even if a matching id appears
  early. Each unverified clause gives a reason and a next step. The display shows up to eight
  diagnostics with the total count and four examples per list of gaps or file differences.
  The decision uses the full checks.

The return value keeps the existing agreement receipt and the draft to continue from separate
from the display. `ready` requires a current check, save capability and a matching readback
that independently qualifies. Otherwise `draft` holds the original. The [paired tests](../../test/tools-cross-storey.test.ts)
also exercise a reader that compares only the identical ground floors while one upstairs desk
is gone. The full reader names the missing desk.
