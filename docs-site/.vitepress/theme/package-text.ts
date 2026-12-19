/**
 * site-shared/community.json writes a little Markdown in its sentences: `code` and, in one start
 * line, a [link](url). The package cards (components/PackageCard.vue, PackageCards.vue) show those
 * sentences as they are written, so this splits one into plain text, code and links for a template
 * to render, with no `v-html`.
 */
import { ids } from "../../../site-shared/identity.json";

export type TextPart = { kind: "text" | "code"; text: string } | { kind: "link"; text: string; href: string };

const INLINE = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** `s` as runs of plain text, `code` and links, in order. */
export function textParts(s: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > at) parts.push({ kind: "text", text: s.slice(at, m.index) });
    if (m[1] !== undefined) parts.push({ kind: "code", text: m[1] });
    else parts.push({ kind: "link", text: m[2]!, href: m[3]! });
    at = m.index + m[0].length;
  }
  if (at < s.length) parts.push({ kind: "text", text: s.slice(at) });
  return parts;
}

/** The docs site's own root (identity.json's website id, not retyped): a package page here opens
 *  in the same tab, by its path. */
const SITE = new URL("/", ids.website).href;

/** Where a card links: a page on this site by its path, anything else as it is. */
export function cardHref(page: string): { href: string; external: boolean } {
  return page.startsWith(SITE)
    ? { href: page.slice(SITE.length - 1), external: false }
    : { href: page, external: true };
}
