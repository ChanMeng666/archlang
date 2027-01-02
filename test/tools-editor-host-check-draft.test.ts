/** The same edit checks, copied out of the repository, serve a second project by changing data only (AF113). */
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sha256 } from "./helpers/digest.js";
import { packedList } from "./helpers/npm-pack.js";
import { mkTmp } from "./helpers/tmp.js";

type Any = any;
const README = readFileSync("tools/editor-host/example/projects/README.md", "utf8").replaceAll("\r\n", "\n");
/** What the README says to copy. The test copies nothing else. */
const COPIED = README.split("\ncp tools/")[1]!
  .split(" my-check/")[0]!
  .split(/[\s\\]+/)
  .map((path) => (path.startsWith("tools/") ? path : `tools/${path}`));
const example = (path: string) => readFileSync(`tools/editor-host/example/projects/${path}`, "utf8");

const HOUSE = example("house/current.arch");
const SHOP = example("workshop/current.arch");
const SHOP_RULES = JSON.parse(example("workshop/constraints.json"));
const HOUSE_RULES = JSON.parse(example("house/constraints.json"));
/** The workshop's rules with one thing changed. */
const rules = (change: (c: Any) => void) => {
  const copy = structuredClone(SHOP_RULES);
  change(copy);
  return copy;
};
const moved = (source: string, to: number | string) => source.replace(/(let (?:divider|split) = ).*/, `$1${to}`);

