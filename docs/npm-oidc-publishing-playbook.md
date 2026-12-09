# npm publishing by OIDC (this repository)

Releases are tokenless: a `v*` tag runs `.github/workflows/release.yml`, which publishes every
package with provenance through GitHub OIDC (`permissions: id-token: write`). No npm token exists in
repository secrets, organization secrets or `.npmrc`; never add one.

## The boundary

Publishing is automated. Account and package management is not: creating or deleting tokens,
maintainers, package access, the trusted-publisher registration and 2FA settings need an
interactive human with 2FA. An agent publishes; the owner blesses the setup once.

## One-time setup per package

1. The package already exists on npm (a brand-new package's first version is published once by
   other means, with a short-lived token that is deleted right after).
2. On npmjs.com, package Settings, Trusted Publisher, GitHub Actions: owner `ChanMeng666` (GitHub
   casing), repository `archlang`, workflow filename `release.yml`, environment empty, allow
   "npm publish". npm asks for a 2FA code to save it; that step is the owner's.
3. Every published package registers against the same repository and workflow file.

## Traps

- Provenance matches `repository.url` byte for byte (E422): the owner is `ChanMeng666`, in every
  published `package.json`.
- The workflow filename is part of the trust contract; renaming `release.yml` needs a new
  registration by the owner.
- Pin npm to `^11.5.1` after `npm ci`, never `@latest`; `registry-url` on `setup-node` is required.
- A custom `if:` must start with `success() &&`; every publish step is idempotent (an `npm view`
  guard), so a partial release is repaired by `gh run rerun <id> --failed`.
- `npm view` can lag by minutes after a publish; poll with `--prefer-online` before the MCP registry
  sync, and check the registry JSON before declaring failure.

## Per release

Follow `.claude/commands/release-check.md`, then push the tag, watch the run
(`gh run watch <id> --exit-status`), and verify with `npm view <pkg> version dist-tags.latest`.

The full generic playbook (deprecation timeline, workflow template, staged-publish fallback, a
checklist for a new repository) is kept in the private lab, `playbooks/npm-oidc-publishing-playbook.md`.
