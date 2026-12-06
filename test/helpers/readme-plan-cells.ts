/**
 * The plan pictures of a Markdown page and the link each one sits in (card SR4c).
 *
 * A README plan cell is an image of `examples/…/<name>.svg` inside a link that opens the same plan
 * in the playground (`#z=`). A cell can be written as HTML (`<a href><img src></a>`, attributes in
 * any order and either quote) or as Markdown (`[![alt](src)](href)`), so both are read, and an
 * image with no link round it is reported too. `test/readme-permalink.test.ts` holds the README to
 * this: every plan picture opens the plan it shows.
 */

/**
 * A picture of a plan: `./examples/<name>.svg` or `./examples/showcase/<name>.svg` (the `./` optional),
 * or the same with `.drawing.svg`, the plan's drawing without its sheet (card SR4c.6). Either way it
 * pictures plan `<name>`, so it must open `<name>`.
 */
const PLAN_SRC =
  /^(?:\.\/)?(examples\/(?:showcase\/)?([a-z0-9-]+))(?:\.drawing)?\.svg$/;
/** The only link a plan picture may sit in: the playground with the plan in its `#z=` hash. */
export const PLAN_HREF =
  /^https:\/\/playground\.archlang\.uk\/#z=([A-Za-z0-9_-]+)$/;

export interface PlanPicture {
  /** The image's `src`, as written. */
  src: string;
  /** The plan it pictures: its basename and its source's path without `.arch`. */
  name: string;
  path: string;
  /** The link round it, or null when none. */
  href: string | null;
  /** How it is written. */
  form: "html" | "markdown";
}

/** One attribute of an HTML tag, in either quote style; null when absent. */
function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(
    tag,
  );
  return m ? (m[1] ?? m[2] ?? "") : null;
}

/** Every plan picture in `text`, HTML first, then Markdown, each in text order. */
export function planPictures(text: string): PlanPicture[] {
  const out: PlanPicture[] = [];
  let href: string | null = null;
  for (const m of text.matchAll(/<a\b[^>]*>|<\/a\s*>|<img\b[^>]*>/gi)) {
    const tag = m[0];
    if (/^<\//.test(tag)) href = null;
    else if (/^<a\b/i.test(tag)) href = attr(tag, "href");
    else {
      const src = attr(tag, "src") ?? "";
      const plan = PLAN_SRC.exec(src);
      if (plan)
        out.push({ src, name: plan[2]!, path: plan[1]!, href, form: "html" });
    }
  }
  for (const m of text.matchAll(/!\[[^\]\n]*\]\(([^)\s]+)[^)\n]*\)/g)) {
    const src = m[1]!;
    const plan = PLAN_SRC.exec(src);
    if (!plan) continue;
    const end = m.index + m[0].length;
    let link: string | null = null;
    if (text[m.index - 1] === "[" && text.startsWith("](", end)) {
      const close = text.indexOf(")", end + 2);
      link =
        close < 0
          ? null
          : (text
              .slice(end + 2, close)
              .trim()
              .split(/\s/)[0] ?? null);
    }
    out.push({
      src,
      name: plan[2]!,
      path: plan[1]!,
      href: link,
      form: "markdown",
    });
  }
  return out;
}

/**
 * What is wrong with each plan picture in `text`: no link, a link that is not a playground
 * permalink, or one that opens another plan. `sourceOf` reads a plan's source by its path without
 * `.arch`; `decode` reads a `#z=` hash. Empty when every picture opens the plan it shows.
 */
export function planCellProblems(
  text: string,
  sourceOf: (path: string) => string,
  decode: (hash: string) => string,
): string[] {
  const lf = (s: string) => s.replace(/\r\n/g, "\n");
  const problems: string[] = [];
  for (const p of planPictures(text)) {
    const at = `${p.form} image ${p.src}`;
    if (p.href === null) {
      problems.push(`${at} has no link round it`);
      continue;
    }
    const hash = PLAN_HREF.exec(p.href)?.[1];
    if (!hash) {
      problems.push(
        `${at} links ${p.href.slice(0, 60)}, not a playground #z= permalink`,
      );
      continue;
    }
    if (lf(decode(hash)) !== lf(sourceOf(p.path)))
      problems.push(`${at} opens another plan than ${p.name}`);
  }
  return problems;
}
