import { parseParameter } from './http_parameters.ts'

/**
 * Represents the components of a content type header value.
 * See RFC 7231 for details on the standard components.
 * See RFC 6838 for vendor tree (vnd.) conventions.
 *
 * **Note:** This parser normalizes the entire input to lowercase.
 * Since media types and parameter names are case-insensitive,
 * this is acceptable. However, if you require case preservation for
 * parameter values (e.g. profile URIs), you may want to adjust the logic.
 */
export interface ContentType {
  /**
   * The original header value that was parsed.
   */
  readonly contentType: string

  /**
   * The base media type without parameters.
   *
   * All of the parameters and specialized types are dropped; for example,
   * all of the following will be normalized to `application/json`:
   * - application/json; profile=https://example.com/user-schema; encoding=utf-8;
   * - application/vnd.example.user+json
   * - application/hal+json
   */
  readonly mediaType: string

  /**
   * The profile URI identifying the semantics of the resource.
   * Sourced from the 'profile' parameter as defined in RFC 6906.
   */
  readonly profile?: string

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

  // Normalize the entire input (media types and parameter names are case-insensitive)
  const trimmed = value.trim().toLowerCase()

  // Split parameters first to isolate the media type
  const [mediaType, ..._] = trimmed.split(';')

  // Check the media type portion only by splitting on '/'
  const [type, subtype, ...extra] = mediaType.trim().split('/')

  if (type === undefined || type.trim().length === 0 || subtype === undefined || subtype.trim().length === 0) {
    throw new Error(`Invalid content type '${value}': must include both type and subtype`)
  }

  if (extra.length > 0) {
    throw new Error(`Invalid content type '${value}': must have only one '/'`)
  }

  // Validate that type and subtype do not contain invalid characters.
  // (This regex disallows characters like ?, #, <, >, :, [ , ] , \ and spaces.)
  const invalidPattern = /^.*[?#<>:\[\]\\ ].*$/

  if (invalidPattern.test(type)) {
    throw new Error(`Invalid content type '${value}': invalid characters in the type`)
  }

  // Handle the optional +suffix in the subtype.
  const subtypeParts = subtype.split('+')
  if (subtypeParts.length > 2) {
    throw new Error(`Invalid content type '${value}': can have only one suffix`)
  }

  for (const part of subtypeParts) {
    if (invalidPattern.test(part)) {
      throw new Error(`Invalid content type '${value}': invalid characters in the subtype`)
    }
  }

  return trimmed
}

/**
 * Parses a content type string into its components.
 */
export function parseContentType(value: string): ContentType {
  // Validate and normalize the input.
  value = validateContentType(value)

  // Split off parameters from the base type.
  let [contentType, ...paramParts] = value.split(';')
  contentType = contentType.trim()

  // Parse parameters into a dictionary.
  const parameters: Record<string, string> = {}
  for (const part of paramParts) {
    // Trim each parameter part and skip empty ones (e.g. trailing semicolons)
    const trimmedPart = part.trim()
    if (trimmedPart.length === 0) continue

    const [key, val] = parseParameter(trimmedPart)
    if (parameters[key] !== undefined) {
      throw new Error(`Duplicate parameter: '${key}'`)
    }
    parameters[key] = val
  }

  // Extract the 'profile' parameter (if any).
  const profile = parameters['profile']

  // Split the base content type into type and subtype.
  let [type, subtype] = contentType.split('/')

  // Extract the vendor type if a '+' suffix is present.
  let vendorType: string | undefined = undefined
  if (subtype.indexOf('+') > 0) {
    const parts = subtype.split('+')
    const potentialVendorType = parts[0]
    subtype = parts[1]
    // Only consider the vendor type if it begins with "vnd."
    if (potentialVendorType.startsWith('vnd.')) {
      vendorType = potentialVendorType.substring(4)
    }
  }

  // Normalize the media type to its base type.
  const mediaType = `${type}/${subtype}`

  return {
    contentType,
    mediaType,
    profile,
    vendorType,
    parameters,
  }
}

/**
 * Converts a ContentType object into a header string.
 * This is the inverse operation of parseContentType.
 *
 * @param params The ContentType parameters to convert
 * @returns A string suitable for use as an HTTP Content-Type header value
 *
 * @example
 * ```ts
 * const header = contentTypeToHeader({
 *   mediaType: 'application/json',
 *   parameters: { charset: 'utf-8' }
 * }) // returns 'application/json; charset=utf-8'
 *
 * const vendorHeader = contentTypeToHeader({
 *   mediaType: 'application/json',
 *   vendorType: 'example.user',
 *   profile: 'https://example.com/schema',
 *   parameters: { version: '2' }
 * }) // returns 'application/vnd.example.user+json; profile="https://example.com/schema"; version=2'
 * ```
 */
export function contentTypeToHeader(params: Omit<ContentType, 'contentType'>): string {
  // Extract the type and subtype from the media type
  const [type, subtype] = params.mediaType.split('/')

  // Build the content type, including vendor type if present
  let contentType = params.vendorType ? `${type}/vnd.${params.vendorType}+${subtype}` : params.mediaType

  // Add profile parameter first if it exists
  if (params.profile) {
    contentType += `; profile="${params.profile}"`
  }

  // Add other parameters, excluding profile if it was already added
  for (const [key, value] of Object.entries(params.parameters)) {
    // Skip empty values and profile parameter if profile property exists
    if (value === undefined || value === '' || (key === 'profile' && params.profile !== undefined)) continue

    // Quote values that contain special characters
    const needsQuotes = /[;,\s"]/.test(value) || value.includes('://')
    const formattedValue = needsQuotes ? `"${value}"` : value

    contentType += `; ${key}=${formattedValue}`
  }

  return contentType
}
