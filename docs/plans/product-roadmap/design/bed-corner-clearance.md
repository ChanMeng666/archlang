# The corner between a bed's side and its foot (RM9.868)

Card RM9.868, from #2731 and §9.4 of [the page on one clear side](clear-side-and-allow.md). A design page
only: it changes no source, ADR or rule. "Today" is the built CLI at `e65a1e44` (1.88.0 and the batch after
it). "Proposed" comes from a throwaway model that calls today's own geometry; it is not in the repository.

**In short.** A new zone word, `clear corners`, with no number of its own. It asks for the rectangle where
the written `front` meets each written side. It is never on by default, and a plan without it stays byte for
byte as it is.

```text
furniture double_bed id=bed at (2250,150) size 1500x2000 in r clear front 750 clear sides 750 clear corners
```

## 1. What happens today

A 6000 × 5000 room with 300 mm walls and the bed above, without `clear corners`. Its right foot corner is at
(3750,2150), so the corner square runs to (4500,2900).

| What is added | Lint today | Proposed |
|---|---|---|
| Chair 450 × 450 at (3800,2200), in the square | silent | 700 mm inside, the chair |
| The chair at (3000,2200), at the foot | `W_FURN_CLEAR_FRONT`, 50 mm left | the same, nothing more |
| The chair at (3800,1000), beside the bed | `W_FURN_CLEAR_SIDES`, 50 mm left | the same, nothing more |
| The chair at (4500,2200), touching the square | silent | silent |
| Wardrobe 600 × 1200 at (4000,2300) | silent | 500 mm inside, the wardrobe |
| Bed moved to (3600,150); a door whose swing enters the square | silent | 450 mm inside, the swing |
| Bench 1700 × 400 at (2150,2200), with `clear front 750 allow bench` | silent | 700 mm inside, the bench (§4) |

The real output for the first row, `lint` then `describe --json`, and for the new word:

```text
✓ ok
"clear":{"front":{"declared":750,"measured":750},"sides":{"declared":750,"measured":750}}

error[E_PARSE]: Expected `front`, `sides`, `left` or `right` after `clear` but found "corners"
```

Someone walking round the bed meets the chair, and `describe` reports full depth all round. The new word is a
parse error today, so no plan that compiles can change meaning.

## 2. Which form

| | Form | Example on the bed |
|---|---|---|
| **A** | a zone word without a depth | `clear front 750 clear sides 750 clear corners` |
| B | a word on `clear front` | `clear front 750 corners clear sides 750` |
| C | one word for everything | `clear around 750` |
| D | each corner with its own size | `clear front 750 clear sides 750 clear corner right 750x750` |

**Recommended: A.** It repeats no number, it works with one side or two, and its `allow` has an obvious owner.

- **Not B.** `allow bench` at the foot would also cover the corners. A chair 700 mm out to the side would read
  as "0 mm in front", though moving it 50 mm sideways is enough.
- **Not C.** It cannot say "one side only", which #2731 asks for, nor two depths.
- **Not D.** The sizes are already written beside it, and a second copy can disagree with them.
- **Not on by default.** The first and last rows of §1 are plans that are quiet today and would start to warn.

## 3. Which corners, and what is measured

**Which.** One square for each side that is written, and only where it meets `front`:

| Written with `clear corners` | Squares |
|---|---|
| `front` and `sides` | both, each `sides` deep by `front` deep |
| `front` and `right` | the right one only |
| `front`, `left 600`, `right 900` | both, each with its own side's depth |
| `front` only, or sides only | `E_FURN_CLEAR`: "needs `clear front` and a side" |

There is none at the head, because there is no `clear back`. Left and right are the piece's own. In the model
a chair in the right-hand square was found there, with the left one clear, in all 96 arrangements of turn,
`mirror` and `place`.

**How much.** What is reported is the **shortest move that clears the square**: straight out past the side's
depth, or straight ahead past the front's. Touching the square leaves it clear, as in the strips. In 623
random overlaps of a box, the move always cleared the square and 1 mm less never did.

- Both distances are read **for the same obstacle**. The nearest sideways and the nearest ahead, read
  apart, can be two different pieces: two stools, each 50 mm inside, would then read as 750 mm.
- A piece that runs on past the square is measured whole, not by the part inside: a bench across the foot must
  go forward, since a short move sideways would leave it in the corner.
- A rectangle, not a quarter circle: it joins the two strips without a step. A chair 600 mm out and
  600 mm ahead is 849 mm from the bed's corner and still counts, 150 mm inside.

**What is reported.** No new code. `W_FURN_CLEAR_SIDES`, once for a piece, for the worst corner:

```text
The double_bed in Bedroom needs the 750 by 750 mm corner between its front and its right clear, but the chair
is 700 mm inside it.
  Move "c" 700 mm down the page, or drop `clear corners` on "bed" if that corner may be used.
```

