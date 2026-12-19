/**
 * Markdown embedding helpers — extract ` ```arch ` fenced blocks from a
 * Markdown document and rewrite each to an image reference, mirroring
 * mermaid-cli's markdown mode.
 *
 * Pure and isomorphic: no IO, no clock. The CLI (`arch md`) does the rendering
 * and file writes; these two functions are the testable text core. Offsets are
 * character indices into the original `md` string; {@link rewriteMarkdown}
 * splices back-to-front so earlier ranges stay valid.
 */

/** One ` ```arch ` fenced code block located in a Markdown document. */
export interface ArchBlock {
  /** 0-based order of appearance. */
  index: number;
  /** The ArchLang source inside the fence (fences excluded). */
  source: string;
  /** The info string after the opening fence (e.g. `arch`, or `arch title=…`). */
  info: string;
  /**
   * `[start, end)` char offsets covering the whole fenced block — from the
   * opening fence's indentation through the closing fence (its trailing newline
   * is left in place, so a replacement without a newline still separates cleanly).
   */
  range: [number, number];
}

/**
 * Find every fenced code block whose language is exactly `arch`. Handles ` ``` `
 * and `~~~` fences of three-or-more characters; the closing fence must use the
 * same character and be at least as long. An unterminated fence ends the scan
 * (the remainder is treated as prose, never a block).
 */
export function extractArchBlocks(md: string): ArchBlock[] {
  const blocks: ArchBlock[] = [];
  const lines = md.split("\n");
  let offset = 0; // char offset of the start of `lines[i]`
  let index = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const open = /^(\s*)(`{3,}|~{3,})\s*([^\s`~]*)/.exec(line);
    if (open) {
      const fence = open[2]!;
      const lang = open[3]!.toLowerCase();
      const blockStart = offset;
      const closeRe = new RegExp(`^\\s*${fence[0] === "`" ? "`" : "~"}{${fence.length},}\\s*$`);

      // Walk content lines until the matching closing fence.
      let contentOffset = offset + line.length + 1; // start of the line after the opener
      const content: string[] = [];
      let j = i + 1;
      let closeEnd = -1; // offset just before the closing fence's trailing newline
      while (j < lines.length) {
        const l = lines[j]!;
        if (closeRe.test(l)) {
          closeEnd = contentOffset + l.length;
          break;
        }
        content.push(l);
        contentOffset += l.length + 1;
        j++;
      }

      if (closeEnd !== -1) {
        if (lang === "arch") {
          blocks.push({
            index: index++,
            source: content.join("\n"),
            info: open[3]!,
            range: [blockStart, Math.min(closeEnd, md.length)],
          });
        }
        offset = contentOffset + (lines[j]?.length ?? 0) + 1;
        i = j + 1;
        continue;
      }
      // Unterminated fence — stop treating the rest as fences.
    }
    offset += line.length + 1;
    i++;
  }

  return blocks;
}

/**
 * Replace each block with `replacements[block.index]`, splicing from the last
 * block to the first so the unmodified earlier offsets stay correct. A block with
 * no replacement (e.g. it failed to render) is left untouched.
 */
export function rewriteMarkdown(
  md: string,
  blocks: ArchBlock[],
  replacements: ReadonlyArray<string | undefined>,
): string {
  let out = md;
  const ordered = [...blocks].sort((a, b) => b.range[0] - a.range[0]);
  for (const b of ordered) {
    const rep = replacements[b.index];
    if (rep === undefined) continue;
    out = out.slice(0, b.range[0]) + rep + out.slice(b.range[1]);
  }
  return out;
}

