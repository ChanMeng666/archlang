# Follow one window through three sheets

This checkout example takes the [widened ground window](WINDOW-VIEWS.md) and makes a single
offline HTML file. The host chooses the drawing numbers, crops, index, tabs and cross-references.
The drawing compiler and the 3D package still produce individual views.

## Make and receive a copy

From the repository root with the workspace development dependencies installed, use new output
paths. The writer refuses to overwrite an existing file.

```sh
npm run build
node --import tsx scripts/dxf-receiver/window-pages.ts --write sheets.html
node --import tsx scripts/dxf-receiver/window-pages.ts --check sheets.html
node --import tsx scripts/dxf-receiver/window-pages.ts --write reversed.html --reverse
node --import tsx scripts/dxf-receiver/window-pages.ts --write paper.html --paper
node --import tsx scripts/dxf-receiver/window-pages.ts --check paper.html --paper
node --import tsx scripts/dxf-receiver/window-pages.ts --write reversed-paper.html --reverse --paper
```

Each command after the build prints a JSON receipt or exits 1 with the first problem. Writing
checks the HTML before saving, then reopens the file. Receiving needs only that HTML and this
checkout. Use trusted copies of the example, up to 96 KiB. The reader expects this one layout
and the intact original SVGs. It does not sanitize arbitrary HTML for you to open.

## Read the receipt

The three sheets share the source, level 1, empty instance path and window `w_a` in
[two-storey.arch](two-storey.arch) after the width changes from 1500 to 1600 mm. The upper
storey has another `w_a`. Page numbers follow document order. Drawing numbers stay with
the drawings. `crop` and `frame` give x, y, width and height in the embedded SVG's coordinates.
`targetMm` gives the same frame in millimetres from the cropped view's top left, with y down.

| Drawing | Scale | How to identify the target |
| --- | --- | --- |
| A101 Ground plan | 1:100 | The glazing lines centred at the DXF block's point. The DXF block's two panes and the wall gap must each measure 1600 mm. The projecting sill is excluded. |
| A201 North elevation | 1:50 | Both jambs measured from the east end of the facade, with the head 2100 mm above ground. |
| A601 Ground opening schedule | NTS | The W01 row for Café, between its two rules. This enlarges the table on the same ground sheet four times. |

The [receiver](window-page-readback.ts) reads the final page elements and their embedded
images in jsdom. It measures the objects and checks the frames in both versions. An ambiguous
row, hidden window or missing match stops issue. In the linked copy it clicks the four
cross-references and checks which rectangle becomes `:target`. The index and tabs lead to
sheets. A cross-reference that leads only to a sheet fails.

The receiver compares the crops and scales with a second set of handwritten values. It also
requires the complete stylesheet to match its own copy, including whitespace. These comparisons
catch differences between the two copies. A mistake made in both copies can pass. Check the
rendered sheets as well.

The screen index in `header` disappears in print. In paper mode the receiver checks the numbered
tabs in each sheet's `nav` as its printed index. The header cannot stand in for missing tabs.

## Check locally in a browser

jsdom follows fragments without laying out or printing the page. Open both linked files and
use the index to reach A101. Follow A201 and return, then A601 and return. After each click
check that the red outline is in view around the object above. In particular, check the lower
opening on the right of the north elevation and W01 above the Chinese room's W02 row.
Use the tabs to check the page numbers in the reversed copy.

Print-preview `paper.html` and `reversed-paper.html` on landscape A4 at 100% with browser headers
and footers off.
Check for exactly three sheets, no clipped references, and a readable numbered index on each
sheet. Use only the printed drawing numbers and the ground W01 key to make both round trips.
The frame stays visible without a link or a URL fragment.
