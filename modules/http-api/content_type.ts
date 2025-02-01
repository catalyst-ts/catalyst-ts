/**
 * Represents the components of a content type.
 */
interface ContentTypeComponents {
  contentType: string
  schemaLocation?: string
  schemaId?: string
  schemaVersion?: string
  parameters: Record<string, string>
}

/**
 * Validates and normalizes a content type string.
 * @throws Error if content type is invalid
 */
function validateContentType(value: string): string {
  if (value.trim().length === 0) {
    throw new Error('Content type cannot be empty')
  }
  return value.trim()
}

/**
 * Parses a content type parameter into key-value pair.
 * Handles quoted values and trims whitespace.
 */
function parseParameter(param: string): [string, string] {
  const [key, value] = param.split('=')
  return [key.trim(), unquote(value)]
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
function parseContentType(value: string): ContentTypeComponents {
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

  // Read schema location from the profile parameter
  const schemaLocation = parameters['profile']

  // Read the version parameter
  const versionParam = parameters['version']

  // Split the type and subtype
  let [type, subtype] = contentType.split('/')

  // Extract the vendor schema id
  let schemaId
  let vendorVersion
  if (subtype.indexOf('+') > 0) {
    const parts = subtype.split('+')
    schemaId = parts [0]
    subtype = parts[1]
    if (schemaId.indexOf('vnd.') !== -1) {
      schemaId = schemaId.substring(4)
      const match = schemaId.match(/v\d+(\.\d+)*/)
      if (match !== null && match[0] !== undefined) {
        vendorVersion = match[0].substring(1)
        schemaId = schemaId.replace(`.${match[0]}`, '')
      }
    } else {
      schemaId = undefined
    }
  }

  // Join the subtype and type again
  contentType = `${type}/${subtype}`

  return {
    contentType,
    schemaLocation,
    schemaId,
    schemaVersion: versionParam ?? vendorVersion,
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

/**
 * The base content type.
 *
 * All of the parameters and specialized types are dropped, the following will all
 * be normalized to `application/json`:
 * - application/json; profile=https://example.com/user-schema; encoding=utf-8;
 * - application/vnd.example.user+json
 * - application/hal+json
 */
export function parseBaseContentType(value: string): string {
  try {
    const components = parseContentType(value)
    return components.contentType
  } catch {
    return value
  }
}

/**
 * If a profile attribute is provided on the content type header it is
 * used as the schema location.
 */
export function parseSchemaLocation(value: string): string | undefined {
  try {
    const components = parseContentType(value)
    return components.schemaLocation
  } catch {
    return undefined
  }
}

/**
 * Returns the specialized schema vendor prefix id from the content type.
 * Examples:
 * - "application/vnd.example.user+json" -> "example.user"
 * - "application/vnd.company.entity.v2+json" -> "company.entity"
 * - "application/json" -> undefined
 *
 * @param value The content type string
 * @returns The schema id or undefined if not a vendor-specific type
 */
export function parseSchemaId(value: string): string | undefined {
  try {
    const components = parseContentType(value)
    return components.schemaId
  } catch {
    return undefined
  }
}

/**
 * Extracts the version from the content type, either from:
 * 1. The version parameter: "application/json; version=2"
 * 2. The vendor type: "application/vnd.example.user.v2+json"
 *
 * @param value The content type string
 * @returns The version string or undefined if no version found
 */
export function parseSchemaVersion(value: string): string | undefined {
  try {
    const components = parseContentType(value)
    return components.schemaVersion
  } catch {
    return undefined
  }
}
