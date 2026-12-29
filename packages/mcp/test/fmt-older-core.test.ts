/** The core between the first checked formatter and the line-ending option. */
import { expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { call, connect } from "./helpers.js";

const legacy = vi.hoisted(() =>
  vi.fn((source: string) => ({ formatted: source.replaceAll("\r\n", "\n"), parsed: true, diagnostics: [] })),
);

vi.mock("@chanmeng666/archlang", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@chanmeng666/archlang")>()),
  formatChecked: legacy,
}));

it("passes the option but accepts the LF result of a one-argument formatter", async () => {
  const client = await connect();
  try {
    const source = 'plan "P" {\r\n  units mm\r\n}\r\n';
    const formatted = 'plan "P" {\n  units mm\n}\n';
    const report = await call(client, "fmt", { source });
    expect(legacy.mock.calls).toEqual([[source, { preserveLineEndings: true }]]);
    expect(report).toEqual({
      ok: true,
      parsed: true,
      changed: true,
      formatted,
      source_hash: sha256(source),
      output_hash: sha256(formatted),
    });
  } finally {
    await client.close();
  }
});
