/**
 * Local smoke test for the client half. There is no browser here, so this drives the module the
 * way the Module Loader does — capture factory(require), call apply(ctx) with stub slots/locale,
 * then resolve the registered components into a small element tree and inspect the result.
 * It proves the components' logic and data plumbing; it cannot prove how they look.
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
module.apply({
  get: (name) => (name === 'locale' ? localeStub : undefined),
  slots: {
    inject: (key, callback) => callback(),
    register: (definition, Component) => { registered.push({ definition, Component }); return () => {} },
  },
})
console.log('locale ns:', boundNamespace, 'dicts:', dicts.join(','))
console.log('seats:', registered.map((entry) => `${entry.definition.name}#${entry.definition.id}@${entry.definition.order}`).join(' | '))

/** Resolve an element tree through function components, the way a renderer would. */
function render(node) {
  if (node === null || node === undefined || node === false) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(render).filter((child) => child !== null)
  if (typeof node.type === 'function') return render(node.type(node.props))
  return { tag: node.type, props: node.props, children: node.children.map(render).filter((child) => child !== null) }
}

/** All text under a rendered tree. */
function textOf(tree) {
  if (tree === null) return ''
  if (typeof tree === 'string') return tree
  if (Array.isArray(tree)) return tree.map(textOf).join(' ')
  return textOf(tree.children ?? [])
}

/** Find the first node carrying a class name. */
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

const seat = (name) => registered.find((entry) => entry.definition.name === name).Component
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Mounting a seat is what starts the poll, so the first paint has no data yet — exactly like the
// real sidebar. Warm it, let the fetch land, then inspect the steady state.
render(shim.createElement(seat('sidebar.footer.action'), {}))
await wait(30)

// The stylesheet must contain the scoped rules.
const styleTree = render(shim.createElement(seat('sidebar.footer.action'), {}))
if (styleTree.tag !== 'style') throw new Error('style host did not render a <style>: ' + styleTree.tag)
const css = styleTree.children[0]
for (const required of ['[data-sidebar-list-area]', 'rowQuickActions', ':has(', 'refined-breathe', '@media (prefers-reduced-motion: reduce)']) {
  if (!css.includes(required)) throw new Error('stylesheet is missing ' + required)
}
console.log('stylesheet bytes:', css.length)

// Generated per-workspace badge rules: the kind chip and the git summary on the header row.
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

// Hover card content.
const hover = seat('sidebar.session.row.hover')
const hoverTree = render(shim.createElement(hover, { sessionId: 's1' }))
console.log('hover s1:', textOf(hoverTree).replace(/\s+/g, ' ').trim())
const unknown = render(shim.createElement(hover, { sessionId: 'nope' }))
console.log('hover unknown:', unknown)

// Failure path: a missing host route keeps the previous badge rules instead of dropping them.
mode = 'failing'
const failing = render(shim.createElement(seat('sidebar.footer.action'), {}))
const failingCss = failing.children[0]
console.log('rules while route fails:', failingCss.includes('[data-row-key="workspace:w1"]::after'))
console.log('visibility listeners after mount:', listeners.size)

process.exit(0)


