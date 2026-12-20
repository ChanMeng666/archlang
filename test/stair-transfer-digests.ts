/** The two new stair-safety files. All nine laws read the same stairLawDigest. */
const pins = [
  ["next-flight.arch", "88f0b5d983ca5240576d14fe1ca5147ffe45c968109318dba2a7a90afe1806d4"],
  ["next-flight.clean.arch", "87e7ff412cff29237116ae4a86898c30350ec3cfd00d2a273d64741d024c3288"],
] as const;

// These older tables take the digest first and the full corpus path second.
export const TRANSFER_ROWS = pins.map(([name, digest]): [string, string] => [
  digest,
  "test/defect-corpus/stair-safety/" + name,
]);
