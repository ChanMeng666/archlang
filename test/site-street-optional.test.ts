/**
 * `site` may leave out `street` (card BW19, ruling RM-D144 as amended): any one of `street`,
 * `hemisphere`, `boundary` and `ground` makes a site; only an empty `site { }` is `E_SITE_NO_STREET`.
 *
 * A block without a `street` is `PlanNode.siteWithoutStreet`, so `SiteNode`, `SiteFacts` and
 * `describe().site` keep their types: `describe().site` appears only with a `street`. Without one,
 * the lot of a `boundary` is the top-level `describe().lot`, a `ground` is `heights.ground`, and an
 * intent's symbolic `windows.facing` is `E_INTENT_NO_SITE`. A `hemisphere` written without a
 * `street` still orients the plan for `W_ROOM_NOT_EQUATOR_FACING` and taste R12 (read off the IR);
 * with neither, no orientation rule runs, and `equatorSide` is never asked about an unset
 * hemisphere. Plan JSON version 1 keeps `site.street` required: the document leaves such a site out
 * and lists what it holds under `dropped`. Plans that write a `street` are pinned by
 * `test/site-street-optional-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  feedbackForResult,
  format,
  lint,
  lintCoverage,
  planFromJson,
  planToJson,
  validateIntent,
} from "../src/index.js";
import { SKIP_WHY } from "../src/lint/coverage.js";
import type { Intent } from "../src/intent.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteOrientation } from "../src/site-orientation.js";
import { taste } from "../src/taste/index.js";

/** `bed`'s one window faces N; with `street north` (equator side S) the orientation rule fires on it. */
const BODY = `
  wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall partition thickness 100 { (5000,0) (5000,6000) }
  room id=liv at (0,0) size 5000x6000 label "Living"
  room id=bed at (5000,0) size 3000x6000 label "Bedroom"
  door on exterior at 10% width 900
  door on partition at 50% width 800
  window id=w_liv at (2500,6000) width 1400
  window id=w_bed at (6500,0) width 1400
`;
const planWith = (settings: string): string => `plan "P" {\n  units mm\n${settings}${BODY}}\n`;
const LOT = "boundary (-1000,-1000) (9000,-1000) (9000,7000) (-1000,7000)";

const NO_SITE = planWith("");
const STREET = planWith("  site { street north }\n");
const STREET_GROUND = planWith("  site { street north ground -450 }\n");
const GROUND = planWith("  site { ground -450 }\n");
const BOUNDARY = planWith(`  site { ${LOT} }\n`);
const STREET_BOUNDARY = planWith(`  site { street north ${LOT} }\n`);
const HEMI = planWith("  site { hemisphere north }\n");
const HEMI_SOUTH = planWith("  site { hemisphere south ground -300 }\n");

const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const codesOf = (src: string): string[] => diagnosticsOf(src).map((d) => d.code ?? "");
const lintCodes = (src: string): string[] => lint(src).map((d) => d.code ?? "");
const equatorWarnings = (src: string) => lint(src).filter((d) => d.code === "W_ROOM_NOT_EQUATOR_FACING");
/** A diagnostic list without its UTF-16 spans, which move with the settings line. */
const words = (ds: { code?: string; message: string; hints?: string[] }[]): string =>
  JSON.stringify(ds.map((d) => ({ code: d.code, message: d.message, hints: d.hints })));

