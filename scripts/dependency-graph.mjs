// Writes the dependency graph of the packages (a Mermaid diagram by layer, and a table) into docs/DEPENDENCIES.md,
// between the markers. The graph comes from the run-time dependencies in the package.json files, and the layers from
// LAYERS below. It fails when a package has no layer, or depends on a package in a higher layer.
// Usage: node scripts/dependency-graph.mjs [--check]
//   --check: fails when the page is not up to date (run the script without it to update the page)
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const page = join(root, 'docs/DEPENDENCIES.md')
const begin = '<!-- dependency-graph:begin -->'
const end = '<!-- dependency-graph:end -->'
const scope = '@catalyst-ts/'

const { workspaces } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
/** Package name (without the scope) → its catalyst dependencies, and its optional catalyst peers. */
const packages = new Map()
for (const workspace of workspaces) {
  const pkg = JSON.parse(readFileSync(join(root, workspace, 'package.json'), 'utf8'))
  if (pkg.private === true) {
    continue
  }
  const ours = (deps) =>
    Object.keys(deps ?? {})
      .filter((name) => name.startsWith(scope))
      .map((name) => name.slice(scope.length))
      .sort()
  packages.set(pkg.name.slice(scope.length), { deps: ours(pkg.dependencies), peers: ours(pkg.peerDependencies) })
}
const names = [...packages.keys()].sort()

/** All the packages that a package reaches through its dependencies. */
function reach(name, seen = new Set()) {
  for (const dep of packages.get(name)?.deps ?? []) {
    if (!seen.has(dep)) {
      seen.add(dep)
      reach(dep, seen)
    }
  }
  return seen
}

/** The dependencies without the edges that another path already gives (the transitive reduction). */
function direct(name) {
  const deps = packages.get(name).deps
  return deps.filter((dep) => !deps.some((other) => other !== dep && reach(other).has(dep)))
}

/**
 * The layers of the architecture, from the bottom. A package depends only on packages in its own layer or in a lower
 * layer; the check fails otherwise. A new package must get a layer here.
 */
const LAYERS = [
  {
    name: 'Foundation',
    about: 'cross-cutting: the context of an event, tracing, logging and the principal, which every kind of work uses',
    packages: ['async-context', 'trace-context', 'logger-api', 'principal-api'],
  },
  {
    name: 'Models',
    about: 'one model for each kind of interaction: HTTP, messages and MCP',
    packages: ['http-api', 'messages-api', 'mcp-api'],
  },
  {
    name: 'Components',
    about: 'the building blocks of a service, which run the same on every runtime',
    packages: [
      'filters',
      'registry',
      'stereotypes',
      'repository',
      'audit',
      'cache',
      'runtime',
      'http-controller',
      'messages-controller',
    ],
  },
  {
    name: 'Adapters',
    about: 'the connections to a platform or to an external API',
    packages: ['runtime-node', 'runtime-lambda', 'runtime-cloudflare', 'otel'],
  },
]

/** The index of the layer of a package. */
const layers = new Map(LAYERS.flatMap((layer, index) => layer.packages.map((name) => [name, index])))
const problems = []
for (const name of names) {
  if (!layers.has(name)) {
    problems.push(`'${name}' has no layer: add it to LAYERS in scripts/dependency-graph.mjs`)
  }
}
for (const name of layers.keys()) {
  if (!packages.has(name)) {
    problems.push(`'${name}' is in LAYERS, but it is not a package`)
  }
}
for (const name of names) {
  for (const dep of packages.get(name).deps) {
    if ((layers.get(dep) ?? 0) > (layers.get(name) ?? 0)) {
      const of = (n) => LAYERS[layers.get(n)].name
      problems.push(`'${name}' (${of(name)}) depends on '${dep}' (${of(dep)}), a higher layer`)
    }
  }
}
if (problems.length > 0) {
  for (const problem of problems) {
    console.error(problem)
  }
  process.exit(1)
}
const layer = (name) => layers.get(name)

