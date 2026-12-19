// Writes the release notes for a tag in Markdown, from the commit messages since the previous v* tag.
// Breaking changes are commits with "!" before the colon (feat!: ...) or "BREAKING CHANGE:" in the body.
// Usage: node scripts/release-notes.mjs v0.2.0 [--repo owner/name]
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const tag = args[0]
const repoIndex = args.indexOf('--repo')
const repo = repoIndex === -1 ? undefined : args[repoIndex + 1]
if (tag === undefined || !tag.startsWith('v')) {
  console.error(`Invalid tag: '${tag}'`)
  process.exit(1)
}

const git = (...gitArgs) => execFileSync('git', gitArgs, { encoding: 'utf8' })

// The newest v* tag that is an ancestor of this tag, other than the tag itself
function previousTag() {
  try {
    return execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*', `${tag}^`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}

const previous = previousTag()
const range = previous === undefined ? tag : `${previous}..${tag}`
const separator = '\u001e'
const commits = git('log', '--no-merges', `--format=%h%x1f%s%x1f%b${separator}`, range)
  .split(separator)
  .map((entry) => entry.trim())
  .filter((entry) => entry !== '')
  .map((entry) => {
    const [hash, subject, body = ''] = entry.split('\u001f')
    const match = /^(\w+)(?:\(([^)]*)\))?(!)?: (.+)$/.exec(subject)
    return {
      hash,
      type: match?.[1],
      scope: match?.[2],
      description: match?.[4] ?? subject,
      breaking: match?.[3] === '!' || /^BREAKING[ -]CHANGE:/m.test(body),
    }
  })

const sections = [
  { title: 'Breaking changes', test: (commit) => commit.breaking },
  { title: 'Features', test: (commit) => commit.type === 'feat' },
  { title: 'Fixes', test: (commit) => commit.type === 'fix' },
  { title: 'Performance', test: (commit) => commit.type === 'perf' },
]

const lines = []
const listed = new Set()
for (const section of sections) {
  const items = commits.filter((commit) => !listed.has(commit) && section.test(commit))
  if (items.length === 0) {
    continue
  }
  lines.push(`## ${section.title}`, '')
  for (const commit of items) {
    listed.add(commit)
    const scope = commit.scope === undefined ? '' : `**${commit.scope}:** `
    lines.push(`- ${scope}${commit.description} (${commit.hash})`)
  }
  lines.push('')
}

const others = commits.length - listed.size
if (others > 0) {
  lines.push(`${others} other ${others === 1 ? 'commit' : 'commits'} (refactoring, tests, documentation, build).`, '')
}
if (repo !== undefined) {
  lines.push(
    previous === undefined
      ? `**Commits:** https://github.com/${repo}/commits/${tag}`
      : `**Full changelog:** https://github.com/${repo}/compare/${previous}...${tag}`,
  )
}

process.stdout.write(`${lines.join('\n').trimEnd()}\n`)
