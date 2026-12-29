import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGENT_PROMPT,
  CHAT_NOTE,
  AGENT_TABS,
  playgroundDoors,
  promptWithPlan,
  SAY_MAX_WORDS,
  sheetHtml,
  TOP_ASKS,
} from "../src/make-own.js";
import { NUDGE_AFTER_SWITCHES, shouldNudge } from "../src/nudge.js";

const doors = JSON.parse(readFileSync(new URL("../../site-shared/doors.json", import.meta.url), "utf8"));
const agent = doors.doors.agent;
/** The HTML-escaped form a value takes in the sheet's markup. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A way in's markup inside its `<li class="mo-door">`: cut with `indexOf` at its own `</li>` before
 * the next door or the list's end, never a lazy match over the markup (CodeQL js/polynomial-redos).
 */
function doorOf(html: string, k: string): string {
  const open = `<li class="mo-door" data-door="${k}">`;
  const at = html.indexOf(open);
  if (at < 0) return "";
  const from = at + open.length;
  const ends = ['</li><li class="mo-door"', "</li></ul>"].map((t) => html.indexOf(t, from)).filter((i) => i >= 0);
  return ends.length > 0 ? html.slice(from, Math.min(...ends)) : "";
}
/** The inside of the sheet's `<section class="mo-ask">`, cut the same way. */
function askSection(html: string): string {
  const at = html.indexOf(`<section class="mo-ask"`);
  if (at < 0) return "";
  const from = html.indexOf(">", at) + 1;
  const end = html.indexOf("</section>", from);
  return end < 0 ? "" : html.slice(from, end);
}

