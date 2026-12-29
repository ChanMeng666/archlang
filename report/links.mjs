import { run, caret, single, shot } from "./lab.mjs";
import { point } from "./point.mjs";

const cases = {
  ordinary: single,
  identifier: 'plan "I" {\n  room id=import at (0,0) size 3000x2000\n}',
  variable: 'plan "L" {\n  let import = 3000\n  room id=a at (0,0) size import x 2000\n}',
  library:
    'plan "D" {\n  import "lib/bathrooms.arch": ensuite\n  room id=a at (0,0) size 4000x3000\n  place ensuite(2400,2100) as group at (0,0)\n  wall partition thickness 150 { (0,500) (4000,500) }\n}',
};
await run(async (open) => {
  for (const [name, src] of Object.entries(cases)) {
    const p = await open(src);
    const l = (s) => p.locator(s);
    const row = src.split("\n").findIndex((t) => t.includes("room id")) + 1;
    await caret(p, row, 4);
    await p.waitForTimeout(150);
    const marked = await l(".pg-mark").count();
    const span = await l('.pz-stage [data-arch-kind="room"][data-arch-primary]').first().getAttribute("data-span");
    await caret(p, 1, 0);
    if (name === "library") {
      await point(p, 2050, 1650);
      console.log("library fixture", await l(".cm-activeLine").textContent(), "marks", await l(".pg-mark").count());
      await l(".rc-close").click();
    }
    await point(p, 2400, 1000);
    await l(".room-card").waitFor();
    await p.waitForTimeout(250);
    console.log(
      name,
      span,
      "marks",
      marked,
      "clicked",
      (await l(".cm-activeLine").textContent()).trim(),
      "card",
      await l(".room-card :is(.rc-note,.rc-jump)").textContent(),
    );
    if (name === "identifier") await shot(p, "identifier");
    await p.close();
  }
});
