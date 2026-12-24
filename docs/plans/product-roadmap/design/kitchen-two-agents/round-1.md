# Task 1: prefer a target position for the dishwasher

Work only in this directory. Do not read other projects on this machine. Use Node.js 22 or later.

**Start from** the public example <https://github.com/ChanMeng666/archlang-kitchen> at commit
`bec8fc2a41a58c02251f441d1cf13157f9a3ed31`. Its README has the installation steps and a picture of the
kitchen. Do not push to it or open anything there. A checkout of the ArchLang compiler is not available;
use the published npm package that the example pins.

**Goal.** The owner knows where the left edge of the dishwasher `dw` should be. Choose the nearest
position that passes the example's own checks, and save the plan. All values are whole millimetres.

1. Candidates are the example's: every 100 mm along the lower wall, plus the position in the plan.
2. The nearest passing candidate to the target wins. A tie goes to the smaller move from the position in
   the plan, then to the smaller coordinate.
3. If the winner is more than **600 mm** from the target, refuse. Exactly 600 mm is accepted. Keep this
   limit as one named constant.
4. Refuse a target that is missing, is not a whole number, or lies outside the range the dishwasher's left
   edge can take in that room. Refuse a plan with no passing position and any plan the example refuses.
5. The saved plan is the input with that one coordinate changed and every other byte the same.

**Deliver** `delivery/kitchen-target.tgz`. Someone with only that file and npm must be able to use it. It
unpacks into one folder. In that folder, `npm ci --ignore-scripts` and then this command must work:

```sh
node target.mjs INPUT.arch TARGET OUTPUT.arch
```

On success it writes OUTPUT and prints one JSON object with at least `x`, the chosen left edge. On a refusal
it exits with a non-zero code, prints the reason on stderr and writes no file. It never overwrites a file.
Include a `HANDOFF.md` for the next person: what it does, how to run it, where the limit is, how to check it,
how to remove it. Keep the licence of anything you copy.

**Check with these coordinates.** For `galley.arch`, target 3200 selects 3200: the centre is 3500, 400 mm from
the supply connection at 3100. Target 1500 selects 900.

Also save `delivery/target-3200.arch`, and write `REPORT.md`: package versions used, commands that failed and
why, how many times you ran the program before it was right, anything you looked up outside this file and
the example, and any question you would have asked.
