import type { IdentityDetails, SecurityPrincipal } from './types.ts'

/**
 * Finds the details of a user, for example the name, the email and the employee number from a directory.
 *
 * @template Details - The details type
 */
export interface UserInfoProvider<Details extends IdentityDetails = IdentityDetails> {
  /**
   * @param id - The subject id
   * @param principal - The principal, for its login and issuer
   * @returns The details, or `undefined` when the user is not found
   */
  find(id: string, principal: SecurityPrincipal): Promise<Details | undefined>
}

/**
 * A cache for user details. An `ObjectCache` from `@catalyst-ts/cache` has this form.
 *
 * @template Details - The details type
 */
export interface UserInfoCache<Details> {
  get(key: string): Promise<Details | undefined>
  set(key: string, value: Details): Promise<void>
}

/**
 * Options for {@link enrichPrincipal}.
 */
export interface EnrichPrincipalOptions<Details> {
  /** Caches the details by issuer and subject id. */
  readonly cache?: UserInfoCache<Details>
  /**
   * Gives the subject id from the details, for example the employee number that the directory found for a login. The
   * default keeps the subject id.
   */
  readonly subjectId?: (details: Details) => string | undefined
}

/**
 * Returns a copy of the principal with the user details added to the subject details, and, with the `subjectId` option,
 * the subject id that the details give. The subject must be a user; other principals are returned as they are. When the
 * provider finds no details, the principal is returned as it is. Details that the subject already has are kept.
 *
 * @example
 * ```typescript
 * const cache = createInMemoryObjectCache<UserDetails>({ ttlMs: 15 * 60_000 })
 * const principal = await enrichPrincipal(request.principal, directory, { cache, subjectId: (user) => user.employeeId })
 * ```
 *
 * @param principal - The principal
 * @param provider - Finds the user details
 * @param options - A cache for the details
 * @returns The enriched principal
 */
export async function enrichPrincipal<Details extends IdentityDetails>(
  principal: SecurityPrincipal,
  provider: UserInfoProvider<Details>,
  options: EnrichPrincipalOptions<Details> = {},
): Promise<SecurityPrincipal> {
  if (principal.subject.type !== 'User') {
    return principal
  }
  const id = principal.subject.id
  // A subject id is unique only for one issuer
  const key = JSON.stringify([principal.authentication.issuer ?? null, id])
  let details = await options.cache?.get(key)
  if (details === undefined) {
    details = await provider.find(id, principal)
    if (details !== undefined) {
      await options.cache?.set(key, details)
    }
  }
  if (details === undefined) {
    return principal
  }
  return {
    ...principal,
    subject: {
      ...principal.subject,
      id: options.subjectId?.(details) || id,
      details: { ...details, ...principal.subject.details },
    },
  }
}