/**
 * The replacement `archlang md --keep-source` writes for a rendered block: the image first, then
 * the block's own text (its fences and info string verbatim) folded in a `<details>` element, so
 * the rendered document shows the plan and keeps the source a reader can copy.
 *
 * Two CommonMark rules shape it. An HTML block (`<details>`, `</details>`) ends only at a blank
 * line, so blank lines stand around the fence and, when a line follows the block directly, after
 * `</details>`: otherwise that line would be swallowed as raw HTML. And the block keeps its
 * indentation: every line written is prefixed with the opening fence's indentation, so a block in
 * a list item stays in it (a fence indented four spaces at the top level is a code block).
 */
export function keepSourceReplacement(md: string, block: ArchBlock, image: string): string {
  return foldedBlock(md, block, block.range[1], image, "ArchLang source");
}

/**
 * The `<details>` fold, shared by {@link keepSourceReplacement} and {@link inPlaceEdit}. `end` is
 * where the replaced text stops (the closing fence, or the `</details>` of a fold already there):
 * whether a line follows the block directly is read from there.
 */
function foldedBlock(md: string, block: ArchBlock, end: number, image: string, summary: string): string {
  // A byte-order mark the document opens with stays at byte 0: in front of the fence it would
  // stop the fence being one, and the closing fence would then swallow the rest of the document.
  const raw = md.slice(block.range[0], block.range[1]);
  const bom = block.range[0] === 0 && raw.startsWith("\uFEFF") ? "\uFEFF" : "";
  const fence = raw.slice(bom.length);
  const indent = /^[ \t]*/.exec(fence)![0];
  const at = (line: string): string => (line === "" ? "" : indent + line);
  const head = [image, "", "<details>", `<summary>${summary}</summary>`, ""].map(at).join("\n");
  const after = md.slice(end);
  // A line right after the closing fence would continue the `</details>` HTML block.
  const followed = after.startsWith("\n") && after.length > 1 && after[1] !== "\n";
  return `${bom}${head}\n${fence}\n\n${at("</details>")}${followed ? "\n" : ""}`;
}

/** One block's edit for `archlang md --in-place`: replace `range` of the document with `text`. */
export interface InPlaceEdit {
  range: [number, number];
  text: string;
}

/**
 * The edit `archlang md --in-place` makes for one rendered block, so a Markdown file can keep its
 * ` ```arch ` source and show the plan above it, and a second run changes nothing.
 *
 * A block not yet folded gets {@link keepSourceReplacement}'s shape: the image line, then the
 * block itself (fences, info string and body verbatim) in a `<details>` fold. A block already
 * folded, by an earlier run or by hand, keeps its fold: the edit spans from its image line (when
 * there is one) to its `</details>`, and writes the same shape again with the image line pointing
 * at `target`. The alt text and `<summary>` already there are kept, so a reader's edits to them
 * survive. The image line above a fold is this block's only when `isOwnImage` says its target is
 * one the command writes (`<name>-<n>.<ext>`): any other image a reader put there (a screenshot)
 * stays as it is, and the block's image goes between it and the fold. A fold with no image line
 * of its own gets one. When nothing about the image changed, `text` equals the bytes it replaces.
 *
 * A fold is recognised only when it sits directly around the block, at the block's own
 * indentation, with the blank lines CommonMark needs (`<details>`, `<summary>…</summary>` on one
 * line, a blank line, the fence; after it a blank line and `</details>`). Anything else is not
 * a fold of this block, and the block is folded afresh inside it.
 */
