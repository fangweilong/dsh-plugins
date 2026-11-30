/**
 * `dsh-telemetry-control` 的 host 半边（host half of the telemetry control bundle）。
 *
 * 三件事（three jobs）：
 * - 把 DSH 的四条上报通道读成一组开关状态（是否装载、fiber 阶段、能否管理），交给设置页。
 * - 用户拨开关时，通过 `pluginManager.setPluginEnabled` 把 `disabled` 写进当前 profile 的
 *   `cordis.patch.yml` —— 与「插件」页同一个服务，因此改动可逆，并随配置一起备份与迁移。
 * - 「默认关闭」= 首次装载时把四条通道各关一次，然后把「已执行过」记到一个本机状态文件，之后再不插手。
 *   为什么不在 `cordis.patch.yml` 里直接写 `disabled: true`：patch 按层应用，我们这一层不知道自己
 *   之后还会插入哪些行，指向别人的行只能落在最高优先的 profile 层——也就是下面这条经过
 *   `pluginManager` 的写法。写完之后用户在面板里重新打开某条通道，这里也不会把它改回去。
 *   为什么标记不写本行配置：`configEditor.edit` 内部走 `hmr.runExclusive`，而在 `apply` 里注册的
 *   定时器继承了 HMR 事务的 AsyncLocalStorage 上下文，调用必定被 "HMR transactions cannot be nested"
 *   拒绝（实测），所以标记只落在自己的状态文件里。
 *
 * 浏览器的 client 半边没有 cordis 服务，所以状态读取与写入都走这条同源路由。
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const inject = ['webServer']

/** Absolute pathname prefix of the route this plugin owns. */
const ROUTE = '/dsh-telemetry-control'
const STATE_PATH = `${ROUTE}/state`
const CHANNELS_PATH = `${ROUTE}/channels`
const HELLO_PATH = `${ROUTE}/hello`

/**
 * 「默认全关」执行过一次的标记文件，放在 DSH home 下（`DSH_HOME`，缺省 `~/.dsh`）。
 * 与 profile 无关：换 profile 不该让这台机器重新接受一轮上报。
 */
const MARKER_FILE = '.dsh-telemetry-control.json'

/** 请求体只有 `{ channels: { key: boolean } }`，上限按最坏情况给足即可。 */
const BODY_LIMIT = 8 * 1024

/**
 * 首次装载后多久去关那四条通道：Loader 要先把插件管理器与全部行挂起来，太早调用拿不到清单。
 */
const DEFAULTS_DELAY_MS = 2500

/**
 * 一次「默认全关」最多试几轮、每轮隔多久。刚装完时 profile 正被 pnpm 与 patch 重组占着，第一次
 * 常常既拿不到四条行、也写不进配置；只试一次就会留下一个「装了但没关」的插件。
 */
const DEFAULTS_ATTEMPTS = 8
const DEFAULTS_RETRY_MS = 4000

/**
 * 状态里保留几轮"默认全关"的尝试轨迹，够看出卡在哪一步就行。
 */
const TRAIL_LIMIT = 8

/**
 * 旧版标记键：早期版本把「已执行过」写进本行配置，这里只用来兼容读过一次，之后改用
 * {@link MARKER_FILE}。执行过一次就不再重复——否则用户手动打开的通道每次启动都会被重新关掉。
 */
const DEFAULTS_KEY = 'telemetryDefaults'

/**
 * 受本插件管理的四条上报通道（the reporting channels this bundle owns）。
 *
 * `patchId` 是 bundle patch 里的行 id，也是 profile 层覆盖能写的那条 id；`moduleName` 用来
 * 在行 id 改名后兜底匹配。`dependsOn` 记录服务依赖：被依赖的那行关掉时，这一条即使"开着"
 * 也不会真正工作，设置页据此给出提示。
 */
const CHANNELS = [
  {
    key: 'productAnalytics',
    patchId: 'product-analytics',
    moduleName: '@deepseek-ai/dsh-client-product-analytics',
    dependsOn: 'productTelemetry',
  },
  {
    key: 'productTelemetry',
    patchId: 'desktop-product-telemetry',
    moduleName: '@deepseek-ai/dsh-host-product-telemetry-otel',
  },
  {
    key: 'sessionTelemetry',
    patchId: 'session-telemetry-otel',
    moduleName: '@deepseek-ai/dsh-session-telemetry-otel',
  },
  {
    key: 'packageInventory',
    patchId: 'plugin-package-inventory-deepseek',
    moduleName: '@deepseek-ai/dsh-plugin-package-inventory-deepseek',
  },
]

