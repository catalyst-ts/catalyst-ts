# Releasing

All packages have the same version, and their `@catalyst-ts/*` dependencies use `^<version>`. The release workflow
(`.github/workflows/release.yml`) publishes them to npm with
[trusted publishing](https://docs.npmjs.com/trusted-publishers): GitHub Actions gets a short-lived OIDC token, so
there is no npm token in the repository, and npm adds provenance to each package.

## Make a release

1. Set the version on all packages, and update the lock file:

   ```sh
   node scripts/set-version.mjs 0.2.0
   npm install
   npm run check
   ```

2. Commit, push to `main`, and push a tag on that commit:

   ```sh
   git commit -am "chore: release 0.2.0"
   git push origin main
   git tag v0.2.0
   git push origin v0.2.0
   ```

3. The workflow checks that the tag matches the package versions, runs `npm run check` and the package checks, and
   publishes each package whose version is not on npm yet. If it fails part of the way, fix the problem and run the
   workflow again: the packages that are on npm already are skipped.

4. When all packages are on npm, the workflow creates a GitHub Release for the tag. `scripts/release-notes.mjs` writes
   the notes from the commit messages since the previous `v*` tag: breaking changes (`feat!:` or `BREAKING CHANGE:` in
   the body), features (`feat:`), fixes (`fix:`) and performance (`perf:`). Other commits are only counted. To see the
   notes before you push the tag:

   ```sh
   git tag v0.2.0
   node scripts/release-notes.mjs v0.2.0
   ```

Before 1.0.0, a breaking change increases the minor version (0.1.x to 0.2.0), because `^0.1.0` does not accept
`0.2.0`.

## Prereleases

A version with a prerelease part, such as `0.3.0-beta.1`, is published with the npm dist-tag `next`, and its GitHub
Release is marked as a prerelease. `npm install @catalyst-ts/filters` still gives the latest stable version. Users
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

3. In the GitHub Release of the bad version, add a line at the top that points to the fix.

## Tags

A repository ruleset (**Settings → Rules → Rulesets → Release tags**) protects the `v*` tags: only a repository admin
can create, move or delete them. So a release tag cannot be pushed by mistake, and a published tag stays on its commit.

## Set up trusted publishing (once for each package)

A package must exist on npm before it can trust a workflow. For a new package, publish its first version from your
computer:

```sh
npm publish --workspace modules/<name> --access public
```

Then on npmjs.com, open each package, **Settings → Trusted publishing**, and add a GitHub Actions publisher:

| Field             | Value         |
| ----------------- | ------------- |
| Organization      | `catalyst-ts` |
| Repository        | `catalyst-ts` |
| Workflow filename | `release.yml` |
| Environment       | `npm`         |

After that, set **Publishing access** to "Require two-factor authentication and disallow tokens", so only the
workflow can publish.

On GitHub, the `npm` environment (Settings → Environments) can require an approval before the workflow publishes. This
is off now. Turn it on when more people have write access to the repository.
