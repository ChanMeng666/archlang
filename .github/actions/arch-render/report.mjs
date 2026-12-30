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
    console.error(annotation("error", invalid ? `invalid-text: ${detail}` : detail));
    process.exitCode = 1;
  }
} else {
  const ok = report.images.filter((image) => image.ok).length;
  console.log(ok, report.images.length - ok);
}
