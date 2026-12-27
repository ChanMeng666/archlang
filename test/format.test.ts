/**
 * T5.2 — `arch fmt` formatter.
 *
 * The formatter must be deterministic, idempotent, comment-preserving, and
 * semantics-preserving (formatting then compiling yields byte-identical output),
 * and it must wrap long point lists. It must never corrupt broken input.
 */

import { exampleNames, libNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, format, formatChecked, type FormatResult } from "../src/index.js";
import { trimBlanksEnd } from "../src/doc.js";
import { parse } from "../src/parser.js";
import { readsBack } from "../src/format.js";
import { planFromJson, planToJson } from "../src/plan-json.js";
import type { Theme } from "../src/theme.js";
import { DEFAULT_THEME, resolveStyleKey, STYLE_KEYS, STYLE_KINDS } from "../src/theme.js";
import { styleKeyFor } from "../src/theme-style-key.js";

const EXAMPLES = exampleNames();
const LIBS = libNames().map((f) => `lib/${f}`);
const ALL = [...EXAMPLES, ...LIBS.map((f) => f.replace("lib/", ""))];
const readExample = (name: string): string =>
  readFileSync(EXAMPLES.includes(name) ? `examples/${name}` : `examples/lib/${name}`, "utf8");

describe("T5.2 — formatter is idempotent", () => {
  for (const name of ALL) {
    it(`format(format(${name})) === format(${name})`, () => {
      const once = format(readExample(name));
      const twice = format(once);
      expect(twice).toBe(once);
    });
  }
});

/**
 * A blank right before a character a multiline `$` treats as a line end (CR, U+2028, U+2029):
 * the printer once stripped it as trailing whitespace, inside a string literal or comment.
 */
const BLANK_BEFORE_BREAK: Record<string, string> = {
  spaceCr: "A \rB",
  tabCr: "A\t\rB",
  spaceLs: "A \u2028B",
  spacePs: "A \u2029B",
};

describe("the sheet strings are a fixed point for ANY text (every title field, `notes`)", () => {
  // The lexer reads back only `\"`, `\\` and `\n`; any other control character must reach
  // the source raw, which `escapeStr` does and `JSON.stringify` does not (`\t` would come back
  // as `t`). The idempotence law above runs over the examples only, which hold none of these.
  const payloads: Record<string, string> = {
    tab: "A\t101",
    cr: "A\r101",
    soh: "A\u0001101",
    loneSurrogate: "A\ud83d101",
    quoteBackslash: 'A"\\101',
    braces: "A{1}01",
    newline: "A\n101",
    ...BLANK_BEFORE_BREAK,
  };
  const lit = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  for (const [name, v] of Object.entries(payloads)) {
    it(`${name}: format(format(x)) === format(x), and the value survives fmt and Plan JSON`, () => {
      const src = `plan "P" {\n  units mm\n  notes "${lit(v)}"\n  room id=r at (0,0) size 3000x3000\n  title { project "${lit(v)}" drawn_by "${lit(v)}" date "${lit(v)}" number "${lit(v)}" revision "${lit(v)}" }\n}\n`;
      const all = { project: v, drawnBy: v, date: v, number: v, revision: v };
      expect(parse(src).plan!.title).toMatchObject(all);
      const once = format(src);
      expect(format(once)).toBe(once);
      const p = parse(once).plan!;
      expect(p.title).toMatchObject(all);
      expect(p.notes).toEqual([v]);
      const back = planFromJson(planToJson(src).json);
      expect(back.ast?.title).toMatchObject(all);
    });
  }
});

