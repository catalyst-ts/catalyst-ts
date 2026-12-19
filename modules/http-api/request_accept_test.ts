import { describe, expect, it } from 'vitest'

import { MediaType, WildcardMediaType } from './http_media_types.ts'
import { parseAccept } from './request_accept.ts'

describe('Accept Header', () => {
  describe('Accept constants', () => {
    it('should define common Accept values', () => {
      expect(MediaType.Json).toBe('application/json')
      expect(MediaType.Xml).toBe('application/xml')
      expect(MediaType.Text).toBe('text/plain')
      expect(MediaType.Html).toBe('text/html')
      expect(WildcardMediaType.Any).toBe('*/*')
    })
  })

  describe('parseAccept', () => {
    it('should parse simple media types', () => {
      const result = parseAccept(['text/html, application/json'])
      expect(result.mediaRanges).toHaveLength(2)
      expect(result.mediaRanges[0].mediaType).toBe('text/html')
      expect(result.mediaRanges[0].quality).toBe(1.0)
      expect(result.mediaRanges[1].mediaType).toBe('application/json')
      expect(result.mediaRanges[1].quality).toBe(1.0)
    })

    it('should parse quality values and sort by descending quality', () => {
      const result = parseAccept(['text/html;q=0.7, application/json;q=0.8'])
      expect(result.mediaRanges).toHaveLength(2)
      // Should be sorted by quality (highest first)
      expect(result.mediaRanges[0].mediaType).toBe('application/json')
      expect(result.mediaRanges[0].quality).toBe(0.8)
      expect(result.mediaRanges[1].mediaType).toBe('text/html')
      expect(result.mediaRanges[1].quality).toBe(0.7)
    })

    it('should handle parameters along with quality values', () => {
      const result = parseAccept(['text/html;level=1;q=0.7, application/json;version=2'])
      expect(result.mediaRanges).toHaveLength(2)

      // "application/json" has the default q=1.0, so should come first.
      const json = result.mediaRanges[0]
      expect(json.mediaType).toBe('application/json')
      expect(json.quality).toBe(1.0)
      expect(json.parameters['version']).toBe('2')

      const html = result.mediaRanges[1]
      expect(html.mediaType).toBe('text/html')
      expect(html.quality).toBe(0.7)
      expect(html.parameters['level']).toBe('1')
    })

    it('should handle wildcards', () => {
      const result = parseAccept(['text/*, */*, application/json'])
      expect(result.mediaRanges).toHaveLength(3)
      // With all q=1.0, the order should be preserved.
      expect(result.mediaRanges[0].mediaType).toBe('text/*')
      expect(result.mediaRanges[1].mediaType).toBe('*/*')
      expect(result.mediaRanges[2].mediaType).toBe('application/json')
    })

    it('should handle quoted strings in parameters', () => {
      const result = parseAccept(['text/html;foo="bar, baz";q=0.9'])
      expect(result.mediaRanges).toHaveLength(1)
      expect(result.mediaRanges[0].parameters['foo']).toBe('bar, baz')
      expect(result.mediaRanges[0].quality).toBe(0.9)
    })

    it('should validate quality values', () => {
      const invalidQualities = ['text/html;q=1.1', 'text/html;q=-0.1', 'text/html;q=invalid']
      invalidQualities.forEach((value) => {
        expect(() => parseAccept([value])).toThrow('Quality value must be between 0 and 1')
      })
    })

    it('should round quality values to 3 decimal places', () => {
      const result = parseAccept(['text/html;q=0.12345'])
      expect(result.mediaRanges[0].quality).toBe(0.123)
    })

    it('should throw for invalid media ranges', () => {
      const invalidRanges = [
        'text', // Missing subtype
        '/html', // Missing type
        'text/', // Empty subtype
        '/', // Empty type and subtype
        'text//html', // Multiple slashes
        'text/html?invalid', // Invalid characters
        'text/html#invalid', // Invalid characters
        'text/html invalid', // Spaces
      ]
      invalidRanges.forEach((value) => {
        expect(() => parseAccept([value])).toThrow()
      })
    })

    it('should handle complex Accept headers', () => {
      const value = 'text/html, application/xhtml+xml, application/xml;q=0.9, */*;q=0.8'
      const result = parseAccept([value])
      expect(result.mediaRanges).toHaveLength(4)

      // Sorted by quality (1.0, 1.0, 0.9, 0.8)
      expect(result.mediaRanges[0].mediaType).toBe('text/html')
      expect(result.mediaRanges[0].quality).toBe(1.0)

      expect(result.mediaRanges[1].mediaType).toBe('application/xhtml+xml')
      expect(result.mediaRanges[1].quality).toBe(1.0)

      expect(result.mediaRanges[2].mediaType).toBe('application/xml')
      expect(result.mediaRanges[2].quality).toBe(0.9)

      expect(result.mediaRanges[3].mediaType).toBe('*/*')
      expect(result.mediaRanges[3].quality).toBe(0.8)
    })

    it('should throw for duplicate quality parameters', () => {
      expect(() => parseAccept(['text/html;q=0.8;q=0.9'])).toThrow('Duplicate q parameter in media range')
    })

    it('should throw for duplicate non-quality parameters', () => {
      expect(() => parseAccept(['text/html;foo=bar;foo=baz'])).toThrow("Duplicate parameter 'foo' in media range")
    })

    it('should throw if a parameter does not contain an "=" sign', () => {
      expect(() => parseAccept(['text/html;foo'])).toThrow('Parameter must be a key=value pair')
    })

    it('should throw for invalid parameter names', () => {
      expect(() => parseAccept(['text/html;foo(=bar'])).toThrow("Invalid parameter name: 'foo('")
    })

    it('should trim whitespace around media types and parameters', () => {
      const result = parseAccept(['  text/html  ;  foo = bar  ; q = 0.9  '])
      expect(result.mediaRanges).toHaveLength(1)
      expect(result.mediaRanges[0].mediaType).toBe('text/html')
      expect(result.mediaRanges[0].parameters['foo']).toBe('bar')
      expect(result.mediaRanges[0].quality).toBe(0.9)
    })

    it('should support parameter values containing "=" characters', () => {
      const result = parseAccept(['text/html;foo=bar=baz'])
      expect(result.mediaRanges).toHaveLength(1)
      expect(result.mediaRanges[0].parameters['foo']).toBe('bar=baz')
    })

    it('should combine multiple header lines correctly', () => {
      // Two separate header lines should be joined into a single comma-separated string.
      const result = parseAccept(['text/html;q=0.8', 'application/json'])
      expect(result.mediaRanges).toHaveLength(2)
      // "application/json" has default quality 1.0 and should come first.
      expect(result.mediaRanges[0].mediaType).toBe('application/json')
      expect(result.mediaRanges[0].quality).toBe(1.0)
      expect(result.mediaRanges[1].mediaType).toBe('text/html')
      expect(result.mediaRanges[1].quality).toBe(0.8)
    })

    it('should return an empty Accept object for an empty header array', () => {
      const result = parseAccept([])
      expect(result.mediaRanges).toHaveLength(0)
    })

    it('should throw for empty header values', () => {
      expect(() => parseAccept([''])).toThrow('Media range cannot be empty')
    })
  })
  describe('Error messages', () => {
    it('name the value that failed', () => {
      expect(() => parseAccept(['text'])).toThrow("Invalid media range 'text': must include both type and subtype")
      expect(() => parseAccept(['a/b/c'])).toThrow("Invalid media range 'a/b/c': must have only one '/'")
      expect(() => parseAccept(['text/a+b+c'])).toThrow("Invalid media range 'text/a+b+c': can have only one suffix")
      expect(() => parseAccept(['text/html;q=2'])).toThrow("Quality value must be between 0 and 1: '2'")
    })
  })
})
