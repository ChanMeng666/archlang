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
 * The openings, furniture, stair and storey topics also carry a typed signature (card AF18,
 * {@link TopicSignature}): the statement's forms clause by clause, the statements it names, its codes,
 * and one catalogued error wrong and right. It is generated from the same grammar lines
 * (`src/spec-signatures.ts`), with the snippets read from the catalogue here, never copied.
 *
 * `validate`'s `next` names the topics that teach its code as `see` ({@link withSee}), from the
 * table of catalogued codes by subject (`CODE_TOPICS`, generated with the topics). A code with no
 * subject topic gets no `see`.
 *
 * Pure: the caller reads the spec; this module slices text and never touches the file system. A
 * caller's mistake (an unknown, empty or too long topic list) comes back as data with the topic list
 * and the nearest spelling, never as a throw.
 */

import { ERROR_CATALOG } from "./error-catalog.js";
import { closest } from "./expr.js";
import {
  MAX_REFERENCE_TOPICS,
  type SignatureForm,
  type SpecTopic,
  type SpecTopicTable,
  servedTopicText,
  splitSpecTopics,
  topicNames,
} from "./spec-slice.js";
import { SPEC_SIGNATURES } from "./spec-signatures.js";
import { CODE_TOPICS, SPEC_ELEMENT_TOPICS, SPEC_SECTION_TOPICS } from "./spec-topics.js";

export { MAX_REFERENCE_TOPICS };
export type { SignatureForm, SignatureParam, SpecTopic, SpecTopicTable } from "./spec-slice.js";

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

/** A statement's typed signature as a topic carries it (card AF18). */
export interface TopicSignature {
  forms: readonly SignatureForm[];
  /** The clauses after the placement come in any order; false: every clause comes in the order listed. */
  any_order: boolean;
  /** The topics of the statements its clauses can name; one a written clause names must be in the plan. */
  refers_to: readonly string[];
  /** What `<pos>` stands for, where another statement's line says it. */
  position?: string;
  /** The topics of the other statements its notes speak of (a `stair`: the `level` and the `void` above). */
  related: readonly string[];
  /** Catalogued codes it can raise, sorted; not every one. */
  codes: readonly string[];
  /** One of those codes, its summary, a snippet that raises it and the snippet corrected. */
  example: { code: string; message: string; wrong: string; right: string };
}

/** A topic as a request returns it: its text on the page, and the typed signature where it has one. */
export interface ReferenceTopic extends SpecTopic {
  signature?: TopicSignature;
}

/** The answer to a topic request: the topics' texts, or why none were given. */
export type ReferenceLookup =
  | { ok: true; topics: ReferenceTopic[] }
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
  return {
    ok: true,
    topics: names.map((n) => {
      const signature = signatureOf(n);
      return { topic: n, text: servedTopicText(byName.get(n)!, table), ...(signature ? { signature } : {}) };
    }),
  };
}

/** The typed signature of a topic, or `undefined` for one that has none. */
export function signatureOf(topic: string): TopicSignature | undefined {
  if (!Object.hasOwn(SPEC_SIGNATURES, topic)) return undefined;
  const { pair, ...signature } = SPEC_SIGNATURES[topic]!;
  const { code, message, example, fixed } = ERROR_CATALOG[pair]!;
  return { ...signature, example: { code, message, wrong: example, right: fixed! } };
}

/**
 * A signature as `context --for` prints it under the topic's text: one line per clause (required or
 * optional, its name, what it takes, and the kinds and placements that take it where only some do), then what it
 * names, its codes and the wrong and right snippets.
 */
export function renderSignature(topic: string, s: TopicSignature): string {
  const lines: string[] = [];
  for (const [i, form] of s.forms.entries()) {
    lines.push(`${topic}, ${s.forms.length > 1 ? `form ${i + 1} of ${s.forms.length}` : "clause by clause"}:`);
    const wide = Math.max(...form.params.map((p) => p.name.length));
    for (const p of form.params) {
      const limits = [
        ...(p.kinds ? [`only ${p.kinds.join(", ")}`] : []),
        ...Object.entries(p.value_kinds ?? {}).map(([v, ks]) => `${v} only ${ks.join(", ")}`),
        ...Object.entries(p.value_placements ?? {}).map(([v, ps]) => `${v} only with ${ps.join(", ")}`),
        ...(p.placements ? [`only with ${p.placements.join(", ")}`] : []),
        ...(p.name === "kind" ? [`left out: ${p.default ?? "no kind, and no clause only some kinds take"}`] : []),
        ...(p.needed_code ? [`${p.needed_code}: ${ERROR_CATALOG[p.needed_code]!.message}`] : []),
      ];
      const limit = limits.length > 0 ? `   (${limits.join("; ")})` : "";
      lines.push(`  ${p.required ? "required" : "optional"}  ${p.name.padEnd(wide)}  ${p.syntax}${limit}`.trimEnd());
    }
  }
  lines.push(s.any_order ? "the clauses after the placement come in any order" : "the clauses come in this order");
  if (s.position) lines.push(s.position);
  if (s.refers_to.length > 0) lines.push(`can name: ${s.refers_to.join(", ")}`);
  if (s.related.length > 0) lines.push(`see also: ${s.related.join(", ")}`);
  lines.push(`codes (not every one): ${s.codes.join(" ")}`);
  const { code, message, wrong, right } = s.example;
  return [
    `\`\`\`text\n${lines.join("\n")}\n\`\`\``,
    `${code}: ${message}`,
    `\`\`\`arch\n${wrong}\n\`\`\``,
    "Corrected:",
    `\`\`\`arch\n${right}\n\`\`\`\n`,
  ].join("\n\n");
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
