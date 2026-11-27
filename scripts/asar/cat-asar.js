// Concatenates several files (or directory listings) from app.asar into one local text file, so the
// agent can read archive content with the normal file tools (plain Node cannot read asar).
// ASAR_SRC: ';'-separated paths inside the archive. ASAR_DST: local output file.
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
