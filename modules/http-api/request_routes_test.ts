import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'

import { RegexRouteMatcher, type RouteMatcher, TrieRouteMatcher } from './request_routes.ts'

describe('Route Matchers', () => {
  // Test both implementations with the same test cases
  const implementations: [string, (routes: string[]) => RouteMatcher][] = [
    ['RegexRouteMatcher', (routes) => new RegexRouteMatcher(routes)],
    ['TrieRouteMatcher', (routes) => new TrieRouteMatcher(routes)],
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
          const matcher = createMatcher([
            '/api/v1/organizations/{org_id}/projects/{project_id}/tasks/{task_id}',
          ])

          const result = matcher.match(
            '/api/v1/organizations/123/projects/456/tasks/789',
          )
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

          const result = matcher.match(
            '/users/user@example.com/posts/post-123_456',
          )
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

      describe('Performance Characteristics', () => {
        it('should handle large number of routes efficiently', () => {
          // Create a large number of routes
          const routes = Array.from(
            { length: 1000 },
            (_, i) => `/api/v1/resource${i}/{id}`,
          )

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
          const segments = Array.from(
            { length: paramCount },
            (_, i) => `{param${i}}`,
          )
          const route = '/api/' + segments.join('/')
          const matcher = createMatcher([route])

          // Create a matching path
          const values = Array.from(
            { length: paramCount },
            (_, i) => `value${i}`,
          )
          const path = '/api/' + values.join('/')

          const result = matcher.match(path)
          expect(result).toBeDefined()
          expect(Object.keys(result!.parameters)).toHaveLength(paramCount)
        })
      })
    })
  })
})
