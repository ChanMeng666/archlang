# AF115 time per unit on main `0fe8f4526`

Each ratio compares median time per unit within one family and stage. A row is flagged
when the large/small ratio exceeds **K = 3**. All three runs flagged exactly the same
two rows, `OPENING_HEAVY/describe` and `STACKED_WALLS/compile`.

| Family | Stage | Medium / small (runs 1 · 2 · 3) | Large / small (runs 1 · 2 · 3) |
| --- | --- | ---: | ---: |
| BALANCED | resolve | 0.68 · 0.78 · 1.03 | 0.41 · 0.59 · 0.53 |
| BALANCED | compile | 0.97 · 0.99 · 1.08 | 0.80 · 1.07 · 1.05 |
| BALANCED | describe | 0.69 · 0.61 · 0.75 | 0.42 · 0.35 · 0.40 |
| BALANCED | lint | 0.88 · 0.67 · 0.85 | 0.62 · 0.55 · 0.64 |
| ROOM_HEAVY | resolve | 0.67 · 0.92 · 0.71 | 0.62 · 0.69 · 0.59 |
| ROOM_HEAVY | compile | 0.87 · 0.95 · 0.94 | 0.70 · 1.00 · 0.92 |
| ROOM_HEAVY | describe | 0.62 · 0.68 · 0.61 | 0.32 · 0.37 · 0.37 |
| ROOM_HEAVY | lint | 0.65 · 0.80 · 0.61 | 0.34 · 0.40 · 0.31 |
| OPENING_HEAVY | resolve | 0.72 · 0.64 · 0.61 | 0.66 · 0.70 · 0.62 |
| OPENING_HEAVY | compile | 1.26 · 1.18 · 1.15 | 0.99 · 1.09 · 1.07 |
| OPENING_HEAVY | describe | 2.59 · 2.65 · 1.77 | 5.86 · 7.09 · 5.78 |
| OPENING_HEAVY | lint | 1.22 · 1.12 · 0.86 | 0.90 · 1.17 · 1.01 |
| STACKED_WALLS | resolve | 0.78 · 0.96 · 0.78 | 0.32 · 0.41 · 0.30 |
| STACKED_WALLS | compile | 1.56 · 1.83 · 1.65 | 3.30 · 4.02 · 4.34 |
| LONG_LABELS | resolve | 0.13 · 0.15 · 0.29 | 0.03 · 0.02 · 0.03 |
| LONG_LABELS | compile | 1.22 · 1.41 · 0.89 | 1.51 · 2.01 · 1.73 |
| LONG_LABELS | describe | 1.75 · 1.44 · 2.40 | 1.62 · 1.49 · 1.14 |
| LONG_LABELS | lint | 0.80 · 0.69 · 0.74 | 0.20 · 0.24 · 0.26 |
| MULTI_STOREY | resolve | 0.98 · 0.82 · 0.53 | 0.44 · 0.64 · 0.57 |
| MULTI_STOREY | compile | 0.91 · 1.15 · 0.83 | 0.79 · 0.79 · 0.74 |
| MULTI_STOREY | describe | 0.29 · 0.78 · 0.53 | 0.26 · 0.65 · 0.33 |
| MULTI_STOREY | lint | 0.86 · 1.15 · 0.92 | 0.70 · 0.89 · 0.77 |

## Interpreting the flags

**`OPENING_HEAVY/describe`** kept four rooms and counted eight analysis steps at every
size. With that denominator fixed, the time per step grew at the same rate as total
time. From small to large, elapsed time grew roughly 6–7× while the element count grew
9.7× (104 to 1,004). Growth was sublinear over this range, so this row needs no
separate performance card.

**`STACKED_WALLS/compile`** includes the time spent joining walls but divides by
estimated drawing units alone. The compiler [meters wall joins](https://github.com/ChanMeng666/archlang/blob/0fe8f452682b016419a080f7b83632ce65ddddff/src/pipeline.ts#L266)
and enforces [per-storey and whole-plan limits](https://github.com/ChanMeng666/archlang/blob/0fe8f452682b016419a080f7b83632ce65ddddff/src/pipeline.ts#L312-L335).
As join work grows per drawing unit, the ratio rises because the denominator
omits those separately counted steps.

## No count at one or more sizes

- STACKED_WALLS / describe
- STACKED_WALLS / lint

## Coverage limits

These families cannot isolate the setup work in [RM9.184](../product-roadmap/cards.md#rm9-184).
None uses automatic dimension chains or outdoor polygons. In the cases that do place
room labels, the remaining setup grows alongside work the tool already counts.

An unflagged row can still contain uncounted work. When the unit count grows with
size, a fixed cost per call adds more time per unit to the small plan than to the
large one. That can push the large/small ratio down to K or below.
