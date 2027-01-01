/** The names an error quotes back to the caller end on a whole letter (card RM9.900). */
import { afterAll, expect, it } from "vitest";
import { CUT_GLYPHS, cutRows } from "../../../test/tables/cut-glyphs.js";
import { ECHO_NAME_MAX } from "../src/tools.js";
import { call, CLEAN, connect } from "./helpers.js";

const client = await connect();
afterAll(() => client.close());

const ROWS = CUT_GLYPHS.map(([name, glyph]) => [name, cutRows(glyph, ECHO_NAME_MAX, (s) => s.split(""))] as const);

it.each(ROWS)("quotes %s whole in a refused lint profile and room name", async (_, rows) => {
  expect(rows.length).toBeGreaterThan(2);
  for (const { text, kept } of rows) {
    const profile = await call(client, "lint", { source: CLEAN, profile: text });
    expect(profile.error).toContain(`unknown lint profile "${kept}…" `);
    const room = await call(client, "describe", { source: CLEAN, room: text });
    expect(room.error).toContain(`no room "${kept}…" `);
  }
});

it.each(ROWS)("names an ignored argument with %s whole", async (_, rows) => {
  const extra = Object.fromEntries(rows.map(({ text }) => [text, "unused"]));
  const out = await call(client, "validate", { source: CLEAN, ...extra });
  expect(out.ignored_arguments).toEqual(rows.map(({ kept }) => `${kept}…`));
});

it("quotes a name that fits whole, and cuts Latin and Chinese names where it did", async () => {
  const quoted = async (profile: string) =>
    /"(.*)"/s.exec((await call(client, "lint", { source: CLEAN, profile })).error.split(" (available")[0])![1];
  for (const letter of ["x", "é", "厅"]) {
    const most = letter.repeat(ECHO_NAME_MAX);
    expect(await quoted(most)).toBe(most);
    expect(await quoted(most + letter)).toBe(`${most}…`);
  }
  for (const [, glyph] of CUT_GLYPHS) {
    const fits = "x".repeat(ECHO_NAME_MAX - glyph.length) + glyph;
    expect(await quoted(fits)).toBe(fits);
  }
});
