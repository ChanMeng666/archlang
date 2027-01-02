/**
 * `site-shared/doors.json` is the single source of every door (ChatGPT, claude.ai connector, coding
 * agent, VS Code, playground). This pins its shape, the copy guardrails, the command rules shared
 * with `test/docs-flags.test.ts`, and that the generated blocks in the READMEs and `llms.txt` are
 * what `gen:doors` writes. Later cards extend it to the sites.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildManifest } from "../src/manifest.js";
import {
  applyDoors,
  loadDoors,
  MESSAGE,
  messageFilled,
  playgroundLine,
  renderDoorsBlock,
  SURFACES,
  startDoorUrl,
} from "../scripts/gen-doors.js";

const doors = loadDoors();
const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

/** Every string in the JSON, flattened. */
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === "object") return Object.values(v).flatMap(strings);
  return [];
}

const KEYS = ["chatgpt", "claudeai", "agent", "vscode", "playground"];
const CHATGPT = doors.doors.chatgpt.url;
const HOSTED = doors.doors.claudeai.url;

describe("doors.json", () => {
  it("has the message and every door", () => {
    expect(doors.headline).toBe("Floor plans your AI can write, and you can check.");
    expect(doors.whyLine).toBe(
      "A floor plan makes promises: these walls meet, every room has a way in, the areas are what the drawing says. ArchLang was written so a computer can check them.",
    );
    // Two fields, so that no surface prints the headline twice.
    expect(doors.canonicalLine).not.toContain(doors.headline);
    expect(doors.canonicalLine).toBe(
      "ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws.",
    );
    expect(Object.keys(doors.doors).sort()).toEqual([...KEYS].sort());
    expect(doors.todo).toMatch(/deeplink/i);
  });

  it("gives the ChatGPT door a prompt to try and what comes back, and the claude.ai door its steps", () => {
    const { chatgpt, claudeai } = doors.doors;
    // A plan brief, phrased for the app; the returns line says what the compile result carries.
    expect(chatgpt.example).toMatch(/ArchLang/);
    expect(chatgpt.example).toMatch(/m²/);
    expect(chatgpt.returns).toMatch(/^What comes back: /);
    // The steps name claude.ai's own menu, as Claude's help page words them, and end on adding it.
    expect(claudeai.steps.length).toBeGreaterThanOrEqual(3);
    expect(claudeai.steps[0]).toContain("Customize > Connectors");
    expect(claudeai.steps.join(" ")).toContain("Add custom connector");
    expect(claudeai.steps.join(" ")).toContain("No sign-in");
    // One Continue, as the page has it: after the URL; the sign-in method is then chosen on the same form.
    expect(claudeai.steps.join(" ").match(/\bContinue\b/g)).toHaveLength(1);
    expect(claudeai.steps.join(" ")).toContain("Sign-in method");
    expect(claudeai.steps.at(-1)).toMatch(/^Click Add\.?$/);
    expect(claudeai.stepsSource).toMatch(/^https:\/\/support\.claude\.com\//);
    // The steps are the Pro and Max ones; the note says so and names where Team and Enterprise differ.
    expect(claudeai.plansNote).toMatch(/Pro and Max/);
    expect(claudeai.plansNote).toContain("Organization settings > Connectors");
  });

  it("orders every surface with known doors only", () => {
    for (const k of ["readme", "npmMcp", "vscode", "llms", "docsHome", "playground", "start"]) {
      expect(doors.order[k], k).toBeDefined();
      for (const d of doors.order[k]!) expect(KEYS, `${k}: ${d}`).toContain(d);
    }
  });

  it("uses https URLs only and no UTM parameters", () => {
    const urls = strings({ ...doors, todo: "" }).flatMap((s) => s.match(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)`"']+/g) ?? []);
    expect(urls.length).toBeGreaterThan(5);
    for (const u of urls) {
      expect(u, u).toMatch(/^https:\/\//);
      expect(u, u).not.toMatch(/utm_/i);
    }
  });

  it("writes every command as `npx -y` (never a bare `arch`) with declared flags", () => {
    const m = buildManifest("0.0.0");
    const flagsOf = new Map<string, Set<string>>();
    const globals = new Set<string>(["--help", "-h", "--version", "-V"]);
    for (const g of m.globalFlags) {
      globals.add(g.flag);
      if (g.alias) globals.add(g.alias);
    }
    for (const c of m.commands) {
      const f = new Set(globals);
      for (const x of c.flags) {
        f.add(x.flag);
        if (x.alias) f.add(x.alias);
      }
      flagsOf.set(c.name, f);
      for (const a of c.aliases ?? []) flagsOf.set(a, f);
    }
    const invocation =
      /(?:npx (?:-y )?@chanmeng666\/archlang(?:@latest)?|\barch(?:lang)?)\s+([a-z][a-z-]*)((?:\s+[^\n`|]*)?)/g;
    const verbs = [...flagsOf.keys(), "help"].join("|");
    const bareArch = new RegExp(String.raw`(?<![\w./@-])arch\s+(?:${verbs}|<cmd>|--help|--version)\b`);
    const checked = new Set<string>();
    for (const s of strings(doors)) {
      expect(s, s).not.toMatch(bareArch);
      expect(s, s).not.toMatch(/npx @chanmeng666\/archlang(?![\w-])/);
      for (const hit of s.matchAll(invocation)) {
        const flags = flagsOf.get(hit[1]!);
        if (!flags) continue;
        checked.add(hit[1]!);
        for (const flag of (hit[2] ?? "").match(/(?<![\w-])--?[a-zA-Z][\w-]*/g) ?? []) {
          expect(flags.has(flag), `${s}: ${flag} is not a flag of ${hit[1]}`).toBe(true);
        }
      }
    }
    // The agent prompt's commands were read, however they name the package's version.
    expect([...checked]).toEqual(expect.arrayContaining(["spec", "compile", "finish"]));
  });

  it("keeps the copy guardrails (no novelty, hype, counts or 'no signup')", () => {
    const banned: [RegExp, string][] = [
      [/(?<![-\w])first\b/i, "first"],
      [/(?<![-\w])only\b/i, "only"],
      [/seamless|effortless|magic|blazing|revolutionar/i, "hype"],
      [/before you see it/i, "before you see it"],
      [/no.?sign.?up/i, "no signup"],
      [/\b\d[\d,.]*\s*(stars?|downloads?|installs?)\b/i, "traction counts"],
    ];
    const prose = strings({ ...doors, todo: "" }).filter((s) => !/^https?:/.test(s));
    for (const s of prose) for (const [re, why] of banned) expect(re.test(s), `${why}: ${s}`).toBe(false);
  });
});

