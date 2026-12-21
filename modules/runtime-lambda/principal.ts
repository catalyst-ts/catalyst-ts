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

/**
 * Options for {@link parseLambdaPrincipal}. The id selectors apply to every source: a selector name is the name of a
 * claim of the token, or of a field of the claims that the principal gets for the other sources (for example
 * `userArn`, `accountId` or `subjectDN`).
 */
export interface LambdaPrincipalOptions
  extends Pick<ParseJwtPrincipalOptions, 'isSystem' | 'claims'>,
    IdMapping<PrincipalClaims> {
  /**
   * The claims of a JWT or Cognito authorizer that hold roles. The default is `roles`, `groups`, `scope`, `scp` and
   * `cognito:groups`.
   */
  readonly roleClaims?: readonly string[]
  /**
   * Gives the principal from the context of a Lambda authorizer. The default uses the `principalId` of a REST API
   * authorizer as a User subject; an HTTP API authorizer has no `principalId`, so it gives no principal by default.
   */
  readonly lambdaAuthorizer?: (context: Readonly<Record<string, unknown>>) => SecurityPrincipal | undefined
}

const DEFAULT_ROLE_CLAIMS = ['roles', 'groups', 'scope', 'scp', 'cognito:groups']

type Fields = Readonly<Record<string, unknown>>

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined)
const fields = (value: unknown): Fields | undefined => (isFields(value) ? value : undefined)

function fromJwt(claims: Fields, scopes: unknown, options: LambdaPrincipalOptions): SecurityPrincipal | undefined {
  const all: PrincipalClaims =
    claims.scope === undefined && Array.isArray(scopes) ? { ...claims, scope: scopes.join(' ') } : { ...claims }
  const { lambdaAuthorizer: _, ...jwtOptions } = options
  try {
    return parseJwtPrincipal(all, {
      ...jwtOptions,
      method: AuthenticationMethod.JWT,
      roleClaims: options.roleClaims ?? DEFAULT_ROLE_CLAIMS,
    })
  } catch {
    // The claims have no login
    return undefined
  }
}

/** An IAM caller, signed with SigV4: from `authorizer.iam` (HTTP API, Function URL) or `identity` (REST API). */
function fromIam(caller: Fields): SecurityPrincipal | undefined {
  const arn = text(caller.userArn)
  if (arn === undefined) {
    return undefined
  }
  const cognito = fields(caller.cognitoIdentity)
  const cognitoId = text(caller.cognitoIdentityId) ?? text(cognito?.identityId)
  const accountId = text(caller.accountId)
  const claims: PrincipalClaims = Object.fromEntries(
    Object.entries({
      userArn: arn,
      accountId,
      callerId: text(caller.callerId) ?? text(caller.caller),
      principalOrgId: text(caller.principalOrgId),
      cognitoIdentityId: cognitoId,
    }).filter(([, value]) => value !== undefined),
  )
  // A Cognito identity pool user calls with IAM credentials: the user is the subject
  const login = cognitoId ?? arn
  return {
    subject: { id: login, type: cognitoId === undefined ? IdentityType.System : IdentityType.User },
    authentication: {
      id: text(caller.accessKey) ?? login,
      login,
      method: AuthenticationMethod.IAM,
      ...(accountId === undefined ? {} : { issuer: accountId }),
    },
    roles: [],
    claims,
  }
}

/** A client certificate that API Gateway verified (mutual TLS on a custom domain). */
function fromClientCertificate(certificate: Fields): SecurityPrincipal | undefined {
  const subject = text(certificate.subjectDN)
  if (subject === undefined) {
    return undefined
  }
  const validity = fields(certificate.validity)
  const notBefore = text(validity?.notBefore)
  const notAfter = text(validity?.notAfter)
  const issuer = text(certificate.issuerDN)
  const serialNumber = text(certificate.serialNumber)
  return {
    subject: { id: subject, type: IdentityType.System },
    authentication: {
      id: serialNumber ?? subject,
      login: subject,
      method: AuthenticationMethod.mTLS,
      ...(issuer === undefined ? {} : { issuer }),
      ...(notBefore === undefined ? {} : { issuedAt: new Date(notBefore) }),
      ...(notAfter === undefined ? {} : { expiresAt: new Date(notAfter) }),
    },
    roles: [],
    claims: {
      subjectDN: subject,
      ...(issuer === undefined ? {} : { issuerDN: issuer }),
      ...(serialNumber === undefined ? {} : { serialNumber }),
    },
  }
}

