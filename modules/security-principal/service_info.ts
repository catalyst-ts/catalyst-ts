/**
 * The name of a service, written as `<kind>:<namespace>/<name>`, for example `component:orders/order-api`. This is the
 * entity reference format of software catalogs such as Backstage. It is one format for the subject id of a System
 * identity, if you want one: the subject id is a string, and this package gives it no format.
 */
export interface ServiceInfo {
  /** The kind of service, for example `component`, `api` or `resource`. */
  readonly kind: string
  /** The namespace that groups services, for example a team or domain. */
  readonly namespace: string
  /** The name of the service, unique in its namespace. */
  readonly name: string
}

/** The default kind of a {@link ServiceInfo}. */
export const DEFAULT_SERVICE_KIND = 'component'

/** The default namespace of a {@link ServiceInfo}. */
export const DEFAULT_SERVICE_NAMESPACE = 'default'

const PART = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/i

function checkPart(part: string, label: string, reference: string): string {
  if (!PART.test(part)) {
    throw new Error(`Invalid service ${label} in '${reference}': '${part}'`)
  }
  return part
}

/**
 * Makes a {@link ServiceInfo}, with the default kind and namespace when they are not given.
 *
 * @param params - The name, and optionally the kind and namespace
 * @returns A frozen service info
 */
export function serviceInfo(params: {
  readonly name: string
  readonly kind?: string
  readonly namespace?: string
}): ServiceInfo {
  const kind = params.kind ?? DEFAULT_SERVICE_KIND
  const namespace = params.namespace ?? DEFAULT_SERVICE_NAMESPACE
  const reference = `${kind}:${namespace}/${params.name}`
  return Object.freeze({
    kind: checkPart(kind, 'kind', reference),
    namespace: checkPart(namespace, 'namespace', reference),
    name: checkPart(params.name, 'name', reference),
  })
}

/**
 * Parses `<kind>:<namespace>/<name>`. The kind and the namespace are optional: `orders/order-api` and `order-api`
 * are allowed, with the default kind and namespace.
 *
 * @param reference - The service reference
 * @returns A frozen service info
 */
export function parseServiceInfo(reference: string): ServiceInfo {
  const match = /^(?:([^:/]+):)?(?:([^:/]+)\/)?([^:/]+)$/.exec(reference)
  if (match === null) {
    throw new Error(`Invalid service reference: '${reference}'`)
  }
  return serviceInfo({ kind: match[1], namespace: match[2], name: match[3] })
}

/**
 * Formats a service info as `<kind>:<namespace>/<name>`.
 */
export function formatServiceInfo(info: ServiceInfo): string {
  return `${info.kind}:${info.namespace}/${info.name}`
}
