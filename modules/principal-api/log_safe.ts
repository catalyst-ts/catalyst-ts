import type { AuthenticationMethod, IdentityType, SecurityPrincipal } from './types.ts'

/**
 * The parts of a principal that are safe to write to a log: the ids and types of the identities, the login, the
 * authentication method and times, and the roles. Details, claims and the authentication id are left out, because
 * they can hold personal data or token ids.
 */
export interface LogSafePrincipal {
  readonly subject: { readonly id: string; readonly type: IdentityType }
  readonly actor?: { readonly id: string; readonly type: IdentityType }
  readonly authentication: {
    readonly method: AuthenticationMethod
    readonly login: string
    readonly issuer?: string
    readonly issuedAt?: string
    readonly expiresAt?: string
  }
  readonly roles?: readonly string[]
}

/**
 * Returns the log-safe view of a principal. See {@link LogSafePrincipal}.
 *
 * @example
 * ```typescript
 * logger.info('Request accepted', { principal: toLogSafePrincipal(request.principal) })
 * ```
 */
export function toLogSafePrincipal(principal: SecurityPrincipal): LogSafePrincipal
export function toLogSafePrincipal(principal: SecurityPrincipal | undefined): LogSafePrincipal | undefined
export function toLogSafePrincipal(principal: SecurityPrincipal | undefined): LogSafePrincipal | undefined {
  if (principal === undefined) {
    return undefined
  }
  const { subject, actor, authentication, roles } = principal
  return {
    subject: { id: subject.id, type: subject.type },
    ...(actor === undefined ? {} : { actor: { id: actor.id, type: actor.type } }),
    authentication: {
      method: authentication.method,
      login: authentication.login,
      ...(authentication.issuer === undefined ? {} : { issuer: authentication.issuer }),
      ...(authentication.issuedAt === undefined ? {} : { issuedAt: authentication.issuedAt.toISOString() }),
      ...(authentication.expiresAt === undefined ? {} : { expiresAt: authentication.expiresAt.toISOString() }),
    },
    ...(roles === undefined ? {} : { roles: [...roles] }),
  }
}
