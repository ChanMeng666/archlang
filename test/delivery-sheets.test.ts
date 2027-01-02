/** The plan, a detail, the quantities and the revision sheet as one PDF, measured and followed in the file itself (AF132). */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { sha256 } from "./helpers/digest.js";
import { pdfObjects, pdfOperators } from "./helpers/pdf-content.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { exampleSet, main, sheetSet } from "../tools/editor-host/delivery/sheets.mjs";

type Row = Record<string, any>;
type Box = [number, number, number, number];
interface Page {
  size: [number, number];
  /** Straight pieces of every stroked path, in millimetres from the top left. */
  lines: Box[];
  texts: { at: [number, number]; text: string }[];
  images: number;
  links: { rect: Box; page: number; to: Box | null }[];
}

const MM = 25.4 / 72;
const near = (a: number, b: number, by = 0.005) => Math.abs(a - b) <= by;
const within = ([x, y]: [number, number], [x0, y0, x1, y1]: Box) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const middle = ([x0, y0, x1, y1]: Box): [number, number] => [(x0 + x1) / 2, (y0 + y1) / 2];

/** Read the pages from the bytes alone: page tree, content streams, annotations and named places. */
function read(pdf: Uint8Array): Page[] {
  const objects = pdfObjects(pdf);
  const get = (id: string) => objects.get(id)!;
  const ref = (dict: string, key: string) => new RegExp(`/${key} (\\d+) 0 R`).exec(dict)?.[1];
  const numbers = (s: string) => s.trim().split(/\s+/).map(Number);
  const root = [...objects.values()].find((o) => o.dict.includes("/Type /Catalog"))!.dict;
  const kids = [...get(ref(root, "Pages")!).dict.matchAll(/(\d+) 0 R/g)].map((m) => m[1]!);
  const places = new Map<string, { page: number; to: Box | null }>();
  const flip = (height: number, [x0, y0, x1, y1]: number[]): Box => [
    x0! * MM,
    (height - y1!) * MM,
    x1! * MM,
    (height - y0!) * MM,
  ];
  const height = (id: string) => numbers(/\/MediaBox \[([^\]]+)\]/.exec(get(id).dict)![1]!)[3]!;
  for (const m of get(ref(root, "Names")!).dict.matchAll(/\((\w+)\) \[(\d+) 0 R \/(FitR|Fit)([^\]]*)\]/g))
    places.set(m[1]!, {
      page: kids.indexOf(m[2]!) + 1,
      to: m[3] === "FitR" ? flip(height(m[2]!), numbers(m[4]!)) : null,
    });
  return kids.map((id) => {
    const { dict } = get(id);
    const [, , w, h] = numbers(/\/MediaBox \[([^\]]+)\]/.exec(dict)![1]!);
    const resources = get(ref(dict, "Resources")!).dict;
    const fonts = new Map(
      [...resources.matchAll(/\/(F\d+) (\d+) 0 R/g)].map((m) => {
        const glyphs = new Map<number, string>();
        const map = get(ref(get(m[2]!).dict, "ToUnicode")!).stream!;
        const utf16 = (hex: string) => String.fromCharCode(...hex.match(/.{4}/g)!.map((c) => Number.parseInt(c, 16)));
        for (const range of map.matchAll(/<([0-9a-f]+)> <([0-9a-f]+)> \[([^\]]*)\]/gi))
          for (const [i, hex] of [...range[3]!.matchAll(/<([0-9a-f ]+)>/gi)].entries())
            glyphs.set(Number.parseInt(range[1]!, 16) + i, utf16(hex[1]!.replaceAll(" ", "")));
        return [m[1]!, glyphs] as const;
      }),
    );
    const page: Page = { size: [w! * MM, h! * MM], lines: [], texts: [], images: 0, links: [] };
    let ctm = [1, 0, 0, 1, 0, 0];
    const saved: number[][] = [];
    const multiply = (m: number[], n: number[]) => [
      m[0]! * n[0]! + m[1]! * n[2]!,
      m[0]! * n[1]! + m[1]! * n[3]!,
      m[2]! * n[0]! + m[3]! * n[2]!,
      m[2]! * n[1]! + m[3]! * n[3]!,
      m[4]! * n[0]! + m[5]! * n[2]! + n[4]!,
      m[4]! * n[1]! + m[5]! * n[3]! + n[5]!,
    ];
    const at = (x: number, y: number, m = ctm): [number, number] => [
      (x * m[0]! + y * m[2]! + m[4]!) * MM,
      (h! - (x * m[1]! + y * m[3]! + m[5]!)) * MM,
    ];
    let path: Box[] = [];
    let start: [number, number] = [0, 0];
    let pen = start;
    let font = new Map<number, string>();
    let text = ctm;
    for (const { op, args } of pdfOperators(get(ref(dict, "Contents")!).stream!)) {
      const n = args.map(Number);
      const to = (next: [number, number]) => {
        path.push([...pen, ...next]);
        pen = next;
      };
      if (op === "q") saved.push(ctm);
      else if (op === "Q") ctm = saved.pop()!;
      else if (op === "cm") ctm = multiply(n, ctm);
      else if (op === "m") start = pen = at(n[0]!, n[1]!);
      else if (op === "l") to(at(n[0]!, n[1]!));
      else if (op === "c") pen = at(n[4]!, n[5]!);
      else if (op === "h") to(start);
      else if (op === "re") {
        const [x, y, rw, rh] = n as Box;
        start = pen = at(x, y);
        for (const q of [at(x + rw, y), at(x + rw, y + rh), at(x, y + rh), start]) to(q);
      } else if (/^(S|f\*?|B\*?|n)$/.test(op)) {
        if (/[SB]/.test(op)) page.lines.push(...path);
        path = [];
      } else if (op === "Tf") font = fonts.get(args[0]!.slice(1))!;
      else if (op === "Tm") text = multiply(n, ctm);
      else if (op === "TJ") {
        const codes = [...args[0]!.matchAll(/<([0-9a-f]+)>/gi)].flatMap((m) => m[1]!.match(/.{4}/g)!);
        page.texts.push({ at: at(0, 0, text), text: codes.map((c) => font.get(Number.parseInt(c, 16))).join("") });
      } else if (op === "Do") page.images++;
    }
    for (const m of (/\/Annots \[([^\]]*)\]/.exec(dict)?.[1] ?? "").matchAll(/(\d+) 0 R/g)) {
      const note = get(m[1]!).dict;
      const goal = /\/D \((\w+)\)/.exec(get(ref(note, "A")!).dict)![1]!;
      const rect = flip(h!, numbers(/\/Rect \[([^\]]+)\]/.exec(note)![1]!));
      page.links.push({ rect, ...places.get(goal)! });
    }
    return page;
  });
}

