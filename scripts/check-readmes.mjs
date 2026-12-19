// Type checks and runs the TypeScript examples of the READMEs, so they stay correct.
// Usage: node scripts/check-readmes.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const out = join(root, '.readme-check')
rmSync(out, { recursive: true, force: true })
mkdirSync(out)

const readmes = [
  'README.md',
  ...readdirSync(join(root, 'modules')).map((name) => join('modules', name, 'README.md')),
].filter((path) => {
  try {
    readFileSync(join(root, path))
    return true
  } catch {
    return false
  }
})

const files = []
for (const path of readmes) {
  const text = readFileSync(join(root, path), 'utf8')
  let index = 0
  for (const match of text.matchAll(/```ts\n([\s\S]*?)```/g)) {
    const name = `${path.replaceAll('/', '_').replace('.md', '')}_${index++}.ts`
    // export {} makes each example a module, so top-level await works and names do not clash
    writeFileSync(join(out, name), `${match[1]}\nexport {}\n`)
    files.push(name)
  }
}

writeFileSync(
  join(out, 'tsconfig.json'),
  JSON.stringify({ extends: '../tsconfig.test.json', include: ['*.ts'], compilerOptions: { noEmit: true } }),
)
try {
  execFileSync('npx', ['tsc', '-p', join(out, 'tsconfig.json')], { stdio: 'inherit', cwd: root })
  for (const name of files) {
    console.log(`--- ${name}`)
    execFileSync(process.execPath, ['--conditions=catalyst-source', join(out, name)], { stdio: 'inherit', cwd: root })
  }
  console.log(`${files.length} README examples are correct`)
} finally {
  rmSync(out, { recursive: true, force: true })
}
