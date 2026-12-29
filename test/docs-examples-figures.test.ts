/**
 * The Examples-page gate — every claim on `/examples` that a machine can answer is
 * re-derived from the plan the section is about.
 *
 * `docs-site/examples.md` opens with a promise: *"Every figure quoted below comes from
 * `arch describe --json` on the file itself, so the prose and the drawing cannot
 * disagree."* Nothing enforced it, and the promise went false in eleven places.
 * This is the repo's documented drift class (a hand-typed self-description going stale
 * while every gate stays green), and the fix for that class is to EXECUTE the
 * documentation rather than proofread it.
 *
 * ## The audit's own lesson: the page's failure mode is PROVENANCE as much as arithmetic
 *
 * Of the eleven drifts found, only six were wrong numbers. The rest were **right values
 * presented as the wrong kind of fact** — `two-storey` and `gallery-l` were quoted at a
 * `scale 1:N` in inline code, as if the source wrote it, when both files declare only
 * `paper` and the denominator is AUTO-FITTED (`describe().sheet.scale_auto: true`, the flag
 * that exists precisely so a consumer can tell the two apart); the transit hall credited a
 * `for` loop with nine openings where it punches eight — and two were stale claims about
 * TOOL STATE rather than about geometry at all (`arch validate --strict` called clean on a
 * plan whose own header names a deliberate warning; two lint warnings claimed where one has
 * since been fixed away). A gate that only re-derives counts would have caught two of the
 * eleven. So this file checks three kinds of claim, not one.
 *
 * ## 1. Headline figures
 *
 * Each `### <heading>` section ends in an `<ArchLive :src="EXAMPLES['<name>']" …/>` widget,
 * which names the example the section is about — a mechanical link, not a guess. Inside a
 * section, every **bold** run that STARTS with a figure shape is re-derived from
 * `describe()`:
 *
 *     **11 rooms, 196.54 m²**                  rooms + floor area
 *     **7 rooms, 90.72 m², 6 doors, 6 windows** rooms + area + doors + windows
 *     **3 rooms and 48.75 m²**                  ("and" is the page's other joiner)
 *     **4 doors and 4 windows**                 openings quoted on their own
 *
 * Anchoring at the START of a bold run is what keeps the false-positive rate at zero: a
 * span like `**220.7 m² of ground**`, `**page 1 — the ground floor**` or `**132 m²**` does
 * not begin with a count and is simply not a claim this gate reads.
 *
 * ## 2. Provenance — a value quoted as SOURCE SYNTAX must be source syntax
 *
 * An inline-code `` `scale 1:N` `` is a quotation of what the file says, so the file must
 * literally say it: the gate greps the `.arch` for a `scale 1:N` statement. That is a
 * text-level check with no judgement in it, and it is the one that catches an auto-fitted
 * denominator being passed off as an authored one. Likewise an inline `` `paper <SIZE>
 * [<orientation>]` `` is checked against `describe().sheet`.
 *
 * NOTE THE ASYMMETRY, IT IS DELIBERATE: this direction only. The page may say less than the
 * file (a section need not quote a scale at all); it may not say something the file does
 * not. Bare prose scales ("A2 at 1:100", "halve that to 1:100") are NOT read — only inline
 * code, which is the page's own convention for quoting syntax.
 *
 * ## 3. Tool state — a claim about what `lint`/`validate` say
 *
 * "`arch lint` raises three warnings", "lint-clean", "`arch validate` is clean",
 * "`arch validate --strict` reports exactly one warning" all have a machine answer.
 * `validate` is `resolvePlan()`'s diagnostics plus `lint()`'s — `cmdValidate` in
 * `src/cli/commands-analyze.ts` says so in a comment, and that `resolvePlan()` yields
 * exactly `compile()`'s — so both are reachable in-process without spawning the CLI 27
 * times.
 *
 * ## What is still NOT gated
 *
 * Footprints ("a 10 × 8 m footprint"), most per-level figures and dimensions quoted in
 * running prose. They sit where a number can be a
 * counterfactual ("its box would claim 168") or a worked example ("halve that to 1:100"),
 * and a gate that fires on prose is one that gets widened until it stops firing at all.
 * They stay a review item.
 *
 * ## 4. The counts a reader found stale (card RM9.542)
 *
 * Zone subtotals written `name (N rooms, A m²)`, the furnished flat's pieces and families, the
 * garden house's surfaces and kinds (this page and `docs/language-reference.md`), the studio and
 * relational excerpts of `docs/analysis.md`, and the exit codes `docs-site/agents.md` and `llms.txt` list.
 *
 * A multi-storey plan's headline figures are its LEVEL 1 figures, which is what
 * `describe()` returns and what the live widget draws — the page says so in its preamble.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { compile, describe as describePlan, lint, resolvePlan, type RRoof } from "../src/index.js";
import { buildManifest } from "../src/manifest.js";
import { exampleNames } from "./helpers/corpus.js";

const PAGE = "docs-site/examples.md";

/** One `### …` section of the page, with the example its `<ArchLive>` widget names. */
interface Section {
  heading: string;
  example: string;
  body: string;
}

