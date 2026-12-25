/**
 * Which call a `compile` result belongs to, and whether the viewer may offer that call's input.
 *
 * MCP Apps sends the call's arguments (`ui/notifications/tool-input`) and its result
 * (`ui/notifications/tool-result`) as two notifications that carry no call id, so the viewer pairs
 * them itself. The input it keeps is the LATEST complete one (an "operation"); a new input, a
 * cancellation or a new call id replaces or drops it, and nothing of the previous operation stays
 * reachable. A result pairs with that operation only when the result proves it:
 *
 *  - A `source` input: the result's `source_hash` must equal SHA-256 of the input's UTF-8 bytes,
 *    lowercase hex. The tool appends that field to every result of a call that passed `source`
 *    (`withHashFields`, `packages/mcp/src/tools.ts`), from the INPUT `source` as given, before any
 *    clipboard or newline conversion: a BOM and CRLF are hashed as sent. No hash, no pairing; no
 *    SHA-256 in the page, no pairing either.
 *  - A `plan_json` input (card RM9.163): the same, by the result's `plan_json_hash`. An object has no
 *    bytes of its own and a host may reorder its keys, so both sides hash one canonical text of it
 *    (`canonical-json.ts`, one file for both). That text is what the viewer keeps, shows and copies.
 *    Order alone is no proof: with two calls in one view, the first result to arrive may be the
 *    earlier call's.
 *  - A result that names a `level` or a `format` must name the call's own (the `level` argument
 *    and `format`, default "svg"). One source drawn at two storeys has one hash, so the hash alone
 *    cannot say which storey a result shows. A successful result echoes `level` exactly when the
 *    call passed one (`compile`'s handler), so an absent `level` is checked too.
 *  - One call, one result: once a result has paired with an operation, a later one does not.
 *    `overlay`, `accessible` and `strict` are not echoed, so an earlier call with the same source,
 *    storey and format but another overlay would pair too; arriving late, it is not this call's.
 *
 * A result is confirmed here and nowhere else. The hash identifies bytes and grants nothing. It leaves
 * the page only with a choice the person made (`choice.ts`): in the note to the host, in the request
 * they copy, and in the tab's own record; its first 8 characters also name a saved `.arch` file
 * (`download.ts`). The text the viewer offers is always the input's own (never anything read
 * back from the drawing).
 */

import { canonicalJson } from "../../../mcp/src/canonical-json.js";

/** A complete call input, as the viewer keeps it. */
export interface CallInput {
  /** `source` exactly as sent, or `plan_json`'s canonical text. */
  text: string;
  /** The call passed `plan_json`: `text` is JSON, not a source to lint, save as `.arch` or edit from. */
  planJson?: true;
  /** The `level` argument, when the call passed one. */
  level?: number;
  /** The `format` argument, "svg" when absent. */
  format: string;
  /** The overlays asked for (`overlay`, `overlays`), when any; the result does not echo them. */
  overlays?: string[];
}

/** Why a result did not pair with the current operation. */
export type Unpaired =
  | "no-input" // no complete input is current (none arrived, or it was cleared)
  | "two-inputs" // the call passed both `source` and `plan_json`: the tool refuses it; an older one drew the JSON and hashed the source
  | "no-hash" // a result without the hash of this kind of input
  | "wrong-hash" // a hash that is not this input's
  | "other-input" // a `source` call's result never carries `plan_json_hash`: this one drew a Plan JSON
  | "no-digest" // this page cannot compute SHA-256
  | "wrong-level"
  | "wrong-format"
  | "answered"; // the operation already has its result

/** An input the viewer keeps but can never confirm a result for. */
export type Unconfirmable = "two-inputs";

export type Pairing = { ok: true; input: CallInput } | { ok: false; why: Unpaired };

/** The fields of a result payload that pairing reads. */
export interface ResultFields {
  ok?: unknown;
  format?: unknown;
  level?: unknown;
  source_hash?: unknown;
  plan_json_hash?: unknown;
}

