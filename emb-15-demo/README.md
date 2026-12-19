# EMB.15 demo: a plan in a README

This page is a test of `archlang md --in-place` (card EMB.15). The plan below is written as an
`arch` block; the command put its picture above it and folded the source underneath.

![Floor plan 1](README-1.svg)

<details>
<summary>ArchLang source</summary>

```arch
plan "Studio" {
  units mm
  dims auto overall
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=split interior thickness 100 { (4000,0) (4000,4000) }
  room id=living at (0,0) size 4000x4000 label "Living" uses living
  room id=bath at (4000,0) size 2000x4000 label "Bath" uses bath
  door id=d_in on shell at 30% width 900 swing in
  door id=d_bath on split at 50% width 800 swing in
  window id=w1 on shell at 60% width 1500
}
```

</details>

- A plan inside a list item keeps the item's indentation:

  ![Floor plan 2](README-2.svg)

  <details>
  <summary>ArchLang source</summary>

  ```arch
  plan "Box" {
    units mm
    wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r at (0,0) size 3000x3000 label "Box"
  }
  ```

  </details>

Text after the plans is untouched.
