// Checks each package as npm consumers get it: publint (package.json, exports, files) and arethetypeswrong (types
// for each export, ESM only). Run `npm run build` first.
// Usage: node scripts/check-packages.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const bin = (name) => join(root, 'node_modules', '.bin', name)

let failed = 0
let count = 0
for (const workspace of workspaces) {
  const dir = join(root, workspace)
  const { name, private: isPrivate } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  // A private workspace (an example) is not published
  if (isPrivate === true) {
    continue
  }
  count++
  for (const [tool, args] of [
    ['publint', ['--strict']],
    ['attw', ['--pack', '.', '--profile', 'esm-only', '--format', 'ascii']],
  ]) {
    try {
      execFileSync(bin(tool), args, { cwd: dir, stdio: 'pipe' })
    } catch (error) {
      failed++
      console.error(`✗ ${name}: ${tool}\n${error.stdout ?? ''}${error.stderr ?? ''}`)
    }
  }
  console.log(`✓ ${name}`)
}
if (failed > 0) {
  console.error(`${failed} package checks failed`)
  process.exit(1)
}
console.log(`${count} packages are correct for npm consumers`)
