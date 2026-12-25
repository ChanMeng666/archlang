/**
 * How `spec.llm.md` cuts into reference topics (card AF43), given the topic table. A leaf module: it
 * imports nothing, so the generator that WRITES the table (`scripts/gen-llm-spec.ts`) can cut the page
 * it renders with this same code before the table exists; `src/spec-reference.ts` serves the topics
 * with the generated table (`src/spec-topics.ts`).
 *
 * A topic is a slice of the page: each `## ` section, and each line of the Elements block by its
 * leading keyword. The cut leaves out only the text before the H1 (the GENERATED comment and the
 * blank line after it) and the Elements block's fence lines ({@link SPEC_ELEMENT_FENCE}); every other
 * byte belongs to exactly one topic. Pure.
 */

/** The lines that open and close the Elements block on the page; an element topic is served inside them. */
export const SPEC_ELEMENT_FENCE = { open: "```text\n", close: "```\n" } as const;

/** Where the topics are: each section's topic and heading, in page order, and the Elements lines' keywords. */
export interface SpecTopicTable {
  sections: readonly (readonly [topic: string, heading: string])[];
  /** The Elements block's lines, by leading keyword, in page order; they sit in the section {@link ELEMENTS_TOPIC} names. */
  elements: readonly string[];
}

/** The most topics one call returns; past it the whole spec is the cheaper read. */
export const MAX_REFERENCE_TOPICS = 8;

/** The section topic whose heading opens the Elements block: its text ends where the block begins. */
export const ELEMENTS_TOPIC = "clauses";

/** Every topic name, in page order: the sections, with the Elements lines after {@link ELEMENTS_TOPIC}. */
export function topicNames(table: SpecTopicTable): string[] {
  return table.sections.flatMap(([t]) => (t === ELEMENTS_TOPIC ? [t, ...table.elements] : [t]));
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

/** One topic: its name and its text, exactly as the page has it (an element line without the fence). */
export interface SpecTopic {
  topic: string;
  text: string;
  /** The statement's typed signature, where the topic has one (`lookupReference` adds it; a cut of the page has none). */
  signature?: TopicSignature;
}

/** One clause of a statement's form. */
export interface SignatureParam {
  /** The word that leads it, or what stands there: `placement`, `kind`, `body`, a placeholder's name. */
  name: string;
  /** What it takes, as the grammar line writes it (after its leading word); empty for a bare word. */
  syntax: string;
  /** The form cannot leave it out. */
  required: boolean;
  /** The kind words that take it, where only some do; with any other kind it is refused, and so it is with
   *  no kind word when the `kind` clause states no `default`. */
  kinds?: readonly string[];
  /** A value of `syntax` that fewer kinds take than the clause does, with those kinds. */
  value_kinds?: Readonly<Record<string, readonly string[]>>;
  /** The placements that take it, where only some do, each as {@link SignatureParam.syntax} of `placement`
   *  begins it; with any other it is refused. */
  placements?: readonly string[];
  /** A value of `syntax` that fewer placements take than the clause does, with those placements. */
  value_placements?: Readonly<Record<string, readonly string[]>>;
  /** The kind a statement with no kind word has. */
  default?: string;
  /** The code raised where it is left out and that statement needs it after all. */
  needed_code?: string;
}

/** One way to write a statement. */
export interface SignatureForm {
  /** The whole form on one line; square brackets mark what may be left out. */
  usage: string;
  params: readonly SignatureParam[];
}

/** A statement's typed signature (card AF18), as `gen:spec` writes it (`src/spec-signatures.ts`). */
export interface SpecSignature {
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
  /** The code whose catalogue entry shows it wrong and right. */
  pair: string;
}

/**
 * The spec cut into its topics, in page order, with the text before the first topic (`header`):
 * `header + topics' texts`, with {@link SPEC_ELEMENT_FENCE} around the element lines and the blank
 * line after the block, is the page (line ends as LF). The first topic starts at the H1, so it also
 * carries the page's lead paragraph. `null` when the page does not have the layout the table
 * describes (a heading missing or out of order, an Elements line that does not lead with its
 * keyword, any text after the block but the blank line before the next heading): the caller reports
 * that rather than serving a wrong slice.
 */
export function splitSpecTopics(spec: string, table: SpecTopicTable): { header: string; topics: SpecTopic[] } | null {
  const s = spec.replace(/\r\n/g, "\n");
  const nl = s.indexOf("\n# ");
  const h1 = s.startsWith("# ") ? 0 : nl < 0 ? -1 : nl + 1;
  if (h1 < 0 || table.sections.length === 0) return null;
  const starts: number[] = [];
  for (const [i, [, heading]] of table.sections.entries()) {
    const at = s.indexOf(`\n${heading}\n`);
    // Each heading after the one before it; the first after the H1, where its topic starts.
    if (at < 0 || at + 1 < h1) return null;
    const start = i === 0 ? h1 : at + 1;
    if (starts.length > 0 && start <= starts[starts.length - 1]!) return null;
    starts.push(start);
  }
  const topics: SpecTopic[] = [];
  for (const [i, [topic]] of table.sections.entries()) {
    const text = s.slice(starts[i]!, i + 1 < starts.length ? starts[i + 1]! : s.length);
    if (topic !== ELEMENTS_TOPIC) {
      topics.push({ topic, text });
      continue;
    }
    const open = text.indexOf(`\n${SPEC_ELEMENT_FENCE.open}`);
    if (open < 0) return null;
    const body = text.slice(open + 1 + SPEC_ELEMENT_FENCE.open.length);
    const close = body.indexOf(`\n${SPEC_ELEMENT_FENCE.close}`);
    if (close < 0) return null;
    if (body.slice(close + 1 + SPEC_ELEMENT_FENCE.close.length) !== "\n") return null;
    const lines = body.slice(0, close).split("\n");
    if (lines.length !== table.elements.length) return null;
    topics.push({ topic, text: text.slice(0, open + 1) });
    for (const [j, keyword] of table.elements.entries()) {
      const line = lines[j]!;
      if (!line.startsWith(`${keyword} `)) return null;
      topics.push({ topic: keyword, text: `${line}\n` });
    }
  }
  return { header: s.slice(0, starts[0]!), topics };
}

/**
 * The topics joined back into the page: `header`, then each topic's text, the element lines inside
 * {@link SPEC_ELEMENT_FENCE} followed by the blank line the page leaves before the next heading.
 * The inverse of {@link splitSpecTopics}; the drift test and the generator hold the two to the page.
 */
export function joinSpecTopics(header: string, topics: readonly SpecTopic[], table: SpecTopicTable): string {
  let out = header;
  let inBlock = false;
  for (const t of topics) {
    const isElement = table.elements.includes(t.topic);
    if (isElement && !inBlock) out += SPEC_ELEMENT_FENCE.open;
    if (!isElement && inBlock) out += `${SPEC_ELEMENT_FENCE.close}\n`;
    inBlock = isElement;
    out += t.text;
  }
  if (inBlock) out += `${SPEC_ELEMENT_FENCE.close}\n`;
  return out;
}

/** What a topic reads as on its own: an element line inside the Elements fence, a section as it is. */
export function servedTopicText(t: SpecTopic, table: SpecTopicTable): string {
  return table.elements.includes(t.topic) ? `${SPEC_ELEMENT_FENCE.open}${t.text}${SPEC_ELEMENT_FENCE.close}` : t.text;
}