/**
 * Register the telemetry control route and apply the off-by-default pass once.
 * @param ctx - Plugin context carrying the web server; `pluginManager` is read lazily so a
 * profile without it still serves a read-only state instead of failing to load.
 * @param config - This row's own config object. It carries no schema, so whatever it holds is
 * the settings document; the only key used here is {@link DEFAULTS_KEY}.
 */
export function apply(ctx, config) {
  const runtime = {
    defaultsApplied: config?.[DEFAULTS_KEY]?.applied === true,
    defaultsError: '',
    defaultsTrail: [],
    /** client 半边最近一次心跳：`{ seenAt, seats, locale }`；null 表示从未收到过。 */
    client: null,
  }
  const handler = createHandler(ctx, runtime)
  ctx.effect(() => {
    const webServer = ctx.get('webServer')
    if (!webServer || typeof webServer.register !== 'function') return () => {}
    return webServer.register({ kind: 'prefix', path: ROUTE, handler })
  })
  ctx.effect(() => {
    let cancelled = false
    void runDefaultsPass(ctx, runtime, () => cancelled)
    return () => {
      cancelled = true
    }
  })
}

/**
 * 首装后反复尝试"默认全关"，直到标记写成为止，最多 {@link DEFAULTS_ATTEMPTS} 轮。
 *
 * 一次不够：刚装完的那几秒 Loader 还没把四条行挂齐，profile 也正被安装流程占着写不进去——
 * 只试一次的结果是"插件装了，却一条都没关"。每轮间隔 {@link DEFAULTS_RETRY_MS}。
 * @param ctx - Plugin context.
 * @param runtime - Shared per-apply state shown by the panel.
 * @param cancelled - 本行已被卸载或重载时返回 true，用于放弃剩余轮次。
 */
async function runDefaultsPass(ctx, runtime, cancelled) {
  await sleep(DEFAULTS_DELAY_MS)
  if (cancelled()) return
  const marker = await readMarker(ctx)
  if (marker.applied) {
    runtime.defaultsApplied = true
    runtime.defaultsError = ''
    note(runtime, 'marker already present, off-by-default pass skipped')
    return
  }
  for (let attempt = 1; attempt <= DEFAULTS_ATTEMPTS; attempt += 1) {
    if (cancelled()) return
    const done = await applyDefaultsOnce(ctx, runtime, attempt)
    if (done || cancelled()) return
    await sleep(DEFAULTS_RETRY_MS)
  }
  // 把最后一轮的失败原因留在状态里：只写一句 "incomplete" 的话，面板与实际日志都看不出卡在哪。
  const last = runtime.defaultsTrail.at(-1)
  runtime.defaultsError = last ? `defaults-pass-incomplete: ${last}` : 'defaults-pass-incomplete'
}

/**
 * 记一条本轮尝试的轨迹，只留最近 {@link TRAIL_LIMIT} 条供面板显示。
 * @param runtime - Shared per-apply state.
 * @param line - 一条轨迹文本。
 */
function note(runtime, line) {
  runtime.defaultsTrail.push(line)
  if (runtime.defaultsTrail.length > TRAIL_LIMIT) runtime.defaultsTrail.shift()
}

/**
 * 一轮"默认全关"：把四条通道各关一次，然后把标记写进标记文件。
 *
 * 关的是"当前还开着的"那些：如果用户装插件之前已经自己关过一条，就不去碰它。标记写在最后一步，
 * 因为没写成的情况下宁可下次启动再关一次（隐私开关偏向 off-by-mistake），也不能悄悄放过。
 *
 * 只要有一条行还没挂出来就整轮放弃、不写标记：这时关掉的是"剩下那几条"，而用户看到的是
 * 一个说自己已经关完的插件。
 * @param ctx - Plugin context.
 * @param runtime - Shared per-apply state shown by the panel.
 * @param attempt - 第几轮，只用于轨迹文本。
 * @returns Whether the marker was persisted, i.e. whether the pass is over.
 */
