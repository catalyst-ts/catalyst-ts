import { expect } from 'jsr:@std/expect'
import { describe, it } from 'jsr:@std/testing/bdd'
import {
  DynamicRouter,
  type DynamicRouterOptions,
  RouteCalculationError,
  RouteResolutionError,
} from './dynamic_router.ts'
import type { ExecuteTarget } from './filter.ts'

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
})
