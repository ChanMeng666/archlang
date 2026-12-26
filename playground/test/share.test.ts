import { readFileSync } from "node:fs";
import { compile, describe as describePlan } from "archlang";
import { levelFromHash, linkLevel, linkLevelNote, selectPage, shortLinkLevel, withLinkLevel } from "../src/levels.js";
import { describe, expect, it, vi } from "vitest";
import { b64urlToBytes, srcFromHash } from "../src/share.js";
import {
  bytesToB64url,
  encodeSrc,
  has3dFlag,
  hasEditFlag,
  set3dFlag,
  setEditFlag,
  shareableHref,
  updateHash,
} from "../src/share-write.js";
import { KEYS } from "../src/storage.js";
import { supportsDeflateRaw } from "./helpers.js";

const SRC = `plan "X" {\n  units mm\n  room at (0,0) size 4000x3000 label "Room ünïcode ✓"\n}`;

describe("share codec", () => {
  it("bytes <-> base64url round-trips (UTF-8 safe)", () => {
    const bytes = new TextEncoder().encode(SRC);
    expect(Array.from(b64urlToBytes(bytesToB64url(bytes)))).toEqual(Array.from(bytes));
  });

  it("base64url output is URL-safe (no +, /, or = padding)", () => {
    const b64 = bytesToB64url(new TextEncoder().encode(SRC));
    expect(b64).not.toMatch(/[+/=]/);
  });

  it("encode -> decode round-trips the source", async () => {
    const hash = await encodeSrc(SRC);
    expect(await srcFromHash(hash)).toBe(SRC);
  });

  it("encodes to the compressed #z= form when deflate-raw compression is available", async () => {
    // Probe the ACTUAL capability encodeSrc uses (`supportsDeflateRaw`, helpers.ts):
    // without it encodeSrc correctly falls back to the raw #src= form.
    const hash = await encodeSrc(SRC);
    if (supportsDeflateRaw) expect(hash.startsWith("#z=")).toBe(true);
    else expect(hash.startsWith("#src=")).toBe(true);
  });

  it("still reads the legacy raw #src= form", async () => {
    const legacy = `#src=${bytesToB64url(new TextEncoder().encode(SRC))}`;
    expect(await srcFromHash(legacy)).toBe(SRC);
  });

  it("reads a token that appears after other &-joined params", async () => {
    const hash = `#theme=dark&src=${bytesToB64url(new TextEncoder().encode(SRC))}`;
    expect(await srcFromHash(hash)).toBe(SRC);
  });

  it("returns null when the hash carries no known token", async () => {
    expect(await srcFromHash("#theme=dark")).toBeNull();
    expect(await srcFromHash("")).toBeNull();
  });

  it("returns null on undecodable payloads rather than throwing", async () => {
    expect(await srcFromHash("#src=!!!not-base64!!!")).toBeNull();
  });
});

