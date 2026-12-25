/**
 * One text for one JSON value, whatever order its keys arrived in: RFC 8785 (JSON Canonicalization
 * Scheme) for the values JSON.parse makes. No whitespace, keys sorted by UTF-16 code unit, strings and
 * numbers as `JSON.stringify` writes them.
 *
 * `compile` hashes a `plan_json` argument through it (`plan_json_hash`), because an object has no bytes
 * of its own: a host may parse a call's arguments and send them on with the keys in another order. The
 * hosted viewer writes the same text from the arguments the host gave it, checks its hash, and copies
 * that text, so the SHA-256 of what was copied is the hash in the result.
 *
 * No dependency and no Node API: the viewer's browser bundle imports this file. Iterative, so a deeply
 * nested argument cannot overflow the stack here. One visit per value; each object sorts its own keys.
 */
export function canonicalJson(value: unknown): string {
  let out = "";
  /** What is still to write, last first: a finished piece of text, or a value. */
  const todo: Array<{ text: string } | { value: unknown }> = [{ value }];
  for (let next = todo.pop(); next; next = todo.pop()) {
    if ("text" in next) {
      out += next.text;
      continue;
    }
    const v = next.value;
    if (Array.isArray(v)) {
      out += "[";
      todo.push({ text: "]" });
      for (let i = v.length - 1; i >= 0; i--) {
        todo.push({ value: v[i] });
        if (i > 0) todo.push({ text: "," });
      }
    } else if (v !== null && typeof v === "object") {
      const o = v as Record<string, unknown>;
      // A key set to undefined is absent in JSON, as `JSON.stringify` has it.
      const keys = Object.keys(o)
        .filter((k) => o[k] !== undefined)
        .sort();
      out += "{";
      todo.push({ text: "}" });
      for (let i = keys.length - 1; i >= 0; i--) {
        const k = keys[i]!;
        todo.push({ value: o[k] }, { text: `${i > 0 ? "," : ""}${JSON.stringify(k)}:` });
      }
    } else {
      out += JSON.stringify(v) ?? "null";
    }
  }
  return out;
}
