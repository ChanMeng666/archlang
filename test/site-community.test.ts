/**
 * `site-shared/community.json` is the single source of the package list (card RM9.205, RM-D288): every
 * official package and every community project built on ArchLang. This pins that the README, the
 * docs site's /extend page, `llms.txt` and the served `docs-site/public/community.json` are exactly
 * what `gen:doors` writes from it, that every community entry carries its author, tier and the
 * independence marking, and that the official list names every published workspace package.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyBlock,
  attr,
  type Community,
  type CommunityEntry,
  END,
  generatedNote,
  loadCommunity,
  madeLine,
  PAGE_SURFACES,
  type Picture,
  pictureCaption,
  pictureFile,
  pictureUrl,
  renderBlock,
  SERVED,
  SOURCE,
  START,
  servedJson,
  SURFACES,
  templatedPage,
  templateText,
} from "../scripts/community-list.js";
import { doorsTemplateText, loadDoors, README_SURFACE, readmeFill } from "../scripts/gen-doors.js";
import { linkableExamples } from "../scripts/readme-permalinks.js";
// @ts-expect-error a plain .mjs module, outside the TypeScript program
import { headingIds, slugify } from "../docs-site/link-rewrite.mjs";
// @ts-expect-error a plain .mjs module, outside the TypeScript program
import { siteMarkdown } from "../docs-site/site-markdown.mjs";
// @ts-expect-error a plain .mjs module, outside the TypeScript program
import * as sync from "../scripts/sync-contributions.mjs";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const c = loadCommunity();
const examples = c.official.flatMap((e) => (e.external ? [e] : []));
const doors = loadDoors();

describe("offline community requests", () => {
  const folder = "test/fixtures/community-entry";
  const { community } = JSON.parse(read(`${folder}/community.json`)) as { community: [CommunityEntry, CommunityEntry] };
  const [tool, pkg] = community;

  it("points authors to the current criteria, issue chooser and offline example", () => {
    const heading = "### List, correct or withdraw a community project";
    const guide = read("CONTRIBUTING.md").split(heading)[1]?.split("\n### ")[0];
    expect(guide).toContain(`](${c.criteria})`);
    expect(guide).toContain("/archlang/issues/new/choose)");
    expect(guide).toContain(`](${folder}/README.md)`);
    expect(read(`${folder}/README.md`)).toContain(`${folder}/community.json`);
  });

  it("replaces the two drafts in place and withdraws each without changing the saved copy", () => {
    const copy = { ...c, official: [], community };
    const saved = servedJson(JSON.stringify(copy));
    expect(JSON.parse(saved).community).toEqual([
      { ...tool, tier: "tool", licence: "CC0-1.0", marking: c.entryNote },
      { ...pkg, tier: "package", licence: "MIT", marking: c.entryNote },
    ]);
    const old = { ...tool, source: `${tool.source}-old`, page: `${tool.page}-old` };
    const wrong = { ...pkg, what: "Reports window heights." };
    const draft = renderBlock({ ...copy, community: [old, wrong] }, "extend");
    expect(draft).toContain(old.source);
    expect(draft).toContain(wrong.what);
    const renamed = { ...tool, name: "Room Ticket", use: "Open the export in Room Ticket" };
    const update = (...rows: CommunityEntry[]) => renderBlock({ ...copy, community: rows }, "extend");
    const revised = applyBlock(draft, update(renamed, pkg), "");
    expect(revised).toContain(`[${renamed.name}](${tool.page})`);
    expect(revised).toContain(renamed.use);
    expect(revised).toContain(pkg.what);
    expect(revised).not.toContain(old.source);
    expect(revised).not.toContain(tool.name);
    expect(revised).not.toContain(wrong.what);
    const remaining = applyBlock(revised, update(pkg), "");
    expect(remaining).not.toContain(tool.source);
    expect(remaining).toContain(pkg.source);
    expect(applyBlock(remaining, update(), "")).not.toContain(pkg.source);
    expect(servedJson(JSON.stringify(copy))).toBe(saved);
  });
});

describe("community.json", () => {
  /** Every public workspace package, from the root `workspaces` globs (`dir/*` one level deep). */
  const workspaces = (JSON.parse(read("package.json")) as { workspaces: string[] }).workspaces.flatMap((w) =>
    w.endsWith("/*")
      ? readdirSync(w.slice(0, -2), { withFileTypes: true })
          .filter((d) => d.isDirectory() && existsSync(`${w.slice(0, -2)}/${d.name}/package.json`))
          .map((d) => `${w.slice(0, -2)}/${d.name}`)
      : [w],
  );
  const pkg = (dir: string) =>
    JSON.parse(read(`${dir}/package.json`)) as {
      name: string;
      private?: boolean;
      license?: string;
      publisher?: string;
    };

  it("lists the core and every published workspace package as official, with its licence", () => {
    const byName = new Map(c.official.map((e) => [e.name, e]));
    for (const dir of [".", ...workspaces]) {
      const p = pkg(dir);
      if (p.private === true) continue;
      expect(byName.get(p.name)?.licence, `${dir} (${p.name})`).toBe(p.license);
    }
    expect(workspaces).toContain("packages/mcp");
  });

  it("takes the VS Code and MCP doors from doors.json, not retyped", () => {
    const vscode = c.official.find((e) => e.page === doors.doors.vscode.marketplace);
    expect(vscode?.licence).toBe(pkg("editors/vscode").license);
    expect(vscode?.use).toContain(doors.doors.vscode.marketplace);
    expect(vscode?.use).toContain(doors.doors.vscode.openVsx);
    expect(c.official.find((e) => e.name === "@chanmeng666/archlang-mcp")?.use).toBe(doors.doors.agent.claudeCodeLocal);
  });

  it("keeps separately hosted maintainer tools discoverable without third-party markings", () => {
    expect(examples.length).toBeGreaterThan(0);
    const served = JSON.parse(read(SERVED)) as Community;
    for (const e of examples) {
      if (!e.external) throw new Error("Expected a maintainer example");
      expect(e.tier).toBe("tool");
      expect(e.on).toBe("GitHub");
      expect(e.source).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/);
      expect(c.community.some((other) => other.source === e.source)).toBe(false);
      expect(e.picture.alt).toContain(e.author);
      expect(e.picture.alt).toContain(e.name);
      expect(e.picture.made.with).toMatch(/\b[0-9a-f]{40}\b/);
      expect(e.picture.src).toMatch(/^\/community\//);
      expect(existsSync(pictureFile(e.picture))).toBe(true);
      const absolute = pictureUrl(c, e.picture);
      // A new package can follow the example. Its credit must stay with the example.
      const reordered = { ...c, official: [e, ...c.official.filter((other) => other !== e)] };
      const lines = renderBlock(reordered, "llms").split("\n");
      const index = lines.findIndex((line) => line.startsWith(`- [${e.name}](${e.page})`));
      expect(index).toBeGreaterThan(0);
      expect(lines[index + 1]).toContain(`![${e.picture.alt}](${absolute})`);
      expect(served.official.find((item) => item.name === e.name)).toEqual({
        ...e,
        picture: { ...e.picture, src: absolute },
      });
      for (const s of SURFACES) {
        const block = renderBlock(c, s.style);
        if (s.style === "extend") {
          // The Vue card, not the Markdown table, owns the image on this surface.
          expect(block).toContain(e.use);
          expect(block).not.toContain(e.picture.src);
        } else {
          expect(block).toContain(s.style === "llms" ? absolute : pictureFile(e.picture));
          expect(block).toContain(e.picture.alt);
          expect(block).toContain(`[${e.name}](${e.source}) by ${e.author} · ${e.licence} licence`);
        }
        expect(block).not.toContain("maintained in this repository");
        expect(block).not.toContain("maintained in the ArchLang repository");
      }
    }
  });

  it("gives every community entry an author, a tier, a licence and a source link", () => {
    expect(c.community.length).toBeGreaterThan(0);
    for (const e of c.community) {
      expect(e.author, e.name).toMatch(/\S/);
      expect(["package", "tool"], e.name).toContain(e.tier);
      // A `package` meets the npm conditions of the criteria; a tool is on a public repository.
      if (e.tier === "package") expect(e.on, e.name).toBe("npm");
      expect(e.licence, e.name).toMatch(/\S/);
      expect(e.source, e.name).toMatch(/^https:\/\/github\.com\//);
    }
    expect(c.communityNote).toMatch(/have not reviewed/);
    expect(c.communityNote).toMatch(/not an endorsement/);
    expect(c.communityNote).toMatch(/compliance check/);
  });

  it("requires an OSI-approved licence or CC0-1.0 for every listed community project and external example", () => {
    // Keep the checked OSI identifiers separate from the CC0 dedication (Community packages in
    // docs/language-reference.md). The /extend cards say "Free to use" on this basis.
    const OSI = [
      "MIT",
      "Apache-2.0",
      "BSD-2-Clause",
      "BSD-3-Clause",
      "ISC",
      "MPL-2.0",
      "GPL-3.0-only",
      "GPL-3.0-or-later",
      "LGPL-3.0-only",
      "LGPL-3.0-or-later",
      "AGPL-3.0-only",
      "AGPL-3.0-or-later",
    ];
    const accepted = (licence: string) => OSI.includes(licence) || licence === "CC0-1.0";
    expect(accepted("MIT")).toBe(true);
    expect(accepted("CC0-1.0")).toBe(true);
    expect(accepted("CC-BY-4.0")).toBe(false);
    expect(accepted("CC0-1.1")).toBe(false);
    for (const e of [...c.community, ...examples])
      expect(
        accepted(e.licence),
        `${e.name}: expected a listed OSI-approved licence or CC0-1.0, got ${e.licence}`,
      ).toBe(true);
  });

  it("keeps versions out (npm and tags carry them), except in what a picture was made with", () => {
    expect(read(SOURCE)).not.toMatch(/"version"/);
    // A picture's `made.with` names the version or commit it was made with (RM-D317): a fact about the
    // picture, not the package's current version. Everywhere else, `made`'s other fields included, no
    // version.
    const withoutMadeWith = (data: Community): string =>
      JSON.stringify({
        ...data,
        community: data.community.map((e) => ({
          ...e,
          picture: e.picture && { ...e.picture, made: { ...e.picture.made, with: null } },
        })),
      });
    const VERSION = /\b\d+\.\d+\.\d+\b/;
    expect(withoutMadeWith(c)).not.toMatch(VERSION);
    // Canaries: a version outside `made.with` is still caught, in an entry and in `made`'s other fields.
    const plant = (f: (e: CommunityEntry) => CommunityEntry): Community => ({
      ...c,
      community: c.community.map((e, i) => (i === 0 ? f(e) : e)),
    });
    expect(withoutMadeWith(plant((e) => ({ ...e, what: `${e.what} 1.2.3` })))).toMatch(VERSION);
    const first = c.community.findIndex((e) => e.picture !== null);
    const changed = {
      ...c,
      community: c.community.map((e, i) =>
        i === first && e.picture
          ? {
              ...e,
              picture: { ...e.picture, made: { ...e.picture.made, changes: "Re-rendered with ArchLang 1.74.1" } },
            }
          : e,
      ),
    };
    expect(withoutMadeWith(changed)).toMatch(VERSION);
  });
});

