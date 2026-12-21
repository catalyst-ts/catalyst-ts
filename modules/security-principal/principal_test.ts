import { createFilterChain, type Filter } from '@catalyst-ts/filters'
import { describe, expect, it } from 'vitest'
import {
  AuthenticationMethod,
  allOf,
  anyOf,
  createLoginPolicyFilter,
  enrichPrincipal,
  formatServiceInfo,
  hasAnyRole,
  hasRoles,
  IdentityType,
  isAnonymous,
  isDelegated,
  isExpired,
  isIdentity,
  isSecurityPrincipal,
  isSystem,
  isUser,
  parseJwtPrincipal,
  parseSamlPrincipal,
  parseServiceInfo,
  requireAnyRole,
  requireAuthenticated,
  requireIdentityType,
  requireRoles,
  type SecurityPrincipal,
  serviceInfo,
  toLogSafePrincipal,
} from './mod.ts'

const user: SecurityPrincipal = {
  subject: { id: 'alice', type: IdentityType.User, details: { email: 'alice@example.com' } },
  authentication: {
    id: 'token-1',
    method: AuthenticationMethod.OIDC,
    issuedAt: new Date('2026-01-01T00:00:00Z'),
    expiresAt: new Date('2026-01-01T01:00:00Z'),
  },
  roles: ['admin', 'reader'],
  claims: { department: 'finance' },
}

const impersonated: SecurityPrincipal = {
  ...user,
  actor: { id: 'support-bob', type: IdentityType.User },
}

const system: SecurityPrincipal = {
  subject: { id: 'component:orders/order-api', type: IdentityType.System },
  authentication: { id: 'role', method: AuthenticationMethod.IAM },
}

describe('guards', () => {
  it('recognize identities and principals', () => {
    expect(isIdentity({ id: 'a', type: 'User' })).toBe(true)
    expect(isIdentity({ id: 'a', type: 'Robot' })).toBe(false)
    expect(isSecurityPrincipal(user)).toBe(true)
    expect(isSecurityPrincipal(impersonated)).toBe(true)
    expect(isSecurityPrincipal({ ...user, actor: { id: 1 } })).toBe(false)
    expect(isSecurityPrincipal({ ...user, authentication: { id: 'x', method: 1 } })).toBe(false)
    expect(isSecurityPrincipal({ ...user, roles: [1] })).toBe(false)
    expect(isSecurityPrincipal('alice')).toBe(false)
  })

  it('test identity types, delegation, roles and expiry', () => {
    expect(isUser(user)).toBe(true)
    expect(isSystem(system)).toBe(true)
    expect(isAnonymous(undefined)).toBe(true)
    expect(isAnonymous({ ...system, subject: { id: 'anon', type: IdentityType.Anonymous } })).toBe(true)
    expect(isAnonymous(user)).toBe(false)
    expect(isDelegated(user)).toBe(false)
    expect(isDelegated({ ...user, actor: user.subject })).toBe(false)
    expect(isDelegated(impersonated)).toBe(true)
    expect(hasRoles(user, 'admin', 'reader')).toBe(true)
    expect(hasRoles(user, 'admin', 'writer')).toBe(false)
    expect(hasAnyRole(user, 'writer', 'reader')).toBe(true)
    expect(hasAnyRole(system, 'admin')).toBe(false)
    expect(isExpired(user, new Date('2026-01-01T00:59:59Z'))).toBe(false)
    expect(isExpired(user, new Date('2026-01-01T01:00:00Z'))).toBe(true)
    expect(isExpired(system)).toBe(false)
  })
})

describe('ServiceInfo', () => {
  it('parses and formats service references with defaults', () => {
    expect(parseServiceInfo('api:orders/order-api')).toEqual({ kind: 'api', namespace: 'orders', name: 'order-api' })
    expect(parseServiceInfo('orders/order-api')).toEqual({ kind: 'component', namespace: 'orders', name: 'order-api' })
    expect(formatServiceInfo(parseServiceInfo('order-api'))).toBe('component:default/order-api')
    expect(Object.isFrozen(serviceInfo({ name: 'x' }))).toBe(true)
  })

  it('rejects invalid references', () => {
    expect(() => parseServiceInfo('a:b/c/d')).toThrow("Invalid service reference: 'a:b/c/d'")
    expect(() => parseServiceInfo('')).toThrow("Invalid service reference: ''")
    expect(() => serviceInfo({ name: 'bad name' })).toThrow(
      "Invalid service name in 'component:default/bad name': 'bad name'",
    )
  })
})

