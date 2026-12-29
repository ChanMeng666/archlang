import { cases, seed, simple } from "./cases.mjs";

export const samples = { ...cases, C2: cases.C.replaceAll("\r", "\n"), N: "\ufeff" + cases.D };
let state = seed;
const alphabet = Array.from("اب جאב中7😀#%()+&?<>́\u2067\u2069");
for (let i = 0; i < 32; i++) {
  const text = Array.from({ length: 12 }, () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return alphabet[state % alphabet.length];
  }).join("");
  samples["G" + i] = simple("G" + i + " " + text);
}
for (const limit of [65536, 1048576]) {
  for (const size of [limit - 1, limit, limit + 1]) {
    const prefix = cases.A + "\n#é";
    samples["T" + size] = prefix + "x".repeat(size - Buffer.byteLength(prefix));
  }
}
