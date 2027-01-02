# HUNT-61 interim notes (3D against the plan)

Base: 92e5dd90. Read only. Work in progress; the final report replaces this file.

Confirmed so far:
- Two openings stacked on one length of wall (a window over a window, a light over a door): each
  cut is refilled on its own, so the wall closes both. `packages/archlang-3d/src/mesh/build.ts:3046-3060`.
- `archlang3d check <model.glb>` passes a GLB with missing triangles, reversed winding, moved or
  missing walls, no materials, a wrong scale. `packages/archlang-3d/src/check/verify.ts`.
- A plan title such as "Option A:/ sea view" is refused as an absolute path. `verify.ts:88`.
