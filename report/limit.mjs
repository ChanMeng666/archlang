// Opt in explicitly on an otherwise idle Linux machine with >=12 GiB free.
// Keep the full-sized raster out of normal reproductions.
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { Resvg } from "@resvg/resvg-js";
import { compile, renderPngFromSvg } from "../dist/index.js";

const GiB = 2 ** 30;
function headroom() {
  const host = +readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/)[1] * 1024;
  const limit = +readFileSync("/sys/fs/cgroup/memory.max", "utf8");
  const used = +readFileSync("/sys/fs/cgroup/memory.current", "utf8");
  return Number.isFinite(limit) ? Math.min(host, limit - used) : host;
}
if (["--large", "--rounding"].includes(process.argv[2]) && headroom() >= 12 * GiB) {
  const child = spawn(process.execPath, [process.argv[1], "child", process.argv[2]], {
    stdio: "inherit",
    timeout: 180000,
    killSignal: "SIGKILL",
  });
  const watchdog = setInterval(() => {
    if (headroom() < 4 * GiB) child.kill("SIGKILL");
  }, 100);
  child.once("exit", (code, signal) => {
    clearInterval(watchdog);
    console.log({ code, signal });
    process.exitCode = code ?? 1;
  });
} else if (process.argv[2] === "child" && headroom() >= 11 * GiB) {
  if (process.argv[3] === "--rounding") {
    const plan = 'plan "P" { paper A4 room at (0,0) size 4000x3000 }';
    const { svg } = compile(plan, { width: 1 });
    try {
      const output = await renderPngFromSvg(svg, { scale: 32000 });
      console.log("exporter accepted", output.length);
    } catch (e) {
      console.log("exporter", e.name, e.message);
    }
    const image = new Resvg(svg, {
      font: { fontFiles: ["assets/fonts/Roboto-Regular.ttf"], loadSystemFonts: false, defaultFontFamily: "Roboto" },
      fitTo: { mode: "zoom", value: 32000 },
    }).render();
    console.log(
      svg.split(">")[0],
      image.width,
      image.height,
      image.width * image.height,
      process.resourceUsage().maxRSS,
    );
  } else
    for (const width of [40001, 40000]) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="25000"/>';
      try {
        const png = await renderPngFromSvg(svg);
        const hdr = Buffer.from(png.subarray(0, 24));
        console.log(width, hdr.readUInt32BE(16), hdr.readUInt32BE(20), png.length, process.resourceUsage().maxRSS);
      } catch (e) {
        console.log(width, e.name, e.message);
      }
    }
} else {
  console.log("Skipped. Requires --large or --rounding, Linux cgroup v2 and 12 GiB available.");
}
