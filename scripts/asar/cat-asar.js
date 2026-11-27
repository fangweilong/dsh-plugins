// 把 app.asar 里的多个文件（或目录列表）拼成一个本地文本文件，好让 agent 用普通文件工具读到归档
// 内容（裸 Node 读不了 asar）。
// ASAR_SRC：归档内的路径，多个用 ';' 分隔。ASAR_DST：本地输出文件。
const fs = require('fs')

const srcs = (process.env.ASAR_SRC || '').split(';').filter(Boolean)
const dst = process.env.ASAR_DST
const out = []
const walk = (dir, base) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = dir + '/' + entry.name
    if (entry.isDirectory()) walk(full, base)
    else {
      out.push('\n===== ' + full.slice(base.length + 1) + ' =====\n')
      out.push(fs.readFileSync(full, 'utf8'))
    }
  }
}
for (const src of srcs) {
  try {
    const stat = fs.statSync(src)
    out.push('\n##### ' + src + ' (' + stat.size + ' bytes) #####\n')
    if (stat.isDirectory()) walk(src, src)
    else out.push(fs.readFileSync(src, 'utf8'))
  } catch (error) {
    out.push('\n##### ' + src + ' ERROR ' + (error && error.message) + ' #####\n')
  }
}
fs.writeFileSync(dst, out.join(''), 'utf8')
