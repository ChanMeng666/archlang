/**
 * One public byline, "ArchLang by Chan Meng" with archlang.uk, and one visible sentence on each of the
 * README and the docs site saying that other projects of the name are not related (RM9.970, RM9.971).
 * The words live in `site-shared/identity.json`; each surface is read here as a reader gets it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const json = (path: string) => JSON.parse(read(path));
const { text, url } = json("site-shared/identity.json").byline as { text: string; url: string };
const LINK = `[${text}](${url})`;

describe("the public byline", () => {
  it("is the one the card set", () => {
    expect([text, url]).toEqual(["ArchLang by Chan Meng", "https://archlang.uk"]);
  });

  it.each(["README.md", "packages/mcp/README.md", "docs/related-work.md"])("%s links it once", (file) => {
    expect(read(file).split(LINK)).toHaveLength(2);
  });

  it.each([
    ["docs-site/.vitepress/theme/TitleBlockFooter.vue", url],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the generator's own source text
    ["playground/scripts/gen-static.mjs", "${DOCS}"],
  ])("the footer in %s names and links it", (file, href) => {
    const name = /<p class="tblock__name"><a href="([^"]+)">(.*?)<\/a><\/p>/.exec(read(file));
    expect(name?.[1]).toBe(href);
    expect(name?.[2]).toBe(text.replace("Arch", "<b>Arch</b>"));
  });

  it("the example pages' DOCS is the byline's address", () => {
    expect(read("playground/scripts/gen-static.mjs")).toContain(`const DOCS = "${url}";`);
  });

  it.each([
    "package.json",
    "packages/mcp/package.json",
    "gemini-extension.json",
    "packages/archlang-3d/package.json",
    "packages/font-cjk/package.json",
    "packages/markdown/package.json",
    "packages/web-component/package.json",
    "editors/vscode/package.json",
  ])("the description in %s ends with it", (file) => {
    const { description } = json(file) as { description: string };
    expect(description.endsWith(`. ${text} (${url}).`), description).toBe(true);
    // A listing may cut a long description, and the byline is at the end.
    expect(description.length).toBeLessThanOrEqual(255);
  });

  it("the MCP registry entry carries it as its title and links the site", () => {
    const server = json("packages/mcp/server.json");
    expect(server.title).toBe(text);
    expect(server.websiteUrl).toBe(url);
  });

  // `.claude-plugin/marketplace.json` is left out: the Claude plugin's manifests are frozen for now.
  // Add the byline there, and its description here, when the freeze ends.
  it("the Cursor marketplace file and manifest open with it", () => {
    const cursor = json(".cursor-plugin/marketplace.json");
    for (const d of [
      cursor.metadata.description,
      cursor.plugins[0].description,
      json("plugins/archlang-cursor/.cursor-plugin/plugin.json").description,
    ])
      expect(d.startsWith(`${text} (${url}): `), d).toBe(true);
  });
});

describe("the sentence on other projects of the name", () => {
  const SENTENCE = `${LINK} is not related to \`archlang.dev\`, \`archlang.org\` or other projects named ArchLang`;

  it.each(["README.md", "docs/related-work.md"])("%s says it once and links none of them", (file) => {
    const page = read(file);
    const paragraphs = page.split("\n\n").filter((p) => p.includes(SENTENCE));
    expect(paragraphs).toHaveLength(1);
    // Every mention is in code marks: VitePress turns a bare `archlang.org` into a link.
    for (const host of ["archlang.dev", "archlang.org"])
      expect(page.split(host).length, `${file}: ${host}`).toBe(page.split(`\`${host}\``).length);
    expect(page).not.toMatch(/archlang\.(?:dev|org)\)|\/\/archlang\.(?:dev|org)/);
  });

  it("stands below the README's last section heading, not on its first screen", () => {
    const readme = read("README.md");
    expect(readme.indexOf(SENTENCE)).toBeGreaterThan(readme.lastIndexOf("\n## "));
  });
});
