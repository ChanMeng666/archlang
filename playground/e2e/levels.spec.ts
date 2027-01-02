import { expect, type Download, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { describe, describeLevel, lint } from "../../src/index.js";
import { paperHouse } from "./built-in.js";
import {
  chooseLink,
  downloadFromShare,
  gotoEdit,
  openShare,
  pickPlan,
  setEditorSource,
  shareHash,
  waitFor3d,
  waitForPlan,
  watchForProblems,
} from "./fixtures.js";

/**
 * The STOREY SWITCHER — the control that picks which level of a multi-storey plan the
 * playground is showing.
 *
 * What is proved here can only be proved against the assembled page: that the drawing
 * actually swaps, that the facts strip under it swaps WITH it (it used to be able to
 * show one storey's numbers beside another storey's drawing — the whole reason the core
 * grew `describeLevel`), that a download of level 3 is NAMED for level 3 the way
 * `arch compile` names it, and that a single-storey plan grows no control at all.
 *
 * The switcher has ONE home (ruling PG-D3): on the stage, top-left, under the Plan | 3D switch,
 * in both modes and over every tab, so a storey can be changed while reading Facts or Checks —
 * the tabs whose contents it selects. One of the cases below switches from the Facts tab and
 * never returns to Plan; the 3D half of "it drives both views" is in preview3d.spec.ts.
 *
 * UNTAGGED (no `@prod`). Two reasons: the nightly production subset is deliberately
 * load-and-look, and this spec drives a download, which is not something to fire at the
 * live host on a schedule. It never types into the editor — every plan here arrives
 * through the example <select>, which is a whole-document load — so nothing about it is
 * editor-timing-sensitive.
 *
 * The switcher works in view mode too (it is part of the drawing's view path); the cases that
 * read Describe or Lint, or type into the editor, open the page in edit mode (`/#edit`), and the
 * download opens the Share menu first.
 */

const RIVERSIDE = readFileSync(new URL("../../examples/showcase/riverside-house.arch", import.meta.url), "utf8");
const TOWNHOUSE = readFileSync(new URL("../../examples/townhouse.arch", import.meta.url), "utf8");

/**
 * The facts line for one storey of examples/townhouse.arch, from the core's own `describeLevel()`
 * (the function behind `arch describe --level N`): its source lines, rooms, its hall by its own name, net area, and the
 * storey it is. Written out here, not through the app's `factsLine`, so the page is checked
 * against describe() rather than against itself.
 */
function townhouseFacts(level: number): string {
  const { totals: t, rooms } = describeLevel(describe(TOWNHOUSE), level);
  const lines = TOWNHOUSE.split(/\r\n|\r|\n/).length - (/[\r\n]$/.test(TOWNHOUSE) ? 1 : 0);
  expect(t.net_floor_area_m2, "every townhouse storey has a net area").toBeDefined();
  expect(t.rooms).toBe(4);
  const name = rooms.find((r) => r.uses.includes("hall"))!.label;
  expect(name).toBe(level === 1 ? "Hall" : "Landing");
  const why = level === 1 ? "halls are not counted as rooms" : "Landing is a hall, so it is not counted as a room";
  return `${lines} lines of ArchLang → 3 rooms · 1 other space (${name}) · total floor area ${t.net_floor_area_m2} m² inside the walls · level ${level} · ${why}`;
}

/** The storey buttons, in strip order. */
const levelButtons = (page: Page) => page.locator("#storeys button");

/** Load a bundled example by its gallery label and wait for the plan to land. */
async function pickExample(page: Page, label: string): Promise<void> {
  await pickPlan(page, label);
  await waitForPlan(page);
}

/** The serialized drawing currently in the preview stage. */
const stageSvg = (page: Page): Promise<string> => page.locator(".pz-stage svg").innerHTML();

/** Download `format` from Share → Export and return the resulting browser download. */
const downloadAs = (page: Page, format: string): Promise<Download> => downloadFromShare(page, format);

test.describe("storey switcher", () => {
  test("Facts shows a stair arrival, and asks for a door only on the isolated storey @engines", async ({ page }) => {
    const src = `plan "Arrivals" {
  level 1 {
    room id=a at (0,0) size 5000x5000
    wall exterior thickness 150 { (0,0) (5000,0) }
    door id=inlet at (1200,0) width 900 wall exterior
    stair id=s at (2000,1000) size 1000x3000 dir up
  }
  level 2 {
    room id=b at (0,0) size 5000x5000
    stair id=s at (2000,1000) size 1000x3000 dir down
    room id=c at (6000,0) size 2000x2000
  }
  level 3 { room id=d at (0,0) size 5000x5000 }
}`;
    await gotoEdit(page, await shareHash(src));
    await page.locator("#tab-facts").click();
    const graph = page.locator(".ag-wrap");
    await expect(graph.locator(".ag-door")).toContainText("inlet");
    await levelButtons(page).nth(1).click();
    await expect(graph.locator(".ag-card-label")).toHaveText(["b", "c"]);
    await expect(graph.locator(".ag-card-meta")).toHaveText(["depth 1 · ↔ 1000 mm", "unreachable"]);
    await expect(graph.locator(".ag-col-h")).toHaveText(["Stair", "Depth 1", "Unreachable"]);
    await expect(graph.locator(".ag-col").first()).toContainText("s");
    await expect(graph.locator(".ag-door")).toHaveCount(0);
    await expect(graph).not.toContainText("No way in");
    await levelButtons(page).nth(2).click();
    await expect(graph).toContainText("No way in from outside");
    await expect(graph.locator(".ag-card")).toHaveCount(0);
  });

  test("a balcony door stays with its room when the stair is the way in @engines", async ({ page }) => {
    const garden = readFileSync(new URL("../../examples/garden-house.arch", import.meta.url), "utf8");
    await page.goto(`/${await shareHash(garden)}&edit`);
    await levelButtons(page).nth(1).waitFor();
    await waitForPlan(page);
    await page.locator("#tab-facts").click();
    const graph = page.locator(".ag-wrap");
    await expect(graph.locator(".ag-col-h").first()).toHaveText("Exterior / entrance");
    await levelButtons(page).nth(1).click();
    await expect(graph.locator(".ag-card-label").first()).toHaveText("Landing");
    await expect(graph.locator(".ag-col-h")).toHaveText(["Stair", "Depth 1", "Depth 2"]);
    const bedroom = graph.locator(".ag-card").filter({ hasText: "Bedroom 1" });
    await expect(bedroom.locator(".ag-card-meta")).toContainText("depth 2");
    await expect(bedroom.locator(".ag-door")).toContainText("d_balcony");
    await expect(graph.locator(".ag-door")).toHaveCount(1);
  });

  test("Facts shows elevator and escalator arrivals on floors with balcony doors @engines", async ({ page }) => {
    const src = `plan "Arrivals" {
  level 1 {
    room id=hall at (0,0) size 6000x6000
    wall exterior thickness 150 { (0,0) (6000,0) }
    door id=front at (3000,0) width 900 wall exterior
    elevator id=lift at (1000,2000) size 1500x1500
  }
  level 2 {
    room id=lobby at (0,0) size 6000x6000
    wall exterior thickness 150 { (0,0) (6000,0) }
    door id=terrace at (3000,0) width 900 wall exterior
    outdoor balcony at (0,-1200) size 6000x1100
    escalator id=rise at (4000,1000) size 1000x4000 dir up
    elevator id=lift at (1000,2000) size 1500x1500
  }
  level 3 {
    room id=gallery at (0,0) size 6000x6000
    wall exterior thickness 150 { (0,0) (6000,0) }
    door id=view at (3000,0) width 900 wall exterior
    outdoor balcony at (0,-1200) size 6000x1100
    escalator id=rise at (4000,1000) size 1000x4000 dir up
  }
}`;
    await page.goto(`/${await shareHash(src)}&edit`);
    await levelButtons(page).nth(2).waitFor();
    await waitForPlan(page);
    await page.locator("#tab-facts").click();
    const graph = page.locator(".ag-wrap");
    await expect(graph.locator(".ag-door")).toHaveText("⮕ front");
    for (const [level, kind, id, room, door] of [
      [2, "Elevator", "lift", "lobby", "terrace"],
      [3, "Escalator", "rise", "gallery", "view"],
    ] as const) {
      await levelButtons(page)
        .nth(level - 1)
        .click();
      await expect(graph.locator(".ag-col-h")).toHaveText([kind, "Depth 1"]);
      await expect(graph.locator(".ag-col").first()).toContainText(id);
      await expect(graph.locator(".ag-card-label")).toHaveText(room);
      await expect(graph.locator(".ag-card .ag-door")).toHaveText(`⮕ ${door}`);
      await expect(graph.locator(".ag-door")).toHaveCount(1);
    }
  });

  const tall = (count: number) => {
    const levels = Array.from(
      { length: count },
      (_, i) => `level ${i + 1} {
      room id=a at (0,0) size 3000x2000
      wall exterior thickness 150 { (0,0) (3000,0) }
    }`,
    );
    return shareHash(`plan "Tall" {\n${levels.join("\n")}\n}`);
  };

  test("an overflowing storey strip keeps its height with classic scrollbars", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 844 });
    await page.goto(`/${await tall(12)}&edit`);
    await levelButtons(page).nth(11).waitFor();
    await waitForPlan(page);
    const strip = page.locator("#storeys");
    const height = await strip.evaluate((el) => (el as HTMLElement).offsetHeight);
    expect(height).toBe(52);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(strip).toHaveJSProperty("offsetHeight", height);
    await expect(strip).toHaveCSS("scrollbar-width", "none");

    // At 393 px the edge falls between two buttons. Still hint at the hidden floors.
    await page.setViewportSize({ width: 393, height: 844 });
    await expect(strip).toHaveCSS("background-image", /linear-gradient/);
    await page.emulateMedia({ forcedColors: "active" });
    await expect(strip).toHaveCSS("background-image", "none");
  });

  test("a narrow stage keeps the linked floor inside the storey strip across views @engines", async ({ page }) => {
    const hash = await tall(12);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${hash}&level=12&edit`);
    await waitForPlan(page);
    const active = page.locator('#storeys [aria-pressed="true"]');
    const check = async (name: string) => {
      await expect(active).toHaveText(name);
      await expect(active).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(
          () => Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    };
    await check("L12");
    for (const view of ["facts", "3d", "plan"]) {
      await page.locator(`button[data-mview="${view}"]`).click();
      if (view === "3d") await waitFor3d(page);
      await check("L12");
    }
    // An ordinary resize does not rebuild the buttons.
    await page.setViewportSize({ width: 320, height: 720 });
    await check("L12");
    await levelButtons(page).first().click();
    await check("L1");
  });

  // Exercise a rendered WebGL model in Chromium as well as the cross-engine strip checks.
  test("the storey strip, Reset and View are clickable together over a tall 3D model", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${await tall(12)}&level=12&3d&edit`);
    await waitFor3d(page);
    const preview = page.locator("#preview3d");
    await expect(preview.locator("canvas.p3d-canvas")).toBeVisible();
    const reset = preview.getByRole("button", { name: /^Reset the view/ });
    const presets = preview.getByRole("button", { name: /^View presets/ });
    const active = page.locator('#storeys [aria-pressed="true"]');
    const clickTools = async () => {
      await expect(active).toHaveText("L12");
      await expect(active).toBeInViewport({ ratio: 1 });
      await active.click();
      await reset.click();
      await presets.click();
      await expect(presets).toHaveAttribute("aria-expanded", "true");
      await presets.click();
    };
    await clickTools();
    // Landscape puts the strip and both tools on the same row.
    await page.setViewportSize({ width: 844, height: 390 });
    await clickTools();
    const strip = (await page.locator("#storeys").boundingBox())!;
    for (const tool of [reset, presets]) {
      const box = (await tool.boundingBox())!;
      expect(strip.x + strip.width).toBeLessThanOrEqual(box.x);
      expect(box.y + box.height / 2).toBeGreaterThan(strip.y);
      expect(box.y + box.height / 2).toBeLessThan(strip.y + strip.height);
    }
  });

  test("switching to level 3 moves the drawing AND the facts under it", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");

    // One button per `level` block, lowest first, and the lowest is the one pressed —
    // `compile().pages` is ascending and the switcher starts at the bottom.
    await expect(levelButtons(page)).toHaveCount(3);
    await expect(levelButtons(page)).toHaveText(["L1", "L2", "L3"]);
    const l1 = levelButtons(page).nth(0);
    const l3 = levelButtons(page).nth(2);
    await expect(l1).toHaveAttribute("aria-pressed", "true");
    await expect(l3).toHaveAttribute("aria-pressed", "false");
    // The storey NAME the source gave is carried, so the button is not just a number.
    await expect(l1).toHaveAttribute("aria-label", 'level 1 "Ground floor"');
    await expect(l3).toHaveAttribute("aria-label", 'level 3 "Second floor"');

    // Level 1 of examples/townhouse.arch: the facts line names the storey it measures.
    const facts = page.locator("#facts");
    await expect(facts).toHaveText(townhouseFacts(1));
    const groundSvg = await stageSvg(page);

    await l3.click();

    await expect(l3).toHaveAttribute("aria-pressed", "true");
    await expect(l1).toHaveAttribute("aria-pressed", "false");
    await expect(l3).toHaveClass(/active/);

    // The drawing is a different storey, not the same one re-rendered.
    await expect.poll(() => stageSvg(page)).not.toBe(groundSvg);

    // …and the facts came with it: level 3's, exactly what `arch describe --level 3`
    // reports, because it is the same `describeLevel()` producing both.
    await expect(facts).toHaveText(townhouseFacts(3));

    expect(problems.consoleErrors, "console errors while switching storeys").toEqual([]);
    expect(problems.pageErrors, "uncaught page errors while switching storeys").toEqual([]);
  });

  test("it has one home: top-left on the stage, under the Plan | 3D switch, in both modes", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");
    await expect(page.locator('[role="group"][aria-label="Storey"]')).toHaveCount(1);
    const at = async () => {
      const [g, sw, stage] = await Promise.all([
        page.locator("#storeys").boundingBox(),
        page.locator(".stage-switch").boundingBox(),
        page.locator(".pane:has(#storeys)").boundingBox(),
      ]);
      return { g: g!, sw, stage: stage! };
    };
    // View mode: just under the switch, left-aligned with it, never in the (absent) tab row.
    const view = await at();
    expect(view.sw, "the switch is on screen in view mode").not.toBeNull();
    expect(view.g.y).toBeGreaterThanOrEqual(view.sw!.y + view.sw!.height);
    expect(view.g.y - (view.sw!.y + view.sw!.height)).toBeLessThan(16);
    expect(Math.abs(view.g.x - view.sw!.x)).toBeLessThan(2);
    await expect(page.locator(".out-tabs #storeys")).toHaveCount(0);
    // Edit mode: the same element in the stage's top-left corner (the tabs replace the switch),
    // on every tab.
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    for (const tab of ["#tab-preview", "#tab-facts", "#tab-checks"]) {
      await page.locator(tab).click();
      await expect(page.locator("#storeys")).toBeVisible();
      const edit = await at();
      expect(edit.g.x - edit.stage.x, `left edge on ${tab}`).toBeLessThan(24);
      const tabs = (await page.locator(".out-tabs").boundingBox())!;
      expect(edit.g.y, `under the tab row on ${tab}`).toBeGreaterThanOrEqual(tabs.y + tabs.height);
      expect(edit.g.y - (tabs.y + tabs.height), `at the stage's top on ${tab}`).toBeLessThan(24);
    }
  });

  test("Describe and Lint report the selected storey, not page 1", async ({ page }) => {
    await page.goto("/#edit");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");

    await page.locator("#tab-facts").click();
    // Level 1 holds the hall and the entrance; level 3 does not.
    await expect(page.locator("#describe")).toContainText("Hall");

    // Switched FROM the Facts tab, without going back to Plan: the control floats over every
    // tab, so the facts can be re-aimed while you are reading them.
    await levelButtons(page).nth(2).click();
    await expect(page.locator("#describe")).not.toContainText("Hall");
    // Still on Facts, and still exactly one panel showing — the switcher is not a tab.
    await expect(page.locator("#factsView")).toHaveClass(/active/);
    await expect(page.locator(".tabview.active")).toHaveCount(1);

    // Lint (the Checks tab) narrows too — and SAYS it is narrowed, so a quiet panel can never be
    // read as a clean building. The building's verdict itself never moved: the status
    // dot and its warning count come from the unfiltered diagnostics.
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput .lint-narrowed")).toContainText("Showing level 3");
  });

  test("the SVG download is named for the storey on screen", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");

    // Level 1 is the default and the name is the plain one — nothing about the
    // existing download changed for a reader who never touches the switcher.
    expect((await downloadAs(page, "svg")).suggestedFilename()).toBe("floorplan.L1.svg");

    await levelButtons(page).nth(2).click();
    // A download is the drawing on screen: L3's, once it has landed.
    await expect(levelButtons(page).nth(2)).toHaveAttribute("aria-pressed", "true");
    // `<stem>.L<n>.<ext>` — the same scheme `arch compile -o floorplan.svg` writes.
    expect((await downloadAs(page, "svg")).suggestedFilename()).toBe("floorplan.L3.svg");
  });

  test("a single-storey plan grows no control at all", async ({ page }) => {
    await page.goto("/#edit");
    await waitForPlan(page);
    await pickExample(page, "Studio (1BR)");

    // Hidden ENTIRELY, because there is no storey to choose. `compile()` does not even emit a
    // `pages` key for this plan.
    await expect(page.locator("#storeys")).toBeHidden();
    // The tablist contains only tabs, so a screen reader is told there are four
    // (Plan, 3D, Facts, Checks).
    expect(await page.locator('[role="tablist"] > *').count()).toBe(4);
    await expect(page.locator('[role="tablist"] > [role="tab"]')).toHaveCount(4);
    await expect(levelButtons(page)).toHaveCount(0);

    // Studio's whole-plan read includes its sheet warning, with no storey filter.
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput .lint-narrowed")).toHaveCount(0);
    await expect(page.locator("#lintOutput .lintrow > code")).toHaveText(["W_SCALE_WITHOUT_PAPER"]);

    // A clean single-storey plan still gets the full whole-building verdict.
    await pickPlan(page, "One room");
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput .ok")).toContainText("every room is reachable");
  });

  /**
   * The Lint tab's clean verdict — "every room is reachable, bedrooms have windows, the
   * building has an entrance" — is a claim about the BUILDING. Narrowed to one storey
   * with warnings hidden on another, saying it would be a whole-building claim drawn
   * from partial data, which is the exact failure this workstream exists to prevent.
   *
   * `examples/hillside-villa.arch` as it was before fix/examples-sound made it warning-free:
   * its four old 700 mm upper-floor doors put back, so the two storeys have all of their lint
   * warnings on level 2. The counts are DERIVED from the
   * compiler's own lint() (filtered the way playground/src/main.ts feeds renderLint:
   * a row with no level shows everywhere), never retyped, so a lint-rule change
   * cannot strand this spec on a stale number.
   */
  test("a quiet storey never claims the BUILDING is sound", async ({ page }) => {
    const src = [
      ["d_linen  on w_linen_s at 1100 width 800", "d_linen  on w_linen_s at 1100 width 700"],
      ["d_en2_corr on en2.wall at 5300 width 800", "d_en2_corr on en2.wall at 5300 width 700"],
      ["d_enm      on en_m.wall at 7500 width 800", "d_enm      on en_m.wall at 7500 width 700"],
      ["d_enb2     pocket on en_b2.wall at 7500 width 800", "d_enb2     pocket on en_b2.wall at 7500 width 700"],
      // The villa expects `W_GARAGE_TOO_NARROW` on level 1; as a store the room has nothing to say.
      ['label "Garage"  uses garage', 'label "Garage"  uses storage'],
      [
        'expect W_GARAGE_TOO_NARROW reason "Two 1800 mm cars stand in 5200 mm clear with 550, 700 and 350 mm beside them; two 2700 mm bays ask 200 mm more"',
        "",
      ],
    ].reduce(
      (s, [now, before]) => {
        if (s.split(now).length !== 2) throw new Error(`"${now}" is not found exactly once`);
        return s.replace(now, before);
      },
      readFileSync(new URL("../../examples/hillside-villa.arch", import.meta.url), "utf8"),
    );
    await page.goto("/#edit");
    await waitForPlan(page);
    await setEditorSource(page, src);
    await expect(levelButtons(page)).toHaveCount(2);

    const villa = lint(src);
    const onLevel = (n: number) => villa.filter((d) => d.level === undefined || d.level === n).length;
    const hiddenFromLevel1 = villa.length - onLevel(1);
    // The fixture's premise: level 1 is quiet and level 2 owns every warning.
    expect(onLevel(1)).toBe(0);
    expect(hiddenFromLevel1).toBeGreaterThan(1);

    const out = page.locator("#lintOutput");
    await page.locator("#tab-checks").click();

    // Level 1 raises nothing of its own — and the other storey's warnings are out of sight.
    await expect(out.locator(".lint-narrowed")).toContainText(
      `Showing level 1 — ${hiddenFromLevel1} more warnings on the other storeys`,
    );
    await expect(out.locator(".empty")).toContainText("Nothing to report on this storey");
    await expect(out.locator(".lintrow")).toHaveCount(0);
    // The claim that must NOT be made from a partial set.
    await expect(out.locator(".ok")).toHaveCount(0);

    // Level 2 owns them all, so nothing is hidden and every row is shown.
    await levelButtons(page).nth(1).click();
    await expect(out.locator(".lintrow")).toHaveCount(onLevel(2));
    await expect(out.locator(".lint-narrowed")).toHaveText("Showing level 2.");
  });

  /**
   * The other half of the split: narrowed, but with NOTHING hidden. Every storey of
   * `examples/two-storey.arch` is clean, so the whole-building tick is true of the
   * whole building and is the right thing to print.
   */
  test("a narrowed panel with nothing hidden still gives the full verdict", async ({ page }) => {
    await page.goto("/#edit");
    await waitForPlan(page);
    await pickExample(page, "Two-storey (2 levels)");
    await page.locator("#tab-checks").click();

    const out = page.locator("#lintOutput");
    // No "— N more warnings" clause, because there are none anywhere.
    await expect(out.locator(".lint-narrowed")).toHaveText("Showing level 1.");
    await expect(out.locator(".ok")).toContainText("every room is reachable");
    await expect(out.locator(".empty")).toHaveCount(0);
  });

  test("typing can temporarily remove the picked storey and restore it", async ({ page }) => {
    const src = `plan "Two floors" {
      level 1 { room at (0,0) size 3000x4000 label "Lower" }
      level 2 { room at (0,0) size 4000x4000 label "Upper" }
    }`;
    await page.goto(`/${await shareHash(src)}&level=2&edit`);
    await waitForPlan(page);
    const pressed = page.locator('#storeys button[aria-pressed="true"]');
    await expect(pressed).toHaveText("L2");
    await setEditorSource(page, src.replace("level 2", "level 3"));
    await expect(pressed).toHaveText("L1");
    await expect(page.locator("#linkLevel")).toContainText("L1");
    await setEditorSource(page, src);
    await expect(pressed).toHaveText("L2");
    await expect(page.locator("#linkLevel")).toContainText("L2");
  });

  test("the selection resets to the lowest storey when another example is loaded", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");
    await levelButtons(page).nth(2).click();
    await expect(levelButtons(page).nth(2)).toHaveAttribute("aria-pressed", "true");

    // A different building's "level 2" is a different floor; carrying the number over
    // would land the reader somewhere they never asked for.
    await pickExample(page, "Two-storey (2 levels)");
    await expect(levelButtons(page)).toHaveCount(2);
    await expect(levelButtons(page).nth(0)).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Riverside House full links", () => {
  const pressed = (page: Page) => page.locator('#storeys button[aria-pressed="true"]');
  const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

  test("the copied link reopens at Reading room, then follows L1, and a reload stays on the storey (RM9.352)", async ({
    page,
  }) => {
    const hash = await shareHash(RIVERSIDE);
    await page.goto(`/${hash}&level=2`);
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L2");
    await expect(page.locator(".pz-stage svg")).toContainText(/Reading\s*room/i);
    expect(new URL(page.url()).hash).toBe(`${hash}&level=2`);
    await openShare(page);
    await expect(page.locator("#linkLevel")).toContainText("L2");
    await expect(page.locator("#copyShortLink")).toHaveAccessibleDescription(/stores this plan.*L2/);
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await chooseLink(page, "full");
    await expect.poll(() => clipboard(page)).toMatch(/&level=2$/);
    const href = await clipboard(page);
    const reopened = await page.context().newPage();
    await reopened.goto(href);
    await waitForPlan(reopened);
    await expect(pressed(reopened)).toHaveText("L2");
    await expect(reopened.locator(".pz-stage svg")).toContainText(/Reading\s*room/i);
    await reopened.close();
    await page.bringToFront();
    await levelButtons(page).nth(0).click();
    await expect(pressed(page)).toHaveText("L1");
    await openShare(page);
    await expect(page.locator("#linkLevel")).toContainText("L1");
    await chooseLink(page, "full");
    await expect.poll(() => clipboard(page)).toMatch(/&level=1$/);
    // Copy recompresses in the browser. Its source token can differ from the Node fixture.
    expect(new URL(page.url()).hash).toMatch(/^#z=[A-Za-z0-9_-]+&level=1$/);
    expect(await clipboard(page)).toBe(page.url());
    await levelButtons(page).nth(1).click();
    await expect(pressed(page)).toHaveText("L2");
    await expect.poll(() => new URL(page.url()).hash).toMatch(/&level=2$/);
    await page.reload();
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L2");
    await expect(page.locator(".pz-stage svg")).toContainText(/Reading\s*room/i);
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await chooseLink(page, "full");
    await expect.poll(() => clipboard(page)).toMatch(/#z=[A-Za-z0-9_-]+&level=2$/);
    expect(await clipboard(page)).toBe(page.url());
  });

  test("a gallery plan's storey survives a reload; an unpicked one and the next plan name none", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");
    // Nothing picked: the address is the plan's alone, as before.
    await expect.poll(() => new URL(page.url()).hash).toMatch(/^#z=[A-Za-z0-9_-]+$/);
    await levelButtons(page).nth(2).click();
    await expect.poll(() => new URL(page.url()).hash).toMatch(/^#z=[A-Za-z0-9_-]+&level=3$/);
    await page.reload();
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L3");
    // Another building: its lowest storey, and no storey in the address for a reload to carry over.
    await pickExample(page, "Two-storey (2 levels)");
    await expect(levelButtons(page)).toHaveCount(2);
    await expect.poll(() => new URL(page.url()).hash).toMatch(/^#z=[A-Za-z0-9_-]+$/);
    await expect(pressed(page)).toHaveText("L1");
  });

  test("a saved draft at a bare address keeps its storey on reload, without the source and for that draft alone", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickExample(page, "Townhouse (3 levels)");
    await expect.poll(() => new URL(page.url()).hash).toMatch(/^#z=/);
    // The draft, reopened at the bare address.
    await page.goto("about:blank");
    await page.goto("/");
    await waitForPlan(page);
    await levelButtons(page).nth(1).click();
    await expect.poll(() => new URL(page.url()).hash).toBe("#level=2");
    await page.reload();
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L2");
    expect(new URL(page.url()).hash).toBe("#level=2");
    // The draft changed meanwhile (another tab): the storey was not picked on this one.
    await page.evaluate((src) => localStorage.setItem("archlang.pg.source", src), RIVERSIDE);
    await page.reload();
    await waitForPlan(page);
    await expect(levelButtons(page)).toHaveCount(2);
    await expect(pressed(page)).toHaveText("L1");
    await expect.poll(() => new URL(page.url()).hash).toBe("");
  });

  test("an unreadable link cannot pick a draft's storey, but the reader can", async ({ page }) => {
    await page.goto("/");
    await page.evaluate((src) => localStorage.setItem("archlang.pg.source", src), TOWNHOUSE);
    await page.goto("about:blank");
    await page.goto("/#z=!!!&level=3&edit");
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L1");
    await levelButtons(page).nth(1).click();
    await expect(pressed(page)).toHaveText("L2");
    expect(new URL(page.url()).hash).toBe("#z=!!!&level=2&edit");
    await page.reload();
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L2");
    await page.evaluate((src) => localStorage.setItem("archlang.pg.source", src), RIVERSIDE);
    await page.reload();
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L1");
    expect(new URL(page.url()).hash).toBe("#z=!!!&edit");
  });

  test("replacing a linked plan with a single storey clears the note and the link target", async ({ page }) => {
    await page.goto(`/${await shareHash(RIVERSIDE)}&level=2`);
    await waitForPlan(page);
    await expect(pressed(page)).toHaveText("L2");
    await pickExample(page, "Studio (1BR)");
    await expect(page.locator("#storeys")).toBeHidden();
    await openShare(page);
    await expect(page.locator("#linkLevel")).toBeHidden();
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await chooseLink(page, "full");
    await expect.poll(() => clipboard(page)).toMatch(/#z=[A-Za-z0-9_-]+$/);
  });

  test("a missing storey is explained once, and the next copy names the actual page", async ({ page }) => {
    await page.goto(`/${await shareHash(RIVERSIDE)}&level=9`);
    await waitForPlan(page);
    const message = "This link's storey L9 isn't in this plan. Showing L1.";
    await expect(page.locator("#statusText")).toHaveText(message);
    await expect(pressed(page)).toHaveText("L1");
    await page.locator("#statusDismiss").click();
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await chooseLink(page, "full");
    await expect.poll(() => clipboard(page)).toMatch(/&level=1$/);
    await levelButtons(page).nth(1).click();
    await expect(pressed(page)).toHaveText("L2");
    await expect(page.locator("#statusText")).not.toHaveText(message);
  });
});

/**
 * Card RM9.214: another storey is drawn under the same view. Riverside's two A3 sheets start at
 * different plan points, so a view kept as it was moved the stair by the difference (about 2.5 m of
 * plan); now a point of the plan stays under the same pixel, whatever the view, and FIT still finds
 * a drawing dragged out of sight, from the keyboard and by touch.
 */
test.describe("a storey under the same view (RM9.214)", () => {
  test.use({ hasTouch: true });

  /** Two corners of the stair well, which both storeys draw at the same plan millimetres. */
  const SHARED: [number, number][] = [
    [3450, 150],
    [4450, 2830],
  ];
  /** Each sheet's viewBox: the page says which storey is drawn. */
  const SHEET = { L1: "-7650 -10127.5 29700 42000", L2: "-7762.5 -12750 29700 42000" };
  const svg = (page: Page) => page.locator(".pz-stage svg");

  /** Where the drawing on screen puts the shared points, in CSS px (through its own CTM). */
  const project = (page: Page): Promise<[number, number][]> =>
    svg(page).evaluate((el, pts) => {
      const m = (el as SVGSVGElement).getScreenCTM()!;
      return pts.map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(m);
        return [p.x, p.y] as [number, number];
      });
    }, SHARED);

  const drift = (a: [number, number][], b: [number, number][]) =>
    Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1])));

  async function pick(page: Page, storey: "L1" | "L2"): Promise<void> {
    await levelButtons(page)
      .nth(storey === "L1" ? 0 : 1)
      .click();
    await expect(svg(page)).toHaveAttribute("viewBox", SHEET[storey]);
  }

  /** Ten switches there and back: the shared points never leave their pixel. */
  async function tenRoundTrips(page: Page, what: string): Promise<void> {
    const start = await project(page);
    for (let i = 0; i < 10; i++) {
      await pick(page, "L2");
      expect(drift(start, await project(page)), `${what}: L2, round ${i + 1}`).toBeLessThanOrEqual(1);
      await pick(page, "L1");
      expect(drift(start, await project(page)), `${what}: L1, round ${i + 1}`).toBeLessThanOrEqual(1);
    }
  }

  /** How much of the drawing is inside the stage's box: none of it, a part, or the whole. */
  const inSight = (page: Page): Promise<"none" | "part" | "whole"> =>
    svg(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const v = el.closest(".pz-viewport")!.getBoundingClientRect();
      if (r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom) return "whole";
      return r.right > v.left && r.left < v.right && r.bottom > v.top && r.top < v.bottom ? "part" : "none";
    });
  /** The drawing's on-screen size over the stage's, on its limiting side: 0.94 when fitted whole. */
  const overStage = (page: Page): Promise<number> =>
    svg(page).evaluate((el) => {
      const s = el.getBoundingClientRect();
      const v = el.closest(".pz-viewport")!.getBoundingClientRect();
      return Math.max(s.width / v.width, s.height / v.height);
    });

  for (const [name, size] of [
    ["desktop", { width: 1280, height: 720 }],
    ["narrow", { width: 390, height: 844 }],
  ] as const) {
    test(`${name}: ten switches there and back leave the stair where it was`, async ({ page }) => {
      const problems = watchForProblems(page);
      await page.setViewportSize(size);
      await page.goto(`/${await shareHash(RIVERSIDE)}`);
      await waitForPlan(page);
      await expect(svg(page)).toHaveAttribute("viewBox", SHEET.L1);
      // The opening view first: a plan on paper glides to its drawing once the worker has measured it.
      await expect.poll(() => overStage(page)).toBeGreaterThan(1.05);
      await expect(page.locator(".pz-stage.pz-glide-fast, .pz-stage.pz-glide-base")).toHaveCount(0);

      // The page's own first view, then one the visitor made: dragged, and zoomed at a point.
      await tenRoundTrips(page, "the first view");
      const box = (await page.locator(".pz-viewport").boundingBox())!;
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x - 43, at.y + 61, { steps: 4 });
      await page.mouse.up();
      await page.mouse.wheel(0, -380);
      await tenRoundTrips(page, "a panned and zoomed view");

      // Dragged out of sight, on the other storey: FIT brings the sheet back.
      await pick(page, "L2");
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + 5000, at.y + 5000, { steps: 4 });
      await page.mouse.up();
      await expect.poll(() => inSight(page)).toBe("none");
      const fit = page.locator('.pz-toolbar [data-pz="fit"]');
      if (name === "desktop") {
        await fit.focus();
        await page.keyboard.press("Enter");
      } else await fit.tap();
      // The whole sheet, not a corner of it.
      await expect.poll(() => inSight(page)).toBe("whole");
      await expect(page.locator(".pz-stage.pz-glide-fast, .pz-stage.pz-glide-base")).toHaveCount(0);
      // Back on the other storey the plan has not moved, so its sheet stands 2.46 m of plan higher: still there.
      const fitted = await project(page);
      await pick(page, "L1");
      expect(drift(fitted, await project(page)), "FIT, then the other storey").toBeLessThanOrEqual(1);
      expect(await inSight(page)).not.toBe("none");

      expect(problems.consoleErrors).toEqual([]);
      expect(problems.pageErrors).toEqual([]);
    });
  }
  // The first visit's path: the drawing built into the page is taken over as it is (`adopt`), and the first
  // storey picked brings the app up, whose first render draws that storey under the view on screen.
  test("the first storey picked on a first visit is laid under the built-in drawing's view", async ({ page }) => {
    await paperHouse(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await expect(page.locator("#storeys")).toBeVisible();
    await expect(page.locator(".pz-stage svg:not([data-prerendered])")).toHaveCount(1);
    await expect(svg(page)).toContainText("Hall");
    const first = await svg(page).getAttribute("viewBox");
    const start = await project(page);
    await levelButtons(page).nth(1).click();
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
    await waitForPlan(page);
    await expect(svg(page)).not.toHaveAttribute("viewBox", first!);
    await expect(svg(page)).toContainText("Study");
    expect(drift(start, await project(page))).toBeLessThanOrEqual(1);
  });

  // Pages that cannot be laid over each other: an edit that takes the storey on screen away and puts the
  // plan on paper lands on a sheet where a page with no paper was. Whatever the view was, the sheet is fitted.
  test("a sheet that takes the place of a page with no paper is fitted whole", async ({ page }) => {
    const storey = (n: number) =>
      `  level ${n} "S${n}" {\n    wall id=a${n} partition thickness 150 { (0,0) (6000,0) (6000,${3000 * n}) }\n  }\n`;
    const bare = `plan "Two" {\n  units mm\n  height 3000\n${storey(1)}${storey(2)}}\n`;
    const onPaper = `plan "One" {\n  units mm\n  height 3000\n  paper A3 landscape\n  scale 1:100\n${storey(1)}}\n`;
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoEdit(page, await shareHash(bare));
    await waitForPlan(page);
    await levelButtons(page).nth(1).click();
    await expect(levelButtons(page).nth(1)).toHaveAttribute("aria-pressed", "true");
    await waitForPlan(page);
    // A view of the visitor's own, far from any fit.
    const box = (await page.locator(".pz-viewport").boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -900);
    await page.mouse.down();
    await page.mouse.move(at.x + 260, at.y + 180, { steps: 4 });
    await page.mouse.up();
    expect(await inSight(page)).toBe("part");
    await setEditorSource(page, onPaper);
    await waitForPlan(page);
    await expect(svg(page)).toHaveAttribute("viewBox", /42000 29700$/);
    await expect.poll(() => inSight(page)).toBe("whole");
    expect(await overStage(page)).toBeCloseTo(0.94, 2);
  });
});
