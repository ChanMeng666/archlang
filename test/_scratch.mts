const { cliReaders, cliFruitful, BARREN } = await import("./tables/hostile-cli.js");
const { runLaws, unknownIds, findingKey, argumentEcho } = await import("./helpers/hostile-laws.js");
const { ID_RULES, ID_MAPS } = await import("./tables/hostile-id-rules.js");
const { knownKeys } = await import("./tables/hostile-known.js");
const { RELATIVE_FIELDS } = await import("./tables/hostile-move-rules.js");
const { noMoveLaw } = await import("./tables/hostile-subjects.js");
const all = cliReaders(); const sel = process.argv[2] ? new RegExp(process.argv[2]) : /./;
const rs = all.readers.filter((r:any)=>sel.test(r.name)); console.log(rs.length, "readers; notRun", all.notRun.length, "noValue", all.noValue);
const readers = Object.fromEntries(rs.map((r:any)=>[r.name,r.read]));
const T=Date.now(); const run = await runLaws(readers, { noAcross: true, noMove: noMoveLaw, fruitful: cliFruitful, relative:(f:string)=>f in RELATIVE_FIELDS });
const known = knownKeys(Object.keys(readers)); const seen = new Set<string>();
for (const f of run.findings) if (!known.has(findingKey(f))) { const k=f.reader+"|"+f.law; if (seen.has(k)) continue; seen.add(k); console.log("NEW", findingKey(f), "::", f.detail.slice(0,300)); }
for (const k of known.keys()) if(!run.findings.some((f:any)=>findingKey(f)===k)) console.log("FIXED", k);
console.log("BARREN", [...run.answered].filter(([,v]:any)=>v.length===0).map(([k]:any)=>k).join(" ; "));
const rows = new Map<string,number>(); for (const [,v] of run.answered) for (const r of v as string[]) rows.set(r,(rows.get(r)??0)+1); console.log("ROWS", JSON.stringify([...rows]));
const u = unknownIds(run.samples, ID_RULES, ID_MAPS); console.log("IDF", u.idFields.length, [...new Set(u.violations.map((v:string)=>v.replace(/^.* on [^:]*: /,"")))].slice(0,30).join(" || "));
console.log("ms", Date.now()-T, "calls", run.calls); process.exit(0);
