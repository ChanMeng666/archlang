// The /features page ("What it can do, in pictures", card RM9.243): every feature one tile, with the
// picture(s) the compiler draws at build time, one plain sentence and one link to the page that
// explains it. The method is the /words page's (words.mjs): the tiles are the one hand-written table
// (`FEATURES`), and everything a picture shows is the compiler's own output, read from a plan in the
// repository; a part is emphasised by copying the elements the compiled drawing labels
// (`compile(…, { annotate: true })`) or the layer group it draws them in onto the top of the
// drawing, with words.mjs's helpers. Positions, areas, findings, format names, theme names and the
// 3D preview's lines come from the core or the package's constants, never from this file.
//
// `featuresPage()` fails the build when a tile cannot show what it claims: a layer group or a label
// it looks for is missing, an API returns nothing to show, a plan stops compiling, a finding changes
// or a repair stops repairing. A compiler change then breaks the build instead of leaving a tile
// emphasising nothing or quoting a stale claim.
//
// Every tile's first picture is served at `/feature-pictures/<key>.svg`, the URL other pages (and,
// later, the package READMEs) may link to; a tile's other pictures at `<key>.<part>.svg`, except the
// 3D preview's poster, which is the one the site already serves under `/3d/`. A tile whose picture
// is a live component rather than a file (card RM9.244) is a new `show` kind: its card carries the
// component's name in place of `pictures`, and the table's shape does not change.
//
// sync-docs.mjs writes the pictures and the theme's data module (`features-data.js`) from
// `featuresPage()` and hands the same result to site-markdown.mjs for the raw `/features.md`, so the
// page, its Markdown copy and test/docs-features.test.ts read one derivation. Pure apart from reading
// the repo: the core is passed in (the built `dist/` at build time, `src/` in the tests).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { previewLines, threeDAssets } from "./three-d.mjs";
import {
  EMPHASIS,
  emphasise,
  emphasisCss,
  FORMAT_WORDS,
  layers,
  MAX_SENTENCE_WORDS,
  SHAPES,
  STYLE,
  token,
  viewBoxOf,
  wordCount,
} from "./words.mjs";

export { MAX_SENTENCE_WORDS, wordCount };

/** Where the pictures are served (`docs-site/public/feature-pictures/`). */
export const PICTURE_ROUTE = "/feature-pictures";

/** The page that shows the `<arch-plan>` element's lines of HTML (the "On a web page" tile reads them there). */
export const EMBED_PAGE = "docs-site/embed.md";

/** Words a tile's sentence never uses (ruling RM-D314), matched as the start of a word. */
export const FORBIDDEN_WORDS = ["design", "layout", "arrang"];

/** An `<img>`'s intrinsic width for a compiled picture; the height keeps the drawing's proportions. */
const PICTURE_WIDTH = 800;

/**
 * The tiles, in the page's order. Each has its title, its sentence, its link (an existing page and
 * anchor), the alt text of its picture(s), and what it shows (`show`):
 * - `{ layer, plan }`: the plan's drawing with the layer group `layer` on top of the faded rest;
 * - `{ levels, stairs }`: each storey of `levels` as its own drawing, the layer `stairs` on top;
 * - `{ relation, room }`: the line of `relation` that places `room` against another room, and the
 *   drawing with that room on top of the faded rest;
 * - `{ themes }`: the plan in each of the core's named themes (`THEMES`);
 * - `{ sheet }`: the whole sheet of a plan with `paper` and a `title`;
 * - `{ check, drop, code }`: the plan without the line `drop`, with what `lint()`'s one finding
 *   `code` points at marked, then the plan as written with the dropped element on top;
 * - `{ facts }`: the drawing beside the areas and counts `describe()` reports;
 * - `{ repair, code }`: the plan with `lint()`'s finding `code` marked, then the plan `repair()`
 *   returns with the moved pieces on top;
 * - `{ export }`: the drawing, then a chip for each of the core's `EXPORT_FORMATS`;
 * - `{ embed }`: the `<arch-plan>` lines of HTML on `EMBED_PAGE`, and the drawing the element draws;
 * - `{ markdown }`: a fenced `arch` block of the plan, and the drawing `archlang md` puts in its place;
 * - `{ preview3d }`: the plan beside its 3D preview (public/3d/manifest.json), with the package's
 *   two lines.
 * `alt` is one text per picture, in order; for `themes`, one text in which `{theme}` is replaced by
 * each theme's name.
 */
