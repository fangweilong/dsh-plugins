# Sidebar Refined / 侧边栏精修

中文 | [English](DETAIL.en.md)

在不替换 DeepSeek Harness 自带侧边栏的前提下重绘它：官方工作区浏览器保留全部行为（分组/平铺、
工作区树、搜索、拖拽排序、悬停卡、归档、快捷键），本插件只改它画出来的样子，并加几处自己的
装饰。

## 改了什么（What changes）

### 1. 工作区读起来像卡片，层级读起来像层级

- 每个工作区是一张圆角卡片，带细边框和柔和阴影，因此两个工作区之间是真正的间隔，而不是几个
  零散像素。
- 工作区标题下方有一条淡淡的竖线（spine），到卡片底部渐隐，把会话区标成该工作区的子级。
- 工作区标题更大（12.5px、半粗）；会话标题更小（13px、颜色浅一档），比工作区标题再缩进 12px。
  于是层级同时体现在字重、颜色和缩进上，不再只靠缩进。
- 卡片化的同时仍画出树：折叠箭头常驻在工作区行上（官方实现只在悬停时出现），竖线锚定在箭头
  的轴线上，每个会话行从竖线到状态点之间有一小段横线（tick），所以会话读起来是上面工作区的
  子项。嵌套的工作区树整体按官方深度变量平移，子工作区卡片落在父级列内。
- 当前打开会话的标记画在该会话标题之前，而不是行的最左缘，因此它会跟着文字走，侧边栏变窄时
  仍然可读。

### 2. 正在运行的会话一眼能看出状态

官方状态指示器是一个 8px 的半圆 loader，看起来更像渲染残留而不是状态。插件默认在每条活跃会话
行上换成有明确形状的指示器（设置里可以保留官方点、隐藏该格，或去掉待办徽标，见 §7）：

- **正在运行**：主题色 10px 旋转环（每圈 0.9s）；
- **等人处理**：13px 实心徽标，审批是 `!`（琥珀）、计划复核是紫色的 `!`、提问是 `?`，缓慢脉动，
  在空闲行里一眼可见。

只重绘行首那一格，从不给整行上色。空闲会话保持官方单元格不变。所有动画在
`prefers-reduced-motion: reduce` 下停止，形状本身仍然区分状态。

与工作区徽章一样，这些指示器是**生成的 CSS**，不碰 DOM：client 半边为每个活跃会话生成

```css
[data-sidebar-list-area] [data-row-key="session:<id>"] > [class*="slot"]:first-child > * { opacity: 0 }
[data-sidebar-list-area] [data-row-key="session:<id>"] > [class*="slot"]:first-child::before { … }
```

即把该格里的官方点隐藏，再用这一格自己的伪元素画环或徽标。不往 React 的 DOM 上写任何属性，
React 重渲染这一格也不会把指示器冲掉。

### 3. 每行一个按钮，而不是四个

官方行悬停时会露出「…」触发器，旁边还有一条快捷操作带（置顶、归档，以及其它插件贡献的按钮）。
插件隐藏那条操作带，只留行自己的「…」菜单——里面已经有置顶/取消置顶、重命名、分叉、复制会话
id、归档/取消归档（`dsh-client-ui-workspace/src/client/session-actions/context-menus.tsx`）。
功能没有减少。

### 4. 工作区标题上的项目类型与 git 状态

git 状态属于工作区，所以画在工作区行上，右对齐到这一行自己的标题旁：一个浅色类型片
（`Rust`、`Java`、`Front`、`Node`、`Py`、`Go`、`.NET`、`PHP`、`Ruby`、`C++`）后接分支与图标
—— `↳` 分支名、`±n` 未提交改动、`↑n` 待推送、`↓n` 待拉取、`⚠` 工作区目录不存在。长分支名省略。
全部使用系统字体字形，不携带图标字体。

工作区行没有扩展座，所以徽章是**生成的 CSS**：client 半边为每个工作区生成一条以官方行属性为
键的规则，

```css
[data-sidebar-list-area] [data-row-key="workspace:<id>"]::before { content: "Rust"; … }
[data-sidebar-list-area] [data-row-key="workspace:<id>"]::after  { content: "↳ main ±3 ↑1 ↓2"; … }
```

把类型片和 git 摘要画进该行自己的伪元素，不创建也不移动任何 DOM 节点。行的标题列是 `flex:1`，
两个伪元素自然落在右缘；悬停时它们会左移，让开官方行露出的「…」触发器。

