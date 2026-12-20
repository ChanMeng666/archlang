/** The two new stair-safety files. All nine laws read the same stairLawDigest. */
const pins = [
  ["next-flight.arch", "a492fbf1562b1e3fe36d9b63201ce9db0e96e3ad6f39a5f35d6591415bd18ec3"],
  ["next-flight.clean.arch", "87e7ff412cff29237116ae4a86898c30350ec3cfd00d2a273d64741d024c3288"],
] as const;

// These older tables take the digest first and the full corpus path second.
export const TRANSFER_ROWS = pins.map(([name, digest]): [string, string] => [
  digest,
  "test/defect-corpus/stair-safety/" + name,
]);
