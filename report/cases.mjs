// Fixed corpus. The optional generated cases use a 32-bit LCG seeded at 29.
export const seed = 29;
export const room = "room id=r at (0,0) size 3000x2000";
export const simple = (title) => 'plan "' + title + '" { ' + room + " }";
export const cases = {
  A: simple("A"),
  M: simple("A") + "\n#" + "x".repeat(48),
  W: 'plan "W" { room id=r at (0,0) size 800000x400000 }',
  P: 'plan "P" { paper A4 ' + room + " }",
  B: 'plan "B & <أ> שלום" { ' + room + ' label "ABC & <אב> مرحبا 7" }',
  D: 'plan "D" { ? }',
  H: 'plan "H" { ' + room + " walls from rooms exterior 200 partition 100 }",
  U: 'plan "U" { ' + room + ' label "url(#A-FLOR)" }',
  Q: simple('A\\" B'),
  C: 'plan "C" {\r?\r}',
  L: 'plan "L" { level 1 { ' + room + ' label "Low" } level 2 { ' + room + ' label "High" } }',
};
export const fence = (source, meta = "") => ["~~~arch " + meta, source, "~~~", ""].join("\n");
export const log = (key, data) => console.log(key, JSON.stringify(data));
