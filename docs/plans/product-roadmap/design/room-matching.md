# Matching the brief's rooms to the drawn rooms

Card RM9.684. A design only: no source, test or verdict changes with it. Behaviour was read at `main`
`a7cd0a0b`. The verdicts below were measured there with throwaway prototypes that hand a room assignment
to the unchanged checks in `src/intent.ts`, so only the assignment differs.

**Recommendation:** option 3, a cost-aware matching improved by single moves and swaps, over rooms and
requirements put in an order of their own. Verdicts change only in the ways § 6 lists. The
decisions on them are in § 7.

## 1. How it is read today

`validateIntent` turns each `roomsInclude` entry into one `room-exists` predicate and, after it, its
`room-area`, `room-windows` and `room-fixtures` predicates. `checkWithPlan` calls `assignRooms`
(`src/intent.ts`) once, and every later check counts over the rooms credited to its own entry.

1. **Slots.** An entry asks for `count.min` rooms (1 unless written). Slots are filled in the brief's
   order by augmenting paths. A slot tries first the rooms no earlier entry matches, then the others, each
   in the plan's order, and takes the first free one.
2. **Spares.** Every other room goes to the first entry in the brief that matches it.

`assignRooms` sees only which concept a room matches. It never sees area, windows or furniture. Three
things follow.

- **Order decides.** Two entries ask for a bedroom and the second also asks for a window. The first entry
  takes the first bedroom, and if that is the one with the window the second entry fails. With the entries
  swapped the same plan passes. The guide (`docs/intent.md` § Concept matching) says order does not decide
  which concept passes. That is true of the room counts and not of the other checks.
- **A maximum can be broken by a spare.** "At most one bathroom, and a WC", drawn as two WCs and a
  bathroom, fails when the bathroom is named first, because it takes the spare WC.
- **The net area is read afterwards.** `intentScope` judges `holds` on the net area of the credited rooms.
  It cannot ask for a better one.

The room count is separate. Policy B (`eval/rubric.md` § 1) excuses up to one surplus room per storey when
the plan has that many more circulation rooms than the brief names. It does not look at the assignment, so
a hall that policy B excuses is still credited to an entry and still counts against that entry's
`count.max`.

### What RM9.671 tried

| Attempt | Commit | What went wrong |
|---|---|---|
| 1. Count a hall the brief names by its label as required | `9a10f6b1` | Order still decided. Some room counts that `main` passes became misses (case 8 in § 4). |
| 2. Match on net area and set spare halls aside | `75173497` | It left the only room with the window or the bed for a larger one, and withheld halls that gave the requested evidence. |
| 3. Try assignments one by one, gates first | `fbbd6002` | An ordinary failing plan has no assignment that passes, so the search ran until its steps were gone. A plain "no window" became "not measured". |

`6373b3c4` put `main`'s assignment back.

## 2. What a right answer is

An assignment gives each drawn room that some entry matches to exactly one such entry. A circulation room
that policy B already excuses may instead be left with no entry. A room matched by several entries never
serves two.

A room may not be dropped because it is inconvenient. "At most two bedrooms" with three drawn must fail,
so every room that is not an excused hall has to belong somewhere.

Of all assignments, prefer in this order:

1. the most `count.min` slots filled, as today;
2. the most checks met: count, centreline area, windows, furniture;
3. the smallest distance from what is still unmet, in rooms, windows and pieces;
4. the most entries whose area band also holds on the **net** area;
5. a fixed order that depends on neither the brief nor the source.

Net area comes after the checks. This is what keeps a bedroom with the requested window from being given
up for a larger dark one.

**No bounded method finds the best assignment every time.** Take entries that each ask for the same number
of windows over bedrooms that have different numbers of windows. Deciding whether all of them can pass is
the 3-partition problem, which is strongly NP-hard, and `windows.min` can state it. So a design has to say
what happens when a better assignment exists and is not found. Here that is always a specific miss, as on
`main`, and never "not measured".

