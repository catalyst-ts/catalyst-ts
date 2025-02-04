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
   * - "*\/*"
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

  const trimmed = value.trim().toLowerCase()

  // Split parameters first to isolate the media type
  const [mediaType, ..._] = trimmed.split(';')

  // Now check the media type portion only
  const [type, subtype, ...extra] = mediaType.trim().split('/')

  if (!type || !subtype) {
    throw new Error('Media range must include both type and subtype')
  }

  if (extra.length > 0) {
    throw new Error('Media range cannot contain multiple forward slashes')
  }

  // Validate type and subtype are valid tokens or "*"
  const invalidPattern = /^.*[?#<>:\[\]\\ ].*$/

  // Validate type
  if (type !== '*' && invalidPattern.test(type)) {
    throw new Error('Media range contains invalid characters in type')
  }

  // For subtype, we need to handle the +suffix case
  const subtypeParts = subtype.split('+')
  if (subtypeParts.length > 2) {
    throw new Error('Media range can only have one suffix')
  }

  // Validate each part of the subtype
  for (const part of subtypeParts) {
    if (part !== '*' && invalidPattern.test(part)) {
      throw new Error('Media range contains invalid characters in subtype')
    }
  }

  return trimmed
}

/**
 * Parses a parameter into key-value pair.
 * Handles quoted values and trims whitespace.
 * @throws Error if parameter name is invalid
 */
function parseParameter(param: string): [string, string] {
  const [key, ...valueParts] = param.split('=')
  const value = valueParts.join('=') // Handle = in values

  if (!key) {
    throw new Error('Parameter name cannot be empty')
  }

  const trimmedKey = key.trim().toLowerCase()
  // Validate parameter name is a valid token
  const tokenPattern = /^[!#$%&'*+.^_`|~0-9a-z-]+$/
  if (!tokenPattern.test(trimmedKey)) {
    throw new Error(`Invalid parameter name: ${trimmedKey}`)
  }

  return [trimmedKey, unquote(value.trim())]
}

/**
 * Removes quotes from a string value if present.
 */
function unquote(value: string): string {
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1)
  }
  return value
}

/**
 * Parses a quality value (q-value).
 * @throws Error if q-value is invalid
 */
function parseQuality(value: string): number {
  const q = parseFloat(value)
  if (isNaN(q) || q < 0 || q > 1) {
    throw new Error('Quality value must be between 0 and 1')
  }
  // RFC specifies max 3 decimal digits
  return Math.round(q * 1000) / 1000
}

/**
 * Parses a single media range string into its components.
 */
function parseMediaRange(value: string): MediaRange {
  value = validateMediaRange(value)

  // Split parameters from media type
  const [mediaType, ...paramParts] = value.split(';')

  // Parse parameters
  const parameters: Record<string, string> = {}
  let quality = 1.0 // Default q-value is 1

  for (const part of paramParts) {
    const [key, value] = parseParameter(part)
    if (key === 'q') {
      quality = parseQuality(value)
    } else {
      parameters[key] = value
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
 * - "text/html, application/xhtml+xml, application/xml;q=0.9, *\/*;q=0.8"
 * - "application/json, text/plain;q=0.5"
 * - "image/*"
 */
export function parseAccept(values: string[]): Accept {
  if (!values || values.length === 0) {
    return { mediaRanges: [] }
  }
  if (values.length === 1) {
    return parseSingle(values[0])
  }
  return parseMultiple(values)
}

function parseMultiple(value: string[]): Accept {
  // TODO multiple accept headers
  throw new Error('not implemented')
}

function parseSingle(value: string): Accept {
  // Split on commas, but not within quoted strings
  const parts = value.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)

  const mediaRanges = parts
    .map((part) => parseMediaRange(part))
    .sort((a, b) => b.quality - a.quality) // Sort by quality value descending

  return { mediaRanges }
}