describe("the edit-mode flag", () => {
  it("the token still parses with the flag after it, before it, or among other params", async () => {
    const hash = await encodeSrc(SRC);
    const token = hash.slice(1);
    for (const h of [`${hash}&edit`, `#edit&${token}`, `#theme=dark&${token}&edit`]) {
      expect(await srcFromHash(h), h).toBe(SRC);
    }
  });

  it("is read as a whole param, never as part of a token", () => {
    expect(hasEditFlag("#edit")).toBe(true);
    expect(hasEditFlag("#z=abc&edit")).toBe(true);
    expect(hasEditFlag("#edit&z=abc")).toBe(true);
    expect(hasEditFlag("")).toBe(false);
    expect(hasEditFlag("#z=abc")).toBe(false);
    // base64url can spell "edit" inside a token; only a `&`-separated param counts.
    expect(hasEditFlag("#z=xxedit")).toBe(false);
    expect(hasEditFlag("#z=abc&editable=1")).toBe(false);
  });

  it("sets and clears the flag, keeping every other param in order", () => {
    expect(setEditFlag("#z=abc", true)).toBe("#z=abc&edit");
    expect(setEditFlag("#z=abc&edit", true)).toBe("#z=abc&edit");
    expect(setEditFlag("#edit&z=abc", true)).toBe("#z=abc&edit");
    expect(setEditFlag("#z=abc&edit", false)).toBe("#z=abc");
    expect(setEditFlag("", true)).toBe("#edit");
    expect(setEditFlag("#edit", false)).toBe("");
    expect(setEditFlag("", false)).toBe("");
  });

  it("index.html's head script reads the flag, and the saved draft, by the same rules", () => {
    // The head script sets the mode before the first paint, so it cannot import share-write.ts: it
    // carries its own regex and storage key, held here to the module's.
    const html = readFileSync("playground/index.html", "utf8");
    const mode = /root\.dataset\.mode = \/(.+?)\/\.test\(hash\)/.exec(html);
    expect(mode, "the head script's mode test").toBeTruthy();
    const re = new RegExp(mode![1]!);
    for (const h of [
      "",
      "#edit",
      "#z=abc&edit",
      "#edit&z=abc",
      "#z=abc",
      "#z=xxedit",
      "#z=abc&editable=1",
      "#src=a&edit",
    ]) {
      expect(re.test(h), h).toBe(hasEditFlag(h));
    }
    expect(html).toContain(`localStorage.getItem("${KEYS.source}")`);
    // A saved render theme draws the plan differently from the built-in drawing.
    expect(html).toContain(`localStorage.getItem("${KEYS.theme}")`);
  });

  it("a shared link drops the flag and nothing else", () => {
    expect(shareableHref("https://p.example/#z=abc&edit")).toBe("https://p.example/#z=abc");
    expect(shareableHref("https://p.example/#z=abc")).toBe("https://p.example/#z=abc");
    expect(shareableHref("https://p.example/")).toBe("https://p.example/");
  });
});

