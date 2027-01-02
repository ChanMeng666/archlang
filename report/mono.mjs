import { drawView, parse } from "./lib.mjs";
// the same mono-pitch roof written two ways, each side: every view must be the same drawing
const word = {
  down: "eave verge verge verge",
  left: "verge eave verge verge",
  up: "verge verge eave verge",
  right: "verge verge verge eave",
};
const opp = { down: "up", up: "down", left: "right", right: "left" };
for (const rise of Object.keys(word)) {
  for (const g of [0, 1]) {
    const src = (f) =>
      `plan "Mono" {\n units mm\n section A (3000,-900)->(3000,4900) look east\n section B (-900,2000)->(6900,2000) look north\n site { ground 0 }\n wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n room id=r at (0,0) size 6000x4000 label "R"\n roof polygon (-400,-400) (6400,-400) (6400,4400) (-400,4400) ${f} pitch 10${g ? " eaves 2700" : ""}\n}`;
    const a = src("rise " + rise),
      out = [];
    // edges order: top,right,bottom,left
    const eave = opp[rise];
    const e = ["up", "right", "down", "left"].map((x) => (x === eave ? "eave" : "verge")).join(" ");
    const b = src("edges " + e);
    for (const ask of [
      { kind: "roof-plan" },
      { kind: "section", at: "A" },
      { kind: "section", at: "B" },
      ...["top", "bottom", "left", "right"].map((side) => ({ kind: "elevation", side })),
    ]) {
      const [x, y] = [a, b].map((s) => drawView(s, ask));
      if (!x.ok || !y.ok) {
        out.push("REF " + (x.refusal ?? y.refusal).message);
        continue;
      }
      const t = (v) =>
        parse(v.svg)
          .texts.map((q) => q.t ?? q.s ?? q)
          .filter((s) => /^[+±-]\d/.test(s))
          .join(" ");
      out.push(
        JSON.stringify(ask) +
          (x.svg === y.svg
            ? " same"
            : ` DIFF rise[${t(x)}] edges[${t(y)}] notes ${JSON.stringify(y.notes?.map?.((n) => n.en))}`),
      );
    }
    console.log(rise, g, e, "\n  " + out.join("\n  "));
  }
}
