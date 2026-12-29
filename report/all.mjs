// node --import tsx report/all.mjs
import { affected, issues } from "./sweep.mjs";
import { flagged } from "./disk.mjs";
import { count, routesStart } from "./generate.mjs";
const union = (...sets) => new Set(sets.flatMap((s) => [...s]));
const unsafe = union(
  ...[...issues].filter(([t]) => /^(new |lost-comment |unneeded-head)/.test(t)).map(([, rows]) => rows),
);
console.log({
  plans: process.argv.includes("--routes") ? count - routesStart : count,
  unsafeMachinePlans: unsafe.size,
  coreIssues: affected.size,
  diskIssues: flagged.size,
  affectedPlans: union(affected, flagged).size,
});
