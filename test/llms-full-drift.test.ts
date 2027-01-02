/**
 * Drift guard for `llms-full.txt` (the bundled full agent context).
 *
 * `scripts/gen-llms-full.ts` generates it from the language spec, the agent
 * skill, the capability manifest, and the error catalog. This test regenerates it
 * in-memory from those live sources and asserts the committed file matches — the
 * CI equivalent of `npm run gen:llms && git diff --exit-code`. If it fails, run
 * `npm run gen:llms` and commit.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderLlmsFull, renderLlmsFullMcp, SKILL_SOURCE, sharedFlags } from "../scripts/gen-llms-full.js";
import { ERROR_CATALOG, ERROR_CODES } from "../src/error-catalog.js";
import { buildManifest, type ManifestFlag } from "../src/manifest.js";

function regenerate(render: typeof renderLlmsFull = renderLlmsFull): string {
  const version = JSON.parse(readFileSync(resolve("package.json"), "utf8")).version ?? "0.0.0";
  return render({
    spec: readFileSync(resolve("spec.llm.md"), "utf8"),
    skill: readFileSync(resolve(SKILL_SOURCE), "utf8"),
    manifest: buildManifest(version),
    errorCatalog: ERROR_CATALOG,
    errorCodes: ERROR_CODES,
  });
}

describe("llms-full.txt is in sync with its sources", () => {
  it("has no drift", () => {
    const committed = readFileSync("llms-full.txt", "utf8").replace(/\r\n/g, "\n");
    expect(regenerate()).toBe(committed);
  });

  it("llms-full.mcp.txt (the hosted archlang://context) has no drift either", () => {
    const committed = readFileSync("llms-full.mcp.txt", "utf8").replace(/\r\n/g, "\n");
    expect(regenerate(renderLlmsFullMcp)).toBe(committed);
  });

  it("bundles every section (spec, workflow, CLI, catalog)", () => {
    const full = regenerate();
    expect(full).toContain("## 1. Language spec");
    expect(full).toContain("## 2. Agent workflow");
    expect(full).toContain("## 3. CLI reference");
    expect(full).toContain("## 4. Diagnostic catalog");
  });

  it("documents every error code", () => {
    const full = regenerate();
    for (const code of ERROR_CODES) expect(full).toContain(`\`${code}\``);
  });
});

describe("the CLI reference prints a long repeated flag text once and loses none", () => {
  const { commands } = buildManifest("0.0.0");
  const say = (f: ManifestFlag): string =>
    `\`${f.flag}${f.alias ? `|${f.alias}` : ""}${f.arg ? ` ${f.arg}` : ""}\` ${f.description}`;

  it.each([
    ["llms-full.txt", renderLlmsFull],
    ["llms-full.mcp.txt", renderLlmsFullMcp],
  ])("%s: every flag of every command reads back to its manifest text", (_file, render) => {
    const cli = regenerate(render).split("## 3. CLI reference")[1]!.split("## 4. Diagnostic catalog")[0]!;
    const [head, body] = cli.split("### Commands\n") as [string, string];
    const once = new Map(
      [...head.split("**Shared flags**")[1]!.matchAll(/^- (`(--[\w-]+).*)$/gm)].map((m) => [m[2]!, m[1]!]),
    );
    expect(once.size).toBeGreaterThan(0);
    let bare = 0;
    for (const c of commands) {
      const block = body
        .trim()
        .split("\n\n")
        .find((b) => b.startsWith(`**\`archlang ${c.name}\`**`))!;
      const line = block.split("\n").find((l) => l.startsWith("  - flags: "));
      const printed = line?.slice("  - flags: ".length) ?? "";
      const readBack = printed.replaceAll(/(^| · )`(--[\w-]+)`(?= · |$)/g, (_m, sep: string, flag: string) => {
        bare++;
        return `${sep}${once.get(flag) ?? `UNDESCRIBED ${flag}`}`;
      });
      expect(readBack, c.name).toBe(c.flags.map(say).join(" · "));
    }
    // Every repeat is printed as the bare name: none was left written out.
    const repeats = commands.flatMap((c) => c.flags).filter((f) => once.get(f.flag) === say(f)).length;
    expect(bare).toBe(repeats);
    expect(bare).toBeGreaterThan(once.size);
  });

  it("keeps a command's own text when it differs, and refuses two shared texts for one flag", () => {
    const command = (description: string) => ({ ...commands[0]!, flags: [{ flag: "--x", description }] });
    const four = (text: string) => Array.from({ length: 4 }, () => command(text));
    const [a, b] = ["a".repeat(200), "b".repeat(200)];
    expect([...sharedFlags([...four(a), command(b)]).values()]).toEqual([`\`--x\` ${a}`]);
    expect(sharedFlags([...four("short"), command(a)]).size).toBe(0);
    expect(() => sharedFlags([...four(a), ...four(b)])).toThrow("two shared texts");
  });
});
