# Sidebar Refined

[中文](DETAIL.md) | English

Redraws the DeepSeek Harness sidebar without replacing it: the official workspace browser keeps every
behaviour it has (grouped/flat layout, the workspace tree, search, drag to reorder, hover cards,
archive, keyboard shortcuts), and this plugin only changes how it looks, plus a few decorations of
its own.

## What changes

### 1. Workspaces read as cards, levels read as levels

- Each workspace is a rounded card with a hairline border and a soft shadow, so the space between two
  workspaces is a real gap rather than a few scattered pixels.
- A faint vertical spine runs under the workspace header and fades out at the bottom of the card,
  marking the session area as a child of that workspace.
- The workspace header is larger (12.5px, semibold); session titles are smaller (13px, one step
  lighter) and indented 12px more than the header. Hierarchy therefore shows up in weight, colour and
  indent at once, not in indent alone.
- The tree is still drawn while the cards appear: the chevron stays on the workspace row (upstream
  shows it on hover only), the spine is anchored to the chevron's axis, and each session row has a
  short horizontal tick from the spine to its status dot, so a session reads as a child of the
  workspace above it. A nested workspace tree is shifted by the official depth variable, so a child
  workspace's card lands inside the parent's column.
- The marker for the open session is drawn in front of that session's title rather than at the far
  left of the row, so it travels with the text and stays readable when the sidebar is narrow.

### 2. A running session shows its state at a glance

The official status indicator is an 8px half-circle loader that looks more like a leftover from
rendering than a state. The plugin replaces it on each active session row with an indicator that has a
shape (the settings can keep the official dot, hide the cell, or drop the pending badge — see §7):

- **running**: a 10px accent ring that rotates once every 0.9s;
- **waiting for you**: a 13px solid badge — `!` for an approval (amber), a purple `!` for a plan
  review, `?` for a question — pulsing slowly, visible at a glance among idle rows.

Only the leading cell of a row is redrawn; a row is never painted as a whole. Idle sessions keep the
official cell untouched. Every animation stops under `prefers-reduced-motion: reduce`, and the shapes
still distinguish the states.

Like the workspace badges, these indicators are **generated CSS** and never touch the DOM: the client
half emits, per active session,

```css
[data-sidebar-list-area] [data-row-key="session:<id>"] > [class*="slot"]:first-child > * { opacity: 0 }
[data-sidebar-list-area] [data-row-key="session:<id>"] > [class*="slot"]:first-child::before { … }
```

which hides the official dot inside that cell and draws the ring or badge with the cell's own
pseudo-element. Nothing is written onto React's DOM, so a re-render of the cell cannot wipe the
indicator out.

### 3. One button per row instead of four

Hovering an official row reveals a `…` trigger plus a strip of shortcut actions (pin, archive, and
buttons contributed by other plugins). The plugin hides that strip and leaves the row's own `…` menu —
which already has pin/unpin, rename, fork, copy session id, archive/unarchive
(`dsh-client-ui-workspace/src/client/session-actions/context-menus.tsx`). No capability is lost.

### 4. Project type and git state on the workspace header

Git state belongs to the workspace, so it is drawn on the workspace row, right-aligned next to that
row's own title: a quiet type chip (`Rust`, `Java`, `Front`, `Node`, `Py`, `Go`, `.NET`, `PHP`, `Ruby`,
`C++`) followed by the branch and icons — `↳ branch`, `±n` uncommitted changes, `↑n` to push, `↓n` to
pull, `⚠` when the workspace directory is gone. Long branch names are truncated. Everything uses system
font glyphs; no icon font is shipped.

A workspace row has no extension seat, so the badge is **generated CSS**: the client half emits one
rule per workspace, keyed on the official row attribute,

```css
[data-sidebar-list-area] [data-row-key="workspace:<id>"]::before { content: "Rust"; … }
[data-sidebar-list-area] [data-row-key="workspace:<id>"]::after  { content: "↳ main ±3 ↑1 ↓2"; … }
```

drawing the chip and the git summary into that row's own pseudo-elements, without creating or moving a
single DOM node. The row's title column is `flex:1`, so both pseudo-elements land naturally at the
right edge; on hover they shift left to make room for the `…` trigger the official row reveals.

The session hover card still shows the workspace title, full path, every detected type and the full
git summary. Each part of the badge (type chip, branch, changed count, push/pull arrows) has its own
switch in the settings (§7).