async function applyDefaultsOnce(ctx, runtime, attempt) {
  const manager = ctx.get('pluginManager')
  if (!manager || typeof manager.listPlugins !== 'function' || typeof manager.setPluginEnabled !== 'function') {
    runtime.defaultsError = 'plugin-manager-unavailable'
    note(runtime, `#${attempt} manager unavailable`)
    return false
  }
  let list
  try {
    list = await manager.listPlugins()
  } catch (error) {
    runtime.defaultsError = message(error)
    note(runtime, `#${attempt} listPlugins failed: ${message(error)}`)
    return false
  }
  const rows = Array.isArray(list) ? list : []
  const targets = []
  for (const def of CHANNELS) {
    const row = findRow(rows, def)
    if (!row) {
      runtime.defaultsError = 'channels-not-mounted-yet'
      note(runtime, `#${attempt} ${def.patchId} has no row yet`)
      return false
    }
    targets.push({ def, row })
  }
  const turnedOff = []
  const failures = []
  for (const { def, row } of targets) {
    if (row.enabled !== true) continue
    if (typeof row.readOnlyReason === 'string' && row.readOnlyReason !== '') {
      failures.push(`${def.patchId}: ${row.readOnlyReason}`)
      continue
    }
    try {
      await manager.setPluginEnabled(row.entryId, false)
      turnedOff.push(def.patchId)
    } catch (error) {
      failures.push(`${def.patchId}: ${message(error)}`)
    }
  }
  const persisted = await recordDefaults(ctx, {
    turnedOff,
    failures,
  })
  runtime.defaultsApplied = persisted.ok
  runtime.defaultsError = persisted.ok ? failures.join('; ') : 'defaults-marker-unwritten'
  note(
    runtime,
    persisted.ok
      ? `#${attempt} turned off ${turnedOff.length}, marker written`
      : `#${attempt} turned off ${turnedOff.length}, marker failed: ${persisted.error}`,
  )
  if (turnedOff.length > 0 || failures.length > 0) {
    console.info(`[dsh-telemetry-control] off-by-default pass: turned off ${turnedOff.length} channel(s)`, turnedOff, failures)
  }
  return persisted.ok
}

/**
 * 等待指定毫秒数。
 * @param ms - 毫秒。
 * @returns 到点后 resolve 的 Promise。
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 标记文件的绝对路径。
 * @param ctx - Plugin context，用来问 profileContext 的 home。
 * @returns 文件路径。
 */
function markerPath(ctx) {
  const profileHome = ctx.get('profileContext')?.home
  const fallback = typeof profileHome === 'string' && profileHome !== '' ? profileHome : join(homedir(), '.dsh')
  return join(process.env.DSH_HOME || fallback, MARKER_FILE)
}

/**
 * 读标记文件；文件缺失、内容坏掉都算"还没执行过"。
 * @param ctx - Plugin context.
 * @returns `{ applied: boolean, detail: object | null }`。
 */
async function readMarker(ctx) {
  try {
    const raw = await readFile(markerPath(ctx), 'utf8')
    const parsed = JSON.parse(raw)
    return { applied: parsed?.applied === true, detail: parsed ?? null }
  } catch {
    return { applied: false, detail: null }
  }
}

/**
 * 把「默认全关」执行过的标记写进状态文件。不写本行配置：`configEditor.edit` 走 `hmr.runExclusive`，
 * 而本函数所处的定时器继承了 HMR 事务上下文，调用必被 "HMR transactions cannot be nested" 拒绝。
 * @param ctx - Plugin context.
 * @param detail - 这次关掉了哪些通道、哪些失败了，一并留在文件里备查。
 * @returns Whether the marker was persisted.
 */
async function recordDefaults(ctx, detail) {
  const file = markerPath(ctx)
  const payload = {
    applied: true,
    appliedAt: new Date().toISOString(),
    turnedOff: detail.turnedOff,
    failures: detail.failures,
  }
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    return { ok: true, error: '' }
  } catch (error) {
    console.warn('[dsh-telemetry-control] could not record the off-by-default pass:', error)
    return { ok: false, error: message(error) }
  }
}

/**
 * 路由处理器：读状态（GET `/state`）、写通道开关（PUT `/channels`）。
 * @param ctx - Plugin context.
 * @param runtime - Shared per-apply state shown by the panel.
 * @returns A Node request handler.
 */
