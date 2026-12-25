/** The viewer's own SHA-256, for a page without Web Crypto (`src/viewer/sha256.ts`, card RM9.166). */
import { webcrypto } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/viewer/pairing.js";
import { sha256 } from "../src/viewer/sha256.js";

const native = (b: Uint8Array<ArrayBuffer>) => webcrypto.subtle.digest("SHA-256", b);

describe("sha256 without Web Crypto", () => {
  it("gives FIPS 180-4's published digests", async () => {
    expect(await sha256Hex("abc", sha256)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await sha256Hex("", sha256)).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(await sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", sha256)).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  it("equals Web Crypto at every length across the padding's block edges, and on random bytes", async () => {
    for (let n = 0; n <= 130; n++) {
      const b = new Uint8Array(n).map((_, i) => (i * 37 + n) & 255);
      expect(Buffer.from(await sha256(b)).equals(Buffer.from(await native(b))), `${n} bytes`).toBe(true);
    }
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 5000 }), async (x) => {
        const b = new Uint8Array(x);
        expect(Buffer.from(await sha256(b)).equals(Buffer.from(await native(b)))).toBe(true);
      }),
      { numRuns: 50 },
    );
  });

  it("two calls do not share state, and the input is left as it was", async () => {
    const b = new TextEncoder().encode("plan");
    const [x, y] = await Promise.all([sha256(b), sha256(b)]);
    expect(Buffer.from(x).equals(Buffer.from(y))).toBe(true);
    expect(new TextDecoder().decode(b)).toBe("plan");
  });
});
