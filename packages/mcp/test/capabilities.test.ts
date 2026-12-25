/**
 * The `archlang://capabilities` resource (card RM5.1): generated, never hand-written. Both servers
 * serve the same text.
 *
 * - **Drift.** The committed `packages/mcp/capabilities.md` is exactly what
 *   `scripts/gen-capabilities.ts` renders (refresh with `npm run gen:mcp-capabilities`;
 *   `check:drift` runs it too). That it is served byte-equal on `archlang://capabilities` is
 *   `resources.test.ts`'s pin, and the hosted Worker's is `worker.test.ts`'s.
 * - **Coverage.** Every tool both servers register, every tool only the hosted Worker adds, every
 *   export format, every CLI command and every `*_LIMIT` budget is on the page. Each is read here
 *   from its own source (the stdio server, `createHostedServer`, `buildManifest()`, the error
 *   catalogue, the Worker's limits), not from the generator, so an entry the generator stopped
 *   rendering, or a tool the Worker gains, fails. Every code a fix producer declares
 *   (`FIX_PRODUCERS`, `src/fixable-codes.ts`, card AF8) is on the line of each applicability it
 *   declares, with its row's `when` for that applicability and no CLI mark: the `while` rewrite
 *   (RM9.137) and a `lint` fix (RM9.126) put to the `fix` tool show that it applies both.
 * - **Wording.** No promise of design, layout, furniture, IFC, BIM or 3D (the card's "do not"). One
 *   allowance, by ruling on PR #703: the `repair` tool's own title, "Repair furniture placement",
 *   is a factual title read off the registry, not a promise; only that one derived line may say
 *   "furniture".
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest, ERROR_CATALOG, EXPORT_FORMATS } from "@chanmeng666/archlang";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { MCP_PER_PERIOD, RATE_PERIOD_SECONDS, SOURCE_CAP_BYTES } from "../../mcp-worker/src/limits.js";
import { createHostedServer } from "../../mcp-worker/src/server.js";
import { CAPABILITIES_PATH, renderCapabilities } from "../scripts/gen-capabilities.js";
import { FIX_PRODUCERS } from "../../../src/fixable-codes.js";
import { proveWhileFixes } from "../../../src/while-fix.js";
import { INSTRUCTIONS, RESOURCE_DEFS, type ResourceName, STDIO_SOURCE_CAP_BYTES } from "../src/tools.js";
import { call, codes, connect } from "./helpers.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const committed = (): string => readFileSync(resolve(REPO, CAPABILITIES_PATH), "utf8").replace(/\r\n/g, "\n");

/** `tools/list` of the hosted Worker's server (placeholder assets: only the tool list is read). */
async function hostedTools() {
  const resources = Object.fromEntries(RESOURCE_DEFS.map(([name]) => [name, ""])) as Record<ResourceName, string>;
  const server = createHostedServer("https://example.test", {
    resources,
    viewerHtml: "",
    version: "0.0.0",
    renderVersion: "0",
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "capabilities-test", version: "0.0.0" });
  await client.connect(clientSide);
  return (await client.listTools()).tools;
}