/**
 * Gives the principal that API Gateway or a Function URL verified, from the request context of an HTTP event. It does
 * no check of its own: the gateway checked the token, the signature or the certificate before it called the function.
 * The first that the event has is used:
 *
 * 1. A JWT authorizer (HTTP API) or a Cognito user pool authorizer (REST API): the claims, through `parseJwtPrincipal`.
 * 2. A Lambda authorizer: through the `lambdaAuthorizer` option, or the `principalId` of a REST API authorizer.
 * 3. IAM authorization (SigV4): the login is the caller ARN, a System subject, or the Cognito identity, a User
 *    subject. The issuer is the AWS account, and the authentication id is the access key id.
 * 4. Mutual TLS: the login is the subject DN of the client certificate, a System subject. The issuer is the issuer DN,
 *    and the authentication id is the serial number.
 *
 * The subject id is the login. Select other ids with the `login`, `subjectId` and `authenticationId` options.
 *
 * An ALB event, or an event without any of these, gives `undefined`. An ALB with OIDC authentication sends a token
 * in the `x-amzn-oidc-data` header: verify it, then use `parseJwtPrincipal`.
 *
 * @example
 * ```ts
 * export const handler = createLambdaHttpHandler(
 *   createHttpHandler<LambdaInvocation<LambdaHttpEvent>>({
 *     chain,
 *     matchRoute: dispatcher.matchRoute,
 *     parsePrincipal: (_headers, { event }) => parseLambdaPrincipal(event),
 *   }),
 * )
 * ```
 *
 * @param event - The HTTP event (API Gateway REST API or HTTP API, Function URL, or ALB)
 * @param options - The ids, the role claims, the system rule, and the mapping of a Lambda authorizer
 * @returns The principal, or `undefined` when the event has no verified identity
 */
export function parseLambdaPrincipal(
  event: unknown,
  options: LambdaPrincipalOptions = {},
): SecurityPrincipal | undefined {
  const requestContext = fields(fields(event)?.requestContext)
  if (requestContext === undefined) {
    return undefined
  }
  const authorizer = fields(requestContext.authorizer)
  const identity = fields(requestContext.identity)

  // 1. A JWT authorizer (HTTP API), or a Cognito user pool authorizer (REST API)
  const jwt = fields(authorizer?.jwt)
  const jwtClaims = fields(jwt?.claims) ?? fields(authorizer?.claims)
  if (jwtClaims !== undefined) {
    return fromJwt(jwtClaims, jwt?.scopes, options)
  }

  // 2. A Lambda authorizer: the context of an HTTP API authorizer, or the fields of a REST API authorizer
  const lambda = fields(authorizer?.lambda) ?? (authorizer?.principalId === undefined ? undefined : authorizer)
  if (lambda !== undefined) {
    if (options.lambdaAuthorizer !== undefined) {
      const principal = options.lambdaAuthorizer(lambda)
      return principal === undefined ? undefined : mapIds(principal, options, lambda)
    }
    const principalId = text(lambda.principalId)
    if (principalId !== undefined) {
      // integrationLatency is a field of API Gateway, not of the authorizer
      const { principalId: _, integrationLatency: __, ...claims } = lambda
      const principal: SecurityPrincipal = {
        subject: { id: principalId, type: IdentityType.User },
        authentication: { id: principalId, login: principalId, method: 'LambdaAuthorizer' },
        roles: [],
        claims,
      }
      return mapIds(principal, options, lambda)
    }
  }

  // 3. IAM authorization (SigV4)
  const iam = fields(authorizer?.iam) ?? identity
  const fromCaller = iam === undefined ? undefined : fromIam(iam)
  if (fromCaller !== undefined) {
    return mapIds(fromCaller, options)
  }

  // 4. Mutual TLS
  const certificate = fields(fields(requestContext.authentication)?.clientCert) ?? fields(identity?.clientCert)
  const fromCertificate = certificate === undefined ? undefined : fromClientCertificate(certificate)
  return fromCertificate === undefined ? undefined : mapIds(fromCertificate, options)
}
