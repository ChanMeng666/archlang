import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";

export const read = (path) => readFileSync(path, "utf8");
export const files = execFileSync("git", ["ls-files", "-z", "--", "docs", "spec.llm.md", "README.md"], {
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean);
export const md = MarkdownIt({ html: true, linkify: true });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
export const pages = files.filter((f) => f.endsWith(".md"));
export function* scan() {
  for (const file of pages) {
    let heading = "";
    const src = read(file);
    const lines = src.split("\n");
    let line = 1;
    for (const t of md.parse(src, {})) {
      if (t.map) line = t.map[0] + 1;
      if (t.type === "heading_open") heading = lines[line - 1];
      if (t.type === "fence" || t.type === "code_block")
        yield { file, line, heading, kind: "block", info: t.info.trim(), body: t.content.trim() };
      if (t.type === "inline")
        for (const s of t.children)
          if (s.type === "code_inline") yield { file, line, heading, kind: "span", info: "", body: s.content };
    }
  }
}
