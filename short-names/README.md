# Short package names

Small packages whose names are easier to type than `@chanmeng666/…`. Each only starts the real package, and none
of them is part of the core: they are not npm workspaces, and a release neither bumps nor publishes them.

| Folder | Name | Starts | State on 2027-01-02 |
| --- | --- | --- | --- |
| `pypi` | `archlang` on PyPI | `@chanmeng666/archlang@^1.90.0`, from the cache of `npx` | 1.0.0 published, with attestations |
| `archlang-mcp` | `archlang-mcp` on npm | `@chanmeng666/archlang-mcp`, `>=0.2.81 <1` | 1.0.0 published |
| `archlang-3d` | `archlang-3d` on npm | `@chanmeng666/archlang-3d`, `>=0.23.0 <1` | 1.0.0 published |

The two npm folders hold the published files, byte for byte.

**A fault after `npm i -g archlang-mcp`, fixed in the real package.** With `@chanmeng666/archlang-mcp` 0.2.82 or
older, that command ends at once and starts no server. A global install runs this folder's own `cli.js`, which only
imports the real server, and the server started only as the process's own script. From the first release after
0.2.82 the server also starts for the `cli.js` of the package named `archlang-mcp` (`packages/mcp/src/entry.ts`).
`archlang-mcp` 1.0.0 needs no new version: install it again and npm brings the newer server. `npx archlang-mcp` and
an install inside a project always worked, because there npm links the real package's command of the same name.

There is no `arch-lang` on npm. npm refused it (403, "Package name too similar to existing package archlang"), so
nobody else can take it either. That existing `archlang` on npm belongs to someone else and has nothing to do
with this project.

## When one has to change

Each asks for a range, so a new release of the real package needs no change here (`pypi/README.md` says when a user
gets it). Edit one, raise its own version and publish it again only when:

- the real package leaves the range (a new major of the core, or 1.0.0 of the other two);
- its command moves: `dist/server.js` for the MCP server, `dist/cli.js` beside the main module for the 3D package;
- it needs a newer Node.js than the one named here.

Tests, all offline: `test/short-names-python.test.ts`, `test/short-names-npx.test.ts` and
`test/short-names-npm.test.ts`. The last one pins the npm sources of each version.

## Publish

**PyPI.** Raise the version in both `pypi/pyproject.toml` and `pypi/src/archlang/__init__.py`, merge, then start
`.github/workflows/publish-pypi.yml` by hand on `main`.

**npm.** The owner publishes these two in a terminal, because npm asks for the owner's security key. No token and no
agent does it. In the package's folder, after the change is merged:

```sh
npm pack --dry-run   # the files and the shasum
npm publish          # asks for the security key
```

A version sent with `npm stage publish` is not public until it is approved, which asks for the key. Until a new
name's first version is approved, npm serves only a placeholder, `0.0.0-stage`:

```sh
npm stage list archlang-mcp
npm stage download <stage-id>   # compare the files with the folder here
npm stage approve <stage-id>
```

### Trusted publishing for the npm names

Possible, because npm allows it for a package that already exists. Not set up: these two seldom change, and a
release does not touch them. To set it up:

1. Add a workflow that is started by hand on `main`, on a GitHub-hosted runner, with npm 11.5.1 or later and
   `id-token: write` in the publishing job only, as `publish-pypi.yml` does. Run `npm publish` in the package's
   folder. Add the file to `test/release-authorization.test.ts`, which holds those rules.
2. Create the GitHub environment the job names, with `main` as the only branch that may deploy to it.
3. The owner, with npm 11.15.0 or later and two-factor sign-in, registers it for each package. npm keeps one
   registration a package:

   ```sh
   npm trust github archlang-mcp --repo ChanMeng666/archlang --file <workflow>.yml --env <environment> --allow-publish
   ```

   The same form is on npmjs.com: the package, Settings, Trusted Publisher, GitHub Actions. With
   `--allow-stage-publish` instead, the workflow can only stage a version, and the owner still approves each one.
4. `repository.url` in `package.json` has to name this repository exactly. It does.

Sources: [`npm trust`](https://docs.npmjs.com/cli/v11/commands/npm-trust),
[`npm stage`](https://docs.npmjs.com/cli/v11/commands/npm-stage) and
[trusted publishers](https://docs.npmjs.com/trusted-publishers).
