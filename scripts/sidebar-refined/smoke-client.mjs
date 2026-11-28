/**
* client 半边的本地冒烟测试。这里没有浏览器，所以按 Module Loader 的方式驱动这个模块：截获
* factory(require)，用打桩的 slots/locale 调 apply(ctx)，再把注册的组件解析成一棵小元素树看结果。
* 它能证明组件的逻辑与数据链路，证明不了长什么样。
*/

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { captured = definition },
  },
}

const listeners = new Set()
globalThis.document = {
  visibilityState: 'visible',
  addEventListener: (type, listener) => { if (type === 'visibilitychange') listeners.add(listener) },
  removeEventListener: (type, listener) => { if (type === 'visibilitychange') listeners.delete(listener) },
}

const payloads = {
  ok: {
    generatedAt: '2026-01-01T00:00:00.000Z',
    workspaces: {
      w1: {
        id: 'w1',
        title: 'Demo Repo',
        path: 'C:/demo/repo',
        kinds: ['rust', 'frontend'],
        primary: 'rust',
        missing: false,
        git: { branch: 'main', detached: false, ahead: 1, behind: 2, dirty: 3, root: 'C:/demo/repo' },
      },
      w2: {
        id: 'w2',
        title: 'Clean',
        path: 'C:/demo/clean',
        kinds: ['java'],
        primary: 'java',
        missing: false,
        git: null,
      },
    },
    sessions: { s1: 'w1', s2: 'w2' },
  },
  failing: null,
}

let mode = 'ok'
globalThis.fetch = async () => {
  if (mode === 'failing') return { ok: false, json: async () => ({}) }
  return { ok: true, json: async () => payloads.ok }
}

const shim = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false) }
  },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useEffect() {},
  useSyncExternalStore(subscribe, getSnapshot) {
    subscribe(() => {})
    return getSnapshot()
  },
}

await import('../../packages/dsh-sidebar-refined/client.js')
if (!captured) throw new Error('client.js did not call window.__ModuleLoader__.load')
console.log('module id:', captured.id)

const registered = []
const dicts = []
let boundNamespace = null
const localeStub = {
  register(namespace, dictionary) { dicts.push(namespace); return () => {} },
  bind(namespace) { boundNamespace = namespace; return (key, params) => (params ? key + JSON.stringify(params) : key) },
}
const module = captured.factory((name) => {
  if (name === 'react') return shim
  throw new Error('unexpected require: ' + name)
})

/** HostObservable 形状的 store：有 subscribe/getSnapshot，但从不通知。 */
function store(value) {
  return { subscribe: () => () => {}, getSnapshot: () => value }
}

// 队列要读的那两个快照：会话状态与标题表。四类都要覆盖——运行中、待审批、跑完未读、
// 空闲（不列），外加一个子代理会话（不列，树里已经挂在父对话下面）。
const statusSnapshot = new Map([
  ['s1', { running: true }],
  ['s2', { running: false, pendingInteraction: { kind: 'approval' }, completionUnread: false }],
  ['s3', { running: false, completionUnread: true }],
  ['s4', { running: false, completionUnread: false }],
  ['s5', { running: true }],
])
const listSnapshot = {
  byId: {
    s1: { title: 'Demo Repo', cwd: 'C:/demo/repo', updatedAt: 300 },
    s2: { title: 'Clean', cwd: 'C:/demo/clean', updatedAt: 200 },
    s3: { title: 'Finished Repo', cwd: 'C:/demo/done', updatedAt: 100 },
    s4: { title: 'Idle Repo', cwd: 'C:/demo/idle', updatedAt: 50 },
    s5: { title: 'Subagent Repo', cwd: 'C:/demo/sub', origin: 'subagent', updatedAt: 400 },
  },
}
const opened = []
const effectStub = (factory) => {
  const dispose = typeof factory === 'function' ? factory() : null
  return typeof dispose === 'function' ? dispose : () => {}
}
const slotsStub = (sink) => ({
  inject: (key, callback) => callback(),
  register: (definition, Component) => { sink.push({ definition, Component }); return () => {} },
})

module.apply({
  get: (name) => (name === 'locale' ? localeStub : undefined),
  effect: effectStub,
  uiSession: { sessionStatus: store(statusSnapshot) },
  sessions: { list: store(listSnapshot) },
  uiWorkspace: { openSession: (id) => opened.push(id) },
  slots: slotsStub(registered),
})
console.log('locale ns:', boundNamespace, 'dicts:', dicts.join(','))
console.log('seats:', registered.map((entry) => `${entry.definition.name}#${entry.definition.id}@${entry.definition.order}`).join(' | '))

/** 像渲染器那样把元素树穿过函数组件解析到底。 */
function render(node) {
  if (node === null || node === undefined || node === false) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(render).filter((child) => child !== null)
  if (typeof node.type === 'function') return render(node.type(node.props))
  return { tag: node.type, props: node.props, children: node.children.map(render).filter((child) => child !== null) }
}

/** 渲染后的树里的全部文本。 */
function textOf(tree) {
  if (tree === null) return ''
  if (typeof tree === 'string') return tree
  if (Array.isArray(tree)) return tree.map(textOf).join(' ')
  return textOf(tree.children ?? [])
}