/** The figures one bold run claims. `undefined` means the run did not quote that one. */
interface Claim {
  text: string;
  rooms?: number;
  areaM2?: number;
  doors?: number;
  windows?: number;
}

/**
 * Split the page into `### <heading>` sections and attach each one's example.
 *
 * A section with no `<ArchLive>` widget names no plan, so there is nothing to derive from
 * and it is dropped — but the count of sections that DO carry one is asserted below, so a
 * widget quietly disappearing cannot silently shrink this gate's coverage.
 */
function sections(): Section[] {
  const md = readFileSync(PAGE, "utf8");
  const out: Section[] = [];
  const parts = md.split(/^### /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    const heading = part.slice(0, nl).trim();
    const body = part.slice(nl + 1);
    const widget = /<ArchLive\s+:src="EXAMPLES\['([^']+)'\]"/.exec(body);
    if (widget) out.push({ heading, example: widget[1]!, body });
  }
  return out;
}

/**
 * Every bold run in a section, with its newlines folded to single spaces — the page wraps
 * at ~90 columns, so `**11 rooms, 163 m²,\n10 doors, 15 windows**` is one claim split
 * across two source lines.
 */
function boldRuns(body: string): string[] {
  return [...body.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]!.replace(/\s+/g, " ").trim());
}

/** `12 rooms` / `12 rooms,` / `12 rooms and` — the count joined to whatever follows. */
const ROOMS = String.raw`^(\d+) rooms?\b`;
const JOIN = String.raw`(?:,| and)\s*`;
const AREA = String.raw`([\d.]+) m²`;
const DOORS = String.raw`(\d+) doors?`;
const WINDOWS = String.raw`(\d+) windows?`;

const ROOMS_FIRST = new RegExp(`${ROOMS}${JOIN}${AREA}(?:${JOIN}${DOORS})?(?:${JOIN}${WINDOWS})?`, "u");
const OPENINGS_ONLY = new RegExp(`^${DOORS}${JOIN}${WINDOWS}`, "u");

/** Parse one bold run into a claim, or `null` when it does not open with a figure. */
function parseClaim(text: string): Claim | null {
  const rf = ROOMS_FIRST.exec(text);
  if (rf) {
    return {
      text,
      rooms: Number(rf[1]),
      areaM2: Number(rf[2]),
      ...(rf[3] === undefined ? {} : { doors: Number(rf[3]) }),
      ...(rf[4] === undefined ? {} : { windows: Number(rf[4]) }),
    };
  }
  const oo = OPENINGS_ONLY.exec(text);
  if (oo) return { text, doors: Number(oo[1]), windows: Number(oo[2]) };
  return null;
}

// @ts-expect-error — the root typecheck has no allowJs, so it has no declarations for it.
const where = (await import("../playground/scripts/example-rows.mjs")) as {
  standaloneFile(repo: string, name: string): string;
};
/** The plan a widget names: a top-level example, or a showcase plan as the widget compiles it (card SR2). */
const sourceOf = (example: string) => readFileSync(where.standaloneFile(".", example), "utf8");

/** `describe()` on an example, by the name the page's widget uses. */
function facts(example: string) {
  const src = sourceOf(example);
  const res = compile(src);
  expect(
    res.diagnostics.filter((d) => d.severity === "error"),
    `examples/${example}.arch does not compile — the Examples page quotes figures from it.`,
  ).toEqual([]);
  return describePlan(src);
}

/** Inline-code spans (`` `…` ``) in a section, newlines folded like the bold runs. */
function codeSpans(body: string): string[] {
  return [...body.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]!.replace(/\s+/g, " ").trim());
}

