/**
 * `jsonBytesOver` (`src/json-bytes.ts`) counts a value's compact JSON without building it, and the
 * `ast` tool refuses a tree over `AST_RESPONSE_CAP_BYTES` on that count. Pinned here: the count is
 * exact (the verdict flips between the true length and one byte less, over hand-made edge values and
 * every example's syntax tree), it stops about `cap` bytes in, and the tool never serializes an
 * over-cap tree while an under-cap tree comes back byte for byte as `JSON.stringify` writes it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { astToJson, parse } from "@chanmeng666/archlang";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonBytesOver } from "../src/json-bytes.js";
import { AST_RESPONSE_CAP_BYTES } from "../src/tools.js";
import { call, connect } from "./helpers.js";

const EXAMPLES = resolve(dirname(fileURLToPath(import.meta.url)), "../../../examples");

/** The verdict flips exactly at the serialized length: not over it, over one byte less. */
function expectExact(value: unknown, label: string) {
  const text = JSON.stringify(value);
  const bytes = text === undefined ? 0 : Buffer.byteLength(text);
  expect(jsonBytesOver(value, bytes), label).toBe(false);
  if (bytes > 0) expect(jsonBytesOver(value, bytes - 1), label).toBe(true);
}

describe("jsonBytesOver", () => {
  it("counts exactly what JSON.stringify writes, edge values included", () => {
    const sparse: unknown[] = [1];
    sparse[3] = 2;
    const values: Record<string, unknown> = {
      empty: {},
      emptyList: [],
      nulls: [null, undefined, () => 1, Symbol("s")],
      omitted: { a: undefined, b: () => 1, c: Symbol("s"), d: 1, [Symbol("k")]: 2 },
      onlyOmitted: { a: undefined },
      sparse,
      numbers: [0, -0, 1.5, -2e-7, 1e21, 123456789.125, NaN, Infinity, -Infinity],
      booleans: [true, false],
      escapes: '"\\\b\f\n\r\t\u0000\u001f\u007f/',
      utf8: "aé€😀",
      loneSurrogates: ["\ud800", "x\udc00y", "\ud800\ud800", "\udbff"],
      keys: { é: 1, "\n": 2, '"': 3, "😀": 4 },
      toJSON: { at: new Date(0), own: { toJSON: (k: string) => `key=${k}` }, gone: { toJSON: () => undefined } },
      toJSONInList: [{ toJSON: () => undefined }, { toJSON: (k: string) => k }],
      boxed: [new Number(3), new String("é"), new Boolean(false)],
      map: { m: new Map([["a", 1]]), s: new Set([1]) },
      nested: { a: [{ b: [[], {}, [1, { c: "d" }]] }] },
    };
    for (const [label, value] of Object.entries(values)) expectExact(value, label);
    expect(jsonBytesOver(undefined, 0)).toBe(false);
    expectExact("top", "top-level string");
  });

  it("counts a value nested far deeper than the call stack", () => {
    const depth = 200_000;
    let list: unknown = 1;
    let object: unknown = 1;
    for (let i = 0; i < depth; i++) {
      list = [list];
      object = { a: object };
    }
    expect([jsonBytesOver(list, 2 * depth + 1), jsonBytesOver(list, 2 * depth)]).toEqual([false, true]);
    expect([jsonBytesOver(object, 6 * depth + 1), jsonBytesOver(object, 6 * depth)]).toEqual([false, true]);
  });

  it("counts every example's syntax tree exactly", () => {
    const files = readdirSync(EXAMPLES).filter((f) => f.endsWith(".arch"));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const { plan } = parse(readFileSync(join(EXAMPLES, f), "utf8"));
      expect(plan, f).toBeDefined();
      expectExact(astToJson(plan as Parameters<typeof astToJson>[0]), f);
    }
  });

  it("stops about cap bytes in, reading no further", () => {
    let reads = 0;
    // Each item writes `{"a":1}` (7 bytes) and a comma; the brackets and commas (100,001 bytes) are
    // charged first, so the whole array is 800,001 bytes.
    const items = Array.from({ length: 100_000 }, () => ({
      get a() {
        reads++;
        return 1;
      },
    }));
    expect(Buffer.byteLength(JSON.stringify(items))).toBe(800_001);
    reads = 0;
    expect(jsonBytesOver(items, 800_001)).toBe(false);
    expect(reads).toBe(100_000);
    reads = 0;
    expect(jsonBytesOver(items, 1000)).toBe(true);
    expect(reads).toBe(0);
    // 500,000 bytes leave room for (500,000 - 100,001) / 7 = 57,142 items: the walk reads one more.
    reads = 0;
    expect(jsonBytesOver(items, 500_000)).toBe(true);
    expect(reads).toBe(57_143);
  });
});

describe("the ast tool's response cap", () => {
  afterEach(() => vi.restoreAllMocks());

  it("refuses an over-cap tree by name without ever serializing it", async () => {
    const client = await connect();
    // About 420 KB of source whose tree is several MiB: past the cap, without a slow parse.
    const source = "let b = [1,2,3,4,5,6,7,8,9]\n".repeat(15_000);
    const { plan } = parse(source);
    const treeBytes = Buffer.byteLength(JSON.stringify(astToJson(plan as Parameters<typeof astToJson>[0])));
    expect(treeBytes).toBeGreaterThan(AST_RESPONSE_CAP_BYTES);
    let longest = 0;
    const stringify = JSON.stringify;
    vi.spyOn(JSON, "stringify").mockImplementation(((...args: Parameters<typeof stringify>) => {
      const text = stringify(...args);
      longest = Math.max(longest, text?.length ?? 0);
      return text;
    }) as typeof JSON.stringify);
    const over = await call(client, "ast", { source });
    vi.restoreAllMocks();
    expect(over).toMatchObject({ ok: false, error_kind: "source" });
    expect(over.error).toBe(
      `the syntax tree is over the ${AST_RESPONSE_CAP_BYTES}-byte limit on an ast result: split the plan`,
    );
    expect(over.ast).toBeUndefined();
    // Nothing the size of the tree was ever built.
    expect(longest).toBeLessThan(AST_RESPONSE_CAP_BYTES);
  }, 60000);

  it("returns an under-cap tree byte for byte as JSON.stringify writes it", async () => {
    const client = await connect();
    for (const f of ["studio.arch", "imports.arch", "parametric.arch"]) {
      const source = readFileSync(join(EXAMPLES, f), "utf8");
      const { plan } = parse(source);
      const tree = JSON.stringify(astToJson(plan as Parameters<typeof astToJson>[0]));
      const r = await client.callTool({ name: "ast", arguments: { source } });
      const text = (r.content as Array<{ text: string }>)[0]!.text;
      expect(text.startsWith('{"ok":true,'), f).toBe(true);
      expect(text, f).toContain(`"ast":${tree},`);
    }
  }, 60000);
});