/**
 * One real picture per community entry (card RM9.241, RM-D317), registered once in community.json and
 * shown from that record on every surface: the README, /extend's cards, the docs home's Built with
 * tiles, `llms.txt` and the served `community.json` (the two Markdown twins: test/site-markdown.test.ts).
 */
describe("community pictures", () => {
  const PUBLIC = "docs-site/public";
  const pictured = c.community.filter((e): e is CommunityEntry & { picture: Picture } => e.picture !== null);
  const allPictured = [...pictured, ...examples];
  const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

  it("every community entry has a picture or null; a picture is a real file with its size, credit and provenance", () => {
    expect(pictured.length).toBeGreaterThan(0);
    for (const e of [...c.community, ...examples]) {
      expect(Object.hasOwn(e, "picture"), `${e.name}: picture (an object or null)`).toBe(true);
      if (e.picture === null) continue;
      const p = e.picture;
      expect(p.src.startsWith("/community/"), `${e.name}: ${p.src}`).toBe(true);
      expect(existsSync(`${PUBLIC}${p.src}`), `${e.name}: ${PUBLIC}${p.src}`).toBe(true);
      expect(Number.isInteger(p.width) && p.width > 0, `${e.name}: width`).toBe(true);
      expect(Number.isInteger(p.height) && p.height > 0, `${e.name}: height`).toBe(true);
      expect(p.alt, `${e.name}: the alt names the author`).toContain(e.author);
      expect(p.alt, `${e.name}: the alt names the entry`).toContain(e.name);
      for (const k of ["with", "input", "changes"] as const)
        expect(p.made[k].trim(), `${e.name}: made.${k}`).not.toBe("");
      if (p.made.command !== undefined) expect(p.made.command.trim(), `${e.name}: made.command`).not.toBe("");
    }
    for (const e of pictured)
      expect(e.picture.alt, `${e.name}: the alt says it is not reviewed`).toContain(
        "not reviewed by ArchLang's maintainers",
      );
    expect(c.noPicture.trim()).not.toBe("");
    expect(c.pictureNote.trim()).not.toBe("");
  });

  /**
   * A picture string that would break a surface it is written into: more than one line (a nested
   * list item, a table row), a `[` or `]` (Markdown image and link syntax) or a `|` (a table cell).
   */
  const breaksASurface = (s: string): boolean => /[\r\n[\]|]/.test(s);
  /** Every string a picture registers: its alt and each `made` field. */
  const pictureStrings = (p: Picture): [string, string][] => [
    ["alt", p.alt],
    ...Object.entries(p.made).map(([k, v]): [string, string] => [`made.${k}`, String(v)]),
  ];

  it("every picture string is one line with no [, ] or |, so no Markdown image, list or table breaks", () => {
    for (const e of allPictured)
      for (const [k, v] of pictureStrings(e.picture)) expect(breaksASurface(v), `${e.name}: ${k}: ${v}`).toBe(false);
    for (const k of ["noPicture", "pictureNote"] as const) expect(breaksASurface(c[k]), k).toBe(false);
    // Canaries: each breaking character is caught.
    for (const planted of ["two\nlines", "a [link]", "a ] alone", "a | cell", "a\r\nb"])
      expect(breaksASurface(planted), JSON.stringify(planted)).toBe(true);
  });

  /**
   * What a picture is missing of its credit (RM-D317): an SVG's own text names the author and the
   * licence, as `(author, licence)`, and says it is not reviewed by ArchLang's maintainers; an image
   * that holds no text (the WebP) carries the credit in its registered alt. Both must stand in one
   * `<text>` element, the credit line, so words elsewhere in the file do not count.
   */
  const missingCredit = (e: CommunityEntry & { picture: Picture }, svgText: string | null): string[] =>
    svgText === null
      ? [e.author, e.name, "not reviewed by ArchLang's maintainers"].filter((s) => !e.picture.alt.includes(s))
      : creditGaps([`(${e.author}, ${e.licence})`, "Not reviewed by ArchLang's maintainers"], svgText);
  /** `svgText` without its comments. */
  const uncommented = (svgText: string): string =>
    svgText
      .split("<!--")
      .map((part, i) => (i === 0 ? part : part.slice(part.indexOf("-->") + 3)))
      .join("");
  /** What of `wanted` the `<text>` element that holds most of it still lacks; a hidden one holds nothing. */
  const creditGaps = (wanted: string[], svgText: string): string[] =>
    uncommented(svgText)
      .split("<text")
      .slice(1)
      .map((t) => t.slice(0, t.indexOf("</text>")))
      .filter((t) => !/display="none"|visibility="hidden"|opacity="0"/.test(t.slice(0, t.indexOf(">"))))
      .map((t) => wanted.filter((s) => !t.includes(s)))
      .reduce((best, gaps) => (gaps.length < best.length ? gaps : best), wanted);

  it("each picture keeps its credit: in the SVG's own text, or in the registered alt", () => {
    let svgs = 0;
    for (const e of pictured) {
      const svg = e.picture.src.endsWith(".svg");
      if (svg) svgs++;
      const text = svg ? readFileSync(`${PUBLIC}${e.picture.src}`, "utf8") : null;
      expect(missingCredit(e, text), e.name).toEqual([]);
    }
    // The three SVGs: archlang-mep's and the two archlang-section and archlang-roof pictures.
    expect(svgs).toBeGreaterThanOrEqual(3);
    // Canaries: a picture with its credit taken out is caught.
    const e = pictured.find((x) => x.picture.src.endsWith(".svg"))!;
    const text = readFileSync(`${PUBLIC}${e.picture.src}`, "utf8");
    expect(missingCredit(e, text.split(`(${e.author}, ${e.licence})`).join("()"))).toEqual([
      `(${e.author}, ${e.licence})`,
    ]);
    expect(missingCredit(e, text.split("Not reviewed by ArchLang's maintainers").join(""))).toEqual([
      "Not reviewed by ArchLang's maintainers",
    ]);
    expect(missingCredit({ ...e, picture: { ...e.picture, alt: "A plan." } }, null)).toHaveLength(3);
    // The credit in a comment, or split over two text elements, is not a credit line.
    const credit = `(${e.author}, ${e.licence})`;
    const marking = "Not reviewed by ArchLang's maintainers";
    expect(missingCredit(e, `<svg><!-- ${credit} ${marking} --><text>A plan</text></svg>`)).toHaveLength(2);
    expect(missingCredit(e, `<svg><text>${credit}</text><text>${marking}</text></svg>`)).toHaveLength(1);
    expect(missingCredit(e, `<svg><!-- <text>${credit} ${marking}</text> --></svg>`)).toHaveLength(2);
    expect(missingCredit(e, `<svg><text display="none">${credit} ${marking}</text></svg>`)).toHaveLength(2);
    expect(missingCredit(e, `<svg><text>${credit} ${marking}</text></svg>`)).toEqual([]);
  });

  /**
   * A machine path in `bytes` (a picture file read as latin1, or a registered picture string): a
   * drive-letter path (`X:\` or `X:/` after a non-letter, so not `http://`, then a path character),
   * `/Users/`, `/home/`, `/tmp/`, `/mnt/`, `~/`, a UNC path (`\\host\share`), `file://`,
   * `claude-scratch` or a `created by:` stamp. The folders count anywhere, also after a drive
   * (`/c/Users/`), except in a public web address; a local server's address can serve a real path.
   * Compressed image data can hold short runs by chance, so a drive letter, `~/` and a UNC path count
   * only when path characters follow; for a WebP that is not all, see {@link webpChunks}.
   */
  const machinePaths = (bytes: string): string[] => {
    const found: string[] = [];
    const all = bytes.toLowerCase();
    for (const needle of ["file://", "claude-scratch", "created by:"]) if (all.includes(needle)) found.push(needle);
    const lower = all.replace(/https?:\/\/(?!localhost|127\.|0\.0\.0\.0|\[)[^\s"'<>()[\]{}`,;?\\]+/g, " ");
    for (const needle of ["/users/", "/home/", "/tmp/", "/mnt/"]) if (lower.includes(needle)) found.push(needle);
    for (const m of lower.matchAll(/(?<![\w./~-])~\/(?:[\w.-]{3}|[\w.-]{1,2}\/[\w.-])/g)) found.push(m[0]);
    for (const m of lower.matchAll(/(?<!\\)\\\\[\w.$-]{2,64}\\[\w.$-]{2}/g)) found.push(m[0]);
    const letter = (ch: string | undefined) => ch !== undefined && /[A-Za-z]/.test(ch);
    for (const sep of [":\\", ":/"])
      for (let at = bytes.indexOf(sep); at >= 0; at = bytes.indexOf(sep, at + 1)) {
        if (letter(bytes[at - 1]) && !letter(bytes[at - 2]) && /[\w .-]/.test(bytes[at + 2] ?? ""))
          found.push(bytes.slice(at - 1, at + 12));
      }
    return found;
  };
  /**
   * The machine paths in what a picture registers (published in llms.txt, the served community.json,
   * /extend and its twin): its JSON, and each of its strings as written.
   */
  const registeredMachinePaths = (p: Picture): string[] => [
    ...machinePaths(JSON.stringify(p)),
    ...pictureStrings(p).flatMap(([, v]) => machinePaths(v)),
  ];

  it("no registered picture string carries a machine path", () => {
    for (const e of allPictured) expect(registeredMachinePaths(e.picture), e.name).toEqual([]);
    // Canaries: a machine path planted in a registered command is caught.
    const p = pictured[0]!.picture;
    for (const command of [
      "python D:\\.claude-scratch\\x\\arch_section.py two-storey.arch",
      "python D:/work/arch_section.py two-storey.arch",
      "node /home/someone/roof/src/cli.js",
      "node /c/Users/someone/roof/cli.js",
      "open http://localhost:8000/.claude-scratch/x/index.html",
      "open http://localhost:5173/@fs/home/someone/repo/a.svg",
      "open http://127.0.0.1:8080/Users/someone/a.html",
      "open https://example.org/a,/home/someone/b.svg",
      "[https://example.org/a]/home/someone/b.svg",
      "{https://example.org/a}/home/someone/b.svg",
      "`https://example.org/a`/home/someone/b.svg",
      "cp /var/home/someone/a.svg out.svg",
      "cp /home/王/a.svg out.svg",
      "node ~/a/b.js",
      "python \\\\wsl$\\Ubuntu\\x.py",
      "cp /tmp/a.svg out.svg",
      "node ~/work/cli.js",
      "open file:///tmp/a.svg",
    ])
      expect(registeredMachinePaths({ ...p, made: { ...p.made, command } }), command).not.toEqual([]);
  });
  /** A WebP's RIFF chunk ids, in order: metadata (`EXIF`, `XMP `) would be the place a path hides. */
  const webpChunks = (buf: Buffer): string[] => {
    expect(buf.toString("latin1", 0, 4)).toBe("RIFF");
    expect(buf.toString("latin1", 8, 12)).toBe("WEBP");
    const ids: string[] = [];
    for (let at = 12; at + 8 <= buf.length; ) {
      const size = buf.readUInt32LE(at + 4);
      ids.push(buf.toString("latin1", at, at + 4));
      at += 8 + size + (size % 2);
    }
    return ids;
  };
  const pictureFiles = readdirSync(`${PUBLIC}/community`).map((f) => `${PUBLIC}/community/${f}`);

  it("no picture file carries a machine path", () => {
    expect(pictureFiles.length).toBeGreaterThanOrEqual(pictured.length);
    for (const f of pictureFiles) {
      const buf = readFileSync(f);
      if (f.endsWith(".svg")) {
        const text = buf.toString("utf8");
        expect(/[A-Za-z]:\\/.test(text), `${f}: a drive-letter path`).toBe(false);
        expect(machinePaths(text), f).toEqual([]);
      } else {
        expect(f.endsWith(".webp"), `${f}: an SVG or a WebP`).toBe(true);
        // Image data and nothing else: no metadata chunk.
        for (const id of webpChunks(buf))
          expect(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"], `${f}: ${id}`).toContain(id);
        expect(machinePaths(buf.toString("latin1")), f).toEqual([]);
      }
    }
    // Canaries: a planted path or stamp is caught, in text and in image bytes.
    for (const planted of [
      "C:\\Users\\x\\out.svg",
      "D:\\work",
      "/Users/someone/",
      "D:\\.claude-scratch",
      "created by: x",
      "<!-- D:/github_repository/x/a.svg -->",
      "/home/someone/a.svg",
      "file:///c/a.svg",
      "/tmp/a.svg",
      "/mnt/d/work/a.svg",
      "~/work/a.svg",
      "\\\\server\\share\\a.svg",
    ])
      expect(machinePaths(`<svg>${planted}</svg>`), planted).not.toEqual([]);
    // An SVG's namespace URL is not a drive path.
    expect(machinePaths('<svg xmlns="http://www.w3.org/2000/svg" href="https://archlang.uk/"/>')).toEqual([]);
    // Nor is a web address with such a folder in it.
    for (const url of ["https://archlang.uk/home/a.svg", "https://example.org/users/x/tmp/a.svg"])
      expect(machinePaths(`<svg><a href="${url}"/></svg>`), url).toEqual([]);
    // In image bytes too, whatever byte comes before the planted path.
    const webp = pictureFiles.find((f) => f.endsWith(".webp"));
    if (webp) {
      const bytes = readFileSync(webp).toString("latin1");
      expect(machinePaths(`${bytes} E:\\scratch\\a.png`)).not.toEqual([]);
      expect(machinePaths(`${bytes} E:/scratch/a.png`)).not.toEqual([]);
    }
  });

  it("each picture is at most 250,000 bytes as committed", () => {
    for (const f of pictureFiles) {
      const buf = readFileSync(f);
      // An SVG is committed with LF line ends (.gitattributes), whatever this checkout wrote.
      const size = f.endsWith(".svg") ? Buffer.byteLength(buf.toString("utf8").replace(/\r\n/g, "\n")) : buf.length;
      expect(size, f).toBeLessThanOrEqual(250_000);
    }
  });

  it("captions a picture with its entry, author, licence and marking, from the registration", () => {
    for (const e of c.community) {
      const caption = pictureCaption(c, e);
      expect(caption).toBe(
        `${e.name} by ${e.author} · ${e.licence} licence · independent ${e.tier}, not reviewed by ArchLang's maintainers`,
      );
      expect(breaksASurface(caption), caption).toBe(false);
    }
    // A planted entry's caption follows its own fields.
    const e = c.community[0]!;
    expect(pictureCaption(c, { ...e, name: "planted", author: "someone", licence: "Apache-2.0", tier: "tool" })).toBe(
      "planted by someone · Apache-2.0 licence · independent tool, not reviewed by ArchLang's maintainers",
    );
  });

  it("the README shows each picture once, with the registered alt, linked and captioned from the registration", () => {
    const readme = read("README.md");
    for (const e of pictured) {
      const p = e.picture;
      expect(occurrences(readme, `src="${pictureFile(p)}"`), e.name).toBe(1);
      expect(
        occurrences(
          readme,
          `<a href="${pictureUrl(c, p)}"><img src="${pictureFile(p)}" width="100%" alt="${attr(p.alt)}" /></a><br><sub>${attr(pictureCaption(c, e))}</sub>`,
        ),
        e.name,
      ).toBe(1);
      expect(
        occurrences(readme, `<sub>${attr(e.name)} by ${attr(e.author)} · ${attr(e.licence)} licence · independent `),
        e.name,
      ).toBe(1);
    }
    expect(occurrences(readme, "not reviewed by ArchLang's maintainers</sub>")).toBe(c.community.length);
    // Two to a row: a 2 × 2 grid for four entries.
    const grid = readme.slice(
      readme.indexOf("<table>", readme.indexOf(START)),
      readme.indexOf("</table>", readme.indexOf(START)),
    );
    expect(occurrences(grid, "<tr>")).toBe(Math.ceil(c.community.length / 2));
  });

  it("llms.txt's block and the served community.json carry each picture once, absolute, with its alt and provenance", () => {
    const llms = read("llms.txt");
    const block = llms.slice(llms.indexOf(START), llms.indexOf(END));
    const served = JSON.parse(read(SERVED)) as Community;
    for (const e of pictured) {
      const p = e.picture;
      const url = pictureUrl(c, p);
      expect(url.startsWith("https://archlang.uk/community/"), url).toBe(true);
      expect(occurrences(block, `![${p.alt}](${url})`), e.name).toBe(1);
      expect(occurrences(block, `(${url})`), e.name).toBe(1);
      expect(block).toContain(madeLine(p));
      const s = served.community.find((x) => x.name === e.name)!;
      expect(s.picture).toEqual({ ...p, src: url });
    }
  });

  it("the /extend cards and the home tiles show each entry's own picture from community.json, retyping none", () => {
    for (const file of [
      "docs-site/.vitepress/theme/components/PackageCards.vue",
      "docs-site/.vitepress/theme/components/BuiltWith.vue",
    ]) {
      const vue = read(file);
      expect(vue, file).toContain('v-for="e in community"');
      for (const bind of [
        ':src="e.picture.src"',
        ':alt="e.picture.alt"',
        ':width="e.picture.width"',
        ':height="e.picture.height"',
      ])
        expect(occurrences(vue, bind), `${file}: ${bind}`).toBe(file.endsWith("PackageCards.vue") ? 2 : 1);
      expect(vue, file).toContain('loading="lazy"');
      // An entry without a picture keeps a drafting-grid preview that still binds `noPicture`.
      expect(vue, file).toMatch(/<p v-else class="[^"]*picture--none[^"]*">/);
      expect(vue, file).toContain("{{ noPicture }}");
      expect(vue, file).toContain("{{ e.tier }}");
      expect(vue, file).toContain("{{ e.use }}");
      for (const e of allPictured) {
        expect(vue, `${file}: ${e.picture.src} typed in`).not.toContain(e.picture.src);
        expect(vue, `${file}: ${e.name}'s alt typed in`).not.toContain(e.picture.alt);
      }
    }
    // /extend's card links its picture to the full-size file; the page itself types no picture.
    expect(read("docs-site/.vitepress/theme/components/PackageCards.vue")).toContain(':href="e.picture.src"');
    expect(read("docs-site/extend.md")).not.toContain("/community/");
  });

  it("a planted entry with no picture says so on every generated surface", () => {
    const planted: Community = {
      ...c,
      community: c.community.map((e, i) => (i === 1 ? { ...e, picture: null } : e)),
    };
    const gone = c.community[1]!;
    const readme = renderBlock(planted, "readme");
    expect(readme).toContain(
      `<td width="50%" align="center" valign="top">${attr(c.noPicture)}<br><sub>${attr(pictureCaption(c, gone))}</sub></td>`,
    );
    expect(readme).not.toContain(`alt="${attr(gone.picture!.alt)}"`);
    const llms = renderBlock(planted, "llms").split("\n");
    expect(llms[llms.findIndex((l) => l.includes(`[${gone.name}](`)) + 1]).toBe(`  - Picture: ${c.noPicture}`);
    const served = JSON.parse(servedJson(JSON.stringify(planted))) as Community;
    expect(served.community[1]!.picture).toBeNull();
    expect(served.community[0]!.picture?.src).toBe(pictureUrl(c, c.community[0]!.picture!));
  });
});

describe("the generated surfaces", () => {
  for (const s of SURFACES) {
    it(`${s.file} holds exactly the rendered block`, () => {
      const text = read(s.file);
      expect(applyBlock(text, renderBlock(c, s.style), s.anchor)).toBe(text);
      const block = text.slice(text.indexOf(START), text.indexOf(END));
      for (const e of [...c.official, ...c.community]) expect(block, e.name).toContain(e.name);
      expect(block).toContain("have not reviewed");
      // Every community entry is marked on its own line or row, not only by the section's note.
      for (const e of c.community) {
        const line = block.split("\n").find((l) => l.includes(`[${e.name}](`));
        expect(line, e.name).toContain(e.author);
        expect(line, e.name).toMatch(/independent/);
      }
    });
  }

  it("serves the source as data, without its comment", () => {
    expect(read(SERVED)).toBe(servedJson(read(SOURCE)));
    const served = JSON.parse(read(SERVED)) as { community: { marking?: string }[]; $comment?: string };
    expect(served.$comment).toBeUndefined();
    for (const e of served.community) expect(e.marking).toBe(c.entryNote);
    expect(c.entryNote).toMatch(/have not reviewed it/);
    expect(c.entryNote).toMatch(/not a compliance check/);
  });

  it("refuses a second block and unpaired markers", () => {
    const block = renderBlock(c, "llms");
    expect(() => applyBlock(`${block}\n${block}`, block, "## X")).toThrow(/more than one/);
    expect(() => applyBlock(`${START}\n`, block, "## X")).toThrow(/unpaired/);
    expect(applyBlock("a\n## X\n", block, "## X")).toBe(`a\n${block}\n\n## X\n`);
  });
});

/**
 * The root README (card RM9.241): written whole by `gen:doors` from `scripts/templates/README.md`, which
 * holds the doors block and the package list empty, so the README's own words have a source an agent
 * may edit (the local hook refuses a hand edit of any gen:doors artifact). The README is never read back.
 */
describe("the root README", () => {
  const surface = PAGE_SURFACES.find((s) => s.file === "README.md")!;
  const readme = read("README.md");

  it("is its template with the doors, the permalinks and the list filled in, and says so on its first line", () => {
    expect(surface).toBeDefined();
    expect(README_SURFACE.file).toBe(surface.file);
    const template = read(surface.template);
    expect(templatedPage(surface, template, c, (t) => readmeFill(doors, linkableExamples())(surface.file, t))).toBe(
      readme,
    );
    const first = readme.slice(0, readme.indexOf("\n"));
    expect(first).toBe(generatedNote(surface.template));
    // An HTML comment, so GitHub and npm render the README as before; the logo block follows it.
    expect(first.startsWith("<!-- ") && first.endsWith(" -->")).toBe(true);
    expect(readme.slice(first.length + 1).startsWith('<div align="center">')).toBe(true);
    expect(template).not.toContain(first);
    // Both blocks stay empty in the template: words there would never be published.
    const doorsFilled = template.replace(
      "<!-- doors:start -->\n<!-- doors:end -->",
      "<!-- doors:start -->\nx\n<!-- doors:end -->",
    );
    expect(doorsFilled).not.toBe(template);
    // A README with no row in the table has no template to be written from.
    expect(() => readmeFill(doors, linkableExamples(), [])(surface.file, template)).toThrow(/no template row/);
    expect(() => doorsTemplateText(doorsFilled, surface.template)).toThrow(/keep the doors block empty/);
    const listFilled = template.replace(`${START}\n${END}`, `${START}\nx\n${END}`);
    expect(listFilled).not.toBe(template);
    expect(() => templateText(listFilled, surface.template)).toThrow(/keep the community block empty/);
  });
});

/**
 * The /extend page (card RM9.231): community packages first, as cards read from community.json, then
 * ArchLang's own, then the full list folded, then the programming interface under its own heading.
 * The page is written whole by `gen:doors` from `scripts/templates/extend.md` (the local hook refuses a
 * hand edit of any gen:doors artifact), so its words are checked in the output and its source is the
 * template. Every heading anchor other pages link to keeps working.
 */
describe("the /extend page", () => {
  const FILE = "docs-site/extend.md";
  const surface = PAGE_SURFACES.find((s) => s.file === FILE)!;
  const page = read(FILE);
  const cardsVue = read("docs-site/.vitepress/theme/components/PackageCards.vue");
  const cardVue = read("docs-site/.vitepress/theme/components/PackageCard.vue");

  it("is its template with the list filled in, written whole, and says so on its first line", () => {
    expect(surface).toBeDefined();
    const template = readmeFill(doors, linkableExamples())(FILE, read(surface.template));
    expect(templatedPage(surface, template, c)).toBe(page);
    // The first line tells an editor where the words live and what writes the page.
    const first = page.slice(0, page.indexOf("\n"));
    expect(first).toBe(generatedNote(surface.template));
    expect(first.startsWith("<!-- ") && first.endsWith(" -->")).toBe(true);
    expect(first).toContain("npm run gen:doors");
    expect(first).toContain(surface.template);
    expect(template).not.toContain(first);
    // The template holds the block empty; words there would never be published.
    const filled = template.replace(`${START}\n${END}`, `${START}\nhand-written\n${END}`);
    expect(() => templateText(filled, surface.template)).toThrow(/keep the community block empty/);
  });

  it("shows the community cards first, then ArchLang's own, the full list, and the code last", () => {
    const at = [
      '<PackageCards list="community" />',
      "## ArchLang packages",
      '<PackageCards list="official" />',
      START,
      "## For developers",
      "### Without a fork",
      "```js",
    ].map((m) => page.indexOf(m));
    for (const [i, pos] of at.entries()) expect(pos, `marker ${i}`).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Nothing before the first card is code or a command.
    const first = page.slice(page.indexOf("# "), at[0]);
    expect(first).not.toMatch(/`|npx |npm /);
    // …and it says, in plain words, what a package is here (RM-D314).
    expect(first).toContain("A package is an add-on someone made that does more with your plan");
  });

  it("keeps every heading anchor other pages link to", () => {
    const ids = (headingIds(page) as { vp: string }[]).map((h) => h.vp);
    for (const id of [
      "community-packages",
      "houses-drawn-with-archlang",
      "archlang-packages",
      "the-archlang-mep-sheets",
      "for-developers",
      "without-a-fork",
      "contribute-to-archlang-itself",
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(
      ids.filter((id) => /-\d+$/.test(id)),
      "a heading repeated",
    ).toEqual([]);
  });

  it("links gerontec's two houses as credited examples, outside the package list", () => {
    // The last of the community groups (card RM9.876): its own words, up to the next heading.
    const from = page.indexOf("### Houses drawn with ArchLang");
    expect(from).toBeGreaterThan(page.indexOf('<PackageCards list="community" />'));
    const section = page.slice(from, page.indexOf("\n### ", from + 1));
    expect(section).not.toMatch(/\n#/);
    const site = "https://gerontec.github.io/archlang-houses/";
    // The author's neutral addresses only: the pages were moved so that no link names a street.
    expect([...section.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1])).toEqual([
      site,
      `${site}house-1/?lang=en`,
      `${site}house-2/?lang=en`,
    ]);
    expect(section).toMatch(/^gerontec drew /m);
    expect(section).toContain("a preliminary design, not a structural proof");
    expect(section).toContain("not an endorsement");
    for (const said of ["independent", "have not reviewed", "compliance check"]) expect(section).toContain(said);
    // Linked, never copied: no picture, and no entry in the list that asks for a licence.
    expect(section).not.toMatch(/!\[|<img/);
    expect(JSON.stringify(c)).not.toContain("archlang-houses");
  });

  it("gives every community card its own picture from community.json, no special slot", () => {
    // The page hands the cards nothing: each card reads its entry's picture (test "community pictures").
    expect(page).not.toContain("</PackageCards>");
    expect(cardsVue).not.toContain("<slot");
    expect(cardsVue).toMatch(/<a v-if="e\.picture" class="package-cards__picture" :href="e\.picture\.src"/);
  });

  it("reads community.json on every card, with each entry's own marking, and retypes none of it", () => {
    const imported = /import \{([^}]+)\} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/community\.json";/.exec(
      cardsVue,
    )?.[1];
    expect(
      imported
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ).toEqual(["community", "communityNote", "entryNote", "groups", "noPicture", "official", "pictureNote"]);
    expect(cardsVue).toContain('v-for="e in community"');
    expect(cardsVue).toContain('v-for="e in official"');
    for (const field of [
      "{{ entryNote }}",
      "{{ e.on }}",
      ':href="e.page"',
      ':href="e.source"',
      "Free to use ({{ e.licence }} licence)",
      "textParts(e.use)",
    ])
      expect(cardsVue, field).toContain(field);
    const values = [
      ...c.community.flatMap((e) => [e.name, e.author, e.page, e.source, e.use]),
      ...c.community.flatMap((e) => (e.picture ? [e.picture.src, e.picture.alt, e.picture.made.with] : [])),
      ...c.official.flatMap((e) => [e.name, e.page, e.source]),
      ...c.community.map((e) => e.makes),
      ...c.groups.flatMap((g) => [g.id, g.title]),
      c.entryNote,
      c.communityNote,
      c.noPicture,
      c.pictureNote,
    ];
    for (const vue of [cardsVue, cardVue]) expect(values.filter((v) => vue.includes(v))).toEqual([]);
    // The home band shares the tile rather than copying it.
    expect(read("docs-site/.vitepress/theme/components/BuiltWith.vue")).toMatch(/<PackageCard\b/);
  });
});

/**
 * The community cards by what each project is for (card RM9.876): every entry stands in one group, each
 * group says the marking once (RM-D288), and a card says what its project makes before its name. Its
 * picture keeps RM-D317's caption, read here with the fields filled in.
 */
describe("the community groups on /extend", () => {
  const vue = read("docs-site/.vitepress/theme/components/PackageCards.vue");
  const community = vue.slice(vue.indexOf("<template v-if=\"list === 'community'\">"), vue.indexOf("<ul v-else"));
  /** Entries in no known group, groups with no entry, and ids that are not their title's anchor. */
  const misplaced = (d: Community): string[] => [
    ...d.community.filter((e) => !d.groups.some((g) => g.id === e.group)).map((e) => e.name),
    ...d.groups.filter((g) => !d.community.some((e) => e.group === g.id)).map((g) => g.id),
    ...d.groups.filter((g) => g.id !== slugify(g.title)).map((g) => g.title),
  ];

  it("puts every entry in one group, and leaves no group empty", () => {
    expect(misplaced(c)).toEqual([]);
    expect(new Set(c.groups.map((g) => g.id)).size).toBe(c.groups.length);
    // A group's anchor is no heading of the page's own.
    const ids = (headingIds(read("docs-site/extend.md")) as { vp: string }[]).map((h) => h.vp);
    expect(c.groups.filter((g) => ids.includes(g.id))).toEqual([]);
    // Canaries: an entry in no group, and a group nobody is in, are caught.
    const lost = { ...c, community: c.community.map((e, i) => (i === 0 ? { ...e, group: "elsewhere" } : e)) };
    expect(misplaced(lost)).toContain(c.community[0]!.name);
    expect(misplaced({ ...c, groups: [...c.groups, { id: "empty", title: "Empty" }] })).toEqual(["empty"]);
  });

  it("says in a few plain words what each project makes, without its name", () => {
    for (const e of c.community) {
      expect(e.makes, e.name).toMatch(/^[A-Z][^`[\]|<>*]{10,70}$/);
      expect(e.makes.toLowerCase(), e.name).not.toContain(e.name.toLowerCase());
    }
  });

  it("shows the marking once per group, between its heading and its cards, worded for its size", () => {
    const at = [
      '<template v-for="g in groups"',
      '<h3 :id="g.id"',
      '<p v-if="size(g.id) === 1" class="package-cards__note">{{ entryNote }}</p>',
      '<p v-else class="package-cards__note">{{ communityNote }}</p>',
      '<template v-for="e in community"',
      '<li v-if="e.group === g.id"',
      "{{ e.makes }}",
      '<a v-if="e.picture"',
      '<p class="package-cards__caption">',
      ':name="e.name"',
    ].map((m) => community.indexOf(m));
    for (const [i, pos] of at.entries()) expect(pos, `marker ${i}`).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const note of ["{{ entryNote }}", "{{ communityNote }}"]) expect(vue.split(note).length - 1, note).toBe(1);
    for (const note of [c.entryNote, c.communityNote])
      for (const said of [/independent/i, /have not reviewed/, /compliance check/]) expect(note).toMatch(said);
  });

  it("captions each picture with its entry, author, licence and marking", () => {
    const line = /<p class="package-cards__caption">([^<]+)<\/p>/.exec(community)?.[1] ?? "";
    for (const e of c.community) {
      const said = line.replace(/\{\{ (e\.)?(\w+) \}\}/g, (_m, entry: string | undefined, key: string) =>
        String(((entry ? e : c) as unknown as Record<string, unknown>)[key]),
      );
      expect(said, e.name).toBe(pictureCaption(c, e));
    }
  });

  it("the page's Markdown copy has the same groups, each project's work before its name, and its caption", () => {
    const literal = (t: string): string => t.replace(/[\\*_`]/g, "\\$&");
    const md = siteMarkdown("docs-site/extend.md", { repo: process.cwd(), demos: {}, pagePictures: [] }) as string;
    const starts = c.groups.map((g) => md.indexOf(`\n### ${g.title}\n`));
    const ends = [...starts.slice(1), md.indexOf("\n### Houses drawn with ArchLang")];
    for (const [i, g] of c.groups.entries()) {
      expect(starts[i], g.title).toBeGreaterThan(0);
      const part = md.slice(starts[i], ends[i]);
      const entries = c.community.filter((e) => e.group === g.id);
      expect(part.split("\n- [").length - 1, g.title).toBe(entries.length);
      for (const e of entries) {
        expect(part, e.name).toContain(`\n**${literal(e.makes)}**\n\n- [${literal(e.name)}](${e.page}) by `);
        expect(part, e.name).toContain(`\n  ${literal(pictureCaption(c, e))}\n`);
      }
    }
  });
});

/**
 * The merged outside contributions (card RM9.876, RM-D477): `sync:contributions` takes the number, the
 * author and the link from GitHub, a person writes what the change lets a reader do, and /extend is
 * written from the file. No test asks GitHub.
 */
describe("the outside contributions on /extend", () => {
  interface Row {
    pr: number;
    author: string;
    url: string;
    lets: string;
  }
  interface Contributions {
    repository: string;
    merged: Row[];
  }
  const data = JSON.parse(read("site-shared/contributions.json")) as Contributions;
  const page = read("docs-site/extend.md");
  const section = page.slice(page.indexOf("## What contributors added"), page.indexOf("## ArchLang packages"));
  const row = (pr: number, more: Partial<Row> = {}): Row => ({
    pr,
    author: "someone",
    url: `https://github.com/o/r/pull/${pr}`,
    lets: "Do a thing.",
    ...more,
  });
  const problems = (...merged: Row[]) => sync.problems({ repository: "o/r", merged }) as string[];
  const item = (number: number, login: string | null, type = "User") => ({
    number,
    html_url: `https://github.com/o/r/pull/${number}`,
    user: login === null ? null : { login, type },
  });

  it("lists every row of the data file under its author, linked, and nothing else", () => {
    expect(sync.problems(data)).toEqual([]);
    const shown: Omit<Row, "url">[] = [];
    let author = "";
    for (const line of section.split("\n")) {
      const who = /^\*\*\[(\S+)\]\(https:\/\/github\.com\/(\S+)\)\*\*$/.exec(line);
      if (who) {
        expect(who[1]).toBe(who[2]);
        author = who[1]!;
      }
      const what = /^- (.+) \[#(\d+)\]\((\S+)\)$/.exec(line);
      if (what) {
        expect(what[3]).toBe(`https://github.com/${data.repository}/pull/${what[2]}`);
        shown.push({ pr: Number(what[2]), author, lets: what[1]! });
      }
    }
    const byPr = (a: { pr: number }, b: { pr: number }) => b.pr - a.pr;
    expect(shown.sort(byPr)).toEqual(data.merged.map(({ pr, author, lets }) => ({ pr, author, lets })).sort(byPr));
    // Each person once, and no score (RM-D315).
    const people = [...section.matchAll(/^\*\*\[(\S+)\]/gm)].map((m) => m[1]);
    expect(new Set(people).size).toBe(people.length);
    expect(section).not.toMatch(/\b\d+ (?:pull requests?|people|stars?|forks?|downloads?)\b/i);
  });

  it("stops the page and the docs build at a row without its sentence, naming it", () => {
    for (const lets of ["", "  "]) expect(problems(row(7, { lets })).join()).toMatch(/^#7 by someone: write `lets`/);
    expect(problems(row(7))).toEqual([]);
    expect(read("docs-site/sync-docs.mjs")).toMatch(/^loadContributions\(\);$/m);
    expect(read("scripts/gen-doors.ts")).toContain("loadContributions()");
    // What would break the list, its link or the page's Vue template is refused too.
    for (const lets of ["Two\nlines.", "A [link](x).", "A <b>.", "{{ x }}.", "An `open tick.", "No stop"])
      expect(problems(row(7, { lets })), lets).toHaveLength(1);
    expect(problems(row(7), row(7))).toEqual(["#7 by someone: listed twice"]);
    expect(problems(row(7, { url: "https://example.org/7" }))).toHaveLength(1);
    expect(problems(row(7, { author: "O" }))).toEqual(["#7 by O: the owner and bots are not listed"]);
    expect(problems()).toEqual(["no merged pull request"]);
  });

  it("a sync leaves out the owner, bots and deleted accounts, and keeps the sentences already written", () => {
    const old = { repository: "o/r", merged: [row(3, { lets: "Kept." }), row(1, { author: "old-name" })] };
    const items = [
      item(1, "new-name"),
      item(2, "O"),
      item(4, "dependabot[bot]", "Bot"),
      item(5, "helper[bot]"),
      item(6, null),
      item(7, "ghost"),
      item(9, "someone"),
      item(3, "someone"),
    ];
    const next = sync.merge(items, old) as Contributions;
    expect(next.merged).toEqual([
      row(9, { lets: "" }),
      row(3, { lets: "Kept." }),
      row(1, { author: "new-name", lets: "Do a thing." }),
    ]);
    expect((sync.problems(next) as string[]).join()).toMatch(/^#9 by someone: write `lets`/);
  });

  it("reads every page of GitHub's answer, and refuses one that is cut short", async () => {
    const all = Array.from({ length: 230 }, (_, i) => item(i + 1, "someone"));
    const asked: URLSearchParams[] = [];
    const served =
      (total: number, incomplete_results = false) =>
      async (url: string) => {
        const q = new URL(url).searchParams;
        asked.push(q);
        const from = (Number(q.get("page")) - 1) * 100;
        return { total_count: total, incomplete_results, items: all.slice(from, from + 100) };
      };
    expect(await sync.fetchMerged("o/r", served(230))).toEqual(all);
    expect(asked.map((q) => q.get("page"))).toEqual(["1", "2", "3"]);
    expect(asked[0]!.get("q")).toBe("repo:o/r is:pr is:merged -author:o");
    await expect(sync.fetchMerged("o/r", served(231))).rejects.toThrow("230 of 231");
    await expect(sync.fetchMerged("o/r", served(230, true))).rejects.toThrow("incomplete");
  });
});

/**
 * The docs home's "Built with ArchLang" band (card RM9.229, RM-D315) shows community.json's entries
 * and note, and the listings a reader can open, without retyping any of them: a name, an author or a
 * URL typed into the component would drift from the list every other surface reads. Since card
 * RM9.241 that holds for the pictures too: each tile's picture and its alt are community.json's.
 */
describe("the docs home's Built with band", () => {
  const FILE = "docs-site/.vitepress/theme/components/BuiltWith.vue";
  const vue = read(FILE);
  const identity = JSON.parse(read("site-shared/identity.json")) as { softwareSameAs: string[] };
  /** Every name, author, URL, picture or alt the component would be retyping, found in `src`. */
  const retyped = (src: string): string[] => {
    const listings = JSON.parse(read("site-shared/listings.json")) as {
      alsoListed: Array<{ url?: string }>;
    };
    const values = [
      ...c.community.flatMap((e) => [e.name, e.author, e.page, e.source]),
      ...c.community.flatMap((e) => (e.picture ? [e.picture.src, e.picture.alt] : [])),
      c.noPicture,
      c.pictureNote,
      ...c.official.flatMap((e) => [e.name, e.page, e.source]),
      c.criteria,
      c.json,
      c.communityNote,
      ...identity.softwareSameAs,
      doors.doors.chatgpt.url,
      ...listings.alsoListed.map((r) => r.url).filter((u): u is string => typeof u === "string"),
    ];
    return [...new Set(values)].filter((v) => src.includes(v));
  };
  /** The caption line the component writes under `e`'s picture, its bindings filled in. */
  const caption = (src: string, e: CommunityEntry): string => {
    const line = /<p class="built-with__caption">([^<]+)<\/p>/.exec(src)?.[1];
    if (line === undefined) return "";
    return line.replace(/\{\{ (e\.)?(\w+) \}\}/g, (_m, entry: string | undefined, key: string) =>
      String(entry ? (e as unknown as Record<string, unknown>)[key] : (c as unknown as Record<string, unknown>)[key]),
    );
  };

  it("captions each tile's picture with the README's line: entry, author, licence and marking", () => {
    expect(vue.split('<p class="built-with__caption">').length - 1, "one caption line").toBe(1);
    const tile = vue.indexOf('<li v-for="e in community"');
    const at = vue.indexOf('<p class="built-with__caption">');
    expect(tile >= 0 && tile < at && at < vue.indexOf("</li>", tile), "the caption sits inside the tile").toBe(true);
    for (const e of c.community) expect(caption(vue, e), e.name).toBe(pictureCaption(c, e));
    // Canaries: a caption that drops the licence or the marking is caught.
    const e = c.community[0]!;
    expect(caption(vue.replace(" · {{ e.licence }} licence", ""), e)).not.toBe(pictureCaption(c, e));
    expect(caption(vue.replace(", {{ pictureNote }}", ""), e)).not.toBe(pictureCaption(c, e));
  });

  it("reads community.json, identity.json, listings.json and the doors, and shows the note", () => {
    const imported = /import \{([^}]+)\} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/community\.json";/.exec(vue)?.[1];
    expect(
      imported
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ).toEqual(["community", "communityNote", "criteria", "noPicture", "pictureNote"]);
    expect(vue).toMatch(/import \{ softwareSameAs \} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/identity\.json";/);
    expect(vue).toMatch(/import listings from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/listings\.json";/);
    expect(vue).toMatch(/import \{ doors \} from "\.\.\/doors";/);
    expect(vue).toContain('v-for="e in community"');
    expect(vue).toContain("{{ communityNote }}");
    expect(vue).toContain(':href="criteria"');
  });

  it("retypes no package name, author, URL, picture or alt", () => {
    expect(retyped(vue)).toEqual([]);
    // Canaries: a retyped entry, author, listing URL, picture or alt is caught.
    const tail = vue.indexOf("</template>");
    const first = c.community.find((e) => e.picture !== null)!.picture!;
    const planted = (v: string) => retyped(`${vue.slice(0, tail)}${v}${vue.slice(tail)}`);
    for (const v of [c.community[0]!.name, c.community[0]!.author, identity.softwareSameAs[0]!, c.criteria, first.src])
      expect(planted(v), v).toEqual([v]);
    // An alt names its entry and author, so those are caught with it.
    expect(planted(first.alt)).toContain(first.alt);
  });

  it("resolves listings.json without retyping hosts, and prints no counts", () => {
    const listings = JSON.parse(read("site-shared/listings.json")) as {
      alsoListed: Array<{ urlFrom?: string; host?: string; url?: string; label: string }>;
    };
    expect(listings.alsoListed.length).toBeGreaterThan(0);
    expect(vue).toContain("&nbsp;↗");
    for (const row of listings.alsoListed) {
      if (row.urlFrom === "identity" && row.host) {
        expect(
          identity.softwareSameAs.some((u) => new URL(u).host === row.host),
          `${row.host} is not a softwareSameAs host`,
        ).toBe(true);
      }
      if (row.url) expect(vue.includes(row.url), `retyped ${row.url}`).toBe(false);
    }
    expect(vue).not.toMatch(/\b\d[\d,.]*\s*(stars?|downloads?|installs?|points?)\b/i);
  });

  it("keeps the Built with heading clear of the nav when the page opens on #built-with-title", () => {
    const doors = read("docs-site/.vitepress/theme/components/DoorsCard.vue");
    const margin = /scroll-margin-top:\s*([^;]+);/.exec(doors)?.[1];
    expect(margin, "DoorsCard's scroll-margin-top").toBe("calc(var(--vp-nav-height, 64px) + 16px)");
    const title = /\.built-with__title\s*\{([^}]+)\}/.exec(vue)?.[1] ?? "";
    expect(title).toContain(`scroll-margin-top: ${margin}`);
    expect(vue).toContain('id="built-with-title"');
  });
});