const WORD_NUMBERS: Record<string, number> = {
  no: 0,
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
};
/**
 * "three" / "3" → 3. The alternation below is built FROM {@link WORD_NUMBERS}, so a word
 * this regex can capture is always a word the map holds — but the `??` keeps the function
 * total for a caller that does not go through `NUM`, rather than returning `undefined` and
 * comparing it to a count (which would pass silently).
 */
const countOf = (w: string): number => (/^\d+$/.test(w) ? Number(w) : (WORD_NUMBERS[w.toLowerCase()] ?? Number.NaN));
const NUM = `(${Object.keys(WORD_NUMBERS).join("|")}|\\d+)`;

/**
 * What `arch validate` reports: `resolvePlan()`'s diagnostics plus `lint()`'s. Restated
 * from `cmdValidate` in `src/cli/commands-analyze.ts`, whose own comment records that
 * `resolvePlan` yields exactly `compile()`'s diagnostics — which is what makes the set
 * reachable in-process instead of by spawning the CLI once per example.
 */
const validateDiags = (src: string) => [...compile(src).diagnostics, ...lint(src)];

suite("docs-site/examples.md quotes figures the compiler agrees with", () => {
  const secs = sections();

  it("every section is linked to an example by its own <ArchLive> widget", () => {
    // The page is a tour of every publishable example; if this number moves, a section
    // was added or removed and the figure sweep below has to have followed it.
    // 28 since the Issued Sheet section (`sheet-notes`) was added; 31 with the office, cafe and classroom;
    // 32 with the Apartment Remodel (B3b); 33 with the Turning Stair (S2); 34 with the Resizable
    // Flat (P4, the knobs example); 35 with the Courtyard Family House (RM8.5); 49 with the
    // fourteen plans of the showcase set (card SR2, `examples/showcase/`); 50 with the Ferry Terminal
    // (card SR2c), the showcase plan that rides an escalator.
    expect(secs.length).toBe(50);
    expect(new Set(secs.map((s) => s.example)).size).toBe(secs.length);
  });

  it("links each top-level plan without a live editor to its file in the repository", () => {
    const live = new Set(secs.map((s) => `${s.example}.arch`));
    const missing = exampleNames().filter((f) => !live.has(f));
    const intro = readFileSync(PAGE, "utf8").split("<PagePictures")[0]!;
    const links = intro.matchAll(
      /\[`([\w-]+\.arch)`\]\(https:\/\/github\.com\/chanmeng666\/archlang\/blob\/main\/examples\/\1\)/g,
    );
    expect(Array.from(links, (m) => m[1]).sort()).toEqual(missing);
  });

  it("every headline figure re-derives from describe() on the file the section is about", () => {
    const wrong: string[] = [];
    let checked = 0;
    for (const sec of secs) {
      const claims = boldRuns(sec.body)
        .map(parseClaim)
        .filter((c): c is Claim => c !== null);
      if (claims.length === 0) continue;
      const d = facts(sec.example);
      const actual = {
        rooms: d.totals.rooms,
        areaM2: d.totals.floor_area_m2,
        doors: d.totals.doors,
        windows: d.totals.windows,
      };
      for (const claim of claims) {
        for (const key of ["rooms", "areaM2", "doors", "windows"] as const) {
          const said = claim[key];
          if (said === undefined) continue;
          checked++;
          if (said !== actual[key]) {
            wrong.push(
              `${PAGE} § ${sec.heading} (examples/${sec.example}.arch): claims ${key}=${said}, ` +
                `describe() reports ${actual[key]} — in "**${claim.text}**"`,
            );
          }
        }
      }
    }
    // A gate that can pass by matching nothing is worth nothing: the page quotes rooms and
    // an area for all 27 sections, plus doors/windows for most of them.
    expect(checked, "the figure parser matched nothing — its regexes have drifted from the page").toBeGreaterThan(80);
    expect(wrong.join("\n")).toBe("");
  }, 30_000);

  it("a `scale`/`paper` quoted as source syntax IS that file's source syntax", () => {
    const wrong: string[] = [];
    let checked = 0;
    for (const sec of secs) {
      const src = sourceOf(sec.example);
      for (const span of codeSpans(sec.body)) {
        const scale = /^scale 1:(\d+)$/.exec(span);
        if (scale) {
          checked++;
          // The file must literally declare it. `two-storey` and `gallery-l` were both
          // quoted at a scale they do not write — they declare only `paper`, and the
          // denominator is auto-fitted (`describe().sheet.scale_auto: true`).
          const authored = new RegExp(String.raw`^\s*scale\s+1:${scale[1]}\s*(?:#.*)?$`, "m").test(src);
          if (!authored) {
            const sheet = facts(sec.example).sheet;
            wrong.push(
              `${PAGE} § ${sec.heading} quotes \`${span}\` as source syntax, but ` +
                `examples/${sec.example}.arch declares no such statement` +
                (sheet
                  ? ` — its sheet reports 1:${sheet.scale_denominator}, scale_auto: ${sheet.scale_auto}` +
                    (sheet.scale_auto ? " (AUTO-FITTED, not authored — say so instead)" : "")
                  : ""),
            );
          }
          continue;
        }
        const paper = /^paper ([A-Z]\d)(?: (landscape|portrait))?$/.exec(span);
        if (paper) {
          checked++;
          const sheet = facts(sec.example).sheet;
          if (!sheet) {
            wrong.push(
              `${PAGE} § ${sec.heading} quotes \`${span}\`, but examples/${sec.example}.arch declares no sheet at all`,
            );
          } else if (sheet.paper !== paper[1] || (paper[2] !== undefined && sheet.orientation !== paper[2])) {
            wrong.push(
              `${PAGE} § ${sec.heading} quotes \`${span}\`, but describe().sheet is ` +
                `${sheet.paper} ${sheet.orientation}`,
            );
          }
        }
      }
    }
    // 12 inline `scale 1:N` spans and 6 inline `paper …` spans at the time of writing.
    expect(checked, "the provenance parser matched nothing — the page's quoting style has changed").toBeGreaterThan(12);
    expect(wrong.join("\n")).toBe("");
  });

  it("a claim about what `lint`/`validate` say matches what they say", () => {
    const wrong: string[] = [];
    let checked = 0;
    const say = (sec: Section, claim: string, said: number, actual: number) => {
      checked++;
      if (said !== actual) {
        wrong.push(
          `${PAGE} § ${sec.heading} (examples/${sec.example}.arch) claims ${claim} = ${said}, ` +
            `but the tool reports ${actual}`,
        );
      }
    };
    for (const sec of secs) {
      const body = sec.body.replace(/\s+/g, " ");
      const src = sourceOf(sec.example);
      const lintDiags = lint(src);

      for (const m of body.matchAll(
        new RegExp(String.raw`\`arch(?:lang)? lint\`(?: still)? raises (?:exactly )?${NUM} warnings?`, "g"),
      )) {
        say(sec, `\`arch lint\` raises ${m[1]} warnings`, countOf(m[1]!), lintDiags.length);
      }
      // "It is **lint-clean** under the default profile" — the studio's standing claim.
      for (const _ of body.matchAll(/\blint-clean\b/g)) say(sec, "lint-clean", 0, lintDiags.length);

      const vd = validateDiags(src);
      for (const _ of body.matchAll(/`arch(?:lang)? validate` is clean/g)) {
        say(sec, "`arch validate` is clean (errors)", 0, vd.filter((d) => d.severity === "error").length);
      }
      for (const m of body.matchAll(
        new RegExp(String.raw`\`arch(?:lang)? validate --strict\` reports (?:exactly )?${NUM} warnings?`, "g"),
      )) {
        say(
          sec,
          `\`arch validate --strict\` reports ${m[1]} warnings`,
          countOf(m[1]!),
          vd.filter((d) => d.severity === "warning").length,
        );
      }
    }
    // Five such claims on the page today; a drop to zero means the phrasings moved.
    expect(checked, "the tool-state parser matched nothing — the page's phrasings have changed").toBeGreaterThan(4);
    expect(wrong.join("\n")).toBe("");
  }, 60_000);
});

