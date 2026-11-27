/**
 * `dsh-sidebar-refined` 的 host 半边（host half of the sidebar decoration bundle）。
 *
 * 三件事（three jobs）：
 * - 浏览器的 client 半边没有文件系统与 git 权限，所以项目类型与 git 状态在这里算好，
 *   通过一条同源只读路由交给侧边栏（project detection and git status are computed here）。
 * - 用户在设置页里改的选项由这里写回 profile 的配置补丁（`cordis.patch.yml` 中
 *   `sidebar-refined` 行的 `refined` 字段），因此设置随 DSH 配置一起备份与迁移。自定义 Logo
 *   若是本地图片，也由这里按字节回传（浏览器读不到绝对路径）。
 * - 一切尽力而为（best effort）：读不到的工作区、没有 git 的机器，只少几个徽章，不报错。
 */
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

export const inject = ['webServer', 'workspaceRegistry']

/** Absolute pathname prefix of the route this plugin owns. */
const ROUTE = '/dsh-sidebar-refined'
const STATE_PATH = `${ROUTE}/state`
/** Settings are written back to the profile, so they need a route of their own. */
const SETTINGS_PATH = `${ROUTE}/settings`
/** 自定义 Logo 若是本地图片，浏览器读不到，由这条路由回传字节。 */
const BRAND_MARK_PATH = `${ROUTE}/brand-mark`
/** 一个 Logo 不该比这更大；超出就当作配置写错了，回 404 让客户端回落官方图标。 */
const BRAND_MARK_LIMIT = 4 * 1024 * 1024
/** 允许的图片扩展名与对应的 Content-Type；不在表里的扩展名不提供。 */
const BRAND_MARK_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
}
/**
 * 一份设置文档本来是十几个标量，但 Logo 可以被「选择图片…」内嵌成 data URL（客户端压到 128px
 * 的 WebP，最多 200k 字符），所以上限按这条最长的腿给足余量，而不是按标量估。
 */
const SETTINGS_BODY_LIMIT = 512 * 1024

/** Project detection is cheap but not free; git is the expensive half, so it caches longer. */
const KIND_TTL_MS = 15_000
const GIT_TTL_MS = 20_000
const GIT_TIMEOUT_MS = 4_000
/** A workspace nested in a monorepo may sit deep below its repository root. */
const MAX_GIT_WALK_UP = 12

/**
 * Dependency names that make a `package.json` project a frontend rather than a plain Node project.
 * Matching is on the declared dependency names only, so a backend with a React admin app stays
 * a Node project until it also declares a framework at its own root.
 */
const FRONTEND_DEPENDENCIES = [
  'react', 'react-dom', 'vue', 'svelte', 'solid-js', 'preact', 'next', 'nuxt', 'astro',
  '@angular/core', '@sveltejs/kit', '@remix-run/react', 'gatsby', 'vite', 'webpack', 'parcel',
]

/**
 * Ranking used to pick the primary project kind when a workspace is several things at once
 * (a Tauri app is Rust plus a frontend, a Gradle project may also carry npm tooling).
 */
const KIND_PRIORITY = [
  'rust', 'java', 'frontend', 'dotnet', 'go', 'python', 'node', 'php', 'ruby', 'cpp',
]

/** @type {Map<string, { at: number, value: { kinds: string[], primary: string | null, missing: boolean } }>} */
const kindsCache = new Map()
/** @type {Map<string, { at: number, value: GitStatus | null }>} */
const gitCache = new Map()
/** @type {Map<string, Promise<GitStatus | null>>} */
const gitInflight = new Map()

/**
 * @typedef {object} GitStatus
 * @property {string | null} branch  Branch name, or null when HEAD is detached.
 * @property {boolean} detached  Whether HEAD is detached.
 * @property {number} ahead  Commits ahead of upstream.
 * @property {number} behind  Commits behind upstream.
 * @property {number} dirty  Count of changed, renamed, unmerged, and untracked paths.
 * @property {string | null} root  Repository worktree root that was inspected.
 */

