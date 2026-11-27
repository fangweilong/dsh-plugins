// 列出 app.asar 内某个目录下的文件（裸 Node 没有 asar 支持，所以要用 Electron 二进制以 Node 模式跑这个文件）。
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
