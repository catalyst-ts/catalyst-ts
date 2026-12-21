import { isSecurityPrincipal } from '@catalyst-ts/security-principal'
import { describe, expect, it } from 'vitest'

import { parseLambdaPrincipal } from './principal.ts'

const event = (requestContext: Record<string, unknown>) => ({ requestContext })

describe('parseLambdaPrincipal', () => {
  it('reads the claims of an HTTP API JWT authorizer, with the scopes as roles', () => {
    const principal = parseLambdaPrincipal(
      event({
        authorizer: {
          jwt: {
            claims: { iss: 'https://login.example.com', sub: 'ann', exp: '1767229200', roles: ['admin'] },
            scopes: ['orders.read'],
          },
        },
      }),
    )
    expect(principal).toEqual({
      subject: { id: 'ann', type: 'User' },
      authentication: {
        id: 'ann',
        login: 'ann',
        method: 'JWT',
        issuer: 'https://login.example.com',
        expiresAt: new Date('2026-01-01T01:00:00Z'),
      },
      roles: ['admin', 'orders.read'],
      claims: expect.objectContaining({ sub: 'ann', scope: 'orders.read' }),
    })
    expect(isSecurityPrincipal(principal)).toBe(true)
  })

  it('reads the claims of a REST API Cognito user pool authorizer, with the Cognito groups as roles', () => {
    const principal = parseLambdaPrincipal(
      event({ authorizer: { claims: { sub: 'bob', 'cognito:groups': ['staff'] } }, identity: {} }),
    )
    expect(principal?.subject).toEqual({ id: 'bob', type: 'User' })
    expect(principal?.roles).toEqual(['staff'])
  })

  it('reads a Lambda authorizer, by its principalId or by the option', () => {
    const rest = parseLambdaPrincipal(
      event({ authorizer: { principalId: 'carol', integrationLatency: 12, tenant: 't1' } }),
    )
    expect(rest).toEqual({
      subject: { id: 'carol', type: 'User' },
      authentication: { id: 'carol', login: 'carol', method: 'LambdaAuthorizer' },
      roles: [],
      claims: { tenant: 't1' },
    })
    expect(parseLambdaPrincipal(event({ authorizer: { lambda: { user: 'dan' } } }))).toBeUndefined()
    const custom = parseLambdaPrincipal(event({ authorizer: { lambda: { user: 'dan' } } }), {
      lambdaAuthorizer: (context) => ({
        subject: { id: String(context.user), type: 'User' },
        authentication: { id: String(context.user), login: String(context.user), method: 'ApiKey' },
      }),
    })
    expect(custom?.authentication.method).toBe('ApiKey')
  })

  it('reads an IAM caller: a role as a System subject, a Cognito identity as a User subject', () => {
    const role = parseLambdaPrincipal(
      event({
        authorizer: {
          iam: {
            accessKey: 'ASIAEXAMPLE',
            accountId: '111122223333',
            callerId: 'AROAEXAMPLE:orders-service',
            userArn: 'arn:aws:sts::111122223333:assumed-role/orders/orders-service',
            principalOrgId: 'o-example',
            cognitoIdentity: null,
          },
        },
      }),
    )
    expect(role).toEqual({
      subject: { id: 'arn:aws:sts::111122223333:assumed-role/orders/orders-service', type: 'System' },
      authentication: {
        id: 'ASIAEXAMPLE',
        login: 'arn:aws:sts::111122223333:assumed-role/orders/orders-service',
        method: 'IAM',
        issuer: '111122223333',
      },
      roles: [],
      claims: {
        userArn: 'arn:aws:sts::111122223333:assumed-role/orders/orders-service',
        accountId: '111122223333',
        callerId: 'AROAEXAMPLE:orders-service',
        principalOrgId: 'o-example',
      },
    })
    const user = parseLambdaPrincipal(
      event({
        identity: {
          accountId: '111122223333',
          userArn: 'arn:aws:sts::111122223333:assumed-role/app-users/session',
          cognitoIdentityId: 'eu-west-1:1234',
        },
      }),
    )
    expect(user?.subject).toEqual({ id: 'eu-west-1:1234', type: 'User' })

    // The ids of the organization: the login stays the ARN, the subject is the catalog name of the service
    const catalog = parseLambdaPrincipal(
      event({ identity: { accountId: '111122223333', userArn: 'arn:aws:iam::111122223333:role/orders' } }),
      { subjectId: (claims) => `component:shop/${String(claims.userArn).split('/').pop()}` },
    )
    expect(catalog?.subject.id).toBe('component:shop/orders')
    expect(catalog?.authentication.login).toBe('arn:aws:iam::111122223333:role/orders')
  })

  it('reads a client certificate of mutual TLS', () => {
    const certificate = {
      subjectDN: 'CN=orders.internal',
      issuerDN: 'CN=Example CA',
      serialNumber: '01:02',
      validity: { notBefore: 'Jan  1 00:00:00 2026 GMT', notAfter: 'Jan  1 00:00:00 2027 GMT' },
    }
    const principal = parseLambdaPrincipal(event({ authentication: { clientCert: certificate } }))
    expect(principal).toEqual({
      subject: { id: 'CN=orders.internal', type: 'System' },
      authentication: {
        id: '01:02',
        login: 'CN=orders.internal',
        method: 'mTLS',
        issuer: 'CN=Example CA',
        issuedAt: new Date('2026-01-01T00:00:00Z'),
        expiresAt: new Date('2027-01-01T00:00:00Z'),
      },
      roles: [],
      claims: { subjectDN: 'CN=orders.internal', issuerDN: 'CN=Example CA', serialNumber: '01:02' },
    })
    expect(parseLambdaPrincipal(event({ identity: { userArn: null, clientCert: certificate } }))?.subject.id).toBe(
      'CN=orders.internal',
    )
  })

  it('gives undefined without a verified identity', () => {
    expect(parseLambdaPrincipal(event({ identity: { sourceIp: '192.0.2.1', userArn: null } }))).toBeUndefined()
    expect(parseLambdaPrincipal({ httpMethod: 'GET', path: '/' })).toBeUndefined()
    expect(parseLambdaPrincipal(undefined)).toBeUndefined()
  })
})
