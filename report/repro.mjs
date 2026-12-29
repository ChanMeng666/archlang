// Run from the repository root after npm run build.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

const names = process.argv.slice(2);
for (const file of names.length ? names : readdirSync("report").filter(f => f.endsWith(".arch")).sort()) {
  function cli(command, ...flags) {
    const args = ["dist/cli.js", command, "report/" + file, "--json", ...flags];
    const result = JSON.parse(execFileSync(process.execPath, args, {encoding:"utf8"}));
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    return result;
  }
  const d = cli("describe","--facts","egress,clearances");
  const diagnostics = cli("lint").diagnostics;
  const {access,circulation,egress} = d;
  let view;
  switch (file) {
    case "cabinet.arch":
      view = {walk:circulation.rooms[0], blocked_by:d.clearances.doorways[0].approach.blocked_by};
      break;
    case "gate.arch":
      view = {exits:egress.exits,hops:egress.rooms[0].hops,entrances:access.entrances};
      break;
    case "gap.arch":
      view = {entrances:access.entrances,edge:access.edges[0],room:access.rooms[0]};
      break;
    default: throw new Error(file);
  }
  console.log(file, JSON.stringify({...view, codes:diagnostics.map(d => d.code)}));
}