export const FEATURES = [
  {
    key: "dimensions",
    title: "Dimensions",
    sentence: "The lengths of the walls and rooms are written around the plan for you.",
    link: { href: "/reference#dimension", text: "How dimensions work" },
    alt: ["A floor plan of a bungalow with every measurement line around it coloured purple and the rest faded."],
    show: { layer: "A-ANNO-DIMS", plan: "examples/bungalow.arch" },
  },
  {
    key: "furniture",
    title: "Furniture",
    sentence: "Beds, sofas, kitchens and baths, each drawn to its real size.",
    link: { href: "/furniture", text: "The furniture you can use" },
    alt: ["A floor plan of a flat with all its furniture coloured purple: beds, sofas, a kitchen, a bath and more."],
    show: { layer: "A-FURN", plan: "examples/furnished-flat.arch" },
  },
  {
    key: "floors",
    title: "Stairs and several floors",
    sentence: "One text holds every floor of a house, and each floor gets its own drawing.",
    link: { href: "/reference#levels-—-a-multi-storey-building-v1-21", text: "How floors work" },
    alt: [
      "The ground floor of a two-storey house, with its stairs going up coloured purple.",
      "The upper floor of the same house, with the same stairs coloured purple.",
    ],
    captions: ["Floor {level}"],
    show: { levels: "examples/two-storey.arch", stairs: "A-FLOR-STRS" },
  },
  {
    key: "relations",
    title: "Place by relation",
    sentence: "Say which room a room sits next to, and ArchLang works out where it goes.",
    link: { href: "/relational", text: "How to place rooms" },
    alt: ["A floor plan of a flat with its bath coloured purple, placed next to the bedroom by that one line."],
    show: { relation: "examples/relational.arch", room: "bath" },
  },
  {
    key: "facts",
    title: "Facts",
    sentence: "ArchLang adds up the floor of every room and counts the doors and windows.",
    link: { href: "/analysis", text: "Every fact it reports" },
    alt: ["The floor plan of a small flat with four rooms, each labelled with its name and floor area."],
    show: { facts: "examples/studio.arch" },
  },
  {
    key: "themes",
    title: "Themes",
    sentence: "The same plan in different colours, without changing a single line of its text.",
    link: { href: "/reference#named-themes", text: "The colour themes" },
    alt: "The same small house drawn in the {theme} colours.",
    show: { themes: "examples/laneway-house.arch" },
  },
  {
    key: "checks",
    title: "Checks",
    sentence: "ArchLang points out what looks wrong, and goes quiet once it is fixed.",
    link: { href: "/check-a-floor-plan", text: "How checks work" },
    alt: [
      "A bedroom with no bed, the room marked in red.",
      "The same bedroom with its bed put back, the bed coloured purple.",
    ],
    captions: ["Something looks wrong", "Fixed"],
    show: { check: "examples/showcase/first-room.arch", drop: "furniture double_bed", code: "W_ROOM_MISSING_DEFINING" },
  },
  {
    key: "repair",
    title: "Automatic repair",
    sentence: "Furniture drawn through a wall can be moved back into its room for you.",
    link: { href: "/reference#correcting-a-plan-—-archlang-repair", text: "How repair works" },
    alt: [
      "A small house whose bed pokes out through the outside wall, the bed marked in red.",
      "The same house after the repair: the bed moved back inside the room, coloured purple.",
    ],
    captions: ["Before", "After"],
    show: { repair: "docs/lessons/features/repair.arch", code: "W_FURNITURE_WALL_COLLISION" },
  },
  {
    key: "sheets",
    title: "Sheets",
    sentence: "The plan on a page ready to print, with a box for its name and date.",
    link: { href: "/reference#paper-and-scale-the-sheet", text: "How sheets work" },
    alt: [
      "A whole drawing sheet: the floor plan of a flat, tables of its rooms, doors and windows, notes, and the box with its name.",
    ],
    show: { sheet: "examples/sheet-notes.arch" },
  },
  {
    key: "export",
    title: "Export",
    sentence: "Save the same plan as a picture, a page to print, a file for drawing programs and more.",
    link: { href: "/reference#output-formats", text: "Every kind of file" },
    alt: ["The floor plan of a two-bedroom flat."],
    show: { export: "examples/two-bed.arch" },
  },
  {
    key: "web-page",
    title: "On a web page",
    sentence: "Add a few lines to a web page, and the plan appears on it.",
    link: { href: "/embed#the-arch-plan-element", text: "Put a plan on your page" },
    alt: ["The drawing those lines put on the page: a bedroom with its furniture, on a sheet with its name."],
    show: { embed: EMBED_PAGE },
  },
  {
    key: "markdown",
    title: "In Markdown",
    sentence: "Write the plan's text inside your notes, and it turns into the drawing.",
    link: { href: "/vs-mermaid#floor-plans-in-markdown", text: "Plans in your notes" },
    alt: ["The drawing that takes the place of that text: a small house with a living room and a guest room."],
    show: { markdown: "docs/lessons/words/house.arch" },
  },
  {
    key: "3d-preview",
    title: "The 3D preview",
    sentence: "A separate add-on raises the same plan into a 3D preview you can turn around.",
    link: { href: "/3d", text: "About the 3D preview" },
    alt: [
      "The floor plan of a furnished flat.",
      "The same flat as a 3D preview seen from above, with its walls, doors, windows and furniture.",
    ],
    captions: ["The plan", "The 3D preview"],
    show: { preview3d: "furnished-flat" },
  },
];

