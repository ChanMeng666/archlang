# Short package names

Small packages whose names are easier to type than `@chanmeng666/…`. Each only starts the real package, and none
of them is part of the core: they are not npm workspaces, and a release neither bumps nor publishes them.

| Folder | Published as | Starts |
| --- | --- | --- |
| `pypi` | `archlang` on PyPI | `@chanmeng666/archlang@^1.90.0`, through `npx` |
| `archlang-mcp` | `archlang-mcp` on npm | `@chanmeng666/archlang-mcp` (`>=0.2.81 <1`) |
| `archlang-3d` | `archlang-3d` on npm | `@chanmeng666/archlang-3d` (`>=0.23.0 <1`) |
| `arch-lang` | `arch-lang` on npm | `@chanmeng666/archlang` (`^1.90.0`) |

The name `archlang` on npm belongs to someone else and has nothing to do with this project.

## When one has to change

Each asks for a range, so a new release of the real package reaches its users without a change here. Edit one,
raise its own version and publish it again only when:

- the real package leaves the range (a new major of the core, or 1.0.0 of the other two);
- its command moves: `dist/server.js` for the MCP server, `cli.js` beside the main module for the others;
- it needs a newer Node.js than the one named here.

`pypi` is published by `.github/workflows/publish-pypi.yml`, started by hand on `main`; its version is in both
`pyproject.toml` and `src/archlang/__init__.py`. The npm packages are published by hand by the owner.
Tests: `test/short-names-python.test.ts` and `test/short-names-npm.test.ts`.
