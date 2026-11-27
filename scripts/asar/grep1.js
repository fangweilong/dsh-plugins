// Regex probe over asar files: SEARCH = JS regex source; ASAR_SRC = ';'-separated file paths.
// Prints "<file>#<line>  <trimmed match line>" plus one line of left context when useful.
const fs = require('fs')

const pattern = new RegExp(process.env.SEARCH, 'g')
const out = []
for (const file of (process.env.ASAR_SRC || '').split(';').filter(Boolean)) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    out.push(`!! ${file}: ${error && error.message}`)
    continue
  }
  const lines = text.split(/\r?\n/)
  let hits = 0
  for (let i = 0; i < lines.length && hits < 40; i++) {
    const line = lines[i]
    pattern.lastIndex = 0
    if (!pattern.test(line)) continue
    hits++
    const trimmed = line.length > 320 ? line.slice(0, 320) + '…' : line
    out.push(`${file}#L${i + 1}  ${trimmed.trim()}`)
  }
  if (!hits) out.push(`-- ${file}: 0 matches`)
}
fs.writeFileSync(process.env.ASAR_DST, out.join('\n'), 'utf8')
