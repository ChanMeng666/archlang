# RM9.923 review tables (not for merge)

Old is `main` at `92e5dd90c`. New is `claude/rm9.923-grid` at `39254147b`: F1, F2, F5 and F6.
No pinned value and no PROPOSED line below is changed in the branch yet.

- `pinned-values.tsv`: the 262 digests that move, one line each: finding, file, line in the branch, old, new, how many
  test rows read it. Each finding was put on `main` alone and measured. Where one finding moves a value, it lands on the
  same new value as all four together. `F2+F6` and `F1+F2` mean that either alone moves it.
- `test-rows.tsv`: the 1,041 test rows that read those digests. The new value is cut to 12 digits.
- `hand-written.tsv`: expectations written by hand, with the reason for each. `in the branch` is done, `PROPOSED` is not.
  `hand-written-proposal.patch` is the PROPOSED part as a patch. It was tried on the branch, where it is green.
- `circulation-numbers.tsv`: each changed value of `describe().circulation`, 474 in 51 of 738 files.
- `overlay-changes.tsv`: the SHA-256 of the circulation overlay in the 73 files where it moves. It is opt-in: no
  drawing without it moves.
- `replaced-findings.tsv`: each `W_PATH_TOO_NARROW` no longer reported, its doors, and the finding that names them now.
- `entered-rooms.tsv`: the ten rooms that gain `W_ROOM_NO_CLEAR_PATH`, and what stands in each doorway.