The hint names a direction, because only that one is enough, and rounds up to the plan's grid. An obstacle that
the front or side warning of the same piece already names is not named again.
`describe()` gains `clear.corners`, a fact for each square whether or not it warned:
`{ "right": { "side": 750, "front": 750, "short": 700 } }`, where `short` 0 is clear.

## 4. `allow`, walls, shapes, doors and wardrobes

**`allow` belongs to the zone it follows**, here too: `clear corners allow bench`. An `allow` on `front` or
`sides` does not reach into a corner, nor the reverse. So the bench of §1 warns until the author writes it at the
corners as well. Joining the lists would let `clear sides … allow chair` hide a chair in the corner. `within` is an
error, as on `front`: the square starts where the piece ends. Ruling RM-D476 holds as it stands: furniture
only, and `describe()` lists what was passed over.

**A bed against a wall.** With `clear front 750 clear right 750 clear corners`, a single bed in the top left
corner of the room has one square, on its open side. With `clear sides` the left strip warns today (0 mm, the
wall), and the same wall fills the left square. It is named once, by the side. A bed with its foot to a wall is
the same case, named by the front.

**Rounded and polygon beds.** No bed in the catalogue is round. A word such as `round_bed` draws a plain box
and is measured as that box. `furniture … polygon` is `E_PARSE` today and is proposed in #2783. A corner
taken from a polygon's bounding box could lie away from the bed, so `clear corners` on a polygon piece is
`E_FURN_CLEAR` until a card of its own says where the corner is. As an *obstacle* it is read by its outline.

**Doors.** A swing counts, as it does in the strips, and `allow door` stays an error. The hint that proposes
another hinge or swing must not turn a clear corner into a short one. `W_SWING_OBSTRUCTED` is untouched.

**Wardrobes.** A wardrobe standing in the square counts. Its own `clear front 600` does not: a zone is floor to
keep free, never an obstacle, so the two may share it. `W_FURN_CLEARANCE` does not change.

## 5. Who reads a clear zone

`CLEAR_ZONES` is a list of words that each have a depth, and it is exported. Putting `corners` in it would
hand its readers a zone without a number, so it is a field of its own, and each reader is changed by name:

| Reader | File |
|---|---|
| Parse, resolve, print | `src/ast.ts`, `src/ir/types.ts`, `src/elements/furniture.ts`, `src/statement-print.ts`, `src/cursor.ts` |
| Measure, lint | `src/furniture-relation.ts`, `src/lint/rules/furniture-relations.ts` |
| Door hints | `src/lint/rules/doors.ts` (`clearNewlyShort`) |
| `describe()` | `src/describe/furniture.ts`, with the copy for the lowest storey |
| `impact` | `src/id-deltas.ts`, `src/impact-geometry.ts` |
| Plan JSON, both ways | `src/plan-json/`: an optional `clear_corners` |
| Editor, grammars, spec | `src/lsp.ts`, `scripts/gen-gbnf.ts`, `scripts/gen-llm-spec.ts` |
| Scaling a source, which must accept a `clear` without a number | `src/cli/transform.ts` |

`repair`, `suggest` and the 3D package do not read a declared zone, and this does not change that. The MCP
server passes on what lint and `describe()` say.

## 6. The cards to open

1. **`clear corners`, without `allow`.** All of §3 and §5; `clear corners allow …`, `clear corners 750` and a
   second `clear corners` are errors that say what to write. *Accepted when:* each row of §1 (the bench
   without its `allow`) and §3 is a test; the 96 arrangements are a law; the two stools read 50 mm; every
   printed move, pasted back, clears the corner, turned and mirrored too; a wall, a sloping wall, a column and a
   swing are each found; Plan JSON and `fmt` round-trip; a door hint never shortens a corner; the work is
   charged before it is done; SVG, `describe()`, `lint()` and diagnostics are byte-identical over the corpus;
   ADR 0029 §4 is amended in the same pull request.
2. **`clear corners allow <kind>`.** After card 1. *Accepted when:* the bench of §1 is quiet with it and warns
   with `allow bench` on `front` alone; an alias counts; a wall, a column and a door still count; `within` is an
   error; `allowed` lists the pieces in source order whatever order they are read in; a wardrobe behind an
   allowed bench is named.
3. **Polygon beds.** Only if #2783 is merged and someone asks. It starts with a decision on where the corner
   of a slanted or cut foot is. *Accepted when:* the square touches the drawn outline at every turn, and a
   four-point rectangle gives exactly what `size` gives.

Card 1 should report `npm run size:embed` before and after, and count `spec.llm.md` again. At this commit the
spec has 29,754 characters, and the cap asks for fewer than 30,000. These words for card 1 take 89:

```text
[clear corners]
`clear corners`: also the squares where `front` meets each written side.
```
