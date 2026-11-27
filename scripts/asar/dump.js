// Dump any file or directory inside app.asar to a local path, because plain Node cannot read asar archives.
// Inputs come from environment variables: ASAR_SRC (path inside the archive), ASAR_DST (local output file).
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
