# RM9.316 · Geometry and light

Each pair uses the same camera and the same light. Main `2a1f0a0b4` is on the left. Both rows use the generated solids, the shared material palette and the viewer normals in a CPU rasterizer. These plates are independent of the site images and browser tests.

## Corner sofa

![Corner sofa](sofa.png)

## At the turn, cushions in isolation

![At the turn, cushions in isolation](corner.png)

## Chair

![Chair](chair.png)

## Stretcher at the front post

![Stretcher at the front post](rail.png)

## Desk · 348 mm deep

![Desk · 348 mm deep](desk.png)

## Rear edge of the monitor base

![Rear edge of the monitor base](base.png)

## Front edge of the keyboard

![Front edge of the keyboard](keys.png)

## Bed

![Bed](bed.png)

## Mattress without the bedding

![Mattress without the bedding](mattress.png)

## Chair seat

![Chair seat](seat.png)

## Bean bag

![Bean bag](bean_bag.png)

## Plant

![Plant](plant.png)

## Potted tree

![Potted tree](potted_tree.png)

## Tree

![Tree](tree.png)

## Shrub

![Shrub](shrub.png)

## Model comparison

Of 68 inputs, six are wall-free libraries. All 62 scenes that build are byte-identical. The table includes the 54 scenes with a changed GLB. For each row the triangle count and file size refer to the whole model. Mesh lists the changed shells. Normals lists the material slots affected by grouping coplanar top faces, measured on the same final shells with the two normal algorithms.

