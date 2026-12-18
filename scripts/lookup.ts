/** Read exact source records, including local edits, without writing or loading generated indexes. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "./direct-run.js";
import { CARDS, parseRulings, RULINGS } from "./gen-roadmap-index.js";

const ROADMAP = "docs/plans/product-roadmap";
const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Keys match whole ids. Return every source location on a collision between lists. */
export function records(read = (file: string) => readFileSync(resolve(ROOT, file), "utf8")) {
  const result = new Map<string, string[]>();
  function add(id: string, file: string, start: number, body: string) {
    const key = id.toUpperCase();
    const hits = result.get(key) ?? [];
    hits.push(`${file}:${start + 1}\n${body.trimEnd()}`);
    result.set(key, hits);
  }

  function lines(file: string) {
    return read(file).replace(/\r\n/g, "\n").split("\n");
  }
  // Mask code examples only while locating boundaries. Output the original lines.
  function structure(source: string[]) {
    let fenced = false;
    return source.map((line) => {
      if (line.startsWith("```")) fenced = !fenced;
      return fenced ? "" : line;
    });
  }

  for (const file of [CARDS, "docs/backlog.md"]) {
    const source = lines(file);
    const outline = structure(source);
    let current: { id: string; start: number } | undefined;
    for (let i = 0; i <= outline.length; i++) {
      const line = outline[i] ?? "";
      const closed = /^- ([\w.-]+) · .* → (?:done\b|archived\b)/.exec(line);
      const boundary = /^(?:#{1,3} |<a id=|---+$)/.test(line) || (file === CARDS && line.startsWith("#### "));
      if (i !== outline.length && !closed && !boundary) continue;
      if (current) add(current.id, file, current.start, source.slice(current.start, i).join("\n"));
      const id = /^### (.+?) · /.exec(line)?.[1];
      current = id ? { id, start: i } : undefined;
      if (closed?.[1]) add(closed[1], file, i, line);
    }
  }

  const source = lines(RULINGS);
  const outline = structure(source);
  const superseded = new Map(parseRulings(source.join("\n")).map((r) => [r.id, r.supersededBy]));
  const rows = new Map<string, number[]>();
  for (const [i, line] of outline.entries()) {
    if (line.startsWith("|")) {
      // Continuations like RM-D35a and RM-D49 ② belong to the same decision.
      const first = line.split("|")[1] ?? "";
      for (const id of new Set(first.match(/RM-D\d+/g))) {
        const indexes = rows.get(id) ?? [];
        indexes.push(i);
        rows.set(id, indexes);
      }
    }
    const number = /^<a id="rm-d(\d+)"><\/a>$/.exec(line)?.[1];
    if (!number) continue;
    const heading = outline.findIndex((s, j) => j > i && s.startsWith("### "));
    const end = outline.findIndex((s, j) => j > heading && /^(?:#{1,3} |<a id=)/.test(s));
    decision(`RM-D${number}`, i, source.slice(heading, end < 0 ? undefined : end).join("\n"));
  }
  function decision(id: string, start: number, body: string) {
    const newer = superseded.get(id);
    if (newer?.length) body += `\nSuperseded by ${newer.join(", ")}`;
    add(id, RULINGS, start, body);
  }
  for (const [id, indexes] of rows) {
    decision(id, indexes[0] as number, indexes.map((i) => source[i]).join("\n"));
  }

  for (const [key, file, section] of [
    ["next", "handoff.md", "2"],
    ["order", "v3.md", "3"],
  ] as const) {
    const path = `${ROADMAP}/${file}`;
    const source = lines(path);
    const outline = structure(source);
    const start = outline.findIndex((line) => line.startsWith(`## ${section}. `));
    if (start < 0) throw new Error(`Missing §${section} in ${path}`);
    const end = outline.findIndex((line, i) => i > start && line.startsWith("## "));
    add(key, path, start, source.slice(start, end < 0 ? undefined : end).join("\n"));
  }
  return result;
}

if (isDirectRun(import.meta.url)) {
  const ids = process.argv.slice(2);
  if (!ids.length) {
    console.error("Usage: npm run -s lookup -- next | order | ID [ID ...]");
    process.exitCode = 1;
  } else {
    const index = records();
    for (const id of ids) {
      const hits = index.get(id.toUpperCase());
      if (hits) console.log(hits.join("\n\n"));
      else {
        console.error(`Unknown roadmap or backlog id: ${id}. Check docs/agents/ids.md for other lists.`);
        process.exitCode = 1;
      }
    }
  }
}
