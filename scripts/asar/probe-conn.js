// Locate the client bundle that owns HTTP auth: probe candidate packages, report which lib/client.js exist
// and which of them mention token/authorize/authenticatedUrl. ASAR_DST = output file.
const fs = require('fs')
const path = require('path')

const root = 'C:\\apps\\dsh\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai'
const candidates = [
  'dsh-client-connection', 'dsh-client-api', 'dsh-client-ui-conversation', 'dsh-client-ui-shell',
  'dsh-shell', 'dsh-client-modules', 'dsh-client-ui-sidebar', 'dsh-client-ui-primitives',
  'dsh-client-ui-workspace', 'dsh-host-connection', 'dsh-host-webserver', 'dsh-client-ui-layout',
  'dsh-client-remote', 'dsh-client-store', 'dsh-access',
]
const out = []
for (const name of candidates) {
  const pkgJson = path.join(root, name, 'package.json')
  let version = '?'
  try { version = JSON.parse(fs.readFileSync(pkgJson, 'utf8')).version } catch { out.push(`!! ${name}: no package.json`); continue }
  const entries = fs.readdirSync(path.join(root, name)).join(',')
  out.push(`== ${name}@${version}  [${entries}]`)
  for (const rel of ['lib/client.js', 'src/client/index.ts', 'lib/index.js']) {
    const file = path.join(root, name, rel)
    let text
    try { text = fs.readFileSync(file, 'utf8') } catch { continue }
    out.push(`   ${rel}: ${text.length}B`)
    for (const probe of ['token', 'authenticatedUrl', 'authorization', 'x-dsh']) {
      const count = text.split(probe).length - 1
      if (count) out.push(`     "${probe}" x${count}`)
    }
  }
}
fs.writeFileSync(process.env.ASAR_DST, out.join('\n'), 'utf8')
