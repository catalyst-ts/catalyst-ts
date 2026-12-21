/**
 * Represents the type of identity in the system.
 * Used to distinguish between different categories of principals.
 */
export type IdentityType = 'User' | 'System' | 'Anonymous'

/**
 * Represents the type of identity in the system.
 * Used to distinguish between different categories of principals.
 */
export const IdentityType = {
  User: 'User',
  System: 'System',
  Anonymous: 'Anonymous',
} as const satisfies Record<string, IdentityType>

/**
 * The authentication methods that the catalyst mappers give. Each method has its own credentials and its own check.
 */
export type KnownAuthenticationMethod =
  'Anonymous' | 'ApiKey' | 'Basic' | 'IAM' | 'JWT' | 'mTLS' | 'OIDC' | 'OTP' | 'SAML'

/**
 * The method that verified an identity: a {@link KnownAuthenticationMethod}, or any other name, such as `SPIFFE`, for a
 * method that this package does not know. The list is open, so a new method needs no change to this package.
 */
export type AuthenticationMethod = KnownAuthenticationMethod | (string & {})

/**
 * The authentication methods that the catalyst mappers give. See {@link AuthenticationMethod}.
 */
export const AuthenticationMethod = {
  Anonymous: 'Anonymous',
  ApiKey: 'ApiKey',
  Basic: 'Basic',
  IAM: 'IAM',
  JWT: 'JWT',
  mTLS: 'mTLS',
  OIDC: 'OIDC',
  OTP: 'OTP',
  SAML: 'SAML',
} as const satisfies Record<string, KnownAuthenticationMethod>

/**
 * Extensible type for storing non-security-critical identity attributes.
 * Implementers can extend this type to include custom identity details.
 */
export type IdentityDetails = Record<string, unknown>

/**
 * Represents an identity in the system, which could be a user, service, or anonymous entity.
 * Contains the core identifying information separate from authentication and authorization concerns.
 *
 * @template Details - Custom identity attributes type
 */
export interface Identity<Details = IdentityDetails> {
  /**
   * Unique identifier for this identity within its type context. Should be immutable and suitable
   * for logging/auditing. See Authentication.id for a description of the distinction between
   * these two fields.
   *
   * @example "987667612" - Employee ID for users
   * @example "payment-service" - Service name for microservices
   */
  readonly id: string

  /**
   * Categorizes this identity for coarse-grained access control.
   * Affects how the system handles authentication and authorization.
   */
  readonly type: IdentityType

  /**
   * Optional descriptive attributes about this identity.
   * Should only contain non-sensitive information used for display/UI purposes.
   * Not intended for access control decisions (use Principal.claims instead).
   *
   * Common attributes:
   * - firstName
   * - lastName
   * - email
   */
  readonly details?: Details
}

/**
 * Extensible type for storing protocol-specific authentication data.
 * Implementers can extend this type to include custom authentication details.
 */
export type AuthenticationDetails = Record<string, unknown>

/**
 * Represents the authentication context for a security principal.
 * Contains information about how and when the identity was verified.
 *
 * @template Details - Custom authentication attributes type
 */
export interface Authentication<Details = AuthenticationDetails> {
  /**
   * Unique credential identifier, representing the identity's authentication context.
   * In some cases the same person could have multiple login accounts (authorization),
   * but they both refer to the same person (subject). An example would be where a
   * person has:
   *  - Subject.id: employee id
   *  - Authentication.id: login username
   *
   * So the distinction is that the Subject.id represents the unique identifier for
   * a person within the organization and the Authentication.id represents the id
   * associated with the specific authentication method.
   *
   * Common values:
   * - IAM: "arn:aws:iam::123456789012:role/Admin"
   * - OIDC: "client-id-123456"
   * - Basic: "johndoe"
   */
  readonly id: string

  /**
   * The protocol or mechanism used to verify the identity.
   * Determines how the system validates credentials and sessions.
   */
  readonly method: AuthenticationMethod

  /**
   * The party that verified the identity: the `iss` of a token, the issuer of a SAML assertion, the issuer of a client
   * certificate, or the AWS account of an IAM caller. The subject id is unique only for one issuer, so with more than
   * one issuer, compare the issuer and the subject id together.
   */
  readonly issuer?: string

  /**
   * When this authentication was established.
   * Used for session tracking and audit logging.
   */
  readonly issuedAt?: Date

  /**
   * When this authentication becomes invalid.
   * Used for enforcing session/token lifetimes.
   */
  readonly expiresAt?: Date

  /**
   * Protocol-specific authentication context.
   * Should not contain sensitive credentials.
   *
   * Common patterns:
   * - OIDC: { id_token, access_token, client_id }
   * - IAM: { roleArn, sessionId }
   * - SAML: { assertion, sessionIndex }
   * - Basic: { username }
   */
  readonly details?: Details
}

/**
 * Extensible type for storing authorization-related attributes.
 * Implementers can extend this type to include custom claims.
 */
export type PrincipalClaims = Record<string, unknown>

/**
 * Represents a complete security context, combining identity, authentication,
 * and authorization information. Supports delegation through separate subject
 * and actor identities.
 *
 * @template Claims - Custom authorization attributes type
 * @template SubjectDetails - Custom subject identity attributes type
 * @template ActorDetails - Custom actor identity attributes type
 */
export interface SecurityPrincipal<
  Claims = PrincipalClaims,
  SubjectDetails = IdentityDetails,
  ActorDetails = IdentityDetails,
> {
  /**
   * The identity on whose behalf actions are performed.
   * Used as the primary identity for authorization decisions.
   *
   * In delegation scenarios:
   * - Direct access: subject is the authenticated identity
   * - Impersonation: subject is the impersonated identity
   */
  readonly subject: Identity<SubjectDetails>

  /**
   * The identity that performed authentication.
   * Optional to support non-delegated scenarios where actor = subject.
   */
  readonly actor?: Identity<ActorDetails>

  /**
   * Authentication context for this security principal.
   */
  readonly authentication: Authentication

  /**
   * Role assignments for role-based access control (RBAC).
   * Optional to support attribute-based access control (ABAC) only scenarios.
   *
   * @example ["admin", "user", "reports-viewer"]
   */
  readonly roles?: string[]

  /**
   * Authorization-relevant attributes for this principal.
   * Used for attribute-based access control (ABAC) and feature flags.
   *
   * Design pattern:
   * - Identity.details: Display/UI attributes (firstName, email)
   * - Principal.claims: Authorization attributes (department, clearanceLevel)
   *
   * Common examples:
   * - department: "Engineering"
   * - location: "US-West"
   * - clearanceLevel: "Secret"
   * - featureFlags: { beta: true }
   */
  readonly claims?: Claims
}