export function inPlaceEdit(
  md: string,
  block: ArchBlock,
  target: string,
  defaultAlt: string,
  isOwnImage: (target: string) => boolean,
): InPlaceEdit {
  const fresh = (): InPlaceEdit => ({
    range: block.range,
    text: foldedBlock(md, block, block.range[1], `![${defaultAlt}](${target})`, "ArchLang source"),
  });
  // A fold always stands in front of the fence, so a block at byte 0 (a byte-order mark
  // included) has none and is folded afresh.
  const indent = /^[ \t]*/.exec(md.slice(block.range[0], block.range[0] + 64))![0];
  const close = `\n\n${indent}</details>`;
  const closeEnd = block.range[1] + close.length;
  if (!md.startsWith(close, block.range[1]) || (closeEnd < md.length && md[closeEnd] !== "\n")) return fresh();
  // Walk back line by line from the fence: a blank line, `<summary>…</summary>`, `<details>`,
  // then, optionally, a blank line and the image line.
  const blank = prevLine(md, block.range[0]);
  const summaryLine = blank?.text === "" ? prevLine(md, blank.start) : undefined;
  const summary = summaryLine && /^<summary>(.*)<\/summary>$/.exec(unindent(summaryLine.text, indent) ?? "");
  const details = summary ? prevLine(md, summaryLine.start) : undefined;
  if (!summary || !details || details.text !== `${indent}<details>`) return fresh();
  const gap = prevLine(md, details.start);
  const imageLine = gap?.text === "" ? prevLine(md, gap.start) : undefined;
  const found = imageLine && /^!\[([^\]\n]*)\]\(([^()\s]*)\)$/.exec(unindent(imageLine.text, indent) ?? "");
  const image = found && isOwnImage(found[2]!) ? found : undefined;
  const start = image ? imageLine!.start : details.start;
  const alt = image ? image[1]! : defaultAlt;
  return { range: [start, closeEnd], text: foldedBlock(md, block, closeEnd, `![${alt}](${target})`, summary[1]!) };
}

/**
 * The line that ends just before `end` (the start of the next line), without its newline, and
 * where it starts. A byte-order mark at byte 0 is not part of the first line.
 */
function prevLine(md: string, end: number): { start: number; text: string } | undefined {
  if (end <= 0 || md[end - 1] !== "\n") return undefined;
  let start = end === 1 ? 0 : md.lastIndexOf("\n", end - 2) + 1;
  if (start === 0 && md.startsWith("\uFEFF")) start = 1;
  return { start, text: md.slice(start, end - 1) };
}

/** `line` without exactly `indent` in front, or `undefined` when its indentation differs. */
function unindent(line: string, indent: string): string | undefined {
  if (!line.startsWith(indent)) return undefined;
  const rest = line.slice(indent.length);
  return /^[ \t]/.test(rest) ? undefined : rest;
}

/** Apply {@link InPlaceEdit}s (non-overlapping), last first so earlier offsets stay valid. */
export function applyEdits(md: string, edits: ReadonlyArray<InPlaceEdit>): string {
  let out = md;
  for (const e of [...edits].sort((a, b) => b.range[0] - a.range[0]))
    out = out.slice(0, e.range[0]) + e.text + out.slice(e.range[1]);
  return out;
}

/**
 * The link target `md --in-place` writes for a block's image: `<base>-<n>.<ext>`, with the
 * characters an unbracketed CommonMark link target cannot hold as they are (space, parentheses,
 * angle brackets, `%`, controls) or that a URL reads otherwise (`#`, `?`, `&`) percent-encoded, so `plan(1).md` and `Design Notes.md` still
 * link to their images and a rerun reads the line back as its own.
 */
export function inPlaceImageTarget(base: string, n: number, ext: string): string {
  return `${encodeTarget(base)}-${n}.${ext}`;
}

/** Whether `target` is one {@link inPlaceImageTarget} writes for `base`, at any position. */
export function isInPlaceImageTarget(base: string, target: string): boolean {
  const head = `${encodeTarget(base)}-`;
  return target.startsWith(head) && /^\d+\.(svg|png)$/.test(target.slice(head.length));
}

function encodeTarget(s: string): string {
  const manual: Record<string, string> = { "(": "%28", ")": "%29", "\\": "%5C" }; // encodeURIComponent keeps ( )
  let out = "";
  for (const c of s) {
    const code = c.codePointAt(0)!;
    const encode = code < 0x20 || code === 0x7f || /[\s()<>%\\#?&]/.test(c);
    out += encode ? (manual[c] ?? encodeURIComponent(c)) : c;
  }
  return out;
}
