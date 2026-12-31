// The five jobs' before-and-after pictures (site-shared/jobs.json): one drawing per job, what you
// have on one side and what ArchLang gives back on the other. The method is page-pictures.mjs's: the
// table below is the hand-written part; every plan, number and message a picture shows is the
// compiler's own output for the source beside it, read at build time. What is drawn round a plan (a
// message bubble, a text file, a browser frame) only says where the text or the drawing lives.
//
// Each job gets two files with the same two sides at the same size, so words stay readable on a
// phone: `<id>.svg` puts them next to each other, `<id>.narrow.svg` one above the other. A side is
// 560 units wide and no word is smaller than MIN_TEXT units, which is over 11 pixels when a narrow
// picture is shown 358 pixels wide (a 390-pixel phone less its margins).
//
// `jobPictures()` fails the build when a picture cannot show what it claims: a plan stops compiling,
// a line it shows is gone or too long for its side, a marked wall or room is not drawn, a word would be
// too small, or jobs.json records another size.
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

/** A drum kit from above: a word ArchLang does not have, and the element that adds it. */
const DRUM_KIT = {
  kind: "drum-kit",
  keyword: "drum_kit",
  idPrefix: () => "drum_kit",
  parse(ctx) {
    ctx.eatKeyword("drum_kit");
    ctx.eatKeyword("at");
    return { kind: "drum-kit", id: "", at: ctx.parsePoint() };
  },
  resolve: (node, ctx) => ({ kind: "drum-kit", id: ctx.id, at: ctx.snapPt(ctx.evalPt(node.at)), span: node.span }),
  bounds: ({ at }) => [
    { x: at.x - 1100, y: at.y - 900 },
    { x: at.x + 1100, y: at.y + 1300 },
  ],
  measures: ({ at }) => [at.x, at.y],
  drawCost: () => DRUMS.length + 2,
  render: ({ at }) => {
    const paint = { fill: "#ffffff", stroke: "#1c2430", width: 24 };
    const corner = (dx, dy) => ({ x: at.x + dx, y: at.y + dy });
    // The bass drum lies on its side, so from above it is a box; the rest stand and are round.
    const bass = [corner(-290, -330), corner(290, -330), corner(290, 110), corner(-290, 110)];
    return [
      { layer: "furniture", prim: { t: "polygon", pts: bass }, paint },
      ...DRUMS.map(([dx, dy, r]) => ({ layer: "furniture", prim: { t: "circle", center: corner(dx, dy), r }, paint })),
      {
        layer: "furniture",
        prim: {
          t: "text",
          at: corner(0, 1010),
          value: "Drum kit",
          size: 300,
          anchor: "middle",
          baseline: "central",
          weight: 700,
        },
        paint: { fill: "#1c2430" },
      },
    ];
  },
  transform: (el, t) => ({ ...el, id: t.id, at: t.point(el.at) }),
};
/** Two toms, floor tom, snare, hi-hat, two cymbals, stool: centre from the kit's, radius. */
const DRUMS = [
  [-170, -530, 165],
  [180, -530, 165],
  [560, 170, 225],
  [-520, 170, 185],
  [-880, 40, 190],
  [-680, -500, 260],
  [700, -480, 280],
  [0, 560, 200],
];

/** Put after a short plan's first line: a sheet, so that `scale` sets how large its words are drawn. */
const SHEET = "  paper A4\n  scale 1:150\n";
const onSheet = (source) => source.replace("\n", () => `\n${SHEET}`);

/**
 * What each job's picture shows, by the job's `id`: `edits` are `[as written, as compiled]`, each
 * written once in the plan (a plan is drawn for a smaller sheet, so that its words stay readable at
 * this size, and without what the picture is not about).
 */
