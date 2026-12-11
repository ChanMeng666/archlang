# Checks by room type: an audit

Card RM9.66, first half: the audit. It adds no rule and changes no source byte. A gap marked
"add a lint" becomes its own card, which then passes the rule-card gate: a sourced threshold,
one public fixture pair, one held-out pair in the private repo, and a run over the corpus that
reports the count. The grading follows RM9.0 (`rm9.0-coverage-classes.md` in this folder): only
`V` and `S-full` figures may enter a new rule.

Everything under "Today" was read from `main` at `b0c765e`: the catalogue text through
`ERROR_CATALOG` and `archlang explain <CODE> --json`, the numbers and their sources through
`archlang lint --rules --json` (default ruleset, then `--profile uk-residential-advisory`), and
fixture clearances from `src/fixtures-catalog.ts`.

## 1. What each room type is checked for today

"Default" is the ruleset with no `--profile`. A figure marked `convention` has no cited
document in the ruleset.

### Every room

| Code | What it checks | Threshold and source |
|---|---|---|
| `W_ROOM_UNREACHABLE`, `W_ROOM_DISCONNECTED` | a room has no way in from the entrance, or no door at all | geometric |
| `W_ROOM_TOO_SMALL` | floor area under the floor for its use | 4 m² generic (`convention`); per use below |
| `W_DOOR_CLEARANCE` | door narrower than the passable width | 700 mm (`convention`) |
| `W_PATH_TOO_NARROW` | the widest route in pinches | 700 mm (`convention`) |
| `W_ROOM_TOO_NARROW` | clear short side under the profile's width for the use | profiles only; none by default |
| `W_SWING_OBSTRUCTED` | a door's sweep hits a piece or another swing | geometric |

### Bedroom

| Code | Threshold and source |
|---|---|
| `W_BEDROOM_NO_WINDOW` | geometric |
| `W_ROOM_TOO_SMALL` | default 4 m²; `uk`: 7.5 m² single, 11.5 m² double (NDSS 10(c), 10(d), `V`) |
| `W_ROOM_TOO_NARROW` | `uk`: 2150 mm, double 2550 mm, main double 2750 mm (NDSS 10(c), 10(e), `V`); `cn`: 1800 mm |
| `W_ROOM_MISSING_DEFINING` | a furnished bedroom with no bed (the furnish table) |
| `W_BED_UNDERSIZED` | 1900 × 750 mm, the smallest standard UK mattress (Which?, `M`: a consumer magazine) |
| `W_ROOM_VIA_PRIVATE`, `W_ENTRANCE_INTO_PRIVATE` | every route passes through one bedroom; the way in opens into one |

### Bathroom (`bath`) and WC (`wc`)

| Code | Threshold and source |
|---|---|
| `W_ROOM_TOO_SMALL` | WC 1.1 m², bathroom 2.0 m² (GB 50096-2011 5.4.2, `S-full`, read as advice) |
| `W_ROOM_NOT_ENCLOSED`, `W_ROOM_NO_FIXTURE` | geometric |
| `W_ROOM_MISSING_DEFINING` | bathroom: a bath or shower; with a WC, a basin in the room or one door away (Approved Document G, G4); WC room: a WC |
| `W_WET_ROOM_DOOR` | no door, a passage, or opening onto a kitchen; kitchen proximity 1500 mm (GB 50096-2011 5.3.5, `S-full`) |
| `W_BATH_VIA_BEDROOM` | no other bathroom or WC on the same storey |
| `W_WC_SIDE_CLEARANCE` | 400 mm from the WC centreline (`uk`: Approved Document M M4(2) Diagram 2.5, `V`) |
| `W_ACCESSIBLE_WC_SIDE_WALL` | 500 mm to a side wall (same source; accessibility profile) |
| `W_FURN_CLEARANCE` | the catalogue's use-space in front of a fixture, intruded by a free-standing piece; basin 450 mm |

### Kitchen

| Code | Threshold and source |
|---|---|
| `W_HABITABLE_NO_WINDOW` | geometric |
| `W_ROOM_NO_FIXTURE`, `W_ROOM_MISSING_DEFINING` | sink, hob and worktop (`counter`) |
| `W_HOB_NO_LANDING`, `W_HOB_FRIDGE_GAP` | 305 mm one side and 381 mm the other (NKBA guideline 17, `V`) |
| `W_HOB_UNDER_WINDOW` | any window with a sill under 2100 mm (NKBA guideline 20) |
| `W_FURN_CLEARANCE` | sink, hob, counter, dishwasher 550 mm use-space; other fixtures are ignored |

### Living and dining

| Code | Threshold and source |
|---|---|
| `W_HABITABLE_NO_WINDOW` | geometric |
| `W_ROOM_MISSING_DEFINING` | dining room: a dining table |
| `W_TABLE_NO_SEAT` | a dining table in a day room with no chair, stool or bench |
| `W_SEAT_FACING_AWAY` | a chair at a table turned away; reach 600 mm (`convention`) |
| `W_SEAT_FACING_WALL` | a sofa or armchair with its front on a wall face; no distance |
| `W_ROOM_NOT_EQUATOR_FACING` | with `site { hemisphere … }`: no window toward the equator side |

### Hall, circulation and entry