describe("archlang://capabilities", () => {
  it("the committed file is the generator's output", async () => {
    expect(committed()).toBe(await renderCapabilities());
  });

  it("lists every tool both servers register, in registration order, with its title", async () => {
    const { tools } = await (await connect()).listTools();
    const text = committed();
    let at = -1;
    for (const t of tools) {
      const i = text.indexOf(`\n- \`${t.name}\`: ${t.title}\n`);
      expect(i, `no line for tool ${t.name}`).toBeGreaterThan(at);
      at = i;
    }
    expect(text).toContain(`## Tools on both servers (${tools.length})`);
  });

  it("lists every tool only the hosted Worker registers, with its title and description", async () => {
    const shared = new Set((await (await connect()).listTools()).tools.map((t) => t.name));
    const hosted = await hostedTools();
    for (const name of shared)
      expect(
        hosted.map((t) => t.name),
        `the Worker lacks ${name}`,
      ).toContain(name);
    const only = hosted.filter((t) => !shared.has(t.name));
    expect(only.length, "the Worker adds no tool: drop or reword the hosted line").toBeGreaterThan(0);
    const text = committed();
    for (const t of only)
      expect(text, `hosted-only ${t.name}`).toContain(`- \`${t.name}\`: ${t.title}. ${t.description}`);
  });

  it("lists every export format, and every CLI command either as a tool or as a command line", async () => {
    const text = committed();
    for (const f of EXPORT_FORMATS) expect(text, f.id).toMatch(new RegExp(`^- \`${f.id}\`: `, "m"));
    const tools = new Set((await (await connect()).listTools()).tools.map((t) => t.name));
    const manifest = buildManifest("0.0.0");
    for (const c of manifest.commands) {
      if (tools.has(c.name)) continue;
      expect(text, c.name).toContain(`- \`${manifest.invoke} ${c.name}\`: `);
    }
  });

  it("calls `archlang manifest` the CLI's manifest, never this page (card RM5.1b)", () => {
    const line = committed()
      .split("\n")
      .find((l) => l.startsWith("- `archlang manifest`: "));
    expect(line).toContain("the CLI manifest");
    expect(line).not.toMatch(/this (?:document|page)/i);
  });

  it("states every *_LIMIT budget and the hosted caps it names in INSTRUCTIONS", () => {
    const text = committed();
    const budgets = Object.keys(ERROR_CATALOG).filter((c) => /^[EW]_\w+_LIMIT$/.test(c));
    expect(budgets.length).toBeGreaterThan(0);
    for (const c of budgets) expect(text, c).toContain(`- \`${c}\`: ${ERROR_CATALOG[c]!.message}`);
    expect(text).toContain(`over ${SOURCE_CAP_BYTES / 1024} KB with \`E_INPUT_TOO_LARGE\``);
    expect(text).toContain(`more than ${MCP_PER_PERIOD} requests in ${RATE_PERIOD_SECONDS} s gets \`E_RATE_LIMITED\``);
    expect(text).toContain(`The npm server refuses a plan argument over ${STDIO_SOURCE_CAP_BYTES / 1024 / 1024} MiB`);
    const wrangler = JSON.parse(
      readFileSync(resolve(REPO, "packages/mcp-worker/wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""),
    ) as { limits: { cpu_ms: number } };
    expect(text).toContain(`limits a request to about ${wrangler.limits.cpu_ms / 1000} s of CPU time`);
    expect(INSTRUCTIONS).toMatch(/\blimit\b/);
    expect(text).toContain("## Limits");
  });

  it("lists every code a fix producer declares under each applicability it declares, none of them the CLI's alone", () => {
    const text = committed();
    const start = text.indexOf("\n## What `fix` resolves\n");
    expect(start, "no section on what `fix` resolves").toBeGreaterThan(0);
    const section = text.slice(start + 1, text.indexOf("\n## ", start + 1));
    /** The items of the line for `a`: `code` → the item as written (`` `E_X` ``, `` `W_Y` (CLI; when) ``). */
    const items = (a: string): Map<string, string> => {
      const line = section.split("\n").find((l) => l.startsWith(`- \`${a}\`, `));
      expect(line, `no line for ${a}`).toBeDefined();
      const list = line!.slice(line!.indexOf(": ") + 2).split(", ");
      return new Map(list.map((item) => [/^`([EW]_[A-Z0-9_]+)`/.exec(item)?.[1] ?? item, item]));
    };
    const want = new Map<string, Map<string, string>>();
    for (const p of FIX_PRODUCERS)
      for (const a of p.applicability)
        for (const code of Object.keys(p.codes)) {
          const m = want.get(a) ?? new Map<string, string>();
          const notes = p.when?.[a] !== undefined ? [p.when[a]] : [];
          m.set(code, `\`${code}\`${notes.length > 0 ? ` (${notes.join("; ")})` : ""}`);
          want.set(a, m);
        }
    expect(want.size).toBeGreaterThan(0);
    for (const [a, codes] of want) expect([...items(a)].sort(), a).toEqual([...codes].sort());
    // No other applicability line.
    expect(section.split("\n").filter((l) => l.startsWith("- ")).length).toBe(want.size);
  });

  it("the fix tool proves the `while` rewrite as `archlang fix` does, so its code carries no CLI mark (RM9.137)", async () => {
    const source = [
      'plan "P" {',
      "  units mm",
      "  let i = 0",
      "  while i < 4 {",
      "    column at (i * 300, 0) size 100x100",
      "    i = i + 1",
      "  }",
      "}",
    ].join("\n");
    expect(FIX_PRODUCERS.find((p) => Object.hasOwn(p.codes, "W_WHILE_DEPRECATED"))?.stage).toBe("fix");
    expect(proveWhileFixes(source).map((p) => p.fix.fixId)).toEqual(["while-to-for"]);
    const client = await connect();
    expect(codes(await call(client, "compile", { source }))).toContain("W_WHILE_DEPRECATED");
    const out = await call(client, "fix", { source });
    expect(out).toMatchObject({ ok: true, passes: 1, applied: [{ code: "W_WHILE_DEPRECATED" }] });
    expect(out.source).toContain("for i in 0..4 {");
    expect(committed()).toContain("`W_WHILE_DEPRECATED` (outside any component)");
    expect(committed()).not.toContain("CLI;");
  });

  it("the fix tool applies a lint fix, so lint codes carry no CLI mark (RM9.126 (7))", async () => {
    // W_SWING_OBSTRUCTED's hinge flip is a `lint` fix: the tool reads lint as `archlang fix` does, and
    // applies it. (Until RM9.126 the tool read compile alone and left the source as it was.)
    const source = [
      'plan "P" {',
      "  units mm",
      "  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      '  room id=r at (0,0) size 6000x4000 label "Room"',
      "  door at (3000,4000) width 1000 wall exterior hinge left swing in",
      '  furniture box at (3400,2900) size 600x500 label "X"',
      "}",
    ].join("\n");
    expect(FIX_PRODUCERS.find((p) => Object.hasOwn(p.codes, "W_SWING_OBSTRUCTED"))?.stage).toBe("lint");
    const client = await connect();
    expect(JSON.stringify(await call(client, "lint", { source }))).toContain("door-swing-obstructed");
    const out = await call(client, "fix", { source, unsafe: true });
    expect(out).toMatchObject({ ok: true, passes: 1, skipped: [] });
    expect(out.applied).toEqual([
      {
        code: "W_SWING_OBSTRUCTED",
        title: "hang the leaf on the other jamb (`hinge right`) — the flipped swing is clear",
        applicability: "machine-applicable",
      },
    ]);
    expect(out.source).toBe(
      source.replace(
        "door at (3000,4000) width 1000 wall exterior hinge left swing in",
        "door at (3000, 4000) width 1000 wall exterior hinge right swing in",
      ),
    );
    expect(committed()).toContain("`W_SWING_OBSTRUCTED`,");
    expect(committed()).not.toContain("`W_SWING_OBSTRUCTED` (CLI)");
  });

  it("points to the image workflow and the edit-one-room guide on the docs site", () => {
    const text = committed();
    expect(text).toContain("https://archlang.uk/from-an-image");
    expect(text).toContain("https://archlang.uk/edit-one-room");
  });

  it("sends the assistant to no shell or npx, and gives the hosted compile its own formats (MCP Directory review)", async () => {
    const text = committed();
    /**
     * What would send the assistant to a shell: npx, the word "shell", a `node`/`npm` command, or
     * an invocation template, a backticked `archlang`/`arch` command with a `<…>` slot to fill in
     * (`archlang explain <code>`, `archlang <cmd>`). The page may still NAME the CLI's commands,
     * which is description (`archlang batch`, `archlang fix --unsafe` beside `unsafe:true`).
     */
    const runs = (t: string): string[] =>
      [/\bnpx\b/, /\bshell\b/i, /`(?:node|npm)\s[^`]*`/, /`(?:archlang|arch)\s[^`]*<[^`>]*>[^`]*`/].flatMap((re) => {
        const m = re.exec(t);
        return m ? [m[0]] : [];
      });
    // The canaries: the lines this replaced.
    expect(runs("any other code is edited by hand (`archlang explain <code>` says how)")).toHaveLength(1);
    expect(runs("and `archlang explain <code>` gives its numbers:")).toHaveLength(1);
    expect(
      runs("With a shell, `archlang <cmd>` (or `npx -y @chanmeng666/archlang <cmd>`) runs these too:"),
    ).toHaveLength(3);
    expect(runs(text)).toEqual([]);
    const compile = (await hostedTools()).find((t) => t.name === "compile");
    const formats = (compile?.inputSchema.properties as Record<string, { enum?: string[] }> | undefined)?.format?.enum;
    expect(formats).toBeDefined();
    expect(formats).not.toContain("png");
    expect(text).toContain(`and ${formats!.map((f) => `\`${f}\``).join(", ")} on the hosted server.`);
  });

  it("carries INSTRUCTIONS' loop, and INSTRUCTIONS names the resource", () => {
    const text = committed();
    for (const step of INSTRUCTIONS.split("\n").filter((l) => /^\d+\. /.test(l))) expect(text).toContain(step);
    expect(INSTRUCTIONS).toContain("archlang://capabilities");
  });

  it("promises no design, layout, furniture, IFC, BIM or 3D, but for the repair tool's own title", async () => {
    const repair = (await (await connect()).listTools()).tools.find((t) => t.name === "repair");
    // The one allowance (PR #703 ruling): the derived title line, exactly once.
    const allowed = `- \`repair\`: ${repair?.title}\n`;
    const text = committed();
    expect(text.split(allowed).length - 1, "the allowed repair line").toBe(1);
    const rest = text.replace(allowed, "");
    for (const re of [/\bdesign/i, /\blayout/i, /\bfurni/i, /\bIFC\b/, /\bBIM\b/, /\b3D\b/i])
      expect(re.test(rest), `${re} in the capabilities resource`).toBe(false);
  });
});
