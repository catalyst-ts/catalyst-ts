/**
 * Common base media types used in APIs.
 */
export const MediaType = {
  Json: 'application/json',
  Xml: 'application/xml',
  Text: 'text/plain',
  Html: 'text/html',
  Csv: 'text/csv',
  EventStream: 'text/event-stream',
  FormUrlEncoded: 'application/x-www-form-urlencoded',
  MultipartFormData: 'multipart/form-data',
  Binary: 'application/octet-stream',
  Pdf: 'application/pdf',
  Png: 'image/png',
  Jpeg: 'image/jpeg',
} as const

/**
 * Media types that match multiple types.
 */
export const WildcardMediaType = {
  Any: '*/*',
  Text: 'text/*',
  Image: 'image/*',
} as const
