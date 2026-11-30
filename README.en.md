# dsh-plugins

English | [中文](README.md)

A monorepo of [DeepSeek Harness](https://github.com/deepseek-ai) plugin bundles. Every directory
under `packages/` is one independently installable bundle; shared tooling lives in `scripts/`.

## Packages

| Package | What it does |
| --- | --- |
| [`dsh-sidebar-refined`](packages/dsh-sidebar-refined/README.en.md) | Restyles the web sidebar: workspace cards, a visible tree, a legible running state, one row menu, and project-type + git badges on each workspace header. |
| [`dsh-telemetry-control`](packages/dsh-telemetry-control/README.en.md) | One page for DSH's four reporting channels (product analytics, telemetry exporter, session telemetry, plugin package inventory) — all off once installed, each switchable. |

## Layout

```
packages/<bundle>/          one plugin bundle: package.json, cordis.patch.yml, index.js, client.js,
                            icon.svg, locale/, docs/DETAIL.md
scripts/check.mjs           validates every bundle's manifest, locales and both halves
scripts/<bundle>/           per-bundle local smoke tests (no browser required)
scripts/asar/               helpers that read files out of the installed DSH app.asar
.scratch/                   research dumps and scratch files (git-ignored)
```

## Install, update, remove

Each bundle installs from its own directory, so adding a plugin never touches another one:

```
plugin_manager  action=install_bundle  target=<absolute path to packages/<bundle>>
plugin_manager  action=list_bundles
```

The install links the directory into the active profile (`link:` dependency), so editing a bundle
takes effect on the next reload; the client half usually hot-reloads by itself, while a Host half
change needs the plugin (or the app) to be reloaded. Removing is `action=remove_bundle` with the
package name.

## Develop

```
node scripts/check.mjs                                   # manifest + locales + both halves
node scripts/sidebar-refined/smoke-host.mjs              # Host route against a stub context
node scripts/sidebar-refined/smoke-client.mjs            # Client half against a stub Module Loader
node scripts/telemetry-control/smoke-host.mjs            # Telemetry control: off-by-default pass, route auth
node scripts/telemetry-control/smoke-client.mjs          # Telemetry panel: slots, copy, toggling
```

`pnpm-workspace.yaml` is present so the packages can be linked together once a second bundle needs
to share code; nothing in the install path depends on `pnpm install`.

## Adding a bundle

1. Copy the shape of an existing package: `package.json` (`name` = directory name, `type: module`,
   `dsh.bundle.patch`, `dsh.client`, `exports`, `files`), `cordis.patch.yml`, `index.js`,
   `client.js`, `icon.svg`, `locale/en.json`, `locale/zh.json`, `docs/DETAIL.md`.
2. Keep the client half dependency-free: `window.__ModuleLoader__.load(...)`, React through
   `require('react')`, styles through a React-rendered `<style>` element.
3. Install it from its own directory with `plugin_manager install_bundle`.
4. Add a row to the table above and a `scripts/<bundle>/` smoke test.

Conventions that the code in this repo follows are written down in [AGENTS.en.md](AGENTS.en.md).

## License

[MIT](LICENSE)