Types are probed at the workspace root: `Cargo.toml` (Rust); `pom.xml`, a Gradle file, `mvnw`/`gradlew`,
a root `*.java` or `src/main/java` (Java); a `package.json` that declares a frontend framework
(React/Vue/Svelte/Solid/Preact/Next/Nuxt/Astro/Angular/Vite/webpack/Parcel) (Front), otherwise a plain
`package.json` (Node); `go.mod`, `pyproject.toml`/`requirements.txt`/`setup.py`/`Pipfile`,
`composer.json`, `Gemfile`/`Rakefile`, `CMakeLists.txt`/`meson.build`, `*.csproj`/`*.fsproj`/`*.sln` map
to the remaining types. A workspace can be several types at once (a Tauri app is Rust plus Front).

Git state comes from running `git status --porcelain=v2 --branch` in the nearest ancestor that holds a
`.git` (at most 12 levels up, so a package inside a monorepo resolves to the monorepo). When git is
unavailable or slow, the branch is still read from `.git/HEAD` and the changed count is simply omitted.

### 5. A session queue under the workspace list

The workspace list ends at the sidebar foot, whose only extension seat (`sidebar.footer.action`) is a
flex row meant for buttons. The queue takes a full row there, above the settings controls, and reads as
its own block:

- it lists every session that is running, waiting for you, or finished while you were elsewhere, most
  urgent first — approval, plan review, question, ordinary run, done; within one tier the most
  recently updated comes first. Subagent sessions are not listed: the tree already hangs them under
  the conversation they belong to;
- a finished row is a to-do: opening it removes it from the queue, because opening a session makes it
  the main view and the official status service clears its "finished, unread" mark. The queue keeps no
  bookkeeping of its own, so it cannot drift from the real state;
- one click on a row jumps to the conversation (`uiWorkspace.openSession`); the state word is on the
  right and the workspace name is in the tooltip. The header carries a count and collapses the list;
  the collapsed state is remembered in `localStorage`;
- the whole block renders nothing when every session is idle, so the sidebar pays nothing for an empty
  panel, and nothing when the sidebar is collapsed to a rail, where there is no room for a list.

The data source is entirely on the client: a `uiSession.sessionStatus` snapshot (running, waiting for
input, finished unread) joined with `sessions.list` by session id to get titles and freshness. The
host half is not involved, so the queue and the official rows update from the same batch of events.

Copy defaults to Chinese; the settings card can switch it to follow the app (`Copy language`). Both
dictionaries ship with the package, so every label has a word either way. Chinese is pinned as the
default because the two can disagree: when the host judges the UI to be English, the queue's state
words would mix English into a Chinese workflow, and a block that changes language in front of the
reader is worse than one that does not.

When Chinese is pinned the locale namespace is still registered (so other consumers can use it), but it
is not the source of these strings. Following the app goes through a small feed rather than a one-off
binding at apply time: the locale plugin's own `apply` has to await the host bridge before it can
`provide('locale')`, so this bundle may well finish applying before the service exists, and a client
bundle applies once. The feed

- binds and subscribes as soon as `ctx.get('locale')` has an answer (it waits a few seconds, because
  that service really can appear after the first frame), and re-renders the queue on every language
  change afterwards;
- falls back to the bundle's own dictionary chosen by `document.documentElement.lang`, then by
  `navigator.language`, while the service is missing — and also when the service returns raw keys,
  which means it never accepted this namespace;
- caps the queue at `min(40vh, 300px)` and the list at `min(168px, 30vh)`, so a long queue can never
  push the workspace tree out of the sidebar.

### 6. The brand can be yours (logo and name)

The fish mark and "DeepSeek" at the top of the sidebar are rendered through two official single seats,
`sidebar.brand.mark` and `sidebar.brand.name`. A third party registering those seats does not reliably
beat the official occupant in the running build, so this uses a **stylesheet override** instead: the
official elements still render, and the plugin hides the mark's artwork and paints a background image,
empties the name's text and writes the custom name back with `::after`. Clearing the setting emits no
rules at all, so the official brand is visible as-is — the expanded row and the collapsed rail's small
mark use the same rules.

- **Logo image**: "Choose image…" picks a local picture (the browser reads the file and stores it as a
  128px WebP `data:` URL in the configuration, stepping down to 96px / 64px when it would exceed the
  size budget); an `https://` URL, a `data:image/...` value, or a local absolute path
  (`D:\Logos\studio.png`, `~/Pictures/logo.png` also works) can be typed instead. Empty or "Clear" uses
  the official fish mark. The logo slot is only 24px square and the settings row hints "a square of
  128 × 128 px is suggested" — a larger or non-square image is scaled down into that box.
