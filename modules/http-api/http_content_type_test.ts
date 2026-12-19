import { describe, expect, it } from 'vitest'

import { contentTypeToHeader, parseContentType } from './http_content_type.ts'
import { MediaType } from './http_media_types.ts'

describe('Content Type', () => {
  describe('ContentType constants', () => {
    it('should define common MIME types', () => {
      expect(MediaType.Json).toBe('application/json')
      expect(MediaType.Xml).toBe('application/xml')
      expect(MediaType.Text).toBe('text/plain')
      expect(MediaType.Csv).toBe('text/csv')
      expect(MediaType.FormUrlEncoded).toBe('application/x-www-form-urlencoded')
      expect(MediaType.MultipartFormData).toBe('multipart/form-data')
      expect(MediaType.Binary).toBe('application/octet-stream')
      expect(MediaType.Pdf).toBe('application/pdf')
      expect(MediaType.Png).toBe('image/png')
      expect(MediaType.Jpeg).toBe('image/jpeg')
    })
  })

  describe('Base Media Type Parsing', () => {
    it('should return simple content types unchanged', () => {
      const simpleTypes = ['application/json', 'text/plain', 'application/xml', 'image/png']
      simpleTypes.forEach((type) => {
        // Also verifies normalization (inputs in lowercase remain unchanged)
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

    it('should normalize mixed-case media types', () => {
      const input = 'APPLICATION/JSON; Charset=UTF-8'
      const result = parseContentType(input)
      expect(result.mediaType).toBe('application/json')
      expect(result.parameters['charset']).toBe('utf-8')
    })
  })

  describe('Profile Extraction', () => {
    it('should return undefined when no profile parameter exists', () => {
      const types = [
        'application/json',
        'application/json; charset=utf-8',
        'text/plain',
        'application/vnd.example.user+json; version=2',
      ]
      types.forEach((type) => {
        expect(parseContentType(type).profile).toBeUndefined()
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
        expect(parseContentType(input).profile).toBe(expected)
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
        expect(parseContentType(input).profile).toBe(expected)
      })
    })

    it('should lowercase profile parameter values', () => {
      const input = 'application/json; Profile="Value With UPPER Case"'
      const result = parseContentType(input)
      expect(result.parameters['profile']).toBe('value with upper case')
    })
  })

  describe('Vendor Type Extraction', () => {
    it('should return undefined for non-vendor content types', () => {
      const types = ['application/json', 'text/plain', 'application/xml', 'application/hal+json']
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

    it('should throw error for duplicate parameters', () => {
      // Duplicate parameters should cause an error.
      expect(() => parseContentType('application/json; charset=utf-8; charset=ascii')).toThrow(
        "Duplicate parameter: 'charset'",
      )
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
  })

  describe('Parameter Handling', () => {
    it('should handle quoted parameter values', () => {
      const cases = [
        { input: 'application/json; version="2.0"', version: '2.0' },
        {
          input: 'application/json; profile="https://example.com/schema"',
          profile: 'https://example.com/schema',
        },
      ]
      cases.forEach(({ input, profile, version }) => {
        const result = parseContentType(input)
        if (profile) {
          expect(result.profile).toBe(profile)
        }
        if (version) {
          expect(result.parameters['version']).toBe(version)
        }
      })
    })

    it('should handle multiple parameters', () => {
      const input = 'application/json; charset=utf-8; version="2.0"; profile="https://example.com/schema"'
      const parsed = parseContentType(input)
      expect(parsed.mediaType).toBe('application/json')
      expect(parsed.parameters['charset']).toBe('utf-8')
      expect(parsed.parameters['version']).toBe('2.0')
      expect(parsed.profile).toBe('https://example.com/schema')
    })
  })

  describe('contentTypeToHeader', () => {
    it('should convert simple content types', () => {
      const cases = [
        {
          input: {
            mediaType: 'application/json',
            parameters: {} as Record<string, string>,
          },
          expected: 'application/json',
        },
        {
          input: {
            mediaType: 'text/plain',
            parameters: {} as Record<string, string>,
          },
          expected: 'text/plain',
        },
      ]
      cases.forEach(({ input, expected }) => {
        expect(contentTypeToHeader(input)).toBe(expected)
      })
    })

    it('should include parameters', () => {
      const cases = [
        {
          input: {
            mediaType: 'application/json',
            parameters: { charset: 'utf-8' } as Record<string, string>,
          },
          expected: 'application/json; charset=utf-8',
        },
        {
          input: {
            mediaType: 'text/plain',
            parameters: { charset: 'utf-8', format: 'flowed' } as Record<string, string>,
          },
          expected: 'text/plain; charset=utf-8; format=flowed',
        },
      ]
      cases.forEach(({ input, expected }) => {
        expect(contentTypeToHeader(input)).toBe(expected)
      })
    })

    it('should quote parameter values with special characters', () => {
      const cases = [
        {
          input: {
            mediaType: 'application/json',
            parameters: { profile: 'https://example.com/schema' } as Record<string, string>,
          },
          expected: 'application/json; profile="https://example.com/schema"',
        },
        {
          input: {
            mediaType: 'application/json',
            parameters: { custom: 'value with spaces' } as Record<string, string>,
          },
          expected: 'application/json; custom="value with spaces"',
        },
      ]
      cases.forEach(({ input, expected }) => {
        expect(contentTypeToHeader(input)).toBe(expected)
      })
    })

    it('should skip empty parameters', () => {
      const input = {
        mediaType: 'application/json',
        parameters: { charset: 'utf-8', empty: '' } as Record<string, string>,
      }
      expect(contentTypeToHeader(input)).toBe('application/json; charset=utf-8')
    })

    it('should handle vendor types and suffixes', () => {
      const input = {
        mediaType: 'application/json',
        vendorType: 'example.user',
        parameters: { version: '2' } as Record<string, string>,
      }
      expect(contentTypeToHeader(input)).toBe('application/vnd.example.user+json; version=2')
    })

    it('should handle multiple vendor type segments', () => {
      const input = {
        mediaType: 'application/json',
        vendorType: 'company.entity.v2',
        parameters: { charset: 'utf-8' } as Record<string, string>,
      }
      expect(contentTypeToHeader(input)).toBe('application/vnd.company.entity.v2+json; charset=utf-8')
    })

    it('should include profile as a parameter if present', () => {
      const cases = [
        {
          input: {
            mediaType: 'application/json',
            profile: 'https://example.com/schema',
            parameters: {} as Record<string, string>,
          },
          expected: 'application/json; profile="https://example.com/schema"',
        },
        {
          input: {
            mediaType: 'application/json',
            profile: 'https://example.com/schema',
            parameters: { charset: 'utf-8' } as Record<string, string>,
          },
          expected: 'application/json; profile="https://example.com/schema"; charset=utf-8',
        },
        {
          input: {
            mediaType: 'application/json',
            vendorType: 'example.user',
            profile: 'https://example.com/user-schema',
            parameters: { version: '2' } as Record<string, string>,
          },
          expected: 'application/vnd.example.user+json; profile="https://example.com/user-schema"; version=2',
        },
      ]
      cases.forEach(({ input, expected }) => {
        expect(contentTypeToHeader(input)).toBe(expected)
      })
    })

    it('should handle profile parameter precedence', () => {
      const input = {
        mediaType: 'application/json',
        profile: 'https://example.com/schema',
        parameters: { profile: 'https://example.com/override' } as Record<string, string>,
      }
      // The profile attribute should take precedence over a profile in parameters
      expect(contentTypeToHeader(input)).toBe('application/json; profile="https://example.com/schema"')
    })
  })
  describe('Error messages', () => {
    it('name the value that failed', () => {
      expect(() => parseContentType('text')).toThrow("Invalid content type 'text': must include both type and subtype")
      expect(() => parseContentType('a/b/c')).toThrow("Invalid content type 'a/b/c': must have only one '/'")
      expect(() => parseContentType('te[xt/plain')).toThrow(
        "Invalid content type 'te[xt/plain': invalid characters in the type",
      )
      expect(() => parseContentType('text/a+b+c')).toThrow(
        "Invalid content type 'text/a+b+c': can have only one suffix",
      )
      expect(() => parseContentType('text/pl#ain')).toThrow(
        "Invalid content type 'text/pl#ain': invalid characters in the subtype",
      )
    })
  })
})