describe("the Make-your-own sheet", () => {
  it("lists the doors in doors.json's playground order", () => {
    expect(playgroundDoors()).toEqual(doors.order.playground);
    const html = sheetHtml();
    const shown = [...html.matchAll(/data-door="([a-z]+)"/g)].map((m) => m[1]);
    expect(shown).toEqual(doors.order.playground);
  });

  it("opens each way in as one line: Edit this plan here first, then a sentence and one action each, the rest folded", () => {
    // Card RM9.232: "edit this plan here" needs nothing else, so it comes first (doors.json's order).
    expect(doors.order.playground[0]).toBe("playground");
    const html = sheetHtml();
    const door = (k: string) => doorOf(html, k);
    for (const k of doors.order.playground as string[]) {
      const d = door(k);
      expect(d, k).not.toBe("");
      const fold = d.indexOf("<details");
      const line = fold < 0 ? d : d.slice(0, fold);
      // One plain sentence of at most SAY_MAX_WORDS words.
      const say = [...line.matchAll(/<p class="mo-say">([^<]*)<\/p>/g)].map((m) => m[1]!);
      expect(say, k).toHaveLength(1);
      expect(say[0]!.trim().split(/\s+/).length, `${k}: ${say[0]}`).toBeLessThanOrEqual(SAY_MAX_WORDS);
      // One action on the line: a link or a button, never two.
      expect((line.match(/<(?:a|button)\b/g) ?? []).length, `${k}: actions on the line`).toBe(1);
      if (k === "playground") {
        expect(fold, "Edit this plan here needs no fold").toBe(-1);
        expect(line).toContain("data-mo-edit>Edit this plan here</button>");
        continue;
      }
      // The rest folds behind one native <details>, closed when the sheet opens.
      expect(d.split("<details").length - 1, k).toBe(1);
      expect(d.slice(fold), k).toMatch(/^<details class="mo-more"><summary>/);
      expect(d.slice(fold), `${k}: the fold opens closed`).not.toMatch(/^<details[^>]*\sopen\b/);
    }
    // Nothing is deleted, only folded: the steps, the example, the prompt, Start from this plan,
    // the tabs and every set-up line are behind the fold.
    const folded = (k: string) => door(k).slice(door(k).indexOf("<details"));
    expect(folded("chatgpt")).toContain('data-copy="chatgptExample"');
    expect(folded("claudeai")).toContain('<ol class="mo-steps">');
    for (const s of [
      'id="moPrompt"',
      'id="moStartHere"',
      'role="tablist"',
      'data-copy="claude-code.0"',
      'id="agentsLink"',
    ])
      expect(folded("agent"), s).toContain(s);
    expect(folded("vscode")).toContain(esc(doors.doors.vscode.openVsx));
  });

  it("carries every door's URL from doors.json", () => {
    const html = sheetHtml();
    for (const url of [
      doors.doors.chatgpt.url,
      doors.doors.claudeai.url,
      doors.doors.vscode.marketplace,
      doors.doors.vscode.openVsx,
      agent.skills.url,
    ])
      expect(html).toContain(esc(url));
    expect(TOP_ASKS.map((a) => a.href)).toEqual([doors.links.fromAnImage, doors.links.editOneRoom]);
    for (const a of TOP_ASKS) expect(html).toContain(`href="${a.href}"`);
    expect(html).toContain(`href="${doors.links.agents}"`);
    // Every external link opens a new tab and sends no opener and no referrer, as Tools' links do.
    const anchors = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(anchors.length).toBeGreaterThan(5);
    for (const a of anchors) expect(a, a).toContain('target="_blank" rel="noopener noreferrer"');
    expect(html).toContain(esc(doors.canonicalLine));
  });

  it("gives ChatGPT a prompt to copy and what comes back, and claude.ai its steps, all from doors.json", () => {
    const html = sheetHtml();
    const door = (k: string) => doorOf(html, k);
    const chatgpt = door("chatgpt");
    expect(chatgpt).toContain(`<code>${esc(doors.doors.chatgpt.example)}</code>`);
    expect(chatgpt).toContain('data-copy="chatgptExample"');
    expect(chatgpt).toContain(esc(doors.doors.chatgpt.returns));
    const claudeai = door("claudeai");
    const steps = [...claudeai.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]);
    expect(steps).toEqual(doors.doors.claudeai.steps.map(esc));
    expect(claudeai).toContain(`<span>${esc(doors.doors.claudeai.plansNote)}</span>`);
    expect(claudeai).toContain(`href="${esc(doors.doors.claudeai.stepsSource)}"`);
  });

  it("copies the agent prompt line for line, and appends the plan's link to it", () => {
    expect(AGENT_PROMPT).toBe(doors.agentPrompt.join("\n"));
    expect(sheetHtml()).toContain(esc(AGENT_PROMPT));
    const link = "https://playground.archlang.uk/s/AbCdEfGh12";
    expect(promptWithPlan(link)).toBe(`${AGENT_PROMPT}\nStart from this plan: ${link}`);
  });

  it("every agent tab's line is a doors.json value", () => {
    expect(AGENT_TABS.map((t) => t.label)).toEqual(["Claude Code", "Codex", "Cursor", "VS Code"]);
    const allowed = new Set<string>([
      agent.claudeCodeHttp,
      agent.claudeCodeLocal,
      agent.plugin.join("\n"),
      agent.skills.command,
      JSON.stringify(agent.mcpConfig, null, 2),
    ]);
    for (const t of AGENT_TABS) for (const r of t.rows) expect(allowed.has(r.text), `${t.label}: ${r.text}`).toBe(true);
  });

  it("says next to the chat links that they put the plan in the chat host's URL", () => {
    const html = sheetHtml();
    // Accurate where it sits (PG-D5): the sheet has no link buttons, so it names Share's two, and says
    // which one keeps the plan off every server and which one stores it on archlang.uk's.
    expect(CHAT_NOTE).toBe(
      "These links put this plan in the chat host's URL, so the host's servers receive it, and the host may send it as your first message. A plan too long for a URL is copied instead, for you to paste. To keep the plan off every server, use Copy full link in Share & export. Copy short link stores it on archlang.uk's server.",
    );
    expect(html).toContain(`id="chatNote">${esc(CHAT_NOTE)}<`);
    expect([...html.matchAll(/data-chat-host="[a-z]+" aria-describedby="chatNote"/g)]).toHaveLength(2);
  });

  it("is the one home of handing the plan to an AI: the two chat links and Copy for LLM, in one section", () => {
    const html = sheetHtml();
    const section = askSection(html);
    expect(section).toContain('<h3 id="moAskHead">Continue this plan with your AI</h3>');
    expect([...section.matchAll(/>Open in (Claude|ChatGPT) ↗</g)].map((m) => m[1])).toEqual(["Claude", "ChatGPT"]);
    expect(section).toMatch(/<button type="button" class="mo-go" id="copyLlm"[^>]*>Copy for LLM<\/button>/);
    // …and the page's static header no longer repeats any of it.
    const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(page).not.toContain("data-chat-host");
    expect(page).not.toContain('id="copyLlm"');
    expect(page).not.toContain('id="chatNote"');
  });

  it("says, next to Start from this plan, that it stores the plan on a server", () => {
    expect(sheetHtml()).toMatch(/aria-describedby="moStartNote">Start from this plan<\/button>/);
    expect(sheetHtml()).toMatch(/id="moStartNote">[^<]*stores this plan on archlang\.uk's server/);
  });
});

describe("the nudge", () => {
  const at = (switches: number, knobReleased = false, spent = false) => shouldNudge({ switches, knobReleased, spent });
  it("comes after the third plan switch or the first knob let go", () => {
    expect(NUDGE_AFTER_SWITCHES).toBe(3);
    expect(at(0)).toBe(false);
    expect(at(2)).toBe(false);
    expect(at(3)).toBe(true);
    expect(at(0, true)).toBe(true);
  });
  it("never once spent", () => {
    expect(at(3, true, true)).toBe(false);
  });
});
