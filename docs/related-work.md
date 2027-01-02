# Related work and open questions

Each row says what was read for this page and what was not.
Two rows link to ArchLang's own records, because no outside source is claimed.
The Rattle rows are ideas ArchLang has not adopted in full. Some suggested edits are already pasted back and compiled in tests.

| Part and source | Idea in ArchLang | Read | Not read here |
| --- | --- | --- | --- |
| Fixes · [rustc](https://github.com/rust-lang/rust/blob/4b4d4d6630cb999974c5479934ccf4a291f4831f/src/doc/rustc/src/json.md?plain=1#L129-L142) | Classify fixes by applicability. `fix` applies `machine-applicable` edits by default. | documentation | Fix application code |
| Diagnostics · [TypeScript](https://github.com/microsoft/TypeScript/blob/050880ce59e30b356b686bd3144efe24f875ebc8/src/compiler/types.ts#L7259-L7297) | Include related locations in diagnostic JSON. A duplicate ID error points to the original declaration. | source | Language service |
| Edits · [D2 keys](https://github.com/d2lang/d2/blob/497d8f76ea1a92777c8679e9bfa2a5b83fe7677b/d2oracle/edit.go#L152-L161) and [ID changes](https://github.com/d2lang/d2/blob/497d8f76ea1a92777c8679e9bfa2a5b83fe7677b/d2oracle/edit.go#L4566-L4635) | Address a room by ID in `edit`. After a change, `diff` can map old automatic IDs to new ones. | source | Layout engines |
| Revisions · [Zoo KCL](https://github.com/KittyCAD/modeling-app/blob/3cd274f262b8078de85f308f8c41c31f1ff86b3a/rust/kcl-lib/src/frontend/sketch.rs#L94-L109) and [implementation](https://github.com/KittyCAD/modeling-app/blob/3cd274f262b8078de85f308f8c41c31f1ff86b3a/rust/kcl-lib/src/frontend.rs#L967-L974) | Pass the base version with each edit. The Zoo code read here declares the version but does not check it yet. ArchLang's `edit` requires the source file's hash, a check that other commands already had. | source | Rest of the edit service |
| Conflict origins · [CUE](https://github.com/cue-lang/cue/blob/2d6a81649d78778b14649e39afa5976c4671877e/internal/core/adt/eval.go#L625-L641) | A failed `keep` can point to the statements that placed the elements it compares. | source | Unification algorithm |
| Both sides · [Nickel](https://github.com/nickel-lang/nickel/blob/97c983a12870167f676c8d237434fba8aa59c515/core/src/error/mod.rs#L1173-L1183) | Point to both sides of a conflict. An overlap warning can mark one room and point to the other in a note. | source | Merge algorithm |
| Values · [Pkl](https://github.com/apple/pkl/blob/7aa945e20a804a9462a28903fbe3b31882b79fa3/docs/modules/release-notes/pages/0.31.adoc?plain=1#L42-L56) | Show the values behind a failed constraint. ArchLang's `keep equal width` hint already gave both widths and the difference before Pkl was read. | documentation | Assertion code |
| Bounded evaluation · [ArchLang’s budget](https://github.com/ChanMeng666/archlang/blob/f405442b7e857c0c6115d27964a78286b5cf5f1a/docs/adr/0022-exact-decisions-and-bounded-input.md?plain=1#L368-L378) | Share one step budget across storeys. Count characters before allocating a string. | documentation | No outside source |
| Equivariance · [Spatter](https://github.com/cuteDen-ECNU/Spatter/blob/39667595500fb4de285b279615cf5de24c2df2da/README.md?plain=1#L1-L4) and [ADR 0020](https://github.com/ChanMeng666/archlang/blob/f405442b7e857c0c6115d27964a78286b5cf5f1a/docs/adr/0020-algebraic-core.md?plain=1#L246-L251) | Test with shape-preserving transformations. ArchLang mirrors or turns a plan and checks that its facts change to match. | documentation | Paper and database drivers |
| Polygon clipping · [Clipper2](https://github.com/AngusJohnson/Clipper2/blob/4be4655694d7e15e76ac6bfe9024fa534eed3428/CPP/Clipper2Lib/include/clipper2/clipper.h#L92-L99) | Tests compare angled wall joins against the union of the wall polygons. | source | Clipping engine |
| Rule thresholds · [ArchLang’s source grades](https://github.com/ChanMeng666/archlang/blob/f405442b7e857c0c6115d27964a78286b5cf5f1a/src/lint/provenance.ts#L14-L22) | Distinguish official text (`V`), a full third-party copy (`S-full`), a secondhand account (`S-secondary`), a magazine (`M`) and an ArchLang convention (`convention`). | source | No outside source |
| Budget test idea · [Rattle](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/antt/crates/antt/tests/time_follows_steps.rs#L4-L15) | Compare time per step as inputs grow to spot work the counter misses. | source | Step counter |
| Diagnostic test ideas · [Rattle faults](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/antt/tools/long-mismatches/README.md?plain=1#L1-L5) and [paste-back](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/antt/tools/paste-back/README.md?plain=1#L1-L10) | Plant a mistake and see where the message points. Paste a suggested edit back into the plan and compile again. | documentation | Test scripts |
| Documenting limits · [Rattle](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md?plain=1#L5-L19) | State what passing a check means, what it assumes and what it leaves unchecked. | documentation | Proof checker |

## Other projects named ArchLang

This site is about [ArchLang by Chan Meng](https://archlang.uk), the open-source floor plan language whose npm packages are published under `@chanmeng666`.
It is not related to `archlang.dev`, `archlang.org` or other projects named ArchLang or ArchLang 3D. Its own 3D preview is the package `@chanmeng666/archlang-3d`.

## Open questions

- How can two rooms written as `12ft` each meet a `24ft` wall [without a workaround](backlog.md#uf13--imperial-literals-round-one-by-one-so-12ft--12ft-misses-a-24ft-wall--parked), when each length rounds to a whole millimetre?
- How can the editor [resolve imports](backlog.md#ls2--the-editor-does-not-resolve-import--todo) without applying a fix to the wrong file?
- How can rooms laid out in a [strip](backlog.md#s3--strip-cannot-nest-inside-zone-so-strip-rooms-fall-out-of-the-schedule--todo) appear under their zone in the room schedule?
- How can a [narrow path warning](backlog.md#c6--w_path_too_narrow-names-fewer-doors-than-it-could-to-stay-inside-its-re-measure-budget--todo) identify more doors in a loop without exceeding the budget for rechecking them?
- Can a room label’s [leader line and endpoint](backlog.md#e20--leader-dot-ignores-line--the-leaders-dot-is-chosen-before-and-apart-from-whether-its-line-is-clear--todo) be chosen together so the line avoids furniture?
- Where can an [opening tag](backlog.md#n3--a-tag-with-every-candidate-place-taken-keeps-its-first-place--todo) go when every candidate position overlaps the drawing?
