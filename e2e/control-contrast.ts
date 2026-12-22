import { expect, type Page } from "@playwright/test";

/**
 * Runs inside a disposable built page. Browsers mask :visited in getComputedStyle.
 * Replay the actual rules in place using attributes (same specificity as pseudo-classes),
 * retaining source order, media queries, layers and the component's own selectors.
 */
export function controlContrast() {
  const controls = document.querySelectorAll<HTMLElement>(
    'a[href], button, [role="button"], input:is([type="button"], [type="submit"], [type="reset"])',
  );
  const originals = new Map<CSSStyleRule, string>();
  function replay(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSImportRule && rule.styleSheet) replay(rule.styleSheet.cssRules);
      if (rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule) replay(rule.cssRules);
      if (!(rule instanceof CSSStyleRule)) continue;
      const selector = rule.selectorText;
      const next = selector.replace(
        /:(visited|link|hover|focus-visible|focus|active)(?![\w-])/g,
        '[data-e2e-state~="$1"]',
      );
      if (next !== selector) {
        originals.set(rule, selector);
        rule.selectorText = next;
      }
    }
  }

  // Paint a flat CSS background stack on two pixels, then the label on just one.
  // Canvas resolves alpha and colour spaces (including color-mix) to sRGB for us.
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const ratios = new Map<string, number>();
  function contrast(label: Element, color: string) {
    const layers: string[] = [];
    for (let el: Element | null = label; el; el = el.parentElement) {
      const bg = getComputedStyle(el).backgroundColor;
      if (bg !== "rgba(0, 0, 0, 0)") layers.push(bg);
      if (bg.startsWith("rgb(")) break;
    }
    const key = [color, ...layers].join("|");
    const cached = ratios.get(key);
    if (cached !== undefined) return cached;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 2, 1);
    for (const layer of layers.reverse()) {
      ctx.fillStyle = layer;
      ctx.fillRect(0, 0, 2, 1);
    }
    ctx.fillStyle = color;
    ctx.fillRect(1, 0, 1, 1);
    const { data } = ctx.getImageData(0, 0, 2, 1);
    const linear = (n: number) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    const luminance = (i: number) =>
      0.2126 * linear(data[i] / 255) + 0.7152 * linear(data[i + 1] / 255) + 0.0722 * linear(data[i + 2] / 255);
    const a = luminance(0);
    const b = luminance(4);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    ratios.set(key, ratio);
    return ratio;
  }

  // A filled link can put both the fill and the words on an inner span.
  const targets = [...controls].map((control) => ({
    control,
    link: control.matches(":any-link"),
    labels: [control, ...control.querySelectorAll("*")].filter(
      (el) =>
        el instanceof HTMLInputElement ||
        (el instanceof HTMLElement &&
          [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())),
    ),
  }));
  const failures = [];
  const checked = new Set<HTMLElement>();
  const instant = document.createElement("style");
  instant.textContent = "* { transition: none !important }";
  document.head.append(instant);
  try {
    for (const sheet of document.styleSheets) replay(sheet.cssRules);
    const hasHistoryRules = [...originals.values()].some((selector) => /:(visited|link)\b/.test(selector));
    for (const history of hasHistoryRules ? ["link", "visited"] : ["link"]) {
      // A mouse click can leave focus on the link without the keyboard focus ring.
      for (const interaction of ["", "hover", "focus", "focus focus-visible", "hover active"]) {
        for (const { control, link } of targets) {
          control.dataset.e2eState = link ? `${history} ${interaction}` : interaction;
        }
        for (const { control, labels, link } of targets) {
          if (history === "visited" && !link) continue;
          for (const el of labels) {
            if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
            checked.add(control);
            const style = getComputedStyle(el);
            const color = style.webkitTextFillColor || style.color;
            const ratio = contrast(el, color);
            if (ratio < 4.5) {
              failures.push({
                control: control.className || control.id || control.tagName,
                label: (el instanceof HTMLInputElement ? el.value : (el.textContent ?? "")).trim().slice(0, 60),
                state: control.dataset.e2eState?.trim() || "rest",
                color,
                ratio: ratio.toFixed(2),
              });
            }
          }
        }
      }
    }
  } finally {
    for (const [rule, selector] of originals) rule.selectorText = selector;
    for (const control of controls) delete control.dataset.e2eState;
    // Flush the restored styles before allowing transitions on the next viewport.
    void document.documentElement.offsetHeight;
    instant.remove();
  }
  return { checked: checked.size, failures };
}

export async function expectReadableControls(page: Page) {
  const { checked, failures } = await page.evaluate(controlContrast);
  const where = `${new URL(page.url()).pathname} at ${page.viewportSize()?.width}px`;
  expect(checked, `${where}: no visible control labels measured`).toBeGreaterThan(0);
  expect(failures, `${where}: control text below 4.5:1`).toEqual([]);
}

/** For a page already ready at either width. The docs sweep settles each viewport itself. */
export async function expectReadableAtBothWidths(page: Page) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectReadableControls(page);
  }
}
