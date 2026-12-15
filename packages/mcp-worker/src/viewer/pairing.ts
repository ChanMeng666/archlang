/**
 * Which call a `compile` result belongs to, and whether the viewer may offer that call's input.
 *
 * MCP Apps (2026-01-26) sends the call's arguments (`ui/notifications/tool-input`) and its result
 * (`ui/notifications/tool-result`) as two notifications that carry no call id, so the viewer pairs
 * them itself. The input it keeps is the LATEST complete one (an "operation"); a new input, a
 * cancellation or a new call id replaces or drops it, and nothing of the previous operation stays
 * reachable. A result pairs with that operation only when the result proves it:
 *
 *  - `source` input: the result's `source_hash` must equal SHA-256 of the input's UTF-8 bytes,
 *    lowercase hex. The tool appends that field to every result of a call that passed `source`
 *    (`withHashFields`, `packages/mcp/src/tools.ts`), from the INPUT `source` as given, before any
 *    clipboard or newline conversion: a BOM and CRLF are hashed as sent. No hash, no pairing.
 *  - `plan_json` input: the tool hashes only `source`, so a Plan JSON call's result carries no
 *    `source_hash` (a result that does carry one is another call's). Its only evidence is order:
 *    the first result after the input pairs, a second one does not. Two Plan JSON calls whose
 *    results arrive swapped in one view cannot be told apart; that is the limit of a hashless
 *    input, stated here rather than guessed with a timer.
 *  - Either input: a result that names a `level` or a `format` must name the call's own (the
 *    `level` argument and `format`, default "svg"). One source drawn at two storeys has one hash,
 *    so the hash alone cannot say which storey a result shows. A successful result echoes `level`
 *    exactly when the call passed one (`compile`'s handler), so an absent `level` is checked too.
 *    `overlay`, `accessible` and `strict` are not echoed, so a result cannot be checked for them.
 *
 * The hash is compared here and nowhere else: it identifies bytes, it grants nothing, and it is
 * never sent anywhere. The text the viewer offers is always the input's own (never anything read
 * back from the drawing).
 */

export type InputKind = "arch" | "plan-json";

/** A complete call input, as the viewer keeps it. */
export interface CallInput {
  kind: InputKind;
  /** `source` exactly as sent; for Plan JSON, the object as JSON (two-space indent). */
  text: string;
  /** The `level` argument, when the call passed one. */
  level?: number;
  /** The `format` argument, "svg" when absent. */
  format: string;
}

/** Why a result did not pair with the current operation. */
export type Unpaired =
  | "no-input" // no complete input is current (none arrived, or it was cleared)
  | "two-inputs" // the call passed both `source` and `plan_json`: the tool draws the JSON and hashes the source
  | "no-hash" // a `source` call's result without `source_hash`
  | "wrong-hash" // a `source_hash` that is not this input's (or any hash on a Plan JSON call)
  | "no-digest" // this page cannot compute SHA-256 (no Web Crypto)
  | "wrong-level"
  | "wrong-format"
  | "repeat"; // a second result for one Plan JSON input

export type Pairing = { ok: true; input: CallInput } | { ok: false; why: Unpaired };

/** The fields of a result payload that pairing reads. */
export interface ResultFields {
  ok?: unknown;
  format?: unknown;
  level?: unknown;
  source_hash?: unknown;
}

/** SHA-256 of some bytes; Web Crypto's `subtle.digest("SHA-256", …)` in a browser. */
export type Digest = (bytes: Uint8Array<ArrayBuffer>) => Promise<ArrayBuffer>;

/**
 * The call input in `args`; undefined when it has neither a string `source` nor a `plan_json`
 * object, and "two-inputs" when it has both. The tool then draws `plan_json` (`resolveSource`
 * reads it first) while `source_hash` hashes `source`, so neither text is provably the drawing's.
 */
export function readInput(args: Record<string, unknown> | undefined): CallInput | "two-inputs" | undefined {
  if (!args) return undefined;
  const format = typeof args.format === "string" ? args.format : "svg";
  const level = typeof args.level === "number" && Number.isInteger(args.level) ? { level: args.level } : {};
  const pj = args.plan_json;
  if (pj !== undefined && typeof args.source === "string") return "two-inputs";
  if (typeof args.source === "string") return { kind: "arch", text: args.source, format, ...level };
  if (pj !== null && typeof pj === "object" && !Array.isArray(pj))
    return { kind: "plan-json", text: JSON.stringify(pj, null, 2), format, ...level };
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

/**
 * Whether `result` is the result of `input`. `hash` is the input's SHA-256 (undefined when it could
 * not be computed); `earlier` counts the results already checked against this input.
 */
export function pairWith(
  input: CallInput | undefined,
  hash: string | undefined,
  earlier: number,
  result: ResultFields,
): Pairing {
  if (!input) return { ok: false, why: "no-input" };
  if (input.kind === "arch") {
    if (typeof result.source_hash !== "string") return { ok: false, why: "no-hash" };
    if (hash === undefined) return { ok: false, why: "no-digest" };
    if (result.source_hash !== hash) return { ok: false, why: "wrong-hash" };
  } else {
    if (result.source_hash !== undefined) return { ok: false, why: "wrong-hash" };
    if (earlier > 0) return { ok: false, why: "repeat" };
  }
  if (typeof result.format === "string" && result.format !== input.format) return { ok: false, why: "wrong-format" };
  // A refused `level` comes back with `levels` and no `level`, so only a present one is compared on a failure.
  if (result.ok === true ? result.level !== input.level : result.level !== undefined && result.level !== input.level)
    return { ok: false, why: "wrong-level" };
  return { ok: true, input };
}

/** The viewer's one current operation: the latest complete input, its hash, and how many results it has seen. */
export interface Session {
  /** A complete input: it becomes the current operation, replacing any other. */
  input(args: Record<string, unknown> | undefined): void;
  /** Drop the current operation (partial input of a new call, a cancellation, a new call id). */
  clear(): void;
  /**
   * Check a result against the current operation. `current` is false when the operation changed
   * while the hash was being computed: the result then belongs to nothing the viewer still holds.
   */
  pair(result: ResultFields): Promise<Pairing & { current: boolean }>;
  /** Whether `input` is the current operation's. */
  isCurrent(input: CallInput): boolean;
}

export function createSession(digest: Digest | undefined): Session {
  let op: { input: CallInput; hash: Promise<string | undefined>; results: number } | undefined;
  /** The latest complete input passed both `source` and `plan_json` (cleared like an operation). */
  let twoInputs = false;
  return {
    input(args) {
      const input = readInput(args);
      twoInputs = input === "two-inputs";
      op =
        input && input !== "two-inputs"
          ? {
              input,
              hash: input.kind === "arch" ? sha256Hex(input.text, digest) : Promise.resolve(undefined),
              results: 0,
            }
          : undefined;
    },
    clear() {
      op = undefined;
      twoInputs = false;
    },
    async pair(result) {
      const at = op;
      if (!at)
        return twoInputs
          ? { ok: false, why: "two-inputs", current: true }
          : { ...pairWith(undefined, undefined, 0, result), current: true };
      const earlier = at.results++;
      const hash = await at.hash;
      return { ...pairWith(at.input, hash, earlier, result), current: op === at };
    },
    isCurrent(input) {
      return op?.input === input;
    },
  };
}
