import { run, ready, caret } from "./lab.mjs";
import { point } from "./point.mjs";

const multi = `plan "B" {
  level 1 "Lower" {
    room id=a at (0,0) size 4000x3000 label "A" floor timber
    wall partition thickness 200 status demolish { (0,900) (4000,900) }
  }
  level 2 "Upper" {
    room id=b at (0,0) size 3000x2000 label "B"
    wall exterior thickness 150 { (0,0) (3000,0) }
  }
}`;
const over = `plan "W" {
  room id=a at (0,0) size 4000x3000
  wall partition thickness 200 status demolish { (0,700) (4000,700) }
  wall partition thickness 100 { (0,700) (4000,700) }
}`;
const label = `plan "C" {
  room id=a at (0,0) size 4000x3000 label "Room"
  wall partition thickness 200 status demolish { (0,1500) (4000,1500) }
}`;

await run(async (open) => {
  for (const [src, width] of [
    [multi, 1360],
    [multi, 390],
    [over, 1360],
    [label, 1360],
  ]) {
    const p = await open(src, { viewport: { width, height: 844 }, hasTouch: width === 390 });
    const l = (s) => p.locator(s);
    const mobile = async (view) => {
      if (width === 390) await l('button[data-mview="' + view + '"]').click();
    };
    const mark = async (title) => {
      await p.waitForTimeout(380);
      console.log(
        title,
        (await l(".pg-mark-line").allTextContents()).map((x) => x.trim()),
        await l(".pg-wall-mark g path").evaluateAll((a) => a.map((b) => b.getAttribute("d"))),
        await l(".room-card:visible").count(),
      );
    };
    const pick = async (x, y) => {
      const hit = await point(p, x, y);
      if (y === 1026) await l(".pg-mark-line").filter({ hasText: "room id=a" }).waitFor({ state: "attached" });
      else {
        await l(".pg-wall-mark g path").first().waitFor({ state: "attached" });
        await l(".pg-mark-line")
          .filter({ hasText: y === 700 ? "thickness 100" : y === 0 ? "wall exterior" : "status demolish" })
          .waitFor({ state: "attached" });
      }
      await mark([x, y, hit].join("/"));
      if (await l(".rc-close").isVisible()) await l(".rc-close").click();
    };
    console.log(src.slice(0, 8), width);
    await mobile("plan");
    if (src === multi) {
      await pick(3100, 900);
      await mobile("code");
      console.log("code line", (await l(".cm-activeLine").textContent()).trim());
      await l(".cm-line").filter({ hasText: "room id=a" }).first().click();
      await mobile("plan");
      console.log("room marks", await l(".pg-mark").count());
      await l('[data-level="2"]').click();
      await l('[data-level="2"][aria-pressed=true]').waitFor();
      await ready(p);
      await mark("other level");
      await pick(1700, 0);
      await mobile("code");
      await l(".cm-line").filter({ hasText: "wall exterior" }).click();
      await mobile("plan");
      await mark("L2 caret");
      await mobile("code");
      await l(".cm-content").focus();
      await p.keyboard.press("Control+End");
      await p.keyboard.press("Backspace");
      await p.waitForSelector("html[data-stale]");
      await mark("stale");
      await p.keyboard.press("Control+z");
      await p.waitForSelector("html:not([data-stale])");
      await ready(p);
      console.log("undo level", await l("#storeys .active").textContent());
    } else if (src === over) {
      await caret(p, 1, 0);
      await pick(3000, 700);
      await pick(3000, 780);
    } else {
      await pick(3100, 1500);
      await pick(2000, 1026);
    }
    await p.close();
  }
});
