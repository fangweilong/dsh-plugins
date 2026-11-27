// app.asar 路径的非递归目录列表（裸 Node 能读 asar；那几个模式工具不行）。
// ASAR_SRC：目录，多个用 ';' 分隔。ASAR_DST：本地输出文件。条目按 "<kind> <size> <name>" 打印。
const fs = require('fs')

const dirs = (process.env.ASAR_SRC || '').split(';').filter(Boolean)
const out = []
for (const dir of dirs) {
  try {
    out.push('##### ' + dir + ' #####')
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      out.push((entry.isDirectory() ? 'dir  ' : 'file ') + ' ' + (entry.isDirectory() ? '-' : fs.statSync(dir + '/' + entry.name).size) + ' ' + entry.name)
    }
  } catch (error) {
    out.push('##### ' + dir + ' ERROR ' + (error && error.message) + ' #####')
  }
  out.push('')
}
fs.writeFileSync(process.env.ASAR_DST, out.join('\n'), 'utf8')
