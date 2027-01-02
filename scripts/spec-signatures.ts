/**
 * The typed signatures `gen:spec` writes to `src/spec-signatures.ts` (card AF18), read off what already
 * describes the language, never typed out a third time:
 *
 * - the forms and their clauses from the statement's own grammar line (`ELEMENT_GRAMMAR` /
 *   `STATEMENT_GRAMMAR` in `scripts/gen-llm-spec.ts`, whose value lists come from `src/`), a clause
 *   in square brackets being optional; `<placement as door>` is replaced with the door line's
 *   placement, and a second form is the line's own `OR …:` form, with the
 *   id and the landing clauses its notes give;
 * - which door and window kinds take a clause from `DOOR_KIND_CLAUSES`, `DOOR_SLIDE_BOTH_KINDS` and
 *   `WINDOW_KIND_HINGED`;
 * - the free clause order from `ORDER_FREE_STATEMENTS`;
 * - which placements take a clause from {@link PLACED_ONLY}, which the test holds to the compiler;
 * - the codes from what the catalogue's examples raise on the statement
 *   (`scripts/spec-signature-codes.ts`) and the codes the grammar line names;
 * - the wrong and right snippets from the error catalogue (only the code is stored).
 *
 * Pure. A line it cannot read fails generation; `test/spec-signatures.test.ts` compiles statements
 * built from the result, so a form that reads well and is wrong fails too.
 */
import { RAIL_EDGES, RAIL_SIDES } from "../src/ast.js";
import { ORDER_FREE_STATEMENTS } from "../src/clause-order-lists.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import {
  type DoorClauseName,
  DOOR_KIND_CLAUSES,
  REVEAL_CLAUSE_WORDS,
  takesFrame,
  DOOR_KINDS,
  DOOR_SLIDE_BOTH_KINDS,
  DOOR_SWING_BUILDING,
  WINDOW_KIND_HINGED,
  WINDOW_KINDS,
} from "../src/grammar/tokens.js";
import { codesByStatement } from "./spec-signature-codes.js";
import type { SignatureForm, SignatureParam, SpecSignature } from "../src/spec-slice.js";

/** The statements with a signature: openings, furniture, and stairs with the storeys they join. */
export const SIGNATURE_TOPICS = ["door", "window", "opening", "furniture", "stair", "void", "level"] as const;

const CLOSER: Readonly<Record<string, string>> = { "[": "]", "(": ")", "{": "}", "<": ">", '"': '"' };

/** `s` cut at each `sep` that stands outside every bracket and quote; empty pieces are dropped. */
export function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  const open: string[] = [];
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (open.length > 0 && c === open[open.length - 1]) open.pop();
    else if (open[open.length - 1] === '"') continue;
    else if (CLOSER[c] !== undefined) open.push(CLOSER[c]);
    else if (open.length === 0 && s.startsWith(sep, i)) {
      out.push(s.slice(from, i));
      from = i + sep.length;
      i = from - 1;
    }
  }
  if (open.length > 0) throw new Error(`unclosed ${open.join(" ")} in the grammar form: ${s}`);
  out.push(s.slice(from));
  return out.map((p) => p.trim()).filter((p) => p !== "");
}

const WORD = /^[a-z_]+$/;

/** The clause one piece of a form is: its name, and what follows the name. */
function clauseOf(text: string): { name: string; syntax: string } {
  const branches = splitTop(text, " | ");
  if (branches.length > 1) {
    const leads = branches.map((b) => splitTop(b, " ")[0]!);
    return { name: leads.join("|"), syntax: text };
  }
  if (text.startsWith("id=")) return { name: "id", syntax: "id=…" };
  if (text.startsWith("{")) return { name: "body", syntax: text };
  if (text.startsWith("<")) return { name: text.slice(1, text.indexOf(">")), syntax: text };
  if (text.startsWith('"')) return { name: text.slice(1, -1).toLowerCase(), syntax: text };
  const [lead, ...rest] = splitTop(text, " ");
  if (WORD.test(lead!)) return { name: lead!, syntax: rest.join(" ") };
  if (rest.length === 0 && lead!.split("|").every((w) => WORD.test(w))) return { name: "kind", syntax: lead! };
  throw new Error(`the grammar form has a piece no rule names: ${text}`);
}

/** The clauses of one form, in the order written, the statement's keyword left out. */
export function readForm(usage: string): SignatureParam[] {
  const [, ...pieces] = splitTop(usage, " ");
  const params: SignatureParam[] = [];
  let clause: string[] = [];
  const flush = (): void => {
    if (clause.length > 0) params.push({ ...clauseOf(clause.join(" ")), required: true });
    clause = [];
  };
  for (const p of pieces) {
    if (p.startsWith("[")) {
      flush();
      params.push({ ...clauseOf(p.slice(1, -1)), required: false });
    } else if (p.startsWith("(") && splitTop(p.slice(1, -1), " | ").length > 1) {
      flush();
      params.push({ name: "placement", syntax: p.slice(1, -1), required: true });
    } else if (WORD.test(p) || p.startsWith("{") || clause.length === 0) {
      flush();
      clause = [p];
    } else clause.push(p);
  }
  flush();
  return params;
}

