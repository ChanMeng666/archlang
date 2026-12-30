/**
 * The Claude Code plugin is a slim, self-contained folder, `plugins/archlang/`: the plugin directory
 * rejects any plugin folder holding a file over 5 MiB, and the repo root carries an 11 MB font. Its
 * `skills/` are GENERATED copies (`npm run gen:plugin`) of the repo's `skills/*` (the umbrella skill
 * `skills/archlang` and the task skills) — the sources `npx skills add` reads — so the byte-equality
 * here is the drift gate's twin. `.claude-plugin/plugin.json` is the Claude manifest, hand-written except for two derived fields
 * `gen:plugin` stamps and `check:drift` gates: `version` (the core's) and the hosted MCP server. The
 * portable and OpenAI manifests (`gen:agent-manifests`) sit beside it, version-free. Anthropic's
 * directory accepts a local MCP server, and any file that is not Markdown, text, JSON, YAML or an
 * image, only from a Verified organization, so the folder starts no local server and holds only those
 * types; the Cursor plugin (its rule, its local server) is its own folder, `plugins/archlang-cursor/`.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { scanPluginDir } from "../scripts/check-no-npx-in-plugin.mjs";
import { BUNDLED_ROOT_FILES, HOSTED_MCP_URL } from "../scripts/gen-agent-manifests.js";

const read = (p: string) => JSON.parse(readFileSync(resolve(p), "utf8"));
const PLUGIN = "plugins/archlang";
const MAX_FILE = 5 * 1024 * 1024;
const ICON = ".claude-plugin/icon.png";
// the Claude manifest and icon, plus the version-free files `gen:agent-manifests` generates here
// (`assets/icon.png` is its byte copy of the icon, for the OpenAI listing)
const CLAUDE_PLUGIN_FILES = new Set([
  ".claude-plugin/plugin.json",
  ICON,
  "plugin.json",
  "mcp.json",
  "assets/icon.png",
  // hand-written: what the plugin runs and sends, and the hosted server it declares
  "README.md",
  ...BUNDLED_ROOT_FILES.map((f) => f.dest),
]);
/** The file types Anthropic's directory accepts from an unverified publisher. */
const ALLOWED_TYPE = /\.(?:md|txt|json|ya?ml|png|jpe?g|gif|webp|ico)$/i;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const BANNED_SERVER_TEXT = [/archlang-mcp/, /\bmcp add\b/i, /\.mcp\.json/];

/** Wordings that add an MCP server the plugin does not declare; JSON may declare only the hosted one. */
function serverTextViolations(file: string, text: string): string[] {
  const out = BANNED_SERVER_TEXT.filter((re) => re.test(text)).map((re) => String(re));
  if (/\.json$/i.test(file)) {
    const servers = (JSON.parse(text) as { mcpServers?: Record<string, { url?: string }> }).mcpServers ?? {};
    for (const srv of Object.values(servers)) if (srv.url !== HOSTED_MCP_URL) out.push(`server ${srv.url}`);
  } else if (/mcpServers/.test(text)) out.push("mcpServers");
  return out;
}

