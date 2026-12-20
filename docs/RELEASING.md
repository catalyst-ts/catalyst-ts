# Releasing

All packages have the same version, and their `@catalyst-ts/*` dependencies use `^<version>`. The release workflow
(`.github/workflows/release.yml`) publishes them to npm with
[trusted publishing](https://docs.npmjs.com/trusted-publishers): GitHub Actions gets a short-lived OIDC token, so
there is no npm token in the repository, and npm adds provenance to each package.

## The changelog

[`CHANGELOG.md`](../CHANGELOG.md) follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). People
write it, not a tool, because it is for the users of the packages:

- Add an entry under `## [Unreleased]` in the same commit as a change that users can see. Use the groups `Added`,
  `Changed`, `Deprecated`, `Removed`, `Fixed` and `Security`. Start the entry with the package name, without the
  `@catalyst-ts/` scope.
- Start a breaking change with **Breaking:**, and say what users must do.
- Do not add entries for refactoring, tests, CI or documentation that users do not read.

`npm run check:changelog` (part of `npm run check` and of CI) checks the format: the headings, the groups, the order of
the versions and the links at the end.

## Make a release

1. Set the version on all packages, update the lock file, and move the `Unreleased` changes to a section for the
   version, with today's date:

   ```sh
   node scripts/set-version.mjs 0.2.0
   npm install
   node scripts/changelog.mjs release 0.2.0
   npm run check
   ```

   Read the new section of `CHANGELOG.md` again: it becomes the GitHub Release notes.

2. Commit, push to `main`, and push a tag on that commit:

   ```sh
   git commit -am "chore: release 0.2.0"
   git push origin main
   git tag v0.2.0
   git push origin v0.2.0
   ```

3. The workflow checks that the tag matches the package versions and that `CHANGELOG.md` has a section for the
   version. Then it runs `npm run check` and the package checks, and publishes each package whose version is not on
   npm yet. If it fails part of the way, fix the problem and run the workflow again: the packages that are on npm
   already are skipped.

4. When all packages are on npm, the workflow creates a GitHub Release for the tag. Its notes are the section of the
   version in `CHANGELOG.md`. To see them before you push the tag:

   ```sh
   node scripts/changelog.mjs notes 0.2.0
   ```

Before 1.0.0, a breaking change increases the minor version (0.1.x to 0.2.0), because `^0.1.0` does not accept
`0.2.0`.

## Prereleases

A version with a prerelease part, such as `0.3.0-beta.1`, is published with the npm dist-tag `next`, and its GitHub
Release is marked as a prerelease. It gets its own section in `CHANGELOG.md`, as a release does. `npm install @catalyst-ts/filters` still gives the latest stable version. Users
install the prerelease with `npm install @catalyst-ts/filters@next`.

## Dry run

To test the workflow without a tag, open **Actions → Release → Run workflow** on GitHub, or:

```sh
gh workflow run release.yml --ref main
```

It runs all the checks and `npm publish --dry-run`, and it does not create a GitHub Release. Run it after you change
`release.yml` or the scripts that it calls.

## A bad release

npm does not let you replace a version. You can unpublish only in the first 72 hours, and the version number can never
be used again. So fix forward:

1. Mark the bad version, so that npm shows a warning when someone installs it:

   ```sh
   npm deprecate @catalyst-ts/filters@0.2.0 "Broken: use 0.2.1"
   ```

   Do this for each package of the release that has the problem.

2. Fix the problem, and release a patch version (0.2.1) as usual.

3. In `CHANGELOG.md`, add the fix under `Fixed` in the patch version. In the GitHub Release of the bad version, add a
   line at the top that points to the fix.

## Tags

A repository ruleset (**Settings → Rules → Rulesets → Release tags**) protects the `v*` tags: only a repository admin
can create, move or delete them. So a release tag cannot be pushed by mistake, and a published tag stays on its commit.

## Set up trusted publishing (once for each package)

A package must exist on npm before it can trust a workflow. For a new package, publish only a **placeholder** from
your computer: version `0.0.0-setup`, under the dist-tag `setup`:

```sh
npm version 0.0.0-setup --workspace modules/<name> --no-git-tag-version
npm run build
npm publish --workspace modules/<name> --access public --tag setup
git checkout modules/<name>/package.json package-lock.json
```

The registry gives the first version of a package the dist-tag `latest` too, whatever `--tag` says, and `latest`
cannot be removed. So until the next release, `npm install` of the new package gets the placeholder. A `0.0.0`
version tells users that it is not a release; the next release moves `latest` to the real version.

Never publish a real version from your computer. A package built from `main` can need features of other packages
that are not on npm yet: the release workflow publishes all packages of one commit together.

Then on npmjs.com, open each package, **Settings → Trusted publishing**, and add a GitHub Actions publisher:

| Field             | Value         |
| ----------------- | ------------- |
| Organization      | `catalyst-ts` |
| Repository        | `catalyst-ts` |
| Workflow filename | `release.yml` |
| Environment       | `npm`         |

Check **Allow `npm publish`** under _Allowed actions_: without it, the publisher can only stage a release, and the
workflow fails with `403 OIDC permission denied`.

After that, set **Publishing access** to "Require two-factor authentication and disallow tokens", so only the
workflow can publish.

On GitHub, the `npm` environment (Settings → Environments) can require an approval before the workflow publishes. This
is off now. Turn it on when more people have write access to the repository.
