// Non-recursive directory listing for app.asar paths (plain Node can read asar; the pattern tools cannot).
// ASAR_SRC: ';'-separated directories. ASAR_DST: local output file. Entries print as "<kind> <size> <name>".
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
