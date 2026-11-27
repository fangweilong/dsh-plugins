// 把 app.asar 里的任意文件或目录导出到本地路径，因为裸 Node 读不了 asar 归档。
// 输入取自环境变量：ASAR_SRC（归档内的路径）、ASAR_DST（本地输出文件）。
const fs = require('fs')

const src = process.env.ASAR_SRC
const dst = process.env.ASAR_DST
const out = []
try {
  const stat = fs.statSync(src)
  out.push(String(stat.size))
  if (stat.isDirectory()) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = dir + '/' + entry.name
        if (entry.isDirectory()) walk(full)
        else out.push(full + ' ' + fs.statSync(full).size)
      }
    }
    walk(src)
  } else {
    out.push(fs.readFileSync(src, 'utf8'))
  }
} catch (error) {
  out.push('ERROR ' + (error && error.message))
}
fs.writeFileSync(dst, out.join('\n'), 'utf8')
