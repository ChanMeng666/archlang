# Main-entrance fixtures

Plans that decide which door `describe().access.mainEntrance` names, and what the circulation and privacy
rules then judge from it. Each `.arch` file is a small plan with one deciding feature: a courtyard door, a
chamfered or rotated shell, a studio with a utility door, a back hall, a sealed balcony, a street-facing
bedroom, a basement entrance, a door wider or narrower than a threshold. A file name starts with a case
code (`c1`, `d1`, `n6`, `q7` …); a letter after the number marks a variant of that case, and a
`control-window` file replaces doors of the case with windows to show the doors were what mattered.

## Source and compiler version

The first plans were added with the main-entrance work (plan-soundness card PS0.10 and its reviews); later
ones came with later cards. `git log --diff-filter=A -- test/main-entrance-fixtures/<file>` names the commit
that added a file. The files carry no version stamp. To find the first release that contained a file,
take that commit's hash `<sha>` and run `git tag --contains <sha> --sort=v:refname | head -1`.

## Regenerate

Nothing is generated; the plans are edited by hand. The numbers derived from them are pinned elsewhere:

- `test/site-street-optional-byte-identity.test.ts` pins SHA-256 digests of several plans here.
- `test/rooms-tiling-probe.test.ts` pins this folder's row of storeys and refusals (`PINNED_ROWS`), so a
  new plan updates that row.

A moved digest is a finding to explain (`docs/testing.md` § 2–3), never a re-pin.

## Who reads it

- `test/main-entrance.test.ts` reads the folder (`FIX`).
- `test/level-aware.test.ts`, `test/finish-landing-wc-zone.test.ts` and
  `test/site-street-optional-byte-identity.test.ts` read single plans; `test/reachability-blind-spots.test.ts`
  and `test/rooms-tiling-probe.test.ts` walk the whole folder.
- `scripts/probe-rooms-tiling.ts` walks the folder for the tiling probe.

To list every reader, run `rg -l "main-entrance-fixtures" test scripts`.