suite("a site with no street compiles; `describe().site` appears only with a street", () => {
  it("`site { ground -450 }` compiles, reports its ground, and has no `site` or `lot` key", () => {
    expect(codesOf(GROUND)).toEqual([]);
    const d = describe(GROUND);
    expect(d.heights?.ground).toBe(-450);
    expect("site" in d).toBe(false);
    expect("lot" in d).toBe(false);
    // The same plan with a street names all six, as it always did.
    expect(Object.keys(describe(STREET_GROUND).site ?? {})).toEqual([
      "street",
      "back",
      "equator_side",
      "sunrise_side",
      "sunset_side",
      "hemisphere",
    ]);
  });

  it("`site { boundary … }` alone compiles and reports its lot under `lot`, never under `site`", () => {
    expect(codesOf(BOUNDARY)).toEqual([]);
    const d = describe(BOUNDARY);
    expect("site" in d).toBe(false);
    expect(d.lot).toEqual({ lot_area_m2: 80, lot_bbox: { x: -1000, y: -1000, w: 10000, h: 8000 } });
    // With a street the same two facts stay on `site`, and there is no `lot`.
    const withStreet = describe(STREET_BOUNDARY);
    expect("lot" in withStreet).toBe(false);
    expect({ a: withStreet.site?.lot_area_m2, b: withStreet.site?.lot_bbox }).toEqual({
      a: d.lot?.lot_area_m2,
      b: d.lot?.lot_bbox,
    });
  });

  it("`site { hemisphere … }` alone compiles and names no direction in `describe()`", () => {
    expect(codesOf(HEMI)).toEqual([]);
    expect(codesOf(HEMI_SOUTH)).toEqual([]);
    expect("site" in describe(HEMI)).toBe(false);
    expect(describe(HEMI_SOUTH).heights?.ground).toBe(-300);
  });

  it("draws exactly as no site (`ground`, `hemisphere`) and as the same lot with a street (`boundary`)", () => {
    const svg = (src: string) => compile(src, { noCache: true }).svg;
    expect(svg(GROUND)).toBe(svg(NO_SITE));
    expect(svg(HEMI)).toBe(svg(NO_SITE));
    expect(svg(BOUNDARY)).toBe(svg(STREET_BOUNDARY));
  });

  it("the main entrance is chosen as with no site", () => {
    const access = (src: string) => JSON.stringify((describe(src) as unknown as { access?: unknown }).access);
    for (const src of [GROUND, BOUNDARY, HEMI]) expect(access(src)).toBe(access(NO_SITE));
  });

  it("the AST holds it as `siteWithoutStreet`, with only the fields written", () => {
    const plan = parse(GROUND, BUILTIN_REGISTRY).plan!;
    expect(plan.site).toBeUndefined();
    expect(plan.siteWithoutStreet?.ground).toBe(-450);
    // No default hemisphere: without a street it is the orientation, so it is never invented.
    expect(plan.siteWithoutStreet && "hemisphere" in plan.siteWithoutStreet).toBe(false);
    expect(parse(HEMI_SOUTH, BUILTIN_REGISTRY).plan!.siteWithoutStreet?.hemisphere).toBe("south");
  });
});

