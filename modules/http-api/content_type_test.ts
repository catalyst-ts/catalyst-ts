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
    it('should throw error for empty content types', () => {
      const emptyInputs = ['', ' ', '\t', '\n']

      emptyInputs.forEach((input) => {
        expect(() => parseContentType(input)).toThrow('Content type cannot be empty')
      })
    })

    it('should throw error for malformed media types', () => {
      const malformedInputs = [
        'application', // Missing subtype
        '/json', // Missing type
        'application/', // Empty subtype
        '/', // Empty type and subtype
        'application//json', // Multiple slashes in media type
      ]

      malformedInputs.forEach((input) => {
        expect(() => parseContentType(input)).toThrow()
      })
    })

    it('should throw error for invalid characters in type/subtype', () => {
      const invalidChars = [
        'application/json?', // Question mark
        'application/json#', // Hash
        'application/<xml>', // Angle brackets
        'text/plain:1.0', // Colon
        'image/png[1]', // Square brackets
        'application/json\\ext', // Backslash
        'text/plain space', // Space in subtype
        'text space/plain', // Space in type
      ]

      invalidChars.forEach((input) => {
        expect(() => parseContentType(input)).toThrow()
      })
    })

    it('should throw error for invalid parameter names', () => {
      const invalidParams = [
        'application/json; @param=value', // @ symbol
        'application/json; param:name=value', // Colon
        'application/json; param[1]=value', // Square brackets
        'application/json; =value', // Empty parameter name
        'application/json; param name=value', // Space in parameter name
      ]

      invalidParams.forEach((input) => {
        expect(() => parseContentType(input)).toThrow(/Invalid parameter name|Parameter name cannot be empty/)
      })
    })

    it('should handle valid but complex content types', () => {
      const validComplex = [
        'application/json; profile=https://example.com/schema?version=1&format=full',
        'application/vnd.company.entity.v2+json; charset=utf-8; profile="http://api.example.com/schemas/user?v=2"',
        'application/json; param=value; param2="value with = sign"',
        'application/vnd.custom.v1.2+json; profile=http://example.com/path/to/schema?query=1&format=json',
      ]

      validComplex.forEach((input) => {
        expect(() => parseContentType(input)).not.toThrow()
      })
    })

    it('should lowercase parameter values', () => {
      const input = 'application/json; Profile="Value With UPPER Case"'
      const result = parseContentType(input)
      expect(result.parameters['profile']).toBe('value with upper case')
    })

    it('should normalize type and parameter names to lowercase', () => {
      const input = 'APPLICATION/JSON; Profile=value; Charset=UTF-8'
      const result = parseContentType(input)
      expect(result.contentType).toBe('application/json')
      expect(result.parameters['profile']).toBe('value')
      expect(result.parameters['charset']).toBe('utf-8')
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
