import * as core from "@chanmeng666/archlang";
import { expect, it } from "vitest";
import { TextEdit } from "vscode-languageserver-protocol";
import { TextDocument } from "vscode-languageserver-textdocument";
import { createHandlers } from "../src/handlers.js";
import { completionCases } from "./completion-cases.js";

const handlers = createHandlers(core);
const cases = completionCases([...core.ROOM_EDGES, ...core.COMPASS_DIRECTIONS]);

it.each(cases)(
  "applies the VS Code $kind edit for $label at offset $offset (case %#)",
  ({ doc, pos, label, expected }) => {
    const text = TextDocument.create("file:///edges.arch", "arch", 1, doc);
    const edit = handlers.completion(text, text.positionAt(pos)).find((item) => item.label === label)?.textEdit;
    if (!TextEdit.is(edit)) throw new Error(`Expected a VS Code text edit for ${label}`);
    expect(TextDocument.applyEdits(text, [edit])).toBe(expected);
  },
);
