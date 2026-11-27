# AGENTS.md — working in this repo

English | [中文](AGENTS.md)

Instructions for agents editing this repository. The global rules in `~/.dsh/AGENTS.md` still apply;
this file only adds what is specific to DSH plugin bundles.

## Layout and ownership

- `packages/<bundle>/` is a fully self-contained bundle. One bundle never imports from another
  directory unless it is declared as a workspace dependency, because each one is installed on its
  own (`plugin_manager install_bundle target=<dir>`).
- `scripts/` holds repository tooling only. Nothing outside `packages/` is shipped to DSH.
- `.scratch/` is git-ignored; put asar dumps, screenshots and one-off probes there, never in
  `packages/`.

## Bundle contract (the parts that break silently when wrong)

- `package.json`: `name` must equal the directory name (the client half passes it to
  `window.__ModuleLoader__.load({ id })` and the Module Loader keys on it); keep `type: "module"`,
  `exports` with `.` and `./client`, `dsh.bundle.patch`, `dsh.client.platform: "web"`, and a `files`
  list that covers every runtime file.
- `cordis.patch.yml` inserts one row: `- insert:` / `    - id: <short>` / `      name: <package>`.
  Never edit the profile's own `package.json` or `cordis.patch.yml` by hand; install through
  `plugin_manager`.
- Host half (`index.js`): `export function apply(ctx)`, optional `export const inject`. Register
  everything through `ctx.effect(...)` so it is disposed with the plugin.
- Client half (`client.js`): no JSX, no bundler, no CSS-module import. React comes from
  `require('react')`; CSS is a React-rendered `<style>` element (it disappears on unmount).
- Visible text goes through the client locale service (`register` in a `try`/`catch` because a hot
  re-apply hits "already registered").

## What the shipped sidebar exposes (measured, not guessed)

- Slots: `sidebar.workspaces` is a single seat owned by `@deepseek-ai/dsh-client-ui-workspace`; its
  children are `sidebar.workspaces.session.row.action`, `sidebar.session.row.leading`,
  `sidebar.workspaces.directoryFlow`, `sidebar.session.row.trailing`, `sidebar.session.row.hover`.
  **There is no seat for a workspace header row** — a badge there has to be generated CSS.
- Row DOM markers that are stable across releases: `[data-sidebar-list-area]` (the scroller),
  `[data-row-key="workspace:<id>"]`, `[data-row-key="session:<id>"]`, `aria-selected` on a row,
  `aria-expanded` on a workspace row.
- CSS-module class names compile to `<hash>_<local>`; match the stable local suffix
  (`[class*="sessionRow"]`), never the hash.
- The running state has no class or attribute of its own: the status dot only exists while a session
  is not idle, so styling "rows that are working" from the row is unreliable. Style the leading cell
  (`> [class*="slot"]:first-child`) instead, and never paint the whole row.
- Theme tokens: prefer `--dsw-alias-*`; do **not** assume `--dsw-alias-brand-primary` is a colour —
  dark themes may define it near-white. The sidebar bundle pins its own accent for that reason.

## Verification, honestly

- There is no way to drive the running GUI from a shell here: `http://127.0.0.1:8214` answers 401 to
  plain HTTP because the desktop shell injects the token, and there is no DOM/screenshot provider.
  A plugin's own Web route can self-authorize (loopback plus `connection.requestRejection`), which
  makes it testable with `Invoke-WebRequest`; the page itself is not.
- Proof that a client half loaded: `cordis_inspect_query` → client / `Slots` / `listSubTree` shows
  the seat id under its slot.
- `spawn` with piped stdio fails in this sandbox with `EPERM`; stub `child_process` (or the Host
  service) in smoke tests instead of shelling out.
- A Host-half edit does not hot-reload: the route or service it registers only appears after the
  plugin (or the app) reloads. The client half does hot-reload from the `link:` directory.
- Never claim a visual change was verified when it was not; say what was checked instead.

## Style

- Plain ESM, JSDoc on exported functions, no dependencies beyond Node built-ins and React.
- Every CSS rule scoped under `[data-sidebar-list-area]` (or another owned root), local class names
  prefixed with the plugin's short name.
- Keep `docs/DETAIL.md` in step with the code: it is what the plugin's detail page shows.
