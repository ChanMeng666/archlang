---
paths:
  - "eval/**"
  - "dataset/**"
  - ".github/workflows/eval-l2.yml"
---

# Eval harness and dataset

The owner rulings (T3's one live run and its bounds, judge comparability, the frozen rubric, the paid
owner-only commands, HF uploads) are `docs/agents/iron-laws.md` § Eval & dataset; building and
uploading the dataset is `dataset/README.md`.
- Never dispatch `eval-l2.yml`; CI runs the offline `eval:ci`.
- `eval:fidelity` has its own corpus and scorecard: never compare it with `eval:ci`, nor
  `eval:fidelity-live` with either or with the L0 baseline.
- The dataset stays disjoint from the eval corpus and goldens; `dataset/` imports only
  `../src/index.js` (`test/dataset.test.ts`). `dataset/out/` is gitignored and HF-only.
- The `model-authoring` config is one-shot model replies, CC0 with the provider note in
  `dataset/CARD.md`, never promoted as training data.
