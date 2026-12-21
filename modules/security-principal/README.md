# @catalyst-ts/security-principal

The security principal of a request or message: identity and authentication types, a parser for token claims,
guards, login policies and a login policy filter.

## Purpose

- **Owns:** the principal of a request or message: identity types, the parser for token claims, guards, login policies
  and their filter, and the log-safe form.
- **Follows:** the claims of JWT access tokens and ID tokens (RFC 7519, OAuth 2.0 and OpenID Connect).
- **Not here:** the check of a token (its signature, issuer, audience and expiry): the API gateway or the application
  does it before the parser.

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
