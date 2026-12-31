/**
 * Who made an example of site-shared/jobs.json: `authorOf` names a site-shared/community.json entry by
 * the same author. JobCards.vue and its raw copy (site-markdown.mjs) both read it here; the README's
 * jobs write the same words. A name that is not in community.json fails the build.
 * @param {{ text: string, authorOf?: string }} link
 * @param {{ name: string, author: string }[]} community community.json's entries
 * @returns {string | undefined} the author, or nothing for an example without the field
 */
export function linkAuthor(link, community) {
  if (link.authorOf === undefined) return undefined;
  const entry = community.find((e) => e.name === link.authorOf);
  if (!entry) throw new Error(`jobs.json: "${link.text}" names ${link.authorOf}, which is not in community.json`);
  return entry.author;
}