**The fixed order.** Rooms sort by storey, then position and extent, then label, uses and type, with the
id last. Entries sort by what they ask. Entries that ask exactly the same thing are interchangeable: their
room sets are handed out in the fixed room order, so the first of them in the brief gets the first set.
The id comes last so that renaming a room does not change a result unless two rooms coincide in everything
else. Any deterministic method run on that order gives the same answer for every order of the input.

## 3. The options

Below, R is the number of matched rooms, E the number of entries and A the number of checks they make.

### Option 1: today's method in the fixed order

- **Verdicts:** independent of order. Still blind to area, windows and furniture.
- **Bound:** today's charges plus the sort.
- **Worst case:** a passing plan fails because of where its rooms stand. The author can no longer fix that
  by reordering the brief.
- **Cost:** the smallest change.

### Option 2: a minimum-cost matching

Fill the same slots, but let each (entry, room) pair cost one for every check of the entry that the room
alone does not help, and a small extra when the room is outside the band on net area. An augmenting path
takes the cheapest way through. Each spare room then goes to the entry it helps most. Run it once with the
excused halls left out and once with them in, and keep the better.

- **Verdicts:** right whenever one room can answer an entry alone.
- **Bound:** at most R paths succeed and E fail. Finding a path costs at most E passes over the R × E
  pairs. In all, polynomial: O((R + E) · R · E²).
- **Worst case:** several rooms answer an entry **together**. A cost per pair cannot express "two windows
  between them", so it misses some passing plans, including a few that `main` passes.
- **Cost:** one new matcher, and one record per room of what it offers each entry.

### Option 3: option 2, then moves and swaps (recommended)

Start from option 2. Move one room to another entry that matches it, or swap two rooms, whenever the
result is better by the order in § 2. Repeat until nothing improves. An excused hall may be moved out or
swapped in.

Before the first step, compute a **ceiling**: how many checks could pass at best when each kind of check
is taken alone. Three entries want a window and two bedrooms have one, so at most two window checks can
pass. When the current assignment reaches the ceiling, stop. This answers the third attempt of RM9.671: an
ordinary failing plan is recognised as failing, and no search is needed.

- **Verdicts:** in every comparison in § 4, each plan that `main` passed in the order given still passes.
- **Bound:** each accepted step strictly improves the order in § 2, whose parts are all counts. The number
  of steps is at most (A + 1) · (E + 1) · (D + 1), where D is the largest possible distance. Each request
  is first capped just above what the plan holds, so a huge number in a brief cannot make D large. One
  round tries at most R · E moves and R² swaps, and is charged before it runs.
- **Worst case:** a passing assignment that needs three rooms to change hands at once. It is reported as
  a specific miss.
- **Cost:** option 2, the ceiling and the exchange loop.

### Option 4: option 3, then a bounded search

Where option 3 stops below the ceiling, group rooms that offer the same things and search the remaining
assignments in the fixed order, up to a fixed count. If the count runs out, keep the best assignment so
far.

- **Verdicts:** exact when the search finishes, and option 3's otherwise.
- **Bound:** the fixed count. Without it the search is exponential.
- **Worst case:** the count is spent and the answer is option 3's.
- **Cost:** a second algorithm with its own budget number to choose and defend.

Rejected without a prototype: **judge every check on its own best assignment**. It is cheap and does not
depend on order, but one room would then serve two entries in two different checks. It is sound only as an
upper limit, and the ceiling in option 3 uses it as one.

## 4. The options against `main`

### Constructed cases

"/" separates the brief as written from the same brief with its entries reversed. One word means both give
the same. "Holds" is `intentScope().holds`.

