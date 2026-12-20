/**
 * Represents the result of a successful route match.
 */
export interface RouteMatchResult {
  /**
   * The original route pattern that matched (e.g., "/users/{user_id}").
   */
  readonly route: string

  /**
   * The actual path that was matched (e.g., "/users/123").
   */
  readonly path: string

  /**
   * Map of parameter names to their values extracted from the path.
   * For example, if route "/users/{user_id}" matches path "/users/123",
   * parameters will be { "user_id": "123" }.
   */
  readonly parameters: { readonly [key: string]: string }
}

/**
 * Normalizes a URL path by:
 * 1. Removing trailing slashes
 * 2. Ensuring a leading slash
 * 3. Rejecting paths with consecutive slashes
 */
export function normalizePath(path: string): string {
  // Ensure leading slash and remove trailing slash
  path = `/${path.replace(/^\/+|\/+$/g, '')}`

  // Check for consecutive slashes
  if (path.includes('//')) {
    throw new Error(`Invalid path '${path}': consecutive slashes`)
  }

  return path
}

/**
 * One path segment of a route pattern: literal text with at most one `{name}` placeholder.
 * For example `users` gives `{ prefix: 'users' }` and `{name}.json` gives `{ prefix: '', param: 'name', suffix: '.json' }`.
 */
interface RouteSegment {
  readonly prefix: string
  readonly param?: string
  readonly suffix?: string
  /** A greedy placeholder like `{proxy+}`: it matches one or more whole segments, and must be last. */
  readonly greedy?: boolean
}

const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * Splits a normalized route pattern into segments and validates it.
 *
 * @throws Error if a placeholder is malformed, a segment has more than one placeholder,
 * or a parameter name is used twice.
 */
function parseRoutePattern(route: string): RouteSegment[] {
  const names = new Set<string>()
  return route
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => {
      const open = segment.indexOf('{')
      if (open === -1) {
        if (segment.includes('}')) {
          throw new Error(`Invalid route '${route}': unmatched '}' in segment '${segment}'`)
        }
        return { prefix: segment }
      }
      const close = segment.indexOf('}', open)
      if (close === -1) {
        throw new Error(`Invalid route '${route}': unmatched '{' in segment '${segment}'`)
      }
      const prefix = segment.slice(0, open)
      let param = segment.slice(open + 1, close)
      const suffix = segment.slice(close + 1)
      const greedy = param.endsWith('+')
      if (greedy) {
        param = param.slice(0, -1)
      }
      if (prefix.includes('}') || suffix.includes('{') || suffix.includes('}')) {
        throw new Error(`Invalid route '${route}': segment '${segment}' can have only one placeholder`)
      }
      if (!PARAM_NAME.test(param)) {
        throw new Error(`Invalid route '${route}': '${param}' is not a valid parameter name`)
      }
      if (names.has(param)) {
        throw new Error(`Invalid route '${route}': parameter '${param}' is used more than once`)
      }
      names.add(param)
      if (greedy && (prefix !== '' || suffix !== '')) {
        throw new Error(`Invalid route '${route}': greedy placeholder '{${param}+}' must be a whole segment`)
      }
      return greedy ? { prefix, param, suffix, greedy } : { prefix, param, suffix }
    })
    .map((segment, index, segments) => {
      if (segment.greedy === true && index !== segments.length - 1) {
        throw new Error(`Invalid route '${route}': greedy placeholder '{${segment.param}+}' must be the last segment`)
      }
      return segment
    })
}

/**
 * Returns the route with its parameter names removed, for example `/users/{}`.
 * Two routes with the same shape match the same paths.
 */
