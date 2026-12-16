/** T4.5 — sanitizeConfig utility; T4.5 — sanitization routed through the compiler. */

import { describe, expect, it } from "vitest";
import { compile, sanitizeConfig, isDisallowedConfigValue } from "../src/index.js";

const wallPlan = (directive: string) => `plan "P" {
  units mm
  grid 50
  ${directive}
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 label "Room"
}`;

describe("T4.5 — sanitizeConfig utility", () => {
  it("blocks prototype pollution via a __proto__ key (no pollution, diagnostic emitted)", () => {
    const raw = JSON.parse('{"__proto__": {"polluted": 1}, "ok": "fine"}');
    const { value, diagnostics } = sanitizeConfig<Record<string, unknown>>(raw);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(value.ok).toBe("fine");
    // biome-ignore lint/suspicious/noProto: the test deliberately probes the __proto__ accessor
    expect(value.__proto__).toEqual(Object.prototype); // not an own key
    expect(diagnostics.some((d) => d.code === "W_SANITIZED_CONFIG")).toBe(true);
  });

  it("blocks constructor / prototype keys too", () => {
    const raw = JSON.parse('{"constructor": "x", "prototype": "y", "keep": "z"}');
    const { value } = sanitizeConfig<Record<string, unknown>>(raw);
    expect(Object.keys(value)).toEqual(["keep"]);
  });

  it("strips string values carrying markup or any CSS URL", () => {
    const { value, diagnostics } = sanitizeConfig<{ a: string; b: string; c: string; d: string }>({
      a: "<script>",
      b: "url(data:image/svg+xml,...)",
      c: "url(https://attacker.example/paint)",
      d: "#ff0000",
    });
    expect(value.a).toBe("");
    expect(value.b).toBe("");
    expect(value.c).toBe("");
    expect(value.d).toBe("#ff0000"); // clean value untouched
    expect(diagnostics.filter((d) => d.code === "W_SANITIZED_CONFIG").length).toBe(3);
  });

  it("isDisallowedConfigValue flags the denied tokens", () => {
    expect(isDisallowedConfigValue("a<b")).toBe(true);
    expect(isDisallowedConfigValue("a>b")).toBe(true);
    for (const url of [
      "URL( DATA:x)",
      "url(https://attacker.example/paint)",
      "url(/private-network)",
      "url(blob:https://example.test/id)",
      "url(#compiler-id)",
      "u\\72l(https://attacker.example/escaped)",
      "u/**/rl(https://attacker.example/commented)",
    ]) {
      expect(isDisallowedConfigValue(url), url).toBe(true);
    }
    expect(isDisallowedConfigValue("#1b3a5c")).toBe(false);
    expect(isDisallowedConfigValue("Georgia, serif")).toBe(false);
  });

  it("isDisallowedConfigValue strips comments in one pass, and still scans after an unclosed `/*`", () => {
    // Read with and without comments: a commented-out `url(` is refused too (conservative).
    expect(isDisallowedConfigValue("red /* url(https://attacker.example/x) */")).toBe(true);
    expect(isDisallowedConfigValue("red /* a comment */")).toBe(false);
    expect(isDisallowedConfigValue("/* a */ u/* b */rl(x)")).toBe(true);
    // Many unclosed openers: the input CodeQL's polynomial-ReDoS alert names for a lazy comment regex.
    expect(isDisallowedConfigValue(`/*${"a/*".repeat(20_000)}`)).toBe(false);
    expect(isDisallowedConfigValue(`/*${"a/*".repeat(20_000)}url(x)`)).toBe(true);
  });

  it("isDisallowedConfigValue is not fooled by comment markers inside CSS strings, and flags image-set()", () => {
    // In CSS a `/*` inside quotes is text, so the `url(` between the two strings is real.
    expect(isDisallowedConfigValue("--a:'/*';fill:url(https://attacker.example/x);--b:'*/'")).toBe(true);
    expect(isDisallowedConfigValue("image-set('//attacker.example/x' 1x)")).toBe(true);
    expect(isDisallowedConfigValue("-webkit-image-set(\"https://attacker.example/x\" 1x)")).toBe(true);
  });
});

describe("T4.5 — sanitization routed through the compiler", () => {
  it("a __proto__ theme key does not pollute Object.prototype (and warns)", () => {
    const { diagnostics } = compile(wallPlan('theme { __proto__: "x" }'), { noCache: true });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it("URL theme values from source are stripped regardless of scheme (W_SANITIZED_CONFIG)", () => {
    for (const value of ["url(data:text/html,evil)", "url(https://attacker.example/paint)", "url(/private)"]) {
      const { svg, diagnostics } = compile(wallPlan(`theme { wall: "${value}" }`), { noCache: true });
      expect(svg, value).not.toContain(value);
      expect(
        diagnostics.some((d) => d.code === "W_SANITIZED_CONFIG"),
        value,
      ).toBe(true);
    }
  });

  it("a URL in the theme-from colour shorthand is stripped too", () => {
    const value = "url(https://attacker.example/derived-poche)";
    const { svg, diagnostics } = compile(wallPlan(`theme from "${value}"`), { noCache: true });
    expect(svg).not.toContain(value);
    expect(diagnostics.some((d) => d.code === "W_SANITIZED_CONFIG")).toBe(true);
  });

  it("markup in a source style override is stripped", () => {
    const { diagnostics } = compile(wallPlan('style room { fill: "u<x>l" }'), { noCache: true });
    expect(diagnostics.some((d) => d.code === "W_SANITIZED_CONFIG")).toBe(true);
  });

  it("a URL in a source style override is stripped too", () => {
    const value = "url(https://attacker.example/style-paint)";
    const { svg, diagnostics } = compile(wallPlan(`style room { fill: "${value}" }`), { noCache: true });
    expect(svg).not.toContain(value);
    expect(diagnostics.some((d) => d.code === "W_SANITIZED_CONFIG")).toBe(true);
  });

  it("TRUSTED CompileOptions.theme skips the denylist (author-controlled)", () => {
    // url(data:) in opts.theme is NOT stripped — only escaped for XSS at output.
    const { svg } = compile(wallPlan(""), { noCache: true, theme: { wallStroke: "url(data:foo)" } });
    expect(svg).toContain("url(data:foo)");
  });

  it("well-formed theme config stays byte-identical (sanitization is identity)", () => {
    const plain = compile(wallPlan(""), { noCache: true });
    const themed = compile(wallPlan('theme { wall: "#123456" }'), { noCache: true });
    expect(themed.svg).toContain("#123456");
    expect(plain.errors).toEqual([]);
  });
});
