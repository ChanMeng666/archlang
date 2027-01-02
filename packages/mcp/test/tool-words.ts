/**
 * "The MCP answer is the CLI's answer, in the tool's words" (RM9.1067), held in one place.
 *
 * The expectation is made with the server's own rewording, so a fault in that would stand on both sides and pass.
 * {@link inToolWords} therefore checks what the rewording did against the reply it was given. What a command looks like
 * comes from the CLI's manifest, and never from `src/wording.ts`.
 */
import { expect } from "vitest";
import { buildManifest } from "../../../src/index.js";
import { replyText } from "../src/wording.js";

const COMMANDS = buildManifest("0.0.0").commands.flatMap((c) => [c.name, ...(c.aliases ?? [])]);

/** A program to start, a command of the CLI's, or a flag. */
export const SHELL = new RegExp(
  [
    String.raw`\bnpx\b`,
    String.raw`\bnpm (?:i|install|run|exec)\b`,
    `\\barch(?:lang)? (?:${COMMANDS.join("|")})\\b`,
    String.raw`(?:^|[^\w-])--[a-z]`,
    "`[^`]* -[a-z]\\b[^`]*`",
  ].join("|"),
);

/** Fields that hold the plan's text, an edit's, an id or a label: as written always, and so is all that is in them. */
const AS_WRITTEN: ReadonlySet<string> = new Set([
  "ast",
  "code",
  "expectation",
  "fixed",
  "formatted",
  "id",
  "ids",
  "label",
  "name",
  "newText",
  "old",
  "output",
  "replacement",
  "source",
  "svg",
  "target",
  "text",
]);

/** The sentences of `text`, a command in backticks kept whole. A colon ends none: a command may follow it. */
const sentences = (text: string): string[] => text.match(/(?:`[^`]*`|[^`])+?(?:[.;](?= )|$)/g) ?? [];

/**
 * Entries the server answers with a sentence of its own, since their advice as a whole is for the command line: by
 * their first words. Every other reply keeps each sentence that holds no command.
 */
const WHOLE = ["For PDF run `npm install", "Run `archlang` from a directory"];

function check(was: unknown, is: unknown, at: string, asWritten: boolean): void {
  if (typeof was === "string" && typeof is === "string") {
    if (was === is) return;
    expect(asWritten, `${at} is the author's or an edit's, and changed: ${was} → ${is}`).toBe(false);
    expect(SHELL.test(was), `${at} holds no command, and changed: ${was} → ${is}`).toBe(true);
    const quoted = /"[\s\S]*"/.exec(was)?.[0] ?? "";
    expect(is, `${at}: a quoted name changed`).toContain(quoted);
    if (WHOLE.some((w) => was.startsWith(w))) return;
    for (const said of sentences(was))
      if (!SHELL.test(said)) expect(is, `${at}: a sentence with no command changed`).toContain(said.trim());
    return;
  }
  if (was === null || typeof was !== "object" || is === null || typeof is !== "object") {
    expect(is, at).toBe(was);
    return;
  }
  expect(Array.isArray(is), at).toBe(Array.isArray(was));
  expect(Object.keys(is), `${at}: keys`).toEqual(Object.keys(was));
  for (const [key, value] of Object.entries(was))
    check(value, (is as Record<string, unknown>)[key], `${at}.${key}`, asWritten || AS_WRITTEN.has(key));
}

/** What the CLI or the core answers, in the words this server says it, after a check of the rewording itself. */
export function inToolWords<T>(reply: T, say: (reply: unknown) => string = replyText): T {
  const said = JSON.parse(say(reply)) as T;
  // Through JSON, as the reply goes: a field that is `undefined` is not sent.
  check(JSON.parse(JSON.stringify(reply)), said, "reply", false);
  return said;
}
