# The four sheets in one PDF

Somebody gets a PDF and wants to go from a door on the plan to its detail, its row in the quantities and what
changed about it, and back to the same door. This makes that file for [the two-door flat](README.md), or for a
plan of your own. Run it from the repository root after `npm ci` and `npm run build`:

```sh
node tools/editor-host/delivery/sheets.mjs C --pdf flat-C.pdf
node tools/editor-host/delivery/sheets.mjs C --pdf turned.pdf --order R401,Q301,D201,A101
node tools/editor-host/delivery/sheets.mjs C --pdf paper.pdf --no-links
```

| Sheet | What is on it |
|---|---|
| A101 | The plan, drawn by the compiler at 1:100, and where each door, room and window goes on |
| D201 | The [detail of one door](README.md#the-detail-of-one-door) at 1:10 |
| Q301 | The [quantities](README.md#the-quantities-row-by-row), one line for each row |
| R401 | The [revision sheet](REVISIONS.md), one line for each row |

All four are A3, and A101 and D201 are to scale when printed at 100%. Each prints its number, project, revision, unit,
scales and an index of the set. In another order the page numbers change and the sheet numbers stay.

The file is vector with real text. `--json` prints where everything went: each view's scale, crop and zero, each
object's or row's frame, and each reference with its way back. Lengths are millimetres from the page's top left.
That is what was written, not a reading of the file. R401 therefore lists the final PDF as `not run`.

## Your own drafts

```sh
node tools/editor-host/delivery/sheets.mjs new.arch --parent old.arch --brief brief.json --parts parts.jsonl --records paving.jsonl --pdf set.pdf
```

- `--parts` takes the records of [the door's parts](README.md#supply-the-records) and `--records` those of the
  quantities. Write either again for each further file. `--parent-records`, `--record` and `--record-digest` are as in
  [the revision sheet](REVISIONS.md#your-own-drafts).
- [The brief](REVISIONS.md#the-brief) needs these `sheets`: A101 that shows `"plan"`, D201 that shows one door, and
  Q301 that shows `"quantities"`. The last may have another number of one or two capitals and up to four digits.
- A file that is already there is not written over.
- Exit code 1 means that the PDF was made and something is to settle first. The command prints what. Exit code 2 means a wrong command,
  or sheets that cannot be made, and then there is no file.

## References

- Every reference is printed as a sheet number with the row or the object, such as `Q301 1.net.bedroom`, and is a link
  as well. Each row and object carries its way back. With `--no-links` the same words stand in the same places.
- A link to a row or to the section shows just that. A link to an object on the plan shows 25 mm more on every side, so
  the object is in the middle. In the JSON these are `view_mm` and `frame_mm`.
- On the plan, a triangle beside a name leads to the change on R401. Only doors, openings, windows, rooms and walls with
  an id can have one. A101 says how many other changes R401 lists, such as furniture or a door without an id.
- A row about something that is no longer in the plan has no way to A101.

## An inset

`--inset inset.json` puts a picture of the same draft on A101, marked as not to scale. The PNG stands beside that file:

```json
{
  "image": "flat-C.png",
  "source_hash": "2a3d5f220273fde51787082470fcaf49baaa09ab97300f7c84aabaa9ca109d1e",
  "projection": "Isometric",
  "view": "the south-west",
  "shows": "walls, doors and the window",
  "missing": "roof and furniture",
  "assumes": "the default heights"
}
```

The image is a file name without a folder. Save the PNG with 8 bits for each colour and without interlacing, at most
4 MB and 16 million pixels. It is read to the last pixel first, and a damaged one ends the command with exit code 2.
The texts have six lines under the picture.

`source_hash` is the SHA-256 of the plan's text without a byte order mark. With another one the picture is left out, and the sheet says so. Nothing
here can tell whether the picture really shows that draft. With or without it, every other part of the set is the same.

## When there is no file

| The case | Why it stops |
|---|---|
| A sheet number used twice, left out or unknown | One number names one sheet |
| A reference that could mean two objects | It could lead to the wrong one |
| More rows, text or references than a page holds | There is no fifth page |
| An inset that is damaged, or whose texts need over six lines | It would print broken or cut |
| The plan does not fit at the scale it prints itself | Its title block would be wrong. A plan without a scale is tried from 1:100 to 1:1000 |
| No free place on the plan for a name | A reader on paper could not find the object |
| A character that no font here has | It would print as an empty box |

## What may be cut

Cells, notes and titles are written to the end. Four things are cut, and each is a problem with exit code 1:

- `foot-cut`: a name too long for its line in the foot of a sheet.
- `value-cut`: a value or a warning's text of over 200 characters, of which R401 shows the beginning.
- `name-cut`: a long name that `detail.mjs` shortens on D201.
- `notes-cut`: more notes than D201 holds. `detail.mjs` prints them all.

R401 takes some lists and problems from the [revision sheet](REVISIONS.md), which shortens them itself:

- A list of more than eight names, such as the rows a total is made of or the rows a figure follows, gives eight and the
  number of the others.
- `asked-not-done` shows the first 60 characters of each of its two values, and `statement-has-more` the first 60 of
  each change of a word. Both end the command with exit code 1 themselves.

## Limits

- One storey, and one door in detail. The plan has 300 × 250 mm of A101, so a plan that sets A3 paper for itself does not fit.
- Names on the plan keep clear of walls, words and door leaves. They can cover furniture.
- It works for small plans, up to about a dozen objects that changed.

## How it was tried first

Two ways to put an existing vector drawing on a page with links were tried in January 2027, on A101 and a segment of
100 mm. PDF.js 5.4.296 (`pdfjs-dist`) read both files back.

| Written with | Result |
|---|---|
| `pdf-lib` 1.17.1, which embeds the page `toPdf()` makes | Scale, words and links both ways came through. It would be one more download, and D201 is an SVG it cannot embed |
| `pdfkit` 0.20.2, which `toPdf()` itself draws with | The same came through. `toPdf()` takes the document it is to draw in, so the plan is drawn straight onto A101 |

The script uses `pdfkit`, as `npm ci` installs it already. To read a file with the other program, install it in an
empty folder outside the repository, with the PDF beside it:

```sh
npm init -y
npm install --ignore-scripts pdfjs-dist@5.4.296
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const pdf = await getDocument({ data: new Uint8Array(readFileSync("flat-C.pdf")) }).promise;
const mm = (v) => Math.round((v / 72) * 25400) / 1000;
for (let n = 1; n <= pdf.numPages; n++) {
  const page = await pdf.getPage(n);
  const { items } = await page.getTextContent();
  console.log(n, page.view.map(mm), items.length, "texts");
  for (const { rect, dest } of await page.getAnnotations()) {
    const [to, , ...box] = await pdf.getDestination(dest);
    console.log(" ", rect.map(mm), "to page", (await pdf.getPageIndex(to)) + 1, box.map(mm));
  }
}'
```
