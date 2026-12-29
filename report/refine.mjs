// Independent convergence check on all rooms cut by an arc. units are mm².
import { make } from "./generate.mjs";
import { net } from "./checks.mjs";
let rooms = 0,
  max = 0,
  nearTie = 0,
  changes = 0;
for (let i = 0; i < 4000; i++) {
  const m = make(i);
  if (!m.arc && !m.cross) continue;
  const a = net(m),
    b = net(m, 8192);
  for (let j = 0; j < a.length; j++) {
    rooms++;
    max = Math.max(max, Math.abs(a[j] - b[j]));
    if (Math.abs((b[j] % 10000) - 5000) < 10) {
      nearTie++;
      console.log(i, a[j], b[j], net(m, 32768)[j]);
    }
    if (Math.round(a[j] / 10000) !== Math.round(b[j] / 10000)) changes++;
  }
}
console.log({ rooms, max, nearTie, changes });