会话的悬停卡片仍显示工作区标题、完整路径、所有识别到的类型和完整 git 摘要。徽章的每一部分
（类型片、分支、改动数、推送/拉取箭头）在设置里各有开关（§7）。

类型在工作区根目录探测：`Cargo.toml`（Rust）；`pom.xml`、Gradle 文件、`mvnw`/`gradlew`、根目录
`*.java` 或 `src/main/java`（Java）；声明了前端框架（React/Vue/Svelte/Solid/Preact/Next/Nuxt/
Astro/Angular/Vite/webpack/Parcel）的 `package.json`（Front），否则普通 `package.json`（Node）；
`go.mod`、`pyproject.toml`/`requirements.txt`/`setup.py`/`Pipfile`、`composer.json`、
`Gemfile`/`Rakefile`、`CMakeLists.txt`/`meson.build`、`*.csproj`/`*.fsproj`/`*.sln` 对应其余类型。
一个工作区可以同时是多种类型（Tauri 应用就是 Rust 加 Front）。

git 状态来自在最近的、含 `.git` 的祖先目录（最多向上 12 层，monorepo 里的子包因此会解析到
monorepo）里执行 `git status --porcelain=v2 --branch`。git 不可用或超时时，仍从 `.git/HEAD`
读出分支，改动计数直接省略。

### 5. 工作区列表下方的会话队列

工作区列表到侧边栏底部（foot）为止，而底部唯一的扩展座（`sidebar.footer.action`）是一条用来放
按钮的 flex 行。队列在那里占满一整行，位于设置控件之上，读起来是一块独立的区域：

- 列出所有「正在跑」「等人处理」以及「你在别处时跑完」的会话，最急的在前——审批、计划复核、
  提问、普通运行、已完成；同一档内最近更新的在前。子代理会话不列：树里已经把它们挂在所属对话
  下面；
- 已完成的行是一件待办：点开就离开队列，因为打开会话会让它成为主视图，官方状态服务随即清掉
  它的「完成未读」标记。队列不做本地记账，因此不会与真实状态漂移；
- 每一行一次点击直达对话（`uiWorkspace.openSession`），右侧是状态词，工作区名在 tooltip 里；
  标题带计数并能折叠列表，折叠状态记在 `localStorage`；
- 所有会话都空闲时整块不渲染，侧边栏不为空面板付出代价；折叠成窄栏时也不渲染，那里没有放列表
  的空间。

数据源完全在客户端：`uiSession.sessionStatus` 快照（运行中、待交互、完成未读）与
`sessions.list` 按会话 id 连接，取标题与新鲜度。host 半边不参与，所以队列和官方行随同一批事件
一起更新。

文案默认中文，设置卡里可以切成跟随应用（`Copy language`）。两种语言的字典都随包发布，所以无论
哪种选择，每个标签都有词。默认固定中文，是因为两者可能不一致：宿主把界面判成英文时，队列的
状态词会在中文工作流里夹英文，而一个会在读者眼前换语言的块比不换更糟。

固定中文时仍然注册 locale 命名空间（让别的消费者能用），但它不是这些文案的来源。切成跟随
应用后，走的是一个小型 feed 而不是 apply 时的一次性绑定：locale 插件自己的 `apply` 要先 await
宿主桥才 `provide('locale')`，本 bundle 完全可能在服务还不存在时就 apply 完，而 client bundle
只 apply 一次。这个 feed

- 一旦 `ctx.get('locale')` 有答案就绑定并订阅（会等几秒，因为这个服务确实可能晚于首帧出现），
  之后每次语言变化都重渲染队列；
- 服务缺失期间按 `document.documentElement.lang`、再按 `navigator.language` 选本包自带字典兜底；
  服务返回的是原始 key（说明它没接受过这个命名空间）时同样兜底；
- 把队列限制在 `min(40vh, 300px)`、列表限制在 `min(168px, 30vh)`，再长的队列也不会把工作区树
  挤出侧边栏。

### 6. 品牌可以换成自己的（Logo 与名称）

侧边栏顶部的鱼标与「DeepSeek」是官方 `sidebar.brand.mark` / `sidebar.brand.name` 两个单座
（single seat）渲染的。第三方注册这两个座并不总能在运行版本里盖掉官方占位者，所以这里改用
**样式表覆盖**：官方元素照常渲染，插件把 mark 的图形藏起来、用背景图显示自定义图片，把 name
的文字清空后用 `::after` 写入自定义名称。清空设置就不出任何规则，官方品牌原样可见——展开行与
折叠栏的窄图标用的是同一套规则。

