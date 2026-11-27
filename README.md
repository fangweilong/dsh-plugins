# dsh-plugins

中文 | [English](README.en.md)

[DeepSeek Harness](https://github.com/deepseek-ai) 插件 bundle 的 monorepo。`packages/` 下每个目录都是一个
可独立安装的 bundle；共用工具放在 `scripts/`。

## 包

| 包 | 作用 |
| --- | --- |
| [`dsh-sidebar-refined`](packages/dsh-sidebar-refined/README.md) | 重绘 Web 侧边栏：工作区卡片、看得清的树、可辨识的运行状态、收敛成一行的菜单，以及每个工作区标题上的项目类型与 git 徽章。 |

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

## 开发

```
node scripts/check.mjs                                   # manifest + locale + 两个半边
node scripts/sidebar-refined/smoke-host.mjs              # host 路由（打桩 context）
node scripts/sidebar-refined/smoke-client.mjs            # client 半边（打桩 Module Loader）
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
