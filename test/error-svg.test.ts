/** onError: 'svg' (opt-in error card). */

import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderCompileErrorSvg } from "../src/backends/error-svg.js";
import { compileWithoutErrorCard } from "../src/compile-memo.js";
import { clearCache, compile, ERROR_CATALOG, renderErrorSvg } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

/**
 * `onError: "svg"` — the opt-in error card (T2.1).
 *
 * The contract mirrors ADR 0007's `annotate`: the new rendering is reachable ONLY
 * through the explicit opt-in. With `onError` unset the default behavior is
 * byte-identical — a broken plan yields `svg: ""`, an error-free plan renders
 * exactly as before. The card itself is pure, deterministic, and lists every
 * diagnostic (code / severity / message / fix).
 */

// A plan with a single, catalogued error (zero-size room).
const BROKEN = `plan "x" {
  room id=r at (0,0) size 0x0
}`;

// A plan with two distinct errors, to check every code reaches the card.
const BROKEN_MULTI = `plan "y" {
  room id=a at (0,0) size 0x0
  room id=b at (0,0) size -5x-5
}`;

// A valid, renderable plan.
const VALID = `plan "ok" {
  units mm
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r1 at (0,0) size 4000x3000 label "Room"
}`;

describe("CLI error cards", () => {
  it.each(['{"rooms":1}', "{"])("keeps invalid Plan JSON a source failure with a real card: %s", async (input) => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-schema-"));
    const flags = ["compile", "-", "--from-json", "--error-svg"];
    const check = await runArch([...flags, "--json"], { cwd, input });
    expect(check.status).toBe(2);
    expect(check.stderr).toBe("");
    expect(readdirSync(cwd)).toEqual([]);
    const file = await runArch([...flags, "--json", "-o", "card.svg"], { cwd, input });
    expect(file.status).toBe(2);
    expect(file.stderr).toBe("");
    const card = readFileSync(join(cwd, "card.svg"));
    expect(card.toString()).toMatch(/^<svg /);
    expect(card.toString()).toContain("E_JSON_SCHEMA");
    const facts = { ok: false, error_kind: "source", bytes: card.length, diagnostics: [{ code: "E_JSON_SCHEMA" }] };
    expect(JSON.parse(check.stdout)).toMatchObject({ ...facts, written: false });
    expect(JSON.parse(file.stdout)).toMatchObject({ ...facts, output: join(cwd, "card.svg") });
    const stream = await runArch([...flags, "-o", "-"], { cwd, input });
    expect(stream.status).toBe(2);
    expect(stream.stdout).toBe(card.toString());
    expect(stream.stderr).toContain("error[E_JSON_SCHEMA]");
  });

  it("includes the PNG card's glyph loss after the original source error", async () => {
    const input = 'plan "P" { import "🦉.arch" as foo }';
    const args = ["compile", "-", "-f", "png", "--error-svg"];
    const json = await runArch([...args, "--json=brief"], { input });
    expect(json.status).toBe(2);
    expect(json.stderr).toBe("");
    const { diagnostics, written, error_kind } = JSON.parse(json.stdout);
    expect(written).toBe(false);
    expect(error_kind).toBe("source");
    expect(diagnostics[0].code).toBe("E_IMPORT_NOT_FOUND");
    expect(diagnostics.at(-1)).toMatchObject({ code: "W_GLYPH_UNSUPPORTED", severity: "warning" });
    const r = await runArch([...args, "-o", "-"], { input });
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/^�PNG\r\n/);
    expect(r.stderr).toContain("warning[W_GLYPH_UNSUPPORTED]");
  });
});

