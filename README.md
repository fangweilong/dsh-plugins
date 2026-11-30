# dsh-plugins

中文 | [English](README.en.md)

[DeepSeek Harness](https://github.com/deepseek-ai) 插件 bundle 的 monorepo。`packages/` 下每个目录都是一个
可独立安装的 bundle；共用工具放在 `scripts/`。

## 包

| 包 | 作用 |
| --- | --- |
| [`dsh-sidebar-refined`](packages/dsh-sidebar-refined/README.md) | 重绘 Web 侧边栏：工作区卡片、看得清的树、可辨识的运行状态、收敛成一行的菜单，以及每个工作区标题上的项目类型与 git 徽章。 |
| [`dsh-telemetry-control`](packages/dsh-telemetry-control/README.md) | 一个页面管住 DSH 的四条上报通道（产品埋点、遥测导出器、会话遥测、插件包清单），装上去默认全关，逐条可开可关。 |

## 目录结构

```
packages/<bundle>/          一个插件 bundle：package.json、cordis.patch.yml、index.js、client.js、
                            icon.svg、locale/、docs/DETAIL.md
scripts/check.mjs           校验每个 bundle 的 manifest、locale 与两个半边
scripts/<bundle>/           各 bundle 的本地冒烟测试（不需要浏览器）
scripts/asar/               从已安装的 DSH app.asar 里读文件的工具
.scratch/                   调研产物与临时文件（git 忽略）
```

## 安装、更新、卸载

每个 bundle 从自己的目录安装，所以加一个插件不会碰到另一个：

```
plugin_manager  action=install_bundle  target=<packages/<bundle> 的绝对路径>
plugin_manager  action=list_bundles
```

安装会把该目录以 `link:` 依赖挂进当前 profile，所以改完下一步重载就生效；client 半边通常自己热重载，
host 半边改动需要重载插件（或重启应用）。卸载用 `action=remove_bundle` 加包名。

### 一键安装（脚本）

`install-plugins.ps1` 把上面这套流程收成一条命令：市场插件 `dshmarket`、本仓库 `packages/` 下的每个
bundle（自动发现，不写死名字），再加 `plugins.txt` 里你列的插件，一次装完。

```
plugins.txt                  # 一行一个插件：npm 名、name@版本、github:owner/repo、
                             # 绝对本地目录、tgz 地址；# 开头是注释
.\install-plugins.cmd        # 双击就行；等价于 pwsh -File .\install-plugins.ps1
```

开关：`-DryRun` 只打印将要执行的命令、不动任何东西；`-Force` 把已装的重新 add（升级或重新链接）；
`-SkipMarket` / `-SkipRepo` 跳过分组；`-Profile web` 换 profile；`-Dsh <路径>` 指定 dsh 启动器。

每一项跑的都是 `dsh plugin --profile <profile> add <spec>`——插件管理器自己那条路：pnpm 装进 profile，
DSH 随后把声明了 `dsh.bundle.patch` 的包并进 `dsh.profile.bundles`。已装的默认跳过，所以重复运行是安全的，
也不会顺手把 `dshmarket` 更到别的版本。装完重启 DeepSeek Harness 生效（host 半边不热重载），
逐项结果和日志在 `.scratch/install-plugins-<时间戳>.log`。

## 开发

```
node scripts/check.mjs                                   # manifest + locale + 两个半边
node scripts/sidebar-refined/smoke-host.mjs              # host 路由（打桩 context）
node scripts/sidebar-refined/smoke-client.mjs            # client 半边（打桩 Module Loader）
node scripts/telemetry-control/smoke-host.mjs            # 遥测开关：默认全关、路由读写与鉴权
node scripts/telemetry-control/smoke-client.mjs          # 遥测面板：槽位、文案、拨开关
```

`pnpm-workspace.yaml` 在这里是为了将来第二个 bundle 要共用代码时能互相 link；安装路径不依赖
`pnpm install`。

## 新增一个 bundle

1. 照抄现有包的形状：`package.json`（`name` = 目录名、`type: module`、`dsh.bundle.patch`、
   `dsh.client`、`exports`、`files`）、`cordis.patch.yml`、`index.js`、`client.js`、`icon.svg`、
   `locale/en.json`、`locale/zh.json`、`docs/DETAIL.md`。
2. client 半边保持零依赖：`window.__ModuleLoader__.load(...)`，React 走 `require('react')`，样式走
   React 渲染的 `<style>` 元素。
3. 从它自己的目录用 `plugin_manager install_bundle` 装上。
4. 在上面的表里加一行，并补一个 `scripts/<bundle>/` 冒烟测试。

本仓库代码遵循的约定写在 [AGENTS.md](AGENTS.md) 里。

## 许可证

[MIT](LICENSE)