- **Logo 图片**：点「选择图片…」直接选本地图片（浏览器读文件，压成 128px 的 WebP `data:` 地址存进
  配置，超出体积预算就依次降到 96px / 64px）；也可以手填 `https://` 地址、`data:image/...`，或本地绝对路径（`D:\Logos\studio.png`，
  也认 `~/Pictures/logo.png`）。留空或点「清除」使用官方鱼标。Logo 位只有 24 px 见方，设置行会
  提示「建议 128 × 128 px 的正方形」——更大或非正方形的图会被等比缩进这个格子里。
- **名称**：填了就替换「DeepSeek」，留空使用官方名称；过长时按品牌行的宽度省略。

覆盖规则会先把官方图形藏干净：mark 里的所有后代用 `opacity: 0 !important` 关掉（图形继续占着
24 px 的格子，背景图正好画在上面），name 里的所有后代用 `display: none !important` 直接拿掉——这里
不能用 `visibility`，它虽然看不见但会留着原文字的宽度，自定义名称就被挤到后面，看起来像"追加"。
名称再用容器的 `::after` 写回自定义文字和字号。若配置的图片加载不出来，设置行会提示「这张图片加
载不出来」，同时撤掉 Logo 规则、让官方鱼标回来，不会留一块空白。

手填的本地路径由 host 半边的 `GET /dsh-sidebar-refined/brand-mark` 按字节回传：请求方不能指定
路径，只能拿到设置里写下的那一个文件（扩展名必须在 png/jpg/jpeg/webp/gif/svg/ico/avif 之内，
体积上限 4 MiB），响应 `no-store`。线上地址与 `data:` 地址不经过 host。选图得到的是内嵌图片，
不依赖这条路由，也不受路径拼写影响。

设置页那一行自带缩略图预览，改完立刻能确认选到的是哪张图；侧边栏本身也在同一次提交里重绘。
图片地址失效（路径写错、文件被删）时该格回落到官方鱼标，而不是留一个破图标。

## 7. 每一项装饰都是设置（Every decoration is a setting）

设置 → 侧边栏（精修）是插件在设置里单独的一页，把过去写死的选择集中起来：

| 分组 | 选项 | 取值 |
| --- | --- | --- |
| 品牌 | Logo 图片 | 「选择图片…」选本地文件（压成 128px WebP 内嵌图）/ https 地址 / 本地路径；留空用官方鱼标 |
| 品牌 | 名称 | 任意文字；留空用官方名称 |
| 外观 | 工作区样式 | `卡片`（默认）或 `平铺列表`（官方样式） |
| 外观 | 层级连线 | 竖线与伸向会话行的短线 |
| 外观 | 悬停卡片 | 悬停会话行时弹出的项目/git 卡片 |
| 外观 | 账号行简化 | 登录后的头像与昵称收成一个 `⋯`；关闭后保留官方账号行 |
| 外观 | 文案语言 | `固定中文`（默认）或 `跟随应用` |
| 启动 | 跳过欢迎层 | 插件加载时把桌面引导（`ui-settings-account`）标成已完成；关闭则不替你跳过 |
| 启动 | 启动时最大化窗口 | 桌面端启动后把主窗口最大化（等同标题栏上的最大化按钮，不是全屏）；Web 端没有窗口可操作 |
| 运行状态 | 运行指示 | `转环`（默认）、`官方状态点`、`隐藏` |
| 运行状态 | 待审批/待回答徽标 | 实心 `!`/`?` 徽标；关闭后保留官方警告点 |
| 工作区徽章 | 项目类型 | 类型片 |
| 工作区徽章 | 分支 | `↳ <branch>` |
| 工作区徽章 | 改动数 | `±n` |
| 工作区徽章 | 推送 / 拉取 | `↑n` / `↓n` |
| 会话队列 | 显示会话队列 | 设置控件上方那一块 |
| 会话队列 | 已完成会话保留到打开为止 | 完成未读的会话是否继续列出 |

改动立刻重绘设置页背后的侧边栏：样式表座与队列读同一个设置 store，生成的规则按它的快照重建，
不需要刷新。设置本身写入当前 profile 的 DSH 配置文件（`cordis.patch.yml` 中 `sidebar-refined`
行的 `refined` 字段），因此随配置备份与同步一起走；写入走 `configEditor.edit`，不直接改文件。
代价是保存一次会重载一次本插件的 host 半边（没有 schema 的普通字段都会如此），所以保存请求的
响应可能被断开——client 会用 `/state` 回读判定是否真的写进去了，确认失败才回滚。