/** A placement branch without its options: `against wall <id|category>`, `in <roomId>`. */
export function placementHead(branch: string): string {
  return splitTop(branch, " ")
    .filter((p) => !p.startsWith("[") && !(p.startsWith("(") && splitTop(p.slice(1, -1), " | ").length > 1))
    .join(" ");
}

/**
 * The clauses only some placements take, by the words those placements begin with. The parser and the
 * resolver refuse the rest case by case, with no table to read, so this is one, and
 * `test/spec-signatures.test.ts` compiles every optional clause with every placement against it.
 */
const PLACED_ONLY: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  door: { wall: ["at"] },
  window: { wall: ["at"] },
  opening: { wall: ["at"] },
  furniture: { "rotate|facing": ["at", "in"], in: ["at", "against"], seating: ["at"] },
};

/** The statements a clause names by a bare id (`furniture … facing <id>`), beside its own kind. */
const NAMED_BY_ID: Readonly<Record<string, readonly string[]>> = { furniture: ["room", "door", "window", "opening"] };

/** What limits a clause of `topic`, from the tables that say. */
function limitsOf(topic: string, clause: string, placements: readonly string[]): Partial<SignatureParam> {
  const only = PLACED_ONLY[topic]?.[clause];
  const placed = only ? { placements: placements.filter((p) => only.includes(p.split(" ")[0]!)) } : {};
  // A two-word clause is filed under its first word.
  const doorClause = clause === "clear" ? "clear opening" : clause;
  if (topic === "door" && Object.hasOwn(DOOR_KIND_CLAUSES.hinged, doorClause)) {
    const kinds = DOOR_KINDS.filter((k) => DOOR_KIND_CLAUSES[k][doorClause as DoorClauseName]);
    if (clause === "slide") return { kinds, value_kinds: { both: DOOR_SLIDE_BOTH_KINDS } };
    // A wall between two rooms has floor on both faces, so no inward or outward (`E_SWING_SIDE`).
    const outer = placements.filter((p) => !p.startsWith("between "));
    if (clause === "swing")
      return { kinds, value_placements: Object.fromEntries(DOOR_SWING_BUILDING.map((v) => [v, outer])) };
    return { kinds };
  }
  if (topic === "door" && (REVEAL_CLAUSE_WORDS as readonly string[]).includes(clause))
    return { kinds: DOOR_KINDS.filter(takesFrame) };
  // `hinged` is what no kind word means (`DOOR_KINDS`); a window's kind is not assumed.
  if (topic === "door" && clause === "kind") return { default: DOOR_KINDS[0] };
  if (topic === "window" && clause === "hinge") return { kinds: WINDOW_KINDS.filter((k) => WINDOW_KIND_HINGED[k]) };
  if (topic === "furniture" && clause === "size") return { needed_code: "E_FURN_SIZE" };
  return placed;
}

/** `rail …` with its values: side names, or on a polygon's ring the edges' numbers. */
function railRows(topic: string, rail: SignatureParam, placements: readonly string[]): SignatureParam[] {
  const sides = { ...rail, syntax: `${RAIL_EDGES.join("|")} …` };
  if (topic !== "void") return [sides];
  const at = (word: string): string[] => placements.filter((p) => p.startsWith(`${word} `));
  const whole = RAIL_EDGES.filter((e) => !(RAIL_SIDES as readonly string[]).includes(e));
  return [
    { ...sides, placements: at("at") },
    { ...rail, syntax: `${whole.join("|")}|<n> …`, placements: at("polygon") },
  ];
}

