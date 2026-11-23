// scripts/check-name.mjs
import { execSync } from 'node:child_process'
const old = ['s', 't', 'r', 'o', 'p'].join('')
const cmd = `git grep -n -i -I "${old}" -- . ":(exclude)package-lock.json"`
try {
  const out = execSync(cmd, { encoding: 'utf8' })
  console.error(out)
  console.error(`✘ Se encontraron apariciones del nombre anterior.`)
  process.exit(1)
} catch (e) {
  if (e.status === 1) { console.log('✔ 0 apariciones del nombre anterior'); process.exit(0) }
  throw e
}
