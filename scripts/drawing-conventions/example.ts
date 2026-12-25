/** Run from the checkout with tsx. One drawing is measured once and read by each office in turn. */
import { readFileSync } from "node:fs";
import { compile } from "../../src/index.js";
import { sha256 } from "../dxf-receiver/receiver.js";
import { isDirectRun } from "../direct-run.js";
import { alderFinch, type Convention, interpret, kestrelYard, type Reading } from "./conventions.js";
import { type Damage, type Facts, measure } from "./sheet.js";

export const source = readFileSync(new URL("../../examples/sheet-notes.arch", import.meta.url), "utf8").replaceAll(
  "\r\n",
  "\n",
);

/** What the sender says it sent. The receiver hashes the bytes it holds before it reads them. */
export interface Order {
  sourceSha256: string;
  svgSha256: string;
}

export function sheetNotes() {
  const { svg, diagnostics } = compile(source);
  if (!svg) throw new Error(JSON.stringify(diagnostics));
  const order: Order = { sourceSha256: sha256(source), svgSha256: sha256(svg) };
  return { svg, order };
}

export type Receipt =
  | { result: "different drawing"; expected: string; received: string }
  | { result: "file damaged"; damage: Damage }
  | { result: "read"; facts: Facts; readings: Reading[] };

/**
 * A convention is applied only to the bytes the order names, and only after they parse whole.
 * Each office gets its own reading of the same facts. With no convention the facts are still returned.
 */
export function receive(svg: string, order: Order, conventions: readonly Convention[]): Receipt {
  const received = sha256(svg);
  if (received !== order.svgSha256) return { result: "different drawing", expected: order.svgSha256, received };
  const facts = measure(svg);
  if ("damaged" in facts) return { result: "file damaged", damage: facts };
  return { result: "read", facts, readings: conventions.map((c) => interpret(facts, c)) };
}

if (isDirectRun(import.meta.url)) {
  const [, , file] = process.argv;
  const { svg, order } = sheetNotes();
  const receipt = receive(file ? readFileSync(file, "utf8") : svg, order, [alderFinch, kestrelYard]);
  console.log(JSON.stringify(receipt, null, 2));
  if (receipt.result !== "read") process.exitCode = 1;
}
