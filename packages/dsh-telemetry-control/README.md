# dsh-telemetry-control / 遥测开关

中文 | [English](README.en.md)

一个页面管住 DSH 往外发的所有上报通道，**装上去默认全关**。

- 四条通道逐条可拨：桌面产品埋点、产品遥测导出器、会话遥测、插件包清单。
- 一条命令全关；关掉的立刻停发，打开也随时可以。
- 关不掉的两处（匿名安装 ID 请求头、本地崩溃报告）在面板里如实说明，不放假开关。
- 开关走插件管理器写 profile 配置补丁，可逆、可备份、与「插件」页状态一致。

安装：用 `plugin_manager` 的 `install_bundle` 指向本目录，然后重启 DeepSeek Harness（host 半边的
路由不热重载）。

细节（每条通道发什么、默认值怎么落的、已知限制）：见 [docs/DETAIL.md](docs/DETAIL.md)。
