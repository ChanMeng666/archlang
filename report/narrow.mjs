import { run } from "./lab.mjs";
import { floors, inspect } from "./floors.mjs";
await run(async (open) => {
  const p = await open(floors(10), { viewport: { width: 390, height: 844 }, hasTouch: true });
  await inspect(p);
});
