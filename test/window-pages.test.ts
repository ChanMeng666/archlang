/** Three HTML sheets for one ground window, with independent checks of the drawings, crops, printed references and actual fragment destinations. */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { revise } from "../scripts/dxf-receiver/door-change.js";
import { inspectPages, MAX_BYTES } from "../scripts/dxf-receiver/window-page-readback.js";
import { windowPages } from "../scripts/dxf-receiver/window-pages.js";
import { CHANGE, FAULTS, source, views } from "../scripts/dxf-receiver/window-views.js";

const earlier = views(source);
const drawings = views(revise(source, CHANGE));
const copy = await windowPages(drawings);

// One change to the delivered bytes only. No writer's list of links or destinations is passed back.
function edit(from: string, to: string) {
  const changed = copy.replace(from, to);
  expect(changed !== copy).toBe(true);
  return changed;
}

describe("host navigation on the three drawings of RM9.372 (RM9.373)", () => {
  it.each([false, true])("follows both round trips to the measured ground window (reverse %s)", async (reverse) => {
    const html = reverse ? await windowPages(drawings, true) : copy;
    const result = await inspectPages(html, drawings);
    expect(result.key).toMatchObject({ level: 1, instancePath: [], kind: "window", id: "w_a" });
    const sequence = result.pages.map((p) => [p.page, p.number, p.scale]);
    expect(sequence).toEqual(
      reverse
        ? [
            [1, "A601", "NTS"],
            [2, "A201", "1:50"],
            [3, "A101", "1:100"],
          ]
        : [
            [1, "A101", "1:100"],
            [2, "A201", "1:50"],
            [3, "A601", "NTS"],
          ],
    );
    // Independent paper positions: plan axis 2000,0 with a 200 mm wall; north jambs at
    // 6300 and 7900 from the left outline, head 2100 above datum; W01 between two row rules.
    const plan = [102, 44, 16, 2];
    expect(result.jumps.map((j) => [j.from, j.to, j.targetMm])).toEqual([
      ["A101", "A201", [158.163, 74.375, 32, 23.4]],
      ["A201", "A101", plan],
      ["A101", "A601", [22, 100, 226, 13.6]],
      ["A601", "A101", plan],
    ]);
  });

  it.each([
    ["wrong existing page", 'href="#W01-A201"', 'href="#W01-A601"', "Wrong destination page"],
    ["wrong return", 'href="#W01-A101"', 'href="#W01-A201"', "Wrong destination page"],
    ["right page alone", 'href="#W01-A201"', 'href="#A201"', "Wrong destination object"],
    ["upstairs namesake", 'x="171.663" y="102.375" width="32"', 'x="172.663" y="48.375" width="30"', "Wrong box"],
    ["neighbouring window", 'x="1200" y="-100" width="1600"', 'x="5750" y="-100" width="1500"', "Wrong box"],
    ["next row", 'y="16500" width="5650"', 'y="16840" width="5650"', "Wrong box"],
    ["two identical numbers", "<b>A601</b>", "<b>A101</b>", "Duplicate drawing number"],
    ["shifted crop", "13.5 28 270 155", "14.5 28 270 155", "Stale viewport"],
    ["shifted image", '<image x="0"', '<image x="1"', "Stale image viewport"],
    ["rescaled paper", 'height="144mm"', 'height="145mm"', "Stale viewport or scale"],
    ["partly outside", 'x="171.663"', 'x="251.501"', "Link outside viewport"],
    ["exactly on edge, but wrong object", 'x="171.663"', 'x="251.5"', "Wrong box"],
    ["negative extent", 'width="32"', 'width="-32"', "Link outside viewport"],
    ["non-finite extent", 'width="32"', 'width="NaN"', "Invalid coordinate"],
    ["missing anchor", 'href="#W01-A601"', 'href="#W01-A999"', "Missing destination"],
    ["external link", 'href="#W01-A601"', 'href="elsewhere#W01-A601"', "Non-local link"],
    ["wrong contents", 'href="#A201"', 'href="#A101"', "Wrong index or tab"],
    ["wrong active tab", 'aria-current="page"', 'aria-current="false"', "Wrong index or tab"],
    ["unreadable art", "base64,PHN2", "base64,AAAA", "Wrong source drawing"],
    ["hidden object", '<rect id="W01-A201"', '<rect visibility="hidden" id="W01-A201"', "Unsupported page override"],
  ])("rejects %s in the final HTML", async (_fault, from, to, reason) => {
    await expect(inspectPages(edit(from, to), drawings)).rejects.toThrow(reason);
  });

  it("can be located by number on paper even in reverse order and with no anchors", async () => {
    const paper = await windowPages(drawings, true, true);
    const doc = JSDOM.fragment(paper);
    expect(doc.querySelectorAll("a")).toHaveLength(0);
    expect(Array.from(doc.querySelectorAll("article h2 b"), (b) => b.textContent)).toEqual(["A601", "A201", "A101"]);
    expect(Array.from(doc.querySelectorAll("footer"), (f) => f.textContent?.match(/A\d{3}/g))).toEqual([
      ["A101"],
      ["A101"],
      ["A201", "A601"],
    ]);
    expect((await inspectPages(paper, drawings, true)).jumps).toEqual([]);
    await expect(inspectPages(paper, drawings)).rejects.toThrow("Incomplete index");
    await expect(inspectPages(paper.replace("See <span>A101", "See <span>A201"), drawings, true)).rejects.toThrow(
      "Wrong printed reference",
    );
  });

  it("stops before issue if no unique visible window can be proved", async () => {
    const ground = drawings.storeys[0]!;
    const target = ground.windows[0]!;
    const other = ground.windows[1]!;
    const storey = (windows: typeof ground.windows) => ({ ...drawings, storeys: [{ ...ground, windows }] });
    await expect(
      windowPages(storey([{ ...target, facade: { ...target.facade, hidden: "part" } }, other])),
    ).rejects.toThrow("not uniquely visible");
    await expect(windowPages(storey([target, { ...other, schedule: target.schedule }]))).rejects.toThrow(
      "Ambiguous or changed schedule room",
    );
    const plan = drawings.plans[0]!;
    const damaged = plan.svg.replace('x1="1200" y1="100" x2="2800"', 'x1="1200" y1="100" x2="2700"');
    expect(damaged !== plan.svg).toBe(true);
    // Even when the supplied SVG and the embedded bytes agree, the visible line must agree with the DXF.
    await expect(windowPages({ ...drawings, plans: [{ ...plan, svg: damaged }] })).rejects.toThrow("glazing face");
  });

  it.each([
    ["the elevation is mirrored", "north opening"],
    ["one opening is left out of the elevation", "north opening"],
    ["the plan keeps the earlier window block", "DXF block or wall gap"],
    ["the schedule is the earlier one", "Wrong glazing width"],
  ])("stops on the RM9.372 handoff where %s", async (fault, reason) => {
    await expect(windowPages(FAULTS[fault]!(drawings, earlier))).rejects.toThrow(reason);
  });

  it("checks the actual row width even with an intact frame and the correct title", async () => {
    const plan = drawings.plans[0]!;
    const row = plan.svg.indexOf(">W01</text>");
    expect(row).toBeGreaterThan(0);
    const svg = plan.svg.slice(0, row) + plan.svg.slice(row).replace(">1600</text>", ">1500</text>");
    expect(svg !== plan.svg).toBe(true);
    await expect(windowPages({ ...drawings, plans: [{ ...plan, svg }] })).rejects.toThrow(
      "Wrong schedule mark or width",
    );
  });

  it("bounds the file and tag count before the DOM and never walks an arbitrary link chain", async () => {
    expect(Buffer.byteLength(copy)).toBeLessThanOrEqual(MAX_BYTES);
    for (const extra of ["x".repeat(60_000), "<a></a>".repeat(3000), "<".repeat(128)]) {
      await expect(inspectPages(copy + extra, drawings)).rejects.toThrow("Oversized handoff");
    }
    await expect(inspectPages(edit('href="#W01-A201"', 'href="#W01-A101"'), drawings)).rejects.toThrow(
      "Wrong destination page",
    );
  });
});
