import type { PrincipalClaims, SecurityPrincipal } from './types.ts'

/**
 * Selects an id: the name of a field (a claim, or a SAML attribute), or a function of the source. A field must be a
 * string that is not empty; for a list, the first value is used. Anything else gives no id.
 *
 * @template Source - What the function gets: the claims, or the SAML assertion
 */
export type IdSelector<Source = PrincipalClaims> = string | ((source: Source) => string | undefined)

/**
 * Where a mapper finds the three ids of a principal. Each id is a string, and this package gives it no format: use the
 * claims and the rules of your organization. Each mapper has defaults, so give only the ids that you change.
 *
 * - `login`: the id that the issuer gave to the identity that logged in. See `Authentication.login`.
 * - `subjectId`: the id of the identity in your application. The default is the login. See `Identity.id`.
 * - `authenticationId`: the id of the session or the credential. The default comes from the mapper, or else it is the
 *   login. See `Authentication.id`.
 *
 * @example
 * ```typescript
 * // The login is the user principal name; the subject is the employee number
 * parseJwtPrincipal(claims, { login: 'upn', subjectId: 'employee_id' })
 * ```
 *
 * @template Source - What a selector function gets
 */
export interface IdMapping<Source = PrincipalClaims> {
  readonly login?: IdSelector<Source>
  readonly subjectId?: IdSelector<Source>
  readonly authenticationId?: IdSelector<Source>
}

function text(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' && first !== '' ? first : undefined
}

/**
 * Gives the id that a selector selects.
 *
 * @param selector - The field name or the function. Without one, there is no id.
 * @param source - What a function gets
 * @param fields - Where a field name is found
 * @returns The id, or `undefined`
 */
export function selectId<Source>(
  selector: IdSelector<Source> | undefined,
  source: Source,
  fields: Readonly<Record<string, unknown>>,
): string | undefined {
  if (selector === undefined) {
    return undefined
  }
  return text(
    typeof selector === 'string' ? (Object.hasOwn(fields, selector) ? fields[selector] : undefined) : selector(source),
  )
}

/**
 * Applies a mapping to a principal that a mapper built, with the fields of the principal's claims (or other fields).
 * An id that the mapping does not select is kept. When only the login changes, the subject id and the authentication
 * id that were the old login follow it. The runtime adapters use this for the principals that they build.
 *
 * @param principal - The principal
 * @param mapping - The selectors
 * @param fields - Where a field name is found, and what a function gets. The default is the claims of the principal.
 * @returns A copy of the principal with the selected ids, or the same principal when nothing changes
 */
export function mapIds(
  principal: SecurityPrincipal,
  mapping: IdMapping | undefined,
  fields: PrincipalClaims = principal.claims ?? {},
): SecurityPrincipal {
  if (mapping === undefined) {
    return principal
  }
  const { subject, authentication } = principal
  const login = selectId(mapping.login, fields, fields) ?? authentication.login
  const follow = (id: string) => (id === authentication.login ? login : id)
  const subjectId = selectId(mapping.subjectId, fields, fields) ?? follow(subject.id)
  const authenticationId = selectId(mapping.authenticationId, fields, fields) ?? follow(authentication.id)
  if (login === authentication.login && subjectId === subject.id && authenticationId === authentication.id) {
    return principal
  }
  return {
    ...principal,
    subject: { ...subject, id: subjectId },
    authentication: { ...authentication, login, id: authenticationId },
  }
}
