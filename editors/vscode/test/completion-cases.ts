// Data only. The playground and language server each apply their own completion edits.
type Kind = "against" | "on" | "wall" | "side" | "stale" | "label" | "unfinished" | "between";

function edits(kind: Kind, doc: string, word: string, offsets: number[], label: string, replacement = label) {
  const start = doc.indexOf(word);
  if (start < 0) throw new Error(`Missing completion target for ${kind}`);
  const expected = doc.replace(word, replacement);
  return offsets.map((offset) => ({ kind, doc, pos: start + offset, offset, label, expected }));
}

export function completionCases(sides: readonly string[]) {
  const plan = (clause: string) => `plan "家" {
      room id=bay at (0,0) size 3000x3000 label "#1"
      wall id=n exterior thickness 200 { (0,0) (3000,0) }
      ${clause}
    }`;
  const furniture = plan("furniture chair against # west\n  # on\n  bax.top size 400x400");
  const door = plan("door on bax.top at center width 800");
  const offsets = [0, 2, 3, 4, 5, 7];
  const upstairs = (ref: string) => `plan "P" {
      level 0 { room id=bay at (0,0) size 2000x2000 }
      level 1 {
        room id=bay at (0,0) size 3000x3000
        furniture chair against ${ref} size 400x400
      }
    }`;
  const stale = ["topper", "cx", "center", "middle", "landing", "x".repeat(60_000)];
  const label = (expr: string) => `plan "P" { let n = 1 room id=bay at (0,0) size 3000x3000 label "房 {${expr}}" }`;
  const between = `plan "P" {
      room id=a at (0,0) size 3000x3000
      room id=b right-of a size 3000x3000
      walls from rooms exterior 200 partition 100
      door between a and # on
        b.top at center width 900
    }`;

  return [
    ...edits("against", furniture, "bax.top", offsets, "bay", "bay.top"),
    ...edits("on", door, "bax.top", offsets, "bay", "bay.top"),
    ...edits("wall", door, "bax.top", offsets, "n"),
    ...sides.flatMap((side) => edits("side", upstairs(`bax.${side}`), `bax.${side}`, [2], "bay", `bay.${side}`)),
    ...stale.flatMap((side) => edits("stale", upstairs(`bax.${side}`), `bax.${side}`, [2], "bay")),
    ...edits("label", label("n-bay.top"), "bay.top", [2, 3, 4, 7], "n"),
    ...edits("unfinished", label("bay."), "bay.", [4], "n"),
    ...edits("between", between, "b.top", [0], "b"),
  ];
}
