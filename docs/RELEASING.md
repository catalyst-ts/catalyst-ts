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

3. The workflow checks that the tag matches the package versions, runs `npm run check`, and publishes each package
   whose version is not on npm yet. If it fails part of the way, fix the problem and run the workflow again: the
   packages that are on npm already are skipped.

Before 1.0.0, a breaking change increases the minor version (0.1.x to 0.2.0), because `^0.1.0` does not accept
`0.2.0`.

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

On GitHub, the `npm` environment (Settings → Environments) can require an approval before the workflow publishes.
