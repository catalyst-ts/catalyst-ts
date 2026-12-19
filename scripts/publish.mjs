// Publishes each workspace package whose version is not on npm yet, so a failed release can run again.
// Usage: node scripts/publish.mjs [--dry-run]
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const dryRun = process.argv.includes('--dry-run')
const registry = 'https://registry.npmjs.org/'
const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function published(name, version) {
  try {
    execFileSync('npm', ['view', `${name}@${version}`, 'version', '--registry', registry], { stdio: 'pipe' })
    return true
  } catch {
    return false
  }
}

for (const workspace of workspaces) {
  const { name, version, private: isPrivate } = JSON.parse(readFileSync(join(root, workspace, 'package.json'), 'utf8'))
  if (isPrivate === true) {
    continue
  }
  if (published(name, version)) {
    console.log(`${name}@${version} is on npm already`)
    continue
  }
  const args = ['publish', '--workspace', workspace, '--access', 'public', '--registry', registry]
  if (dryRun) {
    args.push('--dry-run')
  }
  console.log(`Publishing ${name}@${version}`)
  execFileSync('npm', args, { stdio: 'inherit', cwd: root })
}
