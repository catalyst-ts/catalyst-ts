import { componentRegistry, type Registry, Scope } from '@catalyst-ts/registry'
import { describe, expect, it } from 'vitest'
import { createDynamicRouter } from './dynamic_router.ts'
import { createRegistryResolver, type TargetRegistry } from './registry_resolver.ts'

interface Event {
  readonly type: string
}

interface Context {
  readonly eventId: string
}

function counter() {
  let created = 0
  return {
    factory: async () => {
      const id = ++created
      return async () => `instance ${id}`
    },
    created: () => created,
  }
}

describe('createRegistryResolver', () => {
  it('accepts the Registry interface', () => {
    const registry: Registry<Context> = componentRegistry<Context>()
    const target: TargetRegistry<Context> = registry
    expect(target).toBe(registry)
  })

  it('locates the target with the prefix and the route', async () => {
    const registry = componentRegistry<Context>()
    registry.add('handler/greet', Scope.Application, async () => async (event: Event) => `hello ${event.type}`)
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'greet',
      resolve: createRegistryResolver(registry, { prefix: 'handler/' }),
    })
    expect(await router.execute({ type: 'x' }, { eventId: 'e1' })).toBe('hello x')
  })

  it('accepts an object target with execute()', async () => {
    const registry = componentRegistry<Context>()
    registry.add('greet', Scope.Application, async () => ({ execute: async () => 'object target' }))
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'greet',
      resolve: createRegistryResolver(registry),
    })
    expect(await router.execute({ type: 'x' }, { eventId: 'e1' })).toBe('object target')
  })

  it('uses the default target for a route without a registration', async () => {
    const registry = componentRegistry<Context>()
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'missing',
      resolve: createRegistryResolver(registry),
      default: async () => 'default',
    })
    expect(await router.execute({ type: 'x' }, { eventId: 'e1' })).toBe('default')
  })

  it('caches an Application-scoped target', async () => {
    const registry = componentRegistry<Context>()
    const app = counter()
    registry.add('app', Scope.Application, app.factory)
    let resolves = 0
    const resolve = createRegistryResolver<Event, string, Context>(registry)
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'app',
      resolve: (...args) => {
        resolves++
        return resolve(...args)
      },
      cache: { enabled: true },
    })
    await router.execute({ type: 'x' }, { eventId: 'e1' })
    await router.execute({ type: 'x' }, { eventId: 'e2' })
    expect(resolves).toBe(1)
    expect(router.getCacheSize()).toBe(1)
  })

  it('does not cache an Event-scoped target, so each event gets its own instance', async () => {
    const registry = componentRegistry<Context>()
    const perEvent = counter()
    registry.add('per-event', Scope.Event, perEvent.factory)
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'per-event',
      resolve: createRegistryResolver(registry),
      cache: { enabled: true },
    })
    expect(await router.execute({ type: 'x' }, { eventId: 'e1' })).toBe('instance 1')
    expect(await router.execute({ type: 'x' }, { eventId: 'e2' })).toBe('instance 2')
    expect(router.getCacheSize()).toBe(0)
  })

  it('maps the router context to a registry event', async () => {
    const registry = componentRegistry<Context>()
    const perEvent = counter()
    registry.add('per-event', Scope.Event, perEvent.factory)
    const router = createDynamicRouter<Event, string, { requestId: string }>({
      route: () => 'per-event',
      resolve: createRegistryResolver(registry, {
        registryEvent: (_event, context) => ({ eventId: context.requestId }),
      }),
    })
    expect(await router.execute({ type: 'x' }, { requestId: 'r1' })).toBe('instance 1')
  })

  it('rejects a component that is not a target', async () => {
    const registry = componentRegistry<Context>()
    registry.add('not-a-target', Scope.Application, async () => ({ value: 1 }))
    const router = createDynamicRouter<Event, string, Context>({
      route: () => 'not-a-target',
      resolve: createRegistryResolver(registry),
    })
    const error = await router.execute({ type: 'x' }, { eventId: 'e1' }).catch((e: unknown) => e)
    expect((error as Error).cause).toEqual(
      new Error("Component 'not-a-target' is not a function or an object with execute()"),
    )
  })
})

describe('DynamicRouter with ResolvedTarget', () => {
  it('does not cache a target marked as not cacheable', async () => {
    let resolves = 0
    const router = createDynamicRouter<Event, string, Context>({
      route: (event) => event.type,
      resolve: async (route, event, context) => {
        resolves++
        return { target: async () => `${route}:${event.type}:${context.eventId}`, cacheable: false }
      },
      cache: { enabled: true },
    })
    expect(await router.execute({ type: 'a' }, { eventId: 'e1' })).toBe('a:a:e1')
    expect(await router.execute({ type: 'a' }, { eventId: 'e2' })).toBe('a:a:e2')
    expect(resolves).toBe(2)
  })
})
