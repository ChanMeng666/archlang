import assert from "node:assert/strict";
import { call, cli, mark, totals } from "./check.mjs";

for (const [id, extra, expectedText, exit, expectedCode] of [
  ["S1", "outdoor water at (0,-1000) size 3000x1000", "door on w at 50% width 900", 0, "W_NO_ENTRANCE"],
  ["S2", "window id=door_1 on w at 25% width 1000", "door on w at 72.5% width 900", 2, "E_DUP_ID"],
]) {
  const s = `plan "P" {
  room id=a at (0,0) size 3000x3000
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  ${extra}
}`;
  const before = cli(s, "lint").diagnostics.map((d) => d.code);
  assert(before.includes("W_NO_ENTRANCE"));
  const { suggestions } = cli(s, "suggest");
  const [sug] = suggestions;
  assert.equal(sug.code, "W_NO_ENTRANCE");
  assert.deepEqual(
    sug.candidates.map((c) => c.insertText),
    [expectedText],
  );
  const pasted = s.slice(0, -1) + "  " + sug.candidates[0].insertText + "\n}";
  const after = call(pasted, exit, "lint").diagnostics.map(({ code, message }) => ({ code, message }));
  console.log(id, { before, sug, after });
  assert.deepEqual(
    after.map((d) => d.code),
    [expectedCode],
  );
  mark(id, s);
}

const loop = 'plan "P" { for i in 1..3 {room at (i*4000,0) size (i*1200) x 2400 uses bedroom} }';
const flat = 'plan "P" {room at (4000,0) size 1200x2400 uses bedroom room at (8000,0) size 2400x2400 uses bedroom}';
for (const s of [loop, flat]) {
  const small = (d) => d.code === "W_ROOM_TOO_SMALL";
  assert.equal(cli(s, "lint").diagnostics.filter(small).length, 1);
  for (const p of ["uk-residential-advisory", "us-residential-advisory"]) {
    const messages = cli(s, "lint", "--profile", p)
      .diagnostics.filter(small)
      .map((d) => d.message);
    const { advisory } = cli(s, "score", "--taste", p);
    console.log("A1", p, { messages, advisory });
    assert.equal(messages.length, 2);
    assert.equal(advisory.find(small)?.warnings ?? 0, s === loop ? 0 : 1);
  }
}
mark("A1", loop, flat);

const one = 'plan "P" {room id=a at (0,0) size 3000x3000 uses bedroom}';
const short = cli(one, "score", "--brief", "report/partial.json");
console.log("B1", short);
assert.equal(short.score, 0);
assert.match(short.violations[0].message, /no room matching.*needed 2, found 1/);
mark("B1", one);
totals();
