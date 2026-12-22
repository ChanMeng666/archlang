/**
 * The OpenAI plugin directory ZIP (`npm run build:openai-plugin`). The archive itself is a
 * gitignored build product, so what is pinned here is the builder: the ZIP it would write is
 * opened again and read entry by entry, and must hold exactly the portable layout the directory
 * reads, differing from the generated folder `plugins/archlang/` only on purpose (`plugin.json`
 * gains the version, the skills pin the CLI; `mcp.json` is the hosted server plus OpenAI's sign-in field). The same check
 * (`checkOpenaiZip`) runs on the written file in `build:openai-plugin` and `prove:openai-plugin`;
 * this suite also asserts the contents directly, so the check cannot pass by being lenient.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { zipFiles } from "../packages/mcp/scripts/build-mcpb.js";
import {
  buildOpenaiZip,
  checkOpenaiZip,
  coreVersion,
  openaiPluginFiles,
  pinSkill,
  pluginVersion,
  readZip,
  zipName,
} from "../scripts/build-openai-plugin.js";
import { HOSTED_MCP_URL, MCP_SCHEMA_ID, PORTABLE_MANIFEST } from "../scripts/gen-agent-manifests.js";

const read = (p: string) => readFileSync(resolve(p));
const readJson = (p: string) => JSON.parse(read(p).toString("utf8"));
const version = readJson("package.json").version as string;

describe("OpenAI plugin ZIP", () => {
  const zip = buildOpenaiZip();
  const entries = readZip(zip);

  it("is named for the core version and stamped with it", () => {
    expect(coreVersion()).toBe(version);
    expect(zipName(version)).toBe(`archlang-plugin-${version}.zip`);
  });

  it("holds exactly plugin.json, mcp.json, the icon and the skills, at the archive root", () => {
    const names = [...entries.keys()].sort();
    const skillNames = names.filter((n) => n.startsWith("skills/"));
    expect(names).toEqual(["assets/icon.png", "mcp.json", "plugin.json", ...skillNames].sort());
    expect(skillNames.length).toBeGreaterThan(1);
    for (const n of skillNames) {
      expect(n).toMatch(/^skills\/[a-z0-9-]+\/SKILL\.md$/);
      expect(entries.get(n)!.toString("utf8"), n).toBe(pinSkill(read(n).toString("utf8"), version));
    }
    for (const n of names) {
      expect(n).not.toMatch(/\\|^\.|\/\./);
      expect(n).not.toMatch(/^(\.claude-plugin|\.cursor-plugin|rules)\//);
    }
    expect(entries.get("assets/icon.png")!.equals(read("plugins/archlang/.claude-plugin/icon.png"))).toBe(true);
  });

  it("plugin.json is the generated manifest plus `version`, right after `name`", () => {
    const m = JSON.parse(entries.get("plugin.json")!.toString("utf8"));
    expect(m.version).toBe(version);
    expect(Object.keys(m).slice(0, 4)).toEqual(["$schema", "name", "version", "description"]);
    const { version: _v, ...rest } = m;
    expect(rest).toEqual(readJson(PORTABLE_MANIFEST));
    // the repository's own manifest names no version (agent-manifests.test.ts)
    expect(readJson(PORTABLE_MANIFEST)).not.toHaveProperty("version");
  });

  it("mcp.json is the hosted server, not the repository's local one", () => {
    const mcp = JSON.parse(entries.get("mcp.json")!.toString("utf8"));
    const hosted = { type: "streamable-http", url: HOSTED_MCP_URL };
    // OpenAI refuses to publish a bundle whose server does not say how users sign in
    const extensions = { "com.openai": { auth: { type: "none" } } };
    expect(mcp).toEqual({ $schema: MCP_SCHEMA_ID, mcpServers: { archlang: { ...hosted, extensions } } });
    expect(HOSTED_MCP_URL).toBe("https://mcp.archlang.uk/mcp");
    // the folder's own mcp.json is the same hosted server, without the field the portable schema refuses;
    // the local one is the Cursor plugin's
    expect(readJson("plugins/archlang/mcp.json")).toEqual({ ...mcp, mcpServers: { archlang: hosted } });
    expect(readJson("plugins/archlang-cursor/mcp.json").mcpServers.archlang.type).toBe("stdio");
  });

  it("every skill references the installed CLI or MCP tools, with no npx invocations (directory policy)", () => {
    const skillNames = [...entries.keys()].filter((n) => n.startsWith("skills/"));
    for (const n of skillNames) {
      const skill = entries.get(n)!.toString("utf8");
      // No unpinned CLI references (would be pinned by pinSkill if present, but skills have none)
      expect(skill, n).not.toMatch(/\bnpx -y @chanmeng666\/archlang\b/);
      // Skills mention MCP tools or installed globally (npx removed for Claude/OpenAI plugin directory policies)
      expect(skill, n).toMatch(/MCP tools|installed globally|archlang link/i);
      // Skills match what the builder produces: pinSkill(plugin copy)
      const pluginCopy = read(`plugins/archlang/${n}`).toString("utf8");
      expect(skill, n).toBe(pinSkill(pluginCopy, version));
    }
    // pinSkill is a no-op when there are no unpinned commands to replace
    expect(pinSkill("the ArchLang MCP tools when the CLI is not available", "9.9.9")).toBe(
      "the ArchLang MCP tools when the CLI is not available",
    );
    // pinSkill pins npm install commands when present (proving the pinning is not vacuous)
    expect(pinSkill("npm i -g @chanmeng666/archlang", "1.2.3")).toBe("npm i -g @chanmeng666/archlang@1.2.3");
    expect(pinSkill("npx -y @chanmeng666/archlang-3d view", "1.0.0", "0.5.0")).toBe(
      "npx -y @chanmeng666/archlang-3d@0.5.0 view",
    );
  });

  it("every skill's 3D preview references the playground, with no archlang-3d npx invocations (directory policy)", () => {
    const skillNames = [...entries.keys()].filter((n) => n.startsWith("skills/"));
    const with3d = skillNames.filter((n) =>
      read(n)
        .toString("utf8")
        .match(/3D preview|3D.*playground/i),
    );
    // brief-to-plan and export end with the 3D preview line via playground
    expect(with3d.length).toBeGreaterThan(0);
    for (const n of skillNames) {
      const skill = entries.get(n)!.toString("utf8");
      // No archlang-3d npx commands (removed for Claude/OpenAI plugin directory policies)
      expect(skill, n).not.toMatch(/\bnpx -y @chanmeng666\/archlang-3d\b/);
      // Skills with 3D preview reference the playground
      if (with3d.includes(n)) {
        expect(skill, n).toMatch(/3D.*playground|archlang link.*3D/i);
      }
    }
  });

  it("passes the builder's own check, which fails on a tampered archive", () => {
    expect(() => checkOpenaiZip(entries)).not.toThrow();
    const files = openaiPluginFiles();
    const tamper = (f: (fs: typeof files) => typeof files) => readZip(zipFiles(f(files.map((x) => ({ ...x })))));
    // a stray other-host file
    expect(() =>
      checkOpenaiZip(tamper((fs) => [...fs, { name: "rules/archlang.mdc", data: Buffer.from("x") }])),
    ).toThrow(/entries/);
    // the Cursor plugin's local mcp.json instead of the hosted one
    expect(() =>
      checkOpenaiZip(
        tamper((fs) =>
          fs.map((x) => (x.name === "mcp.json" ? { ...x, data: read("plugins/archlang-cursor/mcp.json") } : x)),
        ),
      ),
    ).toThrow(/hosted server/);
    // the version missing
    expect(() =>
      checkOpenaiZip(
        tamper((fs) => fs.map((x) => (x.name === "plugin.json" ? { ...x, data: read(PORTABLE_MANIFEST) } : x))),
      ),
    ).toThrow(/version/);
    // a skill with unpinned npm install commands (should fail: tamper check requires pinned form)
    const skill = [...entries.keys()].find((n) => n.startsWith("skills/"))!;
    const unpinned = read(skill).toString("utf8"); // repository version without pinning
    // If the repository skill contains "npm i -g @chanmeng666/archlang", it differs from pinned
    if (/\bnpm i -g @chanmeng666\/archlang\b/.test(unpinned)) {
      expect(() =>
        checkOpenaiZip(tamper((fs) => fs.map((x) => (x.name === skill ? { ...x, data: read(skill) } : x)))),
      ).toThrow(/differs from its source/);
    }
    // a skill tampered to contain unpinned commands (should fail: either as differs from source, or as unpinned package)
    const tamperedUnpinned = entries
      .get(skill)!
      .toString("utf8")
      .replace(/@chanmeng666\/archlang@[\d.]+/g, "@chanmeng666/archlang");
    if (tamperedUnpinned !== entries.get(skill)!.toString("utf8")) {
      expect(() =>
        checkOpenaiZip(
          tamper((fs) => fs.map((x) => (x.name === skill ? { ...x, data: Buffer.from(tamperedUnpinned, "utf8") } : x))),
        ),
      ).toThrow(/differs from its source|unpinned package/);
    }
  });

  it("a named plugin version moves the listing", () => {
    expect(pluginVersion([], "1.50.0")).toBe("1.50.0");
    expect(pluginVersion(["--plugin-version=1.50.1"], "1.50.0")).toBe("1.50.1");
    expect(pluginVersion(["--plugin-version=1.51.0"], "1.50.3")).toBe("1.51.0");
    for (const bad of ["1.50.0", "1.49.9", "1.5", "v2.0.0"])
      expect(() => pluginVersion([`--plugin-version=${bad}`], "1.50.0")).toThrow(/plugin-version/);

    const named = readZip(buildOpenaiZip("99.0.0"));
    expect(JSON.parse(named.get("plugin.json")!.toString("utf8")).version).toBe("99.0.0");
    expect(() => checkOpenaiZip(named, "99.0.0")).not.toThrow();
    // Skills match what the builder produces: pinSkill(plugin copy) where pinSkill is now mostly a no-op
    const skill = [...named.keys()].find((n) => n.startsWith("skills/"))!;
    expect(named.get(skill)!.toString("utf8")).toBe(
      pinSkill(read(`plugins/archlang/${skill}`).toString("utf8"), version),
    );
  });

  it("is deterministic", () => {
    expect(buildOpenaiZip().equals(zip)).toBe(true);
  });
});
