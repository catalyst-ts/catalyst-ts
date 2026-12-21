import { describe, expect, it, vi } from 'vitest'
import { RouteCalculationError } from './content_based_router.ts'
import { createDynamicRouter, type DynamicRouterOptions, RouteResolutionError } from './dynamic_router.ts'
import type { ExecuteTarget } from './filter.ts'
import { getErrorRoute } from './route_errors.ts'

// Test interfaces
interface TestEvent {
  type: string
  value: number
}

interface TestResult {
  processed: boolean
  value: number
}

interface TestContext {
  userId: string
}

describe('DynamicRouter', () => {
  // Test fixtures
  const createTestTarget = (value: number): ExecuteTarget<TestEvent, TestResult, TestContext> => ({
    execute: async (event: TestEvent) => ({
      processed: true,
      value: event.value + value,
    }),
  })

  const defaultTarget = createTestTarget(0)
  const userTarget = createTestTarget(100)
  const orderTarget = createTestTarget(200)

  const targetMap = new Map([
    ['user', userTarget],
    ['order', orderTarget],
  ])

  const baseOptions: DynamicRouterOptions<TestEvent, TestResult, TestContext> = {
    route: (event) => event.type,
    resolve: async (route) => {
      const target = targetMap.get(route)
      if (!target) throw new Error(`No target for route: ${route}`)
      return target
    },
    default: defaultTarget,
  }

  describe('Route Calculation', () => {
    it('should calculate route from event', async () => {
      const router = createDynamicRouter(baseOptions)
      const result = await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(result.value).toBe(101) // 1 + 100 from userTarget
    })

    it('should throw RouteCalculationError for invalid route function', async () => {
      const router = createDynamicRouter({
        ...baseOptions,
        route: () => {
          throw new Error('Route calculation failed')
        },
      })

      await expect(router.execute({ type: 'user', value: 1 }, { userId: '123' })).rejects.toThrow(RouteCalculationError)
    })

    it('should throw RouteCalculationError for empty route', async () => {
      const router = createDynamicRouter({
        ...baseOptions,
        route: () => '',
      })

      await expect(router.execute({ type: 'user', value: 1 }, { userId: '123' })).rejects.toThrow(RouteCalculationError)
    })
  })

  describe('Route Resolution', () => {
    it('should resolve route to correct target', async () => {
      const router = createDynamicRouter(baseOptions)
      const result = await router.execute({ type: 'order', value: 2 }, { userId: '123' })
      expect(result.value).toBe(202) // 2 + 200 from orderTarget
    })

    it('should use default target when resolution fails', async () => {
      const router = createDynamicRouter(baseOptions)
      const result = await router.execute({ type: 'unknown', value: 3 }, { userId: '123' })
      expect(result.value).toBe(3) // 3 + 0 from defaultTarget
    })

    it('should throw RouteResolutionError when no default target', async () => {
      const router = createDynamicRouter({
        ...baseOptions,
        default: undefined,
      })

      await expect(router.execute({ type: 'unknown', value: 1 }, { userId: '123' })).rejects.toThrow(
        RouteResolutionError,
      )
    })
  })

  describe('Target Execution', () => {
    it('should execute function target', async () => {
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async () => async (event: TestEvent) => ({
          processed: true,
          value: event.value * 2,
        }),
      })

      const result = await router.execute({ type: 'test', value: 5 }, { userId: '123' })
      expect(result.value).toBe(10)
    })

    it('should execute object target', async () => {
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async () => ({
          execute: async (event: TestEvent) => ({
            processed: true,
            value: event.value * 3,
          }),
        }),
      })

      const result = await router.execute({ type: 'test', value: 5 }, { userId: '123' })
      expect(result.value).toBe(15)
    })

    it('should preserve error context on target execution failure', async () => {
      const router = createDynamicRouter({
        route: (event: TestEvent) => event.type,
        resolve: async () => {
          return () => {
            throw new Error('Target execution failed')
          }
        },
      })

      try {
        await router.execute({ type: 'testy', value: 1 }, { userId: '123' })
        expect(false).toBe(true)
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        expect(getErrorRoute(error)).toBe('testy')
        expect(Object.hasOwn(error as object, 'route')).toBe(false)
      }
    })
  })

  describe('Caching', () => {
    it('should cache resolved targets when enabled', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true },
      })

      // First call should resolve
      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(resolveCalls).toBe(1)

      // Second call should use cache
      await router.execute({ type: 'user', value: 2 }, { userId: '123' })
      expect(resolveCalls).toBe(1)
    })

    it('should respect cache TTL', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true, ttlMs: 50 },
      })

      // First call should resolve
      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(resolveCalls).toBe(1)

      // Wait for TTL to expire
      await new Promise((resolve) => setTimeout(resolve, 60))

      // Should resolve again after TTL
      await router.execute({ type: 'user', value: 2 }, { userId: '123' })
      expect(resolveCalls).toBe(2)
    })

    it('should not extend TTL when a cached entry is accessed', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true, ttlMs: 60 },
      })

      // A fake clock, so the test does not depend on the speed of the machine
      vi.useFakeTimers()
      try {
        await router.execute({ type: 'user', value: 1 }, { userId: '123' })
        expect(resolveCalls).toBe(1)

        // Access the entry often, but the total time passes the TTL (at 80 ms the entry is 80 ms old)
        for (let i = 0; i < 4; i++) {
          vi.advanceTimersByTime(20)
          await router.execute({ type: 'user', value: 1 }, { userId: '123' })
        }

        expect(resolveCalls).toBe(2)
      } finally {
        vi.useRealTimers()
      }
    })

    it('should not cache the default target when resolution fails', async () => {
      let available = false
      let resolveCalls = 0
      const router = createDynamicRouter<TestEvent, TestResult, TestContext>({
        ...baseOptions,
        default: defaultTarget,
        resolve: async (route) => {
          resolveCalls++
          if (!available) throw new Error('Not available yet')
          return targetMap.get(route)
        },
        cache: { enabled: true },
      })

      const first = await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(first.value).toBe(1) // default target
      expect(router.getCacheSize()).toBe(0)

      available = true
      const second = await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(second.value).toBe(101) // real target, not the cached default
      expect(resolveCalls).toBe(2)
    })

    it('should respect cache max size with LRU eviction', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true, maxSize: 2 },
      })

      // Fill cache
      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      await router.execute({ type: 'order', value: 2 }, { userId: '123' })
      expect(router.getCacheSize()).toBe(2)

      // Access 'user' to make it most recently used
      await router.execute({ type: 'user', value: 3 }, { userId: '123' })

      // Add new route, should evict 'order'
      await router.execute({ type: 'new', value: 4 }, { userId: '123' })
      expect(router.getCacheSize()).toBe(2)

      // Verify 'user' is still cached
      const callsBefore = resolveCalls
      await router.execute({ type: 'user', value: 5 }, { userId: '123' })
      expect(resolveCalls).toBe(callsBefore)
    })

    it('should clear cache on demand', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true },
      })

      // Fill cache
      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(resolveCalls).toBe(1)

      router.clearCache()
      expect(router.getCacheSize()).toBe(0)

      // Should resolve again after clear
      await router.execute({ type: 'user', value: 2 }, { userId: '123' })
      expect(resolveCalls).toBe(2)
    })

    it('should not cache when disabled', async () => {
      let resolveCalls = 0
      const router = createDynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: false },
      })

      // Each call should resolve
      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      await router.execute({ type: 'user', value: 2 }, { userId: '123' })
      expect(resolveCalls).toBe(2)
    })
  })

  describe('Performance', () => {
    // Helper to create a large set of test targets
    const createTargetSet = (size: number) => {
      const targets = new Map<string, ExecuteTarget<TestEvent, TestResult, TestContext>>()
      for (let i = 0; i < size; i++) {
        targets.set(`route${i}`, createTestTarget(i))
      }
      return targets
    }

    // A random generator with a fixed seed (mulberry32), so each run picks the same routes
    const seededRandom = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }

    // Counts, not timings: a test must not depend on the speed of the machine
    it('resolves each route once with the cache, and on each event without it', async () => {
      for (const size of [10, 100, 1000]) {
        const targets = createTargetSet(size)
        let resolveCalls = 0
        const resolve = async (route: string) => {
          resolveCalls++
          return targets.get(route) ?? defaultTarget
        }
        const baseRouter = createDynamicRouter<TestEvent, TestResult, TestContext>({
          route: (event: TestEvent) => event.type,
          resolve,
          cache: { enabled: false },
        })
        const cachedRouter = createDynamicRouter<TestEvent, TestResult, TestContext>({
          route: (event: TestEvent) => event.type,
          resolve,
          cache: { enabled: true, maxSize: size },
        })

        for (let i = 0; i < size; i++) {
          await baseRouter.execute({ type: `route${i}`, value: 1 }, { userId: '123' })
          await baseRouter.execute({ type: `route${i}`, value: 1 }, { userId: '123' })
        }
        expect(resolveCalls).toBe(2 * size)

        resolveCalls = 0
        for (let i = 0; i < size; i++) {
          await cachedRouter.execute({ type: `route${i}`, value: 1 }, { userId: '123' })
          expect(await cachedRouter.execute({ type: `route${i}`, value: 1 }, { userId: '123' })).toEqual({
            processed: true,
            value: 1 + i,
          })
        }
        expect(resolveCalls).toBe(size)
      }
    })

    it('should handle cache eviction under memory pressure', async () => {
      const largeSize = 10000
      const cacheSize = 1000
      const iterations = 2500

      const targets = createTargetSet(largeSize)
      let resolveCalls = 0

      const router = createDynamicRouter<TestEvent, TestResult, TestContext>({
        route: (event: TestEvent) => event.type,
        resolve: async (route) => {
          resolveCalls++
          return targets.get(route)
        },
        cache: { enabled: true, maxSize: cacheSize },
      })

      // First phase: Fill cache and verify size
      for (let i = 0; i < cacheSize; i++) {
        await router.execute({ type: `route${i}`, value: 1 }, { userId: '123' })
      }

      expect(router.getCacheSize()).toBe(cacheSize)

      // Second phase: Measure hit rate with mixed access pattern
      resolveCalls = 0
      const random = seededRandom(42)
      const hotSetSize = cacheSize / 2 // Frequently accessed routes

      for (let i = 0; i < iterations; i++) {
        // 80% probability of accessing the hot set
        const useHotSet = random() < 0.8
        const maxRoute = useHotSet ? hotSetSize : largeSize
        const routeNum = Math.floor(random() * maxRoute)

        await router.execute({ type: `route${routeNum}`, value: 1 }, { userId: '123' })
      }

      const hitRate = 1 - resolveCalls / iterations
      // With 80% hot set access pattern, we expect a hit rate > 70%
      expect(hitRate).toBeGreaterThan(0.7)
    })
  })
})
