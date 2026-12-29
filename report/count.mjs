// Aggregate by complete input bytes, never by run, SVG, warning count or page.
const inputs = new Set();
const findings = new Set();
const positional = new Set();
export function count(input, finding = false, positionOnly = false) {
  inputs.add(input);
  if (finding) findings.add(input);
  if (positionOnly) positional.add(input);
}
export function totals() {
  return {
    inputs: inputs.size,
    confirmed: findings.size,
    locationsOnly: [...positional].filter((s) => !findings.has(s)).length,
    includingLocations: new Set([...findings, ...positional]).size,
  };
}