const said = (page: Page) => page.texts.map((t) => t.text);
const pageOf = (pages: Page[], no: string) =>
  pages.findIndex(
    (p) =>
      said(p).some((t) => /^Page \d of 4$/.test(t)) &&
      near(p.texts.find((t) => t.text === no && near(t.at[0], 12))?.at[1] ?? 0, 281),
  );
/** What a link stands on, in the words printed there. */
const label = (page: Page, rect: Box) =>
  page.texts
    .filter((t) => within([t.at[0] + 0.5, t.at[1] - 0.5], rect))
    .map((t) => t.text)
    .join(" ");

/** The building's own corner on the page, and how wide and deep it is, from the longest drawn lines of the plan. */
function building(page: Page, least = 70) {
  const plan = page.lines.filter(
    ([x0, y0, x1, y1]) => Math.min(x0, x1) > 9.5 && Math.max(x0, x1) < 308 && Math.max(y0, y1) < 259,
  );
  const long = plan.filter(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) > least);
  const xs = long.flatMap(([a, , b]) => [a, b]);
  const ys = long.flatMap(([, a, , b]) => [a, b]);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
    plan,
  };
}
const upright = (lines: Box[]) => lines.filter(([x0, , x1]) => near(x0, x1));

/** A plan of one's own, with a brief that asks for nothing. */
const own = (
  now: string,
  { was = revisions.B.source, door = "inside", sheets = undefined as Row[] | undefined } = {},
) => ({
  now: { file: "own.arch", source: now, evidence: [] },
  was: { file: "old.arch", source: was, evidence: [] },
  record: null,
  brief: {
    file: "brief.json",
    value: {
      revision: "2",
      parent: "1",
      reason: "Try it",
      sheets: sheets ?? [
        { no: "A101", shows: "plan" },
        { no: "D201", shows: [{ object: door }] },
        { no: "Q301", shows: "quantities" },
      ],
    },
  },
});

