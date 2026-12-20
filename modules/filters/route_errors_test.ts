import { describe, expect, it, vi } from 'vitest'
import { createContentBasedRouter } from './content_based_router.ts'
import { createDynamicRouter } from './dynamic_router.ts'
import { getErrorRoute } from './route_errors.ts'

class DomainError extends Error {}

describe('router target errors', () => {
  it('throw the same error object, unchanged, with its route on the side', async () => {
    const thrown = Object.freeze(new DomainError('frozen'))
    const router = createContentBasedRouter<{ type: string }, unknown, unknown>({
      route: (event) => event.type,
      targets: new Map([
        [
          'a',
          () => {
            throw thrown
          },
        ],
      ]),
    })
    const error = await router.execute({ type: 'a' }, {}).catch((e: unknown) => e)
    expect(error).toBe(thrown)
    expect(error).toBeInstanceOf(DomainError)
    expect(getErrorRoute(error)).toBe('a')
  })

  it('wrap a thrown value that is not an Error', async () => {
    const router = createDynamicRouter<{ type: string }, unknown, unknown>({
      route: (event) => event.type,
      resolve: async () => () => {
        throw 'plain string'
      },
    })
    const error = await router.execute({ type: 'b' }, {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe("Target execution failed for route: 'b'")
    expect((error as Error).cause).toBe('plain string')
    expect(getErrorRoute(error)).toBe('b')
  })

  it('keep the route of the router nearest to the target', async () => {
    const inner = createContentBasedRouter<{ type: string }, unknown, unknown>({
      route: () => 'inner',
      targets: new Map([
        [
          'inner',
          () => {
            throw new Error('x')
          },
        ],
      ]),
    })
    const outer = createContentBasedRouter<{ type: string }, unknown, unknown>({
      route: () => 'outer',
      targets: new Map([['outer', inner]]),
    })
    const error = await outer.execute({ type: 'x' }, {}).catch((e: unknown) => e)
    expect(getErrorRoute(error)).toBe('inner')
  })

  it('return undefined for other values', () => {
    expect(getErrorRoute(new Error('not routed'))).toBeUndefined()
    expect(getErrorRoute('text')).toBeUndefined()
    expect(getErrorRoute(null)).toBeUndefined()
  })

  it('give the route to a second copy of the package', async () => {
    const router = createContentBasedRouter<{ type: string }, unknown, unknown>({
      route: (event) => event.type,
      targets: new Map([['a', { execute: () => Promise.reject(new DomainError('failed')) }]]),
    })
    const error = await router.execute({ type: 'a' }, {}).catch((e: unknown) => e)
    vi.resetModules()
    const copy = await import('./route_errors.ts')
    expect(copy.getErrorRoute).not.toBe(getErrorRoute)
    expect(copy.getErrorRoute(error)).toBe('a')
  })
})
