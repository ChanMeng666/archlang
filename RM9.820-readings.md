# RM9.820 review archive

These 25 field changes were measured on the reviewed branch at `0a98497a1`. The baseline inventory is incomplete. No baseline has been updated.

```text
B = bbox, O = bbox_outer, millimetres. S(r,a) = r - sqrt(r² - a²),
the sagitta for radius r and half-chord a. Each expression gives the old
geometric extent. The arrow gives its hand rounding to 0.01 mm and the
observed new value. Fence indices are zero-based.

examples/gallery-l.arch
  O.w 12361.260851889278 -> 12361.26 = round(12000 + 150 + 1650/sqrt(61))
  O.h 14361.260851889278 -> 14361.26 = round(14000 + 150 + 1650/sqrt(61))
examples/hillside-villa.arch (root and levels[0])
  O.h 11071.71431429143 -> 11071.71 = round(10200 + 300 + S(2000,1400))
examples/showcase/courtyard-home.arch (root and levels[0])
  B.h 13959.687576256714 -> 13959.69 = round(12500 + S(2100,2000))
  O.w 15862.132034355964 -> 15862.13 = round(15500 + 150 + 150*sqrt(2))
  O.h 14321.819610612678 -> 14321.82 = round(12500 + S(2100,2000) + 150 + 150*sqrt(2))
test/defect-corpus/daylight/living-bay-no-window.arch
  O.h 6680.131584642933 -> 6680.13 = round(6000 + 200 + S(2000,1300))
test/defect-corpus/daylight/living-bay-no-window.clean.arch
  O.h 6680.131584642933 -> 6680.13 = round(6000 + 200 + S(2000,1300))
test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch
  O.w,h 6241.42135623731 -> 6241.42 = round(6000 + 100 + 100*sqrt(2))
test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch
  O.w,h 6241.42135623731 -> 6241.42 = round(6000 + 100 + 100*sqrt(2))
test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch
  O.w,h 6241.42135623731 -> 6241.42 = round(6000 + 100 + 100*sqrt(2))
test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch
  O.w,h 6241.42135623731 -> 6241.42 = round(6000 + 100 + 100*sqrt(2))
test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch
  O.h 5716.685226452118 -> 5716.69 = round(4000 + 200 + S(9000,5000))
test/plans/plan-soundness/repro/gallery-bench-pinch.arch
  O.h 20333.370452904237 -> 20333.37 = round(17000 + 300 + 2*S(9000,5000))
docs/language-reference.md#18
  B.h 7533.8096210309395 -> 7533.81 = round(6800 + S(1900,1500))
  O.h 7783.8096210309395 -> 7783.81 = round(7050 + S(1900,1500))
docs/whats-new.md#3
  O.h 5654.2486889354095 -> 5654.25 = round(4000 + 300 + S(4000,3000))
```