| # | Plan and brief | `main` | 1 | 2 | 3 |
|---|---|---|---|---|---|
| 1 | Two bedrooms. One entry asks for any, the other for the larger | miss / holds | holds | holds | holds |
| 2 | The smaller bedroom has the only window. One entry asks for area and a window. The centreline fits, the net does not | ok / miss | ok | ok | ok |
| 3 | As 2, with a bed in place of the window | ok / miss | ok | ok | ok |
| 4 | Three bedrooms with a window each asked for, two windows drawn | miss, 5 of 6 | same | same | same |
| 5 | One entry wants two bedrooms with a window and a bed between them. They are in different rooms | ok / miss | miss | ok | ok |
| 6 | At most one bathroom, and a WC. Two WCs and a bathroom drawn | miss / holds | miss | holds | holds |
| 7 | At most one hall, two rooms in all. Two halls and a bedroom drawn | miss | miss | holds | holds |
| 8 | One room asked for, a hall by its label. A hall and a bedroom drawn | holds | holds | holds | holds |
| 9 | One hall with a window and a wardrobe asked for. Two halls drawn, one with each | holds | holds | holds | holds |
| 10 | At most two bedrooms. Three drawn | miss | miss | miss | miss |
| 11 | Two entries ask for two windows each. The rooms have two, one and one | holds / miss | holds | holds | holds |
| 12 | One store with no window and one with a window | miss / holds | miss | holds | holds |

Option 4 gives option 3's answer in all twelve. In cases 2, 3 and 5 "ok" does not hold, because the room
with the evidence is short on net area. That is `main`'s answer too, and it is right. Cases 8 and 9 are
the stricter hall rule in § 7.

RM9.671's attempts on the same cases: the first turned case 8 into a miss and kept `main`'s dependence on order in cases 1 to 3. The
second failed cases 2, 3 and 5 in both orders. The third passed them, and broke on work instead.

### The repository's plans and random ones

Briefs were derived from the drawn rooms (concept, count, area band near the real area, windows,
furniture, room count), so that many pass. Each was judged as written and with its entries shuffled. The
random plans had three to six rooms on one or two storeys, and their rooms were shuffled in the source too.
"Exhaustive" tries every assignment of § 2.

| | `main` | 1 | 2 | 3 |
|---|---:|---:|---:|---:|
| **2,052 briefs on 513 of the repository's plans** | | | | |
| pass (`ok`) | 838 | 842 | 907 | 908 |
| verdict changes with the order | 230 | 0 | 0 | 0 |
| `main` passes, the option misses | – | 19 | 0 | 0 |
| `main` misses, the option passes | – | 23 | 69 | 70 |
| exhaustive passes, the option misses (2,032 small enough to try) | – | 61 | 1 | 0 |
| **10,000 random briefs** | | | | |
| pass (`ok`) | 4,559 | 4,560 | 5,368 | 5,392 |
| verdict changes with the order | 3,097 | 0 | 0 | 0 |
| `main` passes, the option misses | – | 310 | 6 | 0 |
| `main` misses, the option passes | – | 311 | 815 | 833 |
| exhaustive passes, the option misses | – | 823 | 24 | 0 |

The other 190 plans did not resolve on their own, or had fewer than two or more than forty rooms. The
derived briefs stress the matching on purpose, so these shares say nothing about how often real briefs hit
the problem.

- **Option 4** was run on 2,000 of the random briefs and passed exactly the briefs option 3 passed. On
  240 briefs over larger random plans the same was true, and there the search sometimes ran out of its
  count.
- **Option 3's known gap.** On plans built so that the windows can be shared out only by an exact split,
  it missed 141 of 3,081 that the exhaustive search passes. `main` passed eight of the 3,081, and option 3
  passed all eight.
- **A failing brief can lose a check.** In 6 of the 10,000 random briefs and 1 of the 2,052, all of them
  misses on both sides, option 3 met fewer checks than `main` did in its luckiest order.
- **The public corpus is untouched.** On its 26 briefs the full result, scope and feedback are the same
  bytes with every option. On the 972 distinct plans kept in `eval/live-runs/t3`, every check has the same
  pass flag with option 3. In two of them something else in the result or the scope differs.