const HAS_PDFKIT = await import("pdfkit" as string).then(
  () => true,
  () => false,
);

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("the four sheets as one PDF", { timeout: 30_000 }, () => {
  let c: { pdf: Uint8Array; report: Row };
  let pages: Page[];
  beforeAll(async () => {
    c = await sheetSet(exampleSet("C"));
    pages = read(c.pdf);
  }, 30_000);

  describe("the file", () => {
    it("has four A3 pages, each with its number, project, revision, unit and scales", () => {
      expect(pages).toHaveLength(4);
      for (const [i, no] of ["A101", "D201", "Q301", "R401"].entries()) {
        expect(pageOf(pages, no), no).toBe(i);
        expect(near(pages[i]!.size[0], 420) && near(pages[i]!.size[1], 297), no).toBe(true);
        const words = said(pages[i]!);
        expect(words).toContain("Project: Keep the latest width");
        expect(words).toContain(`Page ${i + 1} of 4`);
        expect(words.find((t) => t.startsWith("Revision C, made from B. Millimetres."))).toMatch(
          ["Plan 1:100", "Section 1:10, heights 1:20, key plan 1:200", "No scale", "No scale"][i]!,
        );
        // The index on each page: three others to go to, and itself.
        for (const other of ["A101", "D201", "Q301", "R401"])
          expect(
            words.some(
              (t) =>
                t.startsWith(`${other}  `) && t.endsWith(`page ${["A101", "D201", "Q301", "R401"].indexOf(other) + 1}`),
            ),
          ).toBe(true);
      }
    });

    it("is the same file every time", async () => {
      const again = await sheetSet(exampleSet("C"));
      expect(Buffer.compare(again.pdf, c.pdf)).toBe(0);
      expect(c.report.pdf).toEqual({ bytes: c.pdf.length, sha256: sha256(c.pdf) });
    });

    // 12000 × 8000 mm outside, partition 100 mm on its axis, and the door's opening from 3475.5 to 4524.5 (four-sheets.md).
    it.each([
      ["B", 5000],
      ["C", 4500],
    ])("draws the plan of %s at 1:100, with the partition at %i", async (id, split) => {
      const page = id === "C" ? pages[0]! : read((await sheetSet(exampleSet(id))).pdf)[0]!;
      const { x, y, w, h, plan } = building(page);
      expect(w).toBeCloseTo(120, 2);
      expect(h).toBeCloseTo(80, 2);
      for (const face of [split - 50, split + 50]) {
        const on = upright(plan).filter(([a]) => near(a - x, face / 100));
        const ends = on.flatMap(([, a, , b]) => [(a - y) * 100, (b - y) * 100]);
        expect(
          ends.some((e) => near(e, 3475.5, 0.5)),
          `${face}`,
        ).toBe(true);
        expect(
          ends.some((e) => near(e, 4524.5, 0.5)),
          `${face}`,
        ).toBe(true);
        expect(
          on.some(([, a, , b]) => Math.min(a, b) - y < 40 && Math.max(a, b) - y > 40.001 && Math.abs(a - b) > 11),
        ).toBe(false);
      }
    });

    it("draws the section at 1:10: 100 mm at the stop, 95.5 mm at the handle, 104.9 mm across the opening", () => {
      const lengths = upright(pages[1]!.lines)
        .filter(([x]) => x < 200)
        .map(([, a, , b]) => Math.abs(a - b));
      for (const mm of [100, 95.5, 103.9, 104.9])
        expect(
          lengths.some((l) => near(l, mm)),
          `${mm}`,
        ).toBe(true);
      expect(said(pages[1]!)).toEqual(expect.arrayContaining(["1000", "955", "1039", "1049"]));
    });

    it("prints each row of the quantities and of the revision sheet on one line of the page", () => {
      const row = (page: Page, no: string) => {
        const { at } = page.texts.find((t) => t.text === no)!;
        return page.texts.filter((t) => near(t.at[1], at[1])).map((t) => t.text);
      };
      expect(row(pages[2]!, "1.net.bedroom")).toEqual(
        expect.arrayContaining(["32.30 m² (32,300,000 mm²)", "36.10 m², change −3.8000 m² (−3,800,000 mm²)"]),
      );
      expect(row(pages[2]!, "1.doorway.inside")).toEqual(expect.arrayContaining(["0.1049 m² (104,900 mm²)"]));
      expect(row(pages[3]!, "quantity.1.net.living")).toEqual(
        expect.arrayContaining(["51.30 m² to 55.10 m², change +3.8000 m²"]),
      );
      expect(row(pages[3]!, "check.final-pdf")).toEqual(expect.arrayContaining(["not run"]));
      expect(row(pages[3]!, "keep.1.inside.width")).toEqual(expect.arrayContaining(["same, 1049"]));
    });
  });

  /** Where the objects stand on the page, worked out from the model by hand. */
  const spots = (page: Page): Row => {
    const { x, y } = building(page);
    return { inside: [x + 45, y + 40], entry: [x + 90, y + 79], east: [x + 119, y + 40] };
  };
  /** Every reference in the file as "sheet, words → sheet, object or row". */
  function ways(file: Page[]) {
    const order = ["A101", "D201", "Q301", "R401"].map((no) => [pageOf(file, no), no] as const);
    const name = (i: number) => order.find(([p]) => p === i)![1];
    const spot = spots(file[pageOf(file, "A101")]!);
    const out: string[] = [];
    for (const [i, page] of file.entries())
      for (const link of page.links) {
        const words = label(page, link.rect);
        if (!link.to) {
          out.push(`${name(i)} index ${words.replace(/, page \d$/, "")} → ${name(link.page - 1)}`);
          continue;
        }
        const goal = file[link.page - 1]!;
        const [cx, cy] = middle(link.to);
        let what = Object.keys(spot).find(
          (k) => name(link.page - 1) === "A101" && near(cx, spot[k][0], 1.5) && near(cy, spot[k][1], 1.5),
        );
        // A row is the one whose number stands in the rectangle. A room or wall is the nearest name.
        what ??=
          name(link.page - 1) === "A101"
            ? goal.texts
                .filter((t) => t.at[0] < 308)
                .sort((a, b) => Math.hypot(a.at[0] - cx, a.at[1] - cy) - Math.hypot(b.at[0] - cx, b.at[1] - cy))[0]!
                .text
            : name(link.page - 1) === "D201"
              ? "section 1"
              : goal.texts
                  .filter((t) => t.at[0] < 12 && within(t.at, link.to!))
                  .map((t) => t.text)
                  .join("+");
        out.push(`${name(i)} ${words} → ${name(link.page - 1)} ${what}`);
      }
    return out.sort();
  }

  describe("the references", () => {
    it("lead from the door, the rooms and the window to their rows and back to the same object", () => {
      const all = ways(pages);
      for (const way of [
        "A101 inside → D201 section 1",
        "D201 A101 inside → A101 inside",
        "A101 bedroom → Q301 1.net.bedroom",
        "Q301 A101 bedroom → A101 bedroom",
        "A101 living → Q301 1.net.living",
        "A101 east → Q301 1.windows.window.1800",
        "Q301 A101 east → A101 east",
        "D201 Q301 1.doorway.inside → Q301 1.doorway.inside",
        "Q301 D201 section 1 → D201 section 1",
        "A101 R401 change.1.door.inside.position → R401 change.1.door.inside.position",
        "D201 R401 change.1.door.inside.position → R401 change.1.door.inside.position",
        "R401 A101 inside → A101 inside",
        "R401 D201 section 1 → D201 section 1",
        "R401 Q301 1.net.bedroom → Q301 1.net.bedroom",
        "Q301 R401 quantity.1.net.bedroom → R401 quantity.1.net.bedroom",
        "R401 A101 entry → A101 entry",
        "R401 A101 bedroom|living → A101 bedroom|living",
        "A101 index R401  Revision sheet → R401",
      ])
        expect(all).toContain(way);
      // What is printed is where it goes: nobody lands on the other door.
      for (const way of all) {
        const [from, to] = way.split(" → ") as [string, string];
        if (/ (A101|Q301|R401) \S/.test(from) && !from.includes(" index ")) expect(to, way).toBe(from.slice(5));
      }
      expect(all.length).toBeGreaterThan(70);
    });

    it("keep their sheet numbers in another page order, and only the page numbers move", async () => {
      const turned = read((await sheetSet(exampleSet("C"), { order: ["R401", "Q301", "D201", "A101"] })).pdf);
      expect(["R401", "Q301", "D201", "A101"].map((no) => pageOf(turned, no))).toEqual([0, 1, 2, 3]);
      expect(ways(turned)).toEqual(ways(pages));
      expect(said(turned[3]!)).toContain("A101  Plan, page 4");
      const body = (page: Page) => said(page).filter((t) => !/page \d$|^Page \d/.test(t));
      for (const [i, page] of turned.entries()) expect(body(page)).toEqual(body(pages[3 - i]!));
    });

    it("can be gone on paper: without links the same words stand in the same places", async () => {
      const { pdf, report } = await sheetSet(exampleSet("C"), { links: false });
      const paper = read(pdf);
      expect(paper.map((p) => p.links.length)).toEqual([0, 0, 0, 0]);
      expect(pdf.toString("latin1")).not.toContain("/FitR");
      expect(paper.map((p) => p.texts)).toEqual(pages.map((p) => p.texts));
      // Each printed label is the number of a row, a door's section or a name that stands on the sheet it names.
      let gone = 0;
      for (const { label: words } of report.links) {
        const [no, ...rest] = words.split(" ");
        const there = said(paper[pageOf(paper, no)]!);
        const what = rest.join(" ");
        expect(
          what === "section 1" ? there.some((t) => t.startsWith("1  Horizontal section")) : there.includes(what),
          words,
        ).toBe(true);
        gone++;
      }
      expect(gone).toBeGreaterThan(60);
    });

    it("are all in the report, with scale, unit, crop and place of each view", () => {
      const [plan] = c.report.sheets[0].views;
      const { x, y } = building(pages[0]!);
      expect(plan).toMatchObject({ name: "plan", denominator: 100, crop_mm: { x: 9, y: 9, w: 300, h: 250 } });
      expect(near(plan.model_zero_mm.x, x) && near(plan.model_zero_mm.y, y)).toBe(true);
      expect(c.report.sheets[1].views).toMatchObject([
        { name: "section", denominator: 10 },
        { denominator: 20 },
        { denominator: 200 },
      ]);
      for (const { from, to } of c.report.links)
        expect(c.report.links.some((l: Row) => l.from.dest === to.dest && l.to.dest === from.dest)).toBe(true);
      expect(c.report.problems).toEqual([]);
    });
  });

  describe("what stops the set", () => {
    const sheets = (...list: [string, unknown][]) => list.map(([no, shows]) => ({ no, shows }));
    const door = [{ object: "inside" }];
    const fits = revisions.C.source;
    it.each<[string, () => unknown, Row | undefined, RegExp]>([
      [
        "a sheet twice in the order",
        () => exampleSet("C"),
        { order: ["A101", "D201", "D201", "R401"] },
        /each of A101, D201, Q301, R401 once/,
      ],
      ["a sheet left out of the order", () => exampleSet("C"), { order: ["A101", "D201", "R401"] }, /once/],
      [
        "a brief with two plans",
        () => own(fits, { sheets: sheets(["A101", "plan"], ["A102", "plan"], ["D201", door], ["Q301", "quantities"]) }),
        undefined,
        /one sheet that shows the plan, and it names 2/,
      ],
      [
        "a number used twice",
        () => own(fits, { sheets: sheets(["A101", "plan"], ["A101", door], ["Q301", "quantities"]) }),
        undefined,
        /written twice/,
      ],
      [
        "the revision sheet's number on another sheet",
        () => own(fits, { sheets: sheets(["A101", "plan"], ["D201", door], ["R401", "quantities"]) }),
        undefined,
        /Two sheets would carry one number/,
      ],
      [
        "a detail that prints another number",
        () => own(fits, { sheets: sheets(["A101", "plan"], ["D202", door], ["Q301", "quantities"]) }),
        undefined,
        /drawn as D201/,
      ],
      [
        "a detail of two doors",
        () =>
          own(fits, {
            sheets: sheets(["A101", "plan"], ["D201", [...door, { object: "entry" }]], ["Q301", "quantities"]),
          }),
        undefined,
        /must show one door/,
      ],
      [
        "a plan that prints a scale it does not fit at",
        () => own(fits.replace("units mm", "units mm\n  scale 1:20")),
        undefined,
        /its own scale of 1:20/,
      ],
      [
        "two objects of one name",
        () => own(fits.replace("id=east", "id=living")),
        undefined,
        /does not resolve: E_DUP_ID/,
      ],
      [
        "a letter no font here has",
        () => own(fits.replace("Keep the latest width", "Flat 🏠")),
        undefined,
        /No font here can write "🏠"/,
      ],
    ])("%s", async (_, inputs, options, message) => {
      await expect(sheetSet(inputs(), options)).rejects.toThrow(message);
      await expect(sheetSet(inputs(), options)).rejects.toThrow(RangeError);
    });

    it("more rows than a page holds, and no fifth page", async () => {
      const row = (n: number) =>
        `plan "Row" {\n  units mm\n  grid 1\n${Array.from({ length: n }, (_, i) => `  room id=r${i} at (${i * 3000},0) size 3000 x 4000\n`).join("")}  walls from rooms exterior 200 partition 100\n${Array.from({ length: n - 1 }, (_, i) => `  door id=d${i} between r${i} and r${i + 1} at center width 800 swing into r${i}\n`).join("")}}\n`;
      await expect(sheetSet(own(row(12), { was: `${row(12)}# one more line\n`, door: "d0" }))).rejects.toThrow(
        /more than one page/,
      );
    });
  });

  describe("other plans", () => {
    it("keeps a plan's own printed scale, and reads Chinese names back", async () => {
      const source = revisions.C.source
        .replace("Keep the latest width", "双门户型")
        .replace("units mm", "units mm\n  paper A4 landscape\n  scale 1:100")
        .replace(" uses living", ' label "起居室" uses living');
      const file = read((await sheetSet(own(source))).pdf);
      expect(building(file[0]!).w).toBeCloseTo(120, 2);
      expect(said(file[0]!)).toEqual(expect.arrayContaining(["Project: 双门户型", "起居室", "1:100"]));
    });

    it("prints the scale it is drawn at in the plan's own title block", async () => {
      const source = revisions.C.source.replace(
        "units mm",
        'units mm\n  scale 1:200\n  title { project "Flat" drawn_by "Somebody" }',
      );
      const [page] = read((await sheetSet(own(source))).pdf);
      expect(building(page!, 30).w).toBeCloseTo(60, 2);
      expect(said(page!)).toEqual(expect.arrayContaining(["Flat", "Somebody", "1:200", "Plan, scale 1:200"]));
      expect(said(page!).join(" ")).not.toMatch(/not to scale/i);
    });

    it("writes no name over a wall, a word or a door's leaf when the plan is turned", async () => {
      const turned = (split: number) => `plan "Turned" {
  units mm
  grid 1
  room id=north at (100,100) size 7800 x ${split}
  room id=south at (100,${100 + split}) size 7800 x ${11800 - split}
  walls from rooms exterior 200 partition 100
  door id=inside between north and south at center width 900 swing into north
  door id=entry on south.bottom at center width 900 swing into south
}
`;
      const { pdf, report } = await sheetSet(own(turned(4400), { was: turned(4900) }));
      const [page] = read(pdf);
      const { x, y } = building(page!);
      const place = (key: string) => report.sheets[0].places.find((p: Row) => p.key === key);
      const centre = ({ x: px, y: py, w, h }: Row) => [px + w / 2 - x, py + h / 2 - y];
      expect(centre(place("1.door.inside").frame_mm)).toEqual([expect.closeTo(40, 1), expect.closeTo(45, 1)]);
      expect(centre(place("1.room.north").frame_mm)[1]).toBeLessThan(45);
      expect(centre(place("1.room.south").frame_mm)[1]).toBeGreaterThan(45);
      const names = page!.texts.filter(
        (t) => t.at[0] < 308 && ["inside", "entry", "north", "south", "north|south"].includes(t.text),
      );
      expect(names).toHaveLength(5);
    });

    it("leaves a count that lost its only window without a way to the plan, and says which went", async () => {
      const file = read((await sheetSet(own(revisions.C.source.replace(/ *window id=east.*\n/, "")))).pdf);
      expect(said(file[2]!).join("\n")).toContain("No longer: east");
      expect(said(file[0]!)).not.toContain("east");
    });
  });

  describe("the inset", () => {
    const crc = (data: Buffer) => {
      let n = -1;
      for (const byte of data) {
        n ^= byte;
        for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
      }
      return ~n >>> 0;
    };
    const chunk = (type: string, data: Buffer) => {
      const body = Buffer.concat([Buffer.from(type), data]);
      const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
      size.writeUInt32BE(data.length);
      sum.writeUInt32BE(crc(body));
      return Buffer.concat([size, body, sum]);
    };
    const head = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(Buffer.from([0, 200, 30, 30, 30, 30, 200]))),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    const inset = (of: string) => ({
      source_hash: sha256(revisions[of].source),
      png,
      projection: "Isometric",
      view: "the south-west",
      shows: "walls and openings",
      missing: "roof and furniture",
      assumes: "default heights",
    });

    it("stands on the plan's page only, and taking it away changes nothing else", async () => {
      const { pdf, report } = await sheetSet(exampleSet("C"), { inset: inset("C") });
      const file = read(pdf);
      expect(file.map((p) => p.images)).toEqual([1, 0, 0, 0]);
      expect(said(file[0]!).join(" ")).toContain("Not to scale. Isometric, seen from the south-west.");
      expect(file.slice(1)).toEqual(pages.slice(1));
      expect(building(file[0]!)).toMatchObject({ w: building(pages[0]!).w, h: building(pages[0]!).h });
      expect(ways(file)).toEqual(ways(pages));
      for (const key of ["links", "problems", "evidence", "revision"]) expect(report[key], key).toEqual(c.report[key]);
    });

    it("of another draft is left out and named", async () => {
      const { pdf, report } = await sheetSet(exampleSet("C"), { inset: inset("B") });
      expect(read(pdf).map((p) => p.images)).toEqual([0, 0, 0, 0]);
      expect(said(read(pdf)[0]!)).toContain("Inset left out: it was not made from this draft.");
      expect(report.problems).toMatchObject([{ sheet: "A101", code: "inset-other-draft" }]);
      await expect(sheetSet(exampleSet("C"), { inset: { ...inset("C"), view: undefined } })).rejects.toThrow(
        "view must be",
      );
      await expect(sheetSet(exampleSet("C"), { inset: { ...inset("C"), png: Buffer.from("no") } })).rejects.toThrow(
        "not a PNG",
      );
    });
  });

  it("writes a new file from files, and never over one that is there", async () => {
    await withTmpDir(async (dir) => {
      const path = (name: string) => join(dir, name);
      const input = exampleSet("C");
      writeFileSync(path("new.arch"), input.now.source);
      writeFileSync(path("old.arch"), input.was.source);
      writeFileSync(path("brief.json"), JSON.stringify(input.brief.value));
      for (const e of [...input.now.evidence, ...input.parts]) writeFileSync(path(e.file), e.text);
      const args = [
        path("new.arch"),
        "--parent",
        path("old.arch"),
        "--brief",
        path("brief.json"),
        "--pdf",
        path("set.pdf"),
      ];
      for (const e of input.now.evidence) args.push("--records", path(e.file));
      for (const e of input.parts) args.push("--parts", path(e.file));
      const { output, code } = await main(args);
      expect(code).toBe(0);
      expect(output).toContain("Nobody has read it back here.");
      const made = readFileSync(path("set.pdf"));
      expect(ways(read(made))).toEqual(ways(pages));
      await expect(main(args)).rejects.toThrow("nothing is written over");
      expect(readFileSync(path("set.pdf")).equals(made)).toBe(true);
      // Something to settle is printed, and ends with 1.
      const bare = await main([
        path("old.arch"),
        "--parent",
        path("new.arch"),
        "--brief",
        path("brief.json"),
        "--no-links",
      ]);
      expect(bare.code).toBe(1);
      expect(bare.output).toContain("R401 not-the-selected-draft");
      await expect(main(["C", "--parent", path("old.arch")])).rejects.toThrow("Usage");
      await expect(main(["A"])).rejects.toThrow("Usage");
      await expect(main(["C", "--order", "A101"])).rejects.toThrow("once");
      expect(existsSync(path("A101"))).toBe(false);
    });
  });
});