- **Name**: filled, it replaces "DeepSeek"; empty, the official name is used. Too long, it is truncated
  to the width of the brand row.

The override rules hide the official artwork thoroughly: every descendant of the mark is switched off
with `opacity: 0 !important` (the artwork keeps occupying the 24px box, so the background image is
painted exactly over it), and every descendant of the name is removed with `display: none !important` —
`visibility` cannot be used here, because it hides the text while keeping its width, which pushes the
custom name behind it and looks like an append. The name is then written back into the container's
`::after` with the configured text and font size. If the configured image fails to load, the settings
row says "this image cannot be loaded" and drops the logo rules so the official fish mark comes back
instead of leaving a blank square.

A typed local path is served by the host half's `GET /dsh-sidebar-refined/brand-mark`, byte for byte:
the requester cannot name a path, only the one file written in the settings is returned (the extension
must be one of png/jpg/jpeg/webp/gif/svg/ico/avif, up to 4 MiB), with `no-store`. Online and `data:`
addresses never reach the host. A picked image is an embedded one and depends on neither this route nor
the spelling of a path.

The settings row carries a thumbnail preview, so the chosen image can be confirmed on the spot, and the
sidebar itself redraws in the same commit. When the image address dies (wrong path, deleted file) that
cell falls back to the official fish mark rather than an broken icon.

## 7. Every decoration is a setting

Settings → Sidebar (Refined) is the plugin's own page, collecting the choices that used to be hard
coded:

| Group | Option | Values |
| --- | --- | --- |
| Brand | Logo image | "Choose image…" for a local file (compressed to a 128px WebP data URL) / an https URL / a local path; empty uses the official fish mark |
| Brand | Name | any text; empty uses the official name |
| Appearance | Workspace style | `Cards` (default) or `Flat list` (official) |
| Appearance | Hierarchy connectors | the spine and the ticks reaching each session row |
| Appearance | Hover card | the project/git card that pops up when hovering a session row |
| Appearance | Simplify the account row | the signed-in avatar and name collapse into a `⋯`; off keeps the official account row |
| Appearance | Skip the welcome layer at startup | on load, mark the desktop onboarding (`ui-settings-account`) as done; off leaves it to you |
| Appearance | Copy language | `Pinned Chinese` (default) or `Follow the app` |
| Running state | Running indicator | `Ring` (default), `Official status dot`, `Hidden` |
| Running state | Approval / question badges | solid `!` / `?` badges; off keeps the official warning dot |
| Workspace badge | Project type | the type chip |
| Workspace badge | Branch | `↳ <branch>` |
| Workspace badge | Changed files | `±n` |
| Workspace badge | Push / pull | `↑n` / `↓n` |
| Session queue | Show the session queue | the block above the settings controls |
| Session queue | Keep finished sessions until opened | whether finished-unread sessions stay listed |

A change redraws the sidebar behind the settings page immediately: the stylesheet seat and the queue
read the same settings store, and the generated rules are rebuilt from its snapshot — no reload. The
settings themselves are written into the current profile's DSH configuration file (the `refined` field
of the `sidebar-refined` row in `cordis.patch.yml`), so they travel with configuration backup and sync;
the write goes through `configEditor.edit` and never touches the file directly. The price is that one
save reloads this plugin's host half (as any plain field without a schema does), so the response to the
save request can be dropped — the client reads the state back through `/state` to decide whether the
value really landed, and only rolls back when that confirmation fails.

Values are validated on read: unknown keys are dropped, a value outside its option set falls back to
that option's default, and a stale or hand-edited value cannot break the page. Settings that older
versions kept in `localStorage` (key `dsh-sidebar-refined.settings.v1`) are migrated once when an empty
configuration is first read, and the old key is then deleted.

The save route belongs to the host half, so **after upgrading to a build that persists configuration,
reload the plugin once** (or restart the app): the client half hot-reloads from the link directory, the
host half does not. The settings page notices that `/state` has no `settings` field and says "the plugin
needs a reload" instead of handing an `HTTP 404` to the user.

### The account row keeps one `…`

The official account button shows an avatar and a name once signed in, taking a large part of the
footer. With "Simplify the account row" on, the avatar and name are hidden and a `⋯` is drawn on the
button with `::after`, matching the signed-out look — it just stops showing who is using it. The
button, the opened menu and the unread hint are untouched.