describe("plugin folder", () => {
  const plugin = read(`${PLUGIN}/.claude-plugin/plugin.json`);
  const market = read(".claude-plugin/marketplace.json");
  const umbrellaName = /^name:\s*(\S+)/m.exec(readFileSync(resolve("skills/archlang/SKILL.md"), "utf8"))?.[1];

  it("is the only plugin manifest, named after the umbrella skill", () => {
    expect(existsSync(resolve(".claude-plugin/plugin.json"))).toBe(false);
    expect(umbrellaName).toBe("archlang");
    expect(plugin.name).toBe(umbrellaName);
    // the default skills/<name>/SKILL.md scan finds all five; a `skills` key would only add to it
    expect(plugin).not.toHaveProperty("skills");
  });

  it("ships the umbrella skill and every task skill, byte-identical to its source", () => {
    // One source directory, copied whole: the umbrella skill sits beside the task skills.
    const skills = readdirSync(resolve("skills")).sort();
    expect(skills).toContain("archlang");
    expect(skills.length).toBeGreaterThan(1);
    expect(readdirSync(resolve(PLUGIN, "skills")).sort()).toEqual(skills);
    for (const d of skills) {
      expect(readFileSync(resolve(PLUGIN, "skills", d, "SKILL.md"), "utf8"), d).toBe(
        readFileSync(resolve("skills", d, "SKILL.md"), "utf8"),
      );
    }
  });

  it("holds only the manifest and the skills, none over 5 MiB, and stays small", () => {
    const root = resolve(PLUGIN);
    const files = walk(root);
    const rel = files.map((f) => f.slice(root.length + 1).replace(/\\/g, "/")).sort();
    const stray = rel.filter((f) => !CLAUDE_PLUGIN_FILES.has(f) && !/^skills\/[^/]+\/SKILL\.md$/.test(f));
    expect(stray).toEqual([]);
    for (const f of rel) {
      expect(f, f).toMatch(ALLOWED_TYPE);
      // nothing that reads as a script
      expect(readFileSync(join(root, f)).subarray(0, 2).toString("latin1"), f).not.toBe("#!");
    }
    let total = 0;
    for (const f of files) {
      const size = statSync(f).size;
      expect(size, f).toBeLessThan(MAX_FILE);
      total += size;
    }
    expect(total).toBeLessThan(384 * 1024);
    // package-manager / attributes files above the plugin folder count toward the same limit
    for (const f of ["package-lock.json", ".gitattributes"]) {
      expect(statSync(resolve(f)).size, f).toBeLessThan(MAX_FILE);
    }
  });

  it("declares the hosted MCP server over HTTP, and no local one anywhere in the folder", () => {
    expect(plugin.mcpServers).toEqual({ archlang: { type: "http", url: HOSTED_MCP_URL } });
    expect(new URL(HOSTED_MCP_URL).protocol).toBe("https:");
    // no sign-in: a header would carry a credential
    expect(plugin.mcpServers.archlang).not.toHaveProperty("headers");
    // no file in the folder starts a program: the directory refuses a local server from an unverified publisher
    for (const f of walk(resolve(PLUGIN)).filter((x) => x.endsWith(".json"))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/"command"\s*:|"stdio"/);
    }
  });

  it("discloses in its README that the MCP server is the hosted one, and never tells the user to add another", () => {
    const readme = readFileSync(resolve(PLUGIN, "README.md"), "utf8");
    expect(readme).toContain(HOSTED_MCP_URL);
    // the hand-written manifest description names the same host
    expect(plugin.description).toContain(new URL(HOSTED_MCP_URL).host);
    expect(readme).toContain("https://archlang.uk/privacy");
    expect(readme).toContain("npm i -g @chanmeng666/archlang");
    // the directory refuses text that adds a server the plugin does not declare
    for (const f of walk(resolve(PLUGIN)).filter((x) => /\.(?:md|txt|json)$/i.test(x))) {
      expect(serverTextViolations(f, readFileSync(f, "utf8")), f).toEqual([]);
    }
  });

  it("the server-text guard flags each banned wording", () => {
    const bad = (t: string, f = "x.md") => serverTextViolations(f, t).length;
    expect(bad("npm i -g @chanmeng666/archlang-mcp")).toBe(1);
    expect(bad("run claude mcp add archlang -- foo")).toBe(1);
    expect(bad("put it in your .mcp.json")).toBe(1);
    expect(bad('{"mcpServers": {}}', "x.md")).toBe(1);
    expect(bad('{"mcpServers": {"a": {"url": "https://example.com/mcp"}}}', "x.json")).toBe(1);
    expect(bad(`{"mcpServers": {"a": {"url": "${HOSTED_MCP_URL}"}}}`, "x.json")).toBe(0);
    expect(bad("The hosted server is declared by the plugin. Use `/plugin marketplace add`.")).toBe(0);
  });

  it("carries the core version (the plugin's skills ship with the core)", () => {
    expect(plugin.version).toBe(read("package.json").version);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("has a square PNG icon, 512-2048 px, under 2 MB", () => {
    const buf = readFileSync(resolve(PLUGIN, ICON));
    expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(buf.subarray(12, 16).toString("latin1")).toBe("IHDR");
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    expect(w).toBe(h);
    expect(w).toBeGreaterThanOrEqual(512);
    expect(w).toBeLessThanOrEqual(2048);
    expect(buf.length).toBeLessThan(2 * 1024 * 1024);
  });

  it("is what marketplace.json installs, by its manifest name", () => {
    expect(market.owner.name).toBeTruthy();
    expect(market.plugins).toHaveLength(1);
    expect(market.plugins[0].name).toBe(plugin.name);
    expect(market.plugins[0].source).toBe(`./${PLUGIN}`);
    expect(market.plugins[0]).not.toHaveProperty("version");
  });

  it("is not shipped in the npm package (the plugin installs from git, not npm)", () => {
    expect(read("package.json").files).not.toContain("plugins");
  });
});

describe("check-no-npx-in-plugin", () => {
  const tempDirs: string[] = [];

  function makeTempPlugin(files: Record<string, string | Buffer>): string {
    const dir = mkdtempSync(join(tmpdir(), "archlang-npx-scan-"));
    tempDirs.push(dir);
    for (const [relPath, content] of Object.entries(files)) {
      const full = join(dir, relPath);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, content);
    }
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it("scans dot-directories such as .claude-plugin", () => {
    const dir = makeTempPlugin({
      ".claude-plugin/plugin.json": '{"note": "run npx -y foo"}\n',
      ".hidden/nested/guide.md": "Use uvx some-tool\r\nto run it.\r\n",
    });

    const results = scanPluginDir(dir) as Array<{ file: string; findings: Array<{ line: number; text: string }> }>;
    expect(results).toEqual([
      {
        file: join(dir, ".claude-plugin/plugin.json"),
        findings: [{ line: 1, text: '{"note": "run npx -y foo"}' }],
      },
      {
        file: join(dir, ".hidden/nested/guide.md"),
        findings: [{ line: 1, text: "Use uvx some-tool" }],
      },
    ]);
  });

  it("skips node_modules and .git directories", () => {
    const dir = makeTempPlugin({
      "node_modules/pkg/index.md": "npx ignored\n",
      ".git/config.txt": "uvx ignored\n",
      "README.md": "Safe installed archlang command.\n",
    });

    expect(scanPluginDir(dir)).toEqual([]);
  });

  it("skips binary assets and files outside the text extension allow-list", () => {
    const dir = makeTempPlugin({
      ".claude-plugin/icon.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, ...Buffer.from("npx -y bad")]),
      "assets/logo.webp": Buffer.from("uvx bad\x00data"),
      "assets/payload.bin": Buffer.from("npx bad\x00binary"),
      "skills/sample/SKILL.md": "Call npx here\n",
    });

    expect(scanPluginDir(dir)).toEqual([
      {
        file: join(dir, "skills/sample/SKILL.md"),
        findings: [{ line: 1, text: "Call npx here" }],
      },
    ]);
  });

  it("scans every allow-listed text extension", () => {
    const dir = makeTempPlugin({
      "a.md": "npx one\n",
      "b.txt": "uvx two\n",
      "c.json": '{"cmd": "NPX three"}\n',
      "d.yaml": "hint: UVX four\n",
      "e.yml": "hint: npx five\n",
    });

    const results = scanPluginDir(dir) as Array<{ file: string; findings: Array<{ line: number; text: string }> }>;
    expect(results.map((r) => r.file).sort()).toEqual([
      join(dir, "a.md"),
      join(dir, "b.txt"),
      join(dir, "c.json"),
      join(dir, "d.yaml"),
      join(dir, "e.yml"),
    ]);
  });

  it("reports no findings in the real plugins/archlang folder and exits cleanly via CLI", () => {
    expect(scanPluginDir(resolve("plugins/archlang"))).toEqual([]);
    const out = execFileSync(process.execPath, [resolve("scripts/check-no-npx-in-plugin.mjs")], {
      encoding: "utf8",
    });
    expect(out.trim()).toBe("check-no-npx-in-plugin: OK");
  }, 30_000);
});