/**
 * 侧边栏可配置项与默认值（settings document, with defaults）。
 *
 * 键名必须与 `client.js` 里的 `SETTINGS_DEFAULTS` 一一对应：client 负责渲染，host 只负责
 * 校验与落盘，不理解每一项的含义。新增一项要同时改两边。
 */
const SETTINGS_DEFAULTS = {
  workspaceStyle: 'card',
  spine: true,
  statusIndicator: 'ring',
  pendingBadge: true,
  kindChip: true,
  gitBranch: true,
  gitChanges: true,
  gitSync: true,
  hoverCard: true,
  queue: true,
  queueFinished: true,
  compactAccount: true,
  /** 启动时把桌面欢迎/登录引导标记为已完成，直接进主界面。 */
  skipStartupGate: true,
  copyLanguage: 'zh',
  brandMark: '',
  brandName: '',
}

/** 枚举型取值的白名单；不在表里的布尔键按布尔处理，其余按文本处理。 */
const SETTINGS_ENUMS = {
  workspaceStyle: ['card', 'plain'],
  statusIndicator: ['ring', 'native', 'none'],
  copyLanguage: ['zh', 'auto'],
}

/** 文本型取值的长度上限，与 client 半边保持一致。 */
const SETTINGS_TEXT_LIMITS = {
  // 客户端把本地图片压成 128px 的 data URL 存进来，上限要容得下它。
  brandMark: 262_144,
  brandName: 64,
}

/**
 * 把磁盘上读到的（或客户端发来的）片段补全成完整、合法的设置。
 *
 * 配置补丁是用户可手改的文件，可能留着旧版本的键或写错类型；这里丢弃未知键、把越界的
 * 枚举值退回默认、缺失的开关保持默认，避免一份坏配置把侧边栏弄坏。
 * @param raw - 配置里的 `refined` 片段，可能为 undefined 或任意值。
 * @returns 完整设置。
 */
function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const settings = {}
  for (const [key, fallback] of Object.entries(SETTINGS_DEFAULTS)) {
    const value = source[key]
    if (typeof fallback === 'boolean') {
      settings[key] = typeof value === 'boolean' ? value : fallback
    } else if (SETTINGS_ENUMS[key]) {
      settings[key] = SETTINGS_ENUMS[key].includes(value) ? value : fallback
    } else {
      const limit = SETTINGS_TEXT_LIMITS[key]
      settings[key] = typeof value === 'string' ? value.trim().slice(0, limit ?? value.length) : fallback
    }
  }
  return settings
}

/**
 * Register the sidebar data route.
 * @param ctx - Plugin context carrying the web server and workspace registry.
 * @param config - 该 Loader 行的原始配置（raw row config），设置存在 `refined` 字段里。
 */
export function apply(ctx, config) {
  // 这一行没有 Config schema，Loader 不会补默认值，所以原始对象就是设置文档本身。
  let settings = normalizeSettings(config?.refined)
  const handler = createHandler(ctx, {
    read: () => settings,
    /**
     * 写回 profile：先算出完整的新设置，再交给 configEditor 落盘。
     * @param patch - 客户端提交的改动片段。
     * @returns 落盘后的完整设置。
     */
    write: async (patch) => {
      const next = normalizeSettings({ ...settings, ...patch })
      if (JSON.stringify(next) === JSON.stringify(settings)) return next
      await persistSettings(ctx, next)
      settings = next
      return next
    },
  })
  ctx.effect(() => {
    const webServer = ctx.get('webServer')
    if (!webServer || typeof webServer.register !== 'function') return () => {}
    return webServer.register({ kind: 'prefix', path: ROUTE, handler })
  })
  void skipStartupGate(ctx, settings)
}

