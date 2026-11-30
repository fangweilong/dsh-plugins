# dsh-telemetry-control

English | [中文](README.md)

One page for every reporting channel DSH sends out — **off by default once installed**.

- Four switches, one per channel: desktop product analytics, the product telemetry exporter,
  session telemetry, and the plugin package inventory.
- One button turns everything off; each channel can be turned back on at any time.
- The two things that cannot be switched off (the anonymous install ID request header and local
  crash reports) are stated plainly instead of being given a dead switch.
- Toggles go through the plugin manager into the active profile patch: reversible, backed up with
  the rest of your config, and identical to what the Plugins page shows.

Install with `plugin_manager`'s `install_bundle` pointed at this directory, then restart DeepSeek
Harness (the host half's route does not hot-reload).

Details — what each channel sends, how the defaults are applied, known limits — are in
[docs/DETAIL.en.md](docs/DETAIL.en.md).
