/** The embed page's own copy of its fallback plan (embed.ts); Vite's client types know the plain `?raw` only. */
declare module "*?embed&raw" {
  const text: string;
  export default text;
}
