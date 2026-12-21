import { describe, expect, it } from 'vitest'

import { createRegexRouteMatcher, createTrieRouteMatcher, type RouteMatcher } from './request_routes.ts'

describe('Route Matchers', () => {
  // Test both implementations with the same test cases
  const implementations: [string, (routes: string[]) => RouteMatcher][] = [
    ['RegexRouteMatcher', (routes) => createRegexRouteMatcher(routes)],
    ['TrieRouteMatcher', (routes) => createTrieRouteMatcher(routes)],
  ]

  implementations.forEach(([name, createMatcher]) => {
    describe(name, () => {
      describe('Basic Route Matching', () => {
        it('should match static routes', () => {
          const matcher = createMatcher(['/users', '/posts', '/comments'])

          expect(matcher.match('/users')).toEqual({
            route: '/users',
            path: '/users',
            parameters: {},
          })

          expect(matcher.match('/posts')).toEqual({
            route: '/posts',
            path: '/posts',
            parameters: {},
          })

          expect(matcher.match('/comments')).toEqual({
            route: '/comments',
            path: '/comments',
            parameters: {},
          })
        })

        it('should handle routes with single parameter', () => {
          const matcher = createMatcher(['/users/{user_id}'])
          const result = matcher.match('/users/123')

          expect(result).toEqual({
            route: '/users/{user_id}',
            path: '/users/123',
            parameters: { user_id: '123' },
          })
        })

        it('should handle routes with multiple parameters', () => {
          const matcher = createMatcher(['/users/{user_id}/posts/{post_id}'])
          const result = matcher.match('/users/123/posts/456')

          expect(result).toEqual({
            route: '/users/{user_id}/posts/{post_id}',
            path: '/users/123/posts/456',
            parameters: {
              user_id: '123',
              post_id: '456',
            },
          })
        })

        it('should return undefined for non-matching routes', () => {
          const matcher = createMatcher(['/users/{user_id}'])
          expect(matcher.match('/posts')).toBeUndefined()
          expect(matcher.match('/users/123/extra')).toBeUndefined()
          expect(matcher.match('/use')).toBeUndefined()
        })
      })

      describe('Complex Route Patterns', () => {
        it('should handle deep nested routes', () => {
          const matcher = createMatcher(['/api/v1/organizations/{org_id}/projects/{project_id}/tasks/{task_id}'])

          const result = matcher.match('/api/v1/organizations/123/projects/456/tasks/789')
          expect(result).toEqual({
            route: '/api/v1/organizations/{org_id}/projects/{project_id}/tasks/{task_id}',
            path: '/api/v1/organizations/123/projects/456/tasks/789',
            parameters: {
              org_id: '123',
              project_id: '456',
              task_id: '789',
            },
          })
        })

        it('should handle routes with same prefixes', () => {
          const matcher = createMatcher([
            '/api/users',
            '/api/users/{user_id}',
            '/api/users/{user_id}/posts',
            '/api/users/{user_id}/posts/{post_id}',
          ])

          // Test exact static match
          expect(matcher.match('/api/users')).toEqual({
            route: '/api/users',
            path: '/api/users',
            parameters: {},
          })

          // Test single parameter
          expect(matcher.match('/api/users/123')).toEqual({
            route: '/api/users/{user_id}',
            path: '/api/users/123',
            parameters: { user_id: '123' },
          })

          // Test static after parameter
          expect(matcher.match('/api/users/123/posts')).toEqual({
            route: '/api/users/{user_id}/posts',
            path: '/api/users/123/posts',
            parameters: { user_id: '123' },
          })

          // Test multiple parameters
          expect(matcher.match('/api/users/123/posts/456')).toEqual({
            route: '/api/users/{user_id}/posts/{post_id}',
            path: '/api/users/123/posts/456',
            parameters: {
              user_id: '123',
              post_id: '456',
            },
          })
        })

        it('should handle parameter values with special characters', () => {
          const matcher = createMatcher(['/users/{user_id}/posts/{post_id}'])

          const result = matcher.match('/users/user@example.com/posts/post-123_456')
          expect(result).toEqual({
            route: '/users/{user_id}/posts/{post_id}',
            path: '/users/user@example.com/posts/post-123_456',
            parameters: {
              user_id: 'user@example.com',
              post_id: 'post-123_456',
            },
          })
        })
      })

      describe('Edge Cases', () => {
        it('should handle empty route list', () => {
          const matcher = createMatcher([])
          expect(matcher.match('/any/path')).toBeUndefined()
        })

        it('should handle root path', () => {
          const matcher = createMatcher(['/'])
          expect(matcher.match('/')).toEqual({
            route: '/',
            path: '/',
            parameters: {},
          })
        })

        it('should normalize paths with trailing slashes', () => {
          const matcher = createMatcher(['/users/{user_id}'])

          const result1 = matcher.match('/users/123/')
          const result2 = matcher.match('/users/123')

          expect(result1).toEqual({
            route: '/users/{user_id}',
            path: '/users/123',
            parameters: {
              user_id: '123',
            },
          })

          expect(result2).toEqual({
            route: '/users/{user_id}',
            path: '/users/123',
            parameters: {
              user_id: '123',
            },
          })

          expect(result1).toEqual(result2)
        })

        it('should handle consecutive parameters', () => {
          const matcher = createMatcher(['/api/{version}/{resource}/{id}'])

          const result = matcher.match('/api/v1/users/123')
          expect(result).toEqual({
            route: '/api/{version}/{resource}/{id}',
            path: '/api/v1/users/123',
            parameters: {
              version: 'v1',
              resource: 'users',
              id: '123',
            },
          })
        })

        it('should not match partial segments', () => {
          const matcher = createMatcher(['/users/{user_id}'])

          // These should not match
          expect(matcher.match('/users/123/extra')).toBeUndefined()
          expect(matcher.match('/users//123')).toBeUndefined()
          expect(matcher.match('/users/123//')).toEqual({
            route: '/users/{user_id}',
            path: '/users/123',
            parameters: {
              user_id: '123',
            },
          })
        })

        it('should handle empty parameter values', () => {
          const matcher = createMatcher(['/users/{user_id}/posts/{post_id}'])

          // These should not match as parameters cannot be empty
          expect(matcher.match('/users//posts/123')).toBeUndefined()
          expect(matcher.match('/users/123/posts/')).toBeUndefined()
        })
      })

      describe('Route Pattern Validation', () => {
        it('should keep parameter names per route at a shared position', () => {
          const matcher = createMatcher(['/users/{userId}', '/users/{personId}/posts'])

          expect(matcher.match('/users/1')?.parameters).toEqual({ userId: '1' })
          expect(matcher.match('/users/2/posts')?.parameters).toEqual({ personId: '2' })
        })

        it('should keep parameter names per route at several positions', () => {
          const matcher = createMatcher(['/orgs/{org}/repos/{repo}', '/orgs/{owner}/repos/{name}/issues'])

          expect(matcher.match('/orgs/a/repos/b')?.parameters).toEqual({ org: 'a', repo: 'b' })
          expect(matcher.match('/orgs/a/repos/b/issues')?.parameters).toEqual({ owner: 'a', name: 'b' })
        })

        it('should reject routes that match the same paths', () => {
          expect(() => createMatcher(['/users/{a}', '/users/{b}'])).toThrow(
            "Duplicate route: '/users/{b}' matches the same paths as '/users/{a}'",
          )
          expect(() => createMatcher(['/users', '/users/'])).toThrow('Duplicate route')
        })

        it('should reject malformed placeholders', () => {
          expect(() => createMatcher(['/users/{user-id}'])).toThrow("'user-id' is not a valid parameter name")
          expect(() => createMatcher(['/users/{1st}'])).toThrow("'1st' is not a valid parameter name")
          expect(() => createMatcher(['/users/{}'])).toThrow("'' is not a valid parameter name")
          expect(() => createMatcher(['/users/{id'])).toThrow("unmatched '{'")
          expect(() => createMatcher(['/users/id}'])).toThrow("unmatched '}'")
        })

        it('should reject more than one placeholder in a segment', () => {
          expect(() => createMatcher(['/files/{name}.{ext}'])).toThrow('can have only one placeholder')
          expect(() => createMatcher(['/files/{a}{b}'])).toThrow('can have only one placeholder')
        })

        it('should reject a parameter name that is used twice', () => {
          expect(() => createMatcher(['/a/{id}/b/{id}'])).toThrow("parameter 'id' is used more than once")
        })

        it('should match regex characters in literal segments only literally', () => {
          const matcher = createMatcher(['/v1.0/items', '/a+b/(c)'])

          expect(matcher.match('/v1.0/items')?.route).toBe('/v1.0/items')
          expect(matcher.match('/v1X0/items')).toBeUndefined()
          expect(matcher.match('/a+b/(c)')?.route).toBe('/a+b/(c)')
          expect(matcher.match('/aab/c')).toBeUndefined()
        })
      })

      describe('Performance Characteristics', () => {
        it('should handle large number of routes efficiently', () => {
          // Create a large number of routes
          const routes = Array.from({ length: 1000 }, (_, i) => `/api/v1/resource${i}/{id}`)

          const matcher = createMatcher(routes)
          const start = performance.now()

          // Test matching the last route (worst case for regex matcher)
          const result = matcher.match('/api/v1/resource999/123')
          const end = performance.now()

          expect(result).toBeDefined()
          expect(result?.parameters).toEqual({ id: '123' })

          // Log performance for comparison (should be faster for Trie)
          console.log(`${name} matching time: ${end - start}ms`)
        })

        it('should handle routes with many parameters efficiently', () => {
          // Create a route with many parameters
          const paramCount = 20
          const segments = Array.from({ length: paramCount }, (_, i) => `{param${i}}`)
          const route = `/api/${segments.join('/')}`
          const matcher = createMatcher([route])

          // Create a matching path
          const values = Array.from({ length: paramCount }, (_, i) => `value${i}`)
          const path = `/api/${values.join('/')}`

          const result = matcher.match(path)
          expect(result).toBeDefined()
          expect(Object.keys(result!.parameters)).toHaveLength(paramCount)
        })
      })
    })
  })

  describe('RegexRouteMatcher placeholders inside a segment', () => {
    it('should match a placeholder with literal text around it', () => {
      const matcher = createRegexRouteMatcher(['/files/{name}.json', '/v{version}/items'])

      expect(matcher.match('/files/report.json')?.parameters).toEqual({ name: 'report' })
      expect(matcher.match('/files/a.b.json')?.parameters).toEqual({ name: 'a.b' })
      expect(matcher.match('/files/report.xml')).toBeUndefined()
      expect(matcher.match('/v2/items')?.parameters).toEqual({ version: '2' })
    })

    it('should stay fast for a long path that almost matches', () => {
      const matcher = createRegexRouteMatcher(['/files/{name}.json'])
      const path = `/files/${'.'.repeat(50_000)}x`

      // A guard against catastrophic backtracking: linear matching takes about 1 ms, quadratic matching takes seconds.
      // The limit is far above linear, so a slow machine does not fail the test.
      const start = performance.now()
      expect(matcher.match(path)).toBeUndefined()
      expect(performance.now() - start).toBeLessThan(1000)
    })
  })

  describe('TrieRouteMatcher placeholders inside a segment', () => {
    it('should reject them', () => {
      expect(() => createTrieRouteMatcher(['/files/{name}.json'])).toThrow(
        'createTrieRouteMatcher supports only whole-segment placeholders',
      )
    })
  })
})
