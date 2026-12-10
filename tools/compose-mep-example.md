# Furnished flat sheet comparison

ArchLang drew the floor plan. The electrical and plumbing sheets came from
`archlang-mep` 0.2.0 by bytesCaleb (MIT), using its default New Zealand rules.
The input was `examples/furnished-flat.arch` at ArchLang commit
`c300c86b7a44e3483b2188192ce319fa592391bb`. The comparison was made on 2026-12-10.

To reproduce it, set `REPO` to the absolute path of the built ArchLang checkout.
Use a separate working directory for the pinned community package. Run these
commands there. For a refresh, compile the floor plan with the current checkout.

```sh
npm install --no-save archlang-mep@0.2.0 @chanmeng666/archlang@1.72.1
plan="$REPO/examples/furnished-flat.arch"
node "$REPO/dist/cli.js" compile "$plan" -o plan.svg --json
npx --no-install archlang-mep "$plan" -o mep -f svg,png
node "$REPO/tools/compose-mep-example.mjs" plan.svg mep/electrical.svg mep/plumbing.svg "$REPO/docs-site/public/community/furnished-flat-mep.svg"
```

The composition script keeps the panels at the same scale. It removes marks
outside each crop, including the legends, schedules and title blocks. The
plumbing crop includes the connections outside the flat. The image labels each
panel and credits the community package in its footer.

The playground thumbnail is a 720-pixel-wide raster of the complete comparison.
Set `OUT` to the working directory used for the sheets above. From the repository
root, render it with the installed resvg package and encode the pixels as
lossless WebP with Python and Pillow.

```sh
node -e "const fs=require('node:fs'), {Resvg}=require('@resvg/resvg-js'); fs.writeFileSync(process.argv[1], new Resvg(fs.readFileSync('docs-site/public/community/furnished-flat-mep.svg'), {fitTo:{mode:'width',value:720}}).render().asPng())" "$OUT/thumbnail.png"
python -c "from PIL import Image; import sys; Image.open(sys.argv[1]).save('playground/public/community/furnished-flat-mep.webp', lossless=True, method=6)" "$OUT/thumbnail.png"
```