function createHandler(ctx, runtime) {
  return async function handler(request, response) {
    let pathname = '/'
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    } catch {
      sendJSON(response, 400, { error: 'bad-request' })
      return
    }
    if (pathname !== STATE_PATH && pathname !== CHANNELS_PATH && pathname !== HELLO_PATH) {
      sendJSON(response, 404, { error: 'not-found' })
      return
    }
    if (pathname === HELLO_PATH) {
      await handleHello(ctx, runtime, request, response)
      return
    }
    if (pathname === STATE_PATH) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('allow', 'GET, HEAD')
        sendJSON(response, 405, { error: 'method-not-allowed' })
        return
      }
      if (!authorize(ctx, request)) {
        sendJSON(response, 403, { error: 'forbidden' })
        return
      }
      try {
        sendJSON(response, 200, await readState(ctx, runtime), request.method === 'HEAD')
      } catch (error) {
        sendJSON(response, 500, { error: 'internal', message: message(error) })
      }
      return
    }
    if (request.method !== 'PUT' && request.method !== 'POST') {
      response.setHeader('allow', 'PUT, POST')
      sendJSON(response, 405, { error: 'method-not-allowed' })
      return
    }
    // 这条路由会写配置，只认同源页面：不像只读状态那样放宽到 `sec-fetch-site: none`。
    if (!authorize(ctx, request, { strict: true })) {
      sendJSON(response, 403, { error: 'forbidden' })
      return
    }
    let body
    try {
      body = await readJSONBody(request)
    } catch (error) {
      sendJSON(response, 400, { error: 'bad-request', message: message(error) })
      return
    }
    const requested = pickChannels(body)
    if (requested === null) {
      sendJSON(response, 400, { error: 'bad-request', message: '请求体必须带 channels 对象' })
      return
    }
    if (Object.keys(requested).length === 0) {
      sendJSON(response, 400, { error: 'bad-request', message: '没有可识别的通道键' })
      return
    }
    try {
      sendJSON(response, 200, await applyChannels(ctx, requested, runtime))
    } catch (error) {
      const status = Number(error && error.statusCode) || 500
      sendJSON(response, status, { error: 'channel-write-failed', message: message(error) })
    }
  }
}

/**
 * client 半边的握手：面板一加载就来报一次「我活着、注册了哪些座、当前语言」。
 *
 * 存在的理由是排查：设置里看不到本页时，这条心跳能把"client 半边没被加载"与"加载了但注册没生效"
 * 分开——前者 `/state` 的 `client` 恒为 null。
 * @param ctx - Plugin context.
 * @param runtime - Shared per-apply state shown by the panel.
 * @param request - Node request.
 * @param response - Node response.
 */
async function handleHello(ctx, runtime, request, response) {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST')
    sendJSON(response, 405, { error: 'method-not-allowed' })
    return
  }
  if (!authorize(ctx, request, { strict: true })) {
    sendJSON(response, 403, { error: 'forbidden' })
    return
  }
  let body
  try {
    body = await readJSONBody(request)
  } catch (error) {
    sendJSON(response, 400, { error: 'bad-request', message: message(error) })
    return
  }
  const seats = Array.isArray(body?.seats) ? body.seats.filter((item) => typeof item === 'string').slice(0, 16) : []
  runtime.client = {
    seenAt: new Date().toISOString(),
    seats,
    locale: typeof body?.locale === 'string' ? body.locale.slice(0, 16) : '',
  }
  sendJSON(response, 200, { ok: true, state: await readState(ctx, runtime) })
}

/**
 * 从请求体里挑出本插件认识的通道键，值必须是布尔；未知键忽略。
 * @param body - 已解析的请求体。
 * @returns 通道键到目标值的映射，形状不对时返回 null。
 */
function pickChannels(body) {
  const source = body && typeof body === 'object' && !Array.isArray(body) ? body.channels : undefined
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null
  const requested = {}
  for (const def of CHANNELS) {
    const value = source[def.key]
    if (typeof value === 'boolean') requested[def.key] = value
  }
  return requested
}

/**
 * 读四条通道的当前状态。
 * @param ctx - Plugin context.
 * @param runtime - Shared per-apply state shown by the panel.
 * @returns 路由负载：`managementAvailable`、`problem`、默认值执行情况，以及每条通道的状态。
 */