The larger-plan and exact-split runs use the same generators with fixed seeds. The scripts are not
committed. The implementation needs its own tests (§ 8).

## 5. Work and running out of it

Constraint: what `main` can judge must not become "not measured". Constraint: the work is bounded, and
charged before it is done. The order of work follows from the two.

1. The independent checks run first, as today.
2. Run option 1. It has today's charges, except for the sort.
3. Set aside what the checks after the assignment can charge at most. That bound depends on R, E and the
   plan, not on who gets which room.
4. Spend what is left on option 3, each round charged before it starts. When a round cannot be paid for,
   keep the best complete assignment so far. Running out here never marks a check as unread.
5. Run the checks in the fixed order and return their results in the brief's order.

`MAX_EVAL_STEPS` does not move and no second meter is opened, so the whole call keeps today's bound.

**One narrow exception.** Sorting costs something `main` does not pay. Where the steps left cannot pay for
the sort but could pay for today's matching, use the brief's own order. That brief keeps `main`'s verdict
and `main`'s dependence on order. The other choices are to lose the verdict or to raise the budget. This
affects only calls that are already about to run out.

The charges have to be functions of the sorted input. Otherwise the point where the work stops would
depend on the brief's order.

## 6. What changes, and why it is right

With option 3 as recommended, a passing brief stays passing in everything measured. These change:

| Today | After | Why |
|---|---|---|
| A brief fails in one order of its entries or rooms and passes in another | It passes in every order | The plan has distinct rooms for every request |
| It fails in every order because the matching never sees area, windows or furniture | It passes | The same |
| A spare room breaks an entry's `max` while another entry could take it | It passes | The room belongs to the entry that has space for it |
| A hall policy B excuses breaks `count.max` of the hall entry | It passes | The surplus hall is already excused. Decision B in § 7 |
| `holds` is false because a small room was credited where a larger one would do | `holds` is true | The net reading is of the room that answers the request |
| Two different entries compete for one room and the later one is reported missing | The same one is reported in every order | Decision C in § 7 |
| `intentScope().bases[].net` lists the rooms `main` credited | It can list other rooms | It follows the assignment |

These do not change:

- which rooms a concept matches, and that one room serves one entry;
- "at most two bedrooms" with three drawn;
- the room count, policy B, totals, adjacency, reachability and `roomDimensions`;
- `describe()`, `lint()` and the drawing;
- the public shape of the result. The assignment stays internal and `net` already names the rooms. **No
  new public field is needed.**

`checkPredicates` called with a summary alone reads a shared window in the first room it touches, and that
depends on the order of the rooms in the source. The matching cannot repair this. The guarantee about room
order is therefore for `validateIntent`, and for `checkPredicates` only where no window touches two rooms.

## 7. Decisions

Each one changes a public verdict or what a verdict says. Decided 2026-12-28 by the coordinator, under the
owner's standing delegation: **A yes, B yes, C yes, D not now, E keep `"2"`** on its condition.

**A. Accept that some failing briefs start to pass.** This is the purpose of the card (§ 6, first three
rows). *Recommended: yes.* **Decided: yes.**

**B. May a hall that policy B excuses stay outside `count.max`?** The card asks that a spare hall can be
left unassigned. The visible effect is case 7: "two rooms, at most one hall", drawn with two halls and a
bedroom, starts to pass. Against it: the brief did write a maximum. *Recommended: yes, as the card asks.*
If no, spare halls stay credited as today and nothing else in the design changes. **Decided: yes.**

**C. Which entry is blamed when two compete for one room?** Today the later one in the brief. If order
must not matter, it has to follow from what the entries ask. One WC, with `bathroom` and `wc` both asked
for, then always reports `wc`. The feedback names a different entry in some orders. The number of misses
is the same. *Recommended: yes, since the card's rule on order requires it.*
**Decided: yes.**

