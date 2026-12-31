// Plain-markdown rendering of the HAND-WRITTEN docs-site pages (SITE_PAGES in
// sync-docs.mjs), published at `/<route>.md`. Pure apart from reading the repo: the build
// facts it needs (the compiler, `lint`, the permalink codec) are INJECTED, so
// `test/site-markdown.test.ts` can run the very same transform over every SITE_PAGES row
// without the built `dist/`.
//
// Contract: nothing is dropped silently. A Vue component is replaced by its text (the
// home page's sections are read out of their component sources), and
// any markup this file cannot map is a build error — a silent drop would publish a page
// with a hole in it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { demoMarkdown } from "./demos.mjs";
import { HOME_3D_PLAN, pageOrder, previewLines, sizeLabel, threeDAssets, VIEW3D_PARAM } from "./three-d.mjs";
import { planAt, shownPlan, writtenPlan } from "./.vitepress/theme/home-plan.js";
import { linkAuthor } from "./.vitepress/theme/job-links.js";
import { standaloneFile } from "../playground/scripts/example-rows.mjs";

/**
 * The core's version, written in a hand-written page as this token (the `/embed` page's pinned
 * jsDelivr URL) so no page ever carries a typed version. Replaced from the repo-root
 * `package.json` in BOTH renderings: here for the raw `/<route>.md` copy, and by
 * `.vitepress/config.ts` (which imports this function) for the HTML page.
 */
export const VERSION_TOKEN = "%ARCHLANG_VERSION%";

/** `text` with every {@link VERSION_TOKEN} replaced by `version`. */
export function withVersion(text, version) {
  return text.split(VERSION_TOKEN).join(version);
}

/** `html` with every tag removed, repeated to a fixpoint so removing one tag can never splice
 * its neighbours into a new one (`<scr<b>ipt>` must not survive as `<script>`). */
function stripTags(html) {
  let out = html;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^>]+>/g, "");
  }
  return out;
}

