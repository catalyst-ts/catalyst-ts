// Sets one version on all packages, and the ranges of their @catalyst-ts/* dependencies to ^version.
// Usage: node scripts/set-version.mjs 0.2.0         then run npm install to update package-lock.json
//        node scripts/set-version.mjs --check 0.2.0  fails when a package has another version
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const args = process.argv.slice(2)
const check = args[0] === '--check'
const version = check ? args[1] : args[0]
if (version === undefined || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Invalid version: '${version}'`)
  process.exit(1)
}

const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
let wrong = 0
for (const workspace of workspaces) {
  const path = join(root, workspace, 'package.json')
  const pkg = JSON.parse(readFileSync(path, 'utf8'))
  // A private workspace (an example) keeps its own version, and gets the new version of the packages
  if (check) {
    if (pkg.private !== true && pkg.version !== version) {
      console.error(`${pkg.name} has version '${pkg.version}', not '${version}'`)
      wrong++
    }
    continue
  }
  if (pkg.private !== true) {
    pkg.version = version
  }
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    for (const name of Object.keys(pkg[field] ?? {})) {
      if (name.startsWith('@catalyst-ts/')) {
        pkg[field][name] = `^${version}`
      }
    }
  }
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`)
  console.log(pkg.private === true ? `${pkg.name}: dependencies ^${version}` : `${pkg.name} ${version}`)
}
process.exit(wrong === 0 ? 0 : 1)
