import { isSecurityPrincipal } from '@catalyst-ts/security-principal'
import { describe, expect, it } from 'vitest'

import { parseAccessPrincipal, parseWorkerPrincipal } from './principal.ts'

const withCertificate = (tlsClientAuth: Record<string, string>) =>
  Object.assign(new Request('https://api.example.com/orders'), { cf: { tlsClientAuth } }) as Request

const verified = {
  certPresented: '1',
  certVerified: 'SUCCESS',
  certRevoked: '0',
  certSubjectDN: 'CN=orders.internal',
  certIssuerDN: 'CN=Example CA',
  certSerial: '0102',
  certFingerprintSHA256: 'ab12',
  certNotBefore: 'Jan  1 00:00:00 2026 GMT',
  certNotAfter: 'Jan  1 00:00:00 2027 GMT',
}

describe('parseWorkerPrincipal', () => {
  it('reads a client certificate that Cloudflare verified', () => {
    const principal = parseWorkerPrincipal(withCertificate(verified))
    expect(principal).toEqual({
      subject: { id: 'CN=orders.internal', type: 'System' },
      authentication: {
        id: 'ab12',
        login: 'CN=orders.internal',
        method: 'mTLS',
        issuer: 'CN=Example CA',
        issuedAt: new Date('2026-01-01T00:00:00Z'),
        expiresAt: new Date('2027-01-01T00:00:00Z'),
      },
      roles: [],
      claims: {
        subjectDN: 'CN=orders.internal',
        issuerDN: 'CN=Example CA',
        serialNumber: '0102',
        fingerprintSHA256: 'ab12',
      },
    })
    expect(isSecurityPrincipal(principal)).toBe(true)
    const mapped = parseWorkerPrincipal(withCertificate(verified), { authenticationId: 'serialNumber' })
    expect(mapped?.authentication.id).toBe('0102')
  })

  it('gives undefined without a certificate, or for a certificate that did not pass the check', () => {
    expect(parseWorkerPrincipal(new Request('https://api.example.com/'))).toBeUndefined()
    expect(parseWorkerPrincipal(withCertificate({ ...verified, certPresented: '0' }))).toBeUndefined()
    expect(
      parseWorkerPrincipal(withCertificate({ ...verified, certVerified: 'FAILED:self signed certificate' })),
    ).toBeUndefined()
    expect(parseWorkerPrincipal(withCertificate({ ...verified, certRevoked: '1' }))).toBeUndefined()
  })
})

describe('parseAccessPrincipal', () => {
  it('makes a User from a user token, with the email as a detail', () => {
    const principal = parseAccessPrincipal({
      iss: 'https://team.cloudflareaccess.com',
      sub: '7335d417-61da-459d-899c-0a01c76a2f94',
      email: 'ann@example.com',
      type: 'app',
      iat: 1767225600,
    })
    expect(principal.subject).toEqual({
      id: '7335d417-61da-459d-899c-0a01c76a2f94',
      type: 'User',
      details: { email: 'ann@example.com' },
    })
    expect(principal.authentication.issuer).toBe('https://team.cloudflareaccess.com')
  })

  it('makes a System from a service token', () => {
    const principal = parseAccessPrincipal({
      iss: 'https://team.cloudflareaccess.com',
      sub: '',
      common_name: '88bf3b6d86161464f6509f7219099e57.access',
      type: 'app',
    })
    expect(principal.subject).toEqual({ id: '88bf3b6d86161464f6509f7219099e57.access', type: 'System' })
  })
})
