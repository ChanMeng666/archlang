# Attic ridge work at the element limit

Each of these synthetic inputs has exactly 5,000 standing exterior walls on the roomless upper level. Use the input as written with `compile(src, { overlays: ["headroom"], noCache: true })`. Times are one full compile on this Linux worker, including both pages. Byte counts sum both SVG strings in UTF-8. These are observations for review, not timing or output pins.

| Input | Attic walls | Wall points | Steps per wing for wall sections | Upper wing strokes | SVG bytes | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [ring7](ring7.arch) | Shell and 4,999 short segments | 10,002 | 690,136 | 7 | 551,113 | 2,052 ms |
| [ring8](ring8.arch) | Same, one more wing | 10,002 | 690,136 | 0 | 550,645 | 1,149 ms |
| [flank7](flank7.arch) | Open gables and 4,998 short segments | 10,000 | 690,000 | 7 | 551,011 | 1,230 ms |
| [courts](courts.arch) | Shell and 4,999 separate rings | 20,000 | 1,450,000 | 3 | 1,147,115 | 1,675 ms |
| [courts4](courts4.arch) | Same, one more wing | 20,000 | 1,450,000 | 0 | 1,147,084 | 1,513 ms |

The extra rings exercise crossing-pair creation and sorting outside the shell. The small [courtyard example](../court.arch) shows the actual split within the shell. A single step budget covers the plan. Eight wings in ring8 and four in courts4 exceed it, so their storey keeps only the original room spans. With no rooms those spans are empty. All five inputs compiled with zero diagnostics. A sixth test with a room starting at 3600 kept its original interval 3600…3641.268 on budget exhaustion.
