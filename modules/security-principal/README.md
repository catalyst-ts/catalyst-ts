# @catalyst-ts/security-principal

The security principal of a request or message: identity and authentication types, a parser for token claims,
guards and login policies. `@catalyst-ts/security-principal/filter` has a login policy filter.

## Install

```sh
npm install @catalyst-ts/security-principal
```

## Example

```ts
import { hasRoles, parsePrincipal, requireAuthenticated, toLogSafePrincipal } from '@catalyst-ts/security-principal'

// Claims from a verified token
const principal = parsePrincipal({ sub: 'ann', roles: ['orders.write'] }, { method: 'OIDC' })

console.log(requireAuthenticated(principal), hasRoles(principal, 'orders.write'))
console.log(toLogSafePrincipal(principal))
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
