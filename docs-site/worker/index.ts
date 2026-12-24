/** Static assets win before this fallback runs. Keep VitePress's own 404 and its headers
 * except for the year of immutable caching that _headers gives even a missing module. */
export default {
  async fetch(request: Request, env: { ASSETS: { fetch(request: Request): Promise<Response> } }): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return env.ASSETS.fetch(request);
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/assets/") || !pathname.endsWith(".js")) return env.ASSETS.fetch(request);

    // A match on 404.html's ETag would otherwise return an immutable 304. Only misses
    // reach this fallback, so real modules still revalidate directly at the asset layer.
    let lookup = request;
    if (request.headers.has("If-None-Match") || request.headers.has("If-Modified-Since")) {
      lookup = new Request(request);
      lookup.headers.delete("If-None-Match");
      lookup.headers.delete("If-Modified-Since");
    }
    const asset = await env.ASSETS.fetch(lookup);
    if (asset.status !== 404) return asset;

    const response = new Response(asset.body, asset);
    response.headers.set("Cache-Control", "no-store");
    return response;
  },
};
