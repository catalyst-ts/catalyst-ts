import {
  type AuthenticationMethod,
  type Identity,
  IdentityType,
  AuthenticationMethod as Method,
  type PrincipalClaims,
  type SecurityPrincipal,
} from './types.ts'

/**
 * Options for {@link parseJwtPrincipal}.
 */
export interface ParseJwtPrincipalOptions {
  /** The authentication method. The default is JWT. */
  readonly method?: AuthenticationMethod
  /**
   * The claims that hold roles, in order. A claim can be an array of strings or a string with roles separated by
   * spaces. The roles of all of them are joined. The default is `roles`, `groups`, `scope` and `scp`.
   */
  readonly roleClaims?: readonly string[]
  /**
   * Decides if the subject is a system. The default is true when the token has no user: `sub` is the `client_id` or
   * the `azp` (the OAuth client credentials grant). Give a rule for the claims of your identity provider, for example
   * `(claims) => claims.gty === 'client-credentials'`.
   */
  readonly isSystem?: (claims: PrincipalClaims) => boolean
  /**
   * The claims that are copied to the principal claims. The default is all claims.
   */
  readonly claims?: readonly string[]
}

const DEFAULT_ROLE_CLAIMS = ['roles', 'groups', 'scope', 'scp']

function stringClaim(claims: PrincipalClaims, name: string): string | undefined {
  const value = claims[name]
  return typeof value === 'string' && value !== '' ? value : undefined
}

function dateClaim(claims: PrincipalClaims, name: string): Date | undefined {
  const value = claims[name]
  // A gateway can give a NumericDate as a string, for example the JWT authorizer of API Gateway
  const seconds = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof seconds === 'number' && Number.isFinite(seconds) ? new Date(seconds * 1000) : undefined
}

function defaultIsSystem(claims: PrincipalClaims): boolean {
  const client = stringClaim(claims, 'client_id') ?? stringClaim(claims, 'azp')
  return client !== undefined && client === stringClaim(claims, 'sub')
}

function roles(claims: PrincipalClaims, names: readonly string[]): string[] {
  const found = new Set<string>()
  for (const name of names) {
    const value = claims[name]
    const items = typeof value === 'string' ? value.split(' ') : Array.isArray(value) ? value : []
    for (const item of items) {
      if (typeof item === 'string' && item !== '') {
        found.add(item)
      }
    }
  }
  return [...found]
}

/**
 * Builds a principal from the verified claims of a JWT (RFC 7519), for example an OAuth access token or an OIDC ID
 * token. This function does not verify the token: verify the signature, issuer, audience and expiry first, or let a
 * gateway do it.
 *
 * - The subject is `sub`. It is a System identity when `isSystem` is true, otherwise a User identity.
 * - The actor is the RFC 8693 `act` claim, when there is one: the party that acts on behalf of the subject.
 * - The issuer is `iss`. OIDC makes `sub` unique only for one issuer.
 * - The authentication id is `jti`, or `sid`, or `sub`. `iat` and `exp` give the times.
 * - The roles come from the role claims.
 *
 * @example
 * ```typescript
 * const claims = await verifyJwt(token)
 * const principal = parseJwtPrincipal(claims, { method: AuthenticationMethod.OIDC })
 * ```
 *
 * @param claims - The verified claims
 * @param options - The method, role claims, system rule and copied claims
 * @returns The principal
 */
export function parseJwtPrincipal(claims: PrincipalClaims, options: ParseJwtPrincipalOptions = {}): SecurityPrincipal {
  const sub = stringClaim(claims, 'sub')
  if (sub === undefined) {
    throw new Error("Invalid claims: missing 'sub'")
  }
  const system = (options.isSystem ?? defaultIsSystem)(claims)
  const subject: Identity = { id: sub, type: system ? IdentityType.System : IdentityType.User }

  let actor: Identity | undefined
  const act = claims.act
  if (typeof act === 'object' && act !== null && typeof (act as PrincipalClaims).sub === 'string') {
    const actClaims = act as PrincipalClaims
    actor = {
      id: actClaims.sub as string,
      type:
        defaultIsSystem(actClaims) || actClaims.sub === stringClaim(claims, 'azp')
          ? IdentityType.System
          : IdentityType.User,
    }
  }

  const copied =
    options.claims === undefined
      ? { ...claims }
      : Object.fromEntries(
          options.claims.filter((name) => Object.hasOwn(claims, name)).map((name) => [name, claims[name]]),
        )

  const issuer = stringClaim(claims, 'iss')
  return {
    subject,
    ...(actor === undefined ? {} : { actor }),
    authentication: {
      id: stringClaim(claims, 'jti') ?? stringClaim(claims, 'sid') ?? sub,
      method: options.method ?? Method.JWT,
      ...(issuer === undefined ? {} : { issuer }),
      issuedAt: dateClaim(claims, 'iat'),
      expiresAt: dateClaim(claims, 'exp'),
    },
    roles: roles(claims, options.roleClaims ?? DEFAULT_ROLE_CLAIMS),
    claims: copied,
  }
}
