// Lists files under a directory inside app.asar (no asar support in plain Node, so run this file with the Electron binary in Node mode).
const fs = require('fs')
const path = require('path')

const base = process.argv[2]
if (!base) {
  console.error('usage: ls-asar.js <absolute dir>')
  process.exit(1)
}
if (!fs.existsSync(base)) {
  console.error('missing: ' + base)
  process.exit(2)
}
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else console.log(full.split(path.sep).join('/').slice(base.length + 1), fs.statSync(full).size)
  }
}
walk(base)