/**
 * An area as the docs site states it, net when describe() has it, else centreline, and saying which
 * (`areaText` in theme/facts-text.ts, the playground's rule); a count agreeing with its noun (`count`
 * there). This plain module cannot import that TypeScript, so test/docs-features.test.ts holds the
 * two equal on the tile's plan.
 */
const areaText = (net, centreline) => (net !== undefined ? `${net} m² (net)` : `${centreline} m² (centreline)`);
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Text as it is written inside an SVG `<text>`: `&`, `<`, `>`, quotes escaped. */
const xmlText = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/**
 * The page's tiles and the files their pictures are served from.
 *
 * @param {string} repo the repository root
 * @param {{
 *   compile: (source: string, opts?: object) => { svg: string, pages?: Array<{ level: number, svg: string }>, diagnostics: Array<{ severity: string, code?: string, message: string }> },
 *   describe: (source: string) => any,
 *   lint: (source: string) => Array<{ code: string, message: string, span?: { start: number, end: number } }>,
 *   parse: (source: string) => { plan?: { title?: { project?: string } } | null },
 *   repair: (source: string) => { source: string, changed: boolean, changes: Array<{ kind: string }>, unresolved: unknown[] },
 *   extractArchBlocks: (md: string) => Array<{ source: string, info: string }>,
 *   EXPORT_FORMATS: ReadonlyArray<{ id: string }>,
 *   THEMES: Record<string, object>,
 *   REL_DIRS: ReadonlyArray<string>,
 * }} core the compiler, as the caller has it built
 */