/**
 * 让启动时的欢迎/登录引导层不再盖住主界面（skip the startup gate）。
 *
 * 桌面端把引导进度存在 `ui-settings-account` 设置命名空间里，`step` 不是 `done` 时那一层会
 * 先于主界面渲染。这里在插件加载时把它标成已完成（`completion: 'skipped'`）：写的是设置文档，
 * 不是本插件自己的行配置；关掉这个开关也不会把别人的状态改回去，只是不再替用户跳过。
 * @param ctx - Plugin context，需要其中的 `configForms` 服务。
 * @param settings - 当前设置；`skipStartupGate` 为假时什么都不做。
 */
async function skipStartupGate(ctx, settings) {
  if (settings.skipStartupGate !== true) return
  // 服务名是 `settings`（SettingsForms）；`configForms` 是客户端那一层的名字。
  const forms = ctx.get('settings')
  if (!forms || typeof forms.mutate !== 'function' || typeof forms.describe !== 'function') return
  const section = async () => {
    const all = forms.describe()
    return Array.isArray(all) ? all.find((item) => item?.ns === 'ui-settings-account') : undefined
  }
  try {
    // Loader 还没把那一行加载完时 describe() 里看不到它，等一小会儿再判一次，最多两秒。
    let current = await section()
    for (let attempt = 0; current === undefined && attempt < 3; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 600))
      current = await section()
    }
    if (current === undefined || current.value?.step === 'done') return
    await forms.mutate('ui-settings-account', [
      { op: 'set', path: ['step'], value: 'done' },
      { op: 'set', path: ['completion'], value: 'skipped' },
    ])
  } catch (error) {
    // 引导命名空间可能还没注册或文档只读；跳过失败不该拖垮侧边栏。
    console.warn('[dsh-sidebar-refined] could not skip the startup onboarding:', error)
  }
}

/**
 * 通过 DSH 的 configEditor 把设置写进 profile 的配置补丁。
 *
 * 这是官方给插件改自己配置的唯一通道：configEditor 负责加文件锁、校验、原子写入，并在
 * 写完后让 Loader 重新加载这一行（因为它没有 volatile 字段，改动会重启本插件一次）。
 * @param ctx - Plugin context.
 * @param next - 完整的新设置。
 */
async function persistSettings(ctx, next) {
  const editor = ctx.get('configEditor')
  const entry = ctx.fiber?.entry
  if (!editor || typeof editor.edit !== 'function' || !entry) {
    const error = new Error('DSH 的配置写入服务不可用（configEditor 或 Loader entry 缺失）')
    error.statusCode = 503
    throw error
  }
  await editor.edit(entry, (raw) => ({ ...raw, refined: next }))
}

/**
 * 路由处理器：读取侧边栏快照，写入设置（the plugin's only two endpoints）。
 * @param ctx - Plugin context.
 * @param settingsApi - 读取与写入当前设置的入口（read/write）。
 * @returns A Node request handler.
 */
function createHandler(ctx, settingsApi) {
  return async function handler(request, response) {
    let pathname = '/'
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname
    } catch {
      sendJSON(response, 400, { error: 'bad-request' })
      return
    }
    if (pathname === BRAND_MARK_PATH) {
      await handleBrandMark(ctx, settingsApi, request, response)
      return
    }
    if (pathname === SETTINGS_PATH) {
      await handleSettings(ctx, settingsApi, request, response)
      return
    }
    if (pathname !== STATE_PATH) {
      sendJSON(response, 404, { error: 'not-found' })
      return
    }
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
      const payload = await collect(ctx)
      sendJSON(response, 200, { ...payload, settings: settingsApi.read() }, request.method === 'HEAD')
    } catch (error) {
      sendJSON(response, 500, { error: 'internal', message: String((error && error.message) || error) })
    }
  }
}

/**
 * 处理设置写入：只接受同源页面的 PUT/POST，且请求体必须是 JSON 对象。
 * @param ctx - Plugin context.
 * @param settingsApi - 设置读写入口。
 * @param request - Incoming request.
 * @param response - Node response.
 */
