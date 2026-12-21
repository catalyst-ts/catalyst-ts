// Checks the dependency rule of the packages (see "Dependencies" in the README):
// - dependencies: only @catalyst-ts/* packages; a third-party package is never installed with ours.
// - peerDependencies: a third-party package is optional (peerDependenciesMeta), unless the package cannot run
//   without it; such a package is on the allowlist below, and users opt in by installing that package.
// - optionalDependencies: none.
// Usage: node scripts/check-dependencies.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Packages that need a third-party peer to run at all: package name → the required peers. */
const REQUIRED_PEERS = {
  // The bridge exists to call the OpenTelemetry API
  '@catalyst-ts/otel': ['@opentelemetry/api'],
}

const root = new URL('..', import.meta.url).pathname
const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const ours = (name) => name.startsWith('@catalyst-ts/')
const problems = []
let count = 0

for (const workspace of workspaces) {
  const pkg = JSON.parse(readFileSync(join(root, workspace, 'package.json'), 'utf8'))
  if (pkg.private === true) {
    continue
  }
  count++
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    if (!ours(name)) {
      problems.push(`${pkg.name}: '${name}' is a dependency; make it an optional peer dependency`)
    }
  }
  for (const name of Object.keys(pkg.optionalDependencies ?? {})) {
    problems.push(`${pkg.name}: '${name}' is an optional dependency; make it an optional peer dependency`)
  }
  for (const name of Object.keys(pkg.peerDependencies ?? {})) {
    const optional = pkg.peerDependenciesMeta?.[name]?.optional === true
    if (!ours(name) && !optional && !(REQUIRED_PEERS[pkg.name] ?? []).includes(name)) {
      problems.push(`${pkg.name}: the peer dependency '${name}' must be optional (peerDependenciesMeta)`)
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(problem)
  }
  process.exit(1)
}
console.log(`${count} packages follow the dependency rule`)
