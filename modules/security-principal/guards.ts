import { type Identity, IdentityType, type SecurityPrincipal } from './types.ts'

const IDENTITY_TYPES: readonly string[] = Object.values(IdentityType)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Returns true when the value has the form of an {@link Identity}.
 */
export function isIdentity(value: unknown): value is Identity {
  return isRecord(value) && typeof value.id === 'string' && IDENTITY_TYPES.includes(value.type as string)
}

/**
 * Returns true when the value has the form of a {@link SecurityPrincipal}: a subject, an optional actor and an
 * authentication with an id, a login and a method.
 */
export function isSecurityPrincipal(value: unknown): value is SecurityPrincipal {
  if (!isRecord(value) || !isIdentity(value.subject)) {
    return false
  }
  if (value.actor !== undefined && !isIdentity(value.actor)) {
    return false
  }
  const authentication = value.authentication
  if (!isRecord(authentication) || typeof authentication.id !== 'string' || typeof authentication.login !== 'string') {
    return false
  }
  // The list of methods is open: any name is a method
  if (typeof authentication.method !== 'string' || authentication.method === '') {
    return false
  }
  return value.roles === undefined || (Array.isArray(value.roles) && value.roles.every((r) => typeof r === 'string'))
}

/**
 * Returns true when the subject of the principal is a user.
 */
export function isUser(principal: SecurityPrincipal | undefined): boolean {
  return principal?.subject.type === IdentityType.User
}

/**
 * Returns true when the subject of the principal is a system, for example another service.
 */
export function isSystem(principal: SecurityPrincipal | undefined): boolean {
  return principal?.subject.type === IdentityType.System
}

/**
 * Returns true when there is no principal, or its subject is anonymous.
 */
export function isAnonymous(principal: SecurityPrincipal | undefined): boolean {
  return principal === undefined || principal.subject.type === IdentityType.Anonymous
}

/**
 * Returns true when an actor acts on behalf of another subject: impersonation or delegation.
 */
export function isDelegated(principal: SecurityPrincipal | undefined): boolean {
  const actor = principal?.actor
  if (principal === undefined || actor === undefined) {
    return false
  }
  return actor.id !== principal.subject.id || actor.type !== principal.subject.type
}

/**
 * Returns true when the principal has all the roles.
 */
export function hasRoles(principal: SecurityPrincipal | undefined, ...roles: string[]): boolean {
  const assigned = principal?.roles ?? []
  return roles.every((role) => assigned.includes(role))
}

/**
 * Returns true when the principal has at least one of the roles.
 */
export function hasAnyRole(principal: SecurityPrincipal | undefined, ...roles: string[]): boolean {
  const assigned = principal?.roles ?? []
  return roles.some((role) => assigned.includes(role))
}

/**
 * Returns true when the authentication of the principal has an expiry time that is not later than now.
 */
export function isExpired(principal: SecurityPrincipal, now: Date = new Date()): boolean {
  const expiresAt = principal.authentication.expiresAt
  return expiresAt !== undefined && expiresAt.getTime() <= now.getTime()
}
