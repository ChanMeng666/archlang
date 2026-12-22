# Grading NKBA's kitchen aisle and passageway widths (RM9.89)

Card RM9.89 (`../cards.md`). Documentation only: no threshold enters the code. The grades use
the five values of `../README.md` principle 10 (`V`, `S-full`, `S-secondary`, `M`,
`convention`); only `V` and `S-full` may enter a new rule or a public fixture.

## 1. Two NKBA numberings, two editions

The audit (`room-type-checks.md` in this folder) cites the kitchen widths as "NKBA 1.6, 1.7" and
the shipped hob rules as "NKBA guideline 17, 20". They are two editions of NKBA's guidelines, and
the numbers do not carry across:

| Edition | Document read | Kitchen work aisle | Passageway |
|---|---|---|---|
| Unnamed; its foreword bases the code references on the 2015 IRC | *Kitchen Planning Guidelines with Access Standards*, NKBA's own PDF, `kb.nkba.org/uploads/2022/05/Kitchen-Planning-Guidelines.pdf` (36 pages; SHA-256 `13fc8e06…4a1a4380`) | **Guideline 6, Work Aisle** (p. 6): "at least 42″ (1067 mm) for one cook and at least 48″ (1219 mm) for multiple cooks. Measure between the counter frontage, tall cabinets, and/or appliances." | **Guideline 7, Walkway** (p. 8): "at least 36″ (914 mm)" |
| Fourth edition, © 2022 | *Kitchen & Bath Planning Guidelines With Support Spaces and Accessibility*, Fourth Edition: NKBA's own extract for its design competition, `kb.nkba.org/uploads/2023/05/2023-DC-Guidelines-1.pdf` (47 pages; SHA-256 `7462fded…07e44141`) | **1.6, Work Zone Clearances at Activity Centers** (p. 17): "between 48″ (1 220 mm) to 52″ (1 320 mm) wide", "measured from the edge of each obstacle, work surface edge, and/or equipment handle"; "Clearances at activity centers do not include passageways." | **1.7, Passageways** (p. 22): "a minimum 36″ (915 mm) wide unobstructed clear floor area with a minimum ceiling height of 80″ (2 030 mm) that is not planned within a circulation zone at activity centers"; "No obstacle should project into the passageway by more than 4″ (100 mm)." |

For the cited pages, the printed page number equals the PDF's page index (the extract mixes summary
pages with the book's own pages elsewhere). Both files
were read on 2026-12-11. The shipped `hobLandingMm` source (`src/lint/provenance.ts`, guideline
17) is the first PDF; this card does not touch it.

The two editions disagree on the aisle: 42 in for one cook in the earlier one, 48 in at the low
end in the fourth. The passageway is 36 in in both (914 mm and 915 mm are two roundings of
the same figure).

## 2. Grades

| Figure | Grade | Why |
|---|---|---|
| 1.6 work zone, 48–52 in (1220–1320 mm) | **`V`** | The clause is read word for word in a PDF NKBA itself publishes. It is an extract of the fourth edition, not the whole book: the competition summary reprints its clauses 1.1–1.7 and others whole, with the book's own page numbers, and the figures are printed as images with captions. The definitions outside the extract (what counts as an activity center beyond the clause's own wording) were not read. |
| 1.7 passageway, 36 in (915 mm), 4 in projection | **`V`** | Same document, p. 22, same caveat. |
| Guideline 6 work aisle, 42 / 48 in | **`V`** | NKBA's own PDF of the earlier edition, p. 6. Superseded by 1.6 for a new rule. |
| Guideline 7 walkway, 36 in | **`V`** | Same PDF, p. 8. |

Every one is a recommendation ("should"); NKBA states the code requirement separately ("State or
local codes may apply"). A rule built on any of them is advice in an advisory profile, never
compliance and never an error.

A rule should cite one edition. The fourth edition is the later one and its numbers are the ones
the audit used; this record recommends it, with the edition named in the rule's source (unlike
the shipped guideline 17 source, whose `edition` is `null`).

## 3. Against `W_PATH_TOO_NARROW`

`W_PATH_TOO_NARROW` (`src/error-catalog/circulation.ts`) measures the widest route from the
entrance into a room on the circulation grid and reports its unavoidable pinch, at 700 mm
(`convention`). It is a route between rooms. It does not measure the floor between two runs of
units inside a kitchen, and it does not know which pieces are activity centers.

- **1.6** measures the clear width in front of an activity center (sink, hob, fridge,
  dishwasher, worktop), from the front of the run to the opposite run, an island or a wall.
  `W_PATH_TOO_NARROW` does not take that measure: it would pass a kitchen whose aisle is 1000 mm.
  `W_FURN_CLEARANCE` (`src/error-catalog/furniture-checks.ts`) comes nearest: it checks the
  catalogue's use-space in front of a fixture (550 mm for the kitchen pieces) against
  free-standing pieces only, so a fixed run or a wall opposite is not measured, and its depth is
  the catalogue's, not NKBA's. A 1.6 rule would measure the gap to anything solid opposite; where
  both report, the 1.6 rule's depth contains the use-space, so the rule card must say whether one
  silences the other.
- **1.7** is a route width. Inside a kitchen it is the same kind of measure `W_PATH_TOO_NARROW`
  takes, with a larger number (915 mm against 700 mm) and a rule the grid cannot read (the 4 in
  projection). A second rule would report the same pinch twice under two codes.

## 4. Verdicts

1. **1.6: can be a rule card.** Source `V` (fourth edition, 1.6). Scope: kitchens, the US
   advisory profile only (`us-residential-advisory`), at the low end, 1220 mm. Measured between
   the front edge of a placed activity-center piece and the nearest solid piece, wall face or
   island opposite it, on the piece's own front axis, never from a bounding box. NKBA measures to
   the "equipment handle"; the catalogue has no handles, so the rule measures the footprint and
   says so. A kitchen with one run and nothing opposite has no aisle and is not reported. The
   card passes the rule-card gate (`../cards.md` §0): one public fixture pair, one held-out pair
   in the private repo, a corpus count in the PR.
2. **1.7: not checked, as its own rule.** Source `V`, but it duplicates `W_PATH_TOO_NARROW`. If a
   kitchen passageway figure is wanted, the place is a per-use route minimum for
   `W_PATH_TOO_NARROW` in the US profile, which is a ruleset change for the owner to weigh, not a
   new code. Public line for the "not checked" list: "Lint does not check a kitchen passageway
   against NKBA's 36 in on its own; the walk through a kitchen is the route `W_PATH_TOO_NARROW`
   measures."
3. **The UK has its own figure.** Approved Document M, Volume 1 (2015 edition incorporating 2016
   amendments, the gov.uk PDF), M4(2) paragraph 2.24(b), printed p. 18: "A minimum 1200mm clear
   space is provided in front of and between all kitchen units and appliances." Read in the
   official PDF: `V`. It measures a similar width (in front of and between all units and
   appliances, where 1.6 names activity centers), so the same rule can carry it in
   `uk-residential-advisory` with its own source. M4(2) is an optional requirement, so it stays
   advisory there too.

No grade above is `S-secondary` or lower, so nothing here needs a second read before a rule card
cites it.
