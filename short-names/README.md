# Short package names

Small packages whose names are easier to type than `@chanmeng666/…`. Each only starts the real package, and none
of them is part of the core: they are not npm workspaces, and a release neither bumps nor publishes them.

| Folder | Name | Starts |
| --- | --- | --- |
| `pypi` | `archlang` on PyPI | `@chanmeng666/archlang@^1.90.0`, through `npx` |

The name `archlang` on npm belongs to someone else and has nothing to do with this project.

## When one has to change

Each asks for a range, so a new release of the real package reaches its users without a change here. Edit one,
raise its own version and publish it again only when the real package leaves the range (a new major of the core),
or needs a newer Node.js than the one named here.

`pypi` is published by `.github/workflows/publish-pypi.yml`, started by hand on `main`; its version is in both
`pyproject.toml` and `src/archlang/__init__.py`. Tests: `test/short-names-python.test.ts`.
