/** Three HTML sheets for one ground window, with independent checks of the drawings, crops, printed references and actual fragment destinations. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { revise } from "../scripts/dxf-receiver/door-change.js";
import { inLayer, inspectPages, MAX_BYTES } from "../scripts/dxf-receiver/window-page-readback.js";
import { runWindowPages, windowPages } from "../scripts/dxf-receiver/window-pages.js";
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

  it.each([
    ["transparent outline", "<rect ", '<rect stroke-opacity="0" '],
    ["invisible dashes", "<rect ", '<rect stroke-dasharray="0 100000" '],
    ["extra viewport attribute", "<svg ", '<svg data-extra="1" '],
    ["image href alias", "<image ", '<image xlink:href="#elsewhere" '],
    ["frame with image attribute", "<rect ", '<rect href="#A201" '],
    ["image with frame attribute", "<image ", '<image id="other" '],
    ["viewport with a coordinate in place of its role", 'role="img"', 'x="0"'],
  ])("rejects a drawing override: %s", async (_fault, from, to) => {
    await expect(inspectPages(edit(from, to), drawings)).rejects.toThrow("Unsupported page override");
  });

  it.each([
    ["half-size SVG", "svg{width:50%}"],
    ["invisible target", "rect{display:none}"],
    ["hidden printed index", "@media print{nav{display:none}}"],
    ["hidden printed references", "@media print{footer{visibility:hidden}}"],
    ["changed paper size", "@page{size:A5}"],
    ["moved active target", "rect:target{transform:translate(25px,0)}"],
  ])("rejects a stylesheet with %s", async (_change, rule) => {
    await expect(inspectPages(edit("</style>", `${rule}</style>`), drawings)).rejects.toThrow("Unexpected stylesheet");
  });

  it.each([
    ["second stylesheet", "</head>", "</head><style>svg{display:none}</style>", "ambiguous stylesheet"],
    ["restricted media", "<style>", '<style media="screen">', "Unexpected stylesheet"],
    ["wrong type", "<style>", '<style type="text/plain">', "Unexpected stylesheet"],
    ["inline override", "<nav ", '<nav style="display:none" ', "Unsupported page override"],
    ["external CSS", "</head>", '<link rel="stylesheet" href="other.css"></head>', "Unsupported page override"],
    ["popover sheet", "<article ", "<article popover ", "Unsupported page override"],
    ["manual popover index", "<nav ", '<nav popover="manual" ', "Unsupported page override"],
    ["popover reference", "<footer>", '<footer popover="auto">', "Unsupported page override"],
    ["hidden heading", "<h2>", '<h2 aria-hidden="TRUE">', "Unsupported page override"],
    ["conditional image", "<image ", '<image systemLanguage="zz" ', "Unsupported page override"],
    ["conditional frame", "<rect ", '<rect requiredExtensions="urn:missing" ', "Unsupported page override"],
    ["unsupported feature", "<svg ", '<svg requiredFeatures="urn:missing" ', "Unsupported page override"],
    ["empty clip", "<svg ", '<svg clip="rect(0,0,0,0)" ', "Unsupported page override"],
    ["second heading", "</h2>", "</h2><h2>A601</h2>", "ambiguous sheet heading"],
    ["nested duplicate", "</h2>", "</h2><div><h2>A101</h2></div>", "ambiguous sheet heading"],
    ["missing heading", "<h2>", "<h3>", "Missing or ambiguous sheet heading"],
    ["second number", "</b>", "</b><b></b>", "ambiguous drawing number"],
    ["wrapped heading text", "<b>A101</b>", "<b><span>A101</span></b>", "Unexpected heading markup"],
    ["second paper key", "</strong>", "</strong><strong>W02</strong>", "ambiguous paper key"],
  ])("rejects %s", async (_change, from, to, reason) => {
    await expect(inspectPages(edit(from, to), drawings)).rejects.toThrow(reason);
  });

  it("requires a single head stylesheet and the linked version's screen index", async () => {
    const style = copy.slice(copy.indexOf("<style>"), copy.indexOf("</style>") + "</style>".length);
    const missing = edit(style, "");
    await expect(inspectPages(missing, drawings)).rejects.toThrow("Missing or ambiguous stylesheet");
    await expect(inspectPages(missing.replace("<body>", `<body>${style}`), drawings)).rejects.toThrow(
      "Unexpected stylesheet",
    );
    const header = copy.slice(copy.indexOf("<header>"), copy.indexOf("</header>") + "</header>".length);
    await expect(inspectPages(edit(header, ""), drawings)).rejects.toThrow("Missing or ambiguous index");
  });

  it("uses the three printed navs as indexes even when the screen header is absent", async () => {
    const paper = await windowPages(drawings, false, true);
    const header = paper.slice(paper.indexOf("<header>"), paper.indexOf("</header>") + "</header>".length);
    const withoutHeader = paper.replace(header, "");
    expect(withoutHeader).not.toContain("<header>");
    expect((await inspectPages(withoutHeader, drawings, true)).pages.map((p) => p.number)).toEqual([
      "A101",
      "A201",
      "A601",
    ]);
    await expect(inspectPages(paper.replace("<article ", "<article popover "), drawings, true)).rejects.toThrow(
      "Unsupported page override",
    );
    await expect(
      inspectPages(paper.replace("<nav ", '<nav aria-hidden="false" '), drawings, true),
    ).resolves.toMatchObject({ paper: true, jumps: [] });
    // No fragment lookup on paper. Replacing an id keeps the attribute count unchanged.
    await expect(inspectPages(paper.replace('id="W01-A601"', 'stroke-opacity="0"'), drawings, true)).rejects.toThrow(
      "Unsupported page override",
    );
    const firstNav = paper.slice(paper.indexOf("<nav "), paper.indexOf("</nav>") + "</nav>".length);
    await expect(inspectPages(paper.replace(firstNav, ""), drawings, true)).rejects.toThrow("sheet tabs");
    await expect(inspectPages(paper.replace(firstNav, `<header>${firstNav}</header>`), drawings, true)).rejects.toThrow(
      "Misplaced sheet tabs",
    );
    await expect(inspectPages(withoutHeader.replace("1. A101", "1. A601"), drawings, true)).rejects.toThrow(
      "Wrong index or tab",
    );
    await expect(
      inspectPages(paper.replace("</style>", "@media print{nav{display:none}}</style>"), drawings, true),
    ).rejects.toThrow("Unexpected stylesheet");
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

  it("reads every group of a layer, in the drawing as XML", () => {
    const { window } = new JSDOM("");
    const g = (id: string, label: string, y: number) => `<g id="${id}" inkscape:label="${label}"><line y1="${y}"/></g>`;
    const art = new window.DOMParser().parseFromString(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape">${g("A-ANNO", "A-ANNO", 1)}${g("A-ANNO-DIMS", "A-ANNO-DIMS", 2)}${g("A-ANNO-2", "A-ANNO", 3)}</svg>`,
      "image/svg+xml",
    );
    expect(inLayer(art, "A-ANNO", "line").map((l) => l.getAttribute("y1"))).toEqual(["1", "3"]);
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

// Vitest resolves the core from source. Only the standalone command needs a fresh dist/.
async function invoke(args: string[], checkBuild: () => string | undefined) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await runWindowPages(
    args,
    {
      log: (line: string) => stdout.push(line),
      error: (line: string) => stderr.push(line),
    },
    checkBuild,
  );
  return { code, stdout: stdout.join("\n"), stderr: stderr.join("\n") };
}

const command = (...args: string[]) => invoke(args, () => undefined);

describe("window-pages command", { timeout: 5_000 }, () => {
  it("stops before writing or reading if the build check fails", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "window-pages-")), "unbuilt.html");
    for (const mode of ["--write", "--check"]) {
      expect(await invoke([mode, file], () => "build required")).toEqual({
        code: 1,
        stdout: "",
        stderr: "window-pages: build required",
      });
    }
    expect(existsSync(file)).toBe(false);
  });

  it("writes a new copy, reopens its bytes and refuses to overwrite it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "window-pages-")), "linked copy.html");
    const written = await command("--write", file, "--reverse");
    expect(written).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(written.stdout).pages[0]).toMatchObject({ page: 1, number: "A601" });
    const original = readFileSync(file, "utf8");
    expect(original).toContain('<article id="A601">');
    const checked = await command("--check", file);
    expect(checked).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(checked.stdout).jumps).toHaveLength(4);
    expect(await command("--write", file, "--paper")).toMatchObject({
      code: 1,
      stdout: "",
      stderr: expect.stringContaining("EEXIST"),
    });
    expect(readFileSync(file, "utf8")).toBe(original);
  });

  it("checks the supplied file in the requested mode and reports tampering without rewriting it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "window-pages-")), "paper.html");
    expect(await command("--check", file)).toMatchObject({
      code: 1,
      stdout: "",
      stderr: expect.stringContaining("ENOENT"),
    });
    expect((await command("--paper", "--write", file)).code).toBe(0);
    const result = await command("--check", file, "--paper");
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(JSON.parse(result.stdout)).toMatchObject({ paper: true, jumps: [] });
    expect((await command("--check", file)).code).toBe(1);
    const broken = readFileSync(file, "utf8").replace("</style>", "rect{display:none}</style>");
    writeFileSync(file, broken);
    expect(await command("--check", file, "--paper")).toEqual({
      code: 1,
      stdout: "",
      stderr: "window-pages: Unexpected stylesheet",
    });
    expect(readFileSync(file, "utf8")).toBe(broken);
  });

  it("rejects missing, conflicting and unknown arguments before writing", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "window-pages-")), "unused.html");
    for (const args of [
      [],
      ["--write"],
      ["--check", file, "--reverse"],
      ["--write", file, "--check", file],
      ["--unknown"],
    ]) {
      expect(await command(...args)).toMatchObject({
        code: 1,
        stdout: "",
        stderr: expect.stringContaining("window-pages:"),
      });
    }
    expect(existsSync(file)).toBe(false);
  });
});
