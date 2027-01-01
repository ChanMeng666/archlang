const R = new URL("../../packages/archlang-3d/src/", import.meta.url).href;
const { adaptPlan, buildMesh } = await import(R + "index.ts");
const { sectionedCabinetShells } = await import(R + "mesh/t0.ts");
const { writeGlb } = await import(R + "glb/write.ts");
const { replayHtml } = await import(R + "replay/html.ts");
const { renderStill } = await import(R + "replay/video.ts");
const { writeFileSync } = await import("node:fs");
const out = process.argv[2] ?? ".";
const issue = [["drawer",300],["oven",600],["microwave",450],["cabinet",1050]];
const twin = [["drawer",300],["oven",600],["oven",600],["cabinet",900]];
async function shot(name: string, body: string, lists: Record<string, any[]>) {
  const r: any = adaptPlan(`plan "${name}" { units mm wall id=w exterior thickness 100 height 100 { (0,0) (3400,0) (3400,1100) (0,1700) close } room id=k at (0,0) size 3400x1100 label "k" ${body} }`);
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  const mesh: any = buildMesh(r.scene);
  for (const f of r.scene.levels[0].furniture) {
    const l = lists[f.id]; if (!l) continue;
    const b = sectionedCabinetShells(f, 10_000, 2_400_000, l.map(([kind, h]: any) => ({ kind, height: h * 1000 })))!;
    const n = mesh.nodes.find((n: any) => n.kind === "furniture" && n.id === f.id);
    n.shells = b.shells; mesh.assumptions.push(...b.assumptions);
    if (name === "turned") console.log(JSON.stringify(b.assumptions, null, 1));
  }
  const html = await replayHtml(mesh, { title: name, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>', width: 1400, height: 1000, seconds: 10, theme: "light" });
  const s = await renderStill({ html, width: 1400, height: 1000, t: 1, supersample: 2 });
  writeFileSync(`${out}/${name}.png`, s.png);
  writeFileSync(`${out}/${name}.glb`, await writeGlb(mesh));
}
await shot("turned", "furniture tall_cabinet id=a at (2600,100) size 650x915 rotate 90 in k", { a: issue });
for (const t of [0, 270]) {
  const size = t ? "650x915" : "915x650";
  await shot(`row-${t}`, [0,1,2].map((i) => `furniture tall_cabinet id=${"abc"[i]} at (${100 + i * 1100},200) size ${size} rotate ${t} in k`).join("\n"), { a: issue, b: twin });
}