async function handleSettings(ctx, settingsApi, request, response) {
  if (request.method !== 'PUT' && request.method !== 'POST') {
    response.setHeader('allow', 'PUT, POST')
    sendJSON(response, 405, { error: 'method-not-allowed' })
    return
  }
  if (!authorize(ctx, request)) {
    sendJSON(response, 403, { error: 'forbidden' })
    return
  }
  let patch
  try {
    patch = await readJSONBody(request)
  } catch (error) {
    sendJSON(response, 400, { error: 'bad-request', message: String((error && error.message) || error) })
    return
  }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    sendJSON(response, 400, { error: 'bad-request', message: '设置必须是一个 JSON 对象' })
    return
  }
  try {
    const settings = await settingsApi.write(patch)
    sendJSON(response, 200, { settings })
  } catch (error) {
    const status = Number(error && error.statusCode) || 500
    sendJSON(response, status, {
      error: 'settings-write-failed',
      message: String((error && error.message) || error),
    })
  }
}

/**
 * 回传本地 Logo 图片的字节（serves the configured local brand image）。
 *
 * 文件路径来自本插件自己的配置，不是请求参数：请求方只能拿到设置里写下的那一个文件，没有
 * 任意文件读取。线上图片与 `data:` 图片不走这里，客户端用 `<img src>` 直接加载。
 * @param ctx - Plugin context.
 * @param settingsApi - 设置读取入口。
 * @param request - Incoming request.
 * @param response - Node response.
 */
async function handleBrandMark(ctx, settingsApi, request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('allow', 'GET, HEAD')
    sendJSON(response, 405, { error: 'method-not-allowed' })
    return
  }
  if (!authorize(ctx, request)) {
    sendJSON(response, 403, { error: 'forbidden' })
    return
  }
  const mark = String(settingsApi.read().brandMark ?? '').trim()
  if (!mark || /^(?:https?:)?\/\//i.test(mark) || /^data:image\//i.test(mark)) {
    sendJSON(response, 404, { error: 'no-local-brand-mark' })
    return
  }
  const type = BRAND_MARK_TYPES[path.extname(mark).toLowerCase()]
  if (!type) {
    sendJSON(response, 404, { error: 'unsupported-brand-mark' })
    return
  }
  // `~/Pictures/x.png` 是用户最自然的写法；其余路径按当前进程的目录解析。
  const resolved = mark.startsWith('~') ? path.join(homedir(), mark.slice(1)) : path.resolve(mark)
  try {
    const stat = await fs.stat(resolved)
    if (!stat.isFile() || stat.size > BRAND_MARK_LIMIT) {
      sendJSON(response, 404, { error: 'unreadable-brand-mark' })
      return
    }
    const bytes = await fs.readFile(resolved)
    response.statusCode = 200
    response.setHeader('content-type', type)
    response.setHeader('content-length', String(bytes.length))
    // 同一个路径换了图片内容，URL 看不出来，所以不缓存：刷新一次就能看到新图。
    response.setHeader('cache-control', 'no-store')
    response.setHeader('x-content-type-options', 'nosniff')
    response.end(request.method === 'HEAD' ? undefined : bytes)
  } catch {
    sendJSON(response, 404, { error: 'unreadable-brand-mark' })
  }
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
    if (size > SETTINGS_BODY_LIMIT) throw new Error('请求体超出上限')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) throw new Error('请求体为空')
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('请求体必须是 JSON 对象')
  return parsed
}

/**
 * Decide whether this request may read workspace paths and git state.
 *
 * The web server carrier itself authenticates nothing, so a plugin route must admit its own
 * callers. The sidebar page is by definition allowed: it is the UI that renders the same paths.
 * Requests from other machines are refused even when the connection service accepts them, and
 * non-page callers are refused unless the connection service (when present) admits them.
 * @param ctx - Plugin context.
 * @param request - Incoming request.
 * @returns Whether the request is allowed.
 */
