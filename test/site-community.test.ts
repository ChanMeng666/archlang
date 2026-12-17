/**
 * `site-shared/community.json` is the single source of the package list (card RM9.205, RM-D288): every
 * official package and every community project built on ArchLang. This pins that the README, the
 * docs site's /extend page, `llms.txt` and the served `docs-site/public/community.json` are exactly
 * what `gen:doors` writes from it, that every community entry carries its author, tier and the
 * independence marking, and that the official list names every published workspace package.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyBlock,
  END,
  loadCommunity,
  renderBlock,
  SERVED,
  SOURCE,
  START,
  servedJson,
  SURFACES,
} from "../scripts/community-list.js";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const c = loadCommunity();

describe("community.json", () => {
  it("lists every published workspace package as official", () => {
    const names = c.official.map((e) => e.name);
    for (const dir of ["packages/archlang-3d", "packages/mcp", "packages/web-component", "packages/font-cjk"]) {
      const pkg = JSON.parse(read(`${dir}/package.json`)) as { name: string; private?: boolean };
      if (pkg.private !== true) expect(names, dir).toContain(pkg.name);
    }
    expect(names).toContain(JSON.parse(read("package.json")).name);
  });

  it("gives every community entry an author, a tier, a licence and a source link", () => {
    expect(c.community.length).toBeGreaterThan(0);
    for (const e of c.community) {
      expect(e.author, e.name).toMatch(/\S/);
      expect(["package", "tool"], e.name).toContain(e.tier);
      // A `package` meets the npm conditions of the criteria; a tool is on a public repository.
      if (e.tier === "package") expect(e.on, e.name).toBe("npm");
      expect(e.licence, e.name).toMatch(/\S/);
      expect(e.source, e.name).toMatch(/^https:\/\/github\.com\//);
    }
    expect(c.communityNote).toMatch(/have not reviewed/);
    expect(c.communityNote).toMatch(/not an endorsement/);
    expect(c.communityNote).toMatch(/compliance check/);
  });

  it("keeps versions out (npm and tags carry them)", () => {
    expect(read(SOURCE)).not.toMatch(/"version"|\b\d+\.\d+\.\d+\b/);
  });
});

describe("the generated surfaces", () => {
  for (const s of SURFACES) {
    it(`${s.file} holds exactly the rendered block`, () => {
      const text = read(s.file);
      expect(applyBlock(text, renderBlock(c, s.style), s.anchor)).toBe(text);
      const block = text.slice(text.indexOf(START), text.indexOf(END));
      for (const e of [...c.official, ...c.community]) expect(block, e.name).toContain(e.name);
      for (const e of c.community) expect(block, e.name).toContain(e.author);
      expect(block).toContain("have not reviewed");
    });
  }

  it("serves the source as data, without its comment", () => {
    expect(read(SERVED)).toBe(servedJson(read(SOURCE)));
    expect(read(SERVED)).not.toContain("$comment");
  });

  it("refuses a second block and unpaired markers", () => {
    const block = renderBlock(c, "llms");
    expect(() => applyBlock(`${block}\n${block}`, block, "## X")).toThrow(/more than one/);
    expect(() => applyBlock(`${START}\n`, block, "## X")).toThrow(/unpaired/);
    expect(applyBlock("a\n## X\n", block, "## X")).toBe(`a\n${block}\n\n## X\n`);
  });
});