export const JOB_PICTURES = {
  app: {
    height: 640,
    brief: "docs/gallery/studio.brief.txt",
    plan: "docs/gallery/studio.arch",
    edits: [
      ["  scale 1:50\n", "  scale 1:125\n"],
      ["  dims auto all\n", ""],
    ],
    rooms: ["main", "bath"],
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
      ['label "Kitchen / Dining / Living" at (1700,6800)', 'label "Living" at (1700,5700)'],
      ['label "Bathroom"', 'label "Bath"'],
      ['label "Walk-in wardrobe"', 'label "Closet" at (7200,5300)'],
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
    source: `plan "Music room" {
  room id=a at (0,0) size 4400x3600
  walls from rooms exterior 200 partition 80
  door on a.bottom at center width 900
  window on a.top width 1800
  drum_kit at (2200,1500)
}
`,
    line: "  drum_kit at (2200,1500)",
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
  const { compile, describe, registerElement, EXPORT_FORMATS } = core;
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
      out = out.replace(from, () => to);
    }
    return out;
  };
  const drawing = (source, what, opts = {}) => {
    const out = compile(source, { noCache: true, drawingOnly: true, annotate: true, ...opts });
    const err = out.diagnostics.find((d) => d.severity === "error");
    if (err || !out.svg) throw new Error(`job-pictures: ${what} does not compile: ${err?.message ?? "no SVG"}`);
    return out.svg;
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
    for (const m of marks) body = body.replace(m, `<tspan fill="${c["plum-deep"]}" font-weight="700">${m}</tspan>`);
    return `<text x="${x + indent * CODE_ADVANCE}" y="${y}" font-family="${MONO}" font-size="${MIN_TEXT}" fill="${fill}">${body}</text>`;
  };
  /** A window: a bar with a name, and its body under it. */
  const frame = (h, name, body, { web = false } = {}) =>
    box(1, 1, SIDE - 2, h - 2) +
    `<path d="M1 ${BAR}H${SIDE - 1}" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
    (web
      ? [24, 46, 68]
          .map((x) => `<circle cx="${x}" cy="24" r="7" fill="none" stroke="${c["ink-muted"]}" stroke-width="2"/>`)
          .join("") + text(92, 31, name, { size: 20, fill: c["ink-muted"] })
      : text(PAD, 32, name, { size: 22, weight: 700 })) +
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
    if (readable)
      for (const [, x0, y0, size, word] of svg.matchAll(
        /<text\b[^>]* x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"[^>]*>([^<]*)/g,
      ))
        if (x0 < vb[0] || x0 > vb[0] + vb[2] || y0 < vb[1] || y0 > vb[1] + vb[3]) continue;
        else if (Number(size) * k < MIN_TEXT - 0.5)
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
    return own.replace(
      "<svg ",
      `<svg x="${(x + (w - pw) / 2).toFixed(1)}" y="${(y + (h - ph) / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" `,
    );
  };

  // ── The five pictures ────────────────────────────────────────────────────────────────────────
  const draw = {
    /** A brief sent as a message; back come the drawing and what describe() reads from it. */
    app(show, H) {
      const lines = wrap(read(show.brief), 36);
      const bubble = lines.length * 38 + 48;
      const up = Math.round((H - bubble - 34) / 2);
      const before =
        box(1, 1, SIDE - 2, H - 2, { fill: c.paper }) +
        box(24, up, SIDE - 48, bubble, { r: 22, stroke: c.plum }) +
        `<path d="M${SIDE - 96} ${up + bubble - 1}v34l-38 -34z" fill="#ffffff" stroke="${c.plum}" stroke-width="2"/>` +
        `<path d="M${SIDE - 94} ${up + bubble - 1}h-42" stroke="#ffffff" stroke-width="4"/>` +
        lines.map((l, i) => text(48, up + 50 + i * 38, l, { size: 27 })).join("");
      if (up < 20) fail("app: the brief is taller than its side");
      const source = edited(read(show.plan), show.edits, show.plan);
      const facts = describe(source);
      const rooms = show.rooms.map((id) => {
        const r = facts.rooms.find((x) => x.id === id);
        if (!r) fail(`app: ${show.plan} has no room ${id}`);
        return `{"id":"${id}","net_area_m2":${r?.net_area_m2}}`;
      });
      const edge = facts.access.edges.find((e) => show.edge.every((id) => e.between.includes(id)));
      if (!edge) fail(`app: no door joins ${show.edge.join(" and ")}`);
      const data = [...rooms, `{"between":${JSON.stringify(edge?.between)}}`];
      const top = H - data.length * CODE_LINE - 34;
      const after =
        box(1, 1, SIDE - 2, H - 2) +
        plan(tight(drawing(source, show.plan)), 12, 14, SIDE - 24, top - 30, { what: show.plan }) +
        `<path d="M1 ${top}H${SIDE - 1}" stroke="${c["ink-muted"]}" stroke-width="2"/>` +
        data.map((l, i) => codeLine(PAD, top + 34 + i * CODE_LINE, l)).join("");
      return [before, after];
    },
    /** One text file; back come the files it exports to. */
    property(show, H) {
      const source = read(show.plan);
      const code = source.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
      const fit = Math.floor((H - BAR - 24) / CODE_LINE);
      const cut = (l) => (l.length > CODE_CHARS ? `${l.slice(0, CODE_CHARS - 1).trimEnd()}…` : l);
      const shown = code.length > fit ? [...code.slice(0, fit - 1).map(cut), "  …"] : code.map(cut);
      const name = show.plan.split("/").pop();
      const before = frame(H, name, shown.map((l, i) => codeLine(PAD, BAR + 34 + i * CODE_LINE, l)).join(""));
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
      const counted = describe(source).wall_status?.walls ?? [];
      for (const [status, ids] of Object.entries(show.status)) {
        const found = counted.filter((w) => w.status === status).map((w) => w.id);
        if (found.sort().join() !== ids.join())
          fail(`renovation: the ${status} walls are ${found.join(", ") || "none"}`);
      }
      // The compiler draws the walls of one status as one shape: dashed when they come out, solid when new.
      const drawn = drawing(source, show.plan);
      const walls = layers(drawn).find((g) => g.id === "A-WALL")?.leaves ?? [];
      const out = walls.filter((l) => l.includes(" stroke-dasharray="));
      const added = walls.filter((l) => l.includes(' fill="#1b1b1b"'));
      if (out.length !== 1 || added.length !== 1)
        fail(`renovation: ${out.length} dashed and ${added.length} solid wall shapes, not one of each`);
      const works = emphasise(
        drawn,
        [...out, ...added],
        `#${EMPHASIS} [stroke-dasharray]{stroke:${c.redline};stroke-width:70}#${EMPHASIS} [fill="#1b1b1b"]{fill:${c.plum};stroke:${c.plum};stroke-width:70}`,
      );
      const body = H - 70;
      const side = (svg, what) =>
        box(1, 1, SIDE - 2, H - 2) + plan(tight(noAreas(svg)), 10, 14, SIDE - 20, body - 20, { what });
      const key = (x, swatch, word) => `${swatch(x, H - 44)}${text(x + 58, H - 28, word)}`;
      const line = (color, dash) => (x, y) =>
        `<path d="M${x} ${y + 8}h46" stroke="${color}" stroke-width="10"${dash ? ' stroke-dasharray="10 6"' : ""}/>`;
      const keeps = (x, y) => box(x, y, 46, 16, { fill: "#ece6da", stroke: "#1b1b1b", r: 0, width: 3 });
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
      );
      const svg = drawing(onSheet(show.source), "website");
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
      const lines = show.source.trimEnd().split("\n");
      const at = lines.indexOf(show.line);
      const error = compile(show.source, { noCache: true }).diagnostics.find((d) => d.severity === "error");
      if (at < 0 || !error || lineOf(show.source, error.span?.start ?? 0) !== at)
        fail("extend: the plan without the element has no error on the line shown");
      const y = (i) => BAR + 34 + i * CODE_LINE;
      const end = y(lines.length - 1);
      const before = frame(
        H,
        "music-room.arch",
        `<rect x="2" y="${y(at) - 21}" width="${SIDE - 4}" height="${CODE_LINE}" fill="${c.redline}" fill-opacity=".14"/>` +
          lines.map((l, i) => codeLine(PAD, y(i), l, i === at ? { fill: c["redline-ink"] } : {})).join("") +
          box(PAD, end + 36, SIDE - 2 * PAD, 64, { stroke: c.redline }) +
          text(SIDE / 2, end + 76, error?.message ?? "", { size: 24, fill: c["redline-ink"], anchor: "middle" }),
      );
      const svg = drawing(onSheet(show.source), "extend", { plugins: [registerElement(DRUM_KIT)] });
      const kit = leavesOf(svg).filter((l) => l.includes(' data-arch-kind="drum-kit"'));
      if (kit.length !== DRUMS.length + 2) fail(`extend: the drawing holds ${kit.length} parts of the drum kit`);
      return [
        before,
        box(1, 1, SIDE - 2, H - 2) +
          plan(tight(noAreas(emphasise(svg, kit, emphasisCss(c.plum, c["plum-deep"])))), 12, 12, SIDE - 24, H - 24, {
            what: "extend",
          }),
      ];
    },
  };

  const arrow = (x, y, down) =>
    `<path transform="translate(${x} ${y})${down ? " rotate(90)" : ""}" d="M-20 0H14M0 -14L16 0L0 14" fill="none" stroke="${c.plum}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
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

/** `svg` without the areas written under the room names, which this size would make too small to read. */
const noAreas = (svg) => svg.replace(/<text\b[^>]*>[\d.]+ m²<\/text>/g, "");

/**
 * `svg` framed by what it draws, from the shapes themselves (no blank sheet round it): its walls'
 * outlines, its dimension lines and where its words stand, and `pad` round them.
 */
function tight(svg, pad = 150) {
  const pts = [];
  for (const g of layers(svg).filter((x) => x.id === "A-WALL" || x.id === "A-ANNO-DIMS"))
    for (const l of g.leaves) {
      const at = (n) => Number(new RegExp(` ${n}="(-?[\\d.]+)"`).exec(l)?.[1]);
      if (l.startsWith("<line")) pts.push([at("x1"), at("y1")], [at("x2"), at("y2")]);
      else if (l.startsWith("<text")) pts.push([at("x"), at("y")]);
      else pts.push(...(outlinePoints(l) ?? []));
    }
  if (pts.length === 0 || pts.some((p) => !p.every(Number.isFinite)))
    throw new Error("job-pictures: a drawing has no outline to frame");
  const span = (i) => {
    const at = pts.map((p) => p[i]);
    return [Math.min(...at) - pad, Math.max(...at) - Math.min(...at) + 2 * pad];
  };
  const [[x, w], [y, h]] = [span(0), span(1)];
  return reframe(svg, `${x} ${y} ${w} ${h}`);
}
