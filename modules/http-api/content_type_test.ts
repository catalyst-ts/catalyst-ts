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
        expect(parseContentType(type).mediaType).toBe(type)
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
        expect(parseContentType(input).mediaType).toBe(expected)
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
        expect(parseContentType(input).mediaType).toBe(expected)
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

  describe('parsevendorType', () => {
    it('should return undefined for non-vendor content types', () => {
      const types = [
        'application/json',
        'text/plain',
        'application/xml',
        'application/hal+json',
      ]

      types.forEach((type) => {
        expect(parseContentType(type).vendorType).toBeUndefined()
      })
    })

    it('should extract vendor type from vendor content types', () => {
      const cases = [
        {
          input: 'application/vnd.example.user+json',
          expected: 'example.user',
        },
        {
          input: 'application/vnd.company.entity.v2+json',
          expected: 'company.entity.v2',
        },
        {
          input: 'application/vnd.acme.resource+xml',
          expected: 'acme.resource',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).vendorType).toBe(expected)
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
          expected: 'company.entity.v2',
        },
      ]

      cases.forEach(({ input, expected }) => {
        expect(parseContentType(input).vendorType).toBe(expected)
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
      expect(result.mediaType).toBe('application/json')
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

      cases.forEach(({ input, profile }) => {
        if (profile) {
          expect(parseContentType(input).schemaLocation).toBe(profile)
        }
      })
    })

    it('should handle multiple parameters', () => {
      const input = 'application/json; charset=utf-8; version="2.0"; profile="https://example.com/schema"'

      const parsed = parseContentType(input)
      expect(parsed.mediaType).toBe('application/json')
      expect(parsed.schemaLocation).toBe('https://example.com/schema')
    })
  })
})
