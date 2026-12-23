# Draw the desk in strict TypeScript

Copy `author/desk.mts` and `receiver/draw.mts` into those folders in an empty directory.
Run these commands there with Node.js 20 or later. The two projects share the installed host.
`npm init` comes first: without a `package.json` here, npm installs into the nearest folder above that has one.

```sh
npm init -y
npm install @chanmeng666/archlang@1.74.1
npm install --save-dev typescript@5.9.3
npx tsc --strict --target ES2022 --module NodeNext --noEmitOnError --declaration --outDir receiver author/desk.mts
npx tsc --strict --target ES2022 --module NodeNext --noEmitOnError receiver/draw.mts
node receiver/draw.mjs
```

The first compile delivers only `desk.mjs` and `desk.d.mts`. The second checks how the receiver
uses that plugin. It cannot catch mistakes inside the author. Both compiles also work with
`--exactOptionalPropertyTypes --noUncheckedIndexedAccess` added.

Keep [direct.mts](direct.mts) out of those projects. It isolates the two expected TS2322
errors when a custom kind goes straight into the public callbacks.

Expect a blue polygon with points `600,800 2000,800 2000,1500 600,1500`.
Change `wide 1400` to `wide 1600` in `draw.mts` and repeat the last two commands.
Both 2000s become 2200. A zero width stops with `DESKPAD_SIZE`.

## What to copy for your own element

Start with the author file. Keep `localElement` and give it your literal kind, parsed fields
and resolved geometry. The parser supplies the span. Pass expressions to `reads`, evaluate them
in `resolve` and give the drawing callbacks numbers. This helper requires a drawing cost and
checks the kind returned by the parser, resolver and transform before handing each result back.
Its one assertion bridges the built-in unions at registration. Only use trusted plugins.

TypeScript cannot tell whether you listed every read, covered every vertex or charged enough
for what you drew. On npm 1.74.1 the desk draws, but requesting `describe` with `facts: ["depends"]`
throws for this desk. The development build uses `reads` for those facts.
