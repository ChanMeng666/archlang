// The five jobs' before-and-after pictures (site-shared/jobs.json): one drawing per job, what you
// have on one side and what ArchLang gives back on the other. The method is page-pictures.mjs's: the
// table below is the hand-written part; every plan, number and message a picture shows comes from the
// compiler at build time. What is drawn round a plan (a message bubble, a text file, a browser frame)
// only says where the text or the drawing lives.
//
// A drawing is not always the plain output of the text beside it. No picture draws the sheet's north
// arrow, scale bar, tables or title block, and besides that:
//   app         a smaller `scale`, so larger words, and no dimensions; the text is a few of its lines
//   property    long lines are cut; the four files show one SVG drawing, not opened exports
//   renovation  a smaller `scale`; no furniture, floors, balcony, dimensions or areas; three room names
//               shortened and two names moved; the marked walls are recoloured
//   website     put on a sheet, for larger words; the two marked numbers are recoloured
//   extend      the plan of the page the job links to, with a door added, in the text and the drawing;
//               put on a sheet, for larger words; the room's name is moved off the desk and its area
//               left out; long lines are cut; the desk is recoloured
//
// A text file's bar says its sizes are in millimetres.
//
// Load these files with <img> only. Every file numbers its ids from the start (`sheet`, `j1-…`), so two
// of them written inline in one page would share ids and take each other's patterns.
//
// Each job gets two files with the same two sides at the same size, so words stay readable on a
// phone: `<id>.svg` puts them next to each other, `<id>.narrow.svg` one above the other. A side is
// 560 units wide and no word is smaller than MIN_TEXT units, which is over 11 pixels when a narrow
// picture is shown 358 pixels wide (a 390-pixel phone less its margins).
//
// `jobPictures()` fails the build when a picture cannot show what it claims: a plan stops compiling,
// a room has no way in, a line it shows is gone or too long for its side, a marked wall or room is not drawn, a word would be
// too small, a part of a drawing would be cropped, or jobs.json records another size.
import { readFileSync } from "node:fs";
import { join } from "node:path";
// The plan and the element of its own that the page the extend job links to is written from (gen:doors).
import { deskpad, workshopPlan } from "../tools/extend-without-fork/installed_proof.mjs";
import { outlinePoints, reframe } from "./features.mjs";
import { EMPHASIS, emphasise, emphasisCss, layers, STYLE, token, viewBoxOf } from "./words.mjs";

/** Where the pictures are served (`docs-site/public/job-pictures/`). */
export const PICTURE_ROUTE = "/job-pictures";
export const JOBS = "site-shared/jobs.json";

/** The width of one side, the room between two sides and round them, in the picture's units. */
export const SIDE = 560;
const GAP = 72;
const MARGIN = 20;
/** Room inside a side's frame. */
const PAD = 16;
/** The smallest text a picture may draw, in its units. */
export const MIN_TEXT = 20;
/** Monospace text: its size, its line, and an advance no common monospace font exceeds. */
const CODE_LINE = 28;
const CODE_ADVANCE = 0.6 * MIN_TEXT;
const CODE_CHARS = Math.floor((SIDE - 2 * PAD) / CODE_ADVANCE);
const BAR = 48;

const SANS = "Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace";

/** Put after a short plan's first line: a sheet, so that `scale` sets how large its words are drawn. */
const onSheet = (source, scale) => {
  const [first, ...rest] = source.split("\n");
  return [first, "  paper A4", `  scale ${scale}`, ...rest].join("\n");
};

/**
 * What each job's picture shows, by the job's `id`: `edits` are `[as written, as compiled]`, each
 * written once in the plan (a plan is drawn for a smaller sheet, so that its words stay readable at
 * this size, and without what the picture is not about).
 */