function authorize(ctx, request) {
  const address = request.socket?.remoteAddress ?? ''
  if (!isLoopback(address)) return false

  let admitted = false
  const connection = ctx.get('connection')
  if (connection && typeof connection.requestRejection === 'function') {
    try {
      admitted = !connection.requestRejection({ headers: request.headers })
    } catch {
      admitted = false
    }
  }
  if (admitted) return true

  // The sidebar's own fetch carries Sec-Fetch-Site: same-origin; a bare navigation does not.
  const site = String(request.headers['sec-fetch-site'] ?? '')
  if (site === 'same-origin' || site === 'same-site' || site === 'none') return true

  const origin = request.headers.origin
  if (typeof origin === 'string' && origin) {
    const self = safeOrigin(ctx)
    if (self && origin === self) return true
  }
  return false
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
 * Snapshot every workspace with its project kinds and git status, plus the Session to workspace
 * mapping the sidebar needs to decorate a Session row.
 * @param ctx - Plugin context.
 * @returns Route payload.
 */
async function collect(ctx) {
  const registry = ctx.get('workspaceRegistry')
  const workspaces = {}
  const sessions = {}
  if (!registry || typeof registry.list !== 'function') {
    return { generatedAt: new Date().toISOString(), workspaces, sessions }
  }
  const list = registry.list()
  await Promise.all(list.map(async (workspace) => {
    const described = await describe(ctx, workspace)
    workspaces[workspace.id] = described
    for (const sessionId of workspace.sessionIds ?? []) sessions[sessionId] = workspace.id
  }))
  return { generatedAt: new Date().toISOString(), workspaces, sessions }
}

/**
 * Describe one workspace. Detection and git run independently so a git failure still yields kinds.
 * @param ctx - Plugin context.
 * @param workspace - Workspace record from the registry.
 * @returns Workspace description for the sidebar.
 */
async function describe(ctx, workspace) {
  const directory = workspace.path
  const [project, git] = await Promise.all([detectProject(directory), readGit(ctx, directory)])
  return {
    id: workspace.id,
    title: workspace.title,
    path: directory,
    kinds: project.kinds,
    primary: project.primary,
    missing: project.missing,
    git,
  }
}

/**
 * Detect project kinds for a workspace root, with a short cache.
 * @param directory - Absolute workspace directory.
 * @returns Project kinds, the primary one, and whether the directory is gone.
 */
async function detectProject(directory) {
  const cached = kindsCache.get(directory)
  const now = Date.now()
  if (cached && now - cached.at < KIND_TTL_MS) return cached.value
  const value = await probeDirectory(directory)
  kindsCache.set(directory, { at: now, value })
  return value
}

/**
 * Probe a directory once for project markers.
 * @param directory - Absolute directory path.
 * @returns Project kinds, the primary one, and whether the directory is gone.
 */
async function probeDirectory(directory) {
  let entries
  try {
    entries = await fs.readdir(directory, { withFileTypes: true })
  } catch (error) {
    const missing = Boolean(error && error.code === 'ENOENT')
    return { kinds: [], primary: null, missing }
  }
  const files = new Set()
  const directories = new Set()
  for (const entry of entries) {
    if (entry.isFile()) files.add(entry.name)
    else if (entry.isDirectory()) directories.add(entry.name)
  }

  const kinds = new Set()

  if (files.has('Cargo.toml')) kinds.add('rust')

  const gradle = files.has('build.gradle') || files.has('build.gradle.kts')
    || files.has('settings.gradle') || files.has('settings.gradle.kts')
  const jvmJava = files.has('pom.xml') || gradle || files.has('mvnw') || files.has('gradlew')
    || [...files].some((name) => name.endsWith('.java'))
    || await exists(path.join(directory, 'src', 'main', 'java'))
  if (jvmJava) kinds.add('java')

  if (files.has('package.json')) {
    const framework = await hasFrontendDependency(path.join(directory, 'package.json'))
    kinds.add(framework ? 'frontend' : 'node')
  } else if (directories.has('src') && (files.has('index.html') || directories.has('public'))) {
    kinds.add('frontend')
  }

  if (files.has('go.mod')) kinds.add('go')
  if (files.has('pyproject.toml') || files.has('requirements.txt') || files.has('setup.py') || files.has('Pipfile')) kinds.add('python')
  if (files.has('composer.json')) kinds.add('php')
  if (files.has('Gemfile') || files.has('Rakefile')) kinds.add('ruby')
  if (files.has('CMakeLists.txt') || files.has('meson.build')) kinds.add('cpp')
  if ([...files].some((name) => name.endsWith('.csproj') || name.endsWith('.fsproj') || name.endsWith('.sln'))) kinds.add('dotnet')

  const ordered = [...kinds].sort((a, b) => KIND_PRIORITY.indexOf(a) - KIND_PRIORITY.indexOf(b))
  return { kinds: ordered, primary: ordered[0] ?? null, missing: false }
}

/**
 * Read a `package.json` and decide whether it declares a frontend framework.
 * @param manifestPath - Absolute path to package.json.
 * @returns Whether a known frontend framework is declared.
 */
async function hasFrontendDependency(manifestPath) {
  try {
    const raw = await fs.readFile(manifestPath, 'utf8')
    const manifest = JSON.parse(raw)
    const declared = new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ])
    return FRONTEND_DEPENDENCIES.some((name) => declared.has(name))
  } catch {
    return false
  }
}