suite("the orientation rules: a hemisphere orients the plan, a lot or a ground does not", () => {
  it("W_ROOM_NOT_EQUATOR_FACING fires with a street or a hemisphere, and not with neither", () => {
    expect(equatorWarnings(STREET)).toHaveLength(1);
    // A hemisphere alone gives the same equator side, so the same warning, word for word.
    expect(words(equatorWarnings(HEMI))).toBe(words(equatorWarnings(STREET)));
    // The southern hemisphere's equator side is N, which `bed`'s window faces; `liv` faces S.
    const south = equatorWarnings(HEMI_SOUTH);
    expect(south).toHaveLength(1);
    expect(south[0]!.message).toContain("Living");
    expect(south[0]!.message).toContain("southern hemisphere");
    expect(lintCodes(GROUND)).not.toContain("W_ROOM_NOT_EQUATOR_FACING");
    expect(lintCodes(BOUNDARY)).not.toContain("W_ROOM_NOT_EQUATOR_FACING");
    // Lint never reads `ground`: a ground-only site lints exactly as no site.
    expect(JSON.stringify(lint(GROUND))).toBe(JSON.stringify(lint(NO_SITE)));
  });

  it("lint coverage files the street-less, hemisphere-less site as `no-orientation`, never `no-site`", () => {
    const skipped = (src: string) => lintCoverage(src)?.families.find((f) => f.family === "orientation")?.skipped;
    expect(skipped(NO_SITE)).toEqual([{ reason: "no-site", why: SKIP_WHY["no-site"] }]);
    for (const src of [GROUND, BOUNDARY])
      expect(skipped(src)).toEqual([{ reason: "no-orientation", why: "the site names no street or hemisphere" }]);
    // A street or a hemisphere orients the plan: the rule runs, nothing is skipped for it.
    for (const src of [STREET, HEMI]) expect(JSON.stringify(skipped(src) ?? [])).not.toContain("no-");
  });

  it("a site with no street and no hemisphere never reaches `equatorSide`", () => {
    // `equatorSide` reads anything but "north" as the southern hemisphere, so an unset one must stop here.
    expect(siteOrientation(undefined)).toBeUndefined();
    expect(siteOrientation({ ground: -450, line: 1 })).toBeUndefined();
    expect(siteOrientation({ boundary: [], line: 1 })).toBeUndefined();
    expect(siteOrientation({ hemisphere: "north", line: 1 })).toEqual({ equator_side: "S", hemisphere: "north" });
    expect(siteOrientation({ street: "east", hemisphere: "south", line: 1 })).toEqual({
      equator_side: "N",
      hemisphere: "south",
    });
  });

  it("taste R12 reads a hemisphere alone as it reads a street, and neither as no site", () => {
    // One habitable window, facing N: the pole side under `north` (equator S), so the site moves R12.
    const one = (settings: string) => planWith(settings).replace("  window id=w_liv at (2500,6000) width 1400\n", "");
    const r12 = (src: string) => JSON.stringify(taste(src).criteria.find((c) => c.id === "R12"));
    const street = r12(one("  site { street north }\n"));
    const none = r12(one(""));
    expect(street).not.toBe(none);
    expect(r12(one("  site { hemisphere north }\n"))).toBe(street);
    expect(r12(one("  site { ground -450 }\n"))).toBe(none);
    expect(r12(one(`  site { ${LOT} }\n`))).toBe(none);
  });
});

suite("the refusal: an empty site", () => {
  it("`site { }` is E_SITE_NO_STREET, spanned on the block", () => {
    const src = planWith("  site { }\n");
    const d = diagnosticsOf(src).filter((x) => x.code === "E_SITE_NO_STREET");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain("declares nothing");
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("site { }");
  });

  it("a ground the range check refused still counts as written: only E_GROUND_RANGE", () => {
    expect(codesOf(planWith("  site { ground -100001 }\n"))).toEqual(["E_GROUND_RANGE"]);
  });

  it("a second block is E_SITE_DUP whichever kind each is, and the first one stands", () => {
    const a = parse(planWith(`  site { ground -450 }\n  site { street south }\n`), BUILTIN_REGISTRY);
    expect(a.diagnostics.map((x) => x.code)).toEqual(["E_SITE_DUP"]);
    expect(a.plan?.site).toBeUndefined();
    expect(a.plan?.siteWithoutStreet?.ground).toBe(-450);
    const b = parse(planWith(`  site { street south }\n  site { ${LOT} }\n`), BUILTIN_REGISTRY);
    expect(b.diagnostics.map((x) => x.code)).toEqual(["E_SITE_DUP"]);
    expect(b.plan?.site?.street).toBe("south");
    expect(b.plan?.siteWithoutStreet).toBeUndefined();
  });
});