describe.skipIf(!existsSync("dist/index.js"))("the copied check, beside the packed package", () => {
  let root: string;
  let project: string;
  let runs = 0;

  function npm(cwd: string, args: string[]) {
    return execFileSync("npm", [...args, "--offline", "--ignore-scripts", "--no-update-notifier"], {
      cwd,
      env: { ...process.env, npm_config_pack_destination: root, npm_config_cache: join(root, "cache") },
      encoding: "utf8",
      shell: process.platform === "win32",
      timeout: 25_000,
    });
  }
  const copyCheck = (to: string) => {
    mkdirSync(to, { recursive: true });
    for (const path of COPIED) cpSync(path, join(to, basename(path)));
  };

  beforeAll(() => {
    root = mkTmp("check-draft-");
    const [pack] = packedList<{ filename: string }>(npm(".", ["pack", "--json"]));
    project = join(root, "house-project");
    copyCheck(project);
    npm(project, ["init", "-y"]);
    cpSync(join(root, pack!.filename), join(project, "local.tgz"));
    npm(project, ["install", "./local.tgz", "--omit=optional", "--no-audit", "--no-fund"]);
  }, 60_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const call = (cwd: string, args: string[]) =>
    new Promise<{ status: Any; json: Any; text: string; bytes: number }>((done, fail) =>
      execFile(process.execPath, ["check-draft.mjs", ...args], { cwd, timeout: 25_000 }, (error, stdout, stderr) => {
        const status = error ? error.code : 0;
        try {
          done({ status, json: JSON.parse(stdout), text: stderr, bytes: stdout.length + stderr.length });
        } catch {
          fail(new Error(`exit ${status}, no JSON: ${stderr}`));
        }
      }),
    );
  const flags = (dir: string) =>
    ["current.arch", "draft.arch", "constraints.json", "grant.json"].flatMap((file) => [
      `--${file.split(".")[0]}`,
      join(dir, file),
    ]);

  /** One call on its own four files. The grant names the current file unless a case says otherwise. */
  async function check(current: string, draft: string, constraints: Any, to: Any, grant: Any = {}) {
    const dir = join(project, `case ${++runs}`);
    mkdirSync(dir);
    writeFileSync(join(dir, "current.arch"), current);
    writeFileSync(join(dir, "draft.arch"), draft);
    writeFileSync(join(dir, "constraints.json"), JSON.stringify(constraints));
    writeFileSync(join(dir, "grant.json"), JSON.stringify({ current: sha256(current), change: { to }, ...grant }));
    const before = snapshot(dir);
    const result = await call(project, flags(dir));
    expect(snapshot(dir)).toEqual(before);
    expect(result.status).toBe({ accepted: 0, refused: 2, "not-run": 3 }[result.json.verdict as string]);
    expect(result.json.exit).toBe(result.status);
    expect(result.json.reasons.length > 0).toBe(result.status !== 0);
    return result;
  }
  const snapshot = (dir: string) =>
    readdirSync(dir).map((f) => [f, statSync(join(dir, f)).mtimeMs, readFileSync(join(dir, f), "utf8")]);
  const codes = ({ json }: Any): string[] => json.reasons.map((r: Any) => r.code);
  const opening = ({ json }: Any, id: string) => json.checks.openings.find((o: Any) => o.id === id);

  it("checks the house, then the workshop in a folder that knows nothing of the house", async () => {
    const files = readdirSync(project).filter((f) => f.endsWith(".mjs"));
    expect(files).toEqual(["changes.mjs", "check-draft.mjs", "digest.mjs", "wall-check.mjs"]);
    const second = join(root, "workshop-project");
    copyCheck(second);
    cpSync(join(project, "node_modules"), join(second, "node_modules"), { recursive: true });
    cpSync("tools/editor-host/example/projects/house", join(project, "house"), { recursive: true });
    cpSync("tools/editor-host/example/projects/workshop", join(second, "workshop"), { recursive: true });
    const [house, shop] = await Promise.all([call(project, flags("house")), call(second, flags("workshop"))]);

    // 5000 to 4500. The entrance and the window stand where they stood, and the door keeps 1049.
    expect([house.status, house.json.verdict, house.json.reasons]).toEqual([0, "accepted", []]);
    expect(opening(house, "inside")).toMatchObject({
      before: { x: 5000, y: 4000 },
      after: { x: 4500, y: 4000 },
      widthMm: { wanted: 1049, found: 1049 },
      position: "free",
    });
    // By hand: 9900 - 2900 = 7000 for the north door. The west window is halfway down 6800, from 100.
    expect([shop.status, shop.json.verdict]).toEqual([0, "accepted"]);
    expect(shop.json.checks.wall).toEqual({ status: "holds", requestedMm: 4400, landedMm: 4400 });
    expect(opening(shop, "north")).toMatchObject({ after: { x: 7000, y: 100 }, position: "holds", rooms: "holds" });
    expect(opening(shop, "west")).toMatchObject({ after: { x: 100, y: 3500 }, widthMm: { wanted: 1600, found: 1600 } });
    expect(opening(shop, "link")).toMatchObject({ before: { x: 4000, y: 3500 }, after: { x: 4400, y: 3500 } });
    expect(shop.json.diff).toEqual(["from line 4:", "-  let divider = 4000", "+  let divider = 4400"]);
    expect(shop.text).toMatch(/^ACCEPTED\./);
    expect(shop.text).toContain("link: (4000, 3500) -> (4400, 3500); may move");
    expect(shop.json.inputs.draft.sha256).toBe(sha256(example("workshop/draft.arch")));

    // Take the example away. Each project still reads its own plan.
    for (const dir of [project, second]) {
      const copy = `${dir}-without`;
      cpSync(join(dir, "node_modules"), join(copy, "node_modules"), { recursive: true });
      writeFileSync(join(copy, "plan.arch"), dir === second ? SHOP : HOUSE);
      const read = `import { readFileSync } from "node:fs";
import { describe } from "@chanmeng666/archlang";
console.log(JSON.stringify(describe(readFileSync("plan.arch", "utf8"))));`;
      writeFileSync(join(copy, "read.mjs"), read);
      const facts = JSON.parse(execFileSync(process.execPath, ["read.mjs"], { cwd: copy, encoding: "utf8" }));
      expect(facts.rooms.map((r: Any) => r.id)).toEqual(dir === second ? ["work", "hall"] : ["bedroom", "living"]);
    }
  }, 60_000);

  it("refuses a rolled back width, a lost opening and any other extra change", async () => {
    const good = moved(SHOP, 4400);
    const [oldWidth, narrow, lost, lostInner, noDoor, comment, crlf, parent] = await Promise.all([
      check(HOUSE, moved(HOUSE, 4500).replace("width 1049", "width 900"), HOUSE_RULES, 4500),
      check(SHOP, good.replace("width 1600", "width 1400"), SHOP_RULES, 4400),
      check(SHOP, good.replace(/.*id=west.*\n/, ""), SHOP_RULES, 4400),
      check(SHOP, good.replace(/.*id=link.*\n/, ""), SHOP_RULES, 4400),
      check(SHOP, good.replace(/.*id=north.*\n/, ""), SHOP_RULES, 4400),
      check(SHOP, good.replace("grid 10", "grid 10 # checked"), SHOP_RULES, 4400),
      check(SHOP, good.replaceAll("\n", "\r\n"), SHOP_RULES, 4400),
      check(SHOP, SHOP, SHOP_RULES, 4400),
    ]);
    // Both locks hold here: only the width says what went wrong.
    expect(oldWidth.json.checks.locks).toBe("holds");
    expect(codes(oldWidth)).toEqual(["outside-grant", "opening-changed"]);
    expect(oldWidth.text).toContain("because: inside: width 1049 to 900");
    expect(codes(narrow)).toEqual(["outside-grant", "lock-changed"]);
    expect(narrow.text).toContain("because: west: width 1600 mm → 1400 mm");
    expect(README).toContain(narrow.text.split("\n").slice(0, 3).join("\n"));
    expect(codes(lost)).toEqual(["outside-grant", "opening-removed"]);
    expect(lost.text).toContain("because: west is gone");
    expect(codes(lostInner)).toContain("opening-removed");
    expect(codes(noDoor)).toEqual(["outside-grant", "opening-removed", "new-warnings", "entrance"]);
    expect(codes(comment)).toEqual(["outside-grant"]);
    expect(codes(crlf)).toEqual(["outside-grant"]);
    expect(codes(parent)).toEqual(["outside-grant", "wall-off-request"]);
  }, 60_000);

  it("holds the agreed number itself to the rules", async () => {
    const [past, rounded, follows, widened] = await Promise.all([
      check(SHOP, moved(SHOP, 9000), SHOP_RULES, 9000),
      check(SHOP, moved(SHOP, 4405), SHOP_RULES, 4405),
      // 4000 / 5 is 800, and 4400 / 5 is 880.
      check(...pair(SHOP.replace("width 800", "width divider / 5")), SHOP_RULES, 4400),
      check(SHOP, SHOP.replace("1600", "1400"), SHOP_RULES, 0, { change: { edits: [{ old: "1600", new: "1400" }] } }),
    ]);
    expect(codes(past)).toEqual(["opening-does-not-fit"]);
    expect(past.json.checks).toMatchObject({ text: "holds", locks: "not checked", entrance: "not checked" });
    expect(opening(past, "north")).toMatchObject({ after: null, position: "not checked", features: "not checked" });
    expect(codes(rounded)).toEqual(["grid-drift", "moved-by-grid", "new-warnings"]);
    expect(rounded.json.checks.wall).toMatchObject({ requestedMm: 4405, landedMm: 4410 });
    expect(codes(follows)).toEqual(["opening-changed"]);
    expect(opening(follows, "link").differences).toEqual([{ field: "width", before: 800, after: 880 }]);
    expect([codes(widened), widened.json.checks.text]).toEqual([["lock-changed"], "holds"]);
  }, 60_000);

  const pair = (source: string, to: number | string = 4400): [string, string] => [source, moved(source, to)];

  // By hand: the north door's near jamb is at 7000 - 500 = 6500. Less 100 of wall and half the
  // 100 partition, the wall may reach 6350. Mirrored and turned plans have the same limit.
  const MIRROR = SHOP.replace("work at (100,100)", "work at (10000 - divider,100)")
    .replace("hall at (divider,100)", "hall at (100,100)")
    .replace("from end", "from start")
    .replace("work.left", "work.right");
  const TURNED = SHOP.replace("(divider - 100) x 6800", "6800 x (divider - 100)")
    .replace("(divider,100) size (9900 - divider) x 6800", "(100,divider) size 6800 x (9900 - divider)")
    .replace("hall.top", "hall.right")
    .replace("work.left", "work.top");
  const LAYOUTS: Array<[string, string, Any, (to: number) => number]> = [
    ["as drawn", SHOP, SHOP_RULES, (to) => to],
    ["mirrored", MIRROR, rules((c) => (c.wall.sense = -1)), (to) => 10000 - to],
    ["turned", TURNED, rules((c) => (c.wall.axis = "y")), (to) => to],
  ];
  it("reads the same limit as drawn, mirrored and turned, to the millimetre and below", async () => {
    await Promise.all(
      LAYOUTS.flatMap(([name, source, constraints, at]) => [
        ...[source, source.replace("  grid 10\n", "")].map(async (plan, i) => {
          const over = [6360, 6350.001][i]!;
          const [fits, not] = await Promise.all([
            check(...pair(plan, 6350), constraints, 6350),
            check(...pair(plan, over), constraints, over),
          ]);
          expect(fits.json.checks?.wall, `${name} ${i}`).toMatchObject({ status: "holds", landedMm: at(6350) });
          expect(fits.status, `${name} ${i}`).toBe(0);
          expect(codes(not), `${name} ${i}`).toEqual(["opening-does-not-fit"]);
        }),
      ]),
    );
  }, 60_000);

  it("takes decimals, feet and an opening as near the corner as a wall allows", async () => {
    const free = SHOP.replace("  grid 10\n", "");
    const feet = free.replace("width 1000", "width 3ft");
    // 500 of door, 100 of wall and half the 200 outside wall: 700 from the corner is the nearest.
    const corner = (mm: number) => SHOP.replace("2900 from end", `${mm} from end`);
    const [decimal, imperial, near, tooNear] = await Promise.all([
      check(...pair(moved(free, 4000.25), 4400.75), SHOP_RULES, 4400.75),
      check(
        ...pair(moved(feet, "13ft"), "14ft6in"),
        rules((c) => (c.openings.north.width = "3ft")),
        "14ft6in",
      ),
      check(...pair(corner(700)), SHOP_RULES, 4400),
      check(...pair(corner(690)), SHOP_RULES, 4400),
    ]);
    expect(decimal.json.checks.wall).toMatchObject({ status: "holds", landedMm: 4400.75 });
    // The language holds 14ft6in (4419.6) and 3ft (914.4) as whole millimetres.
    expect(imperial.json.checks.wall).toMatchObject({ status: "holds", landedMm: 4420 });
    expect(opening(imperial, "north").widthMm).toEqual({ wanted: 914, found: 914 });
    expect([decimal, imperial, near].map((r) => r.status)).toEqual([0, 0, 0]);
    // The plan that was there first does not draw, so the draft was never judged.
    expect([tooNear.status, codes(tooNear)]).toEqual([3, ["current-not-readable"]]);
  }, 60_000);

  it("says not run, never refused, when it could not judge the draft", async () => {
    const draft = moved(SHOP, 4400);
    const unread = async (code: string, field: string | null, run: Promise<Any>) => {
      const result = await run;
      expect([result.status, codes(result)], code).toEqual([3, [code]]);
      expect(result.json.checks).toBeNull();
      expect(result.text).toMatch(/^NOT RUN\./);
      if (field) expect(result.text).toContain(field);
    };
    const two = (order: string) => `plan "t" {\n  level ${order} {\n    room id=a at (0,0) size 3000x3000\n  }\n}\n`;
    await Promise.all([
      // The house's plan, grant or rules in the workshop's place.
      unread("stale-current", null, check(HOUSE, draft, SHOP_RULES, 4400, { current: sha256(SHOP) })),
      unread("stale-current", null, check(SHOP, draft, SHOP_RULES, 4400, { current: sha256(HOUSE) })),
      unread("current-not-readable", '"bedroom"', check(SHOP, draft, HOUSE_RULES, 4400)),
      unread(
        "constraints-do-not-match",
        '"west"',
        check(
          SHOP,
          draft,
          rules((c) => delete c.openings.west),
          4400,
        ),
      ),
      unread(
        "constraints-do-not-match",
        "1400",
        check(
          SHOP,
          draft,
          rules((c) => (c.openings.west.width = 1400)),
          4400,
        ),
      ),
      unread(
        "constraints-do-not-match",
        "west.rooms",
        check(
          SHOP,
          draft,
          rules((c) => (c.openings.west.rooms = ["hall"])),
          4400,
        ),
      ),
      unread(
        "bad-constraints",
        '"stay"',
        check(
          SHOP,
          draft,
          rules((c) => (c.openings.west.stay = true)),
          4400,
        ),
      ),
      unread(
        "bad-constraints",
        "entrance",
        check(
          SHOP,
          draft,
          rules((c) => delete c.entrance),
          4400,
        ),
      ),
      unread(
        "bad-constraints",
        "exterior",
        check(
          SHOP,
          draft,
          rules((c) => (c.entrance = "link")),
          4400,
        ),
      ),
      unread("bad-grant", null, check(SHOP, draft, SHOP_RULES, "2*2200")),
      unread("bad-grant", '"by"', check(SHOP, draft, SHOP_RULES, 4400, { by: "the sender" })),
      unread("current-not-readable", "storeys", check(two("1"), two("1"), SHOP_RULES, 4400)),
      unread("usage", "--grant", call(project, flags("case 1").slice(0, -2))),
      unread("usage", "--force", call(project, [...flags("case 1"), "--force"])),
      unread("usage", "--draft", call(project, [...flags("case 1"), "--draft", "other.arch"])),
      unread("unreadable-file", "ENOENT", call(project, flags("no such case"))),
    ]);
    // Every check but one holds. A window with no id of its own cannot be held still.
    const unnamed = (c: Any) => {
      c.openings.window_1 = c.openings.west;
      delete c.openings.west;
    };
    const open = await check(...pair(SHOP.replace("window id=west", "window")), rules(unnamed), 4400);
    expect([open.status, codes(open)]).toEqual([3, ["not-all-checked"]]);
    expect(open.text).toContain("because: not checked: whether window_1 stays (it needs an id= in the plan)\n");
    // The program without its package, then without one of its own parts.
    const bare = join(root, "bare");
    copyCheck(bare);
    await unread("tool-missing", "npm install", call(bare, flags(join(project, "case 1"))));
    const part = join(project, "part");
    copyCheck(part);
    rmSync(join(part, "wall-check.mjs"));
    await unread("tool-missing", "wall-check.mjs", call(part, flags(join(project, "case 1"))));
  }, 60_000);

  it("names an old warning it cannot compare, says what else holds and what to do", async () => {
    // The hall has no window. The warning gives its area, 40.12 m² and then 5500 x 6800 = 37.4 m².
    const lit = (source: string) => source.replace("size (9900 - divider) x 6800", "$& uses living");
    const [changed, healed, other, narrowed] = await Promise.all([
      check(...pair(lit(SHOP)), SHOP_RULES, 4400),
      // 900 wide is too narrow for a room. At 4400 that warning is gone, but the unnamed uses were skipped.
      check(...pair(moved(SHOP, 680)), SHOP_RULES, 4400),
      check(
        ...pair(
          lit(SHOP)
            .replace("living", "storage")
            .replace(
              "}\n",
              "  for i in 0..2 {\n    furniture wardrobe at (9500,1000 + i * 2000) size 1500x900\n  }\n}\n",
            ),
        ),
        SHOP_RULES,
        4400,
      ),
      check(lit(SHOP), moved(lit(SHOP), 4400).replace("1600", "1400"), SHOP_RULES, 4400),
    ]);
    expect([changed.status, codes(changed)]).toEqual([3, ["not-all-checked", "warning-not-comparable"]]);
    expect(changed.json.reasons[1]).toMatchObject({ warning: "W_HABITABLE_NO_WINDOW", on: ["hall"] });
    expect(changed.json.reasons[1].before).toContain("40.12 m²");
    expect(changed.json.reasons[1].after).toContain("37.4 m²");
    for (const text of ["W_HABITABLE_NO_WINDOW on hall", "40.12 m²", "37.4 m²", "decide", "fix the old warning"])
      expect(changed.text).toContain(text);
    expect(changed.text).not.toContain("says nothing about the draft");
    expect(changed.text).toMatch(/^NOT RUN\. .*not a yes/);
    expect(changed.text).toMatch(/checked and holds: the agreed text, the wall, .*the entrance/);

    const gone = healed.json.reasons.slice(1).map((r: Any) => [r.code, r.warning, r.on]);
    expect([healed.status, codes(healed)[0]]).toEqual([3, "not-all-checked"]);
    expect(gone).toContainEqual(["warning-not-comparable", "W_ROOM_TOO_SMALL", ["work"]]);
    expect(healed.text).toContain("W_ROOM_TOO_SMALL on work");
    expect(healed.text).toContain("uses");

    expect([other.status, codes(other)[0]]).toEqual([3, "not-all-checked"]);
    // One line draws both wardrobes: one reason, not one for each copy and each draft.
    expect(codes(other)).toEqual(["not-all-checked", "warning-not-comparable"]);
    expect(other.text).toContain("W_FURNITURE_WALL_COLLISION on wardrobe_1, wardrobe_2");
    expect(other.text).toContain('before: Furniture "wardrobe" penetrates the exterior wall');
    expect(other.text).toContain("fix the old warning");

    // Each thing it says you can do gives a yes.
    const sun = (source: string) => source.replace("}\n", "  window id=sun on hall.right at center width 1500\n}\n");
    const withSun = rules((c) => (c.openings.sun = { rooms: ["hall"], width: 1500, stays: true }));
    const stored = moved(SHOP, 680).replace("size (divider - 100) x 6800", "$& uses storage");
    const fixed = await Promise.all([
      check(...pair(sun(lit(SHOP))), withSun, 4400),
      check(...pair(stored), SHOP_RULES, 4400),
    ]);
    expect(fixed.map((f) => f.status)).toEqual([0, 0]);
    // Something known to be wrong is still a refusal.
    expect([narrowed.status, codes(narrowed)]).toEqual([2, ["outside-grant", "lock-changed"]]);
  }, 60_000);

  it("prints a new warning in full", async () => {
    const small = await check(...pair(SHOP, 680), SHOP_RULES, 680);
    expect([small.status, codes(small)]).toEqual([2, ["new-warnings"]]);
    const rows = small.json.reasons[0].warnings;
    expect(rows.map((w: Any) => [w.code, w.on])).toContainEqual(["W_ROOM_TOO_SMALL", "work"]);
    for (const { code, message } of rows) expect(small.text).toContain(`${code} on work: ${message}`);
  }, 60_000);

  it("gives the width to write when the plan's grid rounds the one in the constraints", async () => {
    const width = (mm: number | string) => rules((c) => (c.openings.north.width = mm));
    const plan = (text: string) => SHOP.replace("width 1000", `width ${text}`);
    const [feet, mms, feetOk, mmsOk, wrong] = await Promise.all([
      check(...pair(plan("3ft")), width("3ft"), 4400),
      check(...pair(plan("1049")), width(1049), 4400),
      check(...pair(plan("3ft")), width(910), 4400),
      check(...pair(plan("1049")), width(1050), 4400),
      check(...pair(plan("1049")), width(900), 4400),
    ]);
    expect([feet.status, codes(feet)]).toEqual([3, ["constraints-do-not-match"]]);
    expect(feet.text).toContain("grid 10 rounds 914 to 910. Write 910");
    expect(mms.text).toContain("grid 10 rounds 1049 to 1050. Write 1050");
    expect([feetOk.status, mmsOk.status]).toEqual([0, 0]);
    expect(wrong.text).toContain("is 1050 mm wide in the current plan, not 900");
    expect(wrong.text).not.toContain("rounds");
  }, 60_000);

  it("keeps the answer short for a long draft, and control characters out of it", async () => {
    const good = moved(SHOP, 4400);
    const doors = Array.from({ length: 60 }, (_, i) => `  door id=x${i}${"y".repeat(300)} at (${i},100) width 900\n`);
    const results = await Promise.all([
      check(SHOP, `${good}# ${"a".repeat(60_000)}`, SHOP_RULES, 4400),
      check(SHOP, good + "\n".repeat(60_000), SHOP_RULES, 4400),
      check(SHOP, good.replace("}\n", `${doors.join("")}}\n`), SHOP_RULES, 4400),
      check(SHOP, good.replace("Workshop", "\u001b[2J工作室"), SHOP_RULES, 4400),
    ]);
    for (const { status, bytes } of results) {
      expect(status).toBe(2);
      expect(bytes).toBeLessThan(40_000);
    }
    expect(results[2]!.json.checks.openingsOmitted).toBe(52);
    expect(results[3]!.text).not.toContain("\u001b");
    expect(results[3]!.text).toContain("工作室");
  }, 60_000);

  it("the README's data, call and program are the ones that run", async () => {
    const fence = (lang: string) =>
      README.split(`\n\`\`\`${lang}\n`)
        .slice(1)
        .map((part) => part.split("\n```")[0]!);
    const [constraints, grant] = fence("json");
    expect(`${constraints}\n`).toBe(example("workshop/constraints.json"));
    expect(`${grant}\n`).toBe(example("workshop/grant.json"));
    expect(JSON.parse(grant!).current).toBe(sha256(SHOP));
    expect(constraints!.split("\n")).toHaveLength(9);
    cpSync("tools/editor-host/example/projects/workshop", join(project, "workshop"), { recursive: true });
    writeFileSync(join(project, "caller.mjs"), `${fence("js")[0]}\nconsole.log(accepted);\n`);
    const said = () =>
      execFileSync(process.execPath, ["caller.mjs"], { cwd: project, encoding: "utf8", timeout: 25_000 });
    expect(said()).toBe("true\n");
    writeFileSync(join(project, "workshop/draft.arch"), SHOP);
    expect(said()).toBe("false\n");
    const shell = fence("sh")[1]!.split(/[\s\\]+/);
    expect(shell.slice(0, 2)).toEqual(["node", "check-draft.mjs"]);
    writeFileSync(join(project, "workshop/draft.arch"), moved(SHOP, 4400));
    expect((await call(project, shell.slice(2))).status).toBe(0);
  }, 60_000);
});
