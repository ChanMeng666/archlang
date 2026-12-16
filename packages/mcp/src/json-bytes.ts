/**
 * The size of a value's compact JSON, counted without building it: {@link jsonBytesOver} walks the
 * value the way `JSON.stringify` (no replacer, no indent) writes it and adds up the UTF-8 bytes it
 * would write, stopping as soon as the count passes the cap. A tree far over the cap therefore costs
 * about `cap` bytes of walking and no string at all, where serializing it first costs its whole size
 * (and past V8's longest string, a throw).
 *
 * The count is exact for every value `JSON.stringify` accepts (`toJSON`, boxed primitives, omitted
 * members and `null`-written array slots included), so the verdict is the one a serialize-then-measure
 * check gives. Pure and dependency-free: the hosted Worker runs it too.
 */

/** `true` iff `JSON.stringify(value)` would be more than `cap` UTF-8 bytes; stops at the first byte past. */
export function jsonBytesOver(value: unknown, cap: number): boolean {
  let bytes = 0;
  // Each step returns true once the count is past the cap, so the walk unwinds at once.
  const add = (n: number) => {
    bytes += n;
    return bytes > cap;
  };
  // `v` is already what `JSON.stringify` writes at its slot (see `prepare`), and is written.
  const walk = (v: unknown): boolean => {
    if (v === null) return add(4);
    switch (typeof v) {
      case "string":
        return add(stringBytes(v));
      case "number":
        return add(Number.isFinite(v) ? String(v).length : 4);
      case "boolean":
        return add(v ? 4 : 5);
      case "object":
        break;
      default:
        return false; // a bigint: `JSON.stringify` throws on it, and so does the response later
    }
    if (Array.isArray(v)) {
      if (add(v.length > 0 ? v.length + 1 : 2)) return true; // brackets and commas
      for (let i = 0; i < v.length; i++) {
        const item = prepare(String(i), v[i]);
        if (omitted(item) ? add(4) : walk(item)) return true; // an omitted slot is written `null`
      }
      return false;
    }
    if (add(2)) return true; // braces
    let members = 0;
    for (const key of Object.keys(v)) {
      const member = prepare(key, (v as Record<string, unknown>)[key]);
      if (omitted(member)) continue;
      if (add(stringBytes(key) + (members++ > 0 ? 2 : 1))) return true; // key, colon, comma
      if (walk(member)) return true;
    }
    return false;
  };
  const top = prepare("", value);
  return omitted(top) ? false : walk(top);
}

/** The value `JSON.stringify` writes for `raw` under `key`: after `toJSON`, a boxed primitive unwrapped. */
function prepare(key: string, raw: unknown): unknown {
  let v = raw;
  if ((typeof v === "object" && v !== null) || typeof v === "bigint") {
    const toJSON = (v as { toJSON?: unknown }).toJSON;
    if (typeof toJSON === "function") v = toJSON.call(v, key);
  }
  if (typeof v !== "object" || v === null) return v;
  if (v instanceof Number) return Number(v);
  if (v instanceof String) return String(v);
  if (v instanceof Boolean) return v.valueOf();
  return v;
}

/** Whether `JSON.stringify` leaves a prepared value out (an object member) or writes `null` (an array slot). */
function omitted(v: unknown): boolean {
  return v === undefined || typeof v === "function" || typeof v === "symbol";
}

/** UTF-8 bytes of `JSON.stringify(s)`: the quotes, each escape, a lone surrogate as `\uXXXX`. */
function stringBytes(s: string): number {
  let n = 2;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22 || c === 0x5c || c === 0x08 || c === 0x0c || c === 0x0a || c === 0x0d || c === 0x09) n += 2;
    else if (c < 0x20) n += 6;
    else if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i++;
      } else n += 6;
    } else if (c >= 0xdc00 && c <= 0xdfff) n += 6;
    else n += 3;
  }
  return n;
}