suite("an intent's symbolic facing against a site with no street", () => {
  const intentFacing = (facing: string): Intent => ({
    roomsInclude: [{ concept: "bedroom", windows: { min: 1, facing: facing as never } }],
  });

  it("is E_INTENT_NO_SITE, as with no site, for every name; a letter still resolves", () => {
    for (const src of [GROUND, BOUNDARY, HEMI, NO_SITE]) {
      for (const name of ["street", "back", "equator_side", "sunrise_side", "sunset_side"]) {
        const r = validateIntent(src, intentFacing(name));
        expect(r.ok, name).toBe(false);
        expect(r.violations[0]!.code, name).toBe("E_INTENT_NO_SITE");
      }
      expect(validateIntent(src, intentFacing("N")).ok).toBe(true);
    }
    // With a street the name resolves (`street` = N, `bed`'s window).
    expect(validateIntent(STREET_GROUND, intentFacing("street")).ok).toBe(true);
  });

  it("says the site names no street, and asks for one inside it, only when a street-less site exists", () => {
    for (const src of [GROUND, BOUNDARY, HEMI]) {
      const r = validateIntent(src, intentFacing("equator_side"));
      const a = r.assertions.find((x) => x.predicate.kind === "room-windows")!;
      expect(a.siteWithoutStreet).toBe(true);
      expect(a.detail).toContain("needs a `street` in the plan's `site` block — the site names none");
      expect(feedbackForResult(r)[0]).toContain("add `street north|south|east|west` inside the block it already has");
      // Never the advice to declare a second block, which would be E_SITE_DUP.
      expect(feedbackForResult(r)[0]).not.toContain("site { street");
    }
    // With no site at all, the wording is the one it always was, and the result carries no new key.
    const none = validateIntent(NO_SITE, intentFacing("equator_side"));
    const a = none.assertions.find((x) => x.predicate.kind === "room-windows")!;
    expect("siteWithoutStreet" in a).toBe(false);
    expect(a.detail).toBe(
      'windows: facing "equator_side" needs a `site` block — the plan declares none, so the direction has no value',
    );
    expect(feedbackForResult(none)[0]).toContain("add `site { street north|south|east|west }`");
  });
});

suite("the printer and Plan JSON", () => {
  it("`fmt` prints no `street`, a hemisphere only when written, and is a fixed point", () => {
    for (const src of [GROUND, BOUNDARY, HEMI_SOUTH]) {
      const out = format(src);
      expect(out).not.toContain("street");
      expect(out).not.toContain("undefined");
      expect(out.includes("hemisphere")).toBe(src.includes("hemisphere"));
      expect(format(out)).toBe(out);
      expect(codesOf(out)).toEqual([]);
      expect(JSON.stringify(describe(out))).toBe(JSON.stringify(describe(src)));
      expect(words(lint(out))).toBe(words(lint(src)));
    }
  });

  it("Plan JSON leaves the site out of every document, and each document re-parses with no diagnostic", () => {
    const STOREYS = `plan "S" {\n  units mm\n  site { hemisphere south ${LOT} ground -300 }\n  level 0 {${BODY}  }\n  level 1 {${BODY}  }\n}\n`;
    expect(codesOf(STOREYS)).toEqual([]);
    for (const src of [GROUND, BOUNDARY, HEMI, HEMI_SOUTH, STOREYS]) {
      const out = planToJson(src);
      expect(out.diagnostics, src).toEqual([]);
      const docs = [out.json!, ...(out.pages ?? []).map((p) => p.json)];
      expect(docs.length, src).toBe(src === STOREYS ? 3 : 1);
      for (const doc of docs) {
        expect(doc, src).toBeDefined();
        expect(Object.keys(doc), src).not.toContain("site");
        expect(planFromJson(doc).diagnostics, src).toEqual([]);
      }
    }
    // With a street the document carries the site, as it always did.
    expect(planToJson(STREET_GROUND).json?.site).toEqual({ street: "north", hemisphere: "north" });
  });

  it("Plan JSON lists what a street-less site holds under `dropped`", () => {
    const site = (src: string) => (planToJson(src).dropped ?? []).filter((r) => r.clause.startsWith("site"));
    expect(site(GROUND)).toEqual([{ clause: "site ground", count: 1, text: "ground -450" }]);
    expect(site(BOUNDARY)).toEqual([{ clause: "site boundary", count: 1 }]);
    expect(site(HEMI_SOUTH)).toEqual([
      { clause: "site ground", count: 1, text: "ground -300" },
      { clause: "site hemisphere", count: 1, text: "hemisphere south" },
    ]);
    // A site with a street travels, and reports no hemisphere row.
    expect(site(STREET_GROUND)).toEqual([{ clause: "site ground", count: 1, text: "ground -450" }]);
  });
});
