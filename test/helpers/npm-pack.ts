import { readFileSync } from "node:fs";

/**
 * What `npm pack --json` printed, as a list of packages in the order npm printed them. npm 10 and 11
 * print an array; npm 12 prints an object keyed by package name (card RM9.384). The entries are the
 * same, so a test that reads them through here sees one shape, and still counts and names them itself.
 *
 * What npm 10.9.11, 12.0.0 and 12.2.3 really printed is in `test/fixtures/npm-json/` ({@link npmPrinted}).
 */
export function packedList<T>(stdout: string): T[] {
  return Object.values(JSON.parse(stdout) as Record<string, T> | T[]);
}

/**
 * npm's own stdout, byte for byte, from `test/fixtures/npm-json/<name>.txt`: `pack --dry-run --json` of one
 * folder, of two and of a missing one, and `view @chanmeng666/archlang … --json`. `npm-10` is 10.9.11
 * (11.21.3 printed the same where both were compared); `npm-12` is 12.2.3, which 12.0.0 matched except for
 * `versions`: 12.0.0 wraps that array in another, 12.1.0 and 12.2.3 do not.
 */
export function npmPrinted(name: string): string {
  return readFileSync(new URL(`../fixtures/npm-json/${name}.txt`, import.meta.url), "utf8");
}
