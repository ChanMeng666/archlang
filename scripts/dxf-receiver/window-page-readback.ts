/**
 * Receive just the HTML and the original RM9.372 drawings. No import from the page writer.
 * For this one handoff the only admissible artwork is the intact source SVG. Re-measure
 * inside it too: identifying the file alone cannot distinguish two windows on the same page.
 */
import { JSDOM } from "jsdom";
import { CHANGE, readElevation, readPlan, readSchedule, type Views } from "./window-views.js";

export const MAX_BYTES = 96 * 1024;
type Box = [x: number, y: number, width: number, height: number];

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function unique<T>(items: T[], what: string): T {
  requireThat(items.length === 1, `Missing or ambiguous ${what}`);
  return items[0]!;
}

function numeric(value: string | null) {
  requireThat(value && /^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)), "Invalid coordinate");
  return Number(value);
}

function coordinate(element: Element, attribute: string) {
  return numeric(element.getAttribute(attribute));
}

function box(element: Element): Box {
  return [
    coordinate(element, "x"),
    coordinate(element, "y"),
    coordinate(element, "width"),
    coordinate(element, "height"),
  ];
}

function viewport(element: Element): Box {
  const parts = element.getAttribute("viewBox")?.split(" ");
  requireThat(parts?.length === 4, "Invalid viewport");
  return parts.map(numeric) as Box;
}

function same(a: Box, b: Box) {
  return a.every((n, i) => Math.abs(n - b[i]!) < 1e-6);
}

function contained([x, y, w, h]: Box, [left, top, width, height]: Box) {
  return w > 0 && h > 0 && x >= left && y >= top && x + w <= left + width && y + h <= top + height;
}

function targetOf(v: Views) {
  const ground = unique(
    v.storeys.filter((s) => s.level === CHANGE.level),
    "storey",
  );
  const target = unique(
    ground.windows.filter((w) => w.key.id === CHANGE.id),
    "window",
  );
  requireThat(
    target.key.level === ground.level &&
      target.key.sourceSha256 === v.sourceSha256 &&
      target.key.instancePath.length === 0 &&
      target.facade.side === "north" &&
      target.facade.hidden === "no",
    "Window is not uniquely visible from the north",
  );
  requireThat(
    target.plan.width === CHANGE.to &&
      target.schedule.room === "Café" &&
      ground.windows.filter((w) => w.schedule.room === target.schedule.room).length === 1,
    "Ambiguous or changed schedule room",
  );
  const plan = unique(
    v.plans.filter((p) => p.level === CHANGE.level),
    "ground drawing",
  );
  const north = unique(
    v.elevations.filter((e) => e.side === "north"),
    "north drawing",
  );
  const [x, y] = target.plan.at;
  const block = unique(
    readPlan(plan.dxf).filter((w) => w.at[0] === x && w.at[1] === y),
    "window block",
  );
  requireThat(
    block.blockWidth === target.plan.width && block.wallGap === target.plan.width && block.scale.every((s) => s === 1),
    "DXF block or wall gap disagrees",
  );
  return { target, ground, plan, north, east: v.outer[1] };
}

type Subject = ReturnType<typeof targetOf>;

/** The `tag` elements of one CAD layer, whose groups (`A-ANNO`, `A-ANNO-2`) share its name as their label. */
export const inLayer = (art: Document, layer: string, tag: string): Element[] =>
  Array.from(art.getElementsByTagName("g"))
    .filter((g) => g.getAttribute("inkscape:label") === layer)
    .flatMap((g) => Array.from(g.getElementsByTagName(tag)));

/** Front and back lines of the glazing, at the DXF position with Y turned down for SVG. */
function glazing(art: Document, { target }: Subject): Box {
  const [cx, cy] = target.plan.at;
  const lines = inLayer(art, "A-GLAZ", "line");
  const faces = [-100, 100].map((dy) =>
    unique(
      lines.filter(
        (line) =>
          coordinate(line, "y1") === dy - cy &&
          coordinate(line, "y2") === dy - cy &&
          coordinate(line, "x1") + coordinate(line, "x2") === 2 * cx,
      ),
      "glazing face",
    ),
  );
  const [top, bottom] = faces;
  const left = coordinate(top!, "x1");
  requireThat(
    faces.every((face) => coordinate(face, "x1") === left && coordinate(face, "x2") - left === target.plan.width),
    "Wrong glazing width",
  );
  const y = coordinate(top!, "y1");
  return [left, y, target.plan.width, coordinate(bottom!, "y1") - y];
}