const id = (name) => name.replaceAll('-', '_')
const lines = ['```mermaid', 'flowchart TD']
// From the top layer down, so that the arrows point down to the dependencies
for (let n = LAYERS.length - 1; n >= 0; n--) {
  lines.push(`  subgraph layer${n + 1}["${n + 1}. ${LAYERS[n].name}"]`, '    direction LR')
  for (const name of names.filter((name) => layer(name) === n)) {
    lines.push(`    ${id(name)}["${name}"]`)
  }
  lines.push('  end')
}
// Every layer uses Foundation, so an arrow into Foundation goes from the layer, not from each package: the table has
// the packages
const FOUNDATION = 0
const usesFoundation = new Set()
for (const name of names) {
  for (const dep of direct(name)) {
    if (layer(dep) === FOUNDATION && layer(name) !== FOUNDATION) {
      usesFoundation.add(layer(name))
    } else {
      lines.push(`  ${id(name)} --> ${id(dep)}`)
    }
  }
  for (const peer of packages.get(name).peers) {
    lines.push(`  ${id(name)} -.->|optional peer| ${id(peer)}`)
  }
}
for (const n of [...usesFoundation].sort((x, y) => y - x)) {
  lines.push(`  layer${n + 1} --> layer${FOUNDATION + 1}`)
}
lines.push('```', '')
for (const [index, { name, about }] of LAYERS.entries()) {
  lines.push(`${index + 1}. **${name}:** ${about}.`)
}
lines.push('')
lines.push('| Package | Layer | Depends on (all direct dependencies) | Used by |')
lines.push('| ------- | ----- | ------------------------------------ | ------- |')
for (const name of [...names].sort((a, b) => layer(a) - layer(b) || a.localeCompare(b))) {
  const deps = packages.get(name).deps
  const users = names.filter((other) => packages.get(other).deps.includes(name))
  const list = (items) => (items.length === 0 ? '–' : items.map((item) => `\`${item}\``).join(', '))
  const label = `${layer(name) + 1}. ${LAYERS[layer(name)].name}`
  lines.push(`| [\`${name}\`](../modules/${name}) | ${label} | ${list(deps)} | ${list(users)} |`)
}

/** The `Follows` line of the Purpose section of a package README, on one line. */
function follows(name) {
  const readme = readFileSync(join(root, 'modules', name, 'README.md'), 'utf8')
  const match = /^- \*\*Follows:\*\* ([\s\S]*?)(?=\n- \*\*|\n\n)/m.exec(readme)
  if (match === null) {
    console.error(`modules/${name}/README.md has no '- **Follows:**' line in its Purpose section`)
    process.exit(1)
  }
  return match[1].replace(/\s+/g, ' ').trim()
}
lines.push('', '### What each package follows', '')
lines.push('The `Follows` line of the Purpose section of each README: what makes the package change.', '')
for (const name of names) {
  lines.push(`- [\`${name}\`](../modules/${name}#purpose): ${follows(name)}`)
}
const generated = lines.join('\n')

const current = readFileSync(page, 'utf8')
const from = current.indexOf(begin)
const to = current.indexOf(end)
if (from === -1 || to === -1) {
  console.error(`docs/DEPENDENCIES.md has no '${begin}' and '${end}' markers`)
  process.exit(1)
}
const updated = `${current.slice(0, from + begin.length)}\n\n${generated}\n\n${current.slice(to)}`
// Biome pads the cells of the table, so compare without the padding
const normalize = (text) => text.replace(/-{3,}/g, '---').replace(/[ \t]+/g, ' ')
if (process.argv.includes('--check')) {
  if (normalize(updated) !== normalize(current)) {
    console.error('docs/DEPENDENCIES.md is not up to date: run npm run docs:graph')
    process.exit(1)
  }
  console.log(`docs/DEPENDENCIES.md is up to date (${names.length} packages)`)
} else {
  writeFileSync(page, updated)
  execFileSync('npx', ['biome', 'format', '--write', page], { cwd: root, stdio: 'ignore' })
  console.log(`docs/DEPENDENCIES.md updated (${names.length} packages)`)
}
