# The squat toilet branch, and how regional rule sets are grouped (RM9.979)

Card RM9.979 (`../cards.md`). Documentation only. It reviews three commits that were never sent as a
PR: the branch [`feat/squat-wc-fixture`](https://github.com/huqiaohaoufo/archlang/tree/feat/squat-wc-fixture),
head `5c8637f8`, written against 1.53.0 (base `c05dfc0f`). The review read the diff. None of the
branch's code was run, so a statement below about its behaviour is a reading of the source.

## 1. Verdict

**Accept with changes.** Add `squat_wc` to the catalogue as an ordinary fixture, drawn from the branch's
symbol. Do not take its lint change, and do not merge the branch as it stands.

| Commit | Verdict | Why |
|---|---|---|
| `738df5dc` symbol, catalogue row, `isWc` | Symbol and row: accept with changes. `isWc`: **not accepted** | The symbol follows the drawing language: measures are fractions of the footprint, arcs are true, and each groove has its mirror. `isWc` is the problem in § 2 |
| `dcd4405b` tests | Rewrite | Two cases pin the `isWc` change. One case is `toMatchInlineSnapshot()` with no snapshot in it, so it holds no expected drawing |
| `5c8637f8` counts in `docs/furniture.md` | Drop | The counts are of 1.53.0 (84 families). Today's page says 119 families and 202 names, and a test holds those sentences to the code |

Applied to today's `main` with the branch's own base, the three commits conflict in eight files: the
catalogue, the dispatch table, `glyphs-bath.ts`, the spec generator, `docs/furniture.md` and three tests.
Porting the drawer by hand is less work than resolving them. Since the branch was written, a new
family also needs a `DRAW_BY_FAMILY` row with its material, a dispatch digest and a 3D generator
(`.claude/commands/new-fixture-family.md`). The branch has none of the three. Its
`examples/lib/fixtures.arch` component must go too: no shipped `.arch` outside `examples/showcase/` may name a new family.

## 2. Why the `isWc` change is not accepted

The branch makes `isWc` true for `squat_wc`. That one predicate feeds several readers, and their figures
were read for a seated WC:

- `W_WC_SIDE_CLEARANCE` would hold a squat pan to 400 mm, citing Approved Document M Diagram 2.5
  through `lint --rules`. § 5 found no official text that gives this figure for a squat pan.
- `W_ACCESSIBLE_WC_SIDE_WALL` would stay silent on a squat pan 450 mm from a side wall in a room labelled
  "Accessible WC". The rule exists for a grab rail and a side transfer onto a seat, and a squat
  pan has no seat. Silence there would read as a pass. The branch pins that silence in a test.
- `finish` and the paste hints would keep the 1100 mm access zone of the same Diagram 2.5 in front of it.

The project's rule is that only figures graded `V` or `S-full` enter a new rule (`../README.md`, principle 10).
So `isWc` keeps meaning a seated WC, and the squat pan waits for figures of its own.

## 3. What can be drawn today

One 2000 × 1800 mm (clear) WC with a basin, a door and a window, through `archlang compile`, `lint --json` and
`describe --facts clearances` on `main` at `cee15cc4`. The pan is 400 × 600 mm.

| Written as | Drawn | Checked |
|---|---|---|
| `furniture squat_pan at (400,100) size 400x600 label "蹲便器"` | A plain rectangle with the label | `W_ROOM_MISSING_DEFINING`: "furnished (basin, squat pan) but has no wc". Nothing measured (`wcs: []`) |
| The same with the word `squat_wc` | A rectangle | The same warning |
| The same inside a `component` | A rectangle | The same warning: a component cannot give the piece a role |
| `squat_pan in r anchor top flush`, no `size` | Nothing: `E_FURN_SIZE` | No footprint to default to |
| `squat_pan` as the room's only fixture, a bookshelf 100 mm in front | A rectangle | `W_ROOM_NO_FIXTURE`. Nothing says the front is blocked. `wc` in its place gets `W_FURN_CLEARANCE` (450 mm) |
| `furniture wc … size 400x600 label "蹲便器"` | A **seated WC with a cistern**; the label is not drawn | No warning, and side clearances measured as a seated WC's |
| `squat_pan … clear sides 200`, against a side wall | A rectangle | `W_FURN_CLEAR_SIDES`, "needs 200 mm clear at each side". This works for any word today |

So an author chooses between an honest rectangle with a false warning and a clean report on the wrong
fixture. What is missing:

1. a symbol;
2. a default footprint;
3. the fact that the piece does a WC's job in a room (`serves`) and is a wet fixture (`zones`);
4. a front clearance. `lint(source, { ruleset: { frontClearanceByCategoryMm: { squat_pan: 600 } } })`
   returns `E_RULESET_VALUE`, because the category is not in the catalogue.

A rule set can supply none of the first three, and the fourth needs the catalogue row first.

## 4. Catalogue fixture or part of a regional rule set?

**A catalogue fixture, always available.** What an object is does not depend on the country. Only what is asked of it does.

- The same `.arch` must give the same drawing everywhere. If a profile decided whether `squat_wc` is a
  word, `compile()` would depend on a lint option.
- The pan appears outside any one region, and a plan for one country may hold both kinds.
- Nothing is preferred by default: `finish` and `furnish` go on placing `wc`, `squat_wc` is not in
  `FURNISH_TABLE`, and no rule or score says that one kind is better.

| Layer | Holds | For the squat pan |
|---|---|---|
| Catalogue | Symbol, footprint, `zones`, `serves`, the conventional front clearance | `squat_wc` |
| Rule set (profile) | Figures with a document, clause and grade | None until § 5 is filled |
| `score --taste` | Preferences | Nothing now |
| The plan | What this author wants kept | `clear front`, `clear sides` |

## 5. Every clearance figure, and where it comes from

The network policy of this review's session refused every primary source, so no official text
was opened. "Search extract" means that a search engine's summary stated the figure and the linked page was
**not** read. That is `S-secondary` at best and may not enter a rule.

| Figure | Said of | Source | Usable in a rule? |
|---|---|---|---|
| 450 mm front | The branch's `squat_wc`; `wc` and `urinal` today | `convention`: the catalogue's own figure, no document | As the catalogue's convention only |
| 400 mm centreline to side | Seated WC, the default | Approved Document M Vol 1 (2015) Diagram 2.5, `V` in `src/lint/provenance.ts` | Seated only |
| 400–500 mm, side wall of an accessible WC | Seated WC | The same, and Diagrams 3.11 and 3.16 | Seated only |
| 400 × 600 mm footprint | The branch's pan | Not found: the branch cites nothing | No |
| 580 × 440, 630 × 450 mm (Orissa); 580 and 630 mm long (Long) | Pan sizes, India | IS 2556 (Part 3), from a [draft revision](https://www.services.bis.gov.in/tmp/WCCED19121944_16022023_2.pdf). Search extract | No |
| 900 × 1200 mm cubicle with the door out, 900 × 1400 mm with the door in | Cubicles, China | [Trade article](https://www.shejidedao.com/library/ecc5d31559a548888e0d8bbf0ac391db) among the results. Search extract. Clause not found; GB 50352-2019 and CJJ 14-2016 are where to look | No |
| 450 mm, or 450–650 mm, or 200 mm to the side; 500 mm in front | Squat pan, China | Trade pages that contradict one another. Search extract | No |
| 900 mm wide, 1.1 m² | A separate WC, India | NBC 2016, through [secondary pages](https://www.studiomatrx.org/guides/bathroom-building-regulations-india). Search extract. Not specific to a squat pan | No |
| 900 mm wide, 600 × 900 mm in front of the pan | A separate WC, Poland | § 83 of the 2002 technical conditions, through [arslege.pl](https://arslege.pl/rozporzadzenie-ministra-infrastruktury-w-sprawie-warunkow-technicznych-jakim-powinny-odpowiadac-budynki-i-ich-usytuowanie/k218/s3057/). Search extract. The same site marks a version of the act as repealed from 2026-09-20, so check what is in force | No |
| 800 × 750 mm in front of the WC | Dwellings, Germany | VDI 6000, through [ingenieur.de](https://www.ingenieur.de/technik/fachbereiche/bau/warum-6-m2-bad-nicht-gleich-6-m2-sind-das-sagt-die-vdi-6000/). Search extract. Which side is the depth was not stated | No |
| Any squat pan figure for the UK, Germany, Poland, Japan, Singapore or Malaysia | | **Not found.** Malaysia was not searched separately | No |

Which end goes to the wall is also open. The branch draws the broad end and the waste at the wall. For
Japanese pans, [secondary pages](https://www.nippon.com/en/guide-to-japan/gu006002/the-toilets-of-japan-the-vanishing-world-of-japanese-style-toilets.html)
say that the user faces the hood, which is at the wall end. Nothing was found for Chinese or Indian pans. The
symbol should therefore claim only "this end is at the wall" and never which way a person faces. `rotate` turns it.

## 6. How regional rule sets are grouped and turned on

**Group by the document, not by the continent.** One set is one jurisdiction and one kind of building, read from
named documents: `<country>-<building type>-advisory`, as the three shipped sets are
(`cn-`, `uk-`, `us-residential-advisory`). There is no "Asia" or "Europe" set: China, India and Japan share no
code, and neither do Germany and Poland. Public toilets and dwellings are separate sets, because
their documents differ. `uk-` already mixes England's documents with a Welsh council's garage guidance, so a
new set should name the narrower place where the document does.

**Turning one on** stays as it is, and nothing is on by default:

- CLI: `archlang lint plan.arch --profile cn-residential-advisory`. One at a time.
- Library: `lint(source, { profile, ruleset, skip })`. `ruleset` wins over `profile`, so a program can hold
  a region we do not ship.
- Never inferred from the label's language, the units or the reader's locale. Never written in the
  `.arch`. Never read by `compile()`, `describe()`, `finish` or `furnish`.

**A figure joins a set** when it has a document, clause and edition graded `V` or `S-full` in
`src/lint/provenance.ts`, a rule already measures that quantity, and the document's scope covers the fixture. A
seated WC's figure is never reused for a squat pan. A missing figure is left out, so the set says nothing
rather than guessing. Passing a set is never called compliance.

**No new set now.** [`extension-scope.md`](extension-scope.md) leaves new jurisdictions to rule
authors first, and § 5 has no figure that could enter one. Germany and Poland have the same answer.
A file of figures for the CLI (`--ruleset <file>`) is the likely next step if an outside author needs one; no
request for it is on record here, so it is not proposed as a card.

## 7. Cards ready to dispatch

Card A is RM9.1031 and card B is RM9.1032 (parked).

### Card A · `squat_wc`: a catalogue fixture with its own symbol — P2 · M · depends on nothing

**Scope.** Follow `.claude/commands/new-fixture-family.md` from its first step to its last.

- Drawer: port `drawSquatWc` and `squatPanPath` from `738df5dc` into `glyphs-bath.ts`. Keep a credit
  to the branch's author in the commit message. Give each footrest an outline: the branch draws only grooves. Look at it
  at 1:50 and 1:100 in every theme.
- Words: `squat_wc`, alias `squat_toilet`, last in `DRAW_BY_FAMILY`, material `ceramic`.
- Catalogue: `requiresWall`, `fixedAspect`, `zones: ["wet"]`, `serves: "wc"`, `clearanceMm: 450` (the
  convention `wc` and `urinal` carry) and footprint 450 × 600. The footprint is a rounded convention near the
  Indian pan sizes of § 5; the comment says so and cites no standard.
- `isWc` stays as it is. Where a `squat_wc` stands, `W_WC_SIDE_CLEARANCE` reports a coverage skip with a reason of its
  own, so silence is not read as a pass.
- A room labelled accessible that holds a squat pan and no seated WC is reported, in a code of its own with no figure
  (decided by the coordinator when the card was dispatched).
- 3D: a generator nearly flush with the floor.

**Tests.**

- Symbol: ink inside the footprint at every aspect and quarter-turn, exact mirror symmetry, a dispatch digest per word.
- Default footprint and derived turn on all four walls, and under `place … mirror`.
- A WC room with `squat_wc` and a basin gives neither `W_ROOM_MISSING_DEFINING` nor `W_ROOM_NO_FIXTURE`.
  The control, a basin alone, still gives the first.
- A bookshelf 100 mm in front gives `W_FURN_CLEARANCE`; 450 mm away gives nothing.
- `frontClearanceByCategoryMm: { squat_wc: 600 }` is accepted, and an entry for `wc` does not move `squat_wc`.
- Beside a wall: no seated-WC warning, and the coverage skip is present. A room labelled "Accessible WC" gives the new
  code; with a `wc` in it too, or labelled "Non-accessible", it does not.
- `finish` on an empty WC still writes `wc`; on a room holding `squat_wc` it adds no second pan.
- An intent that counts `wc` does not count `squat_wc` (`src/intent.ts` counts by family, as for a
  `urinal`); one that counts `squat_wc` does.
- Byte identity: no existing plan moves in SVG, `describe()` or `lint()`.

**Docs.** The bathroom table and the counts in `docs/furniture.md`, its catalogue picture, the coverage reason in
`docs/analysis.md`, and `CHANGELOG.md` under `### Added`. Show the word in prose, never in an `arch` fence or a shipped
example. `npm run gen:all` adds the words to `spec.llm.md`; watch its cap.

**Not allowed.** No clearance figure cited to a standard. No change to any profile, to `FURNISH_TABLE` or to a default.
No sentence saying which pan is better, or which way a person faces. No contact with the branch's author.

### Card B · Read the squat pan's clearances in the official texts — P3 · S · documentation only

**Needs** a session that can open the sources: the national standards portals of China (GB 50352-2019, CJJ 14-2016), India
(National Building Code 2016, IS 2556 Part 3) and Japan (JIS A 5207).

**Scope.** For each text: is a squat pan named; its clear front, side and cubicle size; whether the scope is dwellings or public toilets;
the edition in force. Quote the clause and grade it. Update § 5.

**Done when** every row of § 5 is either graded `V` or `S-full` with a clause, or says what was read and that it gives no figure. Only then
can a rule card (a side clearance of the squat pan's own, `null` by default, set by one named profile) be written.

**Not allowed.** No figure from a trade page or from memory. No code.
