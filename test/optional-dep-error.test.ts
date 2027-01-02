/**
 * What PDF and PNG export say when their package does not load (RM9.1068): install it only where Node says it is not
 * there. A page or a Worker has it installed and cannot load it, so there the message says that the export needs Node.
 */
import { expect, it, vi } from "vitest";

const fail = vi.hoisted(() => ({ with: undefined as unknown }));
vi.mock("../src/optional-import.js", async (actual) => ({
  ...(await actual<typeof import("../src/optional-import.js")>()),
  importPdfkit: () => Promise.reject(fail.with),
  importResvg: () => Promise.reject(fail.with),
}));
const { compile, isOptionalDepError, renderPng, toPdf } = await import("../src/index.js");

const scene = compile('plan "A" { room at (0,0) size 3000x3000 }').scene!;
const EXPORTS = [
  ["PDF", "pdfkit", () => toPdf(scene)],
  ["PNG", "@resvg/resvg-js", () => renderPng(scene)],
] as const;
const message = async (run: () => Promise<unknown>): Promise<Error> => {
  const e = await run().then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(Error);
  return e as Error;
};

it("asks for an install where Node finds no such package, in the words it always had", async () => {
  for (const [format, name, run] of EXPORTS) {
    // Node's own error for a package that is not there.
    fail.with = Object.assign(new Error(`Cannot find package '${name}' imported from /app/x.js`), {
      code: "ERR_MODULE_NOT_FOUND",
    });
    const e = await message(run);
    expect(e.message).toBe(`${format} export needs the optional dependency '${name}'. Install it: npm install ${name}`);
    expect(isOptionalDepError(e)).toBe(true);
  }
});

it("gives the loader's words and where the export runs, where the package is installed and does not load", async () => {
  for (const [format, name, run] of EXPORTS)
    for (const cause of [
      new TypeError(`Failed to resolve module specifier '${name}'`), // a browser
      new Error(`No such module "${name}".`), // a Worker
      Object.assign(new Error("Cannot find module './build/x.node'"), { code: "MODULE_NOT_FOUND" }), // a broken install
      "x".repeat(5000),
      undefined,
    ]) {
      fail.with = cause;
      const e = await message(run);
      expect(e.message).toContain(`${format} export could not load its optional dependency '${name}' here (`);
      expect(e.message).toContain(
        "runs in Node.js, not in a web page or a Worker. Under Node.js, the installed package is",
      );
      expect(e.message).not.toMatch(/install it|npm /i);
      expect(e.message.length).toBeLessThan(600);
      expect(isOptionalDepError(e)).toBe(true);
    }
});