/** SHA-256 of some bytes; Web Crypto's `subtle.digest("SHA-256", …)` in a browser. */
export type Digest = (bytes: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;

/** The tool draws overlays in this order, whatever order they were listed in. */
export const OVERLAY_ORDER: readonly string[] = ["circulation", "headroom", "woflv"];

/**
 * The `source` or `plan_json` call input in `args`; "two-inputs" when it passed both (the tool refuses the call; one from before
 * RM9.548 drew `plan_json` while `source_hash` hashed `source`, so neither text is provably the drawing's), undefined when it passed neither.
 */
export function readInput(args: Record<string, unknown> | undefined): CallInput | Unconfirmable | undefined {
  if (!args) return undefined;
  const pj = args.plan_json;
  if (pj !== undefined && typeof args.source === "string") return "two-inputs";
  const json = pj !== null && typeof pj === "object" && !Array.isArray(pj);
  const text = typeof args.source === "string" ? args.source : json ? canonicalJson(pj) : undefined;
  if (text !== undefined) {
    const format = typeof args.format === "string" ? args.format : "svg";
    const level = typeof args.level === "number" && Number.isInteger(args.level) ? { level: args.level } : {};
    const asked = Array.isArray(args.overlays) ? args.overlays : [args.overlay];
    const overlays = OVERLAY_ORDER.filter((o) => asked.includes(o));
    return {
      text,
      ...(json ? { planJson: true as const } : {}),
      format,
      ...level,
      ...(overlays.length > 0 ? { overlays } : {}),
    };
  }
  return undefined;
}

/** Lowercase hex SHA-256 of `text`'s UTF-8 bytes, as the tool writes `source_hash`; undefined without a digest. */
export async function sha256Hex(text: string, digest: Digest | undefined): Promise<string | undefined> {
  if (!digest) return undefined;
  try {
    const bytes = new Uint8Array(await digest(new TextEncoder().encode(text)));
    let hex = "";
    for (const b of bytes) hex += b.toString(16).padStart(2, "0");
    return hex;
  } catch {
    return undefined;
  }
}

/** Whether `result` is the result of `input`; `hash` is the input's SHA-256 (undefined when it could not be computed). */
export function pairWith(input: CallInput | undefined, hash: string | undefined, result: ResultFields): Pairing {
  if (!input) return { ok: false, why: "no-input" };
  // A server from before RM9.548 drew the JSON of a call with both inputs and hashed both, so its `source_hash` can match a
  // source that is not the one drawn.
  if (!input.planJson && result.plan_json_hash !== undefined) return { ok: false, why: "other-input" };
  const claimed = input.planJson ? result.plan_json_hash : result.source_hash;
  if (typeof claimed !== "string") return { ok: false, why: "no-hash" };
  if (hash === undefined) return { ok: false, why: "no-digest" };
  if (claimed !== hash) return { ok: false, why: "wrong-hash" };
  if (typeof result.format === "string" && result.format !== input.format) return { ok: false, why: "wrong-format" };
  // A refused `level` comes back with `levels` and no `level`, so only a present one is compared on a failure.
  if (result.ok === true ? result.level !== input.level : result.level !== undefined && result.level !== input.level)
    return { ok: false, why: "wrong-level" };
  return { ok: true, input };
}

/** The viewer's one current operation: the latest complete input, its hash, and whether it has its result. */
export interface Session {
  /** A complete input: it becomes the current operation, replacing any other. */
  input(args: Record<string, unknown> | undefined): void;
  /** Drop the current operation (partial input of a new call, a cancellation, a new call id). */
  clear(): void;
  /**
   * Check a result against the current operation. `current` is false when the operation changed
   * while the hash was being computed: the result then belongs to nothing the viewer still holds.
   * The first result that pairs marks the operation answered; every later one is "answered".
   * `planJson` says the operation is a Plan JSON call's, for the words of a refusal.
   */
  pair(result: ResultFields): Promise<Pairing & { current: boolean; planJson: boolean }>;
  /** Whether `input` is the current operation's. */
  isCurrent(input: CallInput): boolean;
}

export function createSession(digest: Digest | undefined): Session {
  let op: { input: CallInput; hash: Promise<string | undefined>; answered: boolean } | undefined;
  /** The latest complete input could never be confirmed (cleared like an operation). */
  let unconfirmable: Unconfirmable | undefined;
  return {
    input(args) {
      const input = readInput(args);
      unconfirmable = typeof input === "string" ? input : undefined;
      op =
        input && typeof input !== "string"
          ? { input, hash: sha256Hex(input.text, digest), answered: false }
          : undefined;
    },
    clear() {
      op = undefined;
      unconfirmable = undefined;
    },
    async pair(result) {
      const at = op;
      if (!at) return { ok: false, why: unconfirmable ?? "no-input", current: true, planJson: false };
      const planJson = at.input.planJson === true;
      const hash = await at.hash;
      const pairing = pairWith(at.input, hash, result);
      if (op !== at) return { ...pairing, current: false, planJson };
      if (!pairing.ok) return { ...pairing, current: true, planJson };
      if (at.answered) return { ok: false, why: "answered", current: true, planJson };
      at.answered = true;
      return { ...pairing, current: true, planJson };
    },
    isCurrent(input) {
      return op?.input === input;
    },
  };
}
