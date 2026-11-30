/**
 * host 半边的本地冒烟测试。把真正的 `apply` 跑在打桩的 context 上：假的插件清单、一个临时 home
 * （标记文件落在这里）、一个记录注册内容的路由桩。验证四件事——首次装载会把还开着的通道关掉并写下
 * 标记文件、标记存在时不再插手、client 心跳能被记下、路由的状态读取与写入与鉴权。
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../../packages/dsh-telemetry-control/index.js'

/** 标记文件名（与 host 半边里的常量保持一致）。 */
const MARKER = '.dsh-telemetry-control.json'

/** 四条通道对应的行，形状照抄 `pluginManager.listPlugins()` 的实测字段。 */
function rows() {
  return [
    { entryId: 'include:product-analytics', patchId: 'product-analytics', moduleName: '@deepseek-ai/dsh-client-product-analytics', enabled: true },
    { entryId: 'include:desktop-product-telemetry', patchId: 'desktop-product-telemetry', moduleName: '@deepseek-ai/dsh-host-product-telemetry-otel', enabled: true },
    { entryId: 'include:session-telemetry-otel', patchId: 'session-telemetry-otel', moduleName: '@deepseek-ai/dsh-session-telemetry-otel', enabled: true },
    { entryId: 'include:plugin-package-inventory-deepseek', patchId: 'plugin-package-inventory-deepseek', moduleName: '@deepseek-ai/dsh-plugin-package-inventory-deepseek', enabled: true },
    { entryId: 'include:hmr', patchId: 'hmr', moduleName: '@deepseek-ai/dsh-hmr', enabled: true, readOnlyReason: 'management-required' },
  ]
}

/** 一个记录调用、按需改状态的最小插件管理器。 */
function manager() {
  const list = rows()
  const writes = []
  return {
    list,
    writes,
    async listPlugins() {
      return list.map((row) => ({ ...row }))
    },
    async setPluginEnabled(entryId, enabled) {
      writes.push({ entryId, enabled })
      const row = list.find((item) => item.entryId === entryId)
      if (!row) throw new Error(`unknown plugin ${entryId}`)
      if (row.readOnlyReason) throw new Error(row.readOnlyReason)
      row.enabled = enabled
      return { changed: true, application: 'applied', stage: 'enable', target: entryId, enabled }
    },
  }
}

/**
 * 一个只给标记文件用的临时 `$DSH_HOME`。
 * 直接改环境变量：标记路径按 `$DSH_HOME` → `profileContext.home` → `~/.dsh` 解析，测试要按生产同一条
 * 路径走，顺便保证不会写进真实的 `~/.dsh`。
 */
async function tempHome() {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-telemetry-control-'))
  process.env.DSH_HOME = dir
  return dir
}

/** 读标记文件；不存在时返回 null。 */
async function readMarker(home) {
  try {
    return JSON.parse(await readFile(join(home, MARKER), 'utf8'))
  } catch {
    return null
  }
}

let route = null
const plugins = manager()
const home = await tempHome()

const ctx = {
  effect: (fn) => fn(),
  fiber: { entry: { id: 'telemetry-control' } },
  get(name) {
    if (name === 'webServer') return { register: (definition) => { route = definition; return () => {} }, getOrigin: () => 'http://127.0.0.1:11308' }
    if (name === 'pluginManager') return plugins
    if (name === 'clientModules') return { graph: () => ({ modules: [{ id: 'dsh-telemetry-control', immediately: true }] }) }
    return undefined
  },
}

/** 最小响应替身。 */
function response() {
  return {
    statusCode: 0,
    headers: {},
    setHeader(name, value) { this.headers[name] = value },
    end(body) { this.body = body },
  }
}

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`ok   ${label}`)
    return
  }
  failures += 1
  console.error(`FAIL ${label}${detail === undefined ? '' : ` :: ${JSON.stringify(detail)}`}`)
}

