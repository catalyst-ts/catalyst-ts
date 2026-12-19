// Works with CHANGELOG.md in the Keep a Changelog 1.1.0 format (https://keepachangelog.com/en/1.1.0/).
// Usage: node scripts/changelog.mjs lint                    checks the format; part of npm run check
//        node scripts/changelog.mjs release 0.2.0 [--date YYYY-MM-DD]
//                                                        moves the Unreleased changes to a section for the version
//        node scripts/changelog.mjs notes 0.2.0              prints the changes of a version, for the GitHub Release
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const repo = 'https://github.com/catalyst-ts/catalyst-ts'
const path = join(new URL('..', import.meta.url).pathname, 'CHANGELOG.md')
const kinds = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']
const versionPattern = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/
const headingPattern = /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?$/
const linkPattern = /^\[([^\]]+)\]: (\S+)$/

function fail(message) {
  console.error(`CHANGELOG.md: ${message}`)
  process.exit(1)
}

// Splits the file into the text before the first release section, the sections, and the link definitions
function parse(text) {
  const lines = text.trimEnd().split('\n')
  const sections = []
  const links = new Map()
  const intro = []
  for (const [index, line] of lines.entries()) {
    const link = linkPattern.exec(line)
    if (link !== null) {
      links.set(link[1].toLowerCase(), link[2])
      continue
    }
    const heading = headingPattern.exec(line)
    if (heading !== null) {
      sections.push({ name: heading[1], date: heading[2], line: index + 1, body: [] })
    } else if (line.startsWith('## ')) {
      fail(`line ${index + 1}: a release heading is '## [x.y.z] - YYYY-MM-DD' or '## [Unreleased]'`)
    } else if (sections.length === 0) {
      intro.push(line)
    } else {
      sections.at(-1).body.push(line)
    }
  }
  for (const section of sections) {
    while (section.body.at(-1) === '') {
      section.body.pop()
    }
  }
  return { intro, sections, links }
}

function format({ intro, sections, links }) {
  const parts = [intro.join('\n').trimEnd()]
  for (const section of sections) {
    const heading = section.date === undefined ? `## [${section.name}]` : `## [${section.name}] - ${section.date}`
    parts.push([heading, ...section.body].join('\n').trimEnd())
  }
  parts.push([...links].map(([name, url]) => `[${name}]: ${url}`).join('\n'))
  return `${parts.join('\n\n')}\n`
}

const hasChanges = (section) => section.body.some((line) => line.startsWith('- '))
const read = () => parse(readFileSync(path, 'utf8'))

function linkFor(sections, index) {
  const section = sections[index]
  const previous = sections[index + 1]
  if (section.name === 'Unreleased') {
    return previous === undefined ? `${repo}/commits/HEAD` : `${repo}/compare/v${previous.name}...HEAD`
  }
  return previous === undefined
    ? `${repo}/releases/tag/v${section.name}`
    : `${repo}/compare/v${previous.name}...v${section.name}`
}

function lint() {
  const changelog = read()
  const { intro, sections, links } = changelog
  if (intro[0] !== '# Changelog') {
    fail("the first line is '# Changelog'")
  }
  if (sections[0]?.name !== 'Unreleased' || sections[0].date !== undefined) {
    fail("the first section is '## [Unreleased]'")
  }
  const seen = new Set()
  for (const [index, section] of sections.entries()) {
    if (index > 0) {
      if (!versionPattern.test(section.name) || section.date === undefined) {
        fail(`line ${section.line}: a release heading is '## [x.y.z] - YYYY-MM-DD'`)
      }
      if (seen.has(section.name)) {
        fail(`line ${section.line}: version ${section.name} is in the file twice`)
      }
      const older = sections[index + 1]
      if (older !== undefined && older.date > section.date) {
        fail(`line ${section.line}: put the newest version first`)
      }
      if (!hasChanges(section)) {
        fail(`line ${section.line}: version ${section.name} has no changes`)
      }
    }
    seen.add(section.name)
    let kind
    let items = 0
    for (const line of [...section.body, '### end']) {
      if (line.startsWith('### ')) {
        if (kind !== undefined && items === 0) {
          fail(`${section.name}: the '### ${kind}' group is empty`)
        }
        kind = line.slice(4)
        items = 0
        if (kind !== 'end' && !kinds.includes(kind)) {
          fail(`${section.name}: '### ${kind}' is not one of ${kinds.join(', ')}`)
        }
      } else if (line.startsWith('- ')) {
        if (kind === undefined) {
          fail(`${section.name}: put each change under a group (${kinds.join(', ')})`)
        }
        items++
      }
    }
    const link = links.get(section.name.toLowerCase())
    const expected = linkFor(sections, index)
    if (link !== expected) {
      fail(`the link for [${section.name}] is '${link}', not '${expected}'`)
    }
  }
  for (const name of links.keys()) {
    if (!sections.some((section) => section.name.toLowerCase() === name)) {
      fail(`the link [${name}] has no section`)
    }
  }
  if (format(changelog) !== readFileSync(path, 'utf8')) {
    fail('use one empty line between blocks, and none at the end of a section')
  }
  const releases = sections.length - 1
  console.log(`CHANGELOG.md is correct (${releases} ${releases === 1 ? 'release' : 'releases'})`)
}

function release(version, date) {
  if (version === undefined || !versionPattern.test(version)) {
    fail(`invalid version: '${version}'`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    fail(`invalid date: '${date}'`)
  }
  const changelog = read()
  const { sections, links } = changelog
  const unreleased = sections[0]
  if (sections.some((section) => section.name === version)) {
    fail(`version ${version} is in the file already`)
  }
  if (!hasChanges(unreleased)) {
    fail('the Unreleased section has no changes to release')
  }
  sections.splice(1, 0, { name: version, date, body: unreleased.body })
  unreleased.body = []
  links.clear()
  for (const [index, section] of sections.entries()) {
    links.set(section.name.toLowerCase(), linkFor(sections, index))
  }
  writeFileSync(path, format(changelog))
  console.log(`CHANGELOG.md: the Unreleased changes are now version ${version} (${date})`)
}

function notes(version) {
  const { sections } = read()
  const index = sections.findIndex((section) => section.name === version)
  if (index < 1 || !hasChanges(sections[index])) {
    fail(`there is no section with changes for version ${version}: run node scripts/changelog.mjs release ${version}`)
  }
  const body = sections[index].body.join('\n').trim()
  const previous = sections[index + 1]
  const compare = previous === undefined ? '' : `\n\n**Full diff:** ${repo}/compare/v${previous.name}...v${version}`
  process.stdout.write(`${body}${compare}\n`)
}

const [command, version, ...rest] = process.argv.slice(2)
if (command === 'lint') {
  lint()
} else if (command === 'release') {
  const dateIndex = rest.indexOf('--date')
  release(version, dateIndex === -1 ? new Date().toISOString().slice(0, 10) : rest[dateIndex + 1])
} else if (command === 'notes') {
  notes(version)
} else {
  fail('usage: node scripts/changelog.mjs lint | release <version> [--date YYYY-MM-DD] | notes <version>')
}
