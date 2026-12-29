// Lowercase markers label symbols independently of the parser. The capital D marks a declaration.
export const seed = 350035;
export function* plans() {
  let state = seed;
  for (let k = 0; k < 20; k++) {
    const w = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return 3100 + 180 * k + (state % 180);
    };
    const header = 'plan "中😀" {';
    const endings = [
      ["\r\n", "\n"],
      ["\n", "\r\n"],
      ["\r", "\r"],
      ["\r\n", "\r\n"],
      ["\n", "\n"],
    ][k % 5];
    const room = "room id=@aD:a at (0,0) size ";
    const wall = " walls from rooms exterior 200 partition 100";
    // Derive extra widths without changing the first 16 families' random stream.
    const extra = 3350 + 170 * k + (state % 170);
    const bodies = {
      simple: `let @nD:n=${w()} room at (0,0) size @n:n x 3000 label "中😀{@n:n}"`,
      shadow: `let @nD:n=${w()} if true { let @iD:n=@n:n+1 room at (0,0) size @i:n x 3000 }`,
      loop: `for @nD:n in [${w()}] { room at (0,0) size @n:n x 3000 }`,
      component: `component @cD:c(@nD:n) { room at (0,0) size @n:n x 3000 } @c:c(${w()})`,
      naming: `let @nD:n=${w()} room id=@aD:n at (0,0) size @n:n x 3000 furniture bed in @a:n centered`,
      fix: room + w() + 'x3000 label "Powder"',
      edge: room + w() + "x3000" + wall + " window on @a:a.top width 900",
      between:
        room +
        w() +
        "x3000 room id=@bD:b right-of @a:a size 3000x3000" +
        wall +
        " door between @a:a and @b:b at center width 900",
      mixed: `\rroom id=@aD:a at (0,0) size ${w()}x3000 furniture bed in @a:a centered`,
      conditional: room + w() + "x3000 if false { room id=b at (0,0) size 3000x3000 } furniture bed in @a:a centered",
      comment: `let @nD:n=${w()} room at (0,0) size 3000x3000 label "中😀{@n:n #x}"`,
      keyword: `room id=@aD:abs at (0,0) size ${w()}x3000`,
      levels: `component @cD:c(){ room at (0,0) size @n:n x 3000 } level 0 { let @mD:n=2000 room at (0,0) size @m:n x 3000 } level 1 { let @nD:n=${w()} @c:c() }`,
      fn: `let @fD:f(@xD:x)=@x:x+1000 room at (0,0) size abs(${w()}) x @f:f(2000)`,
      strip: `let @nD:n=${w()} strip right at (0,0) gap 0 height 3000 { room id=@aD:a size @n:n } furniture bed in @a:a centered`,
      zone: `zone z { room id=@aD:a at (0,0) size ${w()}x3000 } # 中😀 a`,
      wrap: room + extra + "x3000 furniture bed against" + endings[0] + "\t@a:a.top",
      datum: room + extra + 'x3000 furniture bed at (0,0) label "中😀{@a:a.right}"',
      place: `component @cD:c() { room id=@aD:a at (0,0) size ${extra}x3000 } place @c:c() as x at (0,0) furniture bed in x.@a:a centered`,
      wall: `wall id=@aD:w exterior thickness 200 { (0,0) (${extra},0) } door on @a:w at center width 900`,
    };
    for (const [family, body] of Object.entries(bodies)) {
      const marked = header + endings[0] + "\t" + body + endings[1] + "}";
      const sites = [];
      let removed = 0;
      const source = marked.replace(/@([a-z])(D?):(\w+)/g, (full, key, decl, word, index) => {
        const start = index - removed;
        sites.push({ key, decl: !!decl, word, start, end: start + word.length });
        removed += full.length - word.length;
        return word;
      });
      yield { id: family + "-" + k, family, source, sites };
    }
  }
}