describe("onError: 'svg' (opt-in error card)", () => {
  it("default (no onError) leaves svg empty on a broken plan — the invariant", () => {
    const { svg, errors } = compile(BROKEN, { noCache: true });
    expect(errors.length).toBeGreaterThan(0);
    expect(svg).toBe("");
  });

  it("onError: 'svg' renders a card naming each diagnostic code; diagnostics unchanged", () => {
    const plain = compile(BROKEN_MULTI, { noCache: true });
    const carded = compile(BROKEN_MULTI, { onError: "svg", noCache: true });

    // The card is a real SVG mentioning every diagnostic code.
    expect(carded.svg).toContain("<svg");
    expect(carded.svg).not.toBe("");
    const codes = new Set(carded.diagnostics.map((d) => d.code).filter(Boolean));
    expect(codes.size).toBeGreaterThan(0);
    for (const code of codes) expect(carded.svg).toContain(code as string);

    // Only `svg` differs — errors/warnings/diagnostics are byte-for-byte identical.
    expect(carded.errors).toEqual(plain.errors);
    expect(carded.warnings).toEqual(plain.warnings);
    expect(carded.diagnostics).toEqual(plain.diagnostics);
  });

  it("valid source with onError: 'svg' is byte-identical to the default compile", () => {
    const plain = compile(VALID, { noCache: true });
    const carded = compile(VALID, { onError: "svg", noCache: true });
    expect(plain.svg).not.toBe("");
    expect(carded.svg).toBe(plain.svg);
    expect(carded.errors).toEqual([]);
  });

  it("is deterministic — two error-card compiles are byte-equal", () => {
    const a = compile(BROKEN_MULTI, { onError: "svg", noCache: true }).svg;
    const b = compile(BROKEN_MULTI, { onError: "svg", noCache: true }).svg;
    expect(a).toBe(b);
  });

  it("escapes user text drawn into the card", () => {
    const src = `plan "z" {
  room id=r at (0,0) size 0x0 label "<script>&amp;"
}`;
    const { svg } = compile(src, { onError: "svg", noCache: true });
    // No raw angle brackets from the label leak into the markup.
    expect(svg).not.toContain("<script>");
  });

  it("renderErrorSvg is a stable snapshot for a fixed broken source", () => {
    const { diagnostics } = compile(BROKEN, { noCache: true });
    const svg = renderErrorSvg(BROKEN, diagnostics);
    expect(svg).toMatchSnapshot();
  });

  // Card NR.10: compile()'s card reads the compile path's fix column, which leaves out the intent
  // violations' (`E_INTENT_*`, raised only by validateIntent); the public renderErrorSvg reads both.
  it("compile()'s card is renderErrorSvg's for compile()'s own diagnostics", () => {
    for (const src of [BROKEN, BROKEN_MULTI]) {
      const { svg, diagnostics } = compile(src, { onError: "svg", noCache: true });
      expect(svg).toBe(renderErrorSvg(src, diagnostics));
      expect(svg).toBe(renderCompileErrorSvg(src, diagnostics));
    }
  });

  it("renderErrorSvg still draws an intent violation's catalogued fix; compile()'s card has none to draw", () => {
    const d = { code: "E_INTENT_ROOM_MISSING", severity: "error", message: "No bedroom." } as const;
    const fix = ERROR_CATALOG.E_INTENT_ROOM_MISSING!.fix;
    const lead = `Fix: ${fix.slice(0, 20)}`;
    expect(renderErrorSvg("", [d])).toContain(lead);
    expect(renderCompileErrorSvg("", [d])).not.toContain("Fix:");
  });
});

// Card 3.19: the playground's compiler chunk serves `compileWithoutErrorCard` (src/compile-path.ts),
// `compile()` without the card, so the chunk carries neither the card's renderer nor the fix column.
describe("compileWithoutErrorCard (card 3.19)", () => {
  const SOURCES = [BROKEN, BROKEN_MULTI, VALID];
  /** The result as JSON, without the parse tree and the Scene (compared by the SVG drawn from it). */
  const facts = (r: object) => JSON.stringify({ ...r, ast: undefined, scene: undefined });

  it("is compile() with onError unset, field for field, whatever onError it is handed", () => {
    for (const src of SOURCES)
      for (const onError of [undefined, "svg"] as const) {
        const cardless = compileWithoutErrorCard(src, { noCache: true, onError });
        const plain = compile(src, { noCache: true });
        expect(facts(cardless)).toBe(facts(plain));
        expect(Object.keys(cardless)).toEqual(Object.keys(plain));
      }
  });

  it("an error leaves svg empty, and renderErrorSvg over its diagnostics is compile()'s card", () => {
    for (const src of [BROKEN, BROKEN_MULTI]) {
      const cardless = compileWithoutErrorCard(src, { onError: "svg", noCache: true });
      expect(cardless.svg).toBe("");
      expect(renderErrorSvg(src, cardless.diagnostics)).toBe(compile(src, { onError: "svg", noCache: true }).svg);
    }
  });

  it("ignores the deprecated `view`: the floor plan is drawn, and compile()'s memo keeps the two apart (RM9.447)", () => {
    clearCache();
    const plan = compileWithoutErrorCard(VALID, { view: "iso" });
    expect(plan).toBe(compile(VALID));
    const iso = compile(VALID, { view: "iso" });
    expect(iso.svg).toContain("<svg");
    expect(iso.svg).not.toBe(plan.svg);
    expect(compileWithoutErrorCard(VALID, { view: "iso" })).toBe(plan);
    clearCache();
  });

  it("shares compile()'s memo without poisoning it: the card stays compile()'s alone", () => {
    clearCache();
    // Cached under the key with onError unset, the key a cardless compile() shares.
    const first = compileWithoutErrorCard(BROKEN, { onError: "svg" });
    expect(compile(BROKEN)).toBe(first);
    expect(compile(BROKEN, { onError: "svg" }).svg).toContain("<svg");
    expect(compileWithoutErrorCard(BROKEN, { onError: "svg" }).svg).toBe("");
    clearCache();
    const carded = compile(BROKEN, { onError: "svg" });
    expect(carded.svg).toContain("<svg");
    expect(compileWithoutErrorCard(BROKEN, { onError: "svg" })).not.toBe(carded);
    clearCache();
  });
});