| Input | Site | Mesh | Normals | Triangles before → after | GLB bytes before → after |
|---|---|---|---|---:|---:|
| accessible.arch | — | — | bed/linen, plant/foliage | 4044 → 4044 | 163800 → 163800 |
| aquarium.arch | — | chair × 1 | chair/fabric, plant/foliage | 9496 → 9496 | 314928 → 314928 |
| attached.arch | — | — | bed/linen | 1968 → 1968 | 93900 → 93900 |
| bungalow.arch | bungalow | chair × 2 | bed/linen, chair/fabric | 10612 → 10612 | 394036 → 394036 |
| clinic.arch | — | — | plant/foliage | 15776 → 15776 | 460928 → 460928 |
| corner-cafe.arch | corner-cafe | chair × 18 | chair/fabric, plant/foliage | 24768 → 24768 | 378184 → 378184 |
| courtyard-family.arch | — | — | bed/linen, shrub/foliage, tree/foliage | 33220 → 33220 | 1138728 → 1138728 |
| courtyard-house.arch | courtyard-house | chair × 4 | bed/linen, chair/fabric, plant/foliage | 17920 → 17920 | 579716 → 579716 |
| furnished-flat.arch | furnished-flat | sofa_l × 1 | bed/linen, plant/foliage | 24344 → 24306 | 856496 → 855812 |
| gallery-l.arch | — | chair × 1 | chair/fabric, plant/foliage | 3176 → 3176 | 106408 → 106408 |
| garden-house.arch | — | chair × 1 | bed/linen, chair/fabric, shrub/foliage, tree/foliage | 37496 → 37496 | 1155776 → 1155776 |
| garden-loft.arch | — | chair × 2 | bed/linen, chair/fabric | 8396 → 8396 | 324324 → 324324 |
| hexagon-pavilion.arch | — | chair × 4 | chair/fabric | 7060 → 7060 | 218532 → 218532 |
| hillside-villa.arch | hillside-villa | sofa_l × 1 | bed/linen, plant/foliage | 36996 → 36958 | 1148960 → 1148276 |
| imports.arch | — | — | bed/linen | 2672 → 2672 | 108760 → 108760 |
| knob-flat.arch | knob-flat | — | bed/linen | 5492 → 5492 | 224176 → 224176 |
| laneway-house.arch | laneway-house | chair × 2 | bed/linen, chair/fabric | 8700 → 8700 | 334436 → 334436 |
| library.arch | library | — | plant/foliage | 35564 → 35564 | 690692 → 690692 |
| museum.arch | — | chair × 2 | chair/fabric, plant/foliage | 18832 → 18832 | 426944 → 426944 |
| parametric.arch | — | — | bed/linen | 3232 → 3232 | 92376 → 92376 |
| relational.arch | — | — | bed/linen | 7196 → 7196 | 282736 → 282736 |
| remodel.arch | — | chair × 2 | bed/linen, chair/fabric | 10280 → 10280 | 402044 → 402044 |
| showcase/cafe-bakery.arch | cafe-bakery | chair × 22 | chair/fabric, plant/foliage | 49376 → 49376 | 842036 → 842036 |
| showcase/city-apartment.arch | city-apartment | chair × 4, sofa_l × 1 | bean_bag/fabric, bed/linen, chair/fabric, plant/foliage, potted_tree/foliage | 33968 → 33930 | 1158012 → 1157328 |
| showcase/courtyard-home.arch | courtyard-home | — | bean_bag/fabric, bed/linen, potted_tree/foliage, shrub/foliage | 62612 → 62612 | 1759236 → 1759236 |
| showcase/drafting-sheets.arch | drafting-sheets | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.blueprint.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.dark.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.materials.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144272 → 1144272 |
| showcase/drafting-sheets.mono.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.presentation.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.rendered.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.theme-from.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/drafting-sheets.theme-override.arch | — | chair × 4 | bed/linen, chair/fabric, tree/foliage | 38184 → 38184 | 1144472 → 1144472 |
| showcase/ferry-terminal.arch | — | chair × 10 | chair/fabric, plant/foliage, tree/foliage | 74508 → 74508 | 1541872 → 1541872 |
| showcase/first-room.arch | first-room | — | bed/linen | 3216 → 3216 | 109616 → 109616 |
| showcase/garden-cottage.arch | garden-cottage | — | bed/linen, shrub/foliage, tree/foliage | 49376 → 49376 | 1458376 → 1458376 |
| showcase/garden-courtyard.arch | — | chair × 2 | bean_bag/fabric, bed/linen, chair/fabric | 28912 → 28912 | 989220 → 989220 |
| showcase/health-centre.arch | health-centre | chair × 11 | chair/fabric, plant/foliage, tree/foliage | 71540 → 71540 | 1137132 → 1137132 |
| showcase/kit-of-parts.arch | kit-of-parts | chair × 6 | bed/linen, chair/fabric | 29780 → 29780 | 898584 → 898584 |
| showcase/kit-of-parts.inline.arch | — | chair × 6 | bed/linen, chair/fabric | 29780 → 29780 | 898584 → 898584 |
| showcase/library-pavilion.arch | library-pavilion | chair × 38 | bean_bag/fabric, chair/fabric, plant/foliage, tree/foliage | 90168 → 90168 | 1427748 → 1427748 |
| showcase/renovation.arch | renovation | chair × 6 | bed/linen, chair/fabric | 23788 → 23788 | 737716 → 737716 |
| showcase/riverside-house.arch | riverside-house | chair × 6 | bed/linen, chair/fabric, tree/foliage | 51584 → 51584 | 1527576 → 1527576 |
| showcase/row-houses.arch | row-houses | — | bed/linen, shrub/foliage, tree/foliage | 94464 → 94464 | 1573964 → 1573964 |
| showcase/studio-office.arch | studio-office | chair × 6 | chair/fabric | 36152 → 36152 | 983308 → 983308 |
| studio.arch | studio | — | bed/linen | 6088 → 6088 | 247640 → 247640 |
| terrace-row.arch | — | — | bed/linen | 27980 → 27980 | 632980 → 632980 |
| themed.arch | — | — | bed/linen | 3392 → 3392 | 141220 → 141220 |
| tiny-house.arch | — | — | bed/linen | 6568 → 6568 | 277084 → 277084 |
| townhouse.arch | — | chair × 2 | bed/linen, chair/fabric | 17176 → 17176 | 589060 → 589060 |
| transit-hall.arch | — | — | plant/foliage | 22392 → 22392 | 481176 → 481176 |
| two-bed.arch | — | chair × 2 | bed/linen, chair/fabric | 9596 → 9596 | 360732 → 360732 |
| two-storey.arch | two-storey | — | bed/linen | 8048 → 8048 | 336836 → 336836 |
