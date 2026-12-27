/** RM9.561: Problems belong to an open document, whenever its check ends. */

import { describe, expect, it } from "vitest";
import { problems } from "../src/problems.js";

type Publication = Parameters<Parameters<typeof problems>[2]>[0];
type Diagnostic = Publication["diagnostics"][number];

const A = "file:///a.arch";
const doc = (text: string) => ({ uri: A, version: 1, getText: () => text });

/** A list whose check is still loading until `loaded` is called. */
function pending() {
  const open = new Map<string, ReturnType<typeof doc>>();
  const sent: Publication[] = [];
  let loaded = (): void => {};
  const check = new Promise<(text: string) => Diagnostic[]>((resolve) => {
    loaded = () => resolve((text) => [{ message: text } as Diagnostic]);
  });
  const list = problems(
    open,
    () => check,
    (p) => sent.push(p),
  );
  return { open, sent, list, loaded: () => loaded() };
}

it("publishes the version of the text read after the checker loads", async () => {
  const { open, sent, list, loaded } = pending();
  const current = doc("first");
  open.set(A, current);
  const late = list.publish(current);
  current.version = 7;
  current.getText = () => "edited";
  loaded();
  await late;
  expect(sent).toEqual([{ uri: A, version: 7, diagnostics: [{ message: "edited" }] }]);
});

describe("the problems of a closed document", () => {
  it("a check that ends after the close sends nothing", async () => {
    const { open, sent, list, loaded } = pending();
    const first = doc("first");
    open.set(A, first);
    const late = list.publish(first);
    open.delete(A);
    list.clear(first);
    loaded();
    await late;
    expect(sent).toEqual([{ uri: A, version: 1, diagnostics: [] }]);
  });

  it("nor does it answer for the document opened again", async () => {
    const { open, sent, list, loaded } = pending();
    const [first, second] = [doc("first"), doc("second")];
    open.set(A, first);
    const late = list.publish(first);
    list.clear(first);
    open.set(A, second);
    const again = list.publish(second);
    loaded();
    await Promise.all([late, again]);
    expect(sent).toEqual([
      { uri: A, version: 1, diagnostics: [] },
      { uri: A, version: 1, diagnostics: [{ message: "second" }] },
    ]);
  });
});
