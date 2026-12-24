/** Static assets win before this fallback runs. Keep VitePress's own 404 and its headers
 * except for the year of immutable caching that _headers gives even a missing module. */
export default {
  async fetch(request: Request, env: { ASSETS: { fetch(request: Request): Promise<Response> } }): Promise<Response> {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404 || (request.method !== "GET" && request.method !== "HEAD")) return asset;
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/assets/") || !pathname.endsWith(".js")) return asset;

    const response = new Response(asset.body, asset);
    response.headers.set("Cache-Control", "no-store");
    return response;
  },
};
