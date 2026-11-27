/**
 * Repository check: every package under `packages/` must be a valid DSH plugin bundle.
 *
 * Checks the manifest contract (`dsh.bundle.patch`, `dsh.client`, `exports`), parses the locale
 * files, imports each half so a syntax error surfaces, and confirms the files the runtime needs
 * are actually listed in `files`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const packagesDir = join(root, 'packages')
const problems = []
const warnings = []
const rows = []

const readJSON = (path) => JSON.parse(readFileSync(path, 'utf8'))

for (const name of readdirSync(packagesDir)) {
  const dir = join(packagesDir, name)
  if (!existsSync(join(dir, 'package.json'))) {
    problems.push(`${name}: no package.json`)
    continue
  }
  const manifest = readJSON(join(dir, 'package.json'))
  const issues = []

  if (manifest.name !== name) issues.push(`manifest name "${manifest.name}" differs from directory "${name}"`)
  if (!manifest.dsh?.bundle?.patch) issues.push('missing dsh.bundle.patch')
  else if (!existsSync(join(dir, manifest.dsh.bundle.patch))) issues.push(`dsh.bundle.patch points at ${manifest.dsh.bundle.patch}, which does not exist`)
  if (!manifest.dsh?.client) issues.push('missing dsh.client')
  else {
    if (manifest.dsh.client.platform !== 'web') issues.push('dsh.client.platform must be "web"')
    if (!manifest.exports?.['./client']) issues.push('exports is missing "./client"')
  }
  if (!manifest.exports?.['.']) issues.push('exports is missing "."')
  if (!existsSync(join(dir, 'docs', 'DETAIL.md'))) issues.push('missing docs/DETAIL.md')
  if (!existsSync(join(dir, 'icon.svg'))) issues.push('missing icon.svg')

  const shipped = manifest.files ?? []
  for (const runtime of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg']) {
    if (existsSync(join(dir, runtime)) && !shipped.includes(runtime)) issues.push(`files does not list ${runtime}`)
  }

  const localeDir = join(dir, 'locale')
  if (existsSync(localeDir)) {
    for (const file of readdirSync(localeDir)) {
      if (!file.endsWith('.json')) continue
      try {
        const dict = readJSON(join(localeDir, file))
        if (!dict.meta?.title || !dict.meta?.description) issues.push(`locale/${file} needs meta.title and meta.description`)
      } catch (error) {
        issues.push(`locale/${file} is not valid JSON: ${error.message}`)
      }
    }
  } else {
    issues.push('missing locale/ directory')
  }

  // Importing each half is the only syntax check available here: the sandbox forbids spawning a
  // child `node --check`. The client half only needs the Module Loader stub to be importable; a
  // half that throws on import for any other reason is a warning, not a failure, because it may
  // legitimately need a runtime this script does not provide.
  for (const file of ['index.js', 'client.js']) {
    const path = join(dir, file)
    if (!existsSync(path)) continue
    globalThis.window = globalThis.window ?? { __ModuleLoader__: { load() {} } }
    try {
      await import(`${pathToFileURL(path).href}?check=${Date.now()}`)
    } catch (error) {
      if (error instanceof SyntaxError) issues.push(`${file} does not parse: ${error.message}`)
      else warnings.push(`${name}: ${file} threw on import (${error.message})`)
    }
  }

  rows.push(`${issues.length === 0 ? 'ok  ' : 'FAIL'} ${name}@${manifest.version ?? '0.0.0'}`)
  for (const issue of issues) problems.push(`${name}: ${issue}`)
}

if (rows.length === 0) problems.push('no packages found under packages/')

console.log(rows.join('\n'))
if (warnings.length > 0) console.log('\n' + warnings.join('\n'))
if (problems.length > 0) {
  console.error('\n' + problems.join('\n'))
  process.exitCode = 1
}
