// node report/repro.mjs [name] : prints each finding's smallest plan, what the tool answers, and the findings before and after.
import { compile, describe, lint, repair, suggestTopology } from "./.lib.mjs";
const shell = (w, h, t = 200) => `  wall id=shell exterior thickness ${t} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n`;
const P = (b) => `plan "P" {\n${b}}\n`;
const two = (body, t = 200) => `${shell(8000, 4000, t)}  wall id=v1 partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000 uses circulation
  room id=b at (4000,0) size 4000x4000 uses bedroom
  window on shell at 7000 width 1200
  door on shell at 2000 width 900
${body}`;
const turn = (x, y, door) => P(`${shell(3950, 7600, 300)}  room id=a at (0,0) size 3950x4400 uses bath
  room id=b at (0,4400) size 3950x3200 uses bedroom
  wall id=h1 partition thickness 100 { (0,4400) (3950,4400) }
  door at (${door},0) width 900 wall exterior hinge left swing out
  door at (${3950 - door === 2900 ? 2500 : 1450},4400) width 900 wall partition hinge right swing in
  furniture shower id=f at (${x},${y}) size 900x900
`);
/** name: [plan, a hand edit that shows what is possible: [from, to], or the opening to paste] */
const CASES = {
  "1a parked in the next room": [P(`  room id=a at (0,0) size 2000x3800 uses bedroom
  room id=b at (0,3800) size 2000x3900 uses bedroom
  furniture bed_double id=big at (300,5150) size 1500x2000
  furniture bed_single id=f at (500,3800) size 1000x2000 in b
`)],
  "1b parked through a wall": [P(`${shell(7300, 2800)}  wall id=v1 partition thickness 200 { (4900,0) (4900,2800) }
  room id=a at (0,0) size 4900x2800 uses circulation
  room id=b at (4900,0) size 2400x2800 uses living
  opening at (4900,1750) width 900 wall partition
  furniture rug id=f at (5100,1000) size 2000x1400 in b
`)],
  "2 front door": [P(`${shell(4000, 4000)}  room id=a at (0,0) size 4000x4000 uses living
  door on shell at 2000 width 900 swing out
  furniture sofa id=f at (1000,300) size 2000x900
`), ["(1000,300)", "(1000,1100)"]],
  "3 two refusals": [P(`${shell(3850, 3750, 100)}  room id=a at (0,0) size 3850x3750 uses bedroom
  furniture wardrobe id=w at (3200,450) size 600x1200 rotate 90
  furniture bed_single id=f2 at (0,1400) size 2000x1000
  furniture bed_double id=f3 at (2350,1050) size 1500x2000
`), ["(0,1400)", "(50,1400)"]],
  "4 one exit tried": [P(`  room id=a at (0,0) size 2500x3100 uses bedroom
  furniture bed_single id=bed at (100,1400) size 2000x1000
  furniture chair id=f at (650,1500) size 450x450
`), ["(650,1500)", "(650,950)"]],
  "4 the same plan turned": [P(`  room id=a at (0,0) size 3100x2500 uses bedroom
  furniture bed_single id=bed at (700,100) size 1000x2000
  furniture chair id=f at (1150,650) size 450x450
`)],
  "5 island in front of the sink": [P(`${shell(4000, 4000)}  room id=a at (0,0) size 4000x4000 uses kitchen
  door on shell at 3300 width 900 swing out
  furniture sink id=s at (1000,100) size 800x600
  furniture island id=f at (1000,600) size 1600x800
`), ["(1000,600)", "(1000,1250)"]],
  "6 a tight walk made tighter": [P(`${shell(4900, 6900)}  wall id=h1 partition thickness 100 { (0,3850) (4900,3850) }
  room id=a at (0,0) size 4900x3850 uses office
  room id=b at (0,3850) size 4900x3050 uses bedroom
  door at (2400,6900) width 900 wall exterior sliding
  door at (2700,3850) width 900 wall partition hinge right swing in
  furniture bed_double id=f at (1450,4400) size 1500x2000
`)],
  "7 table behind the wall": [P(two("  furniture table_round id=t at (2900,1500) size 1000x1000\n")), "door on v1 at 700 width 900"],
  "8 another leaf": [P(`${shell(5400, 4000)}  wall id=v1 partition thickness 100 { (1400,0) (1400,4000) }
  room id=a at (0,0) size 1400x4000 uses circulation
  room id=b at (1400,0) size 4000x4000 uses bedroom
  window on shell at 3400 width 1200
  door on shell at 16800 width 900 hinge left swing in
`), "door on v1 at 50% width 900 swing out"],
  "9 no wall left beside the jamb": [P(two(`  furniture wardrobe id=w at (4050,1300) size 600x1200 rotate 270
  furniture wardrobe id=x at (4050,2500) size 600x1200 rotate 270
`, 300)), "door on v1 at 700 width 900"],
  "10 equal overlap": [P(`  furniture desk id=a at (1000,1000) size 1000x1000
  furniture desk id=f at (1600,1600) size 1000x1000
`)],
  "11 the reason is dropped": [turn(100, 40, 1050)],
  "11 mirrored": [turn(2950, 40, 2900)],
  "12 swap advice": [P(`${shell(4850, 3000)}  furniture bathtub id=f at (1000,1050) size 700x1700 rotate 90
`), ["at (1000,1050) size 700x1700 rotate 90", "at (1000,2200) size 1700x700 rotate 180"]],
  "12 advice followed": [P(`${shell(4850, 3000)}  furniture bathtub id=f at (1000,1050) size 1700x700 rotate 90
`)],
  "13 exit strip": [P(`${shell(6000, 2600, 300)}  room id=a at (0,0) size 6000x2600 uses living
  furniture island id=b at (2000,1000) size 2000x600
`), "door on shell at 800 width 900"],
  "14 off the grid": [P(`  grid 50
  wall exterior thickness 200 { (0,0) (8000,0) (8000,3050) (0,3050) close }
  wall partition thickness 100 { (4000,0) (4000,3050) }
  wall partition thickness 100 { (7000,0) (7000,3050) }
  room id=a at (0,0) size 4000x3050 uses circulation
  room id=b at (4000,0) size 3000x3050 uses bedroom
  window at (5500,0) width 1200 wall exterior
  door at (2000,0) width 900 wall exterior
`), "door at (4000, 1550) width 900"],
  "15 rewritten in place": [P(`  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4450) (0,4450) close }
  wall id=v1 partition thickness 100 { (3350,0) (3350,4450) }
  room id=r0 at (0,0) size 3350x2000 uses bath
  door at (3350,1050) width 800 wall partition hinge left swing in
  furniture desk id=f0 in r0 anchor top-right inset 0 size 1200x600
  furniture basin id=f1 in r0 anchor top-right inset 100 size 500x450
`)],
};
const list = (s) => [...compile(s).diagnostics, ...lint(s)].filter((d) => !/HABITABLE|MISSING_DEF|NO_FIXTURE|DISCONNECTED|NO_ENTRANCE|BEDROOM_NO|VIA_/.test(d.code));
const bag = (s) => list(s).map((d) => `${d.code}: ${d.message}`);
for (const [name, [src, hand]] of Object.entries(CASES)) {
  if (process.argv[2] && name.split(" ")[0] !== process.argv[2]) continue;
  console.log(`\n### ${name}\n${src}before:\n  ${bag(src).join("\n  ") || "-"}`);
  const end = src.lastIndexOf("}");
  if (hand) console.log(`by hand, ${Array.isArray(hand) ? hand.join(" → ") : hand}:\n  ${bag(Array.isArray(hand) ? src.replace(...hand) : src.slice(0, end) + "  " + hand + "\n" + src.slice(end)).join("\n  ") || "-"}`);
  if (!/^(7|8|9|13|14) /.test(name)) {
    const r = repair(src);
    for (const c of r.changes) console.log(`change ${c.id} ${c.kind} (${c.from.x},${c.from.y}) → (${c.to.x},${c.to.y}) ${c.reason}`);
    for (const u of r.unresolved) console.log(`unresolved ${u.id}: ${u.reason}`);
    src.split("\n").forEach((l, i) => { const now = r.source.split("\n")[i]; if (l !== now) console.log(`- ${l}\n+ ${now}`); });
    console.log(`after:\n  ${bag(r.source).join("\n  ") || "-"}\nsecond run changes: ${repair(r.source).source !== r.source}`);
  } else for (const s of suggestTopology(src)) for (const c of s.candidates) {
    const was = new Set(bag(src)), i = s.insertAt ?? src.lastIndexOf("}");
    console.log(`${s.code} ${s.roomId}: ${c.insertText}\n    new: ${bag(src.slice(0, i) + "  " + c.insertText + "\n" + src.slice(i)).filter((x) => !was.has(x)).join("\n         ") || "-"}`);
  }
}
