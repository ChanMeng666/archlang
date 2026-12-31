// Card SR4c (finding M1): the page knows a showcase plan by its fingerprint, before its source chunk
// has loaded. The fingerprints gen-static writes (example-rows.mjs `showcaseDigests`, Node's crypto)
// must be what the page computes for the same text (source-digest.js, Web Crypto), whatever its line
// ends, and must name every showcase row, First Room and the first row among them, and nothing else.
// The default (card RM9.875: knob-flat) is a top-level example, known by its text, so it has none.
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exampleFile, readExampleRows, SHOWCASE_DIR, showcaseDigests } from "../scripts/example-rows.mjs";
import { LARGE_EXAMPLES } from "../src/large-examples.js";
import { builtInNameFor, sourceDigest } from "../src/source-digest.js";

// Node 18 has no global Web Crypto (`globalThis.crypto`); the page always does. As in share-worker.test.ts.
(globalThis as { crypto?: unknown }).crypto ??= webcrypto;

const rows = readExampleRows(".") as { name: string }[];
const digests = showcaseDigests(".", rows) as Record<string, string>;
const showcase = rows.filter((r) => (exampleFile(".", r.name) as string).startsWith(`${SHOWCASE_DIR}/`));

describe("built-in plan fingerprints", () => {
  it("cover every showcase row, the first row and First Room among them, and no top-level example", () => {
    expect(Object.keys(digests).sort()).toEqual(showcase.map((r) => r.name).sort());
    expect(digests).toHaveProperty(rows[0]!.name);
    expect(digests).toHaveProperty("first-room");
    expect(digests).not.toHaveProperty("laneway-house");
    expect(digests).not.toHaveProperty("knob-flat");
  });

  it("are what the page computes for each plan's text, with LF or CRLF line ends", async () => {
    for (const { name } of showcase) {
      const src = readFileSync(exampleFile(".", name) as string, "utf8");
      for (const text of [src.replace(/\r\n?/g, "\n"), src.replace(/\r?\n/g, "\r\n")]) {
        const digest = await sourceDigest(text);
        expect(digest, name).toBe(digests[name]);
        expect(builtInNameFor(digest, digests), name).toBe(name);
      }
    }
  });

  it("also identifies all deferred top-level plans without loading their modules", async () => {
    const names = Object.keys(LARGE_EXAMPLES);
    const builtIns = showcaseDigests(".", rows, names);
    expect(Object.keys(builtIns).sort()).toEqual([...Object.keys(digests), ...names].sort());
    for (const name of names) {
      const src = readFileSync(`examples/${name}.arch`, "utf8").replace(/\r?\n/g, "\r\n");
      expect(builtInNameFor(await sourceDigest(src), builtIns)).toBe(name);
      expect(builtInNameFor(await sourceDigest(src + "# edit"), builtIns)).toBeUndefined();
    }
  });

  it("know no edited plan, and nothing without a table", async () => {
    const src = readFileSync(exampleFile(".", "first-room") as string, "utf8");
    expect(builtInNameFor(await sourceDigest(`${src}\n# edited\n`), digests)).toBeUndefined();
    expect(builtInNameFor(await sourceDigest(src), undefined)).toBeUndefined();
  });
});
