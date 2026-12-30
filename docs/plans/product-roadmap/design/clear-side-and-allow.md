# One clear side, and what may stand in a clear zone (RM9.826)

Card RM9.826, from #2731. A design page only: it changes no source, ADR or rule. "Today" was run on
`main` at `c8ab0664f`. "Proposed" comes from a throwaway model that calls today's `readStrip`; it is
not in this PR.

**In short.** Two steps, each useful alone:

1. `allow <kind> [within <mm>]` after `clear front` or `clear sides`.
2. `clear left` and `clear right`.

`allow any`, `allow door` and `reason` are for later (§5). A plan that uses none of these stays byte for
byte as it is. The owner's decisions are in §9.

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

Step 1, then step 2:

```text
clear front|sides <mm> [allow <kind> [within <mm>]]…
clear front|sides|left|right <mm> [allow <kind> [within <mm>]]…
```

```text
furniture double_bed at (2250,150) size 1500x2000 in r clear front 750 clear sides 750 allow bedside_table within 600
furniture bed at (150,150) size 900x1900 in r clear right 750 allow bedside_table within 600
```

**When the words are read.** `allow` and `within` belong to the `clear` they follow. Each is read as a
clause only on the same line as the token before it, and never before `=` or `(` (`isClause` in
`src/clause-order.ts`). So `allow = 5` and a component called as `allow()` keep their meaning, on that
line or the next. `within (600)` is not read as the clause: write the number without parentheses.

**What is an error:**

| Written | Why |
|---|---|
| `allow` with no kind after it, or `allow within 600` | the kind is missing |
| `allow label`, or any other clause word of `furniture` | a clause word is not a kind |
| `allow any`, `allow door` | kept for §5; as kinds they would change meaning later |
| `allow bedside_table allow nightstand` on one zone | one kind twice: they are the same family |
| `within 0`, or a negative or non-finite number | it needs a positive distance |
| `within` on `clear front` | the front zone starts where the piece ends |
| `allow` without a `clear` before it | there is no zone to allow it in |

`mirror` is both a clause word and a catalogue kind. It is refused with the others, so `allow mirror`
is an error for now. It could be let in later without changing a plan that compiles.

## 3. `allow <kind> [within <mm>]`

**What it does.** A piece of that kind does not count as an obstacle in that zone. Everything else
still does.

**`within`** is a distance from the piece's back edge, towards its front. For a bed, that is from the
head. An allowed piece is passed over only if the part of it in the zone lies wholly inside that
distance. Without `within`, it may stand anywhere in the zone.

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

**Which words.** Any furniture word but those §2 refuses, matched by family, so an alias counts. Families
stay separate: `chair` does not cover `office_chair`, `outdoor_chair` or `armchair`. A misspelt word
allows nothing, so the warning stays. For more than one kind, repeat `allow`, each with its own `within`.

**On `clear front`.** Yes, for example a bench at the foot of a bed: `clear front 750 allow bench`.

**The catalogue's own clearance is not lifted.** ADR 0029 §4 says that a piece whose `clear front` is at
least its catalogue clearance is "judged by `W_FURN_CLEAR_FRONT` alone". With `allow`, that would let a
plan silence `W_FURN_CLEARANCE` at a WC. So a `clear front` with an `allow` leaves the catalogue check
running, and the implementing PR amends that sentence. Both codes may then report the same obstacle, as
they can today when the declared depth is the shallower one.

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
strip twice. `left` and `right` together are fine, and each keeps its own depth and `allow`.

**ADR 0029** refused `left of` and `right of` because they need the target's frame. This needs only the
piece's own, which `front` already uses. The ADR would be amended to say so.

**The word is not new to the statement.** `against wall … side left` means a side of the wall. The guide
should say that the two differ.

## 5. Later

Not in the first version. Until each exists, `allow any` and `allow door` are errors (§2), and `reason`
after a `clear` is a parse error, as it is today.

**`allow any within <mm>`.** Any furniture, as M4(3) lets stand at the head. `within` would be required,
since without it the zone would ask for nothing. On the bed of §1, `allow any within 600` passes a
wardrobe that ends 600 from the head and reports one that ends at 601.

