import {
  AuthenticationMethod,
  IdentityType,
  type IdMapping,
  mapIds,
  type ParseJwtPrincipalOptions,
  type PrincipalClaims,
  parseJwtPrincipal,
  type SecurityPrincipal,
} from '@catalyst-ts/security-principal'

type Fields = Readonly<Record<string, unknown>>

const fields = (value: unknown): Fields | undefined =>
  typeof value === 'object' && value !== null ? (value as Fields) : undefined
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined)
const date = (value: unknown): Date | undefined => {
  const parsed = text(value) === undefined ? undefined : new Date(value as string)
  return parsed === undefined || Number.isNaN(parsed.getTime()) ? undefined : parsed
}

/**
 * Gives the principal of a client certificate that Cloudflare verified (mutual TLS), from `request.cf.tlsClientAuth`.
 * The login is the subject DN of the certificate, a System subject, and the issuer is the issuer DN. The authentication
 * id is the SHA-256 fingerprint. Select other ids with `ids`: a selector name is a field of the principal claims
 * (`subjectDN`, `issuerDN`, `serialNumber` or `fingerprintSHA256`). A request without a
 * certificate, or with a certificate that did not pass the check, gives `undefined`: block such requests with a WAF
 * rule, as the Cloudflare mTLS documentation says.
 *
 * For a Cloudflare Access token, verify the `Cf-Access-Jwt-Assertion` header, then use {@link parseAccessPrincipal}.
 *
 * @example
 * ```ts
 * const app = { chain, matchRoute, parsePrincipal: (_headers, { request }) => parseWorkerPrincipal(request) }
 * export default { fetch: createWorkerFetchHandler(createHttpHandler(app)) }
 * ```
 *
 * @param request - The request of the `fetch` handler
 * @param ids - The id selectors
 * @returns The principal, or `undefined` when there is no verified client certificate
 */
export function parseWorkerPrincipal(request: Request, ids?: IdMapping): SecurityPrincipal | undefined {
  const auth = fields(fields((request as { cf?: unknown }).cf)?.tlsClientAuth)
  if (auth === undefined || auth.certPresented !== '1' || auth.certVerified !== 'SUCCESS' || auth.certRevoked === '1') {
    return undefined
  }
  const subject = text(auth.certSubjectDN)
  if (subject === undefined) {
    return undefined
  }
  const issuer = text(auth.certIssuerDN)
  const serial = text(auth.certSerial)
  const fingerprint = text(auth.certFingerprintSHA256)
  const issuedAt = date(auth.certNotBefore)
  const expiresAt = date(auth.certNotAfter)
  const claims: PrincipalClaims = Object.fromEntries(
    Object.entries({
      subjectDN: subject,
      issuerDN: issuer,
      serialNumber: serial,
      fingerprintSHA256: fingerprint,
    }).filter(([, value]) => value !== undefined),
  )
  const principal: SecurityPrincipal = {
    subject: { id: subject, type: IdentityType.System },
    authentication: {
      id: fingerprint ?? serial ?? subject,
      login: subject,
      method: AuthenticationMethod.mTLS,
      ...(issuer === undefined ? {} : { issuer }),
      ...(issuedAt === undefined ? {} : { issuedAt }),
      ...(expiresAt === undefined ? {} : { expiresAt }),
    },
    roles: [],
    claims,
  }
  return mapIds(principal, ids)
}

/**
 * Builds a principal from the verified claims of a Cloudflare Access token (the `Cf-Access-Jwt-Assertion` header).
 * This function does not verify the token: check its signature with the keys of your Access team domain and its
 * `aud` first, because a request can reach a Worker without Access, for example on `workers.dev`.
 *
 * - A user token has a `sub`: the subject is a User, through `parseJwtPrincipal`, with the `email` as a detail.
 * - A service token has an empty `sub` and a `common_name` (the client id of the service token): the login is that id,
 *   and the subject is a System.
 *
 * The id selectors of the options apply to the claims of both.
 *
 * @example
 * ```ts
 * const { payload } = await jwtVerify(request.headers.get('Cf-Access-Jwt-Assertion') ?? '', keys, { audience })
 * const principal = parseAccessPrincipal(payload)
 * ```
 *
 * @param claims - The verified claims of the Access token
 * @param options - The ids, the role claims, the system rule and the copied claims
 * @returns The principal
 * @throws {Error} The claims have neither a `sub` nor a `common_name`
 */
export function parseAccessPrincipal(
  claims: PrincipalClaims,
  options: Omit<ParseJwtPrincipalOptions, 'method'> = {},
): SecurityPrincipal {
  const service = text(claims.common_name)
  if (text(claims.sub) === undefined && service !== undefined) {
    return parseJwtPrincipal({ ...claims, sub: service }, { ...options, isSystem: () => true })
  }
  const principal = parseJwtPrincipal(claims, options)
  const email = text(claims.email)
  return email === undefined ? principal : { ...principal, subject: { ...principal.subject, details: { email } } }
}