describe('toLogSafePrincipal', () => {
  it('keeps ids, types, method, times and roles only', () => {
    expect(toLogSafePrincipal(impersonated)).toEqual({
      subject: { id: 'alice', type: 'User' },
      actor: { id: 'support-bob', type: 'User' },
      authentication: { method: 'OIDC', issuedAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T01:00:00.000Z' },
      roles: ['admin', 'reader'],
    })
    expect(toLogSafePrincipal(system)).toEqual({
      subject: { id: 'component:orders/order-api', type: 'System' },
      authentication: { method: 'IAM' },
    })
    expect(toLogSafePrincipal(undefined)).toBeUndefined()
    expect(JSON.stringify(toLogSafePrincipal(user))).not.toContain('alice@example.com')
  })
})

describe('parseJwtPrincipal', () => {
  it('builds a user principal from token claims', () => {
    const principal = parseJwtPrincipal(
      {
        iss: 'https://login.example.com',
        sub: 'alice',
        azp: 'web-app',
        jti: 'id-1',
        iat: 1767225600,
        exp: 1767229200,
        roles: ['admin'],
        scope: 'read write',
      },
      { method: AuthenticationMethod.OIDC },
    )
    expect(principal).toEqual({
      subject: { id: 'alice', type: 'User' },
      authentication: {
        id: 'id-1',
        method: 'OIDC',
        issuer: 'https://login.example.com',
        issuedAt: new Date('2026-01-01T00:00:00Z'),
        expiresAt: new Date('2026-01-01T01:00:00Z'),
      },
      roles: ['admin', 'read', 'write'],
      claims: expect.objectContaining({ sub: 'alice', azp: 'web-app' }),
    })
    expect(isSecurityPrincipal(principal)).toBe(true)
  })

  it('makes a system principal for the client credentials grant', () => {
    expect(parseJwtPrincipal({ sub: 'batch-job', client_id: 'batch-job' }).subject.type).toBe('System')
    // A rule of one identity provider is an option, not the default
    expect(parseJwtPrincipal({ sub: 'x', gty: 'client-credentials' }).subject.type).toBe('User')
    const gty = (claims: Record<string, unknown>) => claims.gty === 'client-credentials'
    expect(parseJwtPrincipal({ sub: 'x', gty: 'client-credentials' }, { isSystem: gty }).subject.type).toBe('System')
    expect(parseJwtPrincipal({ sub: 'x' }, { isSystem: () => true }).subject.type).toBe('System')
  })

  it('reads the actor from the act claim, and copies only the chosen claims', () => {
    const principal = parseJwtPrincipal(
      { sub: 'alice', azp: 'support-tool', act: { sub: 'support-tool' }, email: 'a@example.com', secret: 's' },
      { claims: ['email'], roleClaims: [] },
    )
    expect(principal.actor).toEqual({ id: 'support-tool', type: 'System' })
    expect(principal.authentication.id).toBe('alice')
    expect(principal.claims).toEqual({ email: 'a@example.com' })
    expect(principal.roles).toEqual([])
    expect(isDelegated(principal)).toBe(true)
  })

  it('needs a subject', () => {
    expect(() => parseJwtPrincipal({ email: 'a@example.com' })).toThrow("Invalid claims: missing 'sub'")
  })
})

describe('parseSamlPrincipal', () => {
  it('builds a user principal from a verified assertion', () => {
    const principal = parseSamlPrincipal({
      issuer: 'https://idp.example.com',
      nameId: 'ann@example.com',
      sessionIndex: 'session-1',
      authnInstant: '2026-01-01T00:00:00Z',
      sessionNotOnOrAfter: new Date('2026-01-01T08:00:00Z'),
      attributes: {
        'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': ['orders.read', 'orders.write'],
        groups: 'staff',
        department: 'Sales',
      },
    })
    expect(principal).toEqual({
      subject: { id: 'ann@example.com', type: 'User' },
      authentication: {
        id: 'session-1',
        method: 'SAML',
        issuer: 'https://idp.example.com',
        issuedAt: new Date('2026-01-01T00:00:00Z'),
        expiresAt: new Date('2026-01-01T08:00:00Z'),
      },
      roles: ['staff', 'orders.read', 'orders.write'],
      claims: expect.objectContaining({ department: 'Sales' }),
    })
    expect(isSecurityPrincipal(principal)).toBe(true)
  })

  it('takes the role attributes as an option, and needs a NameID', () => {
    const principal = parseSamlPrincipal(
      { nameId: 'bob', attributes: { memberOf: ['a', 'b'], Role: 'c' } },
      { roleAttributes: ['memberOf'] },
    )
    expect(principal.roles).toEqual(['a', 'b'])
    expect(principal.authentication.id).toBe('bob')
    expect(() => parseSamlPrincipal({ nameId: '' })).toThrow("Invalid SAML assertion: missing 'NameID'")
  })
})

describe('AuthenticationMethod', () => {
  it('is open: a principal can have a method that this package does not know', () => {
    const principal: SecurityPrincipal = {
      subject: { id: 'spiffe://example.org/orders', type: 'System' },
      authentication: { id: 'svid-1', method: 'SPIFFE' },
    }
    expect(isSecurityPrincipal(principal)).toBe(true)
    expect(isSecurityPrincipal({ ...principal, authentication: { id: 'x', method: '' } })).toBe(false)
    expect(
      toLogSafePrincipal({ ...principal, authentication: { id: 'x', method: 'mTLS', issuer: 'CN=CA' } })
        ?.authentication,
    ).toEqual({
      method: 'mTLS',
      issuer: 'CN=CA',
    })
  })
})

describe('enrichPrincipal', () => {
  it('adds user details through a cache, and keeps the details that the subject has', async () => {
    const store = new Map<string, Record<string, unknown>>()
    const cache = {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: Record<string, unknown>) => void store.set(key, value),
    }
    let finds = 0
    const provider = {
      find: async (id: string) => {
        finds++
        return id === 'alice' ? { email: 'other@example.com', name: 'Alice' } : undefined
      },
    }

    const enriched = await enrichPrincipal(user, provider, { cache })
    expect(enriched.subject.details).toEqual({ email: 'alice@example.com', name: 'Alice' })
    expect(user.subject.details).toEqual({ email: 'alice@example.com' })
    await enrichPrincipal(user, provider, { cache })
    expect(finds).toBe(1)

    expect(await enrichPrincipal(system, provider)).toBe(system)
    const unknown = { ...user, subject: { id: 'nobody', type: IdentityType.User } }
    expect(await enrichPrincipal(unknown, provider)).toBe(unknown)
  })
})

