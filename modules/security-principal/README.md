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
`ApiKey`, `Basic` and others) or any other name.

## The ids

A principal has three ids. Each one is a string, and this package gives it no format:

| Id                     | What it is                                   | Default of the mappers                             |
| ---------------------- | -------------------------------------------- | -------------------------------------------------- |
| `authentication.login` | The id that the issuer gave to who logged in | `sub`, the SAML `NameID`, the IAM ARN, the cert DN |
| `subject.id`           | The id of the identity in your application   | The login                                          |
| `authentication.id`    | The id of the session or the credential      | `jti` or `sid`, `SessionIndex`, access key, serial |

`authentication.issuer` is the party that verified the identity. A login is unique only for one issuer, so the login
and the issuer together (`login@issuer`) identify who logged in. One subject can have more than one login, for example
a person with a Kerberos login and a SAML login, or a service with a SPIFFE ID and an IAM role.

Each mapper takes the options `login`, `subjectId` and `authenticationId`: the name of a claim (or a SAML attribute),
or a function. Use them for the claims and the rules of your organization:

```ts
import { parseJwtPrincipal } from '@catalyst-ts/security-principal'

const claims = { iss: 'https://login.example.org', sub: 'x1', upn: 'jdoe@EXAMPLE.ORG', employee_id: '987667612' }
const principal = parseJwtPrincipal(claims, { login: 'upn', subjectId: 'employee_id' })
// principal.authentication.login is 'jdoe@EXAMPLE.ORG', and principal.subject.id is '987667612'
```

When a directory maps the login to your own id, use `enrichPrincipal` with its `subjectId` option.

Do the mapping where the principal is made, not in a filter, so that every filter, the audit records and the logs
see the final principal:

- HTTP: the `parsePrincipal` of `createHttpHandler` (`@catalyst-ts/http-controller`). It can be async, so it can call
  `enrichPrincipal`. It runs once for each request, before the filter chain.
- Messages: the `resolvePrincipal` option of `processBatch` (`@catalyst-ts/messages-api`) and of the message handlers
  of the runtime adapters. It runs for each message, in its event scope, and can be async. When it fails, the message
  fails and is retried or goes to the dead letters, as when the receiver fails.

For the subject id
of a service, `serviceInfo` gives one format, the catalog entity reference `kind:namespace/name`; it is a choice, not a
rule.

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
