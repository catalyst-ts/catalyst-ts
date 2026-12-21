# @catalyst-ts/security-principal

The security principal of a request or message: identity and authentication types that do not depend on the
authentication method, mappers from verified JWT claims and SAML assertions, guards, login policies and a login policy
filter.

## Purpose

- **Owns:** the principal of a request or message, as a model that does not depend on the authentication method:
  identity types, the mappers from verified credentials, guards, login policies and their filter, and the log-safe form.
- **Follows:** a principal model that does not depend on the method. Each mapper follows its method: the JWT and OIDC
  claims (RFC 7519, OpenID Connect), RFC 8693 for the actor, the SAML 2.0 assertion, and the IAM caller identity and
  client certificates in the runtime adapters.
- **Not here:** the check of a credential (the signature, issuer, audience and expiry of a token, a SAML signature, a
  password): a gateway or a library does it before the mapper. The mappers of a platform are in its runtime adapter.

## Install

```sh
npm install @catalyst-ts/security-principal
```

## Example

```ts
import { hasRoles, parseJwtPrincipal, requireAuthenticated, toLogSafePrincipal } from '@catalyst-ts/security-principal'

// Claims from a verified token
const principal = parseJwtPrincipal({ sub: 'ann', roles: ['orders.write'] }, { method: 'OIDC' })

console.log(requireAuthenticated(principal), hasRoles(principal, 'orders.write'))
console.log(toLogSafePrincipal(principal))
```

## Authentication methods

Authentication has three steps, and this package does only the last one:

1. Get the credential: a header, a cookie, a client certificate, or the context of a gateway.
2. Verify it: a gateway (API Gateway, Cloudflare Access), or a library such as `jose` for a JWT.
3. Map the verified data to a `SecurityPrincipal`.

| Method                                | Mapper                                                  |
| ------------------------------------- | ------------------------------------------------------- |
| JWT, OIDC, OAuth 2.0                  | `parseJwtPrincipal(claims)`                             |
| SAML 2.0                              | `parseSamlPrincipal(assertion)`                         |
| API Gateway (JWT, Cognito, IAM, mTLS) | `parseLambdaPrincipal(event)` of `runtime-lambda`       |
| Cloudflare mTLS, Cloudflare Access    | `parseWorkerPrincipal(request)`, `parseAccessPrincipal` |
| Basic, API key, others                | Build the principal in your code                        |

The list of methods is open: `authentication.method` is a known method (`JWT`, `OIDC`, `SAML`, `IAM`, `mTLS`,
`ApiKey`, `Basic` and others) or any other name. `authentication.issuer` is the party that verified the identity: a
subject id is unique only for one issuer, so with more than one issuer, compare the issuer and the subject id
together.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
