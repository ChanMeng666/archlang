import { strict as assert } from "node:assert";
import { local, log } from "./local.mjs";
import { variants as v } from "./plans.mjs";
await local(async ({ call, cli }) => {
  for (const source of [v.unassigned, v.assigned]) {
    for (const room of [undefined, "a"]) {
      const select = "schedule_fixtures";
      const m = await call("describe", { source, room, select });
      const c = await cli(["describe", "-", "--select", select, ...(room ? ["--room", room] : [])], source);
      assert.equal(c.status, 0);
      assert.deepEqual(m.schedule_fixtures, c.data.schedule_fixtures);
      log(source, room ?? "whole", m.schedule_fixtures, m.scope.not_narrowed ?? [], m.scope.omitted);
    }
  }
});