describe("the 3D flag (card X5)", () => {
  it("the token still parses with the flag after it, before it, or beside the edit flag", async () => {
    const hash = await encodeSrc(SRC);
    const token = hash.slice(1);
    for (const h of [`${hash}&3d`, `#3d&${token}`, `${hash}&3d&edit`, `#edit&3d&${token}`]) {
      expect(await srcFromHash(h), h).toBe(SRC);
    }
  });

  it("is read as a whole param, never as part of a token", () => {
    expect(has3dFlag("#3d")).toBe(true);
    expect(has3dFlag("#z=abc&3d")).toBe(true);
    expect(has3dFlag("#3d&z=abc")).toBe(true);
    expect(has3dFlag("#z=abc&3d&edit")).toBe(true);
    expect(has3dFlag("")).toBe(false);
    expect(has3dFlag("#z=abc")).toBe(false);
    expect(has3dFlag("#z=abc&edit")).toBe(false);
    // base64url can spell "3d" inside a token; only a `&`-separated param counts.
    expect(has3dFlag("#z=xx3d")).toBe(false);
    expect(has3dFlag("#z=3d")).toBe(false);
    expect(has3dFlag("#z=abc&3dx")).toBe(false);
    // The two flags are read apart.
    expect(hasEditFlag("#z=abc&3d")).toBe(false);
    expect(hasEditFlag("#z=abc&3d&edit")).toBe(true);
  });

  it("sets and clears the flag after every other param and before edit, whichever is set last", () => {
    expect(set3dFlag("#z=abc", true)).toBe("#z=abc&3d");
    expect(set3dFlag("#z=abc&3d", true)).toBe("#z=abc&3d");
    expect(set3dFlag("#3d&z=abc", true)).toBe("#z=abc&3d");
    expect(set3dFlag("#z=abc&3d", false)).toBe("#z=abc");
    expect(set3dFlag("", true)).toBe("#3d");
    expect(set3dFlag("#3d", false)).toBe("");
    expect(set3dFlag("", false)).toBe("");
    // Beside the edit flag: one order, whichever was set last.
    expect(set3dFlag("#z=abc&edit", true)).toBe("#z=abc&3d&edit");
    expect(setEditFlag("#z=abc&3d", true)).toBe("#z=abc&3d&edit");
    expect(set3dFlag("#z=abc&3d&edit", false)).toBe("#z=abc&edit");
    expect(setEditFlag("#z=abc&3d&edit", false)).toBe("#z=abc&3d");
    expect(set3dFlag("#edit", true)).toBe("#3d&edit");
  });

  it("updateHash reads flags given as functions at the write, after the compression", async () => {
    const writes: string[] = [];
    vi.stubGlobal("window", { history: { replaceState: (_s: unknown, _t: string, h: string) => writes.push(h) } });
    try {
      // The view switches while the token is being compressed: the write carries the new flag.
      let view3d = false;
      let edit = true;
      const pending = updateHash(
        SRC,
        () => edit,
        () => view3d,
      );
      view3d = true;
      edit = false;
      await pending;
      expect(writes).toHaveLength(1);
      expect(hasEditFlag(writes[0]!)).toBe(false);
      expect(has3dFlag(writes[0]!)).toBe(true);
      expect(await srcFromHash(writes[0]!)).toBe(SRC);
      // Plain booleans, as before.
      await updateHash(SRC, true, false);
      expect(hasEditFlag(writes[1]!)).toBe(true);
      expect(has3dFlag(writes[1]!)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a shared link keeps the 3D flag and drops the edit flag", () => {
    expect(shareableHref("https://p.example/#z=abc&3d")).toBe("https://p.example/#z=abc&3d");
    expect(shareableHref("https://p.example/#z=abc&3d&edit")).toBe("https://p.example/#z=abc&3d");
    expect(shareableHref("https://p.example/#3d")).toBe("https://p.example/#3d");
  });

  it("the head script's mode test reads `&3d&edit` as edit mode and `&3d` as view mode", () => {
    const html = readFileSync("playground/index.html", "utf8");
    const mode = /root\.dataset\.mode = \/(.+?)\/\.test\(hash\)/.exec(html);
    const re = new RegExp(mode![1]!);
    for (const h of ["#3d", "#z=abc&3d", "#z=abc&3d&edit", "#3d&edit", "#edit&3d"]) {
      expect(re.test(h), h).toBe(hasEditFlag(h));
    }
  });
});

describe("full links to a storey", () => {
  it("reopens Riverside House at Reading room, then follows the ground floor in Plan and 3D preview", async () => {
    const source = readFileSync("examples/showcase/riverside-house.arch", "utf8");
    const { pages } = compile(source);
    const hash = await encodeSrc(source);
    const reopen = async (selected: number, view3d: boolean) => {
      const url = shareableHref(
        withLinkLevel(
          `https://p.example/${set3dFlag(hash, view3d)}&edit`,
          linkLevel(pages, selected, selected, view3d),
        ),
      );
      const fragment = new URL(url).hash;
      expect(hasEditFlag(fragment)).toBe(false);
      expect(has3dFlag(fragment)).toBe(view3d);
      const text = await srcFromHash(fragment);
      expect(text).toBe(source);
      const level = levelFromHash(fragment);
      expect(level).toBe(selected);
      return selectPage(describePlan(text!).levels, level)!;
    };
    // A plain address carries no document or selection. A legacy source link starts at L1 too.
    expect(selectPage(pages, levelFromHash(""))?.level).toBe(1);
    expect(selectPage(pages, levelFromHash(hash))?.level).toBe(1);
    for (const view3d of [false, true]) {
      expect((await reopen(2, view3d)).rooms.some((r) => r.label === "Reading room")).toBe(true);
      expect((await reopen(1, view3d)).level).toBe(1);
    }
  });

  it("consumes only the storey parameter and keeps unpicked Plan links byte-identical", () => {
    const href = "https://p.example/?a=1#z=abc&3d&edit";
    expect(withLinkLevel(href.replace("&3d", "&level=-1&3d"), null)).toBe(href);
    expect(withLinkLevel("https://p.example/#level=3", null)).toBe("https://p.example/");
    const unpicked = linkLevel([{ level: 1 }, { level: 2 }], null, null, false);
    expect(unpicked).toBeUndefined();
    expect(withLinkLevel(href, unpicked)).toBe(href);
  });

  it("keeps All distinct from the last Plan page and removes stale levels from full links", () => {
    const pages = [{ level: 1 }, { level: 2 }];
    const all = linkLevel(pages, null, 2, true);
    expect(all).toBeNull();
    expect(shareableHref(withLinkLevel("https://p.example/#z=abc&level=2&3d&edit", all))).toBe(
      "https://p.example/#z=abc&3d",
    );
    expect(linkLevelNote(all)).toContain("all storeys");
    expect(linkLevelNote(all)).toContain("lowest storey");
    expect(linkLevel(pages, null, 2, false)).toBe(2);
    expect(linkLevelNote(2)).toContain("L2");
    // RM9.352: a reload and a short link keep the storey too, so the note no longer warns of a reset.
    expect(linkLevelNote(2)).toContain("reload");
    expect(linkLevelNote(2)).not.toContain("reset");
  });

  it("keeps a shared camera until another storey or All replaces its floor", () => {
    const href = "https://p.example/?a=1#z=abc&camera=shot&level=2&3d&edit";
    expect(withLinkLevel(href, 2)).toBe(href);
    expect(withLinkLevel(href, 0)).toBe("https://p.example/?a=1#z=abc&level=0&3d&edit");
    expect(withLinkLevel(href, null)).toBe("https://p.example/?a=1#z=abc&3d&edit");
    // A legacy camera link has no level until the viewer applies the shot.
    expect(withLinkLevel(href.replace("&level=2", ""), null)).toContain("&camera=shot");
  });

  it("names a storey in an address without a plan, and takes it off again (RM9.352)", () => {
    expect(withLinkLevel("https://p.example/", 2)).toBe("https://p.example/#level=2");
    expect(withLinkLevel("https://p.example/", null)).toBe("https://p.example/");
    expect(withLinkLevel("https://p.example/", undefined)).toBe("https://p.example/");
    expect(withLinkLevel("https://p.example/#edit", 2)).toBe("https://p.example/#level=2&edit");
    expect(withLinkLevel("https://p.example/#z=abc&level=1&3d&edit", 2)).toBe(
      "https://p.example/#z=abc&level=2&3d&edit",
    );
  });

  it("a short link carries the storey only when it would not open there anyway (RM9.352)", () => {
    const pages = [{ level: -1 }, { level: 0 }, { level: 1 }];
    expect(shortLinkLevel(pages, 1)).toBe("#level=1");
    expect(shortLinkLevel(pages, 0)).toBe("#level=0");
    // The lowest storey, nothing picked, All, and a plan of one storey: today's link, byte for byte.
    expect(shortLinkLevel(pages, -1)).toBe("");
    expect(shortLinkLevel(pages, undefined)).toBe("");
    expect(shortLinkLevel(pages, null)).toBe("");
    expect(shortLinkLevel(undefined, undefined)).toBe("");
  });

  it("updateHash puts the storey after the plan and before the flags, read at the write (RM9.352)", async () => {
    const writes: string[] = [];
    vi.stubGlobal("window", { history: { replaceState: (_s: unknown, _t: string, h: string) => writes.push(h) } });
    try {
      let level: number | null | undefined = 1;
      const pending = updateHash(SRC, true, true, () => level);
      level = 2;
      await pending;
      expect(writes[0]).toBe(`${await encodeSrc(SRC)}&level=2&3d&edit`);
      for (level of [null, undefined]) await updateHash(SRC, false, false, () => level);
      expect(writes.slice(1)).toEqual([await encodeSrc(SRC), await encodeSrc(SRC)]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("round-trips basement and zero, falls back on deletion, and hides the note for one page", () => {
    const pages = [{ level: -1 }, { level: 0 }];
    for (const level of [-1, 0]) {
      const href = shareableHref(
        withLinkLevel("https://p.example/#src=abc&edit", linkLevel(pages, level, level, false)),
      );
      expect(levelFromHash(new URL(href).hash)).toBe(level);
    }
    for (const value of ["", "1.2", "2x", "1e3", "9007199254740992"]) {
      expect(levelFromHash(`#z=abc&level=${value}`)).toBeNull();
    }
    expect(linkLevel(pages, 2, 2, true)).toBe(-1);
    expect(linkLevel(pages, null, 2, false)).toBe(-1);
    expect(linkLevel(pages.slice(0, 1), 2, 2, true)).toBeUndefined();
    expect(linkLevelNote(linkLevel(undefined, 2, 2, false))).toBe("");
  });
});
