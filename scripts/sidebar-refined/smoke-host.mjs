/**
* host 半边的本地冒烟测试。把真正的路由函数跑在打桩的 Cockpit context 上：一个盖在 fixture 目录上的
* 假注册表，外加一个由 Node 自身 spawn 支撑的子进程桩。打印 JSON 负载和几个拒绝场景的状态码。
*/
import { existsSync } from 'node:fs'
import { apply } from '../../packages/dsh-sidebar-refined/index.js'

const fixtureRoot = new URL('./fixtures/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

const workspaces = [
  { id: 'w-rust', title: 'Fixture Rust', path: `${fixtureRoot}rust`, sessionIds: ['s-1', 's-2'] },
  { id: 'w-java', title: 'Fixture Java', path: `${fixtureRoot}java`, sessionIds: ['s-3'] },
  { id: 'w-fe', title: 'Fixture Frontend', path: `${fixtureRoot}frontend`, sessionIds: ['s-4'] },
  { id: 'w-gone', title: 'Missing', path: `${fixtureRoot}does-not-exist`, sessionIds: [] },
]

/** 「启动时最大化窗口」请求过的辅助进程（只记录，不执行）。 */
const helperSpawns = []

/** 空输出流替身，形状与 subprocess 服务收集到的 stdout / stderr 一致。 */
function emptyStream() {
  return { readFrom: () => ({ text: '', nextOffset: 0, lossy: false }) }
}

let route = null
const ctx = {
  effect: (fn) => fn(),
  get(name) {
    if (name === 'webServer') return { register: (definition) => { route = definition; return () => {} }, getOrigin: () => 'http://127.0.0.1:8214' }
    if (name === 'workspaceRegistry') return { list: () => workspaces }
    if (name === 'subprocess') {
      // DSH host 是进程外起子进程的；这个沙箱里 Node 没法给子进程接管道 stdio（spawn EPERM），
      // 所以桩直接回放从 fixture 仓库抓下来的 porcelain v2 输出，而不是真去执行 git。
      // 「启动时最大化窗口」会另外起一个隐藏的 PowerShell（没有 cwd），这里只记录请求，不真的执行。
      return {
        resolveExecutable: async (command) => command,
        spawn: (spec) => {
          const argv = Array.isArray(spec.argv) ? spec.argv : []
          if (/powershell(\.exe)?$/i.test(argv[0] ?? '')) {
            helperSpawns.push(spec)
            return {
              collected: { stdout: emptyStream(), stderr: emptyStream() },
              done: Promise.resolve({ exitCode: 0, signal: null }),
              terminate: () => {},
            }
          }
          const cwd = typeof spec.cwd === 'string' ? spec.cwd : ''
          const inRust = cwd.includes('rust')
          const inFrontend = cwd.includes('frontend')
          const stdout = inRust
            ? [
              '# branch.oid 19d4f9a8018f5b473c0d84a5e9b8148d84fd1203',
              '# branch.head master',
              '# branch.upstream origin/master',
              '# branch.ab +2 -1',
              '1 .M N... 100644 100644 100644 f328e4d9 src.rs',
              '? untracked.txt',
            ].join('\n')
            : ''
          // frontend：脚本化的场景里，未出生的分支让 git 以非零退出，于是走到了读 HEAD 的兜底；
          // java 干脆没有仓库，永远到不了 git。
          const exitCode = inFrontend ? 128 : inRust ? 0 : 1
          return {
            collected: { stdout: { readFrom: () => ({ text: stdout, nextOffset: stdout.length, lossy: false }) } },
            done: Promise.resolve({ exitCode, signal: null }),
            terminate: () => {},
          }
        },
      }
    }
    return undefined
  },
}

apply(ctx)
if (!route) throw new Error('route was not registered')

/** 最小响应替身，记录 handler 写出去的内容。 */
function response() {
  return {
    statusCode: 0,
    headers: {},
    setHeader(name, value) { this.headers[name] = value },
    end(body) { this.body = body },
  }
}

async function call(pathname, method = 'GET', headers = { 'sec-fetch-site': 'same-origin' }, address = '127.0.0.1') {
  const res = response()
  await route.handler({ url: pathname, method, headers, socket: { remoteAddress: address } }, res)
  return res
}

const ok = await call('/dsh-sidebar-refined/state')
console.log('route:', route.kind, route.path)
console.log('status:', ok.statusCode)
console.log(JSON.stringify(JSON.parse(ok.body), null, 2))

for (const [label, pathname, method, headers, address] of [
  ['wrong path', '/dsh-sidebar-refined/other', 'GET', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1'],
  ['post', '/dsh-sidebar-refined/state', 'POST', { 'sec-fetch-site': 'same-origin' }, '127.0.0.1'],
  ['remote peer', '/dsh-sidebar-refined/state', 'GET', { 'sec-fetch-site': 'same-origin' }, '10.0.0.5'],
  ['other site', '/dsh-sidebar-refined/state', 'GET', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, '127.0.0.1'],
]) {
  const res = await call(pathname, method, headers, address)
  console.log(`${label}: ${res.statusCode}`)
}

console.log('fixtures present:', workspaces.map((workspace) => `${workspace.id}=${existsSync(workspace.path)}`).join(' '))

// 默认设置开着「启动时最大化窗口」，所以 apply() 之后应该有一笔辅助进程请求；解码它传的脚本，
// 确认交给 PowerShell 的确实是最大化那一套调用（EncodedCommand 是 UTF-16LE 的 base64）。
const helper = helperSpawns[0]
const helperScript = helper ? Buffer.from(helper.argv.at(-1) ?? '', 'base64').toString('utf16le') : ''
console.log(
  'startup helper:',
  `spawns=${helperSpawns.length}`,
  `argv=${helper ? helper.argv.slice(1, 6).join(' ') : '(none)'}`,
  `maximize=${helperScript.includes('SetWindowVisualState') && helperScript.includes('Maximized')}`,
)