describe("every string literal `fmt` quotes reads back as the same text (M.21)", () => {
  // `format()` once quoted the plan name, level names, zone labels, import specs, the older
  // title fields, `accTitle`/`accDescr`, `theme from` and theme/style values with
  // `JSON.stringify`, whose `\t`/`\r`/`\uXXXX` escapes the lexer reads back as other text;
  // and its printer stripped a blank before a CR/U+2028/U+2029 inside one.
  const payloads: Record<string, string> = {
    tab: "A\tB",
    cr: "A\rB",
    soh: "A\u0001B",
    unitSep: "A\u001fB",
    del: "A\u007fB",
    loneSurrogate: "A\ud83dB",
    newline: "A\nB",
    quoteBackslash: 'A"\\B',
    braces: "A{1}B",
    ...BLANK_BEFORE_BREAK,
  };
  const lit = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  for (const [name, v] of Object.entries(payloads)) {
    const q = `"${lit(v)}"`;
    it(`${name}: theme and style string values`, () => {
      const src =
        `plan "P" {\n  units mm\n  theme { font: ${q} }\n  style room { fill: ${q} }\n` +
        `  room id=r at (0,0) size 3000x3000\n}\n`;
      const read = (s: string) => {
        const p = parse(s).plan!;
        return { font: p.theme?.font, room: Object.values(p.styles?.room ?? {}) };
      };
      expect(read(src)).toEqual({ font: v, room: [v] });
      const once = format(src);
      expect(read(once)).toEqual({ font: v, room: [v] });
      expect(format(once)).toBe(once);
    });
    it(`${name}: plan name, level name, zone label, import spec (both forms), title, acc text`, () => {
      const src =
        `plan ${q} {\n  units mm\n  import ${q}: Unit\n  import ${q} as W\n  accTitle ${q}\n  accDescr ${q}\n` +
        `  level 1 ${q} {\n    zone west ${q} {\n      room id=r at (0,0) size 3000x3000\n    }\n  }\n` +
        `  title { project ${q} drawn_by ${q} date ${q} }\n}\n`;
      const read = (s: string) => {
        const { plan } = parse(s);
        const level = plan!.body.find((st) => st.kind === "level") as { name?: string; body: { kind: string }[] };
        const zone = level.body.find((st) => st.kind === "zone") as { label?: string };
        return {
          name: plan!.name,
          level: level.name,
          zone: zone.label,
          imports: plan!.imports.map((i) => [i.spec, i.wholeAs]),
          title: plan!.title,
          accTitle: plan!.accTitle,
          accDescr: plan!.accDescr,
        };
      };
      const want = {
        name: v,
        level: v,
        zone: v,
        imports: [
          [v, undefined],
          [v, "W"],
        ],
        title: { project: v, drawnBy: v, date: v },
        accTitle: v,
        accDescr: v,
      };
      expect(read(src)).toMatchObject(want);
      const once = format(src);
      expect(read(once)).toMatchObject(want);
      expect(format(once)).toBe(once);
    });
    it(`${name}: \`theme from\` path`, () => {
      const src = `plan "P" {\n  units mm\n  theme from ${q}\n  room id=r at (0,0) size 3000x3000\n}\n`;
      expect(parse(src).plan!.themeFrom).toBe(v);
      const once = format(src);
      expect(parse(once).plan!.themeFrom).toBe(v);
      expect(format(once)).toBe(once);
    });
  }
  for (const [name, v] of Object.entries(BLANK_BEFORE_BREAK)) {
    it(`${name}: a comment keeps the blank before the break`, () => {
      const src = `plan "P" {\n  units mm\n  # ${v}\n  room id=r at (0,0) size 3000x3000\n}\n`;
      expect(format(src)).toContain(`# ${v}\n`);
    });
    it(`${name}: a room label, a dim text and a list string keep the blank before the break`, () => {
      const q = `"${lit(v)}"`;
      const src =
        `plan "P" {\n  units mm\n  let xs = [${q}, "b"]\n  room id=r at (0,0) size 3000x3000 label ${q}\n` +
        `  dim (0,0)->(3000,0) offset 600 text ${q}\n}\n`;
      const once = format(src);
      expect(once).toContain(`let xs = [${q}, "b"]`);
      expect(once).toContain(`label ${q}`);
      expect(once).toContain(`text ${q}`);
      expect(format(once)).toBe(once);
    });
  }
  // A blank run that does not end its line must not cost quadratic time to strip (RR.17).
  it("a long blank run inside a string is kept, and the strip reads each character a bounded number of times", () => {
    const blanks = " ".repeat(10_000);
    const src = `plan "P" {\n  units mm\n  notes "A${blanks}B"\n  room id=r at (0,0) size 3000x3000\n}\n`;
    expect(format(src)).toContain(`"A${blanks}B"`);
    // Count the character reads on a line that a regex `/[ \t]+$/` would rescan once per blank.
    const counted = (s: string) => {
      let reads = 0;
      const line = {
        length: s.length,
        charCodeAt: (i: number) => {
          reads++;
          return s.charCodeAt(i);
        },
        slice: (a: number, b: number) => s.slice(a, b),
      } as unknown as string;
      return { out: () => trimBlanksEnd(line), reads: () => reads };
    };
    const inner = counted(`A${blanks}B`);
    inner.out();
    expect(inner.reads()).toBeLessThanOrEqual(1);
    const tail = counted(`A${blanks}\t`);
    expect(tail.out()).toBe("A");
    expect(tail.reads()).toBeLessThanOrEqual(blanks.length + 2);
  });
  // The read count above pins the helper; this pins its caller. A `/[ \t]+$/` (or any anchored or
  // quantified regex) run over the long line rescans the blank run once per blank. Only
  // fixed-character escapes may read a string as long as the run.
  it("format runs no quantified or anchored regex over a line holding a long blank run", () => {
    const blanks = " ".repeat(10_000);
    const src = `plan "P" {\n  units mm\n  notes "A${blanks}B"\n  room id=r at (0,0) size 3000x3000\n}\n`;
    const proto = RegExp.prototype as unknown as Record<PropertyKey, unknown>;
    const keys: PropertyKey[] = [
      Symbol.replace,
      Symbol.match,
      Symbol.matchAll,
      Symbol.split,
      Symbol.search,
      "exec",
      "test",
    ];
    const saved = keys.map((k) => proto[k] as (this: RegExp, ...a: unknown[]) => unknown);
    const scans: string[] = [];
    keys.forEach((k, n) => {
      proto[k] = function (this: RegExp, s: unknown, ...rest: unknown[]) {
        if (typeof s === "string" && s.length >= blanks.length) scans.push(this.source);
        return saved[n]!.call(this, s, ...rest);
      };
    });
    let out = "";
    try {
      out = format(src);
    } finally {
      keys.forEach((k, n) => {
        proto[k] = saved[n];
      });
    }
    expect(out).toContain(`"A${blanks}B"`);
    expect(scans.filter((re) => /[+*?$]/.test(re))).toEqual([]);
  });
  for (const tail of ["\r\r\n", "\r\r\r\n", "\r\r"]) {
    it(`a comment ending ${JSON.stringify(tail)} is a fixed point`, () => {
      const room = `  room id=r at (0,0) size 3000x3000\n`;
      const src = tail.endsWith("\n")
        ? `plan "P" {\n  units mm\n  # note${tail}${room}}\n`
        : `plan "P" {\n  units mm\n${room}}\n# note${tail}`;
      const once = format(src);
      expect(once).toContain("# note\n");
      expect(format(once)).toBe(once);
    });
  }
});

