# dsh-sidebar-refined / Sidebar Refined

[中文](README.md) | English

A decorative bundle for the DeepSeek Harness web sidebar. It does not replace the built-in sidebar;
it restyles it and adds a few decorations of its own.

- **Workspace cards** — each workspace is a rounded card, so the gap between two workspaces is a real
  gap instead of a few stray pixels.
- **A tree you can read** — workspace titles are larger and semibold, session rows are lighter and
  quieter; the tree is drawn too: a persistent chevron, a vertical spine, and a short tick from the
  spine to each session's status dot. The marker for the open session sits in front of its title.
- **Running state at a glance** — a spinning accent ring while a session works, a solid `!` / `?`
  badge when it waits for you, instead of a half-circle loader that looks stuck.
- **Session queue** — running sessions, sessions waiting for an answer, and sessions that finished
  while you were elsewhere are docked in one block above the settings controls, ordered by urgency;
  one click opens the conversation, and opening a finished one drops it from the queue. Copy defaults
  to Chinese (switchable to follow the app), and the block caps its own height so a long queue never
  pushes the workspace tree out.
- **One button per row** — the hover shortcuts collapse into the row's own `…` menu (pin, rename,
  fork, copy id, archive all live there).
- **Project and git badges on the workspace header** — each workspace is detected as Rust / Java /
  Frontend / Node / Python / Go / .NET / PHP / Ruby / C++, and shows its branch (`↳`), changed files
  (`±n`), commits to push (`↑n`) and commits to pull (`↓n`), right-aligned on that workspace's own row.
- **Settings page** — its own page in the settings navigation, "Sidebar (Refined)": cards or a flat
  list, hierarchy connectors, the running indicator (ring / official dot / hidden), pending badges,
  each badge part, the hover card, the simplified account row (avatar and name collapse into `…`),
  skipping the desktop welcome layer on startup, and the session queue (including whether finished
  rows stay). Changes apply immediately and are written to the current profile's DSH configuration
  file (`cordis.patch.yml`), so they travel with configuration backup and sync.
- **Custom brand** — the logo and name at the top of the sidebar can be replaced: pick a local image
  with "Choose image…" (compressed to an embedded 128px data URL and stored in the configuration, so
  it follows you to another machine), or give an `https` URL, a `data:` URL, or a local path; the name
  is plain text. Left empty, the official fish mark and "DeepSeek" stay. The settings row shows a
  thumbnail preview and the sidebar redraws in the same commit.

Install: point `plugin_manager`'s `install_bundle` at this directory. Requires DSH `0.2.2` or a newer
web build.

Full behaviour, the limits of the workspace header, and the privacy model of the data routes are in
[docs/DETAIL.en.md](docs/DETAIL.en.md).
