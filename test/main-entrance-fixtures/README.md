# Main-entrance fixtures

Plans that decide which door `describe().access.mainEntrance` names, and what the circulation and privacy
rules then judge from it. Each `.arch` file is a small hand-written plan with one deciding feature: a
courtyard door, a chamfered or rotated shell, a studio with a utility door, a back hall, a sealed balcony,
a street-facing bedroom, a basement entrance, a door wider or narrower than the threshold. A file name
starts with a case code (`c1`, `d1`, `n6`, `q7` …) and a suffix such as `c` or `b` marks a control or a
variant of the case before it. A `control-window` file is the same plan with the door made a window, to
prove the door was what mattered.

## Source and compiler version

Every plan was written for the main-entrance work (plan-soundness card PS0.10 and its reviews), from
measurement with the CLI. The files carry no version stamp. To find which release first compiled a
file, run `git log --diff-filter=A --format=%h -- test/main-entrance-fixtures/<file>`, then
`git tag --contains <sha>` and take the earliest tag.

## Regenerate

Nothing is generated; the plans are edited by hand. The numbers derived from them are pinned elsewhere:

- `test/site-street-optional-byte-identity.test.ts` pins SHA-256 digests of several plans here.
- `test/rooms-tiling-probe.test.ts` pins this folder's row of storeys and refusals (`PINNED_ROWS`), so a
  new plan updates that row.

A moved digest is a finding to explain (`docs/testing.md` § 2–3), never a re-pin.

## Who reads it

- `test/main-entrance.test.ts` reads the plans named by each case.
- `test/level-aware.test.ts`, `test/finish-landing-wc-zone.test.ts`, `test/reachability-blind-spots.test.ts`
  (walks the whole folder), `test/site-street-optional-byte-identity.test.ts` and
  `test/rooms-tiling-probe.test.ts` read plans or the folder.
- `scripts/probe-rooms-tiling.ts` walks the folder for the tiling probe.

To list every reader, run `rg -l "main-entrance-fixtures" test scripts`.