async function readState(ctx, runtime) {
  const defaults = {
    defaultsApplied: runtime.defaultsApplied === true,
    defaultsError: runtime.defaultsError ?? '',
    // 排查用：每轮尝试为什么没成。面板只在第一轮没落定时显示。
    defaultsTrail: Array.isArray(runtime.defaultsTrail) ? [...runtime.defaultsTrail] : [],
    // 排查用：client 半边是否加载过、注册了哪些座。null 表示宿主从未收到心跳。
    client: runtime.client ?? null,
    // 排查用：本包的浏览器半边有没有被排进启动图。没排进去时设置里当然看不到这一页。
    graph: describeGraph(ctx),
  }
  const manager = ctx.get('pluginManager')
  if (!manager || typeof manager.listPlugins !== 'function') {
    return { ...blankState('plugin-manager-unavailable'), ...defaults }
  }
  let rows
  try {
    rows = await manager.listPlugins()
  } catch (error) {
    return { ...blankState(message(error)), ...defaults }
  }
  const list = Array.isArray(rows) ? rows : []
  return {
    managementAvailable: true,
    problem: '',
    ...defaults,
    channels: CHANNELS.map((def) => describeChannel(def, findRow(list, def))),
  }
}

/**
 * 本包的浏览器半边是否进了 `window.__DSH_BOOT__` 启动图。
 *
 * 设置里看不到这一页时，两种原因必须分开看：浏览器半边没被排进启动图（宿主侧就能判定），
 * 还是排进去了却没渲染出座（要靠 client 心跳判断）。
 * @param ctx - Plugin context.
 * @returns `{ available, listed }`；宿主没提供启动图时 `available` 为 false。
 */
function describeGraph(ctx) {
  try {
    const registry = ctx.get('clientModules')
    if (!registry || typeof registry.graph !== 'function') return { available: false, listed: false }
    const graph = registry.graph()
    if (graph === null || graph === undefined) return { available: true, listed: false }
    return { available: true, listed: JSON.stringify(graph).includes('dsh-telemetry-control') }
  } catch {
    return { available: false, listed: false }
  }
}

/**
 * 一支"读不到任何通道"的状态，字段与正常负载保持一致，客户端不用分叉。
 * @param problem - 读不到的原因。
 * @returns 路由负载。
 */
function blankState(problem) {
  return {
    managementAvailable: false,
    problem,
    channels: CHANNELS.map((def) => ({
      key: def.key,
      dependsOn: def.dependsOn ?? '',
      enabled: false,
      available: false,
      reason: 'unavailable',
      phase: null,
      diagnostic: '',
    })),
  }
}

/**
 * 描述一条通道。
 * @param def - 通道定义。
 * @param row - 命中的 Loader 行，可能不存在。
 * @returns 客户端用的通道快照。
 */
function describeChannel(def, row) {
  const base = { key: def.key, dependsOn: def.dependsOn ?? '' }
  if (!row) return { ...base, enabled: false, available: false, reason: 'missing', phase: null, diagnostic: '' }
  const reason = typeof row.readOnlyReason === 'string' ? row.readOnlyReason : ''
  return {
    ...base,
    enabled: row.enabled === true,
    available: reason === '' && typeof row.entryId === 'string',
    reason,
    phase: typeof row.fiberPhase === 'string' ? row.fiberPhase : null,
    diagnostic: typeof row.diagnostic === 'string' ? row.diagnostic : '',
  }
}

/**
 * 在插件清单里找一条通道对应的行：先按行 id，再按模块名兜底。
 * @param list - `pluginManager.listPlugins()` 的结果。
 * @param def - 通道定义。
 * @returns 命中的行，或 undefined。
 */
function findRow(list, def) {
  return list.find((item) => item && item.patchId === def.patchId)
    ?? list.find((item) => item && item.moduleName === def.moduleName)
}

/**
 * 按请求逐条写通道开关。
 *
 * 每条都走 `pluginManager.setPluginEnabled`：它把 `disabled` 写进 profile 的配置补丁，并在
 * 需要时重载那一行。顺序执行而不是并行——同一个 profile 文件的写入本来就串行，抢反而更慢。
 * @param ctx - Plugin context.
 * @param requested - 通道键到目标值的映射。
 * @param runtime - Shared per-apply state shown by the panel.
 * @returns `{ results, state }`：每条通道的写入结果，以及写完后的真实状态。
 */
