# Task 2: change the limit, repair one plan, then remove the tool

Work only in this directory. Do not read other projects on this machine. Use Node.js 22 or later. You have
`kitchen-target.tgz` and `plan.arch`. Nobody can tell you more about them. Do not fetch the example repository
or a compiler checkout; installing from npm is fine.

1. Unpack the archive and follow its `HANDOFF.md`. `plan.arch` does not compile. Repair the mistake without
   removing what the statement asks for, and save the result as `out/fixed.arch`.
2. The tool refuses a winner that is more than 600 mm from the target. Raise that limit to **700 mm**. Exactly
   700 mm is accepted. Nothing else about the choice changes.
3. Using `out/fixed.arch`, save `out/target-1500.arch` and `out/target-1600.arch` for the targets 1500 and 1600.
   Both should put the dishwasher's left edge at 900.
4. Pack the changed tool as `out/kitchen-target-2.tgz`, with the same rules as before: one folder, `npm ci
   --ignore-scripts`, then `node target.mjs INPUT.arch TARGET OUTPUT.arch`. Bring `HANDOFF.md` up to date.
5. Remove the unpacked tool and its dependencies from this directory. In a new folder `after/`, install only
   `@chanmeng666/archlang`, the version the tool pinned, and show that all three plans in `out/` still compile.

Write `REPORT.md`: package versions used, commands that failed and why, the steps it took to find the mistake
and the limit, anything you looked up outside the files you were given, and any question you would have asked.
