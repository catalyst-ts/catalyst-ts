// deno-lint-ignore-file require-await
import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'
import { DynamicRouter, type DynamicRouterOptions, RouteResolutionError } from './dynamic_router.ts'
import type { ExecuteTarget } from './filter.ts'
import { RouteCalculationError } from './content_based_router.ts'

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
      const router = new DynamicRouter(baseOptions)
      const result = await router.execute(
        { type: 'user', value: 1 },
        { userId: '123' },
      )
      expect(result.value).toBe(101) // 1 + 100 from userTarget
    })

    it('should throw RouteCalculationError for invalid route function', async () => {
      const router = new DynamicRouter({
        ...baseOptions,
        route: () => {
          throw new Error('Route calculation failed')
        },
      })

      await expect(router.execute({ type: 'user', value: 1 }, { userId: '123' })).rejects.toThrow(
        RouteCalculationError,
      )
    })

    it('should throw RouteCalculationError for empty route', async () => {
      const router = new DynamicRouter({
        ...baseOptions,
        route: () => '',
      })

      await expect(router.execute({ type: 'user', value: 1 }, { userId: '123' })).rejects.toThrow(
        RouteCalculationError,
      )
    })
  })

  describe('Route Resolution', () => {
    it('should resolve route to correct target', async () => {
      const router = new DynamicRouter(baseOptions)
      const result = await router.execute(
        { type: 'order', value: 2 },
        { userId: '123' },
      )
      expect(result.value).toBe(202) // 2 + 200 from orderTarget
    })

    it('should use default target when resolution fails', async () => {
      const router = new DynamicRouter(baseOptions)
      const result = await router.execute(
        { type: 'unknown', value: 3 },
        { userId: '123' },
      )
      expect(result.value).toBe(3) // 3 + 0 from defaultTarget
    })

    it('should throw RouteResolutionError when no default target', async () => {
      const router = new DynamicRouter({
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
      const router = new DynamicRouter({
        ...baseOptions,
        resolve: async () => async (event: TestEvent) => ({
          processed: true,
          value: event.value * 2,
        }),
      })

      const result = await router.execute(
        { type: 'test', value: 5 },
        { userId: '123' },
      )
      expect(result.value).toBe(10)
    })

    it('should execute object target', async () => {
      const router = new DynamicRouter({
        ...baseOptions,
        resolve: async () => ({
          execute: async (event: TestEvent) => ({
            processed: true,
            value: event.value * 3,
          }),
        }),
      })

      const result = await router.execute(
        { type: 'test', value: 5 },
        { userId: '123' },
      )
      expect(result.value).toBe(15)
    })

    it('should preserve error context on target execution failure', async () => {
      const router = new DynamicRouter({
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
        console.log('error is', error)
        expect(error).toBeInstanceOf(Error)
        expect((error as Error & { route?: string }).route).toBe('testy')
      }
    })
  })

  describe('Caching', () => {
    it('should cache resolved targets when enabled', async () => {
      let resolveCalls = 0
      const router = new DynamicRouter({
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
      const router = new DynamicRouter({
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
      const router = new DynamicRouter({
        ...baseOptions,
        resolve: async (route) => {
          resolveCalls++
          return targetMap.get(route) ?? defaultTarget
        },
        cache: { enabled: true, ttlMs: 60 },
      })

      await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      expect(resolveCalls).toBe(1)

      // Access the entry often, but the total time passes the TTL
      for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        await router.execute({ type: 'user', value: 1 }, { userId: '123' })
      }

      expect(resolveCalls).toBe(2)
    })

    it('should not cache the default target when resolution fails', async () => {
      let available = false
      let resolveCalls = 0
      const router = new DynamicRouter<TestEvent, TestResult, TestContext>({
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
      const router = new DynamicRouter({
        ...baseOptions,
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
      let resolveCalls = 0
      router['options'].resolve = async (route) => {
        resolveCalls++
        return targetMap.get(route) ?? defaultTarget
      }

      await router.execute({ type: 'user', value: 5 }, { userId: '123' })
      expect(resolveCalls).toBe(0)
    })

    it('should clear cache on demand', async () => {
      let resolveCalls = 0
      const router = new DynamicRouter({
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
      const router = new DynamicRouter({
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

    // Helper to measure execution time
    const measureExecutionTime = async (
      fn: () => Promise<void>,
      iterations: number,
    ): Promise<number> => {
      const start = performance.now()
      for (let i = 0; i < iterations; i++) {
        await fn()
      }
      const end = performance.now()
      return (end - start) / iterations // Average time per operation
    }

    it('should demonstrate cache performance benefits', async () => {
      const routeSizes = [10, 100, 1000]
      const iterations = 100

      for (const size of routeSizes) {
        const targets = createTargetSet(size)
        let resolveCalls = 0

        const baseRouter = new DynamicRouter<TestEvent, TestResult, TestContext>({
          route: (event: TestEvent) => event.type,
          resolve: async (route) => {
            resolveCalls++
            await new Promise((resolve) => setTimeout(resolve, 1)) // Simulate some resolution cost
            return targets.get(route) ?? defaultTarget
          },
          cache: { enabled: false },
        })

        const cachedRouter = new DynamicRouter<TestEvent, TestResult, TestContext>({
          route: (event: TestEvent) => event.type,
          resolve: async (route) => {
            resolveCalls++
            await new Promise((resolve) => setTimeout(resolve, 1)) // Simulate some resolution cost
            return targets.get(route) ?? defaultTarget
          },
          cache: { enabled: true, maxSize: size },
        })

        // Test uncached performance
        resolveCalls = 0
        const uncachedTime = await measureExecutionTime(async () => {
          const routeNum = Math.floor(Math.random() * size)
          await baseRouter.execute(
            { type: `route${routeNum}`, value: 1 },
            { userId: '123' },
          )
        }, iterations)

        // Test cached performance - first warm up the cache
        resolveCalls = 0
        for (let i = 0; i < size; i++) {
          await cachedRouter.execute(
            { type: `route${i}`, value: 1 },
            { userId: '123' },
          )
        }

        const cachedTime = await measureExecutionTime(async () => {
          const routeNum = Math.floor(Math.random() * size)
          await cachedRouter.execute(
            { type: `route${routeNum}`, value: 1 },
            { userId: '123' },
          )
        }, iterations)

        console.log(`\nPerformance test results for ${size} routes:`)
        console.log(`  Uncached average: ${uncachedTime.toFixed(2)}ms`)
        console.log(`  Cached average: ${cachedTime.toFixed(2)}ms`)
        console.log(`  Speedup factor: ${(uncachedTime / cachedTime).toFixed(2)}x`)

        // Verify the cache is working as expected
        expect(cachedTime).toBeLessThan(uncachedTime)
      }
    })

    it('should handle cache eviction under memory pressure', async () => {
      const largeSize = 10000
      const cacheSize = 1000
      const iterations = 2500

      const targets = createTargetSet(largeSize)
      let resolveCalls = 0

      const router = new DynamicRouter<TestEvent, TestResult, TestContext>({
        route: (event: TestEvent) => event.type,
        resolve: async (route) => {
          resolveCalls++
          return targets.get(route)
        },
        cache: { enabled: true, maxSize: cacheSize },
      })

      // First phase: Fill cache and verify size
      for (let i = 0; i < cacheSize; i++) {
        await router.execute(
          { type: `route${i}`, value: 1 },
          { userId: '123' },
        )
      }

      expect(router.getCacheSize()).toBe(cacheSize)

      // Second phase: Measure hit rate with mixed access pattern
      resolveCalls = 0
      const hotSetSize = cacheSize / 2 // Frequently accessed routes

      for (let i = 0; i < iterations; i++) {
        // 80% probability of accessing the hot set
        const useHotSet = Math.random() < 0.8
        const maxRoute = useHotSet ? hotSetSize : largeSize
        const routeNum = Math.floor(Math.random() * maxRoute)

        await router.execute(
          { type: `route${routeNum}`, value: 1 },
          { userId: '123' },
        )
      }

      const hitRate = 1 - (resolveCalls / iterations)
      console.log(`\nCache efficiency test results:`)
      console.log(`  Cache size: ${cacheSize}`)
      console.log(`  Total routes: ${largeSize}`)
      console.log(`  Access count: ${iterations}`)
      console.log(`  Cache hit rate: ${(hitRate * 100).toFixed(1)}%`)

      // With 80% hot set access pattern, we expect a hit rate > 70%
      expect(hitRate).toBeGreaterThan(0.7)
    })
  })
})
