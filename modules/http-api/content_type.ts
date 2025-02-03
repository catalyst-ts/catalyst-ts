/**
 * Represents the components of a content type header value.
 * See RFC 7231 for details on the standard components.
 * See RFC 6838 for vendor tree (vnd.) conventions.
 */
export interface ContentTypeComponents {
  /**
   * The base media type without parameters.
   *
   * All of the parameters and specialized types are dropped, the following will all
   * be normalized to `application/json`:
   * - application/json; profile=https://example.com/user-schema; encoding=utf-8;
   * - application/vnd.example.user+json
   * - application/hal+json
   */
  readonly mediaType: string

  /**
   * The profile URI identifying the semantics of the resource.
   * Sourced from the 'profile' parameter as defined in RFC 6906.
   */
  readonly schemaLocation?: string

  /**
   * The vendor-specific type identifier from the media type.
   * Only present for types in the vendor tree (vnd.).
   * Examples:
   * - "application/vnd.example.user+json" -> "example.user"
   * - "application/vnd.company.entity.v2+json" -> "company.entity"
   * - "application/json" -> undefined
   */
  readonly vendorType?: string

  /**
   * The media type parameters as defined in RFC 7231.
   * Parameter names are case-insensitive.
   */
  readonly parameters: Record<string, string>
}

/**
 * Validates and normalizes a content type string.
 * @throws Error if content type is invalid
 */
function validateContentType(value: string): string {
  if (value.trim().length === 0) {
    throw new Error('Content type cannot be empty')
  }

  const trimmed = value.trim().toLowerCase()

  // Split parameters first to isolate the media type
  const [mediaType, ...params] = trimmed.split(';')

  // Now check the media type portion only
  const [type, subtype, ...extra] = mediaType.trim().split('/')

  if (!type || !subtype) {
    throw new Error('Content type must include both type and subtype')
  }

  if (extra.length > 0) {
    throw new Error('Media type cannot contain multiple forward slashes')
  }

  // Validate type and subtype are valid tokens
  const invalidPattern = /^.*[?#<>:\[\]\\ ].*$/

  // Validate type
  if (invalidPattern.test(type)) {
    throw new Error('Content type contains invalid characters in type')
  }

  // For subtype, we need to handle the +suffix case
  const subtypeParts = subtype.split('+')
  if (subtypeParts.length > 2) {
    throw new Error('Content type can only have one suffix')
  }

  // Validate each part of the subtype
  for (const part of subtypeParts) {
    if (invalidPattern.test(part)) {
      throw new Error('Content type contains invalid characters in subtype')
    }
  }

  return trimmed
}

/**
 * Parses a content type parameter into key-value pair.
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

  return [trimmedKey, unquote(value)]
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
 * Parses a content type string into its components.
 */
export function parseContentType(value: string): ContentTypeComponents {
  value = validateContentType(value)

  // Split parameters from base type
  let [contentType, ...paramParts] = value.split(';')
  contentType = contentType.trim()

  // Parse parameters
  const parameters: Record<string, string> = {}
  for (const part of paramParts) {
    const [key, value] = parseParameter(part)
    if (key !== undefined) {
      parameters[key] = value
    }
  }

  // Read profile URI from the profile parameter
  const schemaLocation = parameters['profile']

  // Split the type and subtype
  let [type, subtype] = contentType.split('/')

  // Extract the vendor type identifier
  let vendorType
  if (subtype.indexOf('+') > 0) {
    const parts = subtype.split('+')
    vendorType = parts[0]
    subtype = parts[1]
    if (vendorType.indexOf('vnd.') !== -1) {
      vendorType = vendorType.substring(4)
    } else {
      vendorType = undefined
    }
  }

  // Join the type and subtype
  const mediaType = `${type}/${subtype}`

  return {
    mediaType,
    schemaLocation,
    vendorType,
    parameters,
  }
}

/**
 * Common base content types used in APIs.
 */
export const ContentType = {
  Json: 'application/json',
  Xml: 'application/xml',
  Text: 'text/plain',
  Csv: 'text/csv',
  FormUrlEncoded: 'application/x-www-form-urlencoded',
  MultipartFormData: 'multipart/form-data',
  Binary: 'application/octet-stream',
  Pdf: 'application/pdf',
  Png: 'image/png',
  Jpeg: 'image/jpeg',
}
