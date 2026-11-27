# AGENTS.md — 在本仓库里干活

中文 | [English](AGENTS.en.md)

给编辑本仓库的 agent 看的说明。`~/.dsh/AGENTS.md` 里的全局规则依然生效，这里只补 DSH 插件 bundle
特有的部分。

## 目录与归属

- `packages/<bundle>/` 是完整自足的 bundle。一个 bundle 不从别的目录 import，除非它被声明成
  workspace 依赖——因为每个都是单独安装的（`plugin_manager install_bundle target=<dir>`）。
- `scripts/` 只放仓库工具。`packages/` 之外的东西都不会被投递到 DSH。
- `.scratch/` 已被 git 忽略；asar dump、截图、一次性探针都放这里，永远不要放进 `packages/`。

## Bundle 契约（写错时会静默失效的部分）

- `package.json`：`name` 必须等于目录名（client 半边把它传给 `window.__ModuleLoader__.load({ id })`，
  Module Loader 以它做键）；保持 `type: "module"`，`exports` 里有 `.` 与 `./client`，
  `dsh.bundle.patch`、`dsh.client.platform: "web"` 到位，`files` 覆盖每一个运行时文件。
- `cordis.patch.yml` 只插一行：`- insert:` / `    - id: <短名>` / `      name: <包名>`。永远不要手改
  profile 自己的 `package.json` 或 `cordis.patch.yml`，要装就走 `plugin_manager`。
- Host 半边（`index.js`）：`export function apply(ctx)`，可选的 `export const inject`。所有注册都走
  `ctx.effect(...)`，这样它会随插件一起被销毁。
- Client 半边（`client.js`）：不用 JSX，不用打包器，不 import CSS module。React 从
  `require('react')` 来；CSS 是一个 React 渲染的 `<style>` 元素（卸载即消失）。
- 可见文案走 client 的 locale 服务（`register` 要包在 `try`/`catch` 里，因为热重载的再次 apply 会撞上
  "already registered"）。

## 已发布侧边栏暴露了什么（实测，不是猜的）

- 座：`sidebar.workspaces` 是 `@deepseek-ai/dsh-client-ui-workspace` 独占的单座；它的子座有
  `sidebar.workspaces.session.row.action`、`sidebar.session.row.leading`、
  `sidebar.workspaces.directoryFlow`、`sidebar.session.row.trailing`、`sidebar.session.row.hover`。
  **工作区标题行没有座**——要在那里放徽章只能用生成的 CSS。
- 跨版本稳定的行 DOM 标记：`[data-sidebar-list-area]`（滚动容器）、`[data-row-key="workspace:<id>"]`、
  `[data-row-key="session:<id>"]`、行上的 `aria-selected`、工作区行上的 `aria-expanded`。
- CSS module 类名编译成 `<hash>_<local>`；匹配稳定的本地后缀（`[class*="sessionRow"]`），永远别匹配
  hash。
- 运行状态没有自己的类名或属性：状态点只在会话不空闲时存在，所以从行上判断"正在跑的行"不可靠。改去
  修饰前导单元格（`> [class*="slot"]:first-child`），并且不要给整行上色。
- 主题 token：优先 `--dsw-alias-*`；**不要**假设 `--dsw-alias-brand-primary` 是颜色——深色主题可能把它
  定义成近白。侧边栏 bundle 自己钉死强调色就是这个原因。

## 验证要诚实

- 这里没法从 shell 驱动正在跑的 GUI：`http://127.0.0.1:8214` 对裸 HTTP 回 401，因为桌面壳会注入 token，
  而且没有 DOM/截图 provider。插件自己的 Web 路由可以自授权（loopback 加
  `connection.requestRejection`），因而能用 `Invoke-WebRequest` 测；页面本身不行。
- client 半边已加载的证据：`cordis_inspect_query` → client / `Slots` / `listSubTree` 能在对应座下看到
  该座 id。
- 这个沙箱里 `spawn` 带管道 stdio 会 `EPERM`；冒烟测试里打桩 `child_process`（或 Host 服务），别真去
  起子进程。
- Host 半边改动不会热重载：它注册的路由或服务要等插件（或应用）重载后才出现。client 半边会从
  `link:` 目录热重载。
- 没验证过的视觉改动不许声称验证过；说明你实际检查了什么。

## 风格

- 朴素 ESM，导出的函数写 JSDoc，除 Node 内置模块与 React 之外不加依赖。
- 每条 CSS 规则都限定在 `[data-sidebar-list-area]`（或另一个自有根）之下，本地类名带插件短名前缀。
- `docs/DETAIL.md` 与代码保持同步：插件详情页展示的就是它。