/** The north view reverses east and west. Match both jambs AND level-relative head height. */
function aperture(svg: string, { target, ground, east }: Subject): Box {
  const facade = readElevation(svg);
  requireThat(
    facade.side === "north" &&
      facade.scale === 50 &&
      facade.marks.some((m) => m.name === ground.name && m.elevation === ground.elevation),
    "Wrong elevation",
  );
  const [westJamb, eastJamb] = target.facade.fromWest;
  // Each difference of two coordinates can lose 0.001 mm of paper precision (RM9.372).
  const near = (a: number, b: number) => Math.abs(a - b) <= (0.001 + 1e-9) * facade.scale;
  const opening = unique(
    facade.openings.filter(
      (o) =>
        near(o.headAboveGround, ground.elevation + target.facade.head) &&
        near(o.fromLeft[0], east - eastJamb) &&
        near(o.fromLeft[1], east - westJamb),
    ),
    "north opening",
  );
  const { left, right, head, foot } = opening.paper;
  return [left, head, right - left, foot - head];
}

/** The schedule's printed cell baseline locates the row. Its two rules give the whole landing box. */
function schedule(art: Document, svg: string, { target }: Subject): Box {
  const row = unique(
    readSchedule(svg).filter((r) => r.type === "window" && r.rooms === target.schedule.room),
    "window row",
  );
  requireThat(row.tag === "W01" && row.width === target.plan.width, "Wrong schedule mark or width");
  const rules = inLayer(art, "A-ANNO", "line").filter(
    (line) => coordinate(line, "y1") === coordinate(line, "y2") && coordinate(line, "x1") < 0,
  );
  const ys = rules.map((line) => coordinate(line, "y1"));
  const top = Math.max(...ys.filter((y) => y < row.y));
  const bottom = Math.min(...ys.filter((y) => y > row.y));
  const rule = (y: number) =>
    unique(
      rules.filter((r) => coordinate(r, "y1") === y),
      "row rule",
    );
  const a = rule(top);
  const b = rule(bottom);
  const x = coordinate(a, "x1");
  const right = coordinate(a, "x2");
  requireThat(coordinate(b, "x1") === x && coordinate(b, "x2") === right, "Broken row");
  const cells = inLayer(art, "A-ANNO", "text").filter((cell) => coordinate(cell, "y") === row.y);
  requireThat(
    cells.length === 5 && cells.every((cell) => coordinate(cell, "x") > x && coordinate(cell, "x") < right),
    "Schedule cells outside row",
  );
  return [x, top, right - x, bottom - top];
}

// The receiver approves this exact screen and print layout. Keep its expectation separate
// from the host so a change to the writer's CSS cannot silently alter a checked landing.
const expectedStyle = `
@page { size: A4 landscape; margin: 10mm }
body { margin: 0; background: #eef1f3; color: #172f3a; font: 10pt/1.3 Arial, sans-serif }
header, article { width: 270mm; margin: 6mm auto; padding: 6mm; background: white }
h1, h2 { margin: 0; font-size: 15pt }
nav, footer, header { display: flex; align-items: center; gap: 5mm }
nav, footer { height: 10mm }
a { color: #075880; text-underline-offset: .7mm }
nav > * { padding: 1mm 3mm; border-bottom: .6mm solid #bfcad2 }
nav [aria-current] { border-color: #075880; font-weight: bold }
h2 { line-height: 11mm }
svg { display: block; margin: auto }
rect { fill: #ef9e15; fill-opacity: .13; stroke: #a74b0a; stroke-width: 1.5; vector-effect: non-scaling-stroke; scroll-margin: 30vh }
rect:target { fill-opacity: .35; stroke: #bc2816; stroke-width: 3 }
@media print {
  body { background: white }
  header { display: none }
  article { margin: auto; padding: 0; break-inside: avoid }
  article + article { break-before: page }
  a { color: inherit; text-decoration: none }
}`;

function soleChild(parent: Element, selector: string, what: string) {
  const child = unique(Array.from(parent.querySelectorAll(selector)), what);
  requireThat(child.parentElement === parent, `Misplaced ${what}`);
  return child;
}

// Receiver's order for this job, independent of the physical page sequence. Crops use the
// original drawing axes. A601 magnifies the table fourfold, with no model scale.
const order = {
  A101: { name: "Ground plan", scale: "1:100", crop: [-9000, -4500, 27000, 15500], mmPerUnit: 0.01 },
  A201: { name: "North elevation", scale: "1:50", crop: [13.5, 28, 270, 155], mmPerUnit: 1 },
  A601: { name: "Ground opening schedule", scale: "NTS", crop: [-15962.5, 14000, 6750, 3600], mmPerUnit: 0.04 },
} satisfies Record<string, { name: string; scale: string; crop: Box; mmPerUnit: number }>;
type NumberOnSheet = keyof typeof order;