/** Each {@link SIGNATURE_TOPICS} statement's signature, from the grammar lines and the code map. */
export function buildSignatures(
  lines: Readonly<Record<string, string>>,
  codeTopics: Readonly<Record<string, readonly string[]>>,
  raisedOn: Readonly<Record<string, ReadonlySet<string>>> = codesByStatement(SIGNATURE_TOPICS),
): Record<string, SpecSignature> {
  const parts = (topic: string): { usage: string; note: string } => {
    const line = lines[topic];
    if (line === undefined) throw new Error(`no grammar line for the signature topic "${topic}"`);
    const cut = line.search(/\s{3,}#/);
    return cut < 0 ? { usage: line, note: "" } : { usage: line.slice(0, cut), note: line.slice(cut) };
  };
  /** `<placement as X[, no W]>` replaced with X's placement, less the branches that lead with W. */
  const expand = (usage: string): string =>
    usage.replace(/<placement as (\w+)(?:, no (\w+))?>/, (_, other: string, no: string | undefined) => {
      const placement = readForm(parts(other).usage).find((p) => p.name === "placement");
      if (placement === undefined) throw new Error(`"${other}" has no placement to share`);
      return `(${splitTop(placement.syntax, " | ")
        .filter((b) => no === undefined || !b.startsWith(`${no} `))
        .join(" | ")})`;
    });

  /** The code spans `starts` begins, in the note: the form's own words for a clause it leaves out. */
  const spanOf = (topic: string, note: string, starts: string): string => {
    const span = new RegExp(`\`(${starts} [^\`]+)\``).exec(note)?.[1];
    if (span === undefined) throw new Error(`"${topic}": its notes no longer show \`${starts} …\``);
    return span;
  };
  /** The sentence that says what `<pos>` is, on the line whose placement `topic` shares. */
  const positionFrom = (other: string): string => {
    const m = /<pos>: .*?, required for a door\./.exec(parts(other).note);
    if (m === null) throw new Error(`the ${other} line no longer says what <pos> is`);
    return m[0];
  };

  const out: Record<string, SpecSignature> = {};
  for (const topic of SIGNATURE_TOPICS) {
    const { usage, note } = parts(topic);
    const usages = [expand(usage)];
    const or = /\bOR [A-Z]+: /.exec(note);
    if (or) {
      const rest = note.slice(or.index + or[0].length);
      const end = rest.indexOf(" }");
      if (!rest.startsWith(`${topic} `) || end < 0) throw new Error(`"${topic}": its OR form is not \`${topic} … }\``);
      // The id every form takes, and the landing's own clauses, which the line gives in its notes.
      const id = splitTop(usage, " ").find((p) => p.startsWith("[id="));
      const winders = `[${spanOf(topic, note, "winders")} [${spanOf(topic, note, "turn")}]]`;
      const landing = "landing at … size … ";
      if (id === undefined || !rest.includes(landing)) throw new Error(`"${topic}": cannot complete its OR form`);
      usages.push(
        rest
          .slice(0, end + 2)
          .replace(`${topic} `, `${topic} ${id} `)
          .replace(landing, `${landing}${winders} `),
      );
    }
    const forms = usages.map((u): SignatureForm => {
      const params = readForm(u);
      const placement = params.find((p) => p.name === "placement");
      const placements = placement ? splitTop(placement.syntax, " | ").map(placementHead) : [];
      return {
        usage: u,
        params: params.flatMap((p) =>
          p.name === "rail" ? railRows(topic, p, placements) : [{ ...p, ...limitsOf(topic, p.name, placements) }],
        ),
      };
    });
    const shared = /<placement as (\w+)/.exec(usage)?.[1];

    const named = new Set(usages.flatMap((u) => u.match(/[a-z]+(?=Id>|\.edge>|>| <id)/g) ?? []));
    const refersTo = Object.keys(lines).filter((t) => t !== topic && (named.has(t) || NAMED_BY_ID[topic]?.includes(t)));
    // Each code span of the note that leads with another statement's keyword.
    const spans = new Set([...note.matchAll(/`([a-z_]+)(?=[` ])/g)].map((m) => m[1]!));
    const clauses = new Set(forms.flatMap((f) => f.params.map((p) => p.name)));
    const related = Object.keys(lines).filter(
      (t) => t !== topic && spans.has(t) && !refersTo.includes(t) && !clauses.has(t),
    );
    const codes = Object.keys(ERROR_CATALOG)
      .filter((c) => raisedOn[topic]?.has(c) || new RegExp(`\\b${c}\\b`).test(note))
      .sort();
    const leads = (s: string): boolean => new RegExp(`(^|[\\n{])\\s*${topic} `).test(s);
    // A code the grammar line names teaches the form; then one about this statement alone; then the
    // shortest, since a reader pays for it.
    const pairs = codes
      .map((c) => ERROR_CATALOG[c]!)
      .filter((e) => e.severity === "error" && e.fixed !== undefined && leads(e.example) && leads(e.fixed))
      .map((e) => ({
        code: e.code,
        unnamed: note.includes(e.code) ? 0 : 1,
        shared: codeTopics[e.code]?.length === 1 && codeTopics[e.code]![0] === topic ? 0 : 1,
        size: e.example.length + e.fixed!.length,
      }))
      .sort((a, b) => a.unnamed - b.unnamed || a.shared - b.shared || a.size - b.size || (a.code < b.code ? -1 : 1));
    if (pairs.length === 0) throw new Error(`no catalogued error of "${topic}" has a wrong and a right snippet`);
    out[topic] = {
      forms,
      any_order: (ORDER_FREE_STATEMENTS as readonly string[]).includes(topic),
      refers_to: refersTo,
      ...(shared ? { position: positionFrom(shared) } : {}),
      related,
      codes,
      pair: pairs[0]!.code,
    };
  }
  return out;
}

/** Render `src/spec-signatures.ts`. Pure. */
export function renderSignaturesModule(signatures: Readonly<Record<string, SpecSignature>>): string {
  return `// GENERATED by scripts/gen-llm-spec.ts (\`gen:spec\`) — do not edit by hand.

/**
 * The typed signatures of the statements \`archlang context --for\` covers (card AF18), read off their
 * grammar lines, the kind tables and the error catalogue by \`scripts/spec-signatures.ts\`.
 */
import type { SpecSignature } from "./spec-slice.js";

// biome-ignore format: generated
export const SPEC_SIGNATURES: Readonly<Record<string, SpecSignature>> = ${JSON.stringify(signatures, null, 2)};
`;
}
