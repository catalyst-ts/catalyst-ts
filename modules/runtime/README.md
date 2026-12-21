# @catalyst-ts/runtime

Runtime helpers for functions and services: a deferred once-only startup, typed configuration from the environment,
and lazy tokens for secrets. `@catalyst-ts/runtime/testing` has test doubles.

## Purpose

- **Owns:** the runtime-neutral helpers of functions and services: a once-only startup, typed configuration from the
  environment, lazy secrets, and the scheduled handler.
- **Follows:** no external standard: what all the runtime adapters need.
- **Not here:** the APIs of one platform (`runtime-node`, `runtime-lambda`, `runtime-cloudflare`).

## Install

```sh
npm install @catalyst-ts/runtime
```

## Example

```ts
import { createCachedToken, defineConfig, resolveToken, startup } from '@catalyst-ts/runtime'

const settings = defineConfig((env) => ({
  region: env.string('REGION', 'eu-west-1'),
  maxItems: env.int('MAX_ITEMS', 100),
}))

// Loaded on first use, then kept for 5 minutes
const apiKey = createCachedToken(async () => 'secret-from-a-vault', { ttlMs: 5 * 60_000 })

// Runs once, on the first call, also when calls overlap
const app = startup(async () => ({ region: settings().region, key: await resolveToken(apiKey) }))

console.log((await app()).region, settings().maxItems)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