```css
button[data-signed-out] [class*="avatar"] { display: none; }
button[data-signed-out] [class*="label"] { display: none; }
button[data-signed-out='false']::after { content: '⋯'; font-size: 14px; line-height: 20px; }
```

### The welcome layer no longer blocks startup

The desktop build keeps the first-run progress in the `ui-settings-account` section of the settings
document (`step` has to reach `done` for it to count as finished). With "Skip the welcome layer at
startup" on, the host half reads that section once after the plugin loads
(`ctx.get('settings').describe()`, retrying for a few hundred milliseconds while the loader is still
loading) and, if `step` is not `done`, sets it to `done` / `completion: skipped`.

What it writes is the DSH settings document, not this plugin's row configuration; switching the option
off only stops skipping for you, it does not put an existing state back. Note that this only knows the
`ui-settings-account` layer: if something else is blocking the window (a model credential dialog, say),
it cannot help.

`settings.launcher` is a single seat too (the official `AccountMenu` occupies it), so this is a
stylesheet override as well, anchored on the stable `data-signed-out` / `data-collapsed` attributes of
the button rather than on hashed class names.

## Known trade-offs

A workspace row has no extension seat — there is no slot between the folder icon and the title of a
workspace row — so the badge is generated CSS rather than a component. The consequences are worth
knowing:

- the rules depend on two official details: the `data-row-key="workspace:<id>"` attribute on the row,
  and that row's unused `::before`/`::after`. Either changing makes the badge disappear; nothing else
  breaks, because the stylesheet only paints pseudo-elements.
- a workspace whose type and git state are both unknown (a bare folder, possibly) generates no rules at
  all, so its row stays clean instead of showing an empty chip.
- the workspace row gives its folder-icon cell to the chevron, which now stays visible. The folder icon
  still marks the current workspace through the same class, so the "which workspace am I in" signal
  moves to the row background and the card border.
- the queue occupies the footer rather than the inside of the list, because the official sidebar has no
  seat between the workspace list and the footer. It takes a full row with `:has()` and `order: -1`; if
  the footer stops being a wrapping flex row the queue still works, but it sits on the same line as the
  settings buttons instead of above them.
- the dock and the live indicators read two services, `uiSession.sessionStatus` and `sessions.list`.
  A build that provides neither still gets the seats registered and the rest of the sidebar working;
  only the dock and the indicators go missing, instead of the whole client half failing to apply.
- the status indicators hide the official dot with `opacity: 0`. A future build that draws something
  else into that cell for an active session would be hidden along with it.
- the queue's copy defaults to Chinese (the settings card's "Copy language" lives in the profile like
  the other options); the official UI around it follows the app language, so an English app shows one
  Chinese block until that option is changed.
- a finished row only exists while the session is "finished, unread". A session that finishes while it
  is the main view never enters the queue, and neither does one that was already read before the plugin
  loaded; the queue presents work waiting for you, not history.
- the settings card registers at `settings.section` (id `sidebar-refined`), its own page in the settings
  navigation. In a build without that seat the options still apply (the sidebar reads them itself),
  there is just no form to change them.
- every save reloads this plugin's host half (plain field, no schema). That only affects the in-memory
  project/git caches, and the sidebar recovers within a few hundred milliseconds; the read-back after a
  save exists for exactly that reload.
- the brand uses a stylesheet rather than a seat: the rules hang on the class suffixes of the official
  `brandMark` / `brandName` / `railMark`, so if those are renamed the override stops working (and the
  official brand comes back rather than breaking). The override has to beat the official component's
  own styles, hence `!important`; this is the only place that must couple to the official DOM
  structure. Picking an image compresses it to 128px and writes it into the configuration as a `data:`
  URL — the configuration grows by tens of kilobytes, in exchange for the image following you across
  machines and backups and for no dependency on a local path existing.

## Data and privacy

The browser half has neither filesystem nor git access, so probing happens in the host half and is
published through one read-only route, `GET /dsh-sidebar-refined/state`: workspace titles, absolute
paths, project types and git state. The settings ride on the same route.

The route answers only when the request is both local and one of the following:

- the official connection service allows it (`connection.requestRejection` does not reject), or
- the request is same-origin from the page (`Sec-Fetch-Site: same-origin`, or an `Origin` matching this
  server).