/** 找到第一个带某个 class 名的节点。 */
function byClass(tree, className) {
  if (!tree || typeof tree === 'string' || Array.isArray(tree)) {
    if (Array.isArray(tree)) {
      for (const child of tree) {
        const hit = byClass(child, className)
        if (hit) return hit
      }
    }
    return null
  }
  const value = tree.props?.className
  const classes = typeof value === 'string' ? value.split(' ') : []
  if (classes.includes(className)) return tree
  for (const child of tree.children ?? []) {
    const hit = byClass(child, className)
    if (hit) return hit
  }
  return null
}

/** 找到第一个满足条件的节点（后续兄弟节点也会被走），按出现顺序收集。 */
function findAll(tree, predicate) {
  const hits = []
  const walk = (node) => {
    if (!node || typeof node === 'string') return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (predicate(node)) hits.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(tree)
  return hits
}

/** 取某个座的组件；同一座上有多个座位时用 id 区分。 */
const seat = (name, id) => registered.find(
  (entry) => entry.definition.name === name && (id === undefined || entry.definition.id === id),
).Component
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 挂上座才开始轮询，所以首帧还没有数据——和真侧边栏一样。先热一下，等 fetch 落地，再看稳定态。
render(shim.createElement(seat('sidebar.footer.action'), {}))
await wait(30)

// 样式表里必须有那些限定作用域的规则。（`refined-breathe` 已随运行指示改版换成 `refined-spin`。）
const styleTree = render(shim.createElement(seat('sidebar.footer.action'), {}))
if (styleTree.tag !== 'style') throw new Error('style host did not render a <style>: ' + styleTree.tag)
const css = styleTree.children[0]
for (const required of ['[data-sidebar-list-area]', 'rowQuickActions', ':has(', 'refined-spin', '@media (prefers-reduced-motion: reduce)']) {
  if (!css.includes(required)) throw new Error('stylesheet is missing ' + required)
}
console.log('stylesheet bytes:', css.length)

// 按工作区生成的徽章规则：标题行上的类型片与 git 摘要。
const generated = css.split('\n').filter((line) => line.includes('[data-row-key='))
console.log('generated rules:', generated.length)
for (const line of generated) console.log('  ' + line)
const expected = [
  '[data-row-key="workspace:w1"]::before{content:"Rust";color:#d9785a',
  '[data-row-key="workspace:w1"]::after{content:"↳ main ±3 ↑1 ↓2"}',
  '[data-row-key="workspace:w2"]::before{content:"Java";color:#d0833a',
]
for (const fragment of expected) {
  if (!css.includes(fragment)) throw new Error('generated CSS is missing ' + fragment)
}
if (css.includes('[data-row-key="workspace:w2"]::after')) throw new Error('w2 has no git, so it must not get a git badge')

// 悬停卡片内容。
const hover = seat('sidebar.session.row.hover')
const hoverTree = render(shim.createElement(hover, { sessionId: 's1' }))
console.log('hover s1:', textOf(hoverTree).replace(/\s+/g, ' ').trim())
const unknown = render(shim.createElement(hover, { sessionId: 'nope' }))
console.log('hover unknown:', unknown)

// 会话队列：运行中、待审批、跑完未读三类都要列；空闲与子代理会话不列；审批排最前。
const dock = seat('sidebar.footer.action', 'refined-dock')
const dockTree = render(shim.createElement(dock, { wide: true }))
const dockRows = findAll(dockTree, (node) => node.props?.className === 'refined-dock-row')
console.log('dock rows:', dockRows.map((row) => row.props['data-state'] + ':' + textOf(row).replace(/\s+/g, ' ').trim()).join(' | '))
if (dockRows.length !== 3) throw new Error('dock should hold three rows, got ' + dockRows.length)
const states = dockRows.map((row) => row.props['data-state']).join(',')
if (states !== 'approval,running,done') throw new Error('dock order is wrong: ' + states)
const dockText = textOf(dockTree).replace(/\s+/g, ' ').trim()
for (const wanted of ['Clean', 'Demo Repo', 'Finished Repo']) {
  if (!dockText.includes(wanted)) throw new Error('dock is missing ' + wanted)
}
for (const unwanted of ['Idle Repo', 'Subagent Repo']) {
  if (dockText.includes(unwanted)) throw new Error('dock must not list ' + unwanted)
}
// 点一行就走宿主导航，插件自己不记账。
dockRows[0].props.onClick()
if (opened[0] !== 's2') throw new Error('dock row did not open its session: ' + JSON.stringify(opened))
console.log('dock opens:', opened.join(','))

// 收起状态只影响列表，不影响头顶那行。
if (render(shim.createElement(dock, { wide: false })) !== null) {
  throw new Error('dock must render nothing on a narrow sidebar')
}

// 失败路径：host 路由缺失时保留上一批徽章规则，而不是把它们丢掉。
mode = 'failing'
const failing = render(shim.createElement(seat('sidebar.footer.action'), {}))
const failingCss = failing.children[0]
console.log('rules while route fails:', failingCss.includes('[data-row-key="workspace:w1"]::after'))
console.log('visibility listeners after mount:', listeners.size)

// 降级路径：这一版没提供 uiSession/sessions 时，座照旧注册，apply 不抛错。
const degradedSeats = []
module.apply({ get: () => undefined, effect: effectStub, slots: slotsStub(degradedSeats) })
if (degradedSeats.length < 3) throw new Error('seats should still register without the services, got ' + degradedSeats.length)
console.log('seats without services:', degradedSeats.map((entry) => entry.definition.id).join(', '))

process.exit(0)