suite("figures quoted beside the headline ones (card RM9.542)", () => {
  /** A document with its line breaks folded, so a sentence that wraps is one string. */
  const flat = (file: string) => readFileSync(file, "utf8").replace(/\s+/g, " ");
  /** The one match of `re` in `text`; a sentence that was reworded fails here instead of being skipped. */
  const only = (text: string, re: RegExp): RegExpMatchArray => {
    const all = [...text.matchAll(re)];
    expect(all.length, `${re} should match once`).toBe(1);
    return all[0]!;
  };
  const section = (example: string) => {
    const sec = sections().find((s) => s.example === example);
    expect(sec, `${PAGE} has a section on ${example}`).toBeDefined();
    return sec!.body.replace(/\s+/g, " ");
  };

  it("the guide's edit changes the room width and the printed outside dimension", () => {
    const guide = flat("docs-site/guide.md");
    const [, from, to] = only(guide, /Replace every `(\d+)` with `(\d+)`/g);
    const [, roomBefore, roomAfter] = only(guide, /between wall centrelines goes from (\d+) mm to (\d+) mm/g);
    const [, outerBefore, outerAfter] = only(guide, /outside faces of the walls\. It goes from (\d+) mm to (\d+) mm/g);
    const source = sourceOf("one-room");
    const edited = source.replaceAll(from!, to!);
    expect(edited).not.toBe(source);
    const widths = (src: string) => {
      const drawing = compile(src);
      expect(drawing.diagnostics).toEqual([]);
      const d = describePlan(src);
      const labels = Array.from(drawing.svg.matchAll(/<text [^>]*>(\d+)<\/text>/g), (m) => Number(m[1]));
      expect(labels).toContain(d.bbox_outer.w);
      return [d.rooms[0]!.bbox.w, d.bbox_outer.w];
    };
    expect(widths(source)).toEqual([Number(roomBefore), Number(outerBefore)]);
    expect(widths(edited)).toEqual([Number(roomAfter), Number(outerAfter)]);
    expect(widths(source.replace(`size ${from}x`, `size ${to}x`))).toEqual([Number(roomAfter), Number(outerBefore)]);
  });

  it("the guide keeps angled walls in the built-in SVG path", () => {
    const drawing = compile('plan "Join" { wall exterior thickness 200 { (0,0) (3000,0) (4000,2000) } }');
    expect(drawing.diagnostics).toEqual([]);
    const outline = /<path d="(M [^"]+ Z)"/.exec(drawing.svg)![1]!;
    expect(outline.split(" L ")).toHaveLength(6); // two ends and a mitre on each face
    const guide = flat("docs-site/guide.md");
    expect(guide).toContain("SVG needs no extra packages, even for angled walls");
    expect(guide).toContain("PNG and PDF exports load optional packages");
  });

  it("the villa's upstairs figures count the rooms on level 2, including placed bathrooms", () => {
    const villa = "hillside-villa";
    const claim = only(section(villa), new RegExp(`upper floor adds ${NUM} more rooms over ${AREA}`, "g"));
    const upstairs = facts(villa).levels!.find((l) => l.level === 2)!;
    expect(countOf(claim[1]!)).toBe(upstairs.rooms.length);
    expect(Number(claim[2])).toBe(upstairs.totals.floor_area_m2);
  });

  it.each(["courtyard-house", "transit-hall"])("%s keeps room geometry but loses subtotals without zones", (name) => {
    const source = sourceOf(name);
    const plain = source.replaceAll(/zone \w+ "[^"]+" \{([^{}]*)}/g, "$1");
    const read = (src: string) => {
      const drawing = compile(src);
      expect(drawing.errors).toEqual([]);
      const d = describePlan(src);
      return {
        rooms: d.rooms.map(({ id, floor_polygon }) => [id, floor_polygon]),
        area: d.totals.floor_area_m2,
        subtotals: drawing.svg.match(/>SUBTOTAL</g)?.length ?? 0,
      };
    };
    const zoned = read(source);
    expect(zoned.subtotals).toBeGreaterThan(0);
    expect(read(plain)).toEqual({ ...zoned, subtotals: 0 });
    expect(section(name)).toContain("subtotals");
    expect(section(name)).not.toContain("byte-identical");
  });

  it("the floor totals count a shared strip once and add up rooms meeting at an edge", () => {
    const totals = (x: number) => {
      const d = describePlan(`plan "Areas" {
        room id=a at (0,0) size 3000x4000
        room id=b at (${x},0) size 3000x4000
      }`);
      expect(d.diagnostics.map((d) => d.code)).toEqual(x < 3000 ? ["W_ROOM_OVERLAP"] : []);
      expect(d.rooms.map((r) => r.area_m2)).toEqual([12, 12]);
      return [d.totals.floor_area_m2, d.totals.net_floor_area_m2];
    };
    expect(totals(1000)).toEqual([16, 16]); // 24 m² less a 2 m by 4 m strip
    expect(totals(3000)).toEqual([24, 24]);
    expect(flat("docs-site/check-a-floor-plan.md")).toContain("shared area counts once");
  });

  it("the axonometric view omits a roof whose pitch resolves to a 3 m rise", () => {
    const plan = (roof: string) => `plan "Roof" {
      room at (0,0) size 6000x4000
      wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      ${roof}
    }`;
    const pitched = plan("roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge y pitch 45");
    const roof = resolvePlan(pitched).ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
    expect(roof.surfaces?.map((s) => s.z)).toEqual([
      [3000, 6000, 6000, 3000],
      [6000, 3000, 3000, 6000],
    ]);
    const iso = (src: string) => {
      const view = compile(src, { view: "iso" });
      expect(view.errors).toEqual([]);
      expect(view.svg).toContain("<path");
      return view.svg;
    };
    expect(iso(pitched)).toBe(iso(plan("")));
    expect(flat("docs/axonometric.md")).toContain("This view omits roofs");
  });

  it("the opening rows report heights when the plan specifies a height", () => {
    const read = (height: string) => {
      const d = describePlan(`plan "Heights" {
        ${height}
        wall id=w exterior thickness 200 { (0,0) (9000,0) }
        window on w at 1500 width 1500
        door on w at 4500 width 900
        opening on w at 7500 width 1000
      }`);
      expect(d.diagnostics).toEqual([]);
      return [d.windows[0]!.sill, d.windows[0]!.head, d.doors[0]!.head, d.openings[0]!.head];
    };
    expect(read("height 3000")).toEqual([900, 2100, 2100, 3000]);
    expect(read("")).toEqual([undefined, undefined, undefined, undefined]);
    const page = flat("docs/axonometric.md");
    for (const field of ["windows[]", "doors[]", "openings[]"]) expect(page).toContain(`\`${field}\``);
  });

  it("a zone quoted as `name (N rooms, A m²)` has those rooms and that area", () => {
    const said: string[] = [];
    const actual: string[] = [];
    for (const sec of sections()) {
      for (const m of sec.body.replace(/\s+/g, " ").matchAll(/([a-z]+) \((\d+) rooms?, ([\d.]+) m²\)/g)) {
        said.push(`${sec.example} ${m[1]}: ${m[2]} rooms, ${m[3]} m²`);
        const zone = facts(sec.example).zones?.find((z) => z.path === m[1]);
        actual.push(`${sec.example} ${m[1]}: ${zone?.room_count} rooms, ${zone?.floor_area_m2} m²`);
      }
    }
    expect(said.length).toBeGreaterThanOrEqual(3);
    expect(said).toEqual(actual);
  });

  it("a section that cites the accessibility profile is about a plan with no warning under it", () => {
    const named = sections().filter((s) => /`archlang lint --profile accessibility-advisory`/.test(s.body));
    expect(named.length).toBeGreaterThanOrEqual(3);
    const warned = named.flatMap((s) =>
      lint(sourceOf(s.example), { profile: "accessibility-advisory" }).map((d) => `${s.example}: ${d.code}`),
    );
    expect(warned).toEqual([]);
  });

  it("the furnished flat has the pieces and families the page counts", () => {
    const m = only(section("furnished-flat"), /\*\*(\d+) pieces across (\d+) of the \d+ catalogued/g);
    const { furniture } = facts("furnished-flat");
    expect([Number(m[1]), Number(m[2])]).toEqual([furniture.length, new Set(furniture.map((f) => f.category)).size]);
  });

  it("the garden house has the surfaces and kinds both pages count, on all its storeys", () => {
    const d = facts("garden-house");
    const surfaces = (d.levels ?? []).flatMap((l) => l.outdoor ?? []);
    const actual = [surfaces.length, new Set(surfaces.map((o) => o.kind)).size, OUTDOOR_KINDS.length];
    const page = only(section("garden-house"), /(\w+) \[`outdoor`\]\([^)]*\) surfaces cover (\w+) of the (\w+) kinds/g);
    const reference = only(
      flat("docs/language-reference.md"),
      /garden-house\.arch` is the worked example: (\w+) surfaces across (\w+) of the (\w+) kinds/g,
    );
    expect(page.slice(1).map(countOf)).toEqual(actual);
    expect(reference.slice(1).map(countOf)).toEqual(actual);
  });

  it("places the reference triangle's label at the centroid", () => {
    const [, surface, x] = only(
      flat("docs/language-reference.md"),
      /`(outdoor paving polygon [^`]+ label "A")` starts its label at x = ([\d.]+) mm/g,
    );
    const drawing = compile(`plan "Triangle" {\n  units mm\n  ${surface}\n}`);
    expect(drawing.errors).toEqual([]);
    const label = only(drawing.svg, /<text x="([^"]+)" [^>]*>A<\/text>/g);
    expect(Number(label[1])).toBe(Number(x));
    expect(Number(x)).toBeCloseTo(4000 / 3, 2);
  });

  it("reports the reference two-point fence as closed with one measured segment", () => {
    const [, run, length] = only(flat("docs/language-reference.md"), /`(fence \{ [^`]+ close \})` measures (\d+) mm/g);
    const result = describePlan(`plan "Fence" {\n  units mm\n  ${run}\n}`);
    expect(result.ok).toBe(true);
    expect(result.fences).toMatchObject([{ closed: true, length_mm: Number(length) }]);
    expect(Number(length)).toBe(Math.hypot(3000, 4000));
  });

  it("lists outdoor overlap among chordal checks and distinguishes the chord from the circle", () => {
    const row = only(flat("docs/analysis.md"), /\| (Room-vs-room overlap[^|]+)\| \*\*Chordal\*\*/g);
    expect(row[1]).toContain("`W_OUTDOOR_OVERLAPS_ROOM`");
    // At y = 500 the chord ends at x ≈ 8967.2. Even at y = 700 the circle reaches x ≈ 8972.7.
    for (const x of [8950, 8970, 9000]) {
      const src = `plan "Arc" {
  units mm
  room circle at (0,0) radius 9000
  outdoor deck at (${x},500) size 1000x200
}`;
      expect(describePlan(src).ok).toBe(true);
      expect(lint(src).some((d) => d.code === "W_OUTDOOR_OVERLAPS_ROOM")).toBe(x < 9000 - 500 * Math.tan(Math.PI / 48));
    }
  });

  it("the studio excerpts in docs/analysis.md are describe()'s own rows", () => {
    const md = readFileSync("docs/analysis.md", "utf8");
    const d = facts("studio");
    const at = md.indexOf('"circulation": {\n  "entranceId": "d_main"');
    expect(at, "the circulation excerpt").toBeGreaterThan(-1);
    const quoted = JSON.parse(`{${md.slice(at, md.indexOf("\n```", at))}}`).circulation;
    const { rooms, routes, ...head } = d.circulation!;
    expect({ ...head, rooms: expect.any(Array), routes: expect.any(Array) }).toEqual(quoted);
    expect(quoted.rooms.length).toBeGreaterThan(0);
    for (const row of quoted.rooms) expect(rooms).toContainEqual(row);
    expect(quoted.routes).toEqual(routes);

    const windowRow = only(md, /"windows": \[\n\s*(\{ "id": "window_1", "room": "r_living"[^\n]*\})\n/g);
    expect(d.windows).toContainEqual(JSON.parse(windowRow[1]!));
  });

  it("the `depends:` line in docs/analysis.md counts relational.arch as describe() does", () => {
    const m = only(
      flat("docs/analysis.md"),
      /depends: (\d+) of (\d+) element\(s\) depend on [^`;]*; (\d+) derived wall\(s\)/g,
    );
    const { depends } = describePlan(sourceOf("relational"), { facts: ["depends"] });
    const { elements, derived_walls: walls } = depends!;
    const dependent = elements.filter((e) => e.on.length + e.params.length + e.axes.length > 0 || e.hostWallId);
    expect(m.slice(1).map(Number)).toEqual([dependent.length, elements.length, walls.length]);
  });

  it.each([
    ["docs-site/agents.md", /deterministic exit codes: (.*?) Every JSON diagnostic/g],
    ["llms.txt", /Exit codes: (.*?) Misuse is loud/g],
  ])("%s lists every exit code the CLI declares", (file, sentence) => {
    const m = only(flat(file), sentence);
    const listed = [...m[1]!.matchAll(/`(\d)`/g)].map((c) => c[1]!).sort();
    expect(listed).toEqual(Object.keys(buildManifest("0.0.0").exitCodes).sort());
  });
});