describe("T5.2 — formatter preserves comments", () => {
  for (const name of ALL) {
    it(`every comment in ${name} survives`, () => {
      const src = readExample(name);
      const out = format(src);
      // Each `#…` comment line in the source must appear in the output.
      const comments = src
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("#"));
      for (const c of comments) {
        const text = c.replace(/\r$/, "");
        expect(out).toContain(text);
      }
    });
  }
});

describe("T5.2 — formatter preserves semantics (format then compile)", () => {
  // A filesystem World so examples using `import` (resolved relative to the file)
  // render — paths like "lib/furniture.arch" sit under examples/.
  const world = {
    read: (p: string): string | null => {
      try {
        return readFileSync(`examples/${p}`, "utf8");
      } catch {
        return null;
      }
    },
  };
  for (const name of EXAMPLES) {
    it(`compile(${name}) === compile(format(${name}))`, () => {
      const src = readExample(name);
      const a = compile(src, { noCache: true, world }).svg;
      const b = compile(format(src), { noCache: true, world }).svg;
      expect(b).toBe(a);
      expect(a.length).toBeGreaterThan(0);
    });
  }
});

describe("T5.2 — formatter is deterministic", () => {
  it("format(x) === format(x)", () => {
    const src = readExample("studio.arch");
    expect(format(src)).toBe(format(src));
  });
});