// Each sheet has a viewport, an image and a frame in the HTML DOM. The embedded
// drawing is checked separately against the original SVG before parsing it.
const drawingAttributes = {
  svg: new Set(["width", "height", "viewBox", "overflow", "role", "aria-label"]),
  image: new Set(["x", "y", "width", "height", "href"]),
  rect: new Set(["id", "x", "y", "width", "height"]),
};

function readPage(article: Element, heading: Element, number: NumberOnSheet, subject: Subject, parser: DOMParser) {
  const spec = order[number];
  requireThat(heading.textContent === `${number} ${spec.name} · ${spec.scale} · mm`, "Wrong sheet title or scale");
  const svg = soleChild(article, "svg", "sheet viewport");
  const image = unique(Array.from(svg.querySelectorAll("image")), "sheet image");
  const rect = unique(Array.from(svg.querySelectorAll("rect")), "destination rectangle");
  requireThat(
    image.childElementCount === 0 &&
      rect.childElementCount === 0 &&
      svg.children.length === 2 &&
      svg.firstElementChild === image &&
      svg.lastElementChild === rect &&
      svg.getAttribute("overflow") === "hidden",
    "Unexpected drawing layers",
  );
  const crop = viewport(svg);
  const frame = box(rect);
  requireThat(
    same(crop, spec.crop) &&
      svg.getAttribute("width") === `${crop[2] * spec.mmPerUnit}mm` &&
      svg.getAttribute("height") === `${crop[3] * spec.mmPerUnit}mm`,
    "Stale viewport or scale",
  );
  requireThat(contained(frame, crop), "Link outside viewport");

  const prefix = "data:image/svg+xml;base64,";
  const url = image.getAttribute("href") ?? "";
  requireThat(url.startsWith(prefix), "Missing embedded SVG");
  const encoded = url.slice(prefix.length);
  const bytes = Buffer.from(encoded, "base64");
  requireThat(bytes.toString("base64") === encoded, "Invalid image encoding");
  const drawing = bytes.toString("utf8");
  requireThat(drawing === (number === "A201" ? subject.north : subject.plan).svg, "Wrong source drawing");
  const art = parser.parseFromString(drawing, "image/svg+xml");
  const original = viewport(art.documentElement);
  requireThat(same(box(image), original) && contained(crop, original), "Stale image viewport");
  const measured =
    number === "A101"
      ? glazing(art, subject)
      : number === "A201"
        ? aperture(drawing, subject)
        : schedule(art, drawing, subject);
  requireThat(same(frame, measured), "Wrong box on destination page");
  const [x, y, w, h] = frame;
  const targetMm = [x - crop[0], y - crop[1], w, h].map((n) => Number((n * spec.mmPerUnit).toFixed(6)));
  const record = {
    number,
    title: spec.name,
    unit: "mm",
    scale: spec.scale,
    crop,
    cropUnits: number === "A201" ? "paper mm" : "plan SVG units",
    mmPerUnit: spec.mmPerUnit,
    frame,
    targetMm,
  };
  return { article, rect, record };
}

