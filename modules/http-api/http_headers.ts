/**
 * Standard HTTP request headers.
 */
export const HttpRequestHeaders = {
  /**
   * Acceptable instance-manipulations for the request.
   * Example: 'A-IM: feed'
   * Status: Permanent
   * Standard: RFC 3229
   */
  A_IM: 'A-IM',

  /**
   * Media type(s) that is/are acceptable for the response. See Content negotiation.
   * Example: 'Accept: text/html'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Accept: 'Accept',

  /**
   * Character sets that are acceptable.
   * Example: 'Accept-Charset: utf-8'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Accept_Charset: 'Accept-Charset',

  /**
   * Acceptable version in time.
   * Example: 'Accept-Datetime: Thu, 31 May 2007 20:35:00 GMT'
   * Status: Provisional
   * Standard: RFC 7089
   */
  Accept_Datetime: 'Accept-Datetime',

  /**
   * List of acceptable encodings. See HTTP compression.
   * Example: 'Accept-Encoding: gzip, deflate'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Accept_Encoding: 'Accept-Encoding',

  /**
   * List of acceptable human languages for response. See Content negotiation.
   * Example: 'Accept-Language: en-US'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Accept_Language: 'Accept-Language',

  /**
   * Initiates a request for cross-origin resource sharing with Origin.
   * Example: 'Access-Control-Request-Method: GET'
   * Status: Permanent
   * Standard: Fetch Living Standard
   */
  Access_Control_Request_Method: 'Access-Control-Request-Method',

  /**
   * Authentication credentials for HTTP authentication.
   * Example: 'Authorization: Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ=='
   * Status: Permanent
   * Standard: RFC 9110
   */
  Authorization: 'Authorization',

  /**
   * Used to specify directives that must be obeyed by all caching mechanisms along the request-response chain.
   * Example: 'Cache-Control: no-cache'
   * Status: Permanent
   * Standard: RFC 9111
   */
  Cache_Control: 'Cache-Control',

  /**
   * Control options for the current connection and list of hop-by-hop request fields.
   * Must not be used with HTTP/2.
   * Example: 'Connection: keep-alive'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Connection: 'Connection',

  /**
   * An HTTP cookie previously sent by the server with Set-Cookie.
   * Example: 'Cookie: $Version=1; Skin=new;'
   * Status: Permanent
   * Standard: RFC 6265
   */
  Cookie: 'Cookie',

  /**
   * The type of encoding used on the data. See HTTP compression.
   * Example: 'Content-Encoding: gzip'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Encoding: 'Content-Encoding',

  /**
   * The length of the request body in octets (8-bit bytes).
   * Example: 'Content-Length: 348'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Length: 'Content-Length',

  /**
   * The Media type of the body of the request (used with POST and PUT requests).
   * Example: 'Content-Type: application/x-www-form-urlencoded'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Type: 'Content-Type',

  /**
   * The date and time at which the message was originated.
   * Example: 'Date: Tue, 15 Nov 1994 08:12:31 GMT'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Date: 'Date',

  /**
   * Indicates that particular server behaviors are required by the client.
   * Example: 'Expect: 100-continue'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Expect: 'Expect',

  /**
   * The email address of the user making the request.
   * Example: 'From: user@example.com'
   * Status: Permanent
   * Standard: RFC 9110
   */
  From: 'From',

  /**
   * Specifies the host and port number of the server to which the request is being sent.
   * Example: 'Host: en.wikipedia.org'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Host: 'Host',

  /**
   * Only perform the action if the client supplied entity matches the same entity on the server.
   * Example: 'If-Match: "737060cd8c284d8af7ad3082f209582d"'
   * Status: Permanent
   * Standard: RFC 9110
   */
  If_Match: 'If-Match',

  /**
   * Allows a 304 Not Modified to be returned if content is unchanged.
   * Example: 'If-Modified-Since: Sat, 29 Oct 1994 19:43:31 GMT'
   * Status: Permanent
   * Standard: RFC 9110
   */
  If_Modified_Since: 'If-Modified-Since',

  /**
   * Allows a 304 Not Modified to be returned if content is unchanged.
   * Example: 'If-None-Match: "737060cd8c284d8af7ad3082f209582d"'
   * Status: Permanent
   * Standard: RFC 9110
   */
  If_None_Match: 'If-None-Match',

  /**
   * Request only part of an entity. Bytes are numbered from 0.
   * Example: 'Range: bytes=500-999'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Range: 'Range',

  /**
   * The referring page from which the request was made.
   * Example: 'Referer: http://en.wikipedia.org/wiki/Main_Page'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Referer: 'Referer',

  /**
   * The user agent string of the user agent.
   * Example: 'User-Agent: Mozilla/5.0 (X11; Linux x86_64; rv:12.0) Gecko/20100101 Firefox/12.0'
   * Status: Permanent
   * Standard: RFC 9110
   */
  User_Agent: 'User-Agent',

  /**
   * Informs the server of proxies through which the request was sent.
   * Example: 'Via: 1.0 fred, 1.1 example.com (Apache/1.1)'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Via: 'Via',
} as const

/**
 * Non-standard (but common) HTTP request headers.
 */
export const XHttpRequestHeaders = {
  /**
   * Tells a server which hosts mixed content that the client would prefer redirection to HTTPS.
   * Example: 'Upgrade-Insecure-Requests: 1'
   * Status: Common
   */
  Upgrade_Insecure_Requests: 'Upgrade-Insecure-Requests',

  /**
   * Mainly used to identify Ajax requests; also identifies Android apps using WebView.
   * Example: 'X-Requested-With: XMLHttpRequest'
   * Status: Common
   */
  X_Requested_With: 'X-Requested-With',

  /**
   * Requests a web application to disable tracking of a user.
   * Example: 'DNT: 1' (Do Not Track Enabled)
   * Example: 'DNT: 0' (Do Not Track Disabled)
   * Status: Common
   */
  DNT: 'DNT',

  /**
   * A de facto standard for identifying the originating IP address of a client connecting through a proxy or load balancer.
   * Superseded by the Forwarded header.
   * Example: 'X-Forwarded-For: client1, proxy1, proxy2'
   * Example: 'X-Forwarded-For: 129.78.138.66, 129.78.64.103'
   * Status: Common
   */
  X_Forwarded_For: 'X-Forwarded-For',

  /**
   * Identifies the original host requested by the client when behind a reverse proxy.
   * Superseded by the Forwarded header.
   * Example: 'X-Forwarded-Host: en.wikipedia.org:8080'
   * Status: Common
   */
  X_Forwarded_Host: 'X-Forwarded-Host',

  /**
   * Identifies the originating protocol of an HTTP request.
   * Superseded by the Forwarded header.
   * Example: 'X-Forwarded-Proto: https'
   * Status: Common
   */
  X_Forwarded_Proto: 'X-Forwarded-Proto',

  /**
   * Non-standard header field used by Microsoft applications and load-balancers.
   * Example: 'Front-End-Https: on'
   * Status: Microsoft-specific
   */
  Front_End_Https: 'Front-End-Https',

  /**
   * Requests an application to override the method specified in the request.
   * Example: 'X-HTTP-Method-Override: DELETE'
   * Status: Common
   */
  X_HTTP_Method_Override: 'X-HTTP-Method-Override',

  /**
   * Allows easier parsing of MakeModel/Firmware information from AT&T devices.
   * Example: 'X-ATT-DeviceId: GT-P7320/P7320XXLPG'
   * Status: AT&T-specific
   */
  X_ATT_DeviceId: 'X-ATT-DeviceId',

  /**
   * Links to an XML file with device details.
   * Example: 'X-Wap-Profile: http://wap.samsungmobile.com/uaprof/SGH-I777.xml'
   * Status: Mobile device-specific
   */
  X_Wap_Profile: 'X-Wap-Profile',

  /**
   * Mistakenly implemented duplicate of the Connection header.
   * Must not be used with HTTP/2.
   * Example: 'Proxy-Connection: keep-alive'
   * Status: Deprecated
   */
  Proxy_Connection: 'Proxy-Connection',

  /**
   * Server-side deep packet inspection of a unique ID identifying Verizon customers.
   * Example: 'X-UIDH: ...'
   * Status: Verizon-specific, controversial
   */
  X_UIDH: 'X-UIDH',

  /**
   * Used to prevent cross-site request forgery.
   * Alternative names: X-CSRFToken, X-XSRF-TOKEN.
   * Example: 'X-Csrf-Token: i8XNjC4b8KVok4uw5RftR38Wgp2BFwql'
   * Status: Security-related
   */
  X_Csrf_Token: 'X-Csrf-Token',

  /**
   * Correlates HTTP requests between a client and server.
   * Superseded by the traceparent header.
   * Example: 'X-Request-ID: f058ebd6-02f7-4d3f-942e-904344e8cde5'
   * Status: Common in tracing/logging
   */
  X_Request_ID: 'X-Request-ID',

  /**
   * The Save-Data client hint header allows browsers to request lightweight content.
   * Example: 'Save-Data: on'
   * Status: Common in data-saving browsers
   */
  Save_Data: 'Save-Data',

  /**
   * Indicates whether the user consents to a website or service selling/sharing their data.
   * Example: 'Sec-GPC: 1'
   * Status: Privacy-related
   */
  Sec_GPC: 'Sec-GPC',
} as const

/**
 * Standard HTTP response headers.
 */
export const HttpResponseHeaders = {
  /**
   * Requests HTTP Client Hints.
   * Example: 'Accept-CH: UA, Platform'
   * Status: Experimental
   * Standard: RFC 8942
   */
  Accept_CH: 'Accept-CH',

  /**
   * Specifies which web sites can participate in cross-origin resource sharing.
   * Example: 'Access-Control-Allow-Origin: *'
   * Status: Permanent
   * Standard: RFC 7480
   */
  Access_Control_Allow_Origin: 'Access-Control-Allow-Origin',
  Access_Control_Allow_Credentials: 'Access-Control-Allow-Credentials',
  Access_Control_Expose_Headers: 'Access-Control-Expose-Headers',
  Access_Control_Max_Age: 'Access-Control-Max-Age',
  Access_Control_Allow_Methods: 'Access-Control-Allow-Methods',
  Access_Control_Allow_Headers: 'Access-Control-Allow-Headers',

  /**
   * Specifies which patch document formats this server supports.
   * Example: 'Accept-Patch: text/example;charset=utf-8'
   * Status: Permanent
   * Standard: RFC 5789
   */
  Accept_Patch: 'Accept-Patch',

  /**
   * Specifies what partial content range types this server supports.
   * Example: 'Accept-Ranges: bytes'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Accept_Ranges: 'Accept-Ranges',

  /**
   * The age the object has been in a proxy cache in seconds.
   * Example: 'Age: 12'
   * Status: Permanent
   * Standard: RFC 9111
   */
  Age: 'Age',

  /**
   * Valid methods for a specified resource.
   * Example: 'Allow: GET, HEAD'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Allow: 'Allow',

  /**
   * Indicates alternative services where the resource is accessible.
   * Example: 'Alt-Svc: http/1.1="http2.example.com:8001"; ma=7200'
   * Status: Permanent
   */
  Alt_Svc: 'Alt-Svc',

  /**
   * Controls caching behavior from server to client.
   * Example: 'Cache-Control: max-age=3600'
   * Status: Permanent
   * Standard: RFC 9111
   */
  Cache_Control: 'Cache-Control',

  /**
   * Control options for the current connection.
   * Example: 'Connection: close'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Connection: 'Connection',

  /**
   * Specifies a filename for download or suggests file disposition.
   * Example: 'Content-Disposition: attachment; filename="fname.ext"'
   * Status: Permanent
   * Standard: RFC 2616, 4021, 6266
   */
  Content_Disposition: 'Content-Disposition',

  /**
   * Specifies the encoding used on the response body.
   * Example: 'Content-Encoding: gzip'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Encoding: 'Content-Encoding',

  /**
   * Specifies the natural language(s) of the response content.
   * Example: 'Content-Language: da'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Language: 'Content-Language',

  /**
   * The length of the response body in octets.
   * Example: 'Content-Length: 348'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Length: 'Content-Length',

  /**
   * Specifies an alternate location for the returned data.
   * Example: 'Content-Location: /index.htm'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Location: 'Content-Location',

  /**
   * Specifies the range of partial content in the response.
   * Example: 'Content-Range: bytes 21010-47021/47022'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Range: 'Content-Range',

  /**
   * The MIME type of the content.
   * Example: 'Content-Type: text/html; charset=utf-8'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Content_Type: 'Content-Type',

  /**
   * The date and time that the message was sent.
   * Example: 'Date: Tue, 15 Nov 1994 08:12:31 GMT'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Date: 'Date',

  /**
   * Specifies the last modified date of the resource.
   * Example: 'Last-Modified: Tue, 15 Nov 1994 12:45:26 GMT'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Last_Modified: 'Last-Modified',

  /**
   * Indicates a relation with another resource.
   * Example: 'Link: </feed>; rel="alternate"'
   * Status: Permanent
   * Standard: RFC 8288
   */
  Link: 'Link',

  /**
   * Used in redirection or when a new resource has been created.
   * Example: 'Location: http://www.w3.org/pub/WWW/People.html'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Location: 'Location',

  /**
   * Provides directives for caching responses.
   * Example: 'Pragma: no-cache'
   * Status: Permanent
   * Standard: RFC 9111
   */
  Pragma: 'Pragma',

  /**
   * Indicates which Prefer tokens were honored by the server.
   * Example: 'Preference-Applied: return=representation'
   * Status: Permanent
   * Standard: RFC 7240
   */
  Preference_Applied: 'Preference-Applied',

  /**
   * Requests authentication to access a proxy.
   * Example: 'Proxy-Authenticate: Basic'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Proxy_Authenticate: 'Proxy-Authenticate',

  /**
   * HTTP Public Key Pinning.
   * Example: 'Public-Key-Pins: max-age=2592000; pin-sha256="..."'
   * Status: Permanent
   * Standard: RFC 7469
   */
  Public_Key_Pins: 'Public-Key-Pins',

  /**
   * Instructs the client to retry after a specified time.
   * Example: 'Retry-After: 120'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Retry_After: 'Retry-After',

  /**
   * A name for the server software.
   * Example: 'Server: Apache/2.4.1 (Unix)'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Server: 'Server',

  /**
   * Sets an HTTP cookie.
   * Example: 'Set-Cookie: CookieName=CookieValue; Max-Age=3600; Version=1'
   * Status: Permanent
   * Standard: RFC 6265
   */
  Set_Cookie: 'Set-Cookie',

  /**
   * Enforces strict transport security policies.
   * Example: 'Strict-Transport-Security: max-age=16070400; includeSubDomains'
   * Status: Permanent
   */
  Strict_Transport_Security: 'Strict-Transport-Security',

  /**
   * Indicates how the response varies based on request headers.
   * Example: 'Vary: Accept-Language'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Vary: 'Vary',

  /**
   * Informs the client of proxies through which the response was sent.
   * Example: 'Via: 1.0 fred, 1.1 example.com (Apache/1.1)'
   * Status: Permanent
   * Standard: RFC 9110
   */
  Via: 'Via',

  /**
   * Indicates the authentication scheme for accessing a resource.
   * Example: 'WWW-Authenticate: Basic'
   * Status: Permanent
   * Standard: RFC 9110
   */
  WWW_Authenticate: 'WWW-Authenticate',
} as const

/**
 * Non-standard (but common) HTTP response headers.
 */
export const XHttpResponseHeaders = {
  /**
   * Content Security Policy definition.
   * Example: 'X-WebKit-CSP: default-src 'self''
   * Status: Common Security Header
   */
  Content_Security_Policy: 'Content-Security-Policy',
  X_Content_Security_Policy: 'X-Content-Security-Policy',
  X_WebKit_CSP: 'X-WebKit-CSP',

  /**
   * Notify to prefer to enforce Certificate Transparency.
   * Example: 'Expect-CT: max-age=604800, enforce, report-uri="https://example.example/report"'
   * Status: Security-related
   */
  Expect_CT: 'Expect-CT',

  /**
   * Used to configure network request logging.
   * Example: 'NEL: { "report_to": "name_of_reporting_group", "max_age": 12345, "include_subdomains": false, "success_fraction": 0.0, "failure_fraction": 1.0 }'
   * Status: Experimental
   */
  NEL: 'NEL',

  /**
   * To allow or disable different features or APIs of the browser.
   * Example: 'Permissions-Policy: fullscreen=(), camera=(), microphone=(), geolocation=(), interest-cohort=()'
   * Status: Privacy & Security
   */
  Permissions_Policy: 'Permissions-Policy',

  /**
   * Tells the browser to refresh the page or redirect to a different URL.
   * Example: 'Refresh: 5; url=http://www.w3.org/pub/WWW/People.html'
   * Status: Legacy, but still widely used
   */
  Refresh: 'Refresh',

  /**
   * Instructs the user agent to store reporting endpoints for an origin.
   * Example: 'Report-To: { "group": "csp-endpoint", "max_age": 10886400, "endpoints": [{ "url": "https-url-of-site-which-collects-reports" }] }'
   * Status: Security & Monitoring
   */
  Report_To: 'Report-To',

  /**
   * CGI header field specifying the status of the HTTP response.
   * Example: 'Status: 200 OK'
   * Status: Non-standard, used in CGI applications
   */
  Status: 'Status',

  /**
   * Specifies origins allowed to access timing information via Resource Timing API.
   * Example: 'Timing-Allow-Origin: *'
   * Status: Performance-related
   */
  Timing_Allow_Origin: 'Timing-Allow-Origin',

  /**
   * Provides the duration of the audio or video in seconds.
   * Example: 'X-Content-Duration: 42.666'
   * Status: Deprecated
   */
  X_Content_Duration: 'X-Content-Duration',

  /**
   * Prevents Internet Explorer from MIME-sniffing a response away from the declared content-type.
   * Example: 'X-Content-Type-Options: nosniff'
   * Status: Security-related
   */
  X_Content_Type_Options: 'X-Content-Type-Options',

  /**
   * Specifies the technology supporting the web application.
   * Example: 'X-Powered-By: PHP/5.4.0'
   * Status: Common but discouraged for security reasons
   */
  X_Powered_By: 'X-Powered-By',

  /**
   * Specifies the component responsible for a redirect.
   * Example: 'X-Redirect-By: WordPress'
   * Status: Common in CMS platforms
   */
  X_Redirect_By: 'X-Redirect-By',

  /**
   * Correlates HTTP requests between a client and server.
   * Example: 'X-Request-ID: f058ebd6-02f7-4d3f-942e-904344e8cde5'
   * Status: Common in logging & tracing
   */
  X_Request_ID: 'X-Request-ID',
  X_Correlation_ID: 'X-Correlation-ID',

  /**
   * Recommends the preferred rendering engine to use for displaying content.
   * Example: 'X-UA-Compatible: IE=edge'
   * Status: Deprecated, but still seen in legacy applications
   */
  X_UA_Compatible: 'X-UA-Compatible',

  /**
   * Cross-site scripting (XSS) filter.
   * Example: 'X-XSS-Protection: 1; mode=block'
   * Status: Deprecated in modern browsers
   */
  X_XSS_Protection: 'X-XSS-Protection',
} as const

const _lookupRequestHeaders = Object.assign(
  {},
  ...Object.values({
    ...HttpRequestHeaders,
    ...XHttpRequestHeaders,
  }).map((header) => ({ [header.toUpperCase()]: header })),
)

const _lookupResponseHeaders = Object.assign(
  {},
  ...Object.values({
    ...HttpResponseHeaders,
    ...XHttpResponseHeaders,
  }).map((header) => ({ [header.toUpperCase()]: header })),
)

/**
 * Ensures the header name is formatted according to it's canonical form.
 * Custom headers are also case-insensitive, so they are normalized to lowercase.
 *
 * @param headerName
 * @returns
 */
export function normalizeRequestHeader(headerName: string): string {
  const canonical = _lookupRequestHeaders[headerName.toUpperCase()]
  if (canonical !== undefined) {
    return canonical
  }
  return headerName.toLowerCase()
}

/**
 * Normalizes the header names to their canonical form. Names that differ only in case are the same header, so their
 * values are joined in order.
 */
export function parseRequestHeaders(headers: Record<string, string[]>): Record<string, string[]> {
  return groupHeaders(headers, normalizeRequestHeader)
}

/**
 * Ensures the header name is formatted according to it's canonical form.
 * Custom headers are also case-insensitive, so they are normalized to lowercase.
 *
 * @param headerName
 * @returns
 */
export function normalizeResponseHeader(headerName: string): string {
  const canonical = _lookupResponseHeaders[headerName.toUpperCase()]
  if (canonical !== undefined) {
    return canonical
  }
  return headerName.toLowerCase()
}

/**
 * Normalizes the header names to their canonical form. Names that differ only in case are the same header, so their
 * values are joined in order.
 */
export function parseResponseHeaders(headers: Record<string, string[]>): Record<string, string[]> {
  return groupHeaders(headers, normalizeResponseHeader)
}

/**
 * Groups header values by normalized name. Object.fromEntries defines own properties, so a header named '__proto__'
 * is stored as data.
 */
function groupHeaders(
  headers: Record<string, string[]>,
  normalize: (name: string) => string,
): Record<string, string[]> {
  const grouped = new Map<string, string[]>()
  for (const [header, values] of Object.entries(headers)) {
    const name = normalize(header)
    const existing = grouped.get(name)
    grouped.set(name, existing === undefined ? [...values] : [...existing, ...values])
  }
  return Object.fromEntries(grouped)
}