describe("T5.2 — long point lists wrap cleanly", () => {
  it("a wall that exceeds the print width breaks one point per line", () => {
    const pts = Array.from({ length: 16 }, (_, i) => `(${i * 1000}, ${i * 500})`).join(" ");
    const src = `plan "Wrap" {\n  wall exterior thickness 200 { ${pts} close }\n}\n`;
    const out = format(src);
    // The wall body must be multi-line, with `close` on its own line.
    expect(out).toMatch(/wall exterior thickness 200 \{\n/);
    expect(out).toMatch(/\n {4}close\n/);
    // And it must still round-trip.
    expect(format(out)).toBe(out);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });

  it("a short wall stays on one line", () => {
    const src = 'plan "S" {\n  wall exterior thickness 200 { (0,0) (1000,0) close }\n}\n';
    const out = format(src);
    expect(out).toContain("{ (0, 0) (1000, 0) close }");
  });
});

describe("T5.2 — formatter never corrupts broken input", () => {
  it("returns source unchanged when it does not parse", () => {
    const broken = 'plan "B" {\n  room at (0,0) size\n  totally not valid !!!\n}\n';
    expect(format(broken)).toBe(broken);
  });

  it("preserves the `dims auto` directive (header setting must not be dropped)", () => {
    for (const mode of ["overall", "rooms", "walls", "all"]) {
      const src = `plan "P" { units mm dims auto ${mode} wall exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close } room id=r at (0,0) size 3000x3000 label "R" }`;
      const out = format(src);
      expect(out).toContain(`dims auto ${mode}`);
      expect(format(out)).toBe(out); // idempotent
    }
  });
});

describe("`style <kind> { … }` round-trips through the formatter", () => {
  // `plan.styles` stores CANONICAL Theme keys; the grammar only accepts the FRIENDLY
  // attribute. The formatter therefore has to invert the mapping, and once it did
  // not — it printed `wallStroke:` where the author wrote `stroke:`, so the SECOND format
  // emitted an empty block and the plan lost its colours. Both directions of the law are
  // asserted below, over STYLE_KEYS itself rather than a retyped copy, so a new kind or
  // attribute is covered the moment it is added to the table.

  /** A minimal plan carrying one `style <kind> { <attr>: <colour> }` block. */
  const planWith = (kind: string, attr: string, colour: string): string =>
    `plan "S" {\n  style ${kind} { ${attr}: "${colour}" }\n` +
    "  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n" +
    '  room id=r at (0,0) size 4000x3000 label "R"\n' +
    "  door id=d on w at 50% width 900\n" +
    "  window id=n on w at 20% width 1200\n" +
    "  column id=c at (2000,1500) size 300x300\n" +
    "  furniture id=f sink at (1000,1000) size 600x600\n" +
    "  stair id=s at (2500,200) size 1000x2400 dir up\n" +
    "  elevator id=e at (300,2000) size 900x900\n" +
    "  escalator id=x at (3000,200) size 900x2000 dir up\n" +
    "  dim (0,0)->(4000,0) offset 600\n" +
    "}\n";

  for (const kind of STYLE_KINDS) {
    for (const attr of Object.keys(STYLE_KEYS[kind]!)) {
      it(`style ${kind} { ${attr} } survives format and re-format`, () => {
        const src = planWith(kind, attr, "#123456");

        // 1. The source itself is clean — no W_UNKNOWN_STYLE_KEY, so the block is real.
        expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain("W_UNKNOWN_STYLE_KEY");

        const once = format(src);
        // 2. The printed key is a FRIENDLY one the parser accepts — never the canonical
        //    Theme key, and never an empty block.
        expect(once).toMatch(new RegExp(`style ${kind} {`));
        const printed = /^\s*(\w+): "#123456"$/m.exec(once)?.[1];
        expect(printed).toBeTruthy();
        expect(resolveStyleKey(kind, printed!)).toBe(STYLE_KEYS[kind]![attr]);

        // 3. Re-formatting is a fixpoint (the failure mode was a SECOND format emptying it).
        expect(format(once)).toBe(once);
        // 4. …and the round-tripped source still parses clean and renders identically.
        const after = compile(once, { noCache: true });
        expect(after.diagnostics.map((d) => d.code)).not.toContain("W_UNKNOWN_STYLE_KEY");
        expect(after.svg).toBe(compile(src, { noCache: true }).svg);
      });
    }
  }

  it("a style block's colour actually reaches the SVG after two formats", () => {
    // The strongest form of the bug: it was SILENT. Both the styled and unstyled plans
    // compiled clean, and only the pixels differed — so pin the ink, not just the text.
    const src = planWith("wall", "stroke", "#ff00ff");
    expect(compile(src, { noCache: true }).svg).toContain("#ff00ff");
    expect(compile(format(format(src)), { noCache: true }).svg).toContain("#ff00ff");
  });

  it("styleKeyFor is total over STYLE_KEYS and inverts resolveStyleKey", () => {
    for (const kind of STYLE_KINDS) {
      for (const [attr, themeKey] of Object.entries(STYLE_KEYS[kind]!)) {
        const back = styleKeyFor(kind, themeKey);
        // Total: every reachable Theme key has a friendly spelling for its kind…
        expect(back, `${kind}.${themeKey} has no friendly key`).not.toBeNull();
        // …and that spelling resolves to the SAME Theme key. `dim` maps two attributes
        // onto one key, so this is inversion up to equivalence, not identity of `attr`.
        expect(resolveStyleKey(kind, back!)).toBe(themeKey);
        expect(resolveStyleKey(kind, attr)).toBe(themeKey);
      }
    }
  });

  it("styleKeyFor refuses an unknown kind or an unreachable Theme key", () => {
    expect(styleKeyFor("nope", "wallStroke")).toBeNull();
    expect(styleKeyFor("constructor", "wallStroke")).toBeNull(); // prototype key
    expect(styleKeyFor("room", "wallStroke")).toBeNull(); // real key, wrong kind
    // A FRIENDLY key is not a Theme key. The cast is the assertion, not a workaround: the
    // parameter is `keyof Theme`, so this call is exactly the one TypeScript forbids — and
    // the runtime guard still has to refuse it, because `styleKeyFor`'s real callers hand it
    // keys read out of a `Partial<Theme>` at runtime, where the type is a claim rather than a
    // check. Removing the cast by widening the parameter would delete the type-level
    // protection every other caller relies on; removing the case would leave the guard
    // untested. Keep both.
    expect(styleKeyFor("dim", "stroke" as keyof Theme)).toBeNull();
  });

  it("theme { … } round-trips through every friendly alias", () => {
    // The sibling surface. It is SAFE — `resolveThemeKey` accepts the canonical key the
    // formatter prints — but that is a property to pin, not to assume, since it is the only
    // thing keeping `theme` out of the `style` failure above.
    for (const key of [
      ...Object.keys(DEFAULT_THEME),
      "background",
      "wall",
      "wallFill",
      "wallHatch",
      "room",
      "furniture",
      "door",
      "window",
    ]) {
      const v = key === "lineWeight" ? "1.5" : key === "font" ? '"Georgia, serif"' : '"#123456"';
      const src = `plan "T" {\n  theme { ${key}: ${v} }\n  wall exterior thickness 200 { (0,0) (3000,0) }\n}\n`;
      const once = format(src);
      expect(format(once), `theme { ${key} } is not a fixpoint`).toBe(once);
      expect(compile(once, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain("W_UNKNOWN_THEME_KEY");
      expect(compile(once, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    }
  });
});

describe("fmt keeps references and theme layers (RM9.632)", () => {
  const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
  const roundTrip = (src: string) => {
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(formatChecked(once.formatted)).toEqual(once);
    const before = compile(src);
    expect(before.diagnostics).toEqual([]);
    expect(before.svg).not.toBe("");
    const after = compile(once.formatted);
    expect(after.diagnostics).toEqual([]);
    expect(after.svg).toBe(before.svg);
    return { text: once.formatted, svg: after.svg };
  };

  it.each(["swing: (out)", "swing: (out), hinge: (right)", "hinge: (right), swing: (out)"])(
    "keeps %s distinct from literal door settings",
    (args) => {
      const wall = "wall id=w exterior thickness 100 { (0,0) (5000,0) }";
      const door = "door on w at center width 800";
      const set = `set door(${args})`;
      const { text, svg } = roundTrip(plan('let out = "in"', 'let right = "left"', set, wall, door));
      expect(text).toContain(set);
      expect(svg).toBe(compile(plan(wall, `${door} swing in hinge left`)).svg);
      expect(svg).not.toBe(compile(plan(wall, `${door} swing out`)).svg);
    },
  );

  it("still prints literal defaults as bare words", () => {
    const set = "set door(swing: out, hinge: right)";
    const { text } = roundTrip(
      plan(set, "wall id=w exterior thickness 100 { (0,0) (5000,0) }", "door on w at center width 800"),
    );
    expect(text).toContain(set);
  });

  const from = 'theme from "#123456"';
  const base = "theme blueprint";
  const keys = 'theme { background: "#ef1234" }';
  for (const layers of [[from], [base], [keys], [from, keys], [keys, from], [base, from], [from, base, keys]]) {
    it(`prints the authored layers of ${layers.join(" + ")}`, () => {
      const { text, svg } = roundTrip(plan(...layers, "room id=r at (0,0) size 2000x3000"));
      expect(text.includes(from)).toBe(layers.includes(from));
      expect(text.includes(base)).toBe(layers.includes(base));
      expect(svg.includes('fill="#ef1234"')).toBe(layers.includes(keys));
    });
  }
});

describe("fmt verifies statement boundaries after hoisting settings (RM9.632)", () => {
  const column = "{ column at (3000,3000) size 200x200 }";
  const room = "room id=r at (0,0) size 5000x5000";
  it.each([
    [`component rotate(a) ${column}\n${room}`, "furniture bed at (1000,1000) size 1500x2000", "rotate(90)"],
    [
      `component sill(a) ${column}\nwall exterior thickness 200 { (0,0) (6000,0) }`,
      "window at (2000,0) width 1200",
      "sill(900)",
    ],
    [`component bath() ${column}`, `${room} uses living`, "bath()"],
    [`component left() ${column}`, "outdoor balcony at (0,0) size 2000x2000 rail top", "left()"],
    [`component left() ${column}`, "void at (0,0) size 2000x2000 rail top", "left()"],
    [`component c() ${column}\nlet mirror = 1`, "place c() as a at (0,0)", "mirror = 2"],
  ])("retains a separating setting for %s, %s and %s", (defs, before, next) => {
    const src = ['plan "P" {', defs, before, "north up", next, "}"].join("\n");
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(once.formatted).toContain(`\n  north up\n  ${next}\n`);
    expect(formatChecked(once.formatted)).toEqual(once);
    const svg = compile(src).svg;
    expect(svg).not.toBe("");
    expect(compile(once.formatted).svg).toBe(svg);
  });

  it("refuses if joining target lines changes the same number of statements even with settings in place", () => {
    const src = [
      'plan "P" {',
      room,
      "room id=show at (5000,0) size 5000x5000",
      "room id=route at (10000,0) size 5000x5000",
      "room id=ped at (15000,0) size 5000x5000",
      "room id=b at (20000,0) size 5000x5000",
      "keep equal width r b show\nroute ped",
      "}",
    ].join("\n");
    const original = parse(src);
    const joined = parse(src.replace("show\nroute", "show route"));
    expect(original.diagnostics).toEqual([]);
    expect(joined.diagnostics).toEqual([]);
    expect(joined.plan?.body.length).toBe(original.plan?.body.length);
    expect(joined.plan?.showRoutes).toEqual(["ped"]);
    expect(original.plan?.showRoutes).toBeUndefined();
    const once = formatChecked(src);
    expect(once).toMatchObject({ parsed: false, formatted: src, diagnostics: [{ code: "E_PARSE" }] });
    expect(format(src, { checked: true })).toMatchObject({ parsed: false, refusal: "readback", formatted: src });
    expect(formatChecked(once.formatted)).toEqual(once);
    const svg = compile(src).svg;
    expect(svg).not.toBe("");
    expect(compile(once.formatted).svg).toBe(svg);
  });
});

describe("semantic read-back (RM9.632)", () => {
  const plan = (body: string) => `plan "P" {\n${body}\n}`;
  const room = "room id=r at (0,0) size 5000x5000";
  const wall = "wall id=w exterior thickness 100 { (0,0) (5000,0) (5000,5000) (0,5000) close }";
  const place = "component c() {column at (2000,2000) size 300x300}\nplace c() as a at (0,0)";
  const fence = "fence picket { (0,0) arc (3000,3000) radius 3000 }";
  const bed = "furniture bed at (0,0) size 1500x2000 clear front 500";
  const roundTrip = (body: string) => {
    const src = plan(body);
    const result = formatChecked(src);
    expect(result.parsed, src).toBe(true);
    expect(formatChecked(result.formatted)).toEqual(result);
    const svg = compile(src).svg;
    expect(svg, src).not.toBe("");
    expect(compile(result.formatted).svg).toBe(svg);
    return result.formatted;
  };

  // Use two independently authored sources, never the printer itself as the oracle.
  it.each([
    [true, `${place} rotate 0`, place],
    [true, "grid 0", ""],
    [true, "theme {}", ""],
    [true, "keep fixed r.left at 0", "keep fixed r.left at 0 hard"],
    [true, "keep site coverage max 50%", "keep site coverage max 50% advisory"],
    [true, "let d = 4m", "# moved\nlet d = 4000"],
    [true, "axes { x at 0 y at 1 }", "axes { y at 1 x at 0 }"],
    [true, 'notes "One" "Two"', 'notes "One"\nnotes "Two"'],
    [true, fence, "# moved\n" + fence],
    [true, bed + " clear front 900", "# moved\n" + bed + " clear front 900"],
    [false, place, `${place} rotate 90`],
    [false, "furniture bed at (0,0)", "furniture bed at (0,0) rotate 0"],
    [false, "keep fixed r.left at 0", "keep fixed r.left at 0 soft"],
    [false, fence, "fence picket { (0,0) (3000,3000) }"],
    [false, bed, bed + " clear front 900"],
    [false, "axes { x at 0 }", "axes { x at 1 }"],
    [false, 'theme from "#123456"', 'theme from "#123457"'],
    [false, 'theme { background: "#123456" }', "theme {}"],
    [false, 'style room { fill: "#123456" }', 'style room { fill: "#654321" }'],
    [false, 'notes "One" "Two"', 'notes "Two" "One"'],
    [false, 'title { project "A" }', 'title { project "B" }'],
    [false, "height 2600", "height 2601"],
    [false, "north up", ""],
    [false, "north up", "north right"],
    [false, "show route ped", "show route fire"],
    [false, 'sheet text { total "A" }', 'sheet text { total "B" }'],
    [false, "component c() {let x = 1}", "component c() {let x = 2}"],
    [false, 'import "a.arch": C', 'import "b.arch": C'],
  ] as const)("equivalent %s for %s and %s", (equal, left, right) => {
    const a = parse(plan(left));
    const b = parse(plan(right));
    expect(a.diagnostics).toEqual([]);
    expect(b.diagnostics).toEqual([]);
    expect(readsBack(a.plan!, plan(right))).toBe(equal);
    expect(readsBack(b.plan!, plan(left))).toBe(equal);
  });

  it("the lazy Format entry reports invalid input and returns canonical text on success", () => {
    const invalid = 'plan "P" {';
    expect(format(invalid, { checked: true })).toMatchObject({ parsed: false, refusal: "parse", formatted: invalid });
    const source = plan("grid 0");
    const plain: string = format(source);
    const checked: FormatResult = format(source, { checked: true });
    expect(plain).toBe('plan "P" {\n  units mm\n}\n');
    expect(checked).toEqual({
      parsed: true,
      diagnostics: [],
      formatted: 'plan "P" {\n  units mm\n}\n',
    });
  });

  it("drops only the identity rotation on a placed instance", () => {
    const text = roundTrip(place + " rotate 0 mirror x");
    expect(text).toContain("place c() as a at (0, 0) mirror x");
    expect(text).not.toContain("rotate");
    expect(roundTrip(place + " rotate 90")).toContain("rotate 90");
  });

  it.each(["grid 0", "theme {}"])("omits the empty setting %s as before", (setting) => {
    expect(roundTrip(setting)).toBe('plan "P" {\n  units mm\n}\n');
  });

  it.each([
    [room, "size 5000x5000\n}"],
    [wall + "\n" + room + "\nwindow on r.top width 500", "window on r.top width 500"],
    ["wall exterior thickness 100 { (0,0) (2000,0) }", "(2000, 0) }"],
    ["fence { (0,0) (3000,3000) }", "fence picket { (0, 0) (3000, 3000) }"],
    ["dim (0,0)->(3000,0)", "offset 300"],
    ["site { street south }", "hemisphere north"],
    ["north hidden", "north up hidden"],
    ["paper A4", "paper A4 landscape"],
    ["dims auto", "dims auto all"],
    ["schedule rooms", "schedule rooms\n}"],
    ["legend", "legend\n}"],
    ["axes {}", "axes { }"],
    ["title {}", "title { }"],
  ])("preserves the canonical default for %s", (src, expected) => {
    expect(roundTrip(src)).toContain(expected);
  });

  it.each([
    [fence, "E_FENCE_CURVED"],
    ["fence { (0,0) arc (1000,1000) radius 1000 cw\n# second\narc (2000,0) radius 1000 ccw }", "E_FENCE_CURVED"],
    [bed + " clear front 900", "E_FURN_CLEAR"],
    [bed + " clear sides 200 clear sides 300", "E_FURN_CLEAR"],
  ])("keeps the original rejected clauses of %s", (body, code) => {
    const src = plan(body);
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(once.formatted).toContain(body);
    expect(formatChecked(once.formatted)).toEqual(once);
    const before = compile(src);
    const after = compile(once.formatted);
    expect(before.diagnostics.map((d) => d.code)).toContain(code);
    expect(after.diagnostics.map((d) => d.code)).toEqual(before.diagnostics.map((d) => d.code));
    expect(after.svg).toBe(before.svg);
  });
});