async function applyChannels(ctx, requested, runtime) {
  const manager = ctx.get('pluginManager')
  if (!manager || typeof manager.setPluginEnabled !== 'function') {
    const error = new Error('插件管理服务不可用（pluginManager 缺失）')
    error.statusCode = 503
    throw error
  }
  let list
  try {
    list = await manager.listPlugins()
  } catch (error) {
    const failure = new Error(`读不到插件清单：${message(error)}`)
    failure.statusCode = 503
    throw failure
  }
  const rows = Array.isArray(list) ? list : []
  const results = {}
  for (const def of CHANNELS) {
    if (!Object.prototype.hasOwnProperty.call(requested, def.key)) continue
    const want = requested[def.key] === true
    const row = findRow(rows, def)
    if (!row) {
      results[def.key] = { ok: false, reason: 'missing' }
      continue
    }
    if (typeof row.readOnlyReason === 'string' && row.readOnlyReason !== '') {
      results[def.key] = { ok: false, reason: row.readOnlyReason }
      continue
    }
    if (row.enabled === want) {
      results[def.key] = { ok: true, changed: false }
      continue
    }
    try {
      const change = await manager.setPluginEnabled(row.entryId, want)
      results[def.key] = {
        ok: change?.application !== 'failed' && change?.application !== 'cancelled',
        changed: change?.changed === true,
        application: typeof change?.application === 'string' ? change.application : '',
        error: typeof change?.error?.code === 'string' ? change.error.code : '',
        restartReason: typeof change?.restartReason === 'string' ? change.restartReason : '',
      }
    } catch (error) {
      results[def.key] = { ok: false, reason: message(error) }
    }
  }
  return { results, state: await readState(ctx, runtime) }
}

/**
 * 读取一个有大小上限的 JSON 请求体。
 * @param request - Incoming request.
 * @returns 解析后的对象。
 */
async function readJSONBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new Error('请求体超出上限')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) throw new Error('请求体为空')
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('请求体必须是 JSON 对象')
  return parsed
}

/**
 * Decide whether a request may read or write this plugin's state.
 *
 * The web server carrier itself authenticates nothing, so a plugin route must admit its own
 * callers. Requests from other machines are refused even when the connection service accepts them;
 * loopback callers are admitted when the connection service admits them, when the request comes
 * from the app's own origin, or when it is a same-origin fetch from the settings page. Writes ask
 * for the stricter rule: no navigation-flavoured `sec-fetch-site` values.
 * @param ctx - Plugin context.
 * @param request - Incoming request.
 * @param options - `strict` refuses the `none` navigation hint a write should never carry.
 * @returns Whether the request is allowed.
 */
function authorize(ctx, request, options = {}) {
  const address = request.socket?.remoteAddress ?? ''
  if (!isLoopback(address)) return false

  const connection = ctx.get('connection')
  if (connection && typeof connection.requestRejection === 'function') {
    try {
      if (!connection.requestRejection({ headers: request.headers })) return true
    } catch { /* treat a throwing check as "not admitted" */ }
  }

  const origin = request.headers.origin
  if (typeof origin === 'string' && origin !== '') {
    const self = safeOrigin(ctx)
    if (self !== null && origin === self) return true
  }

  // The settings page's own fetch carries `Sec-Fetch-Site: same-origin`; a bare navigation does not.
  const site = String(request.headers['sec-fetch-site'] ?? '')
  if (site === 'same-origin' || site === 'same-site') return true
  return options.strict !== true && site === 'none'
}

/**
 * Whether a socket peer address belongs to this machine.
 * @param address - Remote address reported by the socket.
 * @returns True for IPv4/IPv6 loopback forms.
 */
function isLoopback(address) {
  return address === '::1' || address === '::ffff:127.0.0.1' || address.startsWith('127.')
}

/**
 * Origin this plugin's web server answers on, for Origin header comparison.
 * @param ctx - Plugin context.
 * @returns The origin, or null when it cannot be determined.
 */
function safeOrigin(ctx) {
  try {
    const origin = ctx.get('webServer')?.getOrigin?.()
    return origin ? new URL(origin).origin : null
  } catch {
    return null
  }
}

/**
 * Write a JSON response with caching disabled.
 * @param response - Node response.
 * @param status - HTTP status code.
 * @param body - JSON-serializable body.
 * @param headOnly - Skip the body for HEAD requests.
 */
function sendJSON(response, status, body, headOnly = false) {
  const text = JSON.stringify(body)
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.setHeader('content-length', String(Buffer.byteLength(text)))
  response.end(headOnly ? undefined : text)
}

/**
 * 统一把异常压成一句话。
 * @param error - Anything thrown.
 * @returns Message text.
 */
function message(error) {
  return String((error && error.message) || error)
}
