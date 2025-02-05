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
 */
export function normalizePath(path: string): string {
  // Ensure leading slash and remove trailing slash
  return '/' + path.replace(/^\/+|\/+$/g, '')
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
export class RegexRouteMatcher implements RouteMatcher {
  // Each route is stored along with its compiled regex
  readonly routes: { route: string; regex: RegExp }[] = []

  /**
   * Creates a RegexRouteMatcher with the given route patterns.
   *
   * @param routes Array of route patterns (e.g., ["/users/{user_id}", "/posts/{post_id}"])
   *
   * Example:
   * ```ts
   * const matcher = new RegexRouteMatcher([
   *   "/users/{user_id}",
   *   "/posts/{post_id}/comments/{comment_id}"
   * ])
   * ```
   */
  constructor(routes: string[]) {
    routes.forEach((route) => {
      // Normalize the route pattern
      route = normalizePath(route)
      // Replace placeholders like {user_id} with a named capture group regex
      // The pattern [^/]+ matches one or more characters that are not a forward slash
      const pattern = route.replace(/{(\w+)}/g, '(?<$1>[^/]+)')
      // Create a regex that matches the entire path from start (^) to finish ($)
      const regex = new RegExp(`^${pattern}$`)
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
    // Normalize the input path
    path = normalizePath(path)

    for (const { route, regex } of this.routes) {
      const result = regex.exec(path)
      if (result) {
        // The named capturing groups are available via the 'groups' property
        const params = result.groups || {}
        return { route, path, parameters: params }
      }
    }
    // Return undefined if no pattern matches the given path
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
  /** If this node represents a dynamic segment, store the parameter name */
  paramName: string | null = null
  /** If this node is the terminal for a route, store the original route string */
  route: string | null = null
}

/**
 * A route matcher implementation using a trie (prefix tree) data structure.
 *
 * This implementation:
 * - Builds a trie from the route patterns
 * - Supports both literal segments ("/users") and parameters ("/{user_id}")
 * - Provides O(m) matching time where m is the number of path segments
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
export class TrieRouteMatcher implements RouteMatcher {
  readonly root: TrieNode = new TrieNode()

  /**
   * Creates a TrieRouteMatcher with the given route patterns.
   *
   * @param routes Array of route patterns to register
   *
   * Example:
   * ```ts
   * const matcher = new TrieRouteMatcher([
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
    // Split the route into segments and filter out empty strings (due to leading/trailing slashes)
    const segments = route.split('/').filter((segment) => segment.length > 0)
    let node = this.root

    for (const segment of segments) {
      // Check if the segment is a dynamic parameter (e.g., "{user_id}")
      if (segment.startsWith('{') && segment.endsWith('}')) {
        // Extract the parameter name by stripping off the braces
        const paramName = segment.slice(1, -1)
        // If no wildcard child exists, create one with the parameter name
        if (!node.wildcard) {
          node.wildcard = new TrieNode()
          node.wildcard.paramName = paramName
        }
        // If a wildcard already exists, we assume it corresponds to the same parameter name
        node = node.wildcard
      } else {
        // Literal segment: create or move to the child node keyed by the segment
        if (!node.children.has(segment)) {
          node.children.set(segment, new TrieNode())
        }
        node = node.children.get(segment)!
      }
    }
    // At the end of the path, mark the node with the route (resource)
    node.route = route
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
    // Normalize the input path
    path = normalizePath(path)

    // Split the incoming path into segments
    const segments = path.split('/').filter((segment) => segment.length > 0)
    let node = this.root
    const params: { [key: string]: string } = {}

    for (const segment of segments) {
      // Skip empty segments (from consecutive slashes)
      if (segment.length === 0) continue

      if (node.children.has(segment)) {
        // Prefer literal match if available
        node = node.children.get(segment)!
      } else if (node.wildcard) {
        // Otherwise, use the wildcard child and record the parameter value
        node = node.wildcard
        if (node.paramName) {
          params[node.paramName] = segment
        }
      } else {
        // No matching branch in the trie
        return undefined
      }
    }
    // If the node reached is terminal (has a resource), return it along with parameters
    if (node.route) {
      return { route: node.route, path, parameters: params }
    }
    return undefined
  }
}
