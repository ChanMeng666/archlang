/**
 * SHA-256 (FIPS 180-4) for a page without Web Crypto: `crypto.subtle` exists only in a secure context,
 * and a host may serve the viewer's frame from a plain `http:` origin. `viewer.ts` uses it only there.
 *
 * With it the viewer behaves the same in every host. A drawing's file name still carries the start of
 * its own SHA-256, so two drawings do not both ask for `archlang-plan-draft.svg`, and a result can still
 * be checked against its call's input (`pairing.ts`). It computes the same function as Web Crypto and
 * holds no secret, so what a match proves is the same.
 *
 * It runs on the main thread: one pass, 64 rounds per 64 bytes, over at most the drawing and the input.
 */

/** The first 32 bits of the fractional parts of the cube roots (`K`) and square roots (`H`) of the first primes. */
const K = new Uint32Array(64);
const H = new Uint32Array(8);
{
  const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let prime = true;
    for (let d = 2; d * d <= p; d++) if (p % d === 0) prime = false;
    if (!prime) continue;
    if (n < 8) H[n] = frac(Math.sqrt(p));
    K[n++] = frac(Math.cbrt(p));
  }
}

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const h = H.slice();
  const w = new Uint32Array(64);
  // The message, a 1 bit, zeros, then the length in bits as 64-bit big-endian: a whole number of blocks.
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bytes.length / 2 ** 29));
  view.setUint32(padded.length - 4, (bytes.length << 3) >>> 0);
  for (let at = 0; at < padded.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, j] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (j + s1 + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      j = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    const next = [a, b, c, d, e, f, g, j];
    for (let i = 0; i < 8; i++) h[i] = h[i]! + next[i]!;
  }
  const out = new ArrayBuffer(32);
  const words = new DataView(out);
  for (let i = 0; i < 8; i++) words.setUint32(i * 4, h[i]!);
  return out;
}