export const JOB_PICTURES = {
  app: {
    height: 680,
    // The gallery's studio, not examples/studio.arch: a published pair, the brief an agent was given and
    // the plan it wrote for it. A new gallery run of it changes this picture.
    brief: "docs/gallery/studio.brief.txt",
    plan: "docs/gallery/studio.arch",
    edits: [
      ["  scale 1:50\n", "  scale 1:125\n"],
      ["  dims auto all\n", ""],
    ],
    lines: [
      'plan "Studio flat" {',
      "  room id=main ",
      "  room id=hall ",
      "  room id=bath ",
      "  walls from rooms ",
      "  door between hall and bath ",
      "  window on main.left ",
    ],
    edge: ["hall", "bath"],
  },
  property: {
    height: 640,
    plan: "examples/two-bed.arch",
    formats: ["pdf", "dxf", "svg", "png"],
  },
  renovation: {
    height: 470,
    before: "docs/lessons/jobs/elm-court-before.arch",
    plan: "examples/showcase/renovation.arch",
    edits: [
      ["  scale 1:50\n", "  scale 1:125\n"],
      ['label "Kitchen / Dining / Living" at (1700,6800)', 'label "Kitchen / Dining / Living" at (1700,5500)'],
      ['label "Bathroom"', 'label "Bath"'],
      ['label "Walk-in wardrobe"', 'label "Closet" at (7300,4480)'],
      ['label "Main bedroom"', 'label "Bed 1"'],
    ],
    status: { demolish: ["x_dining", "x_kitchen"], new: ["n_infill", "n_split"] },
  },
  website: {
    height: 460,
    heading: "Garden studio",
    source: `plan "Garden studio" {
  room id=a at (0,0) size 4800x3200
  walls from rooms exterior 200 partition 80
  door on a.bottom at center width 900
  window on a.top width 1800
  dims auto rooms
}
`,
    marks: ["4800", "3200"],
  },
  extend: {
    height: 460,
    // The page's workshop has no door, which ArchLang itself points out as a room with no way in.
    door: ["  window id=light on shop.top width 1200\n", "  door on shop.right at center width 900\n"],
    // Off the desk, which stands where the name would.
    edits: [['label "Workshop"', 'label "Workshop" at (2000,2250)']],
  },
};

const xml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/**
 * @param {string} repo the repository root
 * @param {object} core the compiler: `compile`, `describe`, `registerElement`, `EXPORT_FORMATS`
 * @param {{ jobs: Array<{ id: string, picture: object }> }} jobs site-shared/jobs.json, parsed
 * @param {typeof JOB_PICTURES} [table] the pictures (the tests plant broken ones)
 * @returns {{ files: Record<string, string>, pictures: Record<string, { src: string, width: number, height: number, narrow: { src: string, width: number, height: number } }> }}
 */
