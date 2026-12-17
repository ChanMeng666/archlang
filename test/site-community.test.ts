/**
 * `site-shared/community.json` is the single source of the package list (card RM9.205, RM-D288): every
 * official package and every community project built on ArchLang. This pins that the README, the
 * docs site's /extend page, `llms.txt` and the served `docs-site/public/community.json` are exactly
 * what `gen:doors` writes from it, that every community entry carries its author, tier and the
 * independence marking, and that the official list names every published workspace package.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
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
import { loadDoors } from "../scripts/gen-doors.js";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const c = loadCommunity();
const doors = loadDoors();

describe("community.json", () => {
  /** Every public workspace package, from the root `workspaces` globs (`dir/*` one level deep). */
  const workspaces = (JSON.parse(read("package.json")) as { workspaces: string[] }).workspaces.flatMap((w) =>
    w.endsWith("/*")
      ? readdirSync(w.slice(0, -2), { withFileTypes: true })
          .filter((d) => d.isDirectory() && existsSync(`${w.slice(0, -2)}/${d.name}/package.json`))
          .map((d) => `${w.slice(0, -2)}/${d.name}`)
      : [w],
  );
  const pkg = (dir: string) =>
    JSON.parse(read(`${dir}/package.json`)) as {
      name: string;
      private?: boolean;
      license?: string;
      publisher?: string;
    };

  it("lists the core and every published workspace package as official, with its licence", () => {
    const byName = new Map(c.official.map((e) => [e.name, e]));
    for (const dir of [".", ...workspaces]) {
      const p = pkg(dir);
      if (p.private === true) continue;
      expect(byName.get(p.name)?.licence, `${dir} (${p.name})`).toBe(p.license);
    }
    expect(workspaces).toContain("packages/mcp");
  });

  it("takes the VS Code and MCP doors from doors.json, not retyped", () => {
    const vscode = c.official.find((e) => e.page === doors.doors.vscode.marketplace);
    expect(vscode?.licence).toBe(pkg("editors/vscode").license);
    expect(vscode?.use).toContain(doors.doors.vscode.marketplace);
    expect(vscode?.use).toContain(doors.doors.vscode.openVsx);
    expect(c.official.find((e) => e.name === "@chanmeng666/archlang-mcp")?.use).toBe(doors.doors.agent.claudeCodeLocal);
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
      expect(block).toContain("have not reviewed");
      // Every community entry is marked on its own line or row, not only by the section's note.
      for (const e of c.community) {
        const line = block.split("\n").find((l) => l.includes(`[${e.name}](`));
        expect(line, e.name).toContain(e.author);
        expect(line, e.name).toMatch(/independent/);
      }
    });
  }

  it("serves the source as data, without its comment", () => {
    expect(read(SERVED)).toBe(servedJson(read(SOURCE)));
    const served = JSON.parse(read(SERVED)) as { community: { marking?: string }[]; $comment?: string };
    expect(served.$comment).toBeUndefined();
    for (const e of served.community) expect(e.marking).toBe(c.entryNote);
    expect(c.entryNote).toMatch(/have not reviewed it/);
    expect(c.entryNote).toMatch(/not a compliance check/);
  });

  it("refuses a second block and unpaired markers", () => {
    const block = renderBlock(c, "llms");
    expect(() => applyBlock(`${block}\n${block}`, block, "## X")).toThrow(/more than one/);
    expect(() => applyBlock(`${START}\n`, block, "## X")).toThrow(/unpaired/);
    expect(applyBlock("a\n## X\n", block, "## X")).toBe(`a\n${block}\n\n## X\n`);
  });
});