/** Markup → plain text: tags removed, the few entities the components use decoded. */
function plain(html) {
  return stripTags(html.replace(/<code[^>]*>([\s\S]*?)<\/code>/g, "`$1`").replace(/<em>([\s\S]*?)<\/em>/g, "*$1*"))
    .replace(/&nbsp;/g, " ")
    .replace(/&rarr;/g, "->")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first match of `re` in `src`, or a build error naming the component that moved. */
function pull(src, re, what) {
  const m = re.exec(src);
  if (!m) throw new Error(`site-markdown: cannot find ${what} — the component changed shape; update site-markdown.mjs`);
  return m;
}

/** A fenced block of plain text (a prompt, a command, a URL to paste). */
const textFence = (body) => `\`\`\`text\n${body}\n\`\`\``;

/**
 * A film's length or a position in it as the player shows it (68 → "1:08"): the theme's
 * `clock` in films.ts, which a plain `.mjs` cannot import. test/site-films.test.ts holds the
 * two equal.
 */
export function filmClock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * One door's way in, as markdown — the same values DoorBody.vue renders, from doors.json.
 * @param {any} file the parsed `site-shared/doors.json`
 * @param {string} id a key of `file.doors`
 */
export function doorMarkdown(file, id) {
  const d = file.doors;
  switch (id) {
    case "playground":
      return `[${d.playground.label}](${d.playground.url}) (${d.playground.note})`;
    case "chatgpt":
      return [
        `[${d.chatgpt.label}](${d.chatgpt.url}) (${d.chatgpt.note})`,
        "Then ask, for example:",
        textFence(d.chatgpt.example),
        d.chatgpt.returns,
      ].join("\n\n");
    case "claudeai":
      return [
        `${d.claudeai.label} (${d.claudeai.note}):`,
        textFence(d.claudeai.url),
        d.claudeai.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
        d.claudeai.plansNote,
        `[Claude's help page on custom connectors](${d.claudeai.stepsSource})`,
      ].join("\n\n");
    case "agent":
      return [
        textFence(file.agentPrompt.join("\n")),
        "Claude Code, connected to the hosted server:",
        textFence(d.agent.claudeCodeHttp),
        `The skill on its own ([skills.sh](${d.agent.skills.url})):`,
        textFence(d.agent.skills.command),
      ].join("\n\n");
    case "vscode":
      return `[${d.vscode.label}, Visual Studio Marketplace](${d.vscode.marketplace}) · [${d.vscode.label}, Open VSX](${d.vscode.openVsx})`;
    default:
      throw new Error(`site-markdown: no markdown rendering for the door "${id}" — add one beside DoorBody.vue's`);
  }
}

/**
 * The fold `gen:doors` writes /extend's full list in (`FOLD_CLASS` in scripts/community-list.ts, held
 * equal by test/site-markdown.test.ts).
 */
export const FOLD_CLASS = "full-list";

/**
 * `text` without the chrome of each `<details class="full-list">` fold: its opening line, its
 * one-line `<summary>` and its own closing `</details>` go, its content stays. Any other `<details>`
 * is left whole, so the copy stays balanced. Sliced with indexOf, not a lazy pattern.
 */
export function dropFolds(text, where = "page") {
  const opening = `<details class="${FOLD_CLASS}">\n<summary>`;
  const closing = "\n</details>";
  let out = text;
  for (let at = out.indexOf(opening); at >= 0; at = out.indexOf(opening, at)) {
    if (at > 0 && out[at - 1] !== "\n") {
      at += opening.length;
      continue;
    }
    const summaryEnd = out.indexOf("</summary>\n", at);
    const close = summaryEnd < 0 ? -1 : out.indexOf(closing, summaryEnd);
    const inner = close < 0 ? -1 : out.indexOf("<details", summaryEnd);
    if (close < 0 || out.slice(at + opening.length, summaryEnd).includes("\n"))
      throw new Error(`${where}: a <details class="${FOLD_CLASS}"> without a one-line <summary> and its </details>`);
    // Its own `</details>` is the first one only when no other fold opens inside it.
    if (inner >= 0 && inner < close) throw new Error(`${where}: a <details> inside a <details class="${FOLD_CLASS}">`);
    out =
      out.slice(0, at) + out.slice(summaryEnd + "</summary>\n".length, close + 1) + out.slice(close + closing.length);
  }
  return out;
}

/** `s` as Markdown text: a name with `_` or `*` in it is not emphasis. */
const literal = (s) => s.replace(/[\\*_`]/g, "\\$&");

/**
 * @param {string} src repo-relative path of the page (e.g. `docs-site/guide.md`)
 * @param {{
 *   repo: string,
 *   compile: (source: string, opts: object) => { pages?: Array<{ level: number }> },
 *   encodePlanHash: (source: string) => string,
 *   levelSvgName: (name: string, level: number) => string,
 *   playground: string,
 *   exampleCount: number,
 *   lint: (source: string) => Array<{ message: string }>,
 *   hero: { id: string, source: string, link: string },
 *   words?: { cards: Array<{ word: string, sentence: string, alt: string, picture: { src: string }, source?: string, message?: string, formats?: Array<{ id: string, name: string }> }> },
 *   features?: { cards: Array<{ title: string, sentence: string, link: { href: string, text: string }, pictures: Array<{ src: string, alt: string, caption?: string }>, code?: { lang: string, text: string }, message?: string, facts?: { rooms: Array<{ label: string, area: string }>, total: string, counts: string }, formats?: Array<{ id: string, name: string }>, lines?: { lead: string, rest: string, limits: string }, demo?: string }> },
 *   demos?: { demos: Record<string, object> },
 *   pagePictures?: { figures: Array<{ id: string, pictures: Array<{ src: string, alt: string, caption?: string }>, messages?: string[], caption?: string }> },
 * }} deps `exampleCount` is how many example plans the build compiled (the home proof line's N);
 *   `hero` is the home hero's plan (HOME_PROOFS.hero in sync-docs); `words` is the /words
 *   page's cards as sync-docs computed them (`wordsPage()` in words.mjs), `features` the /features
 *   page's tiles (`featuresPage()` in features.mjs), `demos` the simulated demos (`demosPage()` in
 *   demos.mjs), `pagePictures` the content pages' figures (`pagePictures()` in page-pictures.mjs)
 */
export function siteMarkdown(src, deps) {
  const {
    repo,
    compile,
    lint,
    encodePlanHash,
    levelSvgName,
    playground,
    exampleCount,
    hero,
    words,
    features,
    demos,
    pagePictures,
    jobs: jobsFile,
  } = deps;
  const read = (...p) => readFileSync(join(repo, ...p), "utf8").replace(/\r\n/g, "\n");
  const raw = withVersion(read(src), JSON.parse(read("package.json")).version);
  let text = raw.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/<script setup>[\s\S]*?<\/script>\n?/, "");
  // A one-line HTML comment opening the page, or opening it right after the frontmatter dropped
  // above, is a note to editors (gen:doors names a generated page's template there,
  // scripts/community-list.ts `generatedNote`); the site does not render it, nor does the copy.
  const noteEnd = text.startsWith("<!--") ? text.indexOf("-->\n") : -1;
  if (noteEnd > 0 && !text.slice(0, noteEnd).includes("\n")) text = text.slice(noteEnd + "-->\n".length);
  const alias = {}; // `const hero = EXAMPLES["one-room"]` in the page's own script
  for (const m of raw.matchAll(/const (\w+) = EXAMPLES\["([^"]+)"\]/g)) alias[m[1]] = m[2];
  // A top-level example, or a showcase plan as the widget compiles it (its import-free twin; card SR2).
  const example = (name) => read(standaloneFile(repo, name)).trimEnd();
  const fence = (body) => `\`\`\`arch\n${body}\n\`\`\``;
  const playgroundLink = (source) => `${playground}/#z=${encodePlanHash(source)}`;

  // <ArchLive :src="EXAMPLES['x']" /> → the compiled drawing's route + the source, and the
  // plan's static playground page when the widget names one (`page="x"`).
  text = text.replace(/^<ArchLive :src="([^"]+)"([^>]*)\/>$/gm, (_, expr, attrs) => {
    const name = /^EXAMPLES\['([^']+)'\]$/.exec(expr)?.[1] ?? alias[expr];
    if (!name) throw new Error(`${src}: cannot resolve <ArchLive :src="${expr}">`);
    const page = /\bpage="([^"]+)"/.exec(attrs)?.[1];
    const pageLink = page ? `\n\n[Plan and source →](${playground}/examples/${page}.html)` : "";
    return `![${name}.arch, compiled](/examples/${name}.svg)${pageLink}\n\n${fence(example(name))}`;
  });

  // <AgentPlan id="x" /> → the same provenance the component prints, the sheets, the source.
  const galleryDir = join("docs", "gallery");
  text = text.replace(/^<AgentPlan id="([^"]+)" \/>$/gm, (_, id) => {
    const entry = JSON.parse(read(galleryDir, "gallery.json")).find((e) => e.id === id);
    if (!entry) throw new Error(`${src}: <AgentPlan id="${id}"> is not in docs/gallery/gallery.json`);
    const brief = read(galleryDir, `${id}.brief.txt`).trim().replace(/^/gm, "> ");
    const source = read(galleryDir, `${id}.arch`);
    const pages = compile(source, { noCache: true }).pages;
    const files = pages?.length ? pages.map((p) => levelSvgName(id, p.level)) : [`${id}.svg`];
    const sheets = files.map((f, i) => {
      const alt =
        files.length > 1
          ? `${entry.title}: compiled floor plan, sheet ${i + 1} of ${files.length}`
          : `${entry.title}: compiled floor plan`;
      return `![${alt}](/gallery/${f})`;
    });
    // AgentPlan.vue's order: brief, plan, playground, then the provenance and the source.
    return [
      `The brief, as given to ${entry.model}:`,
      brief,
      sheets.join("\n\n"),
      `[Open in Playground](${playgroundLink(source)})`,
      `Written by **${entry.model}**, then completed with \`arch finish\`.`,
      fence(source.trimEnd()),
      `[Raw source](/gallery/${id}.arch)`,
    ].join("\n\n");
  });

  text = text.replace(/^<img src="([^"]+)" alt="([^"]*)"[^>]*\/>$/gm, "![$2]($1)");

  // /start: every door from doors.json in `order.start`, worded by door-copy.json and shown by
  // its short film from films.json — the three files StartDoors.vue and DoorBody.vue render from.
  const theme = join("docs-site", ".vitepress", "theme");
  const doorsFile = JSON.parse(read("site-shared", "doors.json"));
  const doorCopy = JSON.parse(read(theme, "door-copy.json"));
  const films = JSON.parse(read("site-shared", "films.json"));
  const clock = filmClock;
  const filmLink = (f) => `[Film: ${f.title} (${clock(f.seconds)}, YouTube)](https://youtu.be/${f.id})`;
  text = text.replace(/^<StartDoors \/>$/m, () =>
    doorsFile.order.start
      .map((id, i) =>
        [
          `## ${i + 1} ${doorCopy[id].heading}`,
          doorCopy[id].body,
          doorMarkdown(doorsFile, id),
          filmLink(films.shorts[id]),
        ].join("\n\n"),
      )
      .join("\n\n"),
  );
  text = text.replace(/^<TutorialFilm \/>$/m, () =>
    [
      filmLink(films.tutorial),
      films.tutorial.chapters
        .map((c) => `- [${clock(c.at)} ${c.title}](https://youtu.be/${films.tutorial.id}?t=${c.at})`)
        .join("\n"),
    ].join("\n\n"),
  );
  text = text.replace(/^<MoreFilms \/>$/m, () =>
    films.more.map((f) => `- ${filmLink(f)}${f.page ? ` · [the page on this](${f.page})` : ""}`).join("\n"),
  );

  // /words (components/WordCards.vue): each word as a heading, then its picture and its sentence, as
  // the component renders the cards sync-docs computed; the source text beside the drawing on the
  // source card (the compile card's small copy of it is a picture, hidden from screen readers too),
  // the finding the check card quotes and the formats the export card lists.
  text = text.replace(/^<WordCards \/>$/m, () => {
    if (!words) throw new Error(`${src}: <WordCards /> needs the cards sync-docs computed (deps.words)`);
    return words.cards
      .map((c) =>
        [
          `## ${c.word}`,
          c.source && c.show === "source" ? fence(c.source) : "",
          `![${c.alt}](${c.picture.src})`,
          c.message ? `> ${c.message}` : "",
          c.formats ? c.formats.map((f) => `- ${f.id.toUpperCase()}: ${f.name}`).join("\n") : "",
          c.sentence,
        ]
          .filter(Boolean)
          .join("\n\n"),
      )
      .join("\n\n");
  });

  // /features (components/FeatureCards.vue): each tile's title as a heading, then what its figure
  // holds, in the component's order (the line of source or HTML, each picture with its caption, the
  // finding, the areas and counts, the formats, the 3D preview's two lines), its sentence and its link.
  text = text.replace(/^<FeatureCards \/>$/m, () => {
    if (!features) throw new Error(`${src}: <FeatureCards /> needs the tiles sync-docs computed (deps.features)`);
    // A block that holds a fence itself (the Markdown tile's) is fenced with one backtick more.
    const fenced = ({ lang, text: body }) => {
      const ticks = body.includes("```") ? "````" : "```";
      return `${ticks}${lang}\n${body}\n${ticks}`;
    };
    return features.cards
      .map((c) =>
        [
          `## ${c.title}`,
          c.code ? fenced(c.code) : "",
          c.pictures.map((p) => `![${p.alt}](${p.src})${p.caption ? `\n${p.caption}` : ""}`).join("\n\n"),
          c.message ? `> ${c.message}` : "",
          c.facts
            ? [
                ...c.facts.rooms.map((r) => `- ${r.label}: ${r.area}`),
                `- ${c.facts.totalLabel}: ${c.facts.total}`,
                "",
                c.facts.counts,
              ].join("\n")
            : "",
          c.formats ? c.formats.map((f) => `- ${f.id.toUpperCase()}: ${f.name}`).join("\n") : "",
          c.lines ? `**${c.lines.lead}** ${c.lines.rest}\n\n${c.lines.limits}` : "",
          c.sentence,
          `[${c.link.text} →](${c.link.href})`,
        ]
          .filter(Boolean)
          .join("\n\n"),
      )
      .join("\n\n");
  });

  // A simulated demo (components/SimDemo.vue, card RM9.244): what it shows, in order, as plain text
  // with its "Demo" label (`demoMarkdown()` in demos.mjs, from the demos sync-docs computed).
  text = text.replace(/^<SimDemo which="([a-z]+)" \/>$/gm, (_, key) => {
    const demo = demos?.demos?.[key];
    if (!demo) throw new Error(`${src}: <SimDemo which="${key}"> needs the demos sync-docs computed (deps.demos)`);
    return demoMarkdown(demo);
  });

  // A figure a hand-written page places (components/PagePictures.vue, page-pictures.mjs): each
  // picture as a Markdown image with its caption, the findings it quotes, then the figure's caption.
  text = text.replace(/^<PagePictures id="([^"]+)" \/>$/gm, (_, id) => {
    const fig = pagePictures?.figures?.find((f) => f.id === id);
    if (!fig) throw new Error(`${src}: <PagePictures id="${id}"> needs that figure from sync-docs (deps.pagePictures)`);
    return [
      ...fig.pictures.map((p) => `![${p.alt}](${p.src})${p.caption ? `\n${p.caption}` : ""}`),
      ...(fig.messages ?? []).map((m) => `> ${m}`),
      fig.caption ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
  });

  // The 3D preview (card X6): its lines (PreviewLine.vue), the home band (SameSource.vue) and the
  // /3d page's plans (ThreeDPlans.vue), from the package's constants and the 3D manifest, which
  // three-d.mjs reads for the components' data module too.
  const preview = () => previewLines(repo);
  // In the /3d page's order (three-d.mjs `pageOrder`), as ThreeDPlans.vue lists them.
  const assets3d = () => pageOrder(threeDAssets(repo));
  // The plan as the home gallery's raw links carry it (`example()`), then the 3D flag.
  const link3d = (name) => `${playgroundLink(example(name))}&${VIEW3D_PARAM}`;
  text = text.replace(/^<PreviewLine which="(label|limits)" \/>$/gm, (_, which) => {
    const p = preview();
    return which === "label" ? `**${p.lead}** ${p.rest} ${p.download}` : p.limits;
  });
  text = text.replace(/^<SameSource \/>\n*/m, () => {
    const vue = read(theme, "SameSource.vue");
    const p = preview();
    const a = assets3d().find((x) => x.name === HOME_3D_PLAN);
    if (!a) throw new Error(`site-markdown: the home band's plan ${HOME_3D_PLAN} has no 3D assets`);
    const links = [...vue.matchAll(/<a [^>]*?:?href="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a\s*>/g)].map(([, h, l]) => [h, l]);
    const [play, about] = [links.find(([h]) => h === "PLAN.link3d"), links.find(([h]) => h === "/3d")];
    if (!play || !about) throw new Error("site-markdown: SameSource's two links changed shape");
    return (
      [
        `## ${p.title}`,
        p.rest,
        `![The plan: ${a.name}.arch, compiled to SVG.](/examples/${a.name}.svg)`,
        `![The 3D preview of ${a.name}.arch, from the same source as the plan.](${a.poster.png})`,
        `[The drafting-order replay of ${a.name}.arch (MP4)](${a.video.mp4})`,
        p.limits,
        `[${play[1]}](${link3d(a.name)}) · [${about[1]}](/3d)`,
      ].join("\n\n") + "\n\n"
    );
  });
  text = text.replace(/^<ThreeDPlans \/>$/m, () =>
    assets3d()
      .map((a) => {
        const storey = a.poster.storey ? `, storey ${a.poster.storey}` : "";
        return [
          `### ${a.name}.arch`,
          `![The plan: ${a.name}.arch${storey}, compiled to SVG.](/examples/${a.name}.svg)`,
          `![The 3D preview of ${a.name}.arch${storey}, from the same source as the plan.](${a.poster.png})`,
          `${a.video ? `[Play the replay (MP4)](${a.video.mp4}) · ` : ""}[Download GLB (${sizeLabel(a.glb.bytes)})](${a.glb.href}) · [Open in Playground (3D) ↗](${link3d(a.name)}) · [Plan source](/examples/${a.name}.arch)`,
        ].join("\n\n");
      })
      .join("\n\n"),
  );

  // The home page: feature cards (SheetGrid.vue).
  text = text.replace(/^<SheetGrid \/>\n*/m, () => {
    const vue = read(theme, "SheetGrid.vue");
    const heading = plain(pull(vue, /<h2 class="dimdiv__label">([\s\S]*?)<\/h2>/, "SheetGrid's section heading")[1]);
    const cards = [
      ...vue.matchAll(
        /no: "(A-\d+)",\s*tag: "([^"]+)",\s*title: "([^"]+)",\s*body:\s*"((?:[^"\\]|\\.)*)",\s*(?:example: "([^"]+)",)?(?:\s*art: \{ levels: \[([\d, ]+)\] \},)?/g,
      ),
    ];
    const expected = (vue.match(/\bno: "A-\d+"/g) ?? []).length;
    if (expected === 0 || cards.length !== expected) {
      throw new Error(
        `site-markdown: parsed ${cards.length} of ${expected} SheetGrid cards — the card literal changed shape`,
      );
    }
    const out = cards.map(([, no, tag, title, body, ex, levels]) => {
      const art = !ex
        ? ""
        : levels
          ? levels
              .split(",")
              .map((n) => `![${ex}.arch storey ${n.trim()}](/examples/${ex}.L${n.trim()}.svg)`)
              .join("\n\n")
          : `![${title}](/examples/${ex}.svg)`;
      return [`### ${no} · ${tag} — ${title}`, JSON.parse(`"${body}"`), art].filter(Boolean).join("\n\n");
    });
    return `## ${heading}\n\n${out.join("\n\n")}\n\n`;
  });
  // The five jobs (JobCards.vue), in the component's order. The home page's band has each job's title,
  // picture, what the reader gets and a link to it on /use-cases, then `notFor` and a link to the projects.
  // `full`, on /use-cases, has every field of jobs.json, the community projects with their author, licence
  // and marking, the first job's fold, community.json's note for them all, and `notFor`.
  text = text.replace(/^<JobCards( full)? \/>\n*/m, (_, full) => {
    const vue = read(theme, "JobCards.vue");
    const heading = plain(pull(vue, /<h2 v-if="!full" id="jobs-title"[^>]*>([\s\S]*?)<\/h2>/, "JobCards' heading")[1]);
    const labels = [...vue.matchAll(/<p class="job__label">([^<]+)<\/p>/g)].map((m) => m[1]);
    if (labels.length !== 3) throw new Error("site-markdown: JobCards' three list labels changed shape");
    const foldTitle = pull(
      vue,
      /<details v-if="job\.id === 'app'"[^>]*>\s*<summary>([^<]+)<\/summary>/,
      "JobCards' fold",
    )[1];
    const detail = plain(
      pull(vue, /<p class="job__detail">([\s\S]*?)<\/p>/, "JobCards' detail")[1].replace(
        /<a href="([^"]+)">([^<]+)<\/a>/g,
        "[$2]($1)",
      ),
    );
    const term = pull(vue, /<pre class="job__term"[^>]*>([\s\S]*?)<\/pre>/, "JobCards' terminal")[1].replace(
      /<span[^>]*>([^<]*)<\/span>/g,
      "$1",
    );
    const { jobs, notFor } = jobsFile ?? JSON.parse(read("site-shared", "jobs.json"));
    if (!full) {
      const [, moreHref, moreLabel] = pull(
        vue,
        /<p v-if="!full" class="job__more">\s*<a :href="`([^`$]+)\$\{job\.id\}`"\s*>([^<{]+)<span/,
        "JobCards' link to /use-cases",
      );
      const [, builtHref, builtLabel] = pull(
        vue,
        /<p v-if="!full" class="jobs__built"><a href="([^"]+)">([^<]+)<\/a><\/p>/,
        "JobCards' link to the projects",
      );
      const cards = jobs.map((job) =>
        [
          `### ${job.title}`,
          `![${job.picture.alt}](${job.picture.src})`,
          [job.gets, job.homeLimit].filter(Boolean).join(" "),
          `[${plain(moreLabel)}: ${job.title} →](${moreHref}${job.id})`,
        ].join("\n\n"),
      );
      return `${[`## ${heading}`, ...cards, notFor, `[${plain(builtLabel)}](${builtHref})`].join("\n\n")}\n\n`;
    }
    const c = JSON.parse(read("site-shared", "community.json"));
    const list = (links) =>
      links.map((l) => {
        const author = linkAuthor(l, c.community);
        return `- [${l.text}](${l.url})${author ? ` by ${literal(author)}` : ""}`;
      });
    // A step's text to type goes in a fence under it, indented into its list item.
    const step = ({ text: words, code, link }, i) => {
      const parts = [words];
      if (code) parts.push(textFence(code));
      if (link) parts.push(`[${link.text}](${link.url})`);
      const [head, ...rest] = (code ? parts.join("\n\n") : parts.join(" ")).split("\n");
      return [`${i + 1}. ${head}`, ...rest.map((l) => (l ? `   ${l}` : l))].join("\n");
    };
    const cards = jobs.map((job) => {
      const projects = job.community.map((name) => {
        const e = c.community.find((x) => x.name === name);
        if (!e) throw new Error(`site-markdown: community.json has no ${name}, which jobs.json names`);
        return `[${literal(e.name)}](${e.page}) by ${literal(e.author)} (${e.licence}, independent ${e.tier}, not reviewed)`;
      });
      const community = projects.length > 0 ? [`- ${projects.join(", ")}. ${job.communityUse}`] : [];
      return [
        `## ${job.title}`,
        job.who,
        `![${job.picture.alt}](${job.picture.src})`,
        job.gets,
        `${labels[0]}:\n\n${[...list(job.examples), ...community].join("\n")}`,
        `${labels[1]}:\n\n${job.steps.map(step).join("\n")}`,
        `${labels[2]}:\n\n${list(job.start).join("\n")}`,
        `**Limit.** ${job.limit}`,
        ...(job.id === "app" ? [`### ${foldTitle}`, detail, textFence(term)] : []),
      ].join("\n\n");
    });
    return `${[...cards, c.communityNote, notFor].join("\n\n")}\n\n`;
  });
  // The home page's sections, each read out of its own component (the hero last, because it
  // goes on top of everything else).
  text = text.replace(/^<WhyCards \/>\n*/m, () => {
    const vue = read(theme, "WhyCards.vue");
    const heading = plain(pull(vue, /<h2 id="why-title"[^>]*>([\s\S]*?)<\/h2>/, "WhyCards' heading")[1]);
    const table = pull(vue, /const WHY = \[([\s\S]*?)\] as const;/, "WhyCards' WHY table")[1];
    const cards = [...table.matchAll(/key: "([^"]+)",\s*title: "([^"]+)",\s*body: "([^"]+)",/g)];
    if (cards.length !== 3)
      throw new Error(`site-markdown: parsed ${cards.length} of 3 WhyCards — the WHY table changed shape`);
    const checks = [
      ...pull(vue, /const CHECKS = \[([\s\S]*?)\] as const;/, "WhyCards' CHECKS")[1].matchAll(
        /\{ href: "([^"]+)", label: "([^"]+)" \}/g,
      ),
    ].map(([, href, label]) => `[${label}](${href})`);
    if (checks.length === 0) throw new Error("site-markdown: parsed no WhyCards CHECKS links");
    const lang = pull(
      vue,
      /const LANGUAGE = \{\s*heading: "([^"]+)",\s*text: "([^"]+)",\s*\} as const;/,
      "WhyCards' LANGUAGE paragraph",
    );
    // The checks links sit beside the "check" card, as WhyCards.vue draws them.
    const items = cards.map(([, k, t, b]) => `- **${t}** ${b}${k === "check" ? ` ${checks.join(" · ")}` : ""}`);
    if (!vue.includes('<p class="why__line">{{ whyLine }}</p>')) {
      throw new Error("site-markdown: WhyCards no longer opens with doors.json's whyLine");
    }
    return `## ${heading}\n\n${doorsFile.whyLine}\n\n${items.join("\n")}\n\n### ${lang[1]}\n\n${lang[2]}\n\n`;
  });
  text = text.replace(/^<HowSteps \/>\n*/m, () => {
    const vue = read(theme, "HowSteps.vue");
    const heading = plain(pull(vue, /<h2 id="how-title"[^>]*>([\s\S]*?)<\/h2>/, "HowSteps' heading")[1]);
    const steps = [...vue.matchAll(/title: "([^"]+)",\s*body: "([^"]+)",/g)];
    if (steps.length !== 4)
      throw new Error(`site-markdown: parsed ${steps.length} of 4 HowSteps — the STEPS table changed shape`);
    // The formats, in small print under the tiles.
    const note = pull(vue, /const NOTE =\s*"([^"]+)";/, "HowSteps' NOTE")[1];
    // The link line under it, to the words in pictures.
    const [, wordsHref, wordsLabel] = pull(
      vue,
      /<p class="how__words"><a href="([^"]+)">([^<]+)<\/a><\/p>/,
      "HowSteps' words link",
    );
    // And the one beside it, to what it can do in pictures.
    const [, featuresHref, featuresLabel] = pull(
      vue,
      /<p class="how__features"><a href="([^"]+)">([^<]+)<\/a><\/p>/,
      "HowSteps' features link",
    );
    const film = read(theme, "components", "FilmFacade.vue");
    const filmId = pull(film, /const FILM_ID = "([^"]+)"/, "FilmFacade's FILM_ID")[1];
    const filmTitle = pull(film, /const FILM_TITLE = "([^"]+)"/, "FilmFacade's FILM_TITLE")[1];
    return (
      [
        `## ${heading}`,
        steps.map(([, t, b], i) => `${i + 1}. **${t}.** ${b}`).join("\n"),
        note,
        `[${plain(wordsLabel)}](${wordsHref})`,
        `[${plain(featuresLabel)}](${featuresHref})`,
        `[${filmTitle} (YouTube)](https://youtu.be/${filmId})`,
      ].join("\n\n") + "\n\n"
    );
  });
  // Built with ArchLang (components/BuiltWith.vue): community.json's entries, each with its picture
  // (registered there, linked where the tile links it) or the no-picture words, its note, and the
  // listings it links, read the way it reads them.
  text = text.replace(/^<BuiltWith \/>\n*/m, () => {
    const vue = read(theme, "components", "BuiltWith.vue");
    const heading = plain(pull(vue, /<h2 id="built-with-title"[^>]*>([\s\S]*?)<\/h2>/, "BuiltWith's heading")[1]);
    const picHref = pull(
      vue,
      /<a v-if="e\.picture" class="built-with__picture" href="([^"]+)"/,
      "BuiltWith's picture",
    )[1];
    const c = JSON.parse(read("site-shared", "community.json"));
    // The caption line under each picture, as the component words it, its fields filled in.
    const captionOf = pull(vue, /<p class="built-with__caption">([^<]+)<\/p>/, "BuiltWith's caption")[1];
    const caption = (e) =>
      captionOf.replace(/\{\{ (e\.)?(\w+) \}\}/g, (m, entry, key) => {
        const v = entry ? e[key] : c[key];
        if (typeof v !== "string") throw new Error(`site-markdown: BuiltWith's caption names ${m}, which has no text`);
        return literal(v);
      });
    // Listings from site-shared/listings.json (RM9.237), resolved the way BuiltWith.vue resolves them.
    const { softwareSameAs } = JSON.parse(read("site-shared", "identity.json"));
    const listingsFile = JSON.parse(read("site-shared", "listings.json"));
    const listed = (listingsFile.alsoListed ?? []).map((row) => {
      let url;
      if (row.urlFrom === "doors.chatgpt") url = doorsFile.doors.chatgpt.url;
      else if (row.urlFrom === "identity") {
        url = softwareSameAs.find((u) => new URL(u).host === row.host);
        if (!url) throw new Error(`site-markdown: identity.json's softwareSameAs has no ${row.host} listing`);
      } else if (typeof row.url === "string") url = row.url;
      else throw new Error("site-markdown: listings.json row has no resolvable URL");
      const note = row.note ? ` (${row.note})` : "";
      return `[${row.label}](${url})${note}`;
    });
    if (listed.length === 0) throw new Error("site-markdown: parsed no BuiltWith listings");
    const [, startHref, startLabel] = pull(
      vue,
      /\{\{ communityNote \}\} <a href="([^"]+)">([^<]+)<\/a>/,
      "BuiltWith's link to /extend",
    );
    const add = plain(pull(vue, /<a :href="criteria">([^<]+)<\/a>/, "BuiltWith's criteria link")[1]);
    const also = plain(
      pull(vue, /<span class="built-with__listed-label">([^<]+)<\/span>/, "BuiltWith's listed label")[1],
    );
    return (
      [
        `## ${heading}`,
        c.community
          .map(
            (e) =>
              `- [${literal(e.name)}](${e.page}) by ${literal(e.author)}: ${e.what}\n  ${e.picture ? `[![${e.picture.alt}](${e.picture.src})](${picHref})` : c.noPicture}\n  ${caption(e)}`,
          )
          .join("\n"),
        `${c.communityNote} [${startLabel}](${startHref}) · [${add}](${c.criteria})`,
        `${also}: ${listed.join(" · ")}`,
      ].join("\n\n") + "\n\n"
    );
  });
  // The /extend page's cards (components/PackageCards.vue): every field a community card shows, read
  // from community.json as the component reads it, under the same group headings, what it makes before
  // its name, its picture linked to its full-size file with its caption and how it was made, or the
  // no-picture words. The page says the marking once per group; here every entry carries its own
  // (`entryNote`), as in the served community.json, so one line read alone still has it. Then
  // ArchLang's own packages as the official tiles show them. A start line that is a command is code,
  // as the full list's tables write it.
  const startLine = (use) => (/^(npx|npm|git|claude)\b/.test(use) ? `\`${use}\`` : use);
  /** Where a card says to get the project and its source: one link when they are the same page. */
  const getIt = (e) =>
    e.page === e.source
      ? `[Source code on ${e.on}](${e.source}).`
      : `Get it on [${e.on}](${e.page}), [source code](${e.source}).`;
  /** A card's picture as the card shows it, its "How the picture was made" fold opened. */
  const cardPicture = (c, p, caption = "") => {
    if (!p) return `${c.noPicture}${caption}`;
    const command = p.made.command ? ` Command: ${p.made.command}.` : "";
    return `[![${p.alt}](${p.src})](${p.src})${caption}\n  How the picture was made: Made with ${p.made.with}. Input: ${p.made.input}.${command} Changes: ${p.made.changes}`;
  };
  text = text.replace(/^<PackageCards list="community" \/>$/m, () => {
    const c = JSON.parse(read("site-shared", "community.json"));
    // `pictureCaption` in scripts/community-list.ts, whose words the card's caption has too.
    const caption = (e) =>
      literal(`${e.name} by ${e.author} · ${e.licence} licence · independent ${e.tier}, ${c.pictureNote}`);
    const known = new Set(c.groups.map((g) => g.id));
    for (const e of c.community)
      if (!known.has(e.group))
        throw new Error(`site-markdown: ${e.name} is in no group of community.json ("${e.group}")`);
    return c.groups
      .map((g) => {
        const cards = c.community
          .filter((e) => e.group === g.id)
          .map(
            (e) =>
              `**${literal(e.makes)}**\n\n- [${literal(e.name)}](${e.page}) by ${literal(e.author)}: ${e.what} Free to use (${e.licence} licence). ${getIt(e)} ${c.entryNote} How to start: ${startLine(e.use)}\n  ${cardPicture(c, e.picture, `\n  ${caption(e)}`)}`,
          );
        return [`### ${g.title}`, ...cards].join("\n\n");
      })
      .join("\n\n");
  });
  if (text.includes('<PackageCards list="community">'))
    throw new Error(`${src}: <PackageCards list="community"> takes no content now; write it self-closing`);
  text = text.replace(/^<PackageCards list="official" \/>$/m, () => {
    const c = JSON.parse(read("site-shared", "community.json"));
    return c.official
      .map((e) => {
        const row = `- [${e.name}](${e.page}): ${e.what}`;
        if (!e.external) return row;
        return `${row}\n  ${cardPicture(c, e.picture)}\n  ${e.licence} licence · ${getIt(e)} ${startLine(e.use)}`;
      })
      .join("\n");
  });
  text = dropFolds(text, src);
  text = text.replace(/^<HomeGallery \/>\n*/m, () => {
    const vue = read(theme, "HomeGallery.vue");
    const heading = plain(pull(vue, /<h2 id="home-gallery-title"[^>]*>([\s\S]*?)<\/h2>/, "HomeGallery's heading")[1]);
    const note = plain(
      pull(vue, /<p class="home-gallery__note">([\s\S]*?)<\/p>/, "HomeGallery's note")[1].replace(
        /<a href="([^"]+)">([^<]+)<\/a>/g,
        "[$2]($1)",
      ),
    );
    const plans = [...vue.matchAll(/\{ example: "([^"]+)", caption: "([^"]+)" \}/g)];
    if (plans.length < 6 || plans.length > 8)
      throw new Error(`site-markdown: parsed ${plans.length} HomeGallery plans (6 to 8 expected)`);
    // A card with a 3D preview (HomeGallery.vue's swap) carries its poster after the drawing.
    const posters = new Map(assets3d().map((a) => [a.name, a.poster.png]));
    const items = plans.map(
      ([, ex, cap]) =>
        `- ${cap} [Open \`${ex}.arch\` in the playground](${playgroundLink(example(ex))})\n\n  ![${cap}](/examples/${ex}.svg)` +
        (posters.has(ex) ? `\n\n  ![The 3D preview of ${ex}.arch, from the same source.](${posters.get(ex)})` : ""),
    );
    // HomeGallery.vue's limits line, under the grid when any card has a 3D preview.
    const limits = plans.some(([, ex]) => posters.has(ex)) ? `${preview().limits}\n\n` : "";
    return `## ${heading}\n\n${note}\n\n${items.join("\n")}\n\n${limits}`;
  });
  text = text.replace(/^<IsIsntTable \/>\n*/m, () => {
    const vue = read(theme, "IsIsntTable.vue");
    const heading = plain(pull(vue, /<h2 id="isisnt-title"[^>]*>([\s\S]*?)<\/h2>/, "IsIsntTable's heading")[1]);
    const rows = [...vue.matchAll(/is: "([^"]+)",\s*isnt: "([^"]+)",/g)];
    if (rows.length === 0) throw new Error("site-markdown: parsed no IsIsntTable rows — the ROWS table changed shape");
    const limits = pull(vue, /before: "([^"]+)",\s*link: "([^"]+)",\s*after: "([^"]+)",/, "IsIsntTable's LIMITS");
    const paragraphs = [...vue.matchAll(/<p class="isisnt__links">([\s\S]*?)<\/p>/g)].map(([, body]) =>
      plain(
        body
          .replace(/<img src="([^"]+)" alt="([^"]+)"[^>]*\/>/g, "![$2]($1)")
          .replace(/<a href="([^"]+)">([^<]+)<\/a>/g, (_, href, label) => `[${label.trim()}](${href})`),
      ),
    );
    if (!paragraphs.length) throw new Error("site-markdown: cannot find IsIsntTable's links");
    return (
      [
        `## ${heading}`,
        ["| What it is | What it isn't |", "|---|---|", ...rows.map(([, a, b]) => `| ${a} | ${b} |`)].join("\n"),
        `**Limits.** ${limits[1]}[${limits[2]}](${limits[2]})${limits[3]}`,
        ...paragraphs,
      ].join("\n\n") + "\n\n"
    );
  });
  // The last band (StartHere.vue): every way in, as its doors card shows them.
  text = text.replace(/^<StartHere \/>\n*/m, () => {
    const vue = read(theme, "StartHere.vue");
    const heading = plain(pull(vue, /<h2 id="start-title"[^>]*>([\s\S]*?)<\/h2>/, "StartHere's heading")[1]);
    const doors = doorsFile.order.docsHome.map(
      (id) => `### ${doorCopy[id].heading}\n\n${doorCopy[id].body}\n\n${doorMarkdown(doorsFile, id)}`,
    );
    return `${[`## ${heading}`, ...doors].join("\n\n")}\n\n`;
  });
  text = text.replace(/^<TopicsRow \/>\n*/m, () => {
    const topics = [...read(theme, "topics.ts").matchAll(/\{ href: "([^"]+)", label: "([^"]+)" \}/g)];
    if (topics.length !== 5) throw new Error(`site-markdown: parsed ${topics.length} of 5 topics in topics.ts`);
    return `## Topics\n\n${topics.map(([, href, label]) => `- [${label}](${href})`).join("\n")}\n\n`;
  });
  if (src === "docs-site/index.md") {
    const vue = read(theme, "CompileSeam.vue");
    if (!vue.includes('<h1 class="headline">{{ headline }}</h1>')) {
      throw new Error("site-markdown: CompileSeam's h1 is no longer doors.json's headline");
    }
    const category = plain(pull(vue, /<p class="category">([\s\S]*?)<\/p>/, "CompileSeam's category line")[1]);
    if (!/<p class="tagline">\{\{ canonicalLine \}\}<\/p>/.test(vue)) {
      throw new Error("site-markdown: CompileSeam's lede is no longer doors.json's canonicalLine");
    }
    if (!/<p class="who"><a href="\/use-cases">\{\{ whoFor \}\}<\/a><\/p>/.test(vue)) {
      throw new Error("site-markdown: CompileSeam's audience line is no longer jobs.json's whoFor as a link");
    }
    const { whoFor } = jobsFile ?? JSON.parse(read("site-shared", "jobs.json"));
    const free = plain(pull(vue, /<p class="free">([\s\S]*?)<\/p>/, "CompileSeam's free line")[1]);
    const primaries = [...vue.matchAll(/<span class="primary__title">([^<]+)<\/span>/g)].map((m) => plain(m[1]));
    if (primaries.length !== 2)
      throw new Error(`site-markdown: found ${primaries.length} of 2 hero primaries in CompileSeam.vue`);
    const proof = plain(pull(vue, /<p class="proof">([\s\S]*?)<\/p>/, "CompileSeam's proof line")[1]).replace(
      "{{ EXAMPLE_COUNT }}",
      String(exampleCount),
    );
    // The three ways on. The first moves a control on the page, so the copy names what it changes.
    const actions = [...vue.matchAll(/<a class="action" href="([^"]+)">([^<]+)<\/a>/g)];
    if (actions.length !== 2)
      throw new Error(`site-markdown: found ${actions.length} of 2 hero links in CompileSeam.vue`);
    // The hero is the plan sync-docs read and checked (HOME_PROOFS.hero), injected rather than re-read
    // here, so the copy says exactly what the page shows; its finding is lint()'s own.
    if (!hero) throw new Error("site-markdown: the home page needs the hero sync-docs chose (deps.hero)");
    // Without the comment that opens the file, as the page shows it.
    const heroPlan = shownPlan(hero.source);
    const { width, room } = writtenPlan(heroPlan);
    const finding = lint(planAt(heroPlan, { width, door: false }))[0]?.message;
    if (!finding) throw new Error("site-markdown: the hero's plan without its door raises no finding");
    text = [
      `# ${doorsFile.headline}`,
      category,
      doorsFile.canonicalLine,
      `[${whoFor}](/use-cases)`,
      actions.map(([, href, label]) => `[${label}](${href})`).join(" · "),
      free,
      `ArchLang drew the plan on this page from this text. Change the width of the ${room.toLowerCase()} room, ${width} mm, and the drawing and its area change with it:`,
      fence(heroPlan.trimEnd()),
      `Take out the bedroom door and ArchLang says:\n\n> ${finding}`,
      `[Open this plan in the Playground](${hero.link})`,
      `- **${primaries[0]}:** [${doorsFile.doors.chatgpt.label}](${doorsFile.doors.chatgpt.url}) (${doorsFile.doors.chatgpt.note})`,
      `**${primaries[1]}:**\n\n${textFence(doorsFile.agentPrompt.join("\n"))}`,
      `Or open a plan in the [${doorsFile.doors.playground.label}](${doorsFile.doors.playground.url}).`,
      proof,
      text.replace(/^\n+/, ""),
    ].join("\n\n");
  }

  // Whatever markup is left outside fences and inline code is a hole: fail the build.
  const prose = text.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, ""); // a code span may wrap lines
  const left = /<\/?[A-Za-z][\w-]*(?:\s[^<>]*)?\/?>/.exec(prose);
  if (left) throw new Error(`${src}: markup left in the raw markdown copy: ${left[0]}`);
  if (!/^# /m.test(text)) text = `# ArchLang\n\n${text}`;
  return `${text
    .replace(/^\n+/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()}\n`;
}
