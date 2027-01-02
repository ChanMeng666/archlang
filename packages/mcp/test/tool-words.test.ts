/** {@link inToolWords} turns red on a fault in the rewording, which the suites that use it could not see otherwise. */
import { expect, it } from "vitest";
import { ERROR_CATALOG } from "../../../src/index.js";
import { replyText } from "../src/wording.js";
import { inToolWords } from "./tool-words.js";

const REPLY = {
  ok: false,
  count: 2,
  source: "# run `archlang fix`",
  rooms: [{ id: "archlang fix", label: "see `archlang fix`" }],
  diagnostics: [
    { code: "W_X", message: 'Room "see `archlang fix`" has no door.', fix: "Add a door. Or run `archlang fix`." },
    { code: "W_Y", message: "The wall is open.", expectation: { reason: "see `archlang fix`" } },
  ],
};

it("gives the reply in the tool's words", () => {
  const said = inToolWords(REPLY);
  expect(said.diagnostics[0]!.fix).toBe("Add a door. Or run the `fix` tool.");
  expect({ ...said, diagnostics: [] }).toEqual({ ...REPLY, diagnostics: [] });
  expect(said.diagnostics[1]).toEqual(REPLY.diagnostics[1]);
});

it("holds for every entry of the catalogue", () => {
  for (const entry of Object.values(ERROR_CATALOG)) inToolWords(entry);
});

/** A rewording with one fault planted in what it writes. */
const faulty = (from: string, to: string) => (reply: unknown) => {
  const good = replyText(reply);
  expect(good).toContain(from);
  return good.replace(from, to);
};

it.each([
  ["a word of a sentence with no command", "The wall is open.", "The wall is shut."],
  ["a word beside a command", "Add a door. Or", "Add a window. Or"],
  ["a label", '"label":"see `archlang fix`"', '"label":"see the `fix` tool"'],
  ["a label a message quotes", 'Room \\"see `archlang fix`', 'Room \\"see the `fix` tool'],
  ["an id", '"id":"archlang fix"', '"id":"the fix tool"'],
  ["the plan's text", "# run `archlang fix`", "# run the `fix` tool"],
  ["an expectation's reason", '"reason":"see `archlang fix`"', '"reason":"see the `fix` tool"'],
  ["a number", '"count":2', '"count":3'],
  ["a boolean", '"ok":false', '"ok":true'],
  ["a key", '"count"', '"counts"'],
  ["a list's length", '"rooms":[', '"rooms":[{},'],
])("turns red when the rewording changes %s", (_, from, to) => {
  expect(() => inToolWords(REPLY, faulty(from, to))).toThrow();
});
