/**
 * Local smoke test for the host half. Runs the real route handler against a stub Cockpit context:
 * a fake registry over fixture directories and a subprocess stub backed by Node's own spawn.
 * Prints the JSON payload plus the status of several rejection cases.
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

let route = null
const ctx = {
  effect: (fn) => fn(),
  get(name) {
    if (name === 'webServer') return { register: (definition) => { route = definition; return () => {} }, getOrigin: () => 'http://127.0.0.1:8214' }
    if (name === 'workspaceRegistry') return { list: () => workspaces }
    if (name === 'subprocess') {
      // The DSH host runs subprocesses out of process; inside this sandbox Node cannot pipe a
      // child's stdio (spawn EPERM), so the stub replays the porcelain v2 output captured from the
      // fixture repository instead of executing git.
      return {
        resolveExecutable: async (command) => command,
        spawn: (spec) => {
          const inRust = spec.cwd.includes('rust')
          const inFrontend = spec.cwd.includes('frontend')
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
          // frontend: an unborn branch makes git exit non-zero in the scripted case, so the HEAD
          // fallback is exercised; java has no repository at all and never reaches git.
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

/** Minimal response double that records what the handler wrote. */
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

