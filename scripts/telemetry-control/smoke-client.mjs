/**
 * client 半边的本地冒烟测试。用最小的 React 与 Module Loader 桩把 `client.js` 装起来，把面板真正
 * 走一遍渲染：整页视图、摘要视图、依赖提示、不可管理行的禁用状态，以及点一次按钮是不是把写入交给
 * 了 store（store 的读写走打桩的 fetch）。
 */
const registrations = []
const fetches = []

globalThis.document = { documentElement: { lang: 'zh-CN' } }
globalThis.window = {
  // locale 服务缺失时的兜底定时器：这里不想让它真的跑，桩掉。
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
  __ModuleLoader__: {
    load(definition) {
      globalThis.window.__loaded = definition
    },
  },
}

/** 当前这一轮"host 回什么"的场景数据，由各段测试改写。 */
let hostState = {
  managementAvailable: true,
  problem: '',
  defaultsApplied: true,
  defaultsError: '',
  channels: [],
}

/** 打桩 fetch：GET 回场景状态，PUT 记下请求体并回写同一份状态，POST /hello 当作心跳成功。 */
globalThis.fetch = async (url, init = {}) => {
  fetches.push({ url: String(url), method: init.method ?? 'GET', body: init.body })
  if (init.method === 'PUT') {
    const requested = JSON.parse(init.body).channels
    for (const channel of hostState.channels) {
      if (typeof requested[channel.key] === 'boolean') channel.enabled = requested[channel.key]
    }
    const results = {}
    for (const key of Object.keys(requested)) results[key] = { ok: true, changed: true, application: 'applied' }
    return { ok: true, status: 200, json: async () => ({ results, state: hostState }) }
  }
  if (init.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true, state: hostState }) }
  return { ok: true, status: 200, json: async () => hostState }
}

/** 最小 React 桩：够走一遍渲染，不做 diff、effect 不跑。 */
const React = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children: children.flat() }
  },
  useState(initial) {
    return [typeof initial === 'function' ? initial() : initial, () => {}]
  },
  useEffect() {},
  useRef(value) {
    return { current: value }
  },
  useSyncExternalStore(subscribe, getSnapshot) {
    return getSnapshot()
  },
}

const require_ = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
}

await import('../../packages/dsh-telemetry-control/client.js')

const definition = globalThis.window.__loaded
if (!definition) {
  console.error('client.js did not call __ModuleLoader__.load')
  process.exit(1)
}

const module_ = definition.factory(require_)

const ctx = {
  effect: (fn) => {
    fn()
    return () => {}
  },
  get: () => undefined,
  slots: {
    inject: (name, register) => register(),
    register: (options, component) => {
      registrations.push({ options, component })
      return () => {}
    },
  },
}

module_.apply(ctx)

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`ok   ${label}`)
    return
  }
  failures += 1
  console.error(`FAIL ${label}${detail === undefined ? '' : ` :: ${JSON.stringify(detail)}`}`)
}

/** 一棵树上的所有文本，跳过 `<style>` 的内容，就地展开函数组件。 */
function textOf(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) {
    for (const child of node) textOf(child, out)
    return out
  }
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (node.type === 'style') return out
  if (typeof node.type === 'function') return textOf(node.type(node.props), out)
  for (const child of node.children ?? []) textOf(child, out)
  return out
}

/** 按条件找元素（先序，函数组件就地展开）。 */
function find(node, predicate, out = []) {
  if (node === null || node === undefined || node === false || typeof node === 'string' || typeof node === 'number') return out
  if (Array.isArray(node)) {
    for (const child of node) find(child, predicate, out)
    return out
  }
  if (node.type === 'style') return out
  if (typeof node.type === 'function') return find(node.type(node.props), predicate, out)
  if (predicate(node)) out.push(node)
  for (const child of node.children ?? []) find(child, predicate, out)
  return out
}

const CHANNELS = () => [
  { key: 'productAnalytics', dependsOn: 'productTelemetry', enabled: false, available: true, reason: '', phase: 'active', diagnostic: '' },
  { key: 'productTelemetry', dependsOn: '', enabled: false, available: true, reason: '', phase: 'active', diagnostic: '' },
  { key: 'sessionTelemetry', dependsOn: '', enabled: false, available: true, reason: '', phase: 'disabled', diagnostic: '' },
  { key: 'packageInventory', dependsOn: '', enabled: false, available: false, reason: 'management-required', phase: 'active', diagnostic: '' },
]

// —— 槽位注册 ——
const settingsSlot = registrations.find((entry) => entry.options.name === 'settings.section')
const iconSlot = registrations.find((entry) => entry.options.name === 'settings.section.icon')
const rowSlot = registrations.find((entry) => entry.options.name === 'plugins.row.config')
check('settings section registered', settingsSlot !== undefined, registrations.map((entry) => entry.options.name))
check('settings section is labelled', typeof settingsSlot?.options.label === 'function' && settingsSlot.options.label() === '遥测')
check('settings section icon uses the same id', iconSlot?.options.id === settingsSlot?.options.id, iconSlot?.options)
check('plugin row page registered for this bundle', rowSlot?.options.key === 'dsh-telemetry-control#telemetry-control', rowSlot?.options)
check('three entries only', registrations.length === 3, registrations.length)

