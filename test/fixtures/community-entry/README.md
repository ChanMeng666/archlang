# Rehearse a community listing offline

Follow the [contributor guide](../../../CONTRIBUTING.md#list-correct-or-withdraw-a-community-project)
with two fictional requests. The project URLs use the reserved `.invalid` domain. The space
in `Pane Slip` makes it impossible to publish under that name on npm. The [two rows](community.json)
contain just the listings. The evidence below stays with each request.

Run both blocks from the repository root in Bash (Git Bash on Windows) with the repository
dependencies installed. Neither block contacts a project or runs its code.

## Read the requests

- **Room Slip.** Tess Example offers a public tool under CC0-1.0. Its README says to open
  the `describe` output for `flat.arch` to print the room IDs. The author names the example below in
  place of a picture. No compatibility report. The repository's Issues tab handles bugs.
  If work stops, the tag `slip-final` identifies the last copy for saved exports.
- **Pane Slip.** Perry Example offers an MIT package on npm. The release README identifies it
  as independent, unreviewed by ArchLang's maintainers and no compliance check. Its only
  ArchLang import is `describe` from `@chanmeng666/archlang`. The release example prints window
  widths from the same flat. The README points to the project's issue tracker and says support ended
  with tag `pane-final`. An optional author note pairs that tag with the exact ArchLang build in
  the project's lockfile and Node 22 for this example only. It says nothing about newer builds.

Inspect the [example plan](../../../tools/extend-without-fork/example/flat.arch)
with the local CLI. The room IDs are `living`, `bed`, `bath` and `hall`. The window widths are
1800 and 1200 mm. This checks the inputs to both examples without running either project.

```bash
npm run cli -- describe tools/extend-without-fork/example/flat.arch --json --select rooms,windows
```

## Preview the changes

This block uses the JSON formatter behind `npm run gen:doors` on an in-memory copy with only
the two fictional rows. The map stands in for the public sources. A missing key simulates a
failed lookup.

```bash
node --import tsx --input-type=module <<'JS'
import { readFileSync } from "node:fs";
import { loadCommunity, servedJson } from "./scripts/community-list.ts";

const { community: [tool, pkg] } = JSON.parse(readFileSync("test/fixtures/community-entry/community.json", "utf8"));
const copy = { ...loadCommunity(), official: [], community: [] };
const preview = (...community) => JSON.parse(servedJson(JSON.stringify({ ...copy, community }))).community;
const old = { ...tool, page: tool.page + "-old", source: tool.source + "-old" };
const sources = new Map([
  ["https://github.invalid/example/room-slip", { author: "Tess Example", licence: "CC0-1.0" }],
  ["https://github.invalid/example/pane-slip", { author: "Perry Example", licence: "MIT" }]
]);
const [stale, incomplete] = preview(old, { ...pkg, licence: undefined });
const [first, second] = preview(tool, pkg);
console.log("source", sources.has(stale.source), "corrected", sources.get(first.source).author === first.author);
console.log("licence", incomplete.licence ?? "missing", "corrected", second.licence === sources.get(second.source).licence);
console.log("submit", first.name, first.licence, second.name, second.licence);
const renamed = { ...tool, name: "Room Ticket", use: "Open the export in Room Ticket" };
const [ticket] = preview(renamed, pkg);
console.log("rename", ticket.name, ticket.use, "same source", ticket.source === first.source);
const wrong = { ...pkg, what: "Reports window heights." };
console.log("correct", preview(wrong)[0].what, "=>", preview(renamed, pkg)[1].what);
console.log("withdraw tool", preview(pkg)[0].name, "remains");
console.log("withdraw package", preview().length, "left", "saved", first.name, second.name);
JS
```

Treat the previews as drafts. The formatter passes through a stale address and even a missing
licence. Here Tess confirms the old link moved to the public repository in the map. Verify the
author there before correcting the link. Without that evidence, leave the request pending.
Perry supplies the missing MIT licence before listing. Check it against the source.

Tess then changes the display name to Room Ticket at the same address. Update both the name
and start instructions. Perry points out that the report shows widths, as the example confirms.
Correct the description.

Finally each author requests withdrawal. Check that the requests came from the projects' own
accounts. After the first request only Pane Slip should remain, then neither project. Both
entries had no picture, so there is no image file to remove. The saved entries still identify
the old projects. To reproduce old work, use the archived builds and inputs. Without those
builds the earlier result remains unverified.
