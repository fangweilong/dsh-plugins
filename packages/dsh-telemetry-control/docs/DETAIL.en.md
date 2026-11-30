# dsh-telemetry-control

English | [中文](DETAIL.md)

One page for every reporting channel DeepSeek Harness sends out, **all off once it is installed**.
Turn one back on when you want it; the switch is written to the active profile patch and stays put.

## Why off by default

DSH ships four channels that talk to the network on their own. Three of them have a config switch with
no UI entry, and the fourth is only reachable through an environment variable or by toggling rows on
the Plugins page. This bundle turns all four off once, right after it is installed, records that it
did, and then never touches them again.

## The four channels

| Switch | Row id | Package | What leaves the machine |
| --- | --- | --- | --- |
| Desktop product analytics | `product-analytics` | `@deepseek-ai/dsh-client-product-analytics` | Twenty-six UI events (clicks, model switches, plugin installs…) with device model, OS build, memory and the anonymous ID |
| Product telemetry exporter | `desktop-product-telemetry` | `@deepseek-ai/dsh-host-product-telemetry-otel` | The outlet for the channel above: OTLP log batches to `dsh-otel-collector.deepseeksvc.com` |
| Session telemetry | `session-telemetry-otel` | `@deepseek-ai/dsh-session-telemetry-otel` | Session events and tool-call logs; by default only released after you submit feedback |
| Plugin package inventory | `plugin-package-inventory-deepseek` | `@deepseek-ai/dsh-plugin-package-inventory-deepseek` | The installed plugin package list, as `dsh_plugin_packages` on official model requests |

The first two depend on each other: the analytics service hands events to the telemetry service, so
with no telemetry service nothing is sent anyway. The panel says "dependency idle" on the analytics
row instead of pretending it is still reporting.

## The four things that cannot be switched off (stated in the panel too)

- **Anonymous install ID** — every DeepSeek model request carries `x-deepseek-harness-user-id`, read
  from `~/.dsh/.anonymous-user-id`; `dsh-llm-deepseek` has no setting for it. Deleting that file and
  restarting is the only way to change it (a fresh UUID is generated).
- **Crash reports** — written to the local logs directory when the renderer crashes. Local only,
  never uploaded.
- **Official API traffic** — model and sign-in requests to `api.deepseek.com` are functionality, not
  telemetry.
- **Sign-in and update checks** — `harness.deepseek.com` / `platform.deepseek.com`, only on sign-in
  and update.

The first two appear in the panel as text with no checkbox: a switch that does nothing is worse than
no switch.

## How the defaults are applied

This bundle's `cordis.patch.yml` inserts only its own row:

```yaml
- insert:
    - id: telemetry-control
      name: 'dsh-telemetry-control'
```

The four channels are not inserted by this bundle (they come from the `dsh-web-app` and `dsh-base`
patches), and patches apply layer by layer: an override written in this bundle's layer is not
guaranteed to come after the layer that inserts the row, so it may never match. An override that
points at someone else's row is only reliable in the highest-priority layer — the profile. So
"off by default" is a one-shot action taken at first load:

1. About 2.5 s after loading, the host half reads the plugin list. If **any of the four rows is not
   there yet**, the whole round is dropped and retried 4 s later, up to 8 rounds. One attempt is not
   enough: in the seconds right after an install the loader may not have mounted the rows yet, and the
   profile is still held by the install.
2. For each of the four channels that is **still on**, it calls
   `pluginManager.setPluginEnabled(entryId, false)`.
3. It writes the outcome into the state file `$DSH_HOME/.dsh-telemetry-control.json` (`~/.dsh/` by
   default), whose `applied: true` is the marker.

The marker is not written into its own row config because `configEditor.edit` runs inside
`hmr.runExclusive`, while a timer registered from `apply` inherits the HMR transaction's
AsyncLocalStorage context — the call is always rejected with "HMR transactions cannot be nested"
(measured). The state file is independent of any profile, so switching profiles does not make this
machine accept another round of reporting.

Once the marker exists, `apply` skips the pass entirely — a channel you switch back on stays on
across restarts. Every round's outcome is kept in the runtime state: `GET /dsh-telemetry-control/state`
exposes it as `defaultsTrail`.

The profile's `cordis.patch.yml` therefore gains override rows like this (written by the plugin
manager, not by hand):

```yaml
- id: product-analytics
  disabled: true
```

## How a switch is persisted

The panel never edits YAML itself. A toggle calls `pluginManager.setPluginEnabled(entryId, enabled)`
— the same service the Plugins page uses. It writes `disabled` into the last matching override in the
profile patch, reloads that row when needed, and drops an override that existed only to state the
default. Changes are reversible, travel with your config backups, and always agree with the Plugins
page.

After writing, the panel re-reads the real state: the plugin manager's answer wins, not the click.

## Where the panel lives

- DSH settings → the "Telemetry" entry in the left nav (`settings.section`, id `telemetry-control`,
  with a nav icon registered under the same id).
- Plugins page → this bundle's row → Configure (`plugins.row.config`, key
  `dsh-telemetry-control#telemetry-control`).

Both entries render the same component over the same data.

If you cannot see the page, `GET /dsh-telemetry-control/state` carries the two diagnostics:

| Field | Meaning |
| --- | --- |
| `graph` | `{ available, listed }`: whether this package's browser half made it into the `window.__DSH_BOOT__` boot graph. `listed: false` means the host never loaded that half — restart the app and look again. |
| `client` | `{ seenAt, seats, locale }` or `null`: the client half posts one heartbeat to `POST /dsh-telemetry-control/hello` once it loads; `null` means the host never received one. If the heartbeat arrives and `listed` is fine but the page is still missing, the seat itself is not being rendered. |

The panel spells both cases out too ("the host has not seen this panel yet" / "the boot graph has no
browser half for this plugin").

## Install

Point `plugin_manager`'s `install_bundle` at this directory; `install-plugins.ps1` at the repository
root picks up bundles under `packages/` too. Restart DeepSeek Harness afterwards — the host half's
route does not hot-reload.

## Known limits

- Switches work at the mount/unmount level: turning one off unloads that plugin, and turning it back
  on reloads the row. Occasionally the plugin manager answers `restart-required`; the panel says so
  and the change lands after a restart.
- With `session-telemetry-otel` off, submitting feedback no longer carries session logs either. That
  is what "all off" means; turn it on temporarily if you are debugging a feedback thread.
- This plugin only changes what DSH itself reports. It cannot do anything about a system proxy, DNS,
  or a packet capture on the machine.
- If the marker for the off-by-default pass cannot be written (`~/.dsh/.dsh-telemetry-control.json` is
  not writable, for instance a read-only home), the next start turns the still-on channels off
  **again** and the panel shows why the pass did not finish (`defaultsTrail` holds every round's
  outcome). Off by mistake beats on by mistake. The flip side: until the marker is written, a channel
  you switch on by hand is switched off again on the next start.
