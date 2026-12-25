/** Cases: default output carries no accessibility metadata (byte-identical); accessible:true emits <title>, <desc>, role and aria-labelledby; the <desc> text is ex… */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe as vitestDescribe, expect, it } from "vitest";
import { compile, describe } from "../src/index.js";

/**
 * `accessible` — opt-in <title>/<desc>/role/aria SVG metadata (ADR 0007 pattern,
 * borrowing Mermaid's accessibility lesson).
 *
 * The contract: the feature is PURELY ADDITIVE. With the flag off, output is
 * byte-identical to before (no <title>/<desc>/role) — shipped SVGs stay clean.
 * With it on, the SVG carries a <title> (plan name), a <desc> (the deterministic
 * describe() caption), role="img", and aria-labelledby wiring them.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const example = (name: string) => readFileSync(join(__dirname, "..", "examples", name), "utf8");

const SRC = `plan "T" {
  units mm
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r1 at (0,0) size 4000x3000 label "Room"
  door at (2000,0) width 900
}`;

vitestDescribe("accessible (opt-in <title>/<desc>/aria)", () => {
  it("default output carries no accessibility metadata (byte-identical)", () => {
    const plain = compile(SRC, { noCache: true });
    // The feature existing must not change the default: no opts === empty opts.
    expect(compile(SRC, { noCache: true }).svg).toBe(compile(SRC, {}).svg);
    expect(plain.svg).not.toContain("<title");
    expect(plain.svg).not.toContain("<desc");
    expect(plain.svg).not.toContain('role="img"');
    expect(plain.svg).not.toContain("aria-labelledby");
  });

  it("accessible:true emits <title>, <desc>, role and aria-labelledby", () => {
    const { svg } = compile(SRC, { accessible: true, noCache: true });
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-labelledby="arch-title arch-desc"');
    expect(svg).toContain('<title id="arch-title">T</title>');
    expect(svg).toContain('<desc id="arch-desc">');
  });

  it("the <desc> text is the area-qualified describe() caption with its ways in said in words (xml-escaped for the SVG)", () => {
    const { svg } = compile(SRC, { accessible: true, noCache: true });
    const s = describe(SRC, { captionAreaBasis: true });
    const caption = s.caption;
    expect(caption).toContain(`entrance via ${s.doors[0]!.id}.`);
    // The <desc> is read aloud, so it names the door by its room, never by its id (backlog A.3;
    // `test/spoken-caption.test.ts`). Everything else is the caption, figure for figure.
    const spoken = caption.replace(`entrance via ${s.doors[0]!.id}.`, "entrance via the door to Room.");
    // The backend xml-escapes on emit; the <desc> content decodes back to the caption.
    const escaped = spoken.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    expect(svg).toContain(`<desc id="arch-desc">${escaped}</desc>`);
  });

  it("is purely additive — the drawing body is unchanged from the default", () => {
    const plain = compile(SRC, { noCache: true }).svg;
    const acc = compile(SRC, { accessible: true, noCache: true }).svg;
    // Strip the injected metadata from the opening tag + the title/desc lines.
    const stripped = acc
      .replace(' role="img" aria-labelledby="arch-title arch-desc"', "")
      .replace(/<title id="arch-title">[^<]*<\/title>\n/, "")
      .replace(/<desc id="arch-desc">[^<]*<\/desc>\n/, "");
    expect(stripped).toBe(plain);
  });

  it("accessible output is deterministic", () => {
    const a = compile(SRC, { accessible: true, noCache: true }).svg;
    const b = compile(SRC, { accessible: true, noCache: true }).svg;
    expect(a).toBe(b);
  });

  it("caption is a sensible sentence composed from describe() facts", () => {
    const s = describe(SRC, { captionAreaBasis: true });
    // The displayed caption names the deducted area (net default, owner ruling 2026-12-11).
    expect(s.caption).toBe(
      `"T" — a 1-room floor plan, 12 m² to wall centrelines total: Room (10.64 m² net); 1 door, entrance via ${s.doors[0]!.id}.`,
    );
  });

  it("composes with annotate (both features present)", () => {
    const { svg } = compile(SRC, { accessible: true, annotate: true, noCache: true });
    expect(svg).toContain('<desc id="arch-desc">');
    expect(svg).toContain('role="img"');
    expect(svg).toContain("data-span=");
  });

  it("xml-escapes plan name and caption", () => {
    const src = `plan "A & <B>" {
  units mm
  room id=r1 at (0,0) size 4000x3000 label "R & <D>"
}`;
    const { svg } = compile(src, { accessible: true, noCache: true });
    expect(svg).toContain('<title id="arch-title">A &amp; &lt;B&gt;</title>');
    expect(svg).toContain("R &amp; &lt;D&gt;");
    expect(svg).not.toContain("<B>");
  });

  it("keeps at most 64 characters of an id prefix, so a long one cannot multiply the drawing", () => {
    // A hatched floor under a label is drawn through a knock-out mask, and each mask writes the
    // prefix twice: its own id, and the `mask="url(#…)"` that reads it.
    const src = `plan "M" {
  units mm
  for i in 0..20 { room at (i*4000,0) size 4000x3000 label "Room" floor timber }
}`;
    const at = "a".repeat(64);
    const kept = compile(src, { noCache: true, accessible: { idPrefix: at } }).svg;
    expect(kept.split(`mask="url(#${at}-`).length).toBeGreaterThan(20);
    expect(kept).toContain(`aria-labelledby="${at}-title ${at}-desc"`);
    const long = compile(src, { noCache: true, accessible: { idPrefix: "a".repeat(65_000) } }).svg;
    expect(long).toBe(kept);
    // Characters an id cannot hold are dropped before the count, not counted.
    expect(compile(src, { noCache: true, accessible: { idPrefix: ` ${"é a".repeat(100)}` } }).svg).toBe(kept);
    expect(compile(src, { noCache: true, accessible: { idPrefix: "a".repeat(63) } }).svg).not.toBe(kept);
  });

  it("renders studio.arch accessibly and deterministically (golden)", () => {
    const { svg, errors } = compile(example("studio.arch"), { accessible: true, noCache: true });
    expect(errors).toEqual([]);
    expect(svg).toMatchSnapshot();
  });
});
