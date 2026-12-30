// The action may run from a tag with no CLI package installed in the checkout.
import { readFileSync } from "node:fs";

// Inspect only a refused file. Latin-1 preserves the bytes of the ASCII fence
// markers even when the prose is not UTF-8. As in extractArchBlocks, skip
// examples inside other fenced blocks and require a matching closing line.
function hasArchBlock(file) {
  const bytes = readFileSync(file, "latin1");
  let fence;
  let arch;
  for (const line of bytes.replaceAll("\xef\xbb\xbf", " ").split(/\r\n?|\n/)) {
    if (fence) {
      const close = line.trim();
      if (close.length >= fence.length && close[0] === fence[0] && /^(`+|~+)$/.test(close)) {
        if (arch) return true;
        fence = undefined;
      }
      continue;
    }
    const open = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)/.exec(line);
    if (open) {
      fence = open[1];
      arch = open[2].toLowerCase() === "arch";
    }
  }
  return false;
}

const [, , file, code] = process.argv;
function annotation(kind, detail) {
  const message = `${file}: ${detail}`.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
  return `::${kind}::arch-render: ${message}`;
}

// stdout is either "skip" or the two counts followed by an optional failure
// annotation. The action prints the failures after the aggregate counts.
let report;
try {
  report = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // A missing or malformed report cannot establish that error cards were written.
}
if (!Array.isArray(report?.images)) {
  const invalid = code === "2" && report?.reason === "invalid-text";
  if (invalid && !hasArchBlock(file)) {
    console.warn(annotation("warning", "invalid-text (not UTF-8), skipped because there is no arch block"));
    console.log("skip");
  } else {
    const detail = report?.error || `missing image report (exit ${code})`;
    console.log("0 0", annotation("error", invalid ? `invalid-text: ${detail}` : detail));
  }
} else {
  let ok = 0;
  let firstError;
  let failed;
  for (const image of report.images) {
    if (image.ok) ok++;
    else failed ??= image;
    if (!firstError && image.error) firstError = image.error;
  }
  const counts = `${ok} ${report.images.length - ok}`;
  if (code === "0" || (code === "2" && process.env.INPUT_ERROR_SVG === "true")) {
    console.log(counts);
  } else {
    // Compilation failures can carry diagnostics alone.
    const diagnostic = failed?.diagnostics?.find((d) => d.severity === "error");
    const detail = firstError || diagnostic?.message || report.error || `rendering failed (exit ${code})`;
    console.log(counts, annotation("error", detail));
  }
}
