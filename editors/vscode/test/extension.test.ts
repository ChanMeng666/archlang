/** AF19: the server only sees the inline completion capability if the client opts in before start. */
import { expect, it, vi } from "vitest";
import type { ExtensionContext } from "vscode";
import { activate } from "../src/extension.js";

const calls = vi.hoisted(() => [] as string[]);
// Activation also loads the Markdown preview's compiler. No preview runs in this client wiring test.
vi.mock("@chanmeng666/archlang", () => ({ compile: vi.fn() }));
vi.mock("vscode", () => ({
  workspace: {
    textDocuments: [{ languageId: "arch" }],
    onDidOpenTextDocument: vi.fn(),
    getConfiguration: () => ({ get: () => true }),
  },
}));
vi.mock("vscode-languageclient/node", () => ({
  TransportKind: { ipc: 1 },
  LanguageClient: class {
    registerProposedFeatures() {
      calls.push("register");
    }
    start() {
      calls.push("start");
    }
  },
}));

it("registers the 9.x inline completion feature before the language client initializes", async () => {
  await activate({ asAbsolutePath: (s: string) => s, subscriptions: [] } as unknown as ExtensionContext);
  expect(calls).toEqual(["register", "start"]);
});
