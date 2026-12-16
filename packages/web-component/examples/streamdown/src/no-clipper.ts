/**
 * The published core has a guarded `import("clipper2-wasm")` that only its own tests reach; the
 * package is not installed for a consumer. Vite's dev server resolves every import up front and
 * would refuse the whole compiler chunk, so the name points here, and the import, if it ever ran,
 * fails the way the core already handles.
 */
throw new Error("clipper2-wasm is not part of this example");
