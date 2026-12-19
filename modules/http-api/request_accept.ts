import { parseParameter } from './http_parameters.ts'

/**
 * Represents a single media type in the Accept header with its parameters and quality value.
 * See RFC 7231 Section 5.3.2
 */
export interface MediaRange {
  /**
   * The base media type without parameters.
   * Examples:
   * - "text/html"
   * - "application/json"
   */
  readonly mediaType: string

  /**
   * The quality value (q-value) indicating the relative preference.
   * Range is 0.0 to 1.0, with 1.0 being the default if not specified.
   */
  readonly quality: number

  /**
   * Media type parameters excluding the q-value.
   * Parameter names are case-insensitive.
   */
  readonly parameters: Record<string, string>
}

/**
 * Represents a parsed Accept header value.
 * See RFC 7231 Section 5.3.2
 */
export interface Accept {
  /**
   * List of media ranges in order of appearance.
   * Use quality values to determine preference.
   */
  readonly mediaRanges: MediaRange[]
}

/**
 * Validates and normalizes a media range string.
 * @throws Error if media range is invalid
 */
function validateMediaRange(value: string): string {
  if (value.trim().length === 0) {
    throw new Error('Media range cannot be empty')
  }

  // Normalize by trimming and lowercasing.
  const trimmed = value.trim().toLowerCase()

  // Split on ';' to separate the media type from parameters.
  const [mediaType, ..._] = trimmed.split(';')

  // Split the media type on '/'
  const [type, subtype, ...extra] = mediaType.trim().split('/')

  if (type === undefined || type.trim().length === 0 || subtype === undefined || subtype.trim().length === 0) {
    throw new Error(`Invalid media range '${value}': must include both type and subtype`)
  }

  if (extra.length > 0) {
    throw new Error(`Invalid media range '${value}': must have only one '/'`)
  }

  // Disallow certain characters in type and subtype (except "*" is allowed)
  const invalidPattern = /^.*[?#<>:[\]\\ ].*$/

  if (type !== '*' && invalidPattern.test(type)) {
    throw new Error(`Invalid media range '${value}': invalid characters in the type`)
  }

  // For subtype, handle the optional +suffix case.
  const subtypeParts = subtype.split('+')
  if (subtypeParts.length > 2) {
    throw new Error(`Invalid media range '${value}': can have only one suffix`)
  }

  for (const part of subtypeParts) {
    if (part !== '*' && invalidPattern.test(part)) {
      throw new Error(`Invalid media range '${value}': invalid characters in the subtype`)
    }
  }

  return trimmed
}

/**
 * Parses a quality value (q-value).
 * @throws Error if q-value is invalid
 */
function parseQuality(value: string): number {
  const q = parseFloat(value)
  if (Number.isNaN(q) || q < 0 || q > 1) {
    throw new Error(`Quality value must be between 0 and 1: '${value}'`)
  }
  // RFC specifies a maximum of 3 decimal digits.
  return Math.round(q * 1000) / 1000
}

/**
 * Parses a single media range string into its components.
 */
function parseMediaRange(value: string): MediaRange {
  // Validate and normalize the media range.
  value = validateMediaRange(value)

  // Split out the media type and any parameters.
  const [mediaType, ...paramParts] = value.split(';')

  const parameters: Record<string, string> = {}
  let quality = 1.0 // Default q-value

  for (const part of paramParts) {
    // Skip empty parts (in case of trailing semicolons or extra spaces).
    if (part.trim() === '') continue

    const [key, paramValue] = parseParameter(part)
    if (key === 'q') {
      if (quality !== 1.0) {
        throw new Error('Duplicate q parameter in media range')
      }
      quality = parseQuality(paramValue)
    } else {
      if (parameters[key] !== undefined) {
        throw new Error(`Duplicate parameter '${key}' in media range`)
      }
      parameters[key] = paramValue
    }
  }

  return {
    mediaType: mediaType.trim(),
    quality,
    parameters,
  }
}

/**
 * Parses an Accept header value into its components.
 * See RFC 7231 Section 5.3.2
 *
 * Examples:
 * - "text/html, application/xhtml+xml, application/xml;q=0.9, application/json;q=0.8"
 * - "application/json, text/plain;q=0.5"
 * - "image/*"
 */
export function parseAccept(values: string[]): Accept {
  if (values.length === 0) {
    return { mediaRanges: [] }
  }
  if (values.length === 1) {
    return parseSingle(values[0])
  }
  return parseMultiple(values)
}

/**
 * Parses multiple Accept header lines by joining them into a single string.
 * This is compliant with RFC 7230 Section 3.2.2.
 */
function parseMultiple(values: string[]): Accept {
  // Combine multiple header lines into one comma‐separated string.
  const combined = values.join(',')
  return parseSingle(combined)
}

/**
 * Parses a single Accept header string.
 */
function parseSingle(value: string): Accept {
  // Split on commas but ignore commas that appear within quoted strings.
  const parts = value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)

  const mediaRanges = parts.map((part) => parseMediaRange(part)).sort((a, b) => b.quality - a.quality) // Sort by descending quality

  return { mediaRanges }
}