读入时校验：未知键丢弃，取值越出选项集合就回落到该项默认值，旧的或手改的值不会弄坏页面。旧版本
存在 `localStorage`（键 `dsh-sidebar-refined.settings.v1`）里的设置，会在第一次读到空配置时
一次性迁移上来，然后删掉旧键。

保存路由属于 host 半边，因此**升级到带配置落盘的版本后要重载一次插件**（或重启应用）：client 半边
从链接目录热重载，host 半边不会。设置页会发现 `/state` 里没有 `settings` 字段并直接写明「需要重载
插件」，而不是把一次 `HTTP 404` 丢给用户。

### 账号行只留一个「…」

官方账号按钮登录后显示头像与昵称，占掉 footer 一大块。设置里打开「账号行简化」后，头像与昵称被藏
起来，按钮上用 `::after` 画一个 `⋯`，与未登录时的样子一致——只是不再暴露"谁在用"。按钮、展开的菜单、
未读提示都不动。

```css
button[data-signed-out] [class*="avatar"] { display: none; }
button[data-signed-out] [class*="label"] { display: none; }
button[data-signed-out='false']::after { content: '⋯'; font-size: 14px; line-height: 20px; }
```

### 启动时不再被欢迎层拦住

桌面版把首次引导的进度存在设置文档的 `ui-settings-account` 段（`step` 走到 `done` 才算完成）。
「跳过欢迎层」打开时，host 半边在插件加载后读一次这段（`ctx.get('settings').describe()`，
Loader 还没加载完就等几百毫秒再试），发现 `step` 不是 `done` 就补成 `done` / `completion: skipped`。

写的是 DSH 设置文档，不是本插件的行配置；关掉这个开关只是不再替用户跳过，不会把已有状态改回去。
注意这条只认 `ui-settings-account` 这一层：如果挡住窗口的是别的东西（比如模型凭据弹窗），它管不到。

`settings.launcher` 也是 single 座（官方 `AccountMenu` 已占用），所以这里同样用样式表覆盖，锚点选
按钮上稳定的 `data-signed-out` / `data-collapsed` 属性，不依赖 hash 类名。

### 启动时把窗口最大化

桌面壳没有窗口状态的配置，也没有给渲染进程的窗口控制通道：`createWindow` 里尺寸是硬编码的
1280 × 820（`lib/main.js`），`DESKTOP_IPC` 里只有"全屏状态变化"的广播，没有任何"设为最大化"
的入口——所以每次启动都是一个小窗口，用户得自己点一下最大化。

「启动时最大化窗口」打开时（默认开），host 半边在插件加载后用 `ctx.get('subprocess')` 起一个
隐藏的 PowerShell：

1. 沿**自己的父进程链**往上找到壳进程（Host 是壳的子进程，中间可能夹着 subprocess 服务的包装
   进程）；万一壳不是 Host 的祖先（别的启动方式），再用窗口标题兜底——Electron 的主窗口标题里
   带产品名。两种条件都不满足的窗口一律不碰，所以同时开着的浏览器、编辑器不会被误伤；
2. 在这条链的进程里挑顶层窗口（类名 `Chrome_WidgetWin_1`），**并且必须是已经显示出来的窗口**：
   壳是 `show: false` 建窗、稍后才 show 的，对着隐藏窗口下的最大化会被随后的 show 顶掉，所以
   脚本跳过 `IsOffscreen` 的窗口；
3. 用 UI Automation 的 `WindowPattern.SetWindowVisualState(Maximized)` 把它最大化——与点标题栏
   上的最大化按钮是同一套接口，**不是全屏**（窗口模式不变，标题栏、控制按钮与任务栏都还在）；
4. 20 秒内每 400 毫秒看一遍，最多动手 3 次：窗口还没出现就等着，出现后还不是最大化就再试一次
   （覆盖被 show 顶掉的情况），一旦看到 `Maximized` 立刻收工——之后用户手动还原不会被反复顶回。

用 UIA 而不是 `Add-Type -TypeDefinition` 内联 P/Invoke，是因为后者会去拉 `csc.exe` 编 C#，在
受限进程里会直接报 "A required privilege is not held by the client"；加载两个 GAC 程序集不需
编译器。这条只在 Windows 桌面端有效（Web 端没有窗口可操作），失败时只写一条日志、不影响侧边栏
的其它功能：拿不到窗口最多是"这次没最大化"。

