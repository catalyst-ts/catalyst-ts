import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { ContentType, parseContentType } from './content_type.ts'

describe('Content Type', () => {
  describe('ContentType constants', () => {
    it('should define common MIME types', () => {
      expect(ContentType.Json).toBe('application/json')
      expect(ContentType.Xml).toBe('application/xml')
      expect(ContentType.Text).toBe('text/plain')
      expect(ContentType.Csv).toBe('text/csv')
      expect(ContentType.FormUrlEncoded).toBe('application/x-www-form-urlencoded')
      expect(ContentType.MultipartFormData).toBe('multipart/form-data')
      expect(ContentType.Binary).toBe('application/octet-stream')
      expect(ContentType.Pdf).toBe('application/pdf')
      expect(ContentType.Png).toBe('image/png')
      expect(ContentType.Jpeg).toBe('image/jpeg')
    })
  })

  describe('parseBaseContentType', () => {
    it('should return simple content types unchanged', () => {
      const simpleTypes = [
        'application/json',
        'text/plain',
        'application/xml',
        'image/png',
      ]

      simpleTypes.forEach((type) => {
        expect(parseContentType(type).contentType).toBe(type)
      })
    })

    it('should strip parameters from content type', () => {
      const cases = [
        {
          input: 'application/json; charset=utf-8',
          expected: 'application/json',
        },
        {
          input: 'application/json; profile=https://example.com/schema',
          expected: 'application/json',
        },
        {
          input: 'text/plain; charset=utf-8; format=flowed',
          expected: 'text/plain',
        },
        {
          input: 'application/json;charset=utf-8;profile=https://example.com/schema',
          expected: 'application/json',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).contentType).toBe(expected)
      })
    })

    it('should handle vendor and suffix variations', () => {
      const cases = [
        {
          input: 'application/vnd.example.user+json',
          expected: 'application/json',
        },
        {
          input: 'application/hal+json; profile=https://example.com/schema',
          expected: 'application/json',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).contentType).toBe(expected)
      })
    })
  })

  describe('parseSchemaLocation', () => {
    it('should return undefined when no profile parameter exists', () => {
      const types = [
        'application/json',
        'application/json; charset=utf-8',
        'text/plain',
        'application/vnd.example.user+json; version=2',
      ]

      types.forEach((type) => {
        expect(parseContentType(type).schemaLocation).toBeUndefined()
      })
    })

    it('should extract profile URL from content type', () => {
      const cases = [
        {
          input: 'application/json; profile=https://example.com/schema',
          expected: 'https://example.com/schema',
        },
        {
          input: 'application/json; charset=utf-8; profile=https://example.com/schema',
          expected: 'https://example.com/schema',
        },
        {
          input: 'application/vnd.example.user+json; profile=https://example.com/user-schema',
          expected: 'https://example.com/user-schema',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaLocation).toBe(expected)
      })
    })

    it('should handle various profile parameter formats', () => {
      const cases = [
        {
          input: 'application/json;profile=https://example.com/schema',
          expected: 'https://example.com/schema',
        },
        {
          input: 'application/json; profile="https://example.com/schema"',
          expected: 'https://example.com/schema',
        },
        {
          input: 'application/json;   profile=https://example.com/schema',
          expected: 'https://example.com/schema',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaLocation).toBe(expected)
      })
    })
  })

  describe('parseSchemaId', () => {
    it('should return undefined for non-vendor content types', () => {
      const types = [
        'application/json',
        'text/plain',
        'application/xml',
        'application/hal+json',
      ]

      types.forEach((type) => {
        expect(parseContentType(type).schemaId).toBeUndefined()
      })
    })

    it('should extract schema id from vendor content types', () => {
      const cases = [
        {
          input: 'application/vnd.example.user+json',
          expected: 'example.user',
        },
        {
          input: 'application/vnd.company.entity.v2+json',
          expected: 'company.entity',
        },
        {
          input: 'application/vnd.acme.resource+xml',
          expected: 'acme.resource',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaId).toBe(expected)
      })
    })

    it('should handle content types with parameters', () => {
      const cases = [
        {
          input: 'application/vnd.example.user+json; charset=utf-8',
          expected: 'example.user',
        },
        {
          input: 'application/vnd.company.entity+json; version=2',
          expected: 'company.entity',
        },
        {
          input: 'application/vnd.company.entity.v2+json; version=2',
          expected: 'company.entity',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaId).toBe(expected)
      })
    })
  })

  describe('parseSchemaVersion', () => {
    it('should return undefined when no version exists', () => {
      const types = [
        'application/json',
        'application/vnd.example.user+json',
        'application/json; charset=utf-8',
        'text/plain',
      ]

      types.forEach((type) => {
        expect(parseContentType(type).schemaVersion).toBeUndefined()
      })
    })

    it('should extract version from parameter', () => {
      const cases = [
        {
          input: 'application/json; version=2',
          expected: '2',
        },
        {
          input: 'application/vnd.example.user+json; version=1.0',
          expected: '1.0',
        },
        {
          input: 'application/json; charset=utf-8; version=2.1',
          expected: '2.1',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaVersion).toBe(expected)
      })
    })

    it('should extract version from vendor type', () => {
      const cases = [
        {
          input: 'application/vnd.example.user.v2+json',
          expected: '2',
        },
        {
          input: 'application/vnd.company.entity.v1.0+json',
          expected: '1.0',
        },
        {
          input: 'application/vnd.acme.resource.v2.1+xml',
          expected: '2.1',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaVersion).toBe(expected)
      })
    })

    it('should prefer parameter version over vendor type version', () => {
      const cases = [
        {
          input: 'application/vnd.example.user.v1+json; version=2',
          expected: '2',
        },
        {
          input: 'application/vnd.company.entity.v2.0+json; version=3.0',
          expected: '3.0',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).schemaVersion).toBe(expected)
      })
    })
  })

  describe('Input Validation', () => {
    it('should handle invalid inputs', () => {
      const invalidInputs = [
        'application/+json',
      ]

      invalidInputs.forEach((input) => {
        const parsed = parseContentType(input)
        expect(parsed.contentType).toBe(input)
        expect(parsed.schemaId).toBeUndefined()
        expect(parsed.schemaVersion).toBeUndefined()
        expect(parsed.schemaLocation).toBeUndefined()
      })
    })
  })

  describe('Parameter Handling', () => {
    it('should handle quoted parameter values', () => {
      const cases = [
        {
          input: 'application/json; version="2.0"',
          version: '2.0',
        },
        {
          input: 'application/json; profile="https://example.com/schema"',
          profile: 'https://example.com/schema',
        },
      ]

      cases.forEach(({ input, version, profile }) => {
        if (version) {
          expect(parseContentType(input).schemaVersion).toBe(version)
        }
        if (profile) {
          expect(parseContentType(input).schemaLocation).toBe(profile)
        }
      })
    })

    it('should handle multiple parameters', () => {
      const input = 'application/json; charset=utf-8; version="2.0"; profile="https://example.com/schema"'

      const parsed = parseContentType(input)
      expect(parsed.contentType).toBe('application/json')
      expect(parsed.schemaVersion).toBe('2.0')
      expect(parsed.schemaLocation).toBe('https://example.com/schema')
    })
  })
})