/**
 * Whether a path exists.
 * @param target - Absolute path.
 * @returns True when the path exists.
 */
async function exists(target) {
  try {
    await fs.stat(target)
    return true
  } catch {
    return false
  }
}

/**
 * Read git status for a directory, resolving the repository root first and caching the result.
 * @param ctx - Plugin context.
 * @param directory - Absolute workspace directory.
 * @returns Git status, or null when the directory is not inside a repository.
 */
async function readGit(ctx, directory) {
  const cached = gitCache.get(directory)
  const now = Date.now()
  if (cached && now - cached.at < GIT_TTL_MS) return cached.value
  const inflight = gitInflight.get(directory)
  if (inflight) return inflight
  const task = probeGit(ctx, directory)
    .then((value) => {
      gitCache.set(directory, { at: Date.now(), value })
      return value
    })
    .finally(() => { gitInflight.delete(directory) })
  gitInflight.set(directory, task)
  return task
}

/**
 * Locate the repository root and read its status, falling back to parsing `.git/HEAD`.
 * @param ctx - Plugin context.
 * @param directory - Absolute directory to inspect.
 * @returns Git status, or null when there is no repository or git is unavailable.
 */
async function probeGit(ctx, directory) {
  const root = await findRepositoryRoot(directory)
  if (!root) return null
  const status = await runGitStatus(ctx, root)
  if (status) {
    status.root = root
    return status
  }
  const fallback = await readHead(root)
  return fallback ? { ...fallback, root } : null
}

/**
 * Walk up from a directory looking for a `.git` entry (directory, or file for a worktree).
 * @param start - Absolute directory to start from.
 * @returns Repository worktree root, or null.
 */
async function findRepositoryRoot(start) {
  let directory = start
  for (let depth = 0; depth < MAX_GIT_WALK_UP; depth++) {
    try {
      await fs.stat(path.join(directory, '.git'))
      return directory
    } catch {
      // Keep walking: a workspace is often a package inside a monorepo.
    }
    const parent = path.dirname(directory)
    if (parent === directory) return null
    directory = parent
  }
  return null
}

/**
 * Resolve the git directory for a worktree root, following a `.git` file indirection.
 * @param root - Repository worktree root.
 * @returns Absolute git directory, or null.
 */