辅助脚本把自己的每一步写进诊断日志 `~/.dsh/logs/dsh-sidebar-refined-maximize.log`（超过
64 KiB 时整份重写）：桌面壳不把 Host 的 stdout 落盘，没有这份记录就无法区分"辅助进程没起来"
"父进程链不对""被 UIPI 挡了"这三种情况。

保存设置会重载本插件的 host 半边，于是这段逻辑会再跑一次；此时窗口已经是最大化状态，脚本发现
`WindowVisualState` 已是 `Maximized` 就什么都不做。

## 已知取舍（Known trade-offs）

工作区行没有扩展座——工作区行的文件夹图标与标题之间没有插槽——所以徽章用生成的 CSS 而不是
组件。由此带来的后果值得知道：

- 规则依赖两个官方细节：行上的 `data-row-key="workspace:<id>"` 属性，以及该行未被使用的
  `::before`/`::after`。任一变化都会让徽章消失；其余不会坏，因为样式表只画伪元素。
- 类型和 git 状态都未知的工作区（可能就是一个两者都没有的文件夹）完全不生成规则，因此它那一行
  保持干净，而不是显示一个空的类型片。
- 工作区行把文件夹图标格让给了折叠箭头，后者现在常驻。文件夹图标仍通过同一个类标记当前工作区，
  所以「我在哪个工作区」的信号转移到行底色与卡片边框上。
- 队列占的是 footer，而不是列表内部，因为官方侧边栏在工作区列表与 footer 之间没有座。它靠
  `:has()` 和 `order: -1` 占满一整行；如果侧边栏的 footer 不再是可换行的 flex 行，队列仍然能用，
  但会和设置按钮挤在同一行，而不是站在它上面。
- 队列与运行指示读两个服务：`uiSession.sessionStatus` 与 `sessions.list`。某一版没有提供其中之
  一时，座照旧注册、侧边栏其余部分照常工作，只是队列与运行指示画不出来——而不是整个应用失败。
- 状态指示器用 `opacity: 0` 隐藏官方点。将来的版本如果为活跃会话往这一格里画别的东西，也会被
  一起隐藏。
- 队列文案默认中文（设置卡里的「文案语言」与其它选项一样存进 profile）；周围官方界面跟随应用
  语言，所以应用是英文时会看到一个中文块，直到改掉这个选项。
- 已完成的行只在该会话「完成未读」期间存在。已经是主视图时跑完的会话不会进队列，插件加载前
  就已读掉的也不列；队列呈现的是等你的活，不是历史。
- 设置卡注册在 `settings.section`（id `sidebar-refined`），是设置左侧导航里单独的一页。构建里
  没有这个座时，选项仍然生效（侧边栏自己会读），只是没有表单可以改。
- 每次保存设置都会重载一次本插件的 host 半边（普通字段，无 schema）。这只影响项目探测/git 的
  内存缓存，侧边栏在几百毫秒内就恢复；保存后的回读正是为这次重载准备的。
- 品牌改用样式表而不是占座：规则挂在官方 `brandMark` / `brandName` / `railMark` 的类名后缀上，
  所以官方若改名，覆盖会失效（那时又回到官方品牌，而不是坏掉）。覆盖要压过官方组件自己的样式，
  因此用了 `!important`；这也是唯一必须与官方 DOM 结构耦合的地方。选图会把图片压到 128px 再以
  `data:` 地址写进配置——配置因此多出几十 KB，但换来「换机器/备份后图片跟着走」，也不再依赖
  本地路径是否存在。

## 数据与隐私（Data and privacy）

浏览器半边没有文件系统与 git 权限，所以探测在 host 半边完成，通过一条只读路由
`GET /dsh-sidebar-refined/state` 发布工作区标题、绝对路径、项目类型与 git 状态；设置也搭这条
路由返回。

路由只在请求同时满足「本机」与下列之一时放行：

- 官方 connection 服务放行（`connection.requestRejection` 不拒绝），或
- 页面发起的同源请求（`Sec-Fetch-Site: same-origin`，或 `Origin` 与本服务器一致）。

其它机器的请求在两种检查之前就被拒绝。响应一律 `no-store`，`/state` 只接受 `GET`/`HEAD`。
项目探测结果缓存 15s、git 结果缓存 20s，每个工作区同时只有一个 git 探测在飞，因此满屏行的
侧边栏不会引发 git 风暴。

