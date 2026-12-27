# Which parts of a two-storey edit have been checked?

Run the example from the repository root after `npm ci` and `npm run build`.

```sh
node --import tsx tools/cross-storey/review.mjs
```

The command checks the [original](parent.arch) unchanged and reopens it from disk. Both readings
qualify. The host keeps the original (`ready: true`, `adopt: false`). No file is written. To try the
edit, use the same host with a staged copy in memory.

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
  The wall upstairs has the same id and falls outside that lock. A zero upstairs count means
  the preview compared level 2. A null count means the comparison gave no such evidence.
  Both desk rows then stay unverified. With coverage, the host checks the two placement ids,
  component and category in `describe`, and reports the file from `provenance`. A label
  shared by both desks establishes none of these. The brief allows turning a desk and does
  not specify its dimensions.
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
