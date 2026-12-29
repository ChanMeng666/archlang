// ADR 0037 is not wired to .arch. Run with node --import tsx report/notation.mjs.
import assert from "node:assert/strict";
import {
  fmtArchScale,
  fmtFeetInches,
  fmtImperialLiteral,
  imperialToSixteenths,
  readArchScale,
  readFeetInches,
  squareFeet,
  squareFeetTotal,
} from "../src/feet-inches.ts";

// One entry per remainder, so reduction is independent of the implementation.
const fraction = [
  "",
  "1/16",
  "1/8",
  "3/16",
  "1/4",
  "5/16",
  "3/8",
  "7/16",
  "1/2",
  "9/16",
  "5/8",
  "11/16",
  "3/4",
  "13/16",
  "7/8",
  "15/16",
];
function label(count, inchOnly = false) {
  const n = Math.abs(count),
    ft = inchOnly ? 0 : Math.floor(n / 192),
    inch = Math.floor(n / 16) - 12 * ft;
  const part = fraction[n % 16];
  const whole = inch || ft || !part ? String(inch) : "";
  return (count < 0 ? "-" : "") + (ft ? ft + "'-" : "") + [whole, part].filter(Boolean).join(" ") + '"';
}
let lengths = 0;
for (let i = -3072; i <= 3072; i++) {
  const n = Math.sign(i) * Math.floor((Math.abs(i) + 1) / 2) || 0;
  const expected = label(n);
  assert.equal(fmtFeetInches(i / 2), expected);
  assert.equal(readFeetInches(expected)?.sixteenths, n);
  lengths++;
}
for (let n = 0; n <= 1536; n++) {
  const feet = Math.floor(n / 192),
    inch = (n - 192 * feet) / 16;
  const source = (feet ? feet + "ft" : "") + (inch ? inch + "in" : "") || "0";
  assert.equal(fmtImperialLiteral(n), source);
  assert.deepEqual(imperialToSixteenths(String(feet), String(inch)), { sixteenths: n, exact: true });
}
for (let d = 1; d <= 500; d++) {
  const expected = Number.isInteger(192 / d) ? label(192 / d, true) + " = 1'-0\"" : null;
  assert.equal(fmtArchScale(d), expected);
  if (expected) assert.equal(readArchScale(expected), d);
}
const half = 192 * 7 * 78 * 16;
assert.equal(squareFeet(half), 46);
assert.equal(squareFeetTotal([half, half]), 91);
assert.equal(squareFeetTotal([half, half, half]), 137);
console.log({ lengths, literals: 1537, denominators: 500, areaChecks: 3 });
