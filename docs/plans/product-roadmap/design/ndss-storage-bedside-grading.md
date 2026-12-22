# Reading NDSS Table 1's storage and the sources for space beside a bed (RM9.92)

Card RM9.92 (`../cards.md`). Documentation only: read first, then grade. No rule card is opened
here. The grades use the five values of `../README.md` principle 10; only `V` and `S-full` may
enter a new rule or a public fixture.

## 1. What was read

| Document | Where | Read on |
|---|---|---|
| *Technical housing standards – nationally described space standard* (NDSS), statutory guidance, published 27 March 2015, notes added 19 May 2016 | the gov.uk HTML edition, `gov.uk/government/publications/technical-housing-standards-nationally-described-space-standard/…` | 2026-12-11 |
| *Approved Document M, Volume 1: Dwellings*, 2015 edition incorporating 2016 amendments | the gov.uk PDF (`assets.publishing.service.gov.uk/…/BR_PDF_AD_M1_2015_with_2016_amendments_V3.pdf`) | 2026-12-11 |
| *Nationally Described Space Standard – technical requirements*, consultation draft, September 2014 (Housing Standards Review supporting document 2) | the gov.uk PDF (`assets.publishing.service.gov.uk/…/03__140731__HSR_Supporting_Doc2_Space.pdf`) | 2026-12-11 |

## 2. NDSS Table 1: built-in storage

**What it says.** Paragraph 10(a): "the dwelling provides at least the gross internal floor area
and built-in storage area set out in Table 1". Table 1's last column, "Built-in storage" (m²), by
bedrooms and bedspaces: 1b1p 1.0; 1b2p 1.5; 2b 2.0; 3b 2.5; 4b 3.0; 5b 3.5; 6b 4.0. Beyond one
bedroom the figure depends on the bedroom count alone. The notes: the storage areas "are included
within the overall GIAs and include an allowance of 0.5m2 for fixed services or equipment such as
a hot water cylinder, boiler or heat exchanger." What counts toward it:

- 10(h): a built-in wardrobe counts toward the bedroom area, and only "the built-in area in excess
  of 0.72m2 in a double bedroom and 0.36m2 in a single bedroom counts towards the built-in storage
  requirement".
- 10(f), 10(g) are written about the Gross Internal Area, not about Table 1's storage column:
  an area under 1.5 m headroom used solely for storage is counted in the GIA, at 50 % between 900
  and 1500 mm and not at all under 900 mm, and the area under a stair used for storage is taken as
  1 m² of the GIA. Reading the same weights into the storage figure is an inference this record
  makes, not the text; a rule must say so or not rely on it.

The figure is per dwelling, not per bedspace: the card's wording "per bedspace" (and the audit's)
should read "per dwelling, by bedrooms". The 2014 draft's methodology (Annex A ¶10) allows 0.5 m²
of storage per bedspace in building up the gross areas; that is how the table was derived, not a
requirement, and the draft says so ("Use of this methodology is not required in demonstrating
compliance").

**Grade: `V`** (the official gov.uk text, Table 1 and paragraph 10).

**Can it be a rule's source?** Yes, in `uk-residential-advisory` only, and only with a measure
that cannot over-report. What ArchLang can see:

- *Bedrooms and bedspaces:* rooms whose use is a bedroom; a bed that makes a room a double (the
  profile already reads a double from its bed) separates 1b1p from 1b2p.
- *Built-in storage:* not exactly. A `wardrobe` does not say whether it is built in, and heights
  are opt-in, so headroom is often unknown.

A sound measure is an upper bound: the floor of every room whose use is storage, plus, for each
wardrobe, its footprint beyond the 0.72 / 0.36 m² allowance as if it were built in, with every
storage floor counted whole whatever its headroom. When even that bound is under Table 1's figure,
the dwelling is short whatever the unknowns; otherwise the rule says nothing. It reports advice,
never compliance (paragraph 2: the storage figures "have no other statutory meaning or use"
outside the standard).

**Verdict: can be a rule card**, `uk` profile only, with the upper-bound measure above and the
rule-card gate (`../cards.md` §0). A plan with no bedroom-tagged room is not judged.

## 3. Space beside a bed

**NDSS itself has no figure.** The notes say: "Furnished layouts are not required to demonstrate
compliance." The 2014 draft derives the areas from a furniture schedule (its Annex B, "based on
HQI and London Housing Design Guide 2010"), drawn as diagrams; that is how the areas were sized,
not a clearance a dwelling must meet. Neither gives a rule a threshold.

**Approved Document M has one, under its optional categories.**

- M4(2), paragraph 2.25 (printed p. 18): "(b) At least one double bedroom (the principal
  bedroom) can provide a clear access zone a minimum 750mm wide to both sides and the foot of the
  bed. (c) Every other double bedroom can provide a clear access zone a minimum 750mm wide to one
  side and the foot of the bed. (d) All single and twin bedrooms can provide a clear access zone a
  minimum 750mm wide to one side of each bed." 2.25(a) adds a 750 mm route from the doorway to the
  window. The note: beds are taken at the sizes of the furniture schedule in Appendix D.
- M4(3), paragraph 3.35 (it starts on printed p. 38; items (e)–(h) are on p. 39): a 1000 mm zone
  to both sides and the foot of the principal double bed and a 1200 × 1200 mm manoeuvring space on
  both sides of it (e), one side and the foot of every other double (g), one side of each single
  or twin bed (h). Item (b) is a separate 1200 × 1200 mm space inside the doorway. This is the
  wheelchair category.

**Grade: `V`** for both (the official PDF). M4(2) and M4(3) are optional requirements in England:
they bind only where a planning condition invokes them.

**Verdict: can be a rule card**, `uk-residential-advisory` only, from M4(2) 2.25(b)–(d): 750 mm
measured from the bed's long sides and foot on the bed's own axes, to the nearest wall face or
solid piece. The rule asks the weaker of the two tests of every double, one side (either) and
the foot, because nothing in a plan says which double is the principal bedroom; it does not
report the principal bedroom's second side. 2.25 asks that a bedroom "can provide" the zone, with
beds at Appendix D's sizes, and the rule measures the bed as drawn. A room that fails as drawn
may comply once the bed is moved, so the message reports the drawn layout ("the bed as drawn
leaves less than 750 mm beside it"), never that the room fails 2.25, and it stays advice. The
M4(3) 1000 mm
figure is not for the default or a universal profile: it is one country's wheelchair category.
It stays recorded here and unchecked.

## 4. For the "not checked" list

- Storage in a dwelling outside the `uk` profile: no graded source was read for another
  jurisdiction.
- Storage where built-in wardrobes or low headroom could make up the figure: lint cannot tell, so
  it does not report (the upper-bound rule above).
- Space beside a bed outside the `uk` profile: none read at `V` or `S-full`.