**`allow door`.** A door's swing would not count in that zone; the wall the door is in still would. With a
door that opens to 500 mm from a bed's right side:

| On the right | Today | With `allow door` |
|---|---|---|
| The swing alone | 500, the swing | 750, clear |
| The swing, and a chair 600 mm from the bed | 500, the swing | 600, the chair |

`W_SWING_OBSTRUCTED` would be untouched, so a door that hits the bed still warns.

**`reason "…"`.** Optional, one for each zone, and printed at the end of the warning. A side that a standard asks for
could then be told from one that is only good practice.

## 6. What is reported

- **Codes:** none new. `left` and `right` use `W_FURN_CLEAR_SIDES`, and the message says "on its left"
  or "on its right". On a turned piece, the hint also gives the edge on the page.
- **`describe()`:** `clear.left` and `clear.right`, shaped like `front`. A zone with an `allow` gains
  `allowed` when it passed something over: the ids of the allowed pieces that are inside the zone and nearer than
  `measured`, in source order. For `clear sides` it covers both strips, each id once.
- **Plan JSON:** `clear_left` and `clear_right` are numbers, like the two there are. `allow` goes in one
  new optional field, so the existing fields keep their type.
- **`spec.llm.md`:** see §8.

`allowed` does not depend on the order in which obstacles are read. The bed of §1, with a table each side and the
wardrobe at 600, was modelled in all 24 orders of its four pieces: always 600 and the two tables. An allowed table
farther out than the obstacle that sets `measured` is not listed, because it changed nothing.

## 7. What this leaves alone

- The strips keep their shape (but see §9, 4).
- No category gets a default zone, or a default `allow`.
- `allow` does not cover walls or columns.
- An allowed piece is still checked for everything else.
- No turning circles or squares: a zone is a strip along one side.
- No `clear back`, and no zone that starts part of the way along a side.

## 8. What the implementing PRs should have

1. `allow` in the first PR, `left` and `right` in the second.
2. A test for each row of §2 and §3 and each turn in §4, with the 96 arrangements as a law.
3. A WC with `clear front … allow chair`: `W_FURN_CLEARANCE` still fires. ADR 0029 §4 amended in the same PR.
4. `allowed` the same in every order of the pieces, but for its own order.
5. The other readers of a clear zone kept in step: the hints for changing a door, `impact`, Plan JSON
   both ways, `fmt` and the generated grammars.
6. The byte-identity check over the corpus, taken before any code.
7. The embed and compiler sizes.

**The words for `spec.llm.md`.** It renders at 29,983 characters, and the cap asks for fewer than 30,000.
All four changes are on the `furniture` line:

| Change | Characters |
|---|---|
| The form gains `[allow <kind> [within <mm>]]…` | +30 |
| "`clear` = depth to keep free, lint-checked." becomes "`clear` = depth lint keeps free of all but `allow`ed kinds (`within` mm of the piece's back)." | +50 |
| Drop "A chair at a table facing away: W_SEAT_FACING_AWAY;". Lint reports it, with a hint | −52 |
| Drop "needs an anchored edge:" before `E_FURN_FLUSH`. The rest of the bracket says it | −24 |

Rendered with these, it is 29,987. The spec tests pass but one, which wants a snippet that uses `allow`. Step 2 adds
`|left|right`, 11 more, and leaves almost no margin, so that PR should find a cut of its own.

## 9. Decided by the owner

On #2736, 2026-12-30:

1. **`allow` needs no `reason`** (ruling RM-D476, with an amendment to ADR 0041). It follows a written `clear` only;
   it covers furniture, never walls or columns; the catalogue's clearance check and every other check keep
   running; and `describe()` lists what it passed over. The rules for `expect` do not change.
2. **Left is the piece's own**, not a side of the page.
3. **`clear sides` with `clear left` or `clear right` is refused**, as a zone written twice is today.
4. **The corner square between a side and the front gets a card of its own.** With `clear front 750
   clear sides 750`, a chair in that square is silent today, though someone walking round the bed
   crosses it. Counting it by default could change existing plans.
