// Exact base-10 coefficients, with a rational denominator for non-terminating divisions.
// No conversion through Number, library formatter, evaluator or product unit definitions.
export function decimal(text) {
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) throw Error("Invalid oracle decimal " + text);
  const [whole, frac = ""] = text.split(".");
  return [BigInt(whole + frac), 10n ** BigInt(frac.length)];
}
export function calc([a, b], op, [c, d]) {
  const left = a * d;
  const right = c * b;
  switch (op) {
    case "+":
      return [left + right, b * d];
    case "-":
      return [left - right, b * d];
    case "*":
      return [a * c, b * d];
    case "/":
      if (!right) throw Error("Zero divisor");
      return right < 0n ? [-left, -right] : [left, right];
    case "%":
      // Remainder after division with truncation toward zero.
      return [left - (left / right) * right, b * d];
    default:
      throw Error("Unknown operator " + op);
  }
}
export function printed([n, d], places = 3) {
  if (d <= 0n) throw Error("Invalid denominator");
  const scaled = (n < 0n ? -n : n) * 10n ** BigInt(places);
  const q = scaled / d + (2n * (scaled % d) >= d ? 1n : 0n);
  const sign = n < 0n && q ? "-" : "";
  if (!places) return sign + String(q);
  const digits = String(q).padStart(places + 1, "0");
  const fraction = digits.slice(-places).replace(/0+$/, "");
  return sign + digits.slice(0, -places) + (fraction ? "." + fraction : "");
}
export function inches(feet, part) {
  const total = calc(calc(decimal(feet), "*", decimal("12")), "+", decimal(part));
  return printed(calc(total, "*", decimal("25.4")), 0);
}
