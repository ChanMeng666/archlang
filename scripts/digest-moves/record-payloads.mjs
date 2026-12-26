/**
 * Loaded with `node --import` by `scripts/digest-moves.ts`: keeps what every SHA-256 hex digest of
 * the process was taken over, gzipped, as `<DIGEST_PAYLOAD_DIR>/<hex>.gz`. The digest tests hash
 * with `createHash("sha256")` (`test/helpers/byte-identity-digest.ts`), so a pinned digest and a
 * measured one can each be turned back into the text they stand for. Does nothing without the
 * variable.
 */
import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dir = process.env.DIGEST_PAYLOAD_DIR;
if (dir) {
  mkdirSync(dir, { recursive: true });
  // A preview replays only files with moved rows. Keep just those hashes, even in a large table.
  const filter = process.env.DIGEST_PAYLOAD_FILTER;
  const wanted = filter ? new Set(JSON.parse(readFileSync(filter, "utf8"))) : undefined;
  const createHash = crypto.createHash;
  crypto.createHash = (algorithm, ...rest) => {
    const hash = createHash(algorithm, ...rest);
    if (String(algorithm).toLowerCase() !== "sha256") return hash;
    const parts = [];
    const update = hash.update.bind(hash);
    const digest = hash.digest.bind(hash);
    hash.update = (data, encoding) => {
      parts.push(typeof data === "string" ? Buffer.from(data, encoding ?? "utf8") : Buffer.from(data));
      update(data, encoding);
      return hash;
    };
    hash.digest = (encoding) => {
      const out = digest(encoding);
      if (encoding === "hex" && (!wanted || wanted.has(out))) {
        const file = join(dir, `${out}.gz`);
        if (!existsSync(file)) {
          // Written whole, then renamed: several workers may take the same digest at once.
          const tmp = `${file}.${process.pid}.tmp`;
          writeFileSync(tmp, gzipSync(Buffer.concat(parts), { level: 1 }));
          renameSync(tmp, file);
        }
      }
      return out;
    };
    return hash;
  };
  syncBuiltinESMExports();
}