/** 发一次请求；`body` 给了就当 JSON 请求体。 */
async function call(pathname, method = 'GET', headers = { 'sec-fetch-site': 'same-origin' }, address = '127.0.0.1', body) {
  const res = response()
  const request = {
    url: pathname,
    method,
    headers,
    socket: { remoteAddress: address },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
  await route.handler(request, res)
  return res
}

function payload(res) {
  return res.body === undefined ? null : JSON.parse(res.body)
}

// —— 首次装载：把手边还开着的通道关掉，并写下标记文件 ——
apply(ctx, {})
check('route registered', route !== null && route.kind === 'prefix' && route.path === '/dsh-telemetry-control')
check('nothing written before the delay', plugins.writes.length === 0, plugins.writes)

await new Promise((resolve) => setTimeout(resolve, 2800))
check(
  'first load turned off the four channels',
  plugins.writes.length === 4 && plugins.writes.every((write) => write.enabled === false),
  plugins.writes,
)
check('read-only rows are left alone', !plugins.writes.some((write) => write.entryId === 'include:hmr'), plugins.writes)
const marker = await readMarker(home)
check('marker written to the state file', marker?.applied === true && marker.turnedOff.length === 4, marker)

// —— 状态读取 ——
const state = await call('/dsh-telemetry-control/state')
const stateBody = payload(state)
check('state is served', state.statusCode === 200 && state.headers['content-type'].startsWith('application/json'), state.statusCode)
check('state reports every channel off', stateBody.channels.length === 4 && stateBody.channels.every((channel) => channel.enabled === false), stateBody.channels)
check('state reports the defaults as applied', stateBody.defaultsApplied === true && stateBody.defaultsError === '', stateBody)
check('analytics knows its dependency', stateBody.channels.find((channel) => channel.key === 'productAnalytics')?.dependsOn === 'productTelemetry')
check('no client heartbeat yet', stateBody.client === null, stateBody.client)
check('the boot graph is reported as listing this bundle', stateBody.graph?.available === true && stateBody.graph.listed === true, stateBody.graph)

// —— client 心跳 ——
const hello = await call('/dsh-telemetry-control/hello', 'POST', { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, '127.0.0.1', {
  seats: ['settings.section', 'settings.section.icon', 'plugins.row.config'],
  locale: 'zh',
})
const helloBody = payload(hello)
check('hello is accepted', hello.statusCode === 200 && helloBody.ok === true, helloBody)
check('hello reports the registered seats', helloBody.state.client?.seats.length === 3 && helloBody.state.client?.locale === 'zh', helloBody.state.client)
const afterHello = payload(await call('/dsh-telemetry-control/state'))
check('the heartbeat survives a later state read', afterHello.client?.seats.includes('settings.section') === true, afterHello.client)

// —— 写入 ——
const write = await call('/dsh-telemetry-control/channels', 'PUT', { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, '127.0.0.1', {
  channels: { sessionTelemetry: true, junk: false },
})
const writeBody = payload(write)
check('write is accepted', write.statusCode === 200 && writeBody.results.sessionTelemetry?.ok === true, writeBody)
check('write reached the manager', plugins.writes.at(-1)?.entryId === 'include:session-telemetry-otel' && plugins.writes.at(-1)?.enabled === true, plugins.writes.at(-1))
check('unknown keys are ignored', !('junk' in writeBody.results), writeBody.results)
check('write returns fresh state', writeBody.state.channels.find((channel) => channel.key === 'sessionTelemetry')?.enabled === true, writeBody.state.channels)

const allOff = await call('/dsh-telemetry-control/channels', 'PUT', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', {
  channels: { productAnalytics: false, productTelemetry: false, sessionTelemetry: false, packageInventory: false },
})
check(
  'turn-everything-off writes only the channel that was on',
  payload(allOff).results.sessionTelemetry?.ok === true && payload(allOff).results.productAnalytics?.changed === false && plugins.writes.length === 6,
  { results: payload(allOff).results, writes: plugins.writes.length },
)

// —— 拒绝场景 ——
const rejects = [
  ['wrong path', '/dsh-telemetry-control/other', 'GET', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', undefined, 404],
  ['POST on state', '/dsh-telemetry-control/state', 'POST', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', undefined, 405],
  ['GET on channels', '/dsh-telemetry-control/channels', 'GET', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', undefined, 405],
  ['GET on hello', '/dsh-telemetry-control/hello', 'GET', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', undefined, 405],
  ['cross-site hello', '/dsh-telemetry-control/hello', 'POST', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, '127.0.0.1', { seats: [] }, 403],
  ['remote peer', '/dsh-telemetry-control/state', 'GET', { 'sec-fetch-site': 'same-origin' }, '10.0.0.5', undefined, 403],
  ['cross-site', '/dsh-telemetry-control/state', 'GET', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, '127.0.0.1', undefined, 403],
  ['cross-site write', '/dsh-telemetry-control/channels', 'PUT', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, '127.0.0.1', { channels: { sessionTelemetry: false } }, 403],
  ['empty body', '/dsh-telemetry-control/channels', 'PUT', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1', {}, 400],
]
for (const [label, pathname, method, headers, address, body, expected] of rejects) {
  const res = await call(pathname, method, headers, address, body)
  check(`${label} → ${expected}`, res.statusCode === expected, res.statusCode)
}

// —— 标记已存在时不再插手 ——
plugins.list.forEach((row) => { row.enabled = true })
const writesBefore = plugins.writes.length
apply(ctx, {})
await new Promise((resolve) => setTimeout(resolve, 2800))
check('a marked install never touches the switches again', plugins.writes.length === writesBefore, plugins.writes.slice(writesBefore))

// —— 刚装完的那几秒：行还没挂齐就整轮放弃，不写标记，下一轮再来 ——
{
  let lateRoute = null
  let listed = 0
  const lateRows = rows()
  const lateWrites = []
  const lateHome = await tempHome()
  const lateCtx = {
    effect: (fn) => fn(),
    fiber: { entry: { id: 'telemetry-control' } },
    get(name) {
      if (name === 'webServer') {
        return { register: (definition) => { lateRoute = definition; return () => {} }, getOrigin: () => 'http://127.0.0.1:11308' }
      }
      if (name === 'pluginManager') {
        return {
          async listPlugins() {
            listed += 1
            // 第一轮模拟"安装流程还没把四条行挂出来"，之后才挂齐。
            return listed === 1 ? lateRows.filter((row) => row.patchId === 'hmr') : lateRows.map((row) => ({ ...row }))
          },
          async setPluginEnabled(entryId, enabled) {
            lateWrites.push({ entryId, enabled })
            const row = lateRows.find((item) => item.entryId === entryId)
            if (row) row.enabled = enabled
            return { changed: true, application: 'applied', stage: 'enable', target: entryId, enabled }
          },
        }
      }
      return undefined
    },
  }
  /** 从这一轮的桩上读一次状态。 */
  async function lateState() {
    const res = response()
    await lateRoute.handler({ url: '/dsh-telemetry-control/state', method: 'GET', headers: { 'sec-fetch-site': 'same-origin' }, socket: { remoteAddress: '127.0.0.1' } }, res)
    return payload(res)
  }

  apply(lateCtx, {})
  await new Promise((resolve) => setTimeout(resolve, 2800))
  check('rows that are not mounted yet are left for the next round', lateWrites.length === 0 && (await readMarker(lateHome)) === null, lateWrites)
  const pending = await lateState()
  check('a pending first pass says why it is pending', pending.defaultsApplied === false && pending.defaultsError === 'channels-not-mounted-yet', pending)

  await new Promise((resolve) => setTimeout(resolve, 4500))
  check('the pass retries until the rows appear', lateWrites.length === 4 && lateWrites.every((write) => write.enabled === false), lateWrites)
  const lateMarker = await readMarker(lateHome)
  check('a later round records the marker', lateMarker?.applied === true, lateMarker)
  const settled = await lateState()
  check('the settled first pass reports itself done', settled.defaultsApplied === true && settled.defaultsError === '' && settled.channels.every((channel) => channel.enabled === false), settled)

  await rm(lateHome, { recursive: true, force: true })
}

await rm(home, { recursive: true, force: true })

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`)
  process.exitCode = 1
} else {
  console.log('\nall checks passed')
}
