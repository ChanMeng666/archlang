// Each script prints observations for the current checkout. The baseline is in REPORT.md.
for (const suite of ["pairs", "locations", "finish", "graphs", "dimensions", "offsets", "scope", "open"]) {
  console.log("\n---", suite, "---");
  await import("./" + suite + ".mjs");
}
