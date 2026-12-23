# TR47: does splitting the five slowest tests over the shards save a minute?

**No. Card TR47 closes without a split.** Modelled on the five newest green full CI runs, the split
changes the slowest Node 18 shard by −10 s (slower), the slowest Node 22 shard by +16 s and the whole
run by −56 s (medians; plus = faster). Measured 2026-12-23 at `main@541e1501`.

The reason: a shard runs three files at a time and starts the longest first, so its wall time is its
total work divided by three, not its longest file. In every run the slowest Node 18 and Node 22 shard
finished within 11 s of that division, so there is no idle time for a split to fill. A split moves
work between shards without reducing it.

## Runs

Pushes to `main` skip the shards when the train already proved the tree, so the runs are train PRs.
Train run 51341349152 is left out: its Node 18 leg failed.

Seconds of vitest wall time per shard, 1 to 7, the slowest in bold:

| Run | Node 18 | Node 22 |
|---|---|---|
| 51370097463 | **497**, 322, 497, 325, 447, 474, 456 | 297, 306, 273, 284, **433**, 289, 381 |
| 51363478999 | 306, **475**, 374, 475, 309, 471, 299 | 311, 247, 367, 252, **435**, 298, 379 |
| 51355625945 | 380, 302, 447, 365, **508**, 486, 423 | 388, 303, 231, 244, **399**, 375, 223 |
| 51348990901 | 376, 288, 412, 368, 393, 294, **442** | 302, **377**, 372, 289, 338, 298, 299 |
| 51331372385 | 373, 311, 352, 360, 399, 426, **462** | 291, 382, 337, 286, **428**, 280, 278 |

Seconds each file's tests took, runs in the same order (the shard is the same in every run and on both legs):

| File | Shard | Node 18 | Node 22 |
|---|---|---|---|
| `finish-sheet-degrade` | 3 | 186, 137, 177, 154, 135 | 95, 139, 87, 142, 127 |
| `cli-validate-next` | 1 | 95, 61, 74, 71, 74 | 57, 58, 73, 57, 56 |
| `keep-byte-identity` | 5 | 79, 56, 88, 72, 71 | 68, 68, 62, 54, 65 |
| `lint-corridor-drawn-inside` | 7 | 65, 41, 59, 61, 65 | 46, 47, 28, 37, 36 |
| `repair-no-worse` | 7 | 133, 85, 119, 131, 138 | 108, 104, 62, 83, 79 |

## What a split would save

Modelled seconds of the slowest shard, today → split, and the time from the first job's start to the
last working job's end with every job starting when it did:

| Run | Node 18 | Node 22 | Whole run |
|---|---|---|---|
| 51370097463 | 487 → 543 | 424 → 408 | 713 → 769 |
| 51363478999 | 466 → 568 | 426 → 406 | 631 → 728 |
| 51355625945 | 498 → 508 | 390 → 421 | 803 → 734 |
| 51348990901 | 434 → 413 | 369 → 395 | 648 → 583 |
| 51331372385 | 453 → 413 | 419 → 397 | 762 → 846 |
| **Median saving** | **−10** | **+16** | **−56** |

- **The two whole-run gains are chance.** Another number of parts reshuffles the files differently: with
  2, 3, 4 or 8 parts per file the median whole-run change is −10, −27, −67 and −18 s, Node 18 is −32 to
  −2 s and Node 22 is +1 to +16 s.
- **Node 18 and Node 22 rarely decide the end.** In four of the five runs a Windows shard finished last.
  Removing both legs entirely would bring the last working job forward by 54 s in one run and by nothing
  in the other four.
- **One figure passes a minute, and the split does not earn it.** If every runner were equally fast, the
  slowest Node 22 shard would drop by 75 s (Node 18: 27 s). Those seconds come from work leaving shard 5,
  whose files `test/.durations.json` underestimates. Refreshing that table alone gives 82 s (Node 18:
  33 s), and splitting after the refresh adds 2 s (Node 18: 1 s).

## Method and limits

- File times are vitest's own, from the job logs. The logs give import and collect time per shard only,
  so it is shared out over the shard's files by the recorded table.
- The model runs `assignShards` and `startOrder` from `test/sequencer.ts` on three workers. It puts every
  file in the shard it really ran in, in all five runs on both legs. Its slowest shard is 8 to 10 s
  under the measured one, because it leaves out process start.
- A file's time is its median over the runs, scaled by how fast each shard's runner was in that run.
  Runner speed varied from 0.64 to 1.52 times the median, which is most of the spread in the tables.
- The split modelled is 4 parts for `finish-sheet-degrade`, 2 for `lint-corridor-drawn-inside` and 3 for the
  others, all equal, each paying the file's import cost again, with table rows to match. That favours the split.
- The whole run also counts the Node 20 and Windows shards, which run the same files. Start times are held
  fixed; a split does not lower total runner time, so it would not free runners sooner.
- The refresh figures use a table made from three runs other than the one being modelled.