// —— 心跳 ——
await new Promise((resolve) => setTimeout(resolve, 20))
const hello = fetches.find((entry) => entry.url === '/dsh-telemetry-control/hello')
const helloBody = hello === undefined ? null : JSON.parse(hello.body)
check('the panel tells the host it loaded', hello?.method === 'POST', hello?.method)
check(
  'the heartbeat lists every seat it tried to register',
  helloBody?.seats.length === 3 && helloBody.seats.includes('settings.section') && helloBody.seats.includes('plugins.row.config'),
  helloBody,
)
check('the heartbeat carries the language', helloBody?.locale === 'zh', helloBody?.locale)

// —— 整页视图 ——
hostState = { ...hostState, channels: CHANNELS() }
const page = settingsSlot.component({ view: 'page' })
const store = page.props.store
await store.load()

const pageText = textOf(page).join(' ')
for (const needle of ['遥测与上报', '桌面产品埋点', '产品遥测导出器', '会话遥测', '插件包清单', '匿名安装 ID', '崩溃报告', '全部关闭', '重新读取']) {
  check(`page mentions ${needle}`, pageText.includes(needle))
}
check('page hides the summary text in full view', !pageText.includes('逐条关闭 DSH 的上报通道，默认全关。'))
check('state was read through the route', fetches.some((entry) => entry.url.endsWith('/state')), fetches)

// 宿主没收到过心跳时，页面要如实说明；收到之后这句话消失。
check('a page the host never saw says so', pageText.includes('宿主还没收到这个面板的心跳'), pageText.slice(0, 400))
hostState = { ...hostState, client: { seenAt: '2026-11-30T03:00:00.000Z', seats: ['settings.section'], locale: 'zh' } }
const seen = settingsSlot.component({ view: 'page' })
await seen.props.store.load()
check('the note goes away once the heartbeat landed', !textOf(seen).join(' ').includes('宿主还没收到这个面板的心跳'))

// 宿主说启动图里没有本包时，页面也要说清楚这一页为什么本不该存在。
hostState = { ...hostState, graph: { available: true, listed: false } }
const unlisted = settingsSlot.component({ view: 'page' })
await unlisted.props.store.load()
check('an unlisted browser half is called out', textOf(unlisted).join(' ').includes('启动图里没有本插件的浏览器半边'))
hostState = { ...hostState, graph: { available: true, listed: true } }

const checkboxes = find(page, (node) => node.type === 'input')
check('one checkbox per channel', checkboxes.length === 4, checkboxes.length)
check('an unmanageable channel is disabled', checkboxes[3]?.props.disabled === true, checkboxes[3]?.props)
check('a manageable channel is enabled', checkboxes[0]?.props.disabled === false, checkboxes[0]?.props)
check('closed channels render unchecked', checkboxes.every((box) => box.props.checked === false))

// —— 拨开关 ——
checkboxes[1].props.onChange({ target: { checked: true } })
await new Promise((resolve) => setTimeout(resolve, 20))
const put = fetches.filter((entry) => entry.method === 'PUT').at(-1)
check(
  'toggling a channel sends one PUT with that channel',
  put !== undefined && JSON.stringify(JSON.parse(put.body)) === JSON.stringify({ channels: { productTelemetry: true } }),
  put?.body,
)
check('the route url is the plugin route', put?.url === '/dsh-telemetry-control/channels', put?.url)

const disableAll = find(page, (node) => node.type === 'button')[0]
disableAll.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 20))
const allOff = JSON.parse(fetches.filter((entry) => entry.method === 'PUT').at(-1).body)
check('turn-everything-off sends every channel as false', Object.keys(allOff.channels).length === 4 && Object.values(allOff.channels).every((value) => value === false), allOff)

// —— 摘要视图 ——
const summary = textOf(settingsSlot.component({ view: 'summary', store })).join(' ')
check('summary is one sentence', summary.trim() === '逐条关闭 DSH 的上报通道，默认全关。', summary)

// —— 依赖未就绪与默认值未落定 ——
hostState = {
  ...hostState,
  defaultsApplied: false,
  channels: CHANNELS().map((channel) => (channel.key === 'productAnalytics' ? { ...channel, enabled: true } : channel)),
}
const pending = settingsSlot.component({ view: 'page' })
await pending.props.store.load()
const pendingText = textOf(pending).join(' ')
check('dependency idle is called out', pendingText.includes('依赖未就绪'), pendingText.slice(0, 400))
check('a pending defaults pass is called out', pendingText.includes('还没落定'), pendingText.slice(0, 400))

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`)
  process.exitCode = 1
} else {
  console.log('\nall checks passed')
}
