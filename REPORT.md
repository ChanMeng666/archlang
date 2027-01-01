# HUNT-50 — where an agent editing a plan step by step goes wrong (work in progress)

Base: `origin/integration/batch-0101e` = `e65a1e4485f5cb4e653f1b92353650da7ea9c3a5`. Scripts are under `report/`.

Confirmed so far, write-up to follow:

1. The default `fix` carries an interior door that has lost its wall onto an exterior wall up to metres away.
2. `suggest` offers doors whose leaf hits furniture in the neighbouring room.
3. `suggest` offers `at (x, y)` positions off the declared `grid`.
