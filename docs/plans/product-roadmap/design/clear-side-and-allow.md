# One clear side, and what may stand in a clear zone (RM9.826)

Card RM9.826, from #2731. A design page only: it changes no source, ADR or rule. "Today" was run on
`main` at `c8ab0664f`. "Proposed" comes from a throwaway model that calls today's `readStrip`; it is
not in this PR.

**In short.** Add `left` and `right` beside `front` and `sides`, an `allow <kind> [within <mm>]` on any
clear zone (`allow any within <mm>` for any furniture, `allow door` for a door's swing), and an optional `reason "…"`. `allow` comes first and is useful alone. A plan that uses
none of them stays byte for byte as it is.

## 1. What is missing today

A double bed with `clear sides 750`, a bedside table each side of its head, and a wardrobe 600 mm
from its right side:

- Lint names the table (0 mm). It never mentions the wardrobe.
- `expect W_FURN_CLEAR_SIDES` is refused, because the code is `correctness`.
- A single bed in a corner always warns about the wall, because `sides` needs both.
- A door that opens across the zone always warns.

Two optional standards in England show why a plan needs to choose. Both are in Approved Document M,
volume 1, and apply only where planning asks for them:

| | M4(2), accessible and adaptable homes | M4(3), wheelchair user homes |
|---|---|---|
| Clear beside and at the foot of the main double bed | 750 mm (2.25b) | 1000 mm (3.35e) |
| Beside the other beds | one side only (2.25c, d) | one side only (3.35g, h) |
| May stand within 600 mm of the wall at the head | bedside furniture (Diagram 2.4, note 2) | any furniture (Diagram 3.9, note 1) |
| May stand anywhere in the zone | | a chair (Diagram 3.9, note 2) |
| A door opening across the zone | drawn in Diagram 2.4 | |

## 2. The form

```text
clear front|sides|left|right <mm> [allow <kind> [within <mm>] | allow any within <mm> | allow door]… [reason "…"]
```

```text
furniture double_bed at (2250,150) size 1500x2000 in r clear front 750 clear sides 750 allow bedside_table within 600
furniture bed at (150,150) size 900x1900 in r clear right 750 allow bedside_table within 600 reason "One side of a single bed"
```

`allow`, `within` and `reason` belong to the `clear` they follow. They are read as keywords only there.

## 3. `allow <kind> [within <mm>]`

**What it does.** A piece of that kind does not count as an obstacle in that zone. Everything else
still does.

**`within`** is a distance from the piece's back edge, towards its front. For a bed, that is from the
head. An allowed piece is passed over only if the part of it in the zone lies wholly inside that
distance. Without `within`, it may stand anywhere in the zone, as M4(3) lets a chair: `allow chair`.

The two diagrams measure their 600 mm from the wall behind the head. That is the same thing when the bed
touches the wall. For a bed 50 mm off it, the author would write `within 550`.

The bed of §1, right side, 750 mm asked for, `allow bedside_table within 600`:

| What stands on the right | Today | Proposed |
|---|---|---|
| Table by the head, 400 × 400 | 0, the table | 750, clear |
| The same table, and the wardrobe | 0, the table | 600, the wardrobe |
| Table ending exactly 600 from the head | 0, the table | 750, clear |
| Table ending 601 from the head | 0, the table | 0, the table |
| Table halfway down the bed | 0, the table | 0, the table |
| A `nightstand` by the head | 0, the nightstand | 750, clear: it is the same family |
| Table by the head, wardrobe just beyond it | 0, the table | 450, the wardrobe |
| Chest of drawers by the head | 0, the chest | 0, the chest |

**A kind, not an id.** A kind covers a second table and a renamed one. An automatic id changes when an
earlier piece is named. An id could be added later without changing this form.

**Which words.** Any furniture word, matched by family, so an alias counts. A misspelt word allows
nothing, so the warning stays. More than one kind: repeat `allow`, each with its own `within`.

**On `clear front`.** Yes, for example a bench at the foot of a bed. `within` is refused there, because
the front zone starts where the piece ends.

**`allow any within <mm>`.** Any furniture, on the same terms. `within` is required, since without it the
zone would ask for nothing. On the bed of §1, `allow any within 600` passes a wardrobe that ends 600 from
the head and reports one that ends at 601. With a wardrobe by the head and a chair halfway down, 400 mm
from the bed, it reports the chair, at 400.

**`allow door`.** A door's swing does not count in that zone; the wall the door is in still does. It
takes no `within`. With a door that opens to 500 mm from a bed's right side:

| On the right | Today | With `allow door` |
|---|---|---|
| The swing alone | 500, the swing | 750, clear |
| The swing, and a chair 600 mm from the bed | 500, the swing | 600, the chair |

`W_SWING_OBSTRUCTED` is untouched, so a door that hits the bed still warns. One catch: `furniture door`
and `furniture any` compile today, because any word is accepted as a kind. After `allow`, the two words
would always have the meanings above.

**The catalogue's own clearance is not lifted.** Today a `clear front` at least as deep as
`clearanceMm` replaces that check. With `allow`, that would let a plan silence `W_FURN_CLEARANCE` at a
WC. So a `clear front` with an `allow` leaves the catalogue check running.

## 4. `clear left` and `clear right`

**Whose left.** The piece's own: the left of its symbol at `rotate 0`, with its back at the top of
the page. `furniture … mirror` already uses the words this way: it "swaps the piece's left and right
and its back stays". For a bed, it is not the left hand of someone lying in it.

| Turn | `left` is this edge on the page | `right` |
|---|---|---|
| 0 | left | right |
| 90 | top | bottom |
| 180 | right | left |
| 270 | bottom | top |

- **`rotate`, `facing` and `against`:** the table reads the turn the piece ends up with, however it was given.
- **`mirror` on the piece:** swaps the two columns.
- **`place … rotate` and `place … mirror`:** the zone goes with the instance. `_mirror` and the final
  turn already carry all that is needed.

The model tried 96 arrangements: the piece at four turns, with and without its own `mirror`, in
instances at four turns, plain, `mirror x` and `mirror y`. A chair 300 mm off the bed's left was found
on the left each time, with the right clear.

**With `clear sides`.** `sides` with `left` or `right` on one piece is `E_FURN_CLEAR`: it states one
strip twice. `left` and `right` together are fine, and each keeps its own depth, `allow` and `reason`.

**ADR 0029** refused `left of` and `right of` because they need the target's frame. This needs only the
piece's own, which `front` already uses. The ADR would be amended to say so.

**The word is not new to the statement.** `against wall … side left` means a side of the wall. The guide
should say that the two differ.

## 5. `reason "…"`

Optional. It follows the same rule as on `expect`: a quoted text with at least one character that is
not a space. Each zone has its own, so a side that a standard asks for can be told from one that is only
good practice. It ends the warning:

> The bed in Bedroom needs 750 mm clear on its right, but the wardrobe leaves 600 mm (150 mm short). Reason given: One side of a single bed.

## 6. What is reported

- **Codes:** none new. `left` and `right` use `W_FURN_CLEAR_SIDES`, and the message says "on its left"
  or "on its right". On a turned piece, the hint also gives the edge on the page.
- **`describe()`:** `clear.left` and `clear.right`, shaped like `front`. A zone gains `reason` when one
  is written, and `allowed`, the ids of the pieces and doors it passed over. What was let through can always be seen.
- **Plan JSON:** `clear_left` and `clear_right` are numbers, like the two there are. `allow` and `reason`
  go in one new optional field, so the existing fields keep their type.

## 7. What this leaves alone

- The strips keep their shape (but see question 4).
- No category gets a default zone, or a default `allow`.
- `allow` does not cover walls or columns.
- An allowed piece or door is still checked for everything else.
- No turning circles or squares: a zone is a strip along one side.
- No `clear back`, and no zone that starts part of the way along a side.

## 8. What the implementing PR should have

1. `allow` first (`allow any` and `allow door` may follow), then `left` and `right`, then `reason`. They can be separate PRs.
2. A test for each row of §3 and each turn in §4, with the 96 arrangements as a law.
3. A WC with `clear front … allow chair`: `W_FURN_CLEARANCE` still fires.
4. The other readers of a clear zone kept in step: the hints for changing a door, `impact`, Plan JSON
   both ways, `fmt` and the generated grammars.
5. The byte-identity check over the corpus, taken before any code.

## 9. Questions for the owner

1. **May `allow` stand without a `reason`?** ADR 0041 rules out a reason-free `allow` for warnings.
   This one differs: it says what a zone is for, it silences no code, and `describe()` lists what it
   passed over. Recommended: **yes, optional**. If the ruling should hold here too, `reason` becomes
   required with `allow`, or the word changes.
2. **Is "the piece's own left" right, rather than a side of the page?** Recommended: **yes**. A page side
   would be wrong as soon as the piece is turned or its component is mirrored.
3. **Should `clear sides` with `clear left` be refused, rather than letting the more exact one win?**
   Recommended: **refuse**, as a zone written twice is today.
4. **Should the corner square between a side and the front have a card of its own?** With `clear front 750
   clear sides 750`, a chair in that square is silent today, though someone walking round the bed
   crosses it. Diagrams 2.4 and 3.9 both shade it as part of the zone. Counting it by default could change existing plans, so it would need a word of its own.
   Recommended: **yes, a separate card**.