设置写入是 `PUT`/`POST /dsh-sidebar-refined/settings`，接受同样的鉴权、只收 JSON 对象、体积上限
512KB（要容得下内嵌的 Logo 图片）；真正落盘由 host 通过 `configEditor.edit` 完成（文件锁、原子写、失败回滚都由它负责）。

自定义 Logo 的本地图片走 `GET /dsh-sidebar-refined/brand-mark`：鉴权相同，只读，只回传配置里那一个
路径的内容，不做目录列举，也不接受请求参数指定路径。

## 文件（Files）

- `index.js` — host 半边：工作区注册表访问、项目类型探测、git 探测、`/state`、`/settings` 与
  `/brand-mark` 路由、设置合并与落盘。
- `client.js` — client 半边：样式表、设置 store 与设置页、品牌与账号行的覆盖规则、按工作区生成徽章
  规则、按会话生成状态规则、悬停卡片区块、会话队列、locale feed。
- `cordis.patch.yml` — 把插件插入 profile 的插件列表。
- `locale/{en,zh}.json` — 插件卡片的标题、描述与本文件的引用。

## 维护者备注（Notes for maintainers）

- 官方侧边栏类名是 CSS module 哈希（`<hash>_<local>`）；样式表匹配稳定的本地后缀
  （`[class*="sessionRow"]`），所以官方 UI 重建不会破坏它，除非本地类名被改。
- 运行指示器以 `[data-row-key="session:<id>"] > [class*="slot"]:first-child` 为键。官方行只在该
  会话非空闲时把状态点渲染进这个前置单元格，所以只为快照里 running/pending 的会话生成规则；
  将来的版本若总是填这一格，空闲行仍然不受影响，因为它们没有规则。
- 队列是 `sidebar.footer.action` 的占用者（`order: 800`），样式表是另一个（`order: 900`）。队列
  从座 props 取 `wide`，窄栏时返回空，因此 footer 将来加按钮不需要改座契约。
- client 半边由 Module Loader 作为 ES module 加载，不能 import CSS module；样式表渲染成一个常驻
  侧边栏座（`sidebar.footer.action`）上的 React `<style>` 元素，卸载即消失，不需要清理代码。
  这个座也是生成的徽章与状态规则的来源：组件跟随路由快照与会话状态 store，所以一个挂载元素
  拥有基础样式表与全部按行规则。
- 会话行的短线用 `::before`，而官方拖拽指示器也用这个伪元素。选择器排除了
  `[class*="dropBefore"]`，所以把会话拖到另一个会话上时仍显示官方的落点线，而不是短线。
- 设置是一个 store、四处读（样式表座、队列、悬停卡、设置页）。每个规则生成函数都把 settings
  对象作为参数，而不是自己去读存储，所以一次切换只花一次重渲染、永远不需要 diff 样式表：整个
  `<style>` 元素按新快照重建。新增一个开关 = `SETTINGS_DEFAULTS` 一项 + 设置页一行 + 使用处的
  一个判断（host 的 `SETTINGS_DEFAULTS` 也要同步）。
- 设置页注册在 `settings.section`，`id: 'sidebar-refined'`，与 `settings.section.icon` 共用这个
  id；`label` 是 thunk，每次投影重读，所以切换文案语言后导航项也会跟着变。`plugins.item` 是错的
  座：那是官方 host 平面设置页专用的。
- 设置写进 profile 的 `cordis.patch.yml`（`sidebar-refined` 行的 `refined` 字段）。host 不给该行
  加 Config schema，因为 `@deepseek-ai/schemastery` 不在本 bundle 的解析链上；代价是保存会重载
  该行。将来若引入 schema 并把字段标成 `.volatile()`，就能原地更新而不重载。
- 品牌与账号位都没有占座：`sidebar.brand.mark`、`sidebar.brand.name`、`settings.launcher` 都是
  single 座，官方组件先占位，第三方注册在运行版本里不一定生效（实测无效）。两者因此都走样式表：
  品牌按 `[class*="brandMark"]` / `[class*="brandName"]` / `[class*="railMark"]`，账号按按钮上稳定的
  `button[data-signed-out]` 属性。清空设置即不出规则，官方原样可见。
- 选了本地图片时走 `/brand-mark` 路由，路径只来自配置（不带查询之外的用户输入），host 只认图片
  扩展名并限制 4 MiB；选图按钮则是把文件压成 128px 内嵌图写进配置，不经过这条路由。