Requests from other machines are rejected before either check. Every response is `no-store`, and
`/state` accepts `GET`/`HEAD` only. Project probes are cached for 15s and git probes for 20s, and only
one git probe per workspace is in flight at a time, so a sidebar full of rows cannot start a git storm.

Settings are written through `PUT`/`POST /dsh-sidebar-refined/settings`, which accepts the same
authorization, takes a JSON object only, and caps the body at 512KB (it has to hold an embedded logo
image); the actual write is done by the host through `configEditor.edit`, which owns file locking,
atomic writes and rollback on failure.

A custom local logo goes through `GET /dsh-sidebar-refined/brand-mark`: same authorization, read-only,
returns the content of that one configured path, never a directory listing, and never a path named by
the request.

## Files

- `index.js` — host half: workspace registry access, project-type probing, git probing, the `/state`,
  `/settings` and `/brand-mark` routes, settings merge and persistence.
- `client.js` — client half: the stylesheet, the settings store and page, brand and account-row
  overrides, per-workspace badge rules, per-session status rules, the hover card section, the session
  queue, the locale feed.
- `cordis.patch.yml` — inserts the plugin into the profile's plugin list.
- `locale/{en,zh}.json` — the plugin card's title, description, and the reference to this document.

## Notes for maintainers

- Official sidebar class names are CSS module hashes (`<hash>_<local>`); the stylesheet matches the
  stable local suffix (`[class*="sessionRow"]`), so a rebuild of the official UI does not break it
  unless the local name is renamed.
- The running indicator is keyed on `[data-row-key="session:<id>"] > [class*="slot"]:first-child`. The
  official row renders its status dot into that leading cell only while a session is not idle, so rules
  are generated only for sessions the snapshot reports as running/pending; if a future build always
  fills that cell, idle rows are still unaffected because they have no rules.
- The queue is one occupant of `sidebar.footer.action` (`order: 800`), the stylesheet is another
  (`order: 900`). The queue takes `wide` from the seat props and returns nothing in a narrow rail, so
  the footer can gain buttons later without changing the seat contract.
- The client half is loaded by the Module Loader as an ES module and cannot import a CSS module; the
  stylesheet is rendered as a React `<style>` element on a sidebar seat that is always mounted
  (`sidebar.footer.action`), so it disappears on unmount and needs no cleanup code. That seat is also
  the source of the generated badge and status rules: the component follows the route snapshot and the
  session status store, so one mounted element owns the base stylesheet and every per-row rule.
- The session row's tick uses `::before`, which the official drag indicator also uses. The selector
  excludes `[class*="dropBefore"]`, so dragging a session over another one still shows the official
  drop line instead of a tick.
- Settings are one store read in four places (the stylesheet seat, the queue, the hover card, the
  settings page). Every rule-generating function takes the settings object as an argument rather than
  reading the store itself, so a toggle costs one re-render and never a stylesheet diff: the whole
  `<style>` element is rebuilt from the new snapshot. A new switch = one entry in `SETTINGS_DEFAULTS` +
  one row on the settings page + one check at the point of use (the host's `SETTINGS_DEFAULTS` has to
  be kept in step).
- The settings page registers at `settings.section` with `id: 'sidebar-refined'`, sharing that id with
  `settings.section.icon`; `label` is a thunk re-read on every projection, so the navigation item
  follows a copy-language switch too. `plugins.item` is the wrong seat: it belongs to the official
  host-plane settings page.
- Settings are written into the profile's `cordis.patch.yml` (the `refined` field of the
  `sidebar-refined` row). The host does not give that row a Config schema, because
  `@deepseek-ai/schemastery` is not on this bundle's resolution chain; the cost is that saving reloads
  the row. Introducing a schema and marking the fields `.volatile()` later would update in place without
  a reload.
- Neither the brand nor the account position takes a seat: `sidebar.brand.mark`, `sidebar.brand.name`
  and `settings.launcher` are all single seats already occupied by the official components, and a third
  party registering there does not reliably take effect in the running build (measured: it does not).
  Both therefore go through the stylesheet — the brand via `[class*="brandMark"]` / `[class*="brandName"]`
  / `[class*="railMark"]`, the account row via the stable `button[data-signed-out]` attribute. Clearing
  the settings emits no rules, and the official look returns.
- A picked local image does not use the `/brand-mark` route: the picker compresses the file into an
  embedded 128px image written into the configuration, while the route exists for a typed path and
  serves only what the configuration names, with a known set of image extensions and a 4 MiB cap.
