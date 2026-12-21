import { type IdMapping, selectId } from './ids.ts'
import { AuthenticationMethod, IdentityType, type SecurityPrincipal } from './types.ts'

/**
 * The parts of a verified SAML 2.0 assertion that {@link parseSamlPrincipal} reads. A SAML library or the identity
 * provider gives them after it checks the signature, the audience and the time conditions of the assertion.
 */
export interface SamlAssertion {
  /** The `Issuer` of the assertion: the entity id of the identity provider. */
  readonly issuer?: string
  /** The `NameID` of the `Subject`. */
  readonly nameId: string
  /** The `SessionIndex` of the `AuthnStatement`. */
  readonly sessionIndex?: string
  /** The `AuthnInstant` of the `AuthnStatement`: when the user signed in. */
  readonly authnInstant?: Date | string
  /** The `SessionNotOnOrAfter` of the `AuthnStatement`: when the session ends. */
  readonly sessionNotOnOrAfter?: Date | string
  /** The attributes of the `AttributeStatement`, by name. An attribute can have more than one value. */
  readonly attributes?: Readonly<Record<string, string | readonly string[]>>
}

/**
 * Options for {@link parseSamlPrincipal}. A selector name is the name of an attribute; a selector function gets the
 * assertion.
 */
export interface ParseSamlPrincipalOptions extends IdMapping<SamlAssertion> {
  /**
   * The attributes that hold roles, in order. The roles of all of them are joined. The default is `Role`, `role`,
   * `roles`, `groups`, and the role and group claim types of Microsoft Entra ID and AD FS.
   */
  readonly roleAttributes?: readonly string[]
}

const DEFAULT_ROLE_ATTRIBUTES = [
  'Role',
  'role',
  'roles',
  'groups',
  'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  'http://schemas.microsoft.com/ws/2008/06/identity/claims/groups',
  'http://schemas.xmlsoap.org/claims/Group',
]

function text(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value
}

function toDate(value: Date | string | undefined): Date | undefined {
  if (value === undefined) {
    return undefined
  }
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

/**
 * Builds a principal from a verified SAML 2.0 assertion. This function does not verify the assertion: a SAML library
 * or the identity provider must check it first.
 *
 * - The login is the `NameID`, and the issuer is the `Issuer` of the assertion.
 * - The subject id is the login, and the subject is a User identity.
 * - The authentication id is the `SessionIndex`, or the login. `AuthnInstant` and `SessionNotOnOrAfter` give the
 *   times.
 * - The roles come from the role attributes, and the claims are all the attributes.
 *
 * @example
 * ```typescript
 * const assertion = await saml.validate(response)
 * const principal = parseSamlPrincipal({ nameId: assertion.nameID, issuer: assertion.issuer, attributes: assertion.attributes })
 * ```
 *
 * @param assertion - The verified assertion
 * @param options - The ids and the role attributes
 * @returns The principal
 * @throws {Error} The assertion has no login
 */
export function parseSamlPrincipal(
  assertion: SamlAssertion,
  options: ParseSamlPrincipalOptions = {},
): SecurityPrincipal {
  const attributes = assertion.attributes ?? {}
  const login = options.login === undefined ? text(assertion.nameId) : selectId(options.login, assertion, attributes)
  if (login === undefined) {
    throw new Error(
      options.login === undefined
        ? "Invalid SAML assertion: missing 'NameID'"
        : typeof options.login === 'string'
          ? `Invalid SAML assertion: missing '${options.login}'`
          : 'Invalid SAML assertion: no login',
    )
  }
  const roles = new Set<string>()
  for (const name of options.roleAttributes ?? DEFAULT_ROLE_ATTRIBUTES) {
    const value = attributes[name]
    for (const role of typeof value === 'string' ? [value] : (value ?? [])) {
      if (role !== '') {
        roles.add(role)
      }
    }
  }
  const issuedAt = toDate(assertion.authnInstant)
  const expiresAt = toDate(assertion.sessionNotOnOrAfter)
  return {
    subject: { id: selectId(options.subjectId, assertion, attributes) ?? login, type: IdentityType.User },
    authentication: {
      id: selectId(options.authenticationId, assertion, attributes) ?? text(assertion.sessionIndex) ?? login,
      login,
      method: AuthenticationMethod.SAML,
      ...(assertion.issuer === undefined ? {} : { issuer: assertion.issuer }),
      ...(issuedAt === undefined ? {} : { issuedAt }),
      ...(expiresAt === undefined ? {} : { expiresAt }),
    },
    roles: [...roles],
    claims: { ...attributes },
  }
}