describe('login policies', () => {
  it('combine rules', async () => {
    expect(await requireAuthenticated(undefined)).toBe(false)
    expect(await requireAuthenticated(system)).toBe(true)
    expect(
      await requireAuthenticated({ ...user, authentication: { ...user.authentication, expiresAt: new Date(0) } }),
    ).toBe(false)
    expect(await requireRoles('admin')(user)).toBe(true)
    expect(await requireAnyRole('writer')(user)).toBe(false)
    expect(await requireIdentityType(IdentityType.System)(system)).toBe(true)
    expect(await allOf(requireAuthenticated, requireRoles('admin'))(system)).toBe(false)
    expect(await anyOf(requireRoles('admin'), requireIdentityType(IdentityType.System))(system)).toBe(true)
    expect(await anyOf()(user)).toBe(false)
    expect(await allOf()(undefined)).toBe(true)
  })
})

describe('createLoginPolicyFilter', () => {
  it('is a filter of @catalyst-ts/filters', () => {
    // A type test: this package declares the shape itself, and this assignment checks that it still fits
    const filter: Filter<{ id: string }, string, undefined> = createLoginPolicyFilter<
      { id: string },
      string,
      undefined
    >({
      policy: () => true,
      principal: () => undefined,
      reject: () => 'rejected',
    })
    expect(typeof filter.around).toBe('function')
  })

  it('stops the chain with the reject result when the policy refuses', async () => {
    type Event = { principal?: SecurityPrincipal }
    const chain = createFilterChain<Event, string, unknown>()
      .use(
        createLoginPolicyFilter<Event, string, unknown>({
          policy: requireRoles('admin'),
          principal: (event) => event.principal,
          reject: (_event, _context, principal) => (principal === undefined ? '401' : '403'),
        }),
      )
      .to(async () => 'ok')

    expect(await chain.execute({ principal: user }, undefined)).toBe('ok')
    expect(await chain.execute({ principal: system }, undefined)).toBe('403')
    expect(await chain.execute({}, undefined)).toBe('401')
  })
})