export async function inspectPages(html: string, v: Views, paper = false) {
  // Bound the HTML parser separately from the fixed, trusted drawing inputs. The SVGs
  // travel as base64, so no drawing tags count against this small envelope.
  requireThat(Buffer.byteLength(html) <= MAX_BYTES && html.split("<", 129).length <= 128, "Oversized handoff");
  const subject = targetOf(v);
  const { window } = new JSDOM(html, { url: "https://example.invalid/window.html" });
  try {
    const doc = window.document;
    const style = unique(Array.from(doc.querySelectorAll("style")), "stylesheet");
    requireThat(
      style.parentElement === doc.head && style.attributes.length === 0 && style.textContent === expectedStyle,
      "Unexpected stylesheet",
    );
    requireThat(
      !doc.querySelector(
        'base, script, link, [hidden], [popover], [inert], [aria-hidden="true" i], [target], [download], [style]',
      ),
      "Unsupported page override",
    );
    for (const [tag, allowed] of Object.entries(drawingAttributes)) {
      const elements = doc.querySelectorAll(tag);
      requireThat(elements.length === 3, "Unexpected drawing layers");
      elements.forEach((element) => {
        requireThat(
          element.attributes.length <= allowed.size && element.getAttributeNames().every((name) => allowed.has(name)),
          "Unsupported page override",
        );
      });
    }
    const articles = Array.from(doc.querySelectorAll("article"));
    requireThat(articles.length === 3 && articles.every((a) => a.parentElement === doc.body), "Expected three pages");
    const headings = articles.map((a) => soleChild(a, "h2", "sheet heading"));
    const numbers = headings.map((heading) => {
      const number = soleChild(heading, "b", "drawing number");
      requireThat(heading.childElementCount === 1 && number.childElementCount === 0, "Unexpected heading markup");
      return number.textContent;
    });
    requireThat(new Set(numbers).size === 3, "Duplicate drawing number");
    const ids = Array.from(doc.querySelectorAll("[id]"), (n) => n.id);
    requireThat(new Set(ids).size === ids.length, "Duplicate fragment");
    const parser = new window.DOMParser();
    const pages = articles.map((a, i) => {
      const n = numbers[i];
      requireThat(n && Object.hasOwn(order, n) && a.id === n, "Wrong drawing number");
      return readPage(a, headings[i]!, n as NumberOnSheet, subject, parser);
    });
    const item = paper ? "span" : "a";
    // Print hides the screen header. Each sheet must carry its own complete, visible index.
    const indexes = articles.map((a) => soleChild(a, "nav", "sheet tabs"));
    if (!paper) indexes.unshift(soleChild(doc.body, "header", "index"));
    for (const index of indexes) {
      const entries = index.querySelectorAll(item);
      requireThat(entries.length === 3, "Incomplete index or tabs");
      pages.forEach(({ article, record }, i) => {
        const entry = entries[i]!;
        requireThat(
          entry.parentElement === index &&
            entry.childElementCount === 0 &&
            entry.textContent === `${i + 1}. ${record.number} ${record.title}` &&
            (paper || entry.getAttribute("href") === `#${article.id}`) &&
            entry.getAttribute("aria-current") === (article.contains(index) ? "page" : null),
          "Wrong index or tab",
        );
      });
    }
    requireThat(doc.querySelectorAll("a").length === (paper ? 0 : 16), "Unexpected link count");
    const page = (n: NumberOnSheet) => pages.find((p) => p.record.number === n)!;
    const links = pages.flatMap(({ article, record }) => {
      const footer = soleChild(article, "footer", "cross-references");
      const key = soleChild(footer, "strong", "paper key");
      requireThat(
        key.childElementCount === 0 && key.textContent === "Ground · W01 · Café · 1600 mm",
        "Missing paper key",
      );
      const destinations: NumberOnSheet[] = record.number === "A101" ? ["A201", "A601"] : ["A101"];
      const entries = footer.querySelectorAll(item);
      requireThat(entries.length === destinations.length, "Missing cross-reference");
      return destinations.map((to, i) => {
        const entry = entries[i]!;
        requireThat(
          entry.parentElement === footer &&
            entry.childElementCount === 0 &&
            entry.textContent === `${to} ${order[to].name}`,
          "Wrong printed reference",
        );
        return { from: record.number, to, entry };
      });
    });

    const jumps = [];
    if (!paper) {
      // Walk both round trips. A valid fragment can still land on the page heading, on a
      // different drawing, or on the other window. Only the measured rectangle counts.
      for (const [from, to] of [
        ["A101", "A201"],
        ["A201", "A101"],
        ["A101", "A601"],
        ["A601", "A101"],
      ] as const) {
        const { entry } = unique(
          links.filter((l) => l.from === from && l.to === to),
          "route",
        );
        const href = entry.getAttribute("href");
        requireThat(href && /^#[A-Za-z0-9-]{1,32}$/.test(href), "Non-local link");
        const hit = doc.getElementById(href.slice(1));
        requireThat(hit, "Missing destination");
        requireThat(hit.closest("article") === page(to).article, "Wrong destination page");
        requireThat(hit.isSameNode(page(to).rect), "Wrong destination object");
        requireThat(entry instanceof window.HTMLAnchorElement, "Invalid link");
        const changed = new Promise<void>((resolve) =>
          window.addEventListener("hashchange", () => resolve(), { once: true }),
        );
        entry.click();
        await changed;
        requireThat(doc.querySelector(":target") === hit, "Link did not activate its target");
        jumps.push({ from, to, fragment: href, targetMm: page(to).record.targetMm });
      }
    }
    return { key: subject.target.key, paper, pages: pages.map((p, i) => ({ page: i + 1, ...p.record })), jumps };
  } finally {
    window.close();
  }
}
