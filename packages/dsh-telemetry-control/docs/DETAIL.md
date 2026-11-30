# dsh-telemetry-control / 遥测开关

中文 | [English](DETAIL.en.md)

把 DeepSeek Harness 会往外发的上报通道收进一个页面，并且**装上去就是全关**。要哪条再手动打开，
开关写进当前 profile 的配置补丁，随时能翻回来。

## 为什么默认关闭

DSH 出厂带着四条会主动出站的通道，其中三条有配置开关、但界面里没有入口，第四条只能靠环境变量或
插件页逐行关。本 bundle 装上去后会把这四条各关一次，然后把「已执行」记进自己的配置，之后不再插手。
具体机制见下节「默认状态怎么来的」。

## 管的四条通道

| 开关 | 行 id | 包 | 出站内容 |
| --- | --- | --- | --- |
| 桌面产品埋点 | `product-analytics` | `@deepseek-ai/dsh-client-product-analytics` | 26 类界面事件（按钮点击、模型切换、插件增删……），附带设备型号、系统版本、内存、匿名 ID |
| 产品遥测导出器 | `desktop-product-telemetry` | `@deepseek-ai/dsh-host-product-telemetry-otel` | 上面那条通道的出口：OTLP 日志批量发到 `dsh-otel-collector.deepseeksvc.com` |
| 会话遥测 | `session-telemetry-otel` | `@deepseek-ai/dsh-session-telemetry-otel` | 会话事件与工具调用日志；默认只在提交反馈后才放行 |
| 插件包清单 | `plugin-package-inventory-deepseek` | `@deepseek-ai/dsh-plugin-package-inventory-deepseek` | 已安装插件包清单，作为 `dsh_plugin_packages` 字段随官方模型请求发出 |

前两条有依赖关系：埋点服务把事件交给遥测服务，遥测服务不在时埋点自己也就发不出去。面板会在埋点
那一行标出「依赖未就绪」，免得你以为还开着。

## 关不掉的四处（面板里如实列出）

- **匿名安装 ID**：每次请求 DeepSeek 模型都带 `x-deepseek-harness-user-id` 头，值来自
  `~/.dsh/.anonymous-user-id`，`dsh-llm-deepseek` 里没有对应配置项。要换掉只能删掉那个文件后重启，
  下次会生成一个新的 UUID。
- **崩溃报告**：渲染进程崩溃时写进本地日志目录，只落盘、不上传，所以没有开关可拨。
- **官方接口请求本身**：`api.deepseek.com` 的模型与登录请求是功能，不是遥测。
- **账号登录与更新检查**：`harness.deepseek.com` / `platform.deepseek.com` 只在登录、更新时访问。

前两条面板里只做说明，不提供勾选框——给一个点了没用的开关比不提供更糟。

## 默认状态怎么来的

本 bundle 的 `cordis.patch.yml` 只插入它自己那一行：

```yaml
- insert:
    - id: telemetry-control
      name: 'dsh-telemetry-control'
```

那四条通道不是本 bundle 插入的（它们来自 `dsh-web-app` 与 `dsh-base` 的 patch），而 patch 是按层
应用的：如果在本 bundle 的层里写 `- id: product-analytics` + `disabled: true`，它未必排在插入该行的
层之后，可能根本匹配不到。指向别人的行只有落在最高优先的 profile 层才可靠——所以「默认全关」做成了
首次装载时的一次性动作：

1. 装载后约 2.5 秒，host 半边读一次插件清单；**四条行没挂齐就整轮作废**，隔 4 秒再来，最多 8 轮。
   只试一次不够：刚装完的那几秒 Loader 可能还没把行挂出来、profile 也正被安装流程占着。
2. 对四条通道里**当前还开着**的那些，逐条调用 `pluginManager.setPluginEnabled(entryId, false)`。
3. 把结果写进状态文件 `$DSH_HOME/.dsh-telemetry-control.json`（缺省 `~/.dsh/`），其中 `applied: true`
   是标记。

标记不写本行配置，是因为 `configEditor.edit` 内部走 `hmr.runExclusive`，而 `apply` 里注册的定时器
继承了 HMR 事务的 AsyncLocalStorage 上下文，调用必被 "HMR transactions cannot be nested" 拒绝
（实测）。状态文件与 profile 无关：换 profile 不会让这台机器重新接受一轮上报。

标记写成之后，`apply` 看到它就直接跳过，**之后再也不会自动关任何东西**——你在面板里重新打开的通道，
重启多少次都还是开着。每轮尝试的结论记在运行时状态里，`GET /dsh-telemetry-control/state` 的
`defaultsTrail` 能看到卡在哪一步。

profile 的 `cordis.patch.yml` 里因此会多出这样几条覆盖行（由插件管理器写入，不是本插件手写的）：

```yaml
- id: product-analytics
  disabled: true
```

## 开关是怎么落盘的

面板不自己改 YAML。拨一下开关，host 半边调的是 `pluginManager.setPluginEnabled(entryId, enabled)`，
也就是「插件」页用的那个服务：它把 `disabled` 写进 profile 补丁里最后一条匹配的覆盖行，需要时重载
那一行；某条覆盖只为一个默认值而存在时会被自动清理。好处是改动可逆、随配置一起备份与迁移、并且和
插件页永远显示同一份状态。

写完面板会回读一次真实状态——按插件管理器说的算，不按点击结果算。

## 面板在哪

- DSH 设置 → 左侧导航「遥测」（`settings.section`，id `telemetry-control`，带同 id 的导航图标）。
- 插件页 → 本 bundle 那一行 → Configure（`plugins.row.config`，key `dsh-telemetry-control#telemetry-control`）。

两个入口是同一块组件、同一个数据源。

看不见这一页时，`GET /dsh-telemetry-control/state` 里有两条现成的判据：

| 字段 | 含义 |
| --- | --- |
| `graph` | `{ available, listed }`：本包的浏览器半边有没有被排进 `window.__DSH_BOOT__` 启动图。`listed: false` 说明宿主根本没加载这一半，重启应用后再看。 |
| `client` | `{ seenAt, seats, locale }` 或 `null`：client 半边加载后会用 `POST /dsh-telemetry-control/hello` 报一次心跳，`null` 表示宿主从未收到过。心跳到了 `listed` 也正常却仍看不到，就是座本身没渲染。 |

面板自己也会把这两种情况显示出来（「宿主还没收到这个面板的心跳」/「启动图里没有本插件的浏览器半边」）。

## 安装

用 `plugin_manager` 的 `install_bundle` 指向本目录；仓库根的 `install-plugins.ps1` 也会自动发现
`packages/` 下的本 bundle。装上后重启 DeepSeek Harness（host 半边的路由不热重载）。

## 已知限制

- 开关是「装载/不装载」粒度的：关掉某行会卸载该插件，重开需要重载那一行。少数情况下插件管理器会
  回 `restart-required`，面板会照实提示，重启后生效。
- `session-telemetry-otel` 关掉之后，提交反馈时也不再附带会话日志——这正是「全关」的意思，但如果你
  依赖反馈通道排查问题，记得临时打开。
- 本插件只改 DSH 自己的上报，管不到系统代理、DNS 或外部抓包工具看到的东西。
- 如果「默认全关」那一步的标记没能写进状态文件（`~/.dsh/.dsh-telemetry-control.json` 写不进去，
  例如目录只读），下次启动会**再关一次**，面板上会显示未完成的原因（`defaultsTrail` 里是逐轮结论）。
  宁可重复关，也不悄悄放过。反过来说，在标记写成之前你手动打开的通道，下次启动会被再关一次。
