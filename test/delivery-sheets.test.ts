/** The plan, a detail, the quantities and the revision sheet as one PDF, measured and followed in the file itself (AF132). */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { connect } from "../packages/mcp/test/helpers.js";
import { sha256 } from "./helpers/digest.js";
import { entriesRun } from "./helpers/entry-loaded.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { pdfObjects, pdfOperators } from "./helpers/pdf-content.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { exampleSet, main, sheetSet } from "../tools/editor-host/delivery/sheets.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { fakeClient, start } from "../tools/editor-host/receipts.mjs";

type Row = Record<string, any>;
type Box = [number, number, number, number];
interface Page {
  size: [number, number];
  /** Straight pieces of every stroked path, in millimetres from the top left. */
  lines: Box[];
  /** `box` holds the letters: as wide as the font says, from a little under the line to the capitals. */
  texts: { at: [number, number]; text: string; box: Box }[];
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
        const below = /\/DescendantFonts \[(\d+) 0 R\]/.exec(get(m[2]!).dict)![1]!;
        const wide = numbers(/\/W \[0 \[([^\]]*)\]/.exec(get(below).dict)![1]!);
        return [m[1]!, { glyphs, wide }] as const;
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
    let font = { glyphs: new Map<number, string>(), wide: [] as number[] };
    let size = 0;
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
      } else if (op === "Tf") {
        font = fonts.get(args[0]!.slice(1))!;
        size = n[1]!;
      } else if (op === "Tm") text = multiply(n, ctm);
      else if (op === "TJ") {
        const codes = [...args[0]!.matchAll(/<([0-9a-f]+)>/gi)]
          .flatMap((m) => m[1]!.match(/.{4}/g)!)
          .map((c) => Number.parseInt(c, 16));
        const kern = [...args[0]!.matchAll(/(?<=[\s[>])-?[\d.]+(?=[\s\]<])/g)].reduce(
          (sum, m) => sum + Number(m[0]),
          0,
        );
        const w = ((codes.reduce((sum, c) => sum + font.wide[c]!, 0) - kern) / 1000) * size;
        const [low, high] = [-0.21 * size, 0.75 * size];
        const corners = [at(0, low, text), at(w, low, text), at(0, high, text), at(w, high, text)];
        const [xs, ys] = [corners.map((q) => q[0]), corners.map((q) => q[1])];
        page.texts.push({
          at: at(0, 0, text),
          text: codes.map((c) => font.glyphs.get(c)).join(""),
          box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        });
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
/** Every word is inside the border of its sheet, and none of the foot's runs into the corner with the index. */
function framed(file: Page[]) {
  for (const page of file)
    for (const { box, text } of page.texts) {
      expect(box[0] >= 7 && box[1] >= 7 && box[2] <= 413 && box[3] <= 290, `${text}: ${box}`).toBe(true);
      if (box[1] > 271 && box[0] < 324) expect(box[2], text).toBeLessThan(324);
    }
}
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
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

    it("keeps every word inside its border, and its place names in byte order", () => {
      framed(pages);
      // A reader may look a name up by halving the list, so it has to be sorted the way bytes are.
      const names = [
        ...Buffer.from(c.pdf)
          .toString("latin1")
          .matchAll(/\((\w+)\) \[\d+ 0 R \/Fit/g),
      ].map((m) => m[1]!);
      expect(names.length).toBeGreaterThan(40);
      expect(names).toEqual([...names].sort());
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

  describe("the checks on R401", () => {
    async function checked(lock: string[]) {
      const input = exampleSet("C");
      const host: Row = start({ parent: input.was.source, lock });
      const real = await connect();
      const client = fakeClient(host.record, (args: any) => real.callTool(args));
      host.propose(input.now.source);
      for (const tool of ["impact", "validate"]) await client(host.request(tool));
      return said(read((await sheetSet({ ...input, record: host.save() })).pdf)[3]!).join(" ");
    }

    it("keep what a passed lock check leaves open, and not the rest twice", async () => {
      const some = await checked(["entry"]);
      expect(some).toContain("check.impact.locks: the lock check did not name east");
      expect(some).not.toContain("No lock was checked");
      expect(await checked([])).toContain(
        "every check in the record passed. No lock was checked, as the record names none",
      );
      // A check that did not run says so in its row, and only there.
      expect(said(pages[3]!).filter((t) => t.includes("check.impact.locks"))).toEqual(["check.impact.locks"]);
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
      ...["Q301 and more", "q301", "Quantities", "Q12345", "数量", "Q301".repeat(60)].map(
        (no): [string, () => unknown, undefined, RegExp] => [
          `the sheet number ${no.slice(0, 20)}`,
          () => own(fits, { sheets: sheets(["A101", "plan"], ["D201", door], [no, "quantities"]) }),
          undefined,
          /one or two capitals and up to four digits/,
        ],
      ),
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

    it("writes no name over a wall, a word or a door's leaf", async () => {
      // Small rooms, so that the first place tried for a name is often taken.
      const plan = (split: number) => `plan "Tight" {
  units mm
  grid 1
  room id=north at (100,100) size 3800 x ${split}
  room id=south at (100,${100 + split}) size 3800 x ${5800 - split}
  room id=bad at (3900,100) size 1900 x 5800 label "浴室和洗衣"
  walls from rooms exterior 200 partition 100
  door id=inside between north and south at center width 900 swing into north
  door id=entry on south.left at center width 900 swing into south
  door id=third between bad and south at center width 900 hinge right swing into bad
  window id=w1 on north.top at center width 1200
  window id=w2 on bad.right at center width 1200
  dim (100,-100) -> (3900,-100) offset 300 text "3800"
  dim (-100,100) -> (-100,5900) offset 300 text "5800"
}
`;
      const { pdf, report } = await sheetSet(own(plan(2500), { was: plan(2600) }));
      const [page] = read(pdf);
      framed([page!]);
      const { model_zero_mm: zero, denominator } = report.sheets[0].views[0];
      const mm = (x0: number, y0: number, x1: number, y1: number): Box => [
        zero.x + x0 / denominator,
        zero.y + y0 / denominator,
        zero.x + x1 / denominator,
        zero.y + y1 / denominator,
      ];
      const walls = {
        top: mm(0, 0, 5900, 200),
        bottom: mm(0, 5800, 5900, 6000),
        left: mm(0, 0, 200, 6000),
        right: mm(5700, 0, 5900, 6000),
        "north and south": mm(200, 2550, 3850, 2650),
        "bad and the others": mm(3850, 200, 3950, 5800),
      };
      // Each leaf stands open at right angles to its wall, 900 mm from the hinge.
      const leaves = {
        inside: mm(1550, 1650, 2450, 2600),
        entry: mm(100, 3800, 1100, 4700),
        third: mm(3900, 3800, 4850, 4700),
      };
      const ids = ["inside", "entry", "third", "north", "south", "bad", "w1", "w2"];
      const mine = page!.texts.filter((t) => t.box[2] < 309 && t.box[3] < 259);
      const names = mine.filter((t) => ids.includes(t.text) || t.text.includes("|"));
      expect(names.map((t) => t.text)).toEqual(expect.arrayContaining(ids));
      const others = mine.filter((t) => !names.includes(t));
      expect(others.map((t) => t.text)).toEqual(expect.arrayContaining(["浴室和洗衣", "3800", "5800"]));
      for (const [i, name] of names.entries()) {
        for (const [what, box] of [...Object.entries(walls), ...Object.entries(leaves)])
          expect(meet(name.box, box), `${name.text} on ${what}`).toBe(false);
        for (const t of [...others, ...names.slice(i + 1)])
          expect(meet(name.box, t.box), `${name.text} on ${t.text}`).toBe(false);
      }
    });

    it("says on the plan what has no triangle there, with how many", async () => {
      const plan = (x: number, w: number) => `plan "Marks" {
  units mm
  grid 1
  room id=a at (100,100) size 5000 x 5000
  room id=b at (5100,100) size 5000 x 5000
  walls from rooms exterior 200 partition 100
  door id=inside between a and b at center width 900 swing into a
  door on a.bottom at center width ${w} swing into a
  furniture stove at (${x},500) size 600x600
  furniture id=table sofa at (${x},2500) size 1800x900
}
`;
      const { pdf, report } = await sheetSet(own(plan(6000, 900), { was: plan(6500, 800) }));
      const legend = (page: Page) =>
        page.texts
          .filter((t) => t.at[1] > 260 && t.at[1] < 270 && t.at[0] > 50)
          .map((t) => t.text)
          .join(" ");
      expect(legend(read(pdf)[0]!)).toBe(
        "A triangle marks a door, opening, window, room or wall with an id that changed since the draft this one was made from. Without a triangle, see R401: changes to other things: 1, things without an id, only before: 2, things without an id, only now: 2. The index says where each object goes on.",
      );
      expect(report.sheets[0].views[0].unmarked).toEqual({ changes: 1, only_before: 2, only_now: 2 });
      // What moved with the parameter has its triangles, so there is nothing to add.
      expect(legend(pages[0]!)).not.toContain("Without a triangle");
    });

    it("writes long texts in full and inside the border", async () => {
      const inputs: Row = own(revisions.C.source.replace("Keep the latest width", "户".repeat(60)));
      inputs.brief.value.reason = "改".repeat(120);
      inputs.brief.value.revision = "新".repeat(15);
      inputs.brief.value.parent = "旧".repeat(15);
      const { pdf, report } = await sheetSet(inputs);
      const file = read(pdf);
      framed(file);
      const text = said(file[3]!).join("");
      for (const whole of [inputs.brief.value.reason, inputs.brief.value.revision, inputs.brief.value.parent])
        expect(text).toContain(whole);
      expect(report.problems.filter((p: Row) => p.code === "foot-cut")).toEqual([]);
      // The foot has one line for each thing. What does not fit there is a problem, and not only three dots.
      inputs.now.source = inputs.now.source.replace("户".repeat(60), "户".repeat(130));
      const cut = await sheetSet(inputs);
      framed(read(cut.pdf));
      expect(cut.report.problems.filter((p: Row) => p.code === "foot-cut").map((p: Row) => p.sheet)).toEqual([
        "A101",
        "D201",
        "Q301",
        "R401",
      ]);
    });

    it("writes a cell and a note of more than 240 characters to the end", async () => {
      const ids = Array.from({ length: 9 }, (_, i) => `window_with_a_long_name_${i}_${"x".repeat(12)}`);
      const source = (n: number) => `plan "Long" {
  units mm
  grid 1
  room id=a at (100,100) size 24000 x 6000
  room id=b at (100,6100) size 24000 x 6000
  walls from rooms exterior 200 partition 100
  door id=inside between a and b at center width 900 swing into a
${ids.map((id, i) => `  window id=${id} at (${1500 + Math.floor(i / 2) * 5000},${i % 2 ? 12100 : 100}) width ${n} wall exterior\n`).join("")}}
`;
      const { pdf } = await sheetSet(own(source(900), { was: source(1000) }));
      const file = read(pdf);
      framed(file);
      const { box } = file[2]!.texts.find((t) => t.text === "1.windows.window.900")!;
      const next = Math.min(...file[2]!.texts.filter((t) => t.at[0] < 12 && t.at[1] > box[3]).map((t) => t.at[1]));
      const cell = file[2]!.texts
        .filter((t) => t.at[0] > 56 && t.at[0] < 98 && t.at[1] > box[1] && t.at[1] < next - 1)
        .map((t) => t.text)
        .join("");
      expect(cell.replaceAll(" ", "")).toBe(ids.join(","));
      expect(said(file[2]!).join("")).not.toContain("…");
    });

    it("says when a value was already cut to 200 characters in the revision sheet", async () => {
      const line = (x: number) =>
        revisions.C.source.replace(
          /}\s*$/,
          `  furniture id=sofa sofa at (${x},1500) size 1800x900 label "${"Long name ".repeat(24)}${x}"\n}\n`,
        );
      const { report } = await sheetSet(own(line(6000), { was: line(6100) }));
      expect(report.problems.filter((p: Row) => p.code === "value-cut")[0]).toMatchObject({
        sheet: "R401",
        detail: expect.stringContaining("only the first 200 characters"),
      });
    });

    it("says when a warning's text was already cut in the revision sheet", async () => {
      const inputs: Row = exampleSet("C");
      for (const draft of [inputs.now, inputs.was])
        draft.source = draft.source.replace(/}\s*$/, "  furniture id=b bed at (600,600) size 700x1800\n}\n");
      inputs.brief.value.selected = sha256(inputs.now.source);
      inputs.brief.value.parent_hash = sha256(inputs.was.source);
      inputs.record = null;
      const { pdf, report } = await sheetSet(inputs);
      expect(said(read(pdf)[3]!).join(" ")).toContain("W_BED_UNDERSIZED");
      expect(report.problems).toEqual([
        {
          sheet: "R401",
          code: "value-cut",
          detail: "warning.W_BED_UNDERSIZED.b shows only the first 200 characters of a text",
        },
      ]);
    });

    it("says when the detail shortens the door's name", async () => {
      const door = `inside_${"x".repeat(38)}`;
      const named = (text: string) => text.replace(/\binside\b/g, door);
      const { report } = await sheetSet(own(named(revisions.C.source), { was: named(revisions.B.source), door }));
      expect(report.problems).toContainEqual(expect.objectContaining({ sheet: "D201", code: "name-cut" }));
      expect(c.report.problems).toEqual([]);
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

    const packed = (kind: number, pixels: Buffer, more: Buffer[] = [], size = [2, 1], tail = Buffer.alloc(0)) => {
      const first = Buffer.from(head);
      first.writeUInt32BE(size[0]!, 0);
      first.writeUInt32BE(size[1]!, 4);
      first[9] = kind;
      const data = Buffer.concat([deflateSync(pixels), tail]);
      return Buffer.concat([
        png.subarray(0, 8),
        chunk("IHDR", first),
        ...more,
        chunk("IDAT", data),
        chunk("IEND", Buffer.alloc(0)),
      ]);
    };
    const plte = chunk("PLTE", Buffer.from([1, 2, 3, 200, 100, 50]));
    const rgba = [0, 200, 30, 30, 255, 30, 30, 200, 0];

    it.each<[string, Buffer, number]>([
      ["RGBA", packed(6, Buffer.from(rgba)), 2],
      ["grey", packed(0, Buffer.from([0, 1, 2])), 1],
      ["a colour table", packed(3, Buffer.from([0, 1, 0]), [plte]), 1],
      ["a clear colour table", packed(3, Buffer.from([0, 1, 0]), [plte, chunk("tRNS", Buffer.from([0]))]), 2],
    ])("is drawn from %s", async (_, picture, objects) => {
      const { pdf } = await sheetSet(exampleSet("C"), { inset: { ...inset("C"), png: picture } });
      expect(read(pdf)[0]!.images).toBe(1);
      expect([...pdfObjects(pdf).values()].filter((o) => o.dict.includes("/Subtype /Image"))).toHaveLength(objects);
    });

    it.each<[string, Buffer, RegExp]>([
      ["RGBA pixels that end early", packed(6, Buffer.from(rgba.slice(0, 5))), /do not unpack to its size/],
      ["RGB pixels that end early", packed(2, Buffer.from([0, 1, 2])), /do not unpack to its size/],
      ["more pixels than its size", packed(2, Buffer.alloc(50_000_000)), /do not unpack to its size/],
      ["pixels with something after them", packed(2, Buffer.alloc(7), [], [2, 1], Buffer.from("x")), /do not unpack/],
      ["a row no reader knows", packed(6, Buffer.from([9, ...rgba.slice(1)])), /pixels are broken/],
      [
        "bytes that are no pixels",
        Buffer.concat([png.subarray(0, 33), chunk("IDAT", Buffer.from("none")), chunk("IEND", Buffer.alloc(0))]),
        /do not unpack/,
      ],
      ["a changed byte", Buffer.from(png).fill(7, 45, 46), /part is damaged/],
      ["no end", png.subarray(0, -12), /ends too early/],
      ["too many pixels", packed(2, Buffer.alloc(7), [], [5000, 5000]), /1 to 16000000 pixels/],
      ["no colour table", packed(3, Buffer.from([0, 1, 0])), /colour table/],
    ])("with %s is refused before anything is written", async (_, picture, message) => {
      const made = sheetSet(exampleSet("C"), { inset: { ...inset("C"), png: picture } });
      await expect(made).rejects.toThrow(message);
      await expect(made).rejects.toThrow(RangeError);
    });

    // About the process itself: its exit code, its message and no file. The shards have no dist/, so the package
    // import is redirected to the source; the entries show that the source is what ran.
    it("that is broken or stands elsewhere ends the command with 2 and no file", async () => {
      await settleWorkerRpc();
      await withTmpDir((dir) => {
        const { png: _, ...words } = inset("C");
        writeFileSync(join(dir, "bad.png"), packed(6, Buffer.from(rgba.slice(0, 5))));
        for (const [image, message] of [
          ["bad.png", "do not unpack to its size"],
          ["../bad.png", "a file name without a folder"],
        ]) {
          writeFileSync(join(dir, "inset.json"), JSON.stringify({ ...words, image }));
          const { result: run, entries } = entriesRun((env) =>
            spawnSync(
              process.execPath,
              [
                "--import",
                "tsx",
                "--import",
                new URL("./helpers/editor-host-source.mjs", import.meta.url).href,
                "tools/editor-host/delivery/sheets.mjs",
                "C",
                "--inset",
                join(dir, "inset.json"),
                "--pdf",
                join(dir, "out.pdf"),
              ],
              { encoding: "utf8", timeout: 50_000, env },
            ),
          );
          expect(run.error).toBeUndefined();
          expect(run.status, run.stderr).toBe(2);
          expect(run.stderr).toContain(message);
          expect(entries).toEqual(["src/index.ts"]);
          expect(existsSync(join(dir, "out.pdf"))).toBe(false);
        }
      });
    }, 120_000);

    it("whose words need more than the lines under it is refused", async () => {
      const long = {
        ...inset("C"),
        shows: "walls ".repeat(40),
        missing: "roof ".repeat(50),
        assumes: "height ".repeat(36),
      };
      await expect(sheetSet(exampleSet("C"), { inset: long })).rejects.toThrow("more than the six lines");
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
