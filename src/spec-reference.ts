/**
 * The language reference by topic (card AF43): one part of `spec.llm.md` at a time, so an agent that
 * needs the door line does not read the whole page. `archlang context --for door,furniture`, the MCP
 * `reference` tool and the `archlang://reference/{topic}` resource all answer from here.
 *
 * Nothing here is a second description of the language. A topic is a SLICE of the spec the caller
 * hands in (`src/spec-slice.ts`): each `## ` section of the page, and each line of its Elements block
 * by its leading keyword. Which topics exist, and where each begins, is the table `gen:spec` writes
 * beside the spec from the same data that renders it (`src/spec-topics.ts`), so the two cannot drift
 * apart: the generator refuses a page the table does not cut back into itself, and
 * `test/spec-reference.test.ts` cuts the committed spec and joins the topics back byte for byte.
 *
 * `validate`'s `next` names the topics that teach its code as `see` ({@link withSee}), from the
 * table of catalogued codes by subject (`CODE_TOPICS`, generated with the topics). A code with no
 * subject topic gets no `see`.
 *
 * Pure: the caller reads the spec; this module slices text and never touches the file system. A
 * caller's mistake (an unknown, empty or too long topic list) comes back as data with the topic list
 * and the nearest spelling, never as a throw.
 */

import { closest } from "./expr.js";
import {
  MAX_REFERENCE_TOPICS,
  type SpecTopic,
  type SpecTopicTable,
  servedTopicText,
  splitSpecTopics,
  topicNames,
} from "./spec-slice.js";
import { CODE_TOPICS, SPEC_ELEMENT_TOPICS, SPEC_SECTION_TOPICS } from "./spec-topics.js";

export { MAX_REFERENCE_TOPICS };
export type { SpecTopic, SpecTopicTable } from "./spec-slice.js";

/** The generated table. */
export const SPEC_TOPIC_TABLE: SpecTopicTable = { sections: SPEC_SECTION_TOPICS, elements: SPEC_ELEMENT_TOPICS };

/** Every topic, in page order: the sections, with the Elements lines after `clauses`. */
export const REFERENCE_TOPICS: readonly string[] = /* @__PURE__ */ topicNames(SPEC_TOPIC_TABLE);

/** The longest name a refusal quotes or looks up a spelling for: a stray paste stays a short message. */
const NAME_MAX = 64;

/** One unknown name (cut at 64 characters), with the nearest topic when one is close. */
export interface UnknownTopic {
  topic: string;
  did_you_mean?: string;
}

/** The answer to a topic request: the topics' texts, or why none were given. */
export type ReferenceLookup =
  | { ok: true; topics: SpecTopic[] }
  | {
      ok: false;
      /**
       * `empty`: no topic named; `unknown`: a name is not a topic; `too_many`: more than
       * {@link MAX_REFERENCE_TOPICS} names; `layout`: the spec read has not the layout the table describes.
       */
      reason: "empty" | "unknown" | "too_many" | "layout";
      unknown?: UnknownTopic[];
      /** Every topic, in page order. */
      topics_available: string[];
      /** What to do instead, in one sentence. */
      hint: string;
    };

/**
 * The topics `requested` names, each once, in the order first named, from `spec`; an element line
 * comes inside the Elements fence, so it reads as on the page. Names are trimmed and lower-cased;
 * empty names are dropped. Refused as data, never thrown, each with every topic listed: no name, a
 * name that is not a topic (with the nearest spelling), or more than {@link MAX_REFERENCE_TOPICS}
 * distinct names (refused first, so no more than that many are ever spelled or echoed). `whole`
 * is how the caller's host names the whole spec, for the refusal's hint.
 */
export function lookupReference(
  spec: string,
  requested: readonly string[],
  whole: string,
  table: SpecTopicTable = SPEC_TOPIC_TABLE,
): ReferenceLookup {
  const available = topicNames(table);
  const list = available.join(", ");
  const names = [...new Set(requested.map((r) => r.trim().toLowerCase()).filter((r) => r !== ""))];
  if (names.length === 0)
    return { ok: false, reason: "empty", topics_available: available, hint: `name at least one topic: ${list}` };
  // Counted before any name is spelled against the list: a long request costs one pass, and the
  // `unknown` names a refusal echoes are then at most MAX_REFERENCE_TOPICS.
  if (names.length > MAX_REFERENCE_TOPICS)
    return {
      ok: false,
      reason: "too_many",
      topics_available: available,
      hint: `${names.length} topics named, at most ${MAX_REFERENCE_TOPICS} a call: name fewer of ${list}, or read the whole spec (${whole})`,
    };
  const unknown: UnknownTopic[] = names
    .filter((n) => !available.includes(n))
    .map((n) => {
      const near = n.length <= NAME_MAX ? closest(n, available) : null;
      const topic = n.length > NAME_MAX ? `${n.slice(0, NAME_MAX)}…` : n;
      return near === null ? { topic } : { topic, did_you_mean: near };
    });
  if (unknown.length > 0) {
    const named = unknown
      .map((u) => `"${u.topic}"${u.did_you_mean === undefined ? "" : ` (did you mean "${u.did_you_mean}"?)`}`)
      .join(", ");
    return {
      ok: false,
      reason: "unknown",
      unknown,
      topics_available: available,
      hint: `not a topic: ${named}; the topics are ${list}`,
    };
  }
  const split = splitSpecTopics(spec, table);
  if (split === null)
    return {
      ok: false,
      reason: "layout",
      topics_available: available,
      hint: `the spec read here does not have the layout its topic table describes: read the whole spec (${whole})`,
    };
  const byName = new Map(split.topics.map((t) => [t.topic, t]));
  return { ok: true, topics: names.map((n) => ({ topic: n, text: servedTopicText(byName.get(n)!, table) })) };
}

/** The topics that teach a catalogued code, or `undefined` when the code has no subject topic. */
export function topicsForCode(code: string | null | undefined): readonly string[] | undefined {
  return code && Object.hasOwn(CODE_TOPICS, code) ? CODE_TOPICS[code] : undefined;
}

/**
 * A `validate` `next` item with `see` appended LAST (every key before it is as it was): the topics
 * that teach its code. Unchanged when the code has none; `null` and `undefined` pass through. For
 * the JSON the CLI and the MCP tool print; `nextDiagnostic` never sets it.
 */
export function withSee<T extends { code: string | null }>(
  item: T | null | undefined,
): T | (T & { see: string[] }) | null | undefined {
  if (item === null || item === undefined) return item;
  const see = topicsForCode(item.code);
  return see === undefined ? item : { ...item, see: [...see] };
}
