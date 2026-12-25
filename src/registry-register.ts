/**
 * Adding a plugin's elements, themes, hatches and back ends to a registry.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Theme } from "./theme.js";
import type { GeometryBackend } from "./geometry/backend.js";
import type { ElementDef, ThemePlugin, HatchMetaInput, HatchPlugin } from "./registry.js";

/**
 * Validate + pass through a third-party element. The headline extension point:
 * `compile(src, { plugins: [registerElement(myDef)] })` (or just the bare def)
 * adds an element with zero core edits. Throws on a malformed def so mistakes
 * surface at registration, not deep in the parser.
 */
export function registerElement(def: ElementDef): ElementDef {
  if (!def || typeof def !== "object") throw new TypeError("registerElement: expected an ElementDef object");
  if (!def.keyword) throw new TypeError("registerElement: def.keyword is required");
  if (!def.kind) throw new TypeError("registerElement: def.kind is required");
  for (const m of ["parse", "idPrefix", "resolve", "bounds", "render"] as const) {
    if (typeof def[m] !== "function") throw new TypeError(`registerElement: def.${m} must be a function`);
  }
  for (const m of ["transform", "measures", "drawCost", "reads"] as const) {
    if (def[m] !== undefined && typeof def[m] !== "function")
      throw new TypeError(`registerElement: def.${m} must be a function when given`);
  }
  return def;
}

/** Register a named theme available to the importing compile (not a global). */
export function registerTheme(name: string, theme: Partial<Theme>): ThemePlugin {
  if (!name) throw new TypeError("registerTheme: name is required");
  return { kind: "theme", name, theme: { ...theme } };
}

/** Register a named hatch material available to the importing compile. */
export function registerHatch(name: string, def: HatchMetaInput): HatchPlugin {
  if (!name) throw new TypeError("registerHatch: name is required");
  if (typeof def?.build !== "function") throw new TypeError("registerHatch: def.build must be a function");
  return { kind: "hatch", name, natural: def.natural, dxfPattern: def.dxfPattern, build: def.build };
}

/** Validate + pass through a per-call geometry backend (overrides the global). */
export function registerBackend(backend: GeometryBackend): GeometryBackend {
  for (const m of ["union", "difference", "offset"] as const) {
    if (typeof backend?.[m] !== "function") throw new TypeError(`registerBackend: backend.${m} must be a function`);
  }
  return backend;
}