export function featuresPage(repo, core) {
  const { compile, describe, lint, parse, repair, extractArchBlocks, EXPORT_FORMATS, THEMES, REL_DIRS } = core;
  const failures = [];
  const fail = (why) => failures.push(why);
  const read = (p) => readFileSync(join(repo, p), "utf8").replace(/\r\n/g, "\n");
  const css = read(STYLE);
  const plum = token(css, "plum");
  const plumDeep = token(css, "plum-deep");
  const redline = token(css, "redline");
  const redlineInk = token(css, "redline-ink");

  /** `opts`' compile of `text`, or a failure naming `what`. */
  const compiled = (text, what, opts) => {
    const out = compile(text, opts);
    const err = out.diagnostics.find((d) => d.severity === "error");
    if (err || !out.svg) fail(`${what} does not compile: ${err ? `${err.code ?? ""} ${err.message}` : "no SVG"}`);
    return out;
  };
  /** The drawing alone, its elements labelled (`annotate`), as the /words pictures are drawn. */
  const drawing = (text, what) => compiled(text, what, { noCache: true, annotate: true, drawingOnly: true }).svg ?? "";
  /** Every leaf of a drawing, in drawing order; a layer that draws more than leaves is refused. */
  const leavesOf = (svg, what) => {
    const groups = layers(svg);
    for (const g of groups) if (g.rest) fail(`${what}: layer ${g.id} draws markup that is not a leaf shape`);
    return { groups, all: groups.flatMap((g) => g.leaves) };
  };
  /** The drawing faded, with `picked` on top in the brand's plum. */
  const faded = (svg, picked) =>
    emphasise(svg, picked, `svg>g:not(#${EMPHASIS}) :is(${SHAPES}){opacity:.16}${emphasisCss(plum, plumDeep)}`);
  /** The drawing as it is, with `picked` on top in `color`. */
  const marked = (svg, picked, color, ink) => emphasise(svg, picked, emphasisCss(color, ink));
  /** An `<img>`'s intrinsic size from the drawing's own proportions, so the page reserves its box. */
  const sizeOf = (svg, what) => {
    const box = viewBoxOf(svg);
    if (!box || !(box[2] > 0) || !(box[3] > 0)) {
      fail(`${what}: the drawing has no viewBox on its root`);
      return { width: PICTURE_WIDTH, height: PICTURE_WIDTH };
    }
    return { width: PICTURE_WIDTH, height: Math.round((PICTURE_WIDTH * box[3]) / box[2]) };
  };

  const files = {};
  const cards = [];
  for (const f of FEATURES) {
    const { key, title, sentence, link, show } = f;
    const alts = Array.isArray(f.alt) ? f.alt : [];
    const captions = f.captions ?? [];
    const card = { key, title, sentence, link };
    const pictures = [];
    /** Write `svg` as this tile's picture number `pictures.length` (`part` names the file of all but the first). */
    const add = (svg, what, part, caption) => {
      const file = pictures.length === 0 ? `${key}.svg` : `${key}.${part}.svg`;
      if (files[file] !== undefined) fail(`${key}: two pictures are named ${file}`);
      files[file] = svg;
      const alt = typeof f.alt === "string" ? f.alt : alts[pictures.length];
      pictures.push({ src: `${PICTURE_ROUTE}/${file}`, ...sizeOf(svg, what), alt, ...(caption ? { caption } : {}) });
    };

    if (show.layer) {
      card.show = "part";
      const svg = drawing(read(show.plan), show.plan);
      const picked = leavesOf(svg, show.plan).groups.find((g) => g.id === show.layer)?.leaves ?? [];
      if (picked.length === 0) fail(`${key}: ${show.plan}'s drawing has no shape in a layer ${show.layer}`);
      add(faded(svg, picked), show.plan);
    } else if (show.levels) {
      card.show = "levels";
      const { pages } = compiled(read(show.levels), show.levels, { noCache: true, annotate: true, drawingOnly: true });
      if (!pages || pages.length < 2) fail(`${key}: ${show.levels} draws ${pages?.length ?? 0} storeys, not several`);
      for (const p of pages ?? []) {
        const what = `${show.levels} level ${p.level}`;
        const picked = leavesOf(p.svg, what).groups.find((g) => g.id === show.stairs)?.leaves ?? [];
        if (picked.length === 0) fail(`${key}: ${what} has no shape in a layer ${show.stairs}`);
        add(
          marked(p.svg, picked, plum, plumDeep),
          what,
          `L${p.level}`,
          captions[0]?.replace("{level}", String(p.level)),
        );
      }
    } else if (show.relation) {
      card.show = "relation";
      const source = read(show.relation);
      // The line that places the room against another: `room id=<room> <direction> <other> …`.
      const lines = source
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.startsWith(`room id=${show.room} `) && REL_DIRS.some((d) => l.includes(` ${d} `)));
      if (lines.length !== 1)
        fail(`${key}: ${show.relation} has ${lines.length} lines placing ${show.room} by relation`);
      card.code = { lang: "arch", text: lines[0] ?? "" };
      const svg = drawing(source, show.relation);
      const label = ` data-arch-id="${show.room}" data-arch-kind="room"`;
      const picked = leavesOf(svg, show.relation).all.filter((l) => l.includes(label));
      if (picked.length === 0) fail(`${key}: ${show.relation}'s drawing labels no room ${show.room}`);
      add(faded(svg, picked), show.relation);
    } else if (show.themes) {
      card.show = "themes";
      const source = read(show.themes);
      const names = Object.keys(THEMES);
      if (names.length === 0) fail(`${key}: the core names no theme`);
      if (typeof f.alt !== "string" || !f.alt.includes("{theme}")) fail(`${key}: alt must name {theme}`);
      for (const name of names) {
        const what = `${show.themes} in the ${name} theme`;
        const { svg } = compiled(source, what, { noCache: true, drawingOnly: true, theme: THEMES[name] });
        add(svg ?? "", what, name, name);
        pictures[pictures.length - 1].alt = f.alt.replace("{theme}", name);
      }
    } else if (show.sheet) {
      card.show = "sheet";
      const source = read(show.sheet);
      const { svg = "" } = compiled(source, show.sheet, { noCache: true });
      const project = parse(source).plan?.title?.project;
      if (!describe(source).sheet) fail(`${key}: ${show.sheet} declares no paper`);
      // The root's `width="<n>mm"`: the paper's size, which a drawing with no `paper` does not carry.
      const root = svg.slice(0, svg.indexOf(">"));
      const w = root.indexOf(' width="');
      if (w < 0 || !root.slice(w + 8, root.indexOf('"', w + 8)).endsWith("mm"))
        fail(`${key}: ${show.sheet}'s sheet has no size in millimetres`);
      if (!project) fail(`${key}: ${show.sheet} has no title block with a project name`);
      else if (!svg.includes(`>${xmlText(project)}</text>`))
        fail(`${key}: ${show.sheet}'s sheet does not draw its title block's project name`);
      add(svg, show.sheet);
    } else if (show.check) {
      card.show = "check";
      const source = read(show.check);
      const { drop, code } = show;
      if (lint(source).length > 0) fail(`${key}: ${show.check} has lint findings of its own`);
      const lines = source.split("\n");
      const at = lines.findIndex((l) => l.trimStart().startsWith(drop));
      const variant = lines.filter((l) => !l.trimStart().startsWith(drop)).join("\n");
      if (lines.length - variant.split("\n").length !== 1) fail(`${key}: \`${drop}\` is not one line of ${show.check}`);
      const found = lint(variant);
      const raised = found.find((d) => d.code === code);
      if (!raised || found.length !== 1)
        fail(
          `${key}: without \`${drop}\`, lint reports ${found.map((d) => d.code).join(", ") || "nothing"}, not ${code} alone`,
        );
      else if (!raised.span) fail(`${key}: ${code} points at no element (no span)`);
      else {
        const before = drawing(variant, `${show.check} without \`${drop}\``);
        const span = ` data-span="${raised.span.start}:${raised.span.end}"`;
        const picked = leavesOf(before, key).all.filter((l) => l.includes(span));
        if (picked.length === 0) fail(`${key}: the drawing has no element at ${code}'s span`);
        add(marked(before, picked, redline, redlineInk), show.check, undefined, captions[0]);
        card.message = raised.message;
        // The plan as written, the dropped statement's elements on top: they carry its span.
        const after = drawing(source, show.check);
        const start =
          lines.slice(0, at).reduce((n, l) => n + l.length + 1, 0) + (lines[at].length - lines[at].trimStart().length);
        const back = leavesOf(after, key).all.filter((l) => l.includes(` data-span="${start}:`));
        if (back.length === 0) fail(`${key}: the drawing has no element for \`${drop}\``);
        add(marked(after, back, plum, plumDeep), show.check, "fixed", captions[1]);
      }
    } else if (show.facts) {
      card.show = "facts";
      const source = read(show.facts);
      const d = describe(source);
      if (!d.rooms?.length || !d.totals) fail(`${key}: describe() reports no rooms for ${show.facts}`);
      const t = d.totals ?? {};
      card.facts = {
        rooms: (d.rooms ?? []).map((r) => ({ label: r.label, area: areaText(r.net_area_m2, r.area_m2) })),
        total: areaText(t.net_floor_area_m2, t.floor_area_m2),
        counts: [count(t.rooms, "room"), count(t.doors, "door"), count(t.windows, "window")].join(" · "),
      };
      for (const r of d.rooms ?? [])
        if (typeof r.area_m2 !== "number" || !r.label)
          fail(`${key}: describe() gives no area for a room of ${show.facts}`);
      add(drawing(source, show.facts), show.facts);
    } else if (show.repair) {
      card.show = "repair";
      const source = read(show.repair);
      const found = lint(source);
      const raised = found.find((d) => d.code === show.code);
      if (!raised || found.length !== 1)
        fail(
          `${key}: ${show.repair}'s lint reports ${found.map((d) => d.code).join(", ") || "nothing"}, not ${show.code} alone`,
        );
      const fixed = repair(source);
      if (!fixed.changed || fixed.changes.length === 0) fail(`${key}: repair() changes nothing in ${show.repair}`);
      if (fixed.unresolved.length > 0) fail(`${key}: repair() leaves ${fixed.unresolved.length} pieces unresolved`);
      const left = lint(fixed.source);
      if (left.length > 0) fail(`${key}: after repair(), lint still reports ${left.map((d) => d.code).join(", ")}`);
      if (raised?.span) {
        const before = drawing(source, show.repair);
        const span = ` data-span="${raised.span.start}:${raised.span.end}"`;
        const picked = leavesOf(before, key).all.filter((l) => l.includes(span));
        if (picked.length === 0) fail(`${key}: the drawing has no element at ${show.code}'s span`);
        add(marked(before, picked, redline, redlineInk), show.repair, undefined, captions[0]);
        // The same pieces after the repair, found by their id: a move rewrites the position only.
        const ids = new Set(picked.map((l) => / data-arch-id="([^"]+)"/.exec(l)?.[1]).filter(Boolean));
        const after = drawing(fixed.source, `${show.repair} after repair()`);
        const moved = leavesOf(after, key).all.filter((l) => ids.has(/ data-arch-id="([^"]+)"/.exec(l)?.[1]));
        if (moved.length === 0) fail(`${key}: the repaired drawing has no element with the id ${[...ids].join(", ")}`);
        add(marked(after, moved, plum, plumDeep), show.repair, "repaired", captions[1]);
      } else if (raised) fail(`${key}: ${show.code} points at no element (no span)`);
    } else if (show.export) {
      card.show = "export";
      const ids = EXPORT_FORMATS.map((x) => x.id);
      const named = Object.keys(FORMAT_WORDS);
      for (const id of ids)
        if (!named.includes(id)) fail(`${key}: the format ${id} has no plain words in FORMAT_WORDS`);
      for (const id of named)
        if (!ids.includes(id)) fail(`${key}: FORMAT_WORDS names ${id}, which EXPORT_FORMATS lacks`);
      card.formats = ids.map((id) => ({ id, name: FORMAT_WORDS[id] ?? id }));
      add(drawing(read(show.export), show.export), show.export);
    } else if (show.embed) {
      card.show = "embed";
      // The page's HTML fence that loads a plan by URL into the element.
      const page = read(show.embed);
      let snippet = "";
      for (let at = page.indexOf("```html\n"); at >= 0 && !snippet; at = page.indexOf("```html\n", at + 1)) {
        const body = page.slice(at + 8, page.indexOf("\n```", at + 8));
        if (body.includes("<arch-plan src=")) snippet = body;
      }
      if (!snippet) fail(`${key}: ${show.embed} has no html fence with an <arch-plan src=…> element`);
      card.code = { lang: "html", text: snippet };
      // The plan it names: `/examples/<name>.arch`, served from examples/ or examples/showcase/.
      const url = snippet.slice(snippet.indexOf("<arch-plan src=") + 16);
      const name = url.slice(url.indexOf("/examples/") + 10, url.indexOf(".arch"));
      const plans = [`examples/${name}.arch`, `examples/showcase/${name}.arch`].filter((p) =>
        existsSync(join(repo, p)),
      );
      if (plans.length !== 1) fail(`${key}: the element's plan ${name} is ${plans.length} files, not one`);
      else {
        // What `<arch-plan>` draws: `compile(source, { accessible: true })` (packages/web-component).
        const { svg = "" } = compiled(read(plans[0]), plans[0], { accessible: true });
        card.plan = plans[0];
        add(svg, plans[0]);
      }
    } else if (show.markdown) {
      card.show = "markdown";
      const source = read(show.markdown);
      const md = `\`\`\`arch\n${source.endsWith("\n") ? source : `${source}\n`}\`\`\`\n`;
      const fences = extractArchBlocks(md);
      if (fences.length !== 1 || fences[0].source.trimEnd() !== source.trimEnd())
        fail(`${key}: the fence around ${show.markdown} does not read back as its plan`);
      card.code = { lang: "markdown", text: md.trimEnd() };
      // What `archlang md -f svg` writes in place of the fence: its compile, as one image.
      add(compiled(fences[0]?.source ?? source, show.markdown, { noCache: true }).svg ?? "", show.markdown);
    } else if (show.preview3d) {
      card.show = "preview3d";
      const asset = threeDAssets(repo).find((a) => a.name === show.preview3d);
      if (!asset) fail(`${key}: public/3d/manifest.json lists no plan ${show.preview3d}`);
      else {
        // The poster must show the whole plan the drawing shows, not one storey of it.
        if (asset.poster.storey) fail(`${key}: ${show.preview3d}'s poster shows storey ${asset.poster.storey} alone`);
        add(drawing(read(asset.source), asset.source), asset.source, undefined, captions[0]);
        pictures.push({
          src: asset.poster.png,
          webp: asset.poster.webp,
          width: asset.poster.width,
          height: asset.poster.height,
          alt: alts[1],
          caption: captions[1],
        });
        const { lead, rest, limits } = previewLines(repo);
        card.lines = { lead, rest, limits };
      }
    } else fail(`${key}: unknown picture ${JSON.stringify(show)}`);

    card.pictures = pictures;
    if (pictures.length === 0) fail(`${key}: no picture`);
    for (const [i, p] of pictures.entries()) if (!p.alt) fail(`${key}: picture ${i + 1} has no alt text`);
    if (Array.isArray(f.alt) && f.alt.length !== pictures.length)
      fail(`${key}: ${f.alt.length} alt texts for ${pictures.length} pictures`);
    if (wordCount(sentence) > MAX_SENTENCE_WORDS) fail(`${key}: the sentence has ${wordCount(sentence)} words`);
    const lower = sentence.toLowerCase();
    for (const w of FORBIDDEN_WORDS)
      if (lower.split(/[^a-z]+/).some((x) => x.startsWith(w))) fail(`${key}: the sentence says "${w}…" (RM-D314)`);
    cards.push(card);
  }
  if (failures.length > 0) throw new Error(`features: ${failures.join("; ")}`);
  return { files, cards };
}