| Code | Threshold and source |
|---|---|
| `W_ROOM_TOO_SMALL` | no area floor (a passage is judged by width) |
| `W_ROOM_TOO_NARROW` | `uk`: 900 mm (Approved Document M, `S-secondary`); `us`: hall 914 mm |
| `W_CORRIDOR_DRAWN_INSIDE` | a corridor, hall or entry with no door out that opens only into the dwelling |
| `W_EXIT_APPROACH_BLOCKED` | furniture in the clear floor inside an exterior exit; 914 mm (IRC R311.3, `S-secondary`) |

### Garage

| Code | Threshold and source |
|---|---|
| `W_GARAGE_TOO_NARROW` | depth 5000 mm (Buckinghamshire parking guidance, `V`); `uk` 6000 mm (Monmouthshire SPG, `V`) |
| `W_GARAGE_OPENING_UNDERSIZED` | 2400 mm per bay, 4200 mm for two: common practice, and the catalogue says no code source was found |

### Storage, utility and office

Only the checks for every room. Storage and utility have no area floor (`minRoomAreaByUseM2`
is `null`); an office takes the generic 4 m². ADR 0025 gives `utility` no furnish row, because
the tag does not say laundry.

## 2. The three cases the card asks to check first

| Case | Existing check | Room type | Measurable condition | Counter-example | Missing information | Verdict |
|---|---|---|---|---|---|---|
| A single-dwelling bathroom drawn with two WCs | none | `bath` | count of `wc` pieces in one room | a public toilet with several cubicles (not a dwelling) | how many the brief asked for | **Not checked by lint.** The count belongs to the brief. The intent file (`validate --intent`) asserts rooms, counts, areas and windows but has no fixture count; a `fixtures` count in the intent schema is the place for it (new backlog item). |
| A living-room sofa with its front to a wall | `W_SEAT_FACING_WALL` | `living` | front edge on a wall face | a sofa turned to a window bay on purpose | none for the wall case | **Already checked.** Which way a sofa should face for conversation or television is the occupant's preference: **not checked**; an agent asks, or proposes options. |
| A kitchen where an open dishwasher door blocks the aisle | `W_FURN_CLEARANCE` sees only free-standing pieces; the path rules read closed footprints | `kitchen` | the open door's sweep, closed and open, against the opposite piece, a door swing or the route | a dishwasher with no piece opposite | the model's door depth; the catalogue has a 600 × 600 footprint and no door | **Add a lint, gated.** NKBA 1.4: "No door or drawer, including equipment doors, should collide with any adjacent work surface or obstacle" (geometric, no new number). When the door depth is unknown the rule reports *unknown*, never a guess. The aisle width, NKBA 1.7's 36 in (915 mm) passageway, is a number and needs its own grading. |

## 3. Gaps against public lists

| Room | Gap | Source | Verdict |
|---|---|---|---|
| Bathroom | a door swinging into a fixture's clear floor space | ADA 2010 §603.2.3: doors "cannot swing into the clear floor space required at plumbing fixtures", except in single-user toilet rooms where a 30 × 48 in space is clear beyond the arc | **Accessibility profile only.** A dwelling bathroom is single-user, so the exception applies and the default stays silent. |
| Kitchen | open dishwasher against the opposite run or a door | NKBA 1.4 | **Add a lint** (§2) |
| Kitchen | work aisle and passageway widths | NKBA 1.6 (48–52 in work zone), 1.7 (36 in passageway) | **Add a lint after grading**; overlaps `W_PATH_TOO_NARROW`, which measures the route, not the aisle between runs |
| Bedroom | walking space beside the bed | none read at `V` or `S-full` | **Conditional:** add once a graded source is read; otherwise not checked |
| Bedroom | a wardrobe in each bedroom | brief or preference | **Not checked.** The brief-to-plan skill's step 3 asks about it |
| Entry | somewhere for coats | preference | **Not checked.** Skill step 3. RM9.23 proposes a furnish row instead |
| Dwelling | built-in storage per bedspace | NDSS Table 1 (to be read) | **Conditional, `uk` profile only**, after the table is read and graded |
| Utility | laundry space | the tag does not say laundry (ADR 0025) | **Not checked** |
| Living | furniture layout quality | the Stanford furniture-layout research is a method, not a threshold | **Not checked by lint;** it belongs to `score --taste`, which never gates |

## 4. The "not checked" list

Each line is a public statement of what lint will not judge, in the RM9.6 style:

- How many fixtures a room should hold: the brief decides (intent file).
- Which way a seat faces beyond "not into a wall": the occupant decides.
- Whether a room has a wardrobe, a coat place or laundry: the skill asks; lint does not assume.
- Anything an advisory profile reports as clearance is advice, never compliance, and never an
  error.

## 5. Next cards

1. Dishwasher door against what stands opposite (NKBA 1.4), with unknown door depth reported as
   unknown.
2. Grade NKBA 1.6 and 1.7 before any aisle-width rule. Graded in `nkba-aisle-grading.md`.
3. A `fixtures` count in the intent schema, for the two-WC case.
4. Door swing into fixture clearance, accessibility profile only (ADA §603.2.3 and its
   single-user exception).
5. Read NDSS Table 1 storage and bed-side space sources; add or record "not checked". Read in
   `ndss-storage-bedside-grading.md`.