export function jobPictures(repo, core, jobs, table = JOB_PICTURES) {
  const { compile, describe, registerElement, DEFAULT_THEME, EXPORT_FORMATS } = core;
  const failures = [];
  const fail = (why) => failures.push(why);
  const read = (p) => readFileSync(join(repo, p), "utf8").replace(/\r\n/g, "\n");
  const css = read(STYLE);
  const c = Object.fromEntries(
    ["plum", "plum-deep", "redline", "redline-ink", "ink", "ink-muted", "paper", "paper-panel"].map((n) => [
      n,
      token(css, n),
    ]),
  );

  const edited = (source, edits, what) => {
    let out = source;
    for (const [from, to] of edits) {
      if (out.split(from).length !== 2) fail(`${what} does not write ${JSON.stringify(from)} once`);
      out = out.split(from).join(to);
    }
    return out;
  };
  const drawing = (source, what, opts = {}) => {
    const out = compile(source, { noCache: true, drawingOnly: true, annotate: true, ...opts });
    const err = out.diagnostics.find((d) => d.severity === "error");
    if (err || !out.svg) throw new Error(`job-pictures: ${what} does not compile: ${err?.message ?? "no SVG"}`);
    return out.svg.replace(SHEET_PARTS, "");
  };
  /** Every room of a plan a picture shows can be walked into: the site says ArchLang points out one that cannot. */
  const walkable = (source, what, opts = {}) => {
    const { rooms } = describe(source, opts).access;
    const shut = rooms.filter((r) => !r.reachable).map((r) => r.id);
    if (rooms.length === 0 || shut.length > 0) fail(`${what}: no way into ${shut.join(", ") || "any room"}`);
  };
  const leavesOf = (svg) => layers(svg).flatMap((g) => g.leaves);

  // ── The pieces a side is made of ─────────────────────────────────────────────────────────────
  const text = (x, y, s, { size = 24, fill = c.ink, font = SANS, weight = 400, anchor = "start" } = {}) => {
    if (size < MIN_TEXT) fail(`the text ${JSON.stringify(s)} is ${size} units, under ${MIN_TEXT}`);
    return `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${xml(s)}</text>`;
  };
  const box = (x, y, w, h, { fill = "#ffffff", stroke = c["ink-muted"], r = 10, width = 2 } = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  /** One line of code: its indent is a shift, so no renderer collapses it; `marks` are drawn in plum. */
  const codeLine = (x, y, line, { marks = [], fill = c.ink } = {}) => {
    if (line.length > CODE_CHARS) fail(`the line ${JSON.stringify(line)} is over ${CODE_CHARS} characters`);
    const indent = line.length - line.trimStart().length;
    let body = xml(line.trimStart());
    for (const m of marks) body = body.replaceAll(m, `<tspan fill="${c["plum-deep"]}" font-weight="700">${m}</tspan>`);
    return `<text x="${x + indent * CODE_ADVANCE}" y="${y}" font-family="${MONO}" font-size="${MIN_TEXT}" fill="${fill}">${body}</text>`;
  };
  /** A window: a bar with a name, and its body under it. */
  const frame = (h, name, body, { web = false, sizes = false } = {}) =>
    box(1, 1, SIDE - 2, h - 2) +
    `<path d="M1 ${BAR}H${SIDE - 1}" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
    (web
      ? [24, 46, 68]
          .map((x) => `<circle cx="${x}" cy="24" r="7" fill="none" stroke="${c["ink-muted"]}" stroke-width="2"/>`)
          .join("") + text(92, 31, name, { size: 20, fill: c["ink-muted"] })
      : text(PAD, 32, name, { size: 22, weight: 700 })) +
    (sizes ? text(SIDE - PAD, 31, "sizes in mm", { size: 20, fill: c["ink-muted"], anchor: "end" }) : "") +
    body;
  /** Words broken into lines of at most `max` characters. */
  const wrap = (s, max) => {
    const lines = [""];
    for (const w of s.trim().split(/\s+/)) {
      const last = lines[lines.length - 1];
      if (last && last.length + 1 + w.length > max) lines.push(w);
      else lines[lines.length - 1] = last ? `${last} ${w}` : w;
    }
    return lines;
  };
  /** A line cut at a word when it is too long for its side. */
  const cut = (l) => {
    if (l.length <= CODE_CHARS) return l;
    const kept = l.slice(0, CODE_CHARS);
    return `${kept.slice(0, kept.lastIndexOf(" "))}…`;
  };
  let nested = 0;
  /**
   * A compiled drawing inside a side, as large as `w` × `h` allows, centred. Its ids take a prefix
   * of their own, so two plans in one file never share a pattern. `at` checks its words stay readable
   * (off for a thumbnail, whose words are not there to be read).
   */
  const plan = (svg, x, y, w, h, { readable = true, what = "" } = {}) => {
    const vb = viewBoxOf(svg);
    if (!vb) throw new Error(`job-pictures: ${what} has no viewBox`);
    const k = Math.min(w / vb[2], h / vb[3]);
    const inside = ([px, py]) => px >= vb[0] && px <= vb[0] + vb[2] && py >= vb[1] && py <= vb[1] + vb[3];
    for (const g of layers(svg)) {
      const cropped = g.leaves.filter((l) => !(extent(l) ?? [[Number.NaN, 0]]).every(inside));
      if (cropped.length) fail(`${what}: ${cropped.length} parts of ${g.id} reach outside the frame: ${cropped[0]}`);
    }
    if (readable)
      for (const [, size, word] of svg.matchAll(/<text\b[^>]* font-size="([\d.]+)"[^>]*>([^<]*)/g))
        if (Number(size) * k < MIN_TEXT - 0.5)
          fail(
            `${what}: ${JSON.stringify(word)} is drawn ${(Number(size) * k).toFixed(1)} units high, under ${MIN_TEXT}`,
          );
    const p = `j${++nested}-`;
    const own = svg
      .replaceAll(/ id="([^"]+)"/g, ` id="${p}$1"`)
      .replaceAll(/url\(#([^)]+)\)/g, `url(#${p}$1)`)
      .replaceAll(/#words-emphasis/g, `#${p}words-emphasis`)
      .replaceAll(/ data-(?:span|arch-[a-z-]+)="[^"]*"/g, "");
    const [pw, ph] = [vb[2] * k, vb[3] * k];
    // The root tag is the start of the text, so its new attributes go in right there.
    const place = `<svg x="${(x + (w - pw) / 2).toFixed(1)}" y="${(y + (h - ph) / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}"`;
    return place + own.slice("<svg".length);
  };

  const arrow = (x, y, down) =>
    `<path transform="translate(${x} ${y})${down ? " rotate(90)" : ""}" d="M-20 0H14M0 -14L16 0L0 14" fill="none" stroke="${c.plum}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;

  // ── The five pictures ────────────────────────────────────────────────────────────────────────
  const draw = {
    /** A brief sent to an AI, and the text the AI writes for it; then ArchLang's drawing of that text. */
    app(show, H) {
      const written = read(show.plan).split("\n");
      const code = show.lines.map((start) => {
        const found = written.filter((l) => l.startsWith(start));
        if (found.length !== 1) fail(`app: ${show.plan} has ${found.length} lines that start ${JSON.stringify(start)}`);
        return cut(found[0] ?? "");
      });
      code.push("  …");
      const fileH = BAR + 24 + code.length * CODE_LINE;
      const fileY = H - fileH;
      const brief = wrap(read(show.brief), 44);
      const bubble = brief.length * 34 + 28;
      const end = 34 + bubble;
      if (fileY - end < 60) fail("app: the brief and the text do not fit their side");
      const before =
        text(4, 22, "You ask your AI", { size: 22, weight: 700 }) +
        box(1, 34, SIDE - 2, bubble, { r: 22, stroke: c.plum }) +
        brief.map((l, i) => text(22, 70 + i * 34, l, { size: 24 })).join("") +
        arrow(SIDE / 2, (end + fileY) / 2, true) +
        `<g transform="translate(0 ${fileY})">${frame(
          fileH,
          `Your AI writes ${show.plan.split("/").pop()}`,
          code.map((l, i) => codeLine(PAD, BAR + 34 + i * CODE_LINE, l)).join(""),
          { sizes: true },
        )}</g>`;
      const source = edited(read(show.plan), show.edits, show.plan);
      walkable(source, show.plan);
      const facts = describe(source);
      const rooms = facts.rooms.map((r) => `{"id":"${r.id}","net_area_m2":${r.net_area_m2}}`);
      const edge = facts.access.edges.find((e) => show.edge.every((id) => e.between.includes(id)));
      if (!edge) fail(`app: no door joins ${show.edge.join(" and ")}`);
      const data = [...rooms, `{"between":${JSON.stringify(edge?.between)}}`];
      const top = H - data.length * CODE_LINE - 34;
      const after = frame(
        H,
        "ArchLang draws it",
        plan(tight(drawing(source, show.plan)), 12, BAR + 12, SIDE - 24, top - BAR - 24, { what: show.plan }) +
          `<path d="M1 ${top}H${SIDE - 1}" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
          data.map((l, i) => codeLine(PAD, top + 34 + i * CODE_LINE, l)).join(""),
      );
      return [before, after];
    },
    /** One text file; back come the files it exports to. */
    property(show, H) {
      const source = read(show.plan);
      const code = source.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
      const fit = Math.floor((H - BAR - 24) / CODE_LINE);
      const shown = code.length > fit ? [...code.slice(0, fit - 1).map(cut), "  …"] : code.map(cut);
      const name = show.plan.split("/").pop();
      const lines = shown.map((l, i) => codeLine(PAD, BAR + 34 + i * CODE_LINE, l)).join("");
      const before = frame(H, name, lines, { sizes: true });
      walkable(source, show.plan);
      const stem = name.replace(/\.arch$/, "");
      const w = (SIDE - 20) / 2;
      const h = (H - 20) / 2;
      const svg = tight(drawing(source, show.plan));
      const after = show.formats
        .map((id, i) => {
          if (!EXPORT_FORMATS.some((f) => f.id === id)) fail(`property: ArchLang exports no ${id}`);
          const x = (i % 2) * (w + 20);
          const y = Math.floor(i / 2) * (h + 20);
          const fold = 34;
          return (
            `<path d="M${x + 1} ${y + 1}h${w - fold - 2}l${fold} ${fold}v${h - fold - 2}h${2 - w}z" fill="#ffffff" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
            `<path d="M${x + w - fold - 1} ${y + 1}v${fold}h${fold}" fill="${c.paper}" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
            (i === 0
              ? `<g id="sheet">${plan(svg, 16, 38, w - 32, h - 100, { readable: false, what: show.plan })}</g>`
              : `<use href="#sheet" x="${x}" y="${y}"/>`) +
            text(x + w / 2, y + h - 22, `${stem}.${id}`, { size: 26, weight: 700, anchor: "middle" })
          );
        })
        .join("");
      return [before, after];
    },
    /** The flat as it is; then the works: the walls that come out in red, the new ones in purple. */
    renovation(show, H) {
      const old = drawing(read(show.before), show.before);
      const source = edited(
        read(show.plan)
          .split("\n")
          .filter((l) => !/^\s*(furniture|outdoor|dims) /.test(l))
          .map((l) => l.replace(/^(\s*room .*) floor \w+$/, "$1").replace(/^(\s*label .*) floor \w+$/, "$1"))
          .join("\n"),
        show.edits,
        show.plan,
      );
      walkable(read(show.before), show.before);
      walkable(source, show.plan);
      const counted = describe(source).wall_status?.walls ?? [];
      for (const [status, ids] of Object.entries(show.status)) {
        const found = counted.filter((w) => w.status === status).map((w) => w.id);
        if (found.sort().join() !== ids.join())
          fail(`renovation: the ${status} walls are ${found.join(", ") || "none"}`);
      }
      // The compiler draws the walls of one status as one shape: dashed when they come out, solid when
      // new (filled with the colour other walls have as their line).
      const drawn = drawing(source, show.plan);
      const walls = layers(drawn).find((g) => g.id === "A-WALL")?.leaves ?? [];
      const out = walls.filter((l) => l.includes(" stroke-dasharray="));
      const added = walls.filter((l) => l.includes(` fill="${DEFAULT_THEME.wallStroke}"`));
      if (out.length !== 1 || added.length !== 1)
        fail(`renovation: ${out.length} dashed and ${added.length} solid wall shapes, not one of each`);
      const works = emphasise(
        drawn,
        [...out, ...added],
        `#${EMPHASIS} [stroke-dasharray]{stroke:${c.redline};stroke-width:70}#${EMPHASIS} [fill="${DEFAULT_THEME.wallStroke}"]{fill:${c.plum};stroke:${c.plum};stroke-width:70}`,
      );
      const body = H - 70;
      const side = (svg, what) =>
        box(1, 1, SIDE - 2, H - 2) + plan(tight(noAreas(svg)), 10, 14, SIDE - 20, body - 20, { what });
      const key = (x, swatch, word) => `${swatch(x, H - 44)}${text(x + 58, H - 28, word)}`;
      const line = (color, dash) => (x, y) =>
        `<path d="M${x} ${y + 8}h46" stroke="${color}" stroke-width="10"${dash ? ' stroke-dasharray="10 6"' : ""}/>`;
      const keeps = (x, y) =>
        box(x, y, 46, 16, { fill: DEFAULT_THEME.pocheBase, stroke: DEFAULT_THEME.wallStroke, r: 0, width: 3 });
      return [
        side(old, show.before),
        side(works, show.plan) +
          key(40, keeps, "stays") +
          key(210, line(c.redline, true), "comes out") +
          key(420, line(c.plum, false), "new"),
      ];
    },
    /** A note with a plan written in it; then the page built from it. */
    website(show, H) {
      const note = [`# ${show.heading}`, "", "```arch", ...show.source.trimEnd().split("\n"), "```"];
      const before = frame(
        H,
        "studio.md",
        note.map((l, i) => codeLine(PAD, BAR + 34 + i * CODE_LINE, l, { marks: show.marks })).join(""),
        { sizes: true },
      );
      walkable(show.source, "website");
      const svg = drawing(onSheet(show.source, "1:150"), "website");
      const dims = leavesOf(svg).filter((l) => show.marks.some((m) => l.startsWith("<text") && l.includes(`>${m}<`)));
      if (dims.length !== show.marks.length) fail(`website: the drawing writes ${dims.length} of the marked numbers`);
      const after = frame(
        H,
        "example.com",
        text(PAD + 4, BAR + 48, show.heading, { size: 32, weight: 700 }) +
          plan(
            tight(emphasise(svg, dims, emphasisCss(c.plum, c["plum-deep"])), 300),
            12,
            BAR + 62,
            SIDE - 24,
            H - BAR - 74,
            {
              what: "website",
            },
          ),
        { web: true },
      );
      return [before, after];
    },
    /** A word ArchLang does not know, and its message; then the same plan with that element added. */
    extend(show, H) {
      const [after, door] = show.door;
      const shown = edited(workshopPlan, [[after, after + door]], "the workshop plan");
      const lines = shown.split("\n");
      const at = lines.findIndex((l) => l.trimStart().startsWith(`${deskpad.keyword} `));
      const error = compile(shown, { noCache: true }).diagnostics.find((d) => d.severity === "error");
      if (at < 0 || !error || lineOf(shown, error.span?.start ?? 0) !== at)
        fail("extend: the plan without the element has no error on the line shown");
      const y = (i) => BAR + 34 + i * CODE_LINE;
      const end = y(lines.length - 1);
      const before = frame(
        H,
        "workshop.arch",
        `<rect x="2" y="${y(at) - 21}" width="${SIDE - 4}" height="${CODE_LINE}" fill="${c.redline}" fill-opacity=".14"/>` +
          lines.map((l, i) => codeLine(PAD, y(i), cut(l), i === at ? { fill: c["redline-ink"] } : {})).join("") +
          box(PAD, end + 36, SIDE - 2 * PAD, 64, { stroke: c.redline }) +
          text(SIDE / 2, end + 76, error?.message ?? "", { size: 24, fill: c["redline-ink"], anchor: "middle" }),
        { sizes: true },
      );
      const plugins = [registerElement(deskpad)];
      walkable(shown, "extend", { plugins });
      const svg = drawing(onSheet(edited(shown, show.edits, "the workshop plan"), "1:100"), "extend", { plugins });
      const own = leavesOf(svg).filter((l) => l.includes(` data-arch-kind="${deskpad.kind}"`));
      if (own.length !== 1) fail(`extend: the drawing holds ${own.length} shapes of the ${deskpad.keyword}`);
      const marked = noAreas(emphasise(svg, own, emphasisCss(c.plum, c["plum-deep"])));
      return [
        before,
        box(1, 1, SIDE - 2, H - 2) +
          plan(tight(marked), 12, 12, SIDE - 24, H - 74, { what: "extend" }) +
          `<path d="M200 ${H - 32}h46" stroke="${c.plum}" stroke-width="10"/>` +
          text(258, H - 24, deskpad.keyword, { weight: 700, fill: c["plum-deep"] }),
      ];
    },
  };

  const whole = (w, h, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c["paper-panel"]}"/>${body}</svg>\n`;
  const put = (x, y, side) => `<g transform="translate(${x} ${y})">${side}</g>`;

  const files = {};
  const pictures = {};
  const ids = jobs.jobs.map((j) => j.id);
  if (ids.join() !== Object.keys(table).join())
    fail(`${JOBS} lists ${ids.join(", ")}; the pictures are ${Object.keys(table).join(", ")}`);
  for (const [id, show] of Object.entries(table)) {
    const H = show.height;
    const [before, after] = draw[id](show, H);
    const wide = [2 * SIDE + GAP + 2 * MARGIN, H + 2 * MARGIN];
    const narrow = [SIDE + 2 * MARGIN, 2 * H + GAP + 2 * MARGIN];
    files[`${id}.svg`] = whole(
      ...wide,
      put(MARGIN, MARGIN, before) +
        arrow(MARGIN + SIDE + GAP / 2, MARGIN + H / 2, false) +
        put(MARGIN + SIDE + GAP, MARGIN, after),
    );
    files[`${id}.narrow.svg`] = whole(
      ...narrow,
      put(MARGIN, MARGIN, before) +
        arrow(MARGIN + SIDE / 2, MARGIN + H + GAP / 2, true) +
        put(MARGIN, MARGIN + H + GAP, after),
    );
    pictures[id] = {
      src: `${PICTURE_ROUTE}/${id}.svg`,
      width: wide[0],
      height: wide[1],
      narrow: { src: `${PICTURE_ROUTE}/${id}.narrow.svg`, width: narrow[0], height: narrow[1] },
    };
    const { alt: _alt, ...recorded } = jobs.jobs.find((j) => j.id === id)?.picture ?? {};
    if (JSON.stringify(recorded) !== JSON.stringify(pictures[id]))
      fail(`${JOBS} records another picture for ${id}; it is ${JSON.stringify(pictures[id])}`);
  }
  if (failures.length) throw new Error(`job-pictures: ${failures.join("\n  ")}`);
  return { files, pictures };
}

