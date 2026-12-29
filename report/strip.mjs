import { run, caret, shot } from "./lab.mjs";
const source = `plan "K" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  strip right at (0,0) gap 0 height 2000 {
    room id=a size 3000
  }
}`;
const control = `plan "J" {
  wall exterior thickness 150 { (0,0) (3000,0) }
  room id=a at (0,0) size 3000x2000
}`;
await run(async (open) => {
  for (const src of [control, source]) {
    const p = await open(src);
    const l = (s) => p.locator(s);
    const row = src === control ? 3 : 4;
    await caret(p, row, 6);
    await l(".pg-mark").first().waitFor({ state: "attached" });
    const span = await l("[data-arch-kind=room]").first().getAttribute("data-span");
    console.log(src.slice(0, 8), "2D", span, src.slice(...span.split(":").map(Number)));
    await p.getByRole("button", { name: "Find in 3D" }).click();
    await l("#preview3d :is(canvas,.p3d-message):visible").first().waitFor();
    if (await l("#preview3d .p3d-message").isVisible()) {
      console.log("3D unavailable", await l("#preview3d .p3d-message").innerText());
      await p.close();
      continue;
    }
    const menu = l('.inspect-dock select[aria-label="Inspect an element"]');
    await menu.waitFor();
    await p.waitForTimeout(350);
    const show = p.getByRole("button", { name: "Show source", exact: true });
    console.log("Find", await menu.locator("option:checked").textContent(), await l("#statusText").textContent());
    const room = await menu
      .locator("option")
      .evaluateAll((options) => options.find((o) => o.textContent.endsWith(" · a"))?.value);
    if (!room) throw new Error(await menu.innerText());
    await menu.selectOption(room);
    await l(".inspect-dock").getByText("L1 / Room / a", { exact: true }).waitFor();
    console.log(
      "Show source",
      await show.count(),
      (await l(".inspect-dock").innerText()).split("\n").find((s) => s.includes("local declaration")) ?? "",
    );
    if (src === source) await shot(p, "strip");
    await p.close();
  }
});
