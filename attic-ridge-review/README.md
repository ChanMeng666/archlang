# Attic ridges on the headroom overlay

RM9.305 and RM9.666. Main at `216242447` and the patch on this branch. Coordinates are in mm on the attic page, rounded to 0.001 mm. Only changed ridge segments are listed. Follow a drawing name for its source. Each PNG was rendered at width 980 with the CLI and `--overlay headroom`.

| Plan | Main | Patched | Reason |
| --- | --- | --- | --- |
| [edge](edge.arch) | [none](edge-before.png) | [y=3500, x=200…8800](edge-after.png) | The room ends exactly on the ridge. Both gable faces are 200 mm in. |
| [text](text.arch) | [none](text-before.png) | [y=3500, x=200…3850.32 and y=3500, x=4549.68…8800](text-after.png) | The same recovered edge breaks around the offset Loft label. |
| [arms](arms.arch) | [none](arms-before.png) | [y=3500, x=200…3000 and y=3500, x=6000…8800](arms-after.png) | Only two arms touch the ridge. A collinear vertex adds no seam or duplicate. |
| [wing](wing.arch) | [none](wing-before.png) | [x=8700, y=6200…7369.003](wing-after.png) | The shifted room misses the wing. Two continuous gables reach 6200. |
| [closed](closed.arch) | [none](closed-before.png) | [x=8700, y=6410…7369.003](closed-after.png) | Closing the 420 mm wall at 6200 moves the limit to the inside face at 6410. |
| [short](short.arch) | [x=8700, y=6800…7369.003](short-before.png) | [x=8700, y=6200…7369.003](short-after.png) | The room starts at 6800. The same two gables reach 6200. |
| [bare](bare.arch) | [none](bare-before.png) | [x=8700, y=6200…7369.003](bare-after.png) | No attic room. Both gables reach 6200 and the valleys meet at 7369.003. |
| [ring](ring.arch) | [none](ring-before.png) | [x=4500, y=4150…5500](ring-after.png) | A closed attic wall at 4000 is 300 mm thick. Stop 150 mm inside. |
| [noRoom](noRoom.arch) | [none](noRoom-before.png) | [x=4500, y=4150…5500](noRoom-after.png) | The same closed floor holds without a room. |
| [stubs](stubs.arch) | [none](stubs-before.png) | [x=4500, y=4150…5500](stubs-after.png) | Two outside stubs leave that inner face unchanged. |
| [setback](setback.arch) | [none](setback-before.png) | [x=4500, y=4650…5500](setback-after.png) | The front stands 1000 mm back from the open gables. Stop at its inside face. |
| [notch](notch.arch) | [none](notch-before.png) | [x=4500, y=5150…5500](notch-after.png) | An open return inside the ring stops the line at the back of a loggia. |
| [loose](loose.arch) | [none](loose-before.png) | [x=4500, y=5150…5500](loose-after.png) | Four separate walls enclose a court. Do not assume a clear run beyond it. |
| [court](court.arch) | [none](court-before.png) | [x=4500, y=4150…4350 and x=4500, y=5150…5500](court-after.png) | A closed courtyard cuts out its complete void and both wall bands. |
| [slant](slant.arch) | [none](slant-before.png) | [x=4500, y=4187.5…5500](slant-after.png) | A 3:4 front through 4000 gives 150 × 5/4 mm of clearance along the ridge. |
| [overBoth](overBoth.arch) | [none](overBoth-before.png) | [x=4500, y=-850…5500](overBoth-after.png) | A continuous floor reaches over the adjoining wing to the return at −1000. |
| [wall](wall.arch) | [x=4500, y=4000…5500](wall-before.png) | [none](wall-after.png) | A room drawn to the edge cannot carry the joined ridge along an exterior wall. |
| [cross](cross.arch) | [x=4500, y=4150…5500](cross-before.png) | [x=4500, y=5150…5500](cross-after.png) | An oversized room crosses a loggia. The inside face at 5150 takes precedence. |

All 18 pairs retain identical SVG without the overlay, all other scene nodes, default and selected describe facts, and lint output. The tracked corpus produced no changed drawings.

[Five full-size inputs and measured work](limits/README.md)
