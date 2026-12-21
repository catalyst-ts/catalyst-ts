import { hasAnyRole, hasRoles, isAnonymous, isExpired } from './guards.ts'
import type { IdentityType, SecurityPrincipal } from './types.ts'

/**
 * A rule that decides if a principal is allowed. The principal is undefined when the request is not authenticated.
 */
export type LoginPolicy = (principal: SecurityPrincipal | undefined) => boolean | Promise<boolean>

/** Allows any principal that is not anonymous and not expired. */
export const requireAuthenticated: LoginPolicy = (principal) =>
  principal !== undefined && !isAnonymous(principal) && !isExpired(principal)

/** Allows a principal with all the roles. */
export function requireRoles(...roles: string[]): LoginPolicy {
  return (principal) => hasRoles(principal, ...roles)
}

/** Allows a principal with at least one of the roles. */
export function requireAnyRole(...roles: string[]): LoginPolicy {
  return (principal) => hasAnyRole(principal, ...roles)
}

/** Allows a principal whose subject has one of the identity types. */
export function requireIdentityType(...types: IdentityType[]): LoginPolicy {
  return (principal) => principal !== undefined && types.includes(principal.subject.type)
}

/** Allows a principal that all the policies allow. The policies run in order, and the first refusal stops. */
export function allOf(...policies: LoginPolicy[]): LoginPolicy {
  return async (principal) => {
    for (const policy of policies) {
      if (!(await policy(principal))) {
        return false
      }
    }
    return true
  }
}

/** Allows a principal that at least one of the policies allows. */
export function anyOf(...policies: LoginPolicy[]): LoginPolicy {
  return async (principal) => {
    for (const policy of policies) {
      if (await policy(principal)) {
        return true
      }
    }
    return false
  }
}
