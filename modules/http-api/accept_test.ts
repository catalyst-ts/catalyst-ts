import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { parseAccept } from './accept.ts'
import { MediaType, WildcardMediaType } from './media_type.ts'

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

    it('should parse quality values', () => {
      const result = parseAccept(['text/html;q=0.7, application/json;q=0.8'])
      expect(result.mediaRanges).toHaveLength(2)
      // Should be sorted by quality
      expect(result.mediaRanges[0].mediaType).toBe('application/json')
      expect(result.mediaRanges[0].quality).toBe(0.8)
      expect(result.mediaRanges[1].mediaType).toBe('text/html')
      expect(result.mediaRanges[1].quality).toBe(0.7)
    })

    it('should handle parameters', () => {
      const result = parseAccept(['text/html;level=1;q=0.7, application/json;version=2'])
      expect(result.mediaRanges).toHaveLength(2)

      const html = result.mediaRanges[1] // Lower quality, so second
      expect(html.mediaType).toBe('text/html')
      expect(html.quality).toBe(0.7)
      expect(html.parameters['level']).toBe('1')

      const json = result.mediaRanges[0] // Higher quality (default 1.0), so first
      expect(json.mediaType).toBe('application/json')
      expect(json.quality).toBe(1.0)
      expect(json.parameters['version']).toBe('2')
    })

    it('should handle wildcards', () => {
      const result = parseAccept(['text/*, */*, application/json'])
      expect(result.mediaRanges).toHaveLength(3)
      expect(result.mediaRanges[0].mediaType).toBe('text/*')
      expect(result.mediaRanges[1].mediaType).toBe('*/*')
      expect(result.mediaRanges[2].mediaType).toBe('application/json')
    })

    it('should handle empty input', () => {
      const result = parseAccept([''])
      expect(result.mediaRanges).toHaveLength(0)
    })

    it('should handle quoted strings in parameters', () => {
      const result = parseAccept(['text/html;foo="bar, baz";q=0.9'])
      expect(result.mediaRanges).toHaveLength(1)
      expect(result.mediaRanges[0].parameters['foo']).toBe('bar, baz')
      expect(result.mediaRanges[0].quality).toBe(0.9)
    })

    it('should validate quality values', () => {
      const invalidQualities = [
        'text/html;q=1.1',
        'text/html;q=-0.1',
        'text/html;q=invalid',
      ]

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

      // Should be sorted by quality
      expect(result.mediaRanges[0].mediaType).toBe('text/html')
      expect(result.mediaRanges[0].quality).toBe(1.0)

      expect(result.mediaRanges[1].mediaType).toBe('application/xhtml+xml')
      expect(result.mediaRanges[1].quality).toBe(1.0)

      expect(result.mediaRanges[2].mediaType).toBe('application/xml')
      expect(result.mediaRanges[2].quality).toBe(0.9)

      expect(result.mediaRanges[3].mediaType).toBe('*/*')
      expect(result.mediaRanges[3].quality).toBe(0.8)
    })
  })
})
