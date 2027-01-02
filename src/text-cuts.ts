/**
 * Where the playground and its short-link Worker may cut a name (card RM9.900): the compiler's own
 * {@link clusterCut}, with the prefix that counts code points, as those places count. `tsup.config.ts` builds it
 * as a file of its own, `dist/text-cuts.js`, so the page's first load carries this and not the compiler.
 */
import { clusterCut } from "./text-metrics.js";

export { clusterCut };

/** `text` without its last whole cluster, as Backspace leaves it. */
export const dropLast = (text: string): string => text.slice(0, clusterCut(text, text.length - 1));

/** The longest prefix of `text` that holds at most `max` code points and ends on a whole cluster. */
export function cutPoints(text: string, max: number): string {
  let limit = 0;
  for (let n = 0; n < max && limit < text.length; n++) limit += text.codePointAt(limit)! > 0xffff ? 2 : 1;
  return text.slice(0, clusterCut(text, limit));
}