describe("generated doors blocks", () => {
  it.each(SURFACES)("$file matches gen:doors output", ({ file, order, anchor }) => {
    const text = read(file);
    expect(applyDoors(text, renderDoorsBlock(doors, order), anchor)).toBe(text);
  });

  it.each(SURFACES)("$file has exactly one doors block", ({ file }) => {
    const text = read(file);
    expect(text.split("<!-- doors:start -->").length - 1).toBe(1);
    expect(text.split("<!-- doors:end -->").length - 1).toBe(1);
  });

  it("the llms.txt block says who ArchLang is for and links the page of the five jobs, and the README's does not", () => {
    const { whoFor } = JSON.parse(read("site-shared/jobs.json"));
    const line = `${whoFor} [What it's for](https://archlang.uk/use-cases), five jobs step by step.`;
    expect(read("llms.txt").split(line)).toHaveLength(2);
    expect(read("README.md")).not.toContain(whoFor);
  });

  it("a second, stale block is refused, not left alone", () => {
    const block = renderDoorsBlock(doors, "llms");
    const twice = `intro\n${block}\nmiddle\n${block.replace(CHATGPT, "https://example.invalid")}\n## Next\n`;
    expect(() => applyDoors(twice, block, "## Next")).toThrow(/more than one doors block/);
  });

  it("bytes outside the block keep their line endings", () => {
    const block = renderDoorsBlock(doors, "llms");
    const mixed = `a\r\nb\n${block.replace(/\n/g, "\r\n")}\r\nc\nd\r\n`;
    const out = applyDoors(mixed, block, "## Next");
    expect(out.slice(0, 5)).toBe("a\r\nb\n");
    expect(out.endsWith("\r\nc\nd\r\n")).toBe(true);
  });

  it.each(SURFACES)("$file carries the ChatGPT and hosted MCP doors", ({ file }) => {
    const text = read(file);
    expect(text).toContain(CHATGPT);
    expect(text).toContain(HOSTED);
  });

  it("the npm MCP README leads with the doors, before the CLI section", () => {
    const text = read("packages/mcp/README.md");
    expect(text.indexOf("<!-- doors:start -->")).toBeLessThan(text.indexOf("## If your agent has a shell"));
    expect(text).not.toContain("## When to prefer the CLI");
  });

  it("the package descriptions are the canonical line and the byline", () => {
    const { text, url } = JSON.parse(read("site-shared/identity.json")).byline as { text: string; url: string };
    for (const file of ["package.json", "packages/mcp/package.json", "gemini-extension.json"])
      expect(JSON.parse(read(file)).description, file).toBe(`${doors.canonicalLine} ${text} (${url}).`);
  });

  it("is what a search result and a shared link say about the home page and the playground", () => {
    const home = /const PAGE_META = \[\s*\[\s*"\/",\s*"[^"]*",\s*"([^"]*)"/.exec(
      read("docs-site/.vitepress/config.ts"),
    );
    expect(home?.[1]).toBe(doors.canonicalLine);
    const page = read("playground/index.html");
    for (const key of ['name="description"', 'property="og:description"', 'name="twitter:description"'])
      expect(page.split(key)[1]?.match(/content="([^"]*)"/)?.[1], key).toBe(doors.canonicalLine);
  });
});

describe("the sites and the root README carry the doors.json values", () => {
  it.each(["docs-site/agents.md", "docs-site/mcp.md", "README.md"])("%s spells both URLs out", (file) => {
    const text = read(file);
    expect(text).toContain(CHATGPT);
    expect(text).toContain(HOSTED);
  });

  it("the docs hero reads its two primaries from doors.json, not from retyped strings", () => {
    // PS-D2, docs home: ChatGPT and the agent prompt side by side at equal weight; the
    // claude.ai connector and the rest are one tab away in the doors card.
    const vue = read("docs-site/.vitepress/theme/CompileSeam.vue");
    expect(vue).toContain("site-shared/doors.json");
    expect(vue).toContain("NO_INSTALL.chatgpt.url");
    expect(vue).toContain("NO_INSTALL.chatgpt.note");
    expect(vue).toContain('agentPrompt.join("\\n")');
    expect(vue, "the full doors file would ship to the browser").not.toMatch(/import doorsFile|import doors from/);
  });

  it("the docs doors (/start and the home card) read every door from doors.json", () => {
    const theme = "docs-site/.vitepress/theme";
    const body = read(`${theme}/components/DoorBody.vue`);
    for (const ref of [
      "doors.playground.url",
      "doors.chatgpt.url",
      "doors.claudeai.url",
      "doors.agent.claudeCodeHttp",
      "doors.agent.skills.command",
      "doors.vscode.marketplace",
      "doors.vscode.openVsx",
      "doors.chatgpt.example",
      "doors.chatgpt.returns",
      "doors.claudeai.steps",
      "doors.claudeai.plansNote",
      "doors.claudeai.stepsSource",
      "AGENT_PROMPT",
    ])
      expect(body, ref).toContain(ref);
    expect(read(`${theme}/doors.ts`)).toMatch(/from "\.\.\/\.\.\/\.\.\/site-shared\/doors\.json"/);
    expect(read(`${theme}/components/StartDoors.vue`)).toContain("START_ORDER");
    expect(read(`${theme}/components/DoorsCard.vue`)).toContain("HOME_ORDER");
    const retyped = [
      CHATGPT,
      HOSTED,
      doors.doors.vscode.marketplace,
      doors.doors.agent.skills.command,
      ...doors.agentPrompt,
      doors.doors.chatgpt.example,
      doors.doors.chatgpt.returns,
      ...doors.doors.claudeai.steps,
      doors.doors.claudeai.plansNote,
      doors.doors.claudeai.stepsSource,
    ];
    for (const file of [
      `${theme}/CompileSeam.vue`,
      `${theme}/components/DoorBody.vue`,
      `${theme}/components/DoorsCard.vue`,
      `${theme}/components/StartDoors.vue`,
      `${theme}/door-copy.json`,
      "docs-site/start.md",
      "docs-site/index.md",
    ])
      for (const s of retyped) expect(read(file), `${file}: ${s}`).not.toContain(s);
  });

  it("the docs pages label the ChatGPT door as doors.json does and say 'no install', never 'no signup'", () => {
    for (const file of ["docs-site/agents.md", "docs-site/mcp.md"]) {
      const text = read(file);
      expect(text, file).toContain(`[${doors.doors.chatgpt.label}](${CHATGPT})`);
      expect(text, file).toMatch(/^## No install$/m);
    }
  });

  it("the playground sheet reads the doors from doors.json, not from retyped strings", () => {
    const sheet = read("playground/src/make-own.ts");
    expect(sheet).toMatch(/from "\.\.\/\.\.\/site-shared\/doors\.json"/);
    const retyped = [
      CHATGPT,
      HOSTED,
      doors.doors.vscode.marketplace,
      doors.doors.vscode.openVsx,
      doors.doors.agent.skills.url,
      doors.doors.agent.skills.command,
      doors.doors.agent.claudeCodeHttp,
      ...doors.agentPrompt,
      doors.doors.chatgpt.example,
      doors.doors.chatgpt.returns,
      ...doors.doors.claudeai.steps,
      doors.doors.claudeai.plansNote,
      doors.doors.claudeai.stepsSource,
    ];
    for (const ref of [
      "doors.chatgpt.example",
      "doors.chatgpt.returns",
      "doors.claudeai.steps",
      "doors.claudeai.plansNote",
      "doors.claudeai.stepsSource",
    ])
      expect(sheet, ref).toContain(ref);
    // Nor does the served page or the startup code type a door in: the sheet's body is make-own.ts's.
    for (const file of ["playground/src/make-own.ts", "playground/index.html", "playground/src/shell.ts"])
      for (const s of retyped) expect(read(file), `${file}: ${s}`).not.toContain(s);
    // The doors stay out of the startup chunk: only the lazily loaded sheet imports them.
    for (const file of ["playground/src/main.ts", "playground/src/shell.ts", "playground/src/nudge.ts"])
      expect(read(file), file).not.toMatch(/\bfrom\s+["'][^"']*doors\.json["']|import\(\s*["'][^"']*doors\.json/);
    expect(read("playground/src/shell.ts")).toContain('import("./make-own.js")');
    // The pages the sheet links beside the doors (the two top asks, the agents page) are
    // doors.json's `links` too, read, never typed in. `start` is the generated blocks' (below).
    expect(Object.keys(doors.links).sort()).toEqual(["agents", "editOneRoom", "fromAnImage", "start"]);
    for (const url of Object.values(doors.links)) {
      expect(url).toMatch(/^https:\/\/archlang\.uk\/[a-z-]+$/);
      expect(sheet, url).not.toContain(url);
    }
    for (const key of ["agents", "editOneRoom", "fromAnImage"]) expect(sheet).toContain(`links.${key}`);
  });

  it("the README shows before it asks: card, playground link, jobs, plans, Try it, why, others, limits, agent (RM-D477)", () => {
    const text = read("README.md");
    const sequence = [
      "pill-npm.svg",
      ".github/readme/card.svg",
      playgroundLine(doors),
      "\n## What it's for\n",
      "\n## What you get\n",
      "<!-- doors:start -->",
      "\n## Try it\n",
      "\n## Why it exists\n",
      "\n## Built by others\n",
      "\n## Limits\n",
      "\n## For your agent\n",
    ];
    const at = sequence.map((s) => text.indexOf(s));
    for (const [i, s] of sequence.entries()) {
      expect(at[i], s).toBeGreaterThan(0);
      expect(text.split(s), `${s} once`).toHaveLength(2);
    }
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text.match(/^## /gm)).toHaveLength(7);
    // S2's one-line stopgap is folded into the block, not left beside it.
    expect(text).not.toContain("No install: [");
    // Nothing but the card and the playground line sits between the pills and the jobs, so a visitor can
    // try a plan right after the first screen.
    const card = text
      .slice(at[1], at[3])
      .split("\n")
      .filter((l) => l !== "");
    expect(card).toHaveLength(2);
    expect(card[1]).toContain(`](${doors.doors.playground.url})`);
  });

  it("the README says why ArchLang exists in the words of doors.json, once and in at most three lines", () => {
    const text = read("README.md");
    const why = text.split("\n## Why it exists\n")[1]!.split("\n<!-- community:start -->")[0]!;
    const lines = why.split("\n").filter((l) => l !== "");
    expect(lines[0]).toBe(doors.whyLine);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(text.split(doors.whyLine)).toHaveLength(2);
    expect(read("scripts/templates/README.md")).not.toContain(doors.whyLine);
  });

  it("the README leads its doors with the coding agent's prompt as one copyable block, in README order", () => {
    const text = read("README.md");
    expect(doors.order.readme![0]).toBe("agent");
    expect(text).toContain(["```text", ...doors.agentPrompt, "```"].join("\n"));
    const at = (s: string): number => text.indexOf(s);
    const prompt = at(doors.agentPrompt[0]!);
    const sequence = [
      prompt,
      at(CHATGPT),
      at(`\`${HOSTED}\` as a custom connector`),
      at(doors.doors.vscode.marketplace),
      at(`${doors.doors.playground.url}\n`),
    ];
    for (const p of sequence) expect(p).toBeGreaterThan(0);
    expect([...sequence].sort((a, b) => a - b)).toEqual(sequence);
  });

  it("the README's Try it opens with the agent prompt; the playground link stands above the jobs", () => {
    const text = read("README.md");
    const block = text.slice(text.indexOf("<!-- doors:start -->"), text.indexOf("<!-- doors:end -->"));
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    expect(lines[1]).toBe("## Try it");
    expect(text.indexOf(playgroundLine(doors))).toBeLessThan(text.indexOf("\n## What it's for\n"));
    expect(lines[2]).toMatch(/^\*\*Your coding agent:\*\* paste this prompt\.$/);
    // The ChatGPT door carries the prompt to try; the claude.ai door links to /start's steps.
    expect(block).toContain(doors.doors.chatgpt.example);
    expect(block).toContain(`(${startDoorUrl(doors, "claudeai")})`);
  });

  it("the /start link is built from doors.json's links.start and /start's own heading ids, never typed", () => {
    expect(startDoorUrl(doors, "claudeai")).toBe(`${doors.links.start}#door-claudeai`);
    // The anchor is real: StartDoors.vue gives each door's heading the id `door-<key>`.
    expect(read("docs-site/.vitepress/theme/components/StartDoors.vue")).toMatch(/:id="`door-\$\{id\}`"/);
    expect(read("scripts/gen-doors.ts")).not.toContain(doors.links.start);
  });
});

describe("the README's fixed lines", () => {
  const readme = read("README.md");
  it("opens with the headline and the canonical line, once, from doors.json", () => {
    const [heading, opening] = readme.slice(readme.indexOf("\n# ") + 1).split("\n\n");
    expect(heading).toBe("# Floor plans as code.");
    expect(opening).toBe(`**${doors.headline}** ${doors.canonicalLine}`);
    for (const s of [doors.headline, doors.canonicalLine]) expect(readme.split(s)).toHaveLength(2);
  });
  it("takes that opening from its one slot, and refuses a template without it", () => {
    const template = read("scripts/templates/README.md");
    for (const s of [doors.headline, doors.canonicalLine]) expect(template).not.toContain(s);
    expect(() => messageFilled(doors, template.replace(MESSAGE, ""), "t")).toThrow(/exactly once/);
    expect(() => messageFilled(doors, `${template}${MESSAGE}`, "t")).toThrow(/exactly once/);
  });
  it("keeps the one ArchCanvas line verbatim", () => {
    expect(readme).toContain("ArchCanvas is a hosted app built on ArchLang.");
    expect(readme.match(/ArchCanvas/g)?.length).toBe(1);
  });
});
