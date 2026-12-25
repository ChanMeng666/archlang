/** The canonical text `plan_json_hash` is taken of (`src/canonical-json.ts`, card RM9.163). */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical-json.js";

/** The same JSON value with every object's keys in the opposite order. */
const reversed = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(reversed)
    : v !== null && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .reverse()
            .map(([k, x]) => [k, reversed(x)]),
        )
      : v;

describe("canonicalJson", () => {
  it("writes RFC 8785's own example: keys by UTF-16 code unit, numbers and strings as JSON.stringify has them", () => {
    // RFC 8785 §3.2.2 (numbers, string, literals) and the key order of §3.2.3.
    const sample = JSON.parse(
      '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/","literals":[null,true,false]}',
    );
    expect(canonicalJson(sample)).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
    const keys = { "\u20ac": 1, "\r": 2, "\ufb33": 3, "1": 4, "\ud83d\ude00": 5, "\u0080": 6, "\u00f6": 7 };
    expect([...canonicalJson(keys).matchAll(/:(\d)/g)].map((m) => Number(m[1]))).toEqual([2, 4, 6, 7, 1, 5, 3]);
  });

  it("is one text whatever order the keys came in, and parses back to the same value", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const value = JSON.parse(JSON.stringify(v)) as unknown;
        const text = canonicalJson(value);
        expect(canonicalJson(reversed(value))).toBe(text);
        expect(JSON.stringify(JSON.parse(text))).toBe(JSON.stringify(JSON.parse(canonicalJson(reversed(value)))));
        expect(JSON.parse(text)).toEqual(value);
      }),
    );
  });

  it("keeps array order, empty containers and an own `__proto__` key, and drops an undefined member", () => {
    expect(canonicalJson([3, [], {}, "a", 1])).toBe('[3,[],{},"a",1]');
    expect(canonicalJson(JSON.parse('{"b":1,"__proto__":{"a":2}}'))).toBe('{"__proto__":{"a":2},"b":1}');
    expect(canonicalJson({ b: undefined, a: [undefined] })).toBe('{"a":[null]}');
  });

  it("does not overflow the stack on a deeply nested value", () => {
    const depth = 50_000;
    let v: unknown = 0;
    for (let i = 0; i < depth; i++) v = [v];
    expect(canonicalJson(v)).toBe(`${"[".repeat(depth)}0${"]".repeat(depth)}`);
  });
});