/** The 0-based line `at` (an offset) is on. */
const lineOf = (source, at) => source.slice(0, at).split("\n").length - 1;

/** What a sheet draws round a plan (north arrow, scale bar, tables, title block): its groups have no id. */
const SHEET_PARTS = /<g>[\s\S]*?<\/g>/g;

/**
 * Points that hold a drawn leaf: its outline, a circle's four sides, and for a word the box its letters
 * can fill (0.62 of its size each, which Helvetica's bold capitals and digits stay under on average).
 * Undefined for a shape this does not read, which then counts as cropped.
 */
function extent(leaf) {
  const at = (n) => Number(new RegExp(` ${n}="(-?[\\d.]+)"`).exec(leaf)?.[1]);
  if (leaf.startsWith("<line"))
    return [
      [at("x1"), at("y1")],
      [at("x2"), at("y2")],
    ];
  if (leaf.startsWith("<circle")) {
    const [x, y, r] = [at("cx"), at("cy"), at("r")];
    return [
      [x - r, y],
      [x + r, y],
      [x, y - r],
      [x, y + r],
    ];
  }
  if (!leaf.startsWith("<text")) return outlinePoints(leaf);
  const [x, y, size] = [at("x"), at("y"), at("font-size")];
  const rows = [...leaf.matchAll(/>([^<]+)/g)].map((m) => m[1].length);
  const half = (Math.max(...rows) * 0.62 * size) / 2;
  const tall = (rows.length * 1.3 * size) / 2;
  const upright = /rotate\(-?90 /.test(leaf);
  const [dx, dy] = upright ? [tall, half] : [half, tall];
  return [
    [x - dx, y - dy],
    [x + dx, y + dy],
  ];
}

/** `svg` without the areas written under the room names, which this size would make too small to read. */
const noAreas = (svg) => svg.replace(/<text\b[^>]*>[\d.]+ m²<\/text>/g, "");

const FRAMING = ["A-WALL", "A-ANNO-DIMS", "A-ROOF"];
/**
 * `svg` framed by what it draws, from the shapes themselves (no blank sheet round it): its walls'
 * outlines, its dimension lines and their words, its roof's edge, and `pad` round them. Anything else
 * that reaches further is cropped, which `plan()` refuses.
 */
function tight(svg, pad = 150) {
  const pts = [];
  for (const g of layers(svg).filter((x) => FRAMING.includes(x.id)))
    for (const l of g.leaves) pts.push(...(extent(l) ?? []));
  if (pts.length === 0 || pts.some((p) => !p.every(Number.isFinite)))
    throw new Error("job-pictures: a drawing has no outline to frame");
  const span = (i) => {
    const at = pts.map((p) => p[i]);
    return [Math.min(...at) - pad, Math.max(...at) - Math.min(...at) + 2 * pad];
  };
  const [[x, w], [y, h]] = [span(0), span(1)];
  return reframe(svg, `${x} ${y} ${w} ${h}`);
}