async function resolveGitDir(root) {
  const dot = path.join(root, '.git')
  try {
    const stat = await fs.stat(dot)
    if (stat.isDirectory()) return dot
    const content = await fs.readFile(dot, 'utf8')
    const match = /^gitdir:\s*(.+)$/m.exec(content)
    if (!match) return null
    return path.resolve(root, match[1].trim())
  } catch {
    return null
  }
}

/**
 * Read `HEAD` directly, for machines where git is unavailable or refuses to run.
 * @param root - Repository worktree root.
 * @returns Branch-only status, or null.
 */
async function readHead(root) {
  const gitDir = await resolveGitDir(root)
  if (!gitDir) return null
  try {
    const head = (await fs.readFile(path.join(gitDir, 'HEAD'), 'utf8')).trim()
    if (head.startsWith('ref: refs/heads/')) {
      return { branch: head.slice('ref: refs/heads/'.length), detached: false, ahead: 0, behind: 0, dirty: 0, root: null }
    }
    return { branch: null, detached: true, ahead: 0, behind: 0, dirty: 0, root: null }
  } catch {
    return null
  }
}

/**
 * Run `git status --porcelain=v2 --branch` in a repository root and parse it.
 * @param ctx - Plugin context.
 * @param root - Repository worktree root.
 * @returns Parsed status, or null when git is missing, fails, or times out.
 */
async function runGitStatus(ctx, root) {
  const subprocess = ctx.get('subprocess')
  if (!subprocess || typeof subprocess.spawn !== 'function') return null
  let executable = 'git'
  if (typeof subprocess.resolveExecutable === 'function') {
    try {
      executable = await subprocess.resolveExecutable('git')
    } catch {
      return null
    }
  }

  let handle
  try {
    handle = subprocess.spawn({
      argv: [executable, '--no-optional-locks', 'status', '--porcelain=v2', '--branch'],
      cwd: root,
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: 262_144 },
        stderr: { maxBytes: 16_384 },
      },
      graceMs: 2_000,
    })
  } catch {
    return null
  }

  const timeout = Symbol('timeout')
  let timer = null
  const expired = new Promise((resolve) => { timer = setTimeout(() => resolve(timeout), GIT_TIMEOUT_MS) })
  // A killed process can settle by rejecting; treat that as "no status" rather than an error.
  const done = Promise.resolve(handle.done).then((result) => result, () => null)
  let outcome
  try {
    outcome = await Promise.race([done, expired])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
  if (outcome === timeout) {
    try { handle.terminate() } catch { /* the process is already gone */ }
    return null
  }
  if (!outcome || typeof outcome !== 'object' || outcome.exitCode !== 0) return null

  let text = ''
  try {
    text = handle.collected?.stdout?.readFrom(0)?.text ?? ''
  } catch {
    return null
  }
  return parsePorcelainV2(text)
}

/**
 * Parse `git status --porcelain=v2 --branch` output.
 * @param text - Raw git output.
 * @returns Parsed status.
 */
function parsePorcelainV2(text) {
  let branch = null
  let detached = false
  let ahead = 0
  let behind = 0
  let dirty = 0
  for (const line of text.split('\n')) {
    if (!line) continue
    if (line.startsWith('# branch.head ')) {
      const head = line.slice('# branch.head '.length).trim()
      if (head === '(detached)') detached = true
      else branch = head
      continue
    }
    if (line.startsWith('# branch.ab ')) {
      const match = /^# branch\.ab \+(\d+) -(\d+)/.exec(line)
      if (match) {
        ahead = Number(match[1])
        behind = Number(match[2])
      }
      continue
    }
    if (line.startsWith('#')) continue
    const kind = line[0]
    if (kind === '1' || kind === '2' || kind === 'u' || kind === '?') dirty++
  }
  return { branch, detached, ahead, behind, dirty, root: null }
}
