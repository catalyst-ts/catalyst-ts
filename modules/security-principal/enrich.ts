import type { IdentityDetails, SecurityPrincipal } from './types.ts'

/**
 * Finds the details of a user, for example the name and email from a directory.
 *
 * @template Details - The details type
 */
export interface UserInfoProvider<Details extends IdentityDetails = IdentityDetails> {
  find(id: string): Promise<Details | undefined>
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
  /** Caches the details by subject id. */
  readonly cache?: UserInfoCache<Details>
}

/**
 * Returns a copy of the principal with the user details added to the subject details. The subject must be a user;
 * other principals are returned as they are. When the provider finds no details, the principal is returned as it
 * is. Details that the subject already has are kept.
 *
 * @example
 * ```typescript
 * const cache = createInMemoryObjectCache<UserDetails>({ ttlMs: 15 * 60_000 })
 * const principal = await enrichPrincipal(request.principal, directory, { cache })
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
  let details = await options.cache?.get(id)
  if (details === undefined) {
    details = await provider.find(id)
    if (details !== undefined) {
      await options.cache?.set(id, details)
    }
  }
  if (details === undefined) {
    return principal
  }
  return { ...principal, subject: { ...principal.subject, details: { ...details, ...principal.subject.details } } }
}