**D. Should the room count require a hall that is really spare?** Today policy B counts halls without
looking at the assignment. Case 8 passes although the surplus room is a bedroom, because the only hall is
the one asked for by its label. Case 9 passes although no single hall has both the window and the wardrobe.
A stricter rule fails both, and it turned 19 of 2,000 random briefs that `main` passes into misses.
*Recommended: not now.* It is a different question from who gets which room, and it is what RM9.671 had to
withdraw. If wanted, it is a card of its own. **Decided: not now, and no card.**

**E. Does `JUDGE_VERSION` move?** The eval scores through `checkPredicates`, so its pass rule changes. By
the written rule (`eval/assertions.ts`) the version moves when a judgment on the corpus changes. None
does, on the corpus or on the 972 recorded plans. *Recommended: keep `"2"` if the implementation proves
both again.* The cautious choice is `"3"`, since a future plan could be judged differently. That would
also move `eval/judge-fixture.json`'s tag and the pin that reads it. **Decided: keep `"2"`**, provided the
implementation proves the corpus and the 972 recorded plans unchanged again. If either moves, stop and
report.

## 8. Implementation cards

They are in order, and each can ship alone.

### Card 1 (RM9.684a): what each room offers, and the fixed order. No verdict changes

Move the assignment out of `src/intent.ts` into its own module. Read once, per room and entry: the area
verdicts, the window elements, the pieces. Add the two sort keys. The matching still runs in the brief's
order.

- **Accept:** results identical to the merge base over the corpus and over seeded briefs, compared as whole
  results and not as pass flags. The checks count from the same record the matcher will use, so the two
  cannot drift apart. The sort keys do not change when the input is shuffled or a room is renamed.
- **Pinned values:** none move.

### Card 2 (RM9.684b): the matching

Option 3 with § 5's order of work. Rewrite the assignment paragraph in `docs/intent.md` and the notes on
`assignRooms` and `checkPredicates`. Add a CHANGELOG entry.

- **Accept:**
  - the twelve cases of § 4 in both orders, and a passing exact split of windows;
  - an exhaustive assignment written in the test and compared on seeded small plans, with a floor on how
    many passing and failing briefs were compared;
  - each order of entries and of rooms gives the same result, compared entry by entry, with same-named
    rooms on two storeys, a window two rooms share, unknown concepts, a label in Chinese and an empty label;
  - no brief that the previous assignment passes is lost. The test keeps a copy of the old method;
  - a partly spent meter gives the specific miss and never "not measured", at every point where the old
    method gave a verdict. An ordinary failing brief stops at the ceiling, shown by counting work;
  - `count.min` far above the number of rooms, many identical entries and one long chain of overlapping
    concepts stay within the budget, with a work-count test for each new loop;
  - renaming every room id leaves the verdicts alone, for briefs that name no id.
- **Pinned values, expected to stay:** `test/intent-byte-identity.test.ts` (all 27 digests),
  `eval/judge-fixture.json`, the assignment tests in `test/intent.test.ts` and
  `test/intent-verdicts.test.ts`. The prototype gave the same results for the corpus rows and for nine
  briefs taken from those tests. If one moves, that is a finding to report, not a value to update.
- **Pinned values that may move:** the work counts and the bundle size, measured on the newest `main`.
  Raising a size limit is the owner's decision. The comment "the LATER concept is the one reported short"
  in `test/intent.test.ts` stops being the rule, though its assertion holds.

### No other cards

Decision D gets none. Option 4 gets none either. The evidence for one would be a real brief that fails with option 3 and that a
person can satisfy by hand from the same drawing.

## 9. Not covered

- The words of a miss still say how many rooms or windows were found and not which room was credited. That
  would need a public field or new text.
- Adjacency reads every matching room and not the credited ones (`eval/rubric.md` § 4).
- Nothing here was timed. The prototypes compare verdicts and are not written for speed. The formulas in
  § 3 come from the methods, and card 2 has to prove the bound with work counts.