function routeShape(segments: RouteSegment[]): string {
  return (
    '/' +
    segments
      .map((s) => (s.param === undefined ? s.prefix : s.greedy === true ? '{+}' : `${s.prefix}{}${s.suffix}`))
      .join('/')
  )
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Interface for route matching implementations.
 * Different implementations can use different algorithms (regex, trie, etc.)
 * while maintaining the same interface.
 */
export interface RouteMatcher {
  /**
   * Attempts to match a path against the registered routes.
   *
   * @param path The URL path to match (e.g., "/users/123")
   * @returns A MatchResult if a route matches, undefined otherwise
   */
  match: (path: string) => RouteMatchResult | undefined
}

/**
 * A route matcher implementation using regular expressions.
 *
 * This implementation:
 * - Converts route patterns with parameters (e.g., "/users/{user_id}") into regex patterns
 * - Uses named capture groups to extract parameters
 * - Matches routes in order they were registered
 *
 * Advantages:
 * - Simple implementation
 * - Familiar regex syntax
 * - Good for small to medium number of routes
 *
 * Disadvantages:
 * - O(n) matching time (checks each route sequentially)
 * - Less efficient for large number of routes
 * - More complex regex patterns can impact performance
 */
export function createRegexRouteMatcher(routes: string[]): RouteMatcher {
  return new RegexRouteMatcherImpl(routes)
}

class RegexRouteMatcherImpl implements RouteMatcher {
  // Each route is stored along with its compiled regex
  readonly routes: { route: string; regex: RegExp }[] = []

  /**
   * Creates a regex route matcher with the given route patterns.
   *
   * @param routes Array of route patterns (e.g., ["/users/{user_id}", "/posts/{post_id}"])
   *
   * Example:
   * ```ts
   * const matcher = createRegexRouteMatcher([
   *   "/users/{user_id}",
   *   "/posts/{post_id}/comments/{comment_id}"
   * ])
   * ```
   */
  constructor(routes: string[]) {
    const shapes = new Map<string, string>()
    routes.forEach((route) => {
      // Normalize and validate the route pattern
      route = normalizePath(route)
      const segments = parseRoutePattern(route)
      const shape = routeShape(segments)
      const existing = shapes.get(shape)
      if (existing !== undefined) {
        throw new Error(`Duplicate route: '${route}' matches the same paths as '${existing}'`)
      }
      shapes.set(shape, route)

      // Literal text is escaped, so it matches only itself. A placeholder like {user_id} becomes a
      // named capture group; [^/]+ matches one or more characters that are not a forward slash.
      // With at most one placeholder per segment, matching time stays linear in the path length.
      // A greedy placeholder like {proxy+} is last, and matches the rest of the path.
      const pattern = segments
        .map((s) =>
          s.param === undefined
            ? escapeRegExp(s.prefix)
            : s.greedy === true
              ? `(?<${s.param}>.+)`
              : `${escapeRegExp(s.prefix)}(?<${s.param}>[^/]+)${escapeRegExp(s.suffix ?? '')}`,
        )
        .join('/')
      // Create a regex that matches the entire path from start (^) to finish ($)
      const regex = new RegExp(`^/${pattern}$`)
      this.routes.push({ route, regex })
    })
  }

  /**
   * Attempts to match a path against the registered routes.
   * Routes are checked in the order they were registered.
   *
   * @param path The URL path to match (e.g., "/users/123")
   * @returns A MatchResult if a route matches, undefined otherwise
   *
   * Example:
   * ```ts
   * const result = matcher.match("/users/123")
   * if (result) {
   *   console.log(result.route)       // "/users/{user_id}"
   *   console.log(result.path)        // "/users/123"
   *   console.log(result.parameters)  // { "user_id": "123" }
   * }
   * ```
   */
  public match(path: string): RouteMatchResult | undefined {
    let normalizedPath: string
    try {
      normalizedPath = normalizePath(path)
    } catch (_) {
      return undefined
    }

    for (const { route, regex } of this.routes) {
      const result = regex.exec(normalizedPath)
      if (result) {
        // The named capturing groups are available via the 'groups' property
        const params = result.groups || {}
        return { route, path: normalizedPath, parameters: params }
      }
    }
    return undefined
  }
}

/**
 * A node in the route trie. Each node represents a segment in the route path.
 */
class TrieNode {
  /** Map for literal children (exact match segments) */
  children: Map<string, TrieNode> = new Map()
  /** A wildcard child for dynamic segments (e.g., {user_id}) */
  wildcard: TrieNode | null = null
  /** The route with a greedy placeholder (e.g., {proxy+}) at this position, and its parameter names */
  greedy: { readonly route: string; readonly paramNames: readonly string[] } | null = null
  /** If this node is the terminal for a route, store the original route string */
  route: string | null = null
  /**
   * If this node is the terminal for a route, the parameter names of that route in path order.
   * Names are stored per route, so routes that share a wildcard node can use different names.
   */
  paramNames: string[] = []
}

/**
 * A route matcher implementation using a trie (prefix tree) data structure.
 *
 * This implementation:
 * - Builds a trie from the route patterns
 * - Supports literal segments ("/users"), parameters ("/{user_id}") and a greedy last parameter ("/{proxy+}") that
 *   matches one or more segments, like API Gateway proxy resources
 * - Ranks by specificity at each segment: a literal segment wins over a parameter, and a parameter wins over a
 *   greedy parameter. When the more specific branch fails later in the path, the matcher goes back and tries the
 *   next one. So `/users/me/settings` and `/users/{id}/orders` both match as expected.
 * - Visits each trie node at most once, so matching time is linear in the size of the trie
 *
 * Advantages:
 * - Fast matching (O(m) where m is path length)
 * - Memory efficient for routes with common prefixes
 * - Excellent for large number of routes
 *
 * Disadvantages:
 * - More complex implementation
 * - Uses more memory for routes with few common prefixes
 * - Less flexible than regex for complex patterns
 */
export function createTrieRouteMatcher(routes: string[]): RouteMatcher {
  return new TrieRouteMatcherImpl(routes)
}

class TrieRouteMatcherImpl implements RouteMatcher {
  readonly root: TrieNode = new TrieNode()

  /**
   * Creates a trie route matcher with the given route patterns.
   *
   * @param routes Array of route patterns to register
   *
   * Example:
   * ```ts
   * const matcher = createTrieRouteMatcher([
   *   "/api/users/{user_id}",
   *   "/api/users/{user_id}/posts",
   *   "/api/posts/{post_id}"
   * ])
   * ```
   */
  constructor(routes: string[]) {
    routes.forEach((route) => {
      // Normalize the route before insertion
      this.insertRoute(normalizePath(route))
    })
  }

  /**
   * Inserts a route pattern into the trie.
   * Splits the route into segments and creates/updates nodes as needed.
   *
   * @param route The route pattern to insert
   */
  private insertRoute(route: string): void {
    let node = this.root
    const paramNames: string[] = []

    for (const segment of parseRoutePattern(route)) {
      if (segment.greedy === true) {
        if (node.greedy !== null) {
          throw new Error(`Duplicate route: '${route}' matches the same paths as '${node.greedy.route}'`)
        }
        node.greedy = { route, paramNames: [...paramNames, segment.param as string] }
        return
      }
      if (segment.param !== undefined) {
        if (segment.prefix !== '' || segment.suffix !== '') {
          throw new Error(
            `Invalid route '${route}': createTrieRouteMatcher supports only whole-segment placeholders like '{${segment.param}}'`,
          )
        }
        // All parameters at this position share one wildcard node; the name is stored per route.
        if (node.wildcard === null) {
          node.wildcard = new TrieNode()
        }
        node = node.wildcard
        paramNames.push(segment.param)
      } else {
        // Literal segment: create or move to the child node keyed by the segment
        let child = node.children.get(segment.prefix)
        if (child === undefined) {
          child = new TrieNode()
          node.children.set(segment.prefix, child)
        }
        node = child
      }
    }

    if (node.route !== null) {
      throw new Error(`Duplicate route: '${route}' matches the same paths as '${node.route}'`)
    }
    // At the end of the path, mark the node with the route (resource) and its parameter names
    node.route = route
    node.paramNames = paramNames
  }

  /**
   * Attempts to match a path against the trie and extracts parameters.
   * Traverses the trie following the path segments, collecting parameters along the way.
   *
   * @param path The URL path to match (e.g., "/api/users/123")
   * @returns A MatchResult if a route matches, undefined otherwise
   *
   * Example:
   * ```ts
   * const result = matcher.match("/api/users/123")
   * if (result) {
   *   console.log(result.route)       // "/api/users/{user_id}"
   *   console.log(result.path)        // "/api/users/123"
   *   console.log(result.parameters)  // { "user_id": "123" }
   * }
   * ```
   */
  public match(path: string): RouteMatchResult | undefined {
    let normalizedPath: string
    try {
      normalizedPath = normalizePath(path)
    } catch (_) {
      return undefined
    }

    // Split the incoming path into segments
    const segments = normalizedPath.split('/').filter((segment) => segment.length > 0)
    const found = this.search(this.root, segments, 0, [])
    if (found === undefined) {
      return undefined
    }
    const params: { [key: string]: string } = {}
    found.paramNames.forEach((name, i) => {
      params[name] = found.values[i]
    })
    return { route: found.route, path: normalizedPath, parameters: params }
  }

  /**
   * Depth-first search in order of specificity: literal, then parameter, then greedy parameter. The segment index
   * is the depth of the node, so each node is visited at most once.
   */
  private search(
    node: TrieNode,
    segments: readonly string[],
    index: number,
    values: string[],
  ): { route: string; paramNames: readonly string[]; values: string[] } | undefined {
    if (index === segments.length) {
      return node.route === null ? undefined : { route: node.route, paramNames: node.paramNames, values }
    }
    const segment = segments[index]
    const child = node.children.get(segment)
    if (child !== undefined) {
      const found = this.search(child, segments, index + 1, values)
      if (found !== undefined) {
        return found
      }
    }
    if (node.wildcard !== null) {
      const found = this.search(node.wildcard, segments, index + 1, [...values, segment])
      if (found !== undefined) {
        return found
      }
    }
    if (node.greedy !== null) {
      return {
        route: node.greedy.route,
        paramNames: node.greedy.paramNames,
        values: [...values, segments.slice(index).join('/')],
      }
    }
    return undefined
  }
}
