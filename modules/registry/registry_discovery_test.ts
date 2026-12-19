import { afterEach, describe, expect, it, vi } from 'vitest'

import { $optional, $required, type EventContext, type LifecycleManager, Scope } from './types.ts'
import { CreationTimeoutError, DEFAULT_CREATION_TIMEOUT_MS, DefaultRegistry } from './registry.ts'
import { defineInjections, locate, registry as registryField } from './decorators.ts'

const event = (eventId: string): EventContext => ({ eventId })

describe('DefaultRegistry list and getMetadata', () => {
  it('lists the registration keys in order, without aliases, and filters by prefix', () => {
    const r = new DefaultRegistry()
    const symbol = Symbol('s')
    r.add('http/users', Scope.Application, async () => ({}))
    r.add(symbol, Scope.Application, async () => ({}))
    r.add('http/orders', Scope.Application, async () => ({}))
    r.add('message/orders', Scope.Application, async () => ({}))
    r.alias('http/alias', 'http/users')

    expect(r.list()).toEqual(['http/users', symbol, 'http/orders', 'message/orders'])
    expect(r.list('http/')).toEqual(['http/users', 'http/orders'])
    expect(r.list('none')).toEqual([])
  })

  it('returns a frozen copy of the metadata, also through an alias', () => {
    const r = new DefaultRegistry()
    const metadata = { stereotype: 'Controller', route: 'users' }
    r.add({ key: 'users', scope: Scope.Application, factory: async () => ({}), metadata })
    r.add('plain', Scope.Application, async () => ({}))
    r.alias('people', 'users')
    metadata.route = 'changed'

    expect(r.getMetadata('people')).toEqual({ stereotype: 'Controller', route: 'users' })
    expect(Object.isFrozen(r.getMetadata('users'))).toBe(true)
    expect(r.getMetadata('plain')).toBeUndefined()
    expect(r.getMetadata('missing')).toBeUndefined()
  })

  it('accepts underscores in keys', () => {
    const r = new DefaultRegistry()
    expect(() => r.add('user_service', Scope.Application, async () => ({}))).not.toThrow()
  })
})

describe('DefaultRegistry override', () => {
  it('replaces a registration only with override: true', async () => {
    const r = new DefaultRegistry()
    r.add('service', Scope.Application, async () => 'real')
    expect(() => r.add('service', Scope.Application, async () => 'mock')).toThrow("Key already in use: 'service'")

    r.add({ key: 'service', scope: Scope.Application, factory: async () => 'mock', override: true })
    expect(await r.locate('service')).toBe('mock')
  })

  it('adds a new key with override: true', async () => {
    const r = new DefaultRegistry()
    r.add({ key: 'service', scope: Scope.Prototype, factory: async () => 'new', override: true })
    expect(await r.locate('service')).toBe('new')
  })

  it('refuses to override a key with instances until destroy()', async () => {
    const r = new DefaultRegistry()
    r.add('service', Scope.Application, async () => 'real')
    r.add('scoped/{id}', Scope.Event, async () => 'scoped')
    await r.locate('service')
    await r.locate({ key: 'scoped/{id}', parameters: { id: '1' }, event: event('e1') })

    const mock = { scope: Scope.Application, factory: async () => 'mock', override: true }
    expect(() => r.add({ key: 'service', ...mock })).toThrow(
      "Key 'service' has instances: call destroy() before you override it",
    )
    expect(() => r.add({ key: 'scoped/{id}', ...mock })).toThrow("Key 'scoped/{id}' has instances")

    await r.destroy()
    r.add({ key: 'service', ...mock })
    expect(await r.locate('service')).toBe('mock')

    await r.destroy(event('e1'))
    expect(() => r.add({ key: 'scoped/{id}', ...mock })).not.toThrow()
  })

  it('does not override an alias, and keeps the old registration when the new one has a cycle', async () => {
    const r = new DefaultRegistry()
    r.add('a', Scope.Application, async () => 'a')
    r.alias('b', 'a')
    expect(() => r.add({ key: 'b', scope: Scope.Application, factory: async () => 'b', override: true })).toThrow(
      "Key already in use: 'b'",
    )

    class SelfBuilder {
      self = $required<unknown>()
      async build(): Promise<string> {
        return 'self'
      }
    }
    defineInjections(SelfBuilder, { locate: { self: 'a' } })
    expect(() => r.add({ key: 'a', scope: Scope.Application, builder: SelfBuilder, override: true })).toThrow(
      'Circular dependency detected: a -> a',
    )
    expect(await r.locate('a')).toBe('a')
  })
})

describe('DefaultRegistry components', () => {
  it('creates a component class, injects its fields and returns the component itself', async () => {
    const r = new DefaultRegistry()
    r.add('repository', Scope.Application, async () => ({ find: () => 'found' }))

    class UserService {
      @locate('repository') repository = $required<{ find: () => string }>()
      @registryField() registry = $required<unknown>()
      find(): string {
        return this.repository.find()
      }
    }
    r.add({ key: 'users', scope: Scope.Application, component: UserService })

    const service = await r.locate<UserService>('users')
    expect(service).toBeInstanceOf(UserService)
    expect(service.find()).toBe('found')
    expect(service.registry).toBe(r)
    expect(await r.locate('users')).toBe(service)
  })

  it('gives undefined to an optional field when its dependency is not registered', async () => {
    const r = new DefaultRegistry()
    class Service {
      @locate('missing') missing = $optional<string>()
    }
    r.add({ key: 'service', scope: Scope.Application, component: Service })
    expect((await r.locate<Service>('service')).missing).toBeUndefined()
  })

  it('needs exactly one provider', () => {
    const r = new DefaultRegistry()
    class Plain {}
    expect(() =>
      r.add({ key: 'two', scope: Scope.Application, component: Plain, factory: async () => new Plain() }),
    ).toThrow("Registration 'two' needs exactly one of a factory, a builder or a component")
  })
})

describe('defineInjections', () => {
  it('injects fields without decorators', async () => {
    const r = new DefaultRegistry()
    r.add('repository', Scope.Application, async () => 'repository')

    class ServiceBuilder {
      key = $required<string>()
      registry = $required<unknown>()
      event = $optional<EventContext>()
      parameters = $required<unknown>()
      repository = $required<string>()
      cache = $optional<string>()
      async build(): Promise<Record<string, unknown>> {
        return { ...this } as Record<string, unknown>
      }
    }
    defineInjections(ServiceBuilder, {
      key: 'key',
      registry: 'registry',
      event: 'event',
      parameters: 'parameters',
      locate: { repository: 'repository', cache: { key: 'cache', optional: true } },
    })
    r.add({ key: 'service/{id}', scope: Scope.Event, builder: ServiceBuilder })

    const e = event('e1')
    const built = await r.locate<Record<string, unknown>>({ key: 'service/{id}', parameters: { id: '7' }, event: e })
    expect(built).toEqual({
      key: 'service/{id}',
      registry: r,
      event: e,
      parameters: { id: '7' },
      repository: 'repository',
      cache: undefined,
    })
  })

  it('detects cycles from defined injections when a builder is added', () => {
    const r = new DefaultRegistry()
    class A {
      b = $required<unknown>()
      async build(): Promise<string> {
        return 'a'
      }
    }
    class B {
      a = $required<unknown>()
      async build(): Promise<string> {
        return 'b'
      }
    }
    defineInjections(A, { locate: { b: 'b' } })
    defineInjections(B, { locate: { a: 'a' } })
    r.add({ key: 'a', scope: Scope.Application, builder: A })
    expect(() => r.add({ key: 'b', scope: Scope.Application, builder: B })).toThrow(
      'Circular dependency detected: b -> a -> b',
    )
  })

  it('keeps the fields of a subclass out of its parent class', async () => {
    const r = new DefaultRegistry()
    r.add('one', Scope.Application, async () => 1)
    r.add('two', Scope.Application, async () => 2)

    class Parent {
      @locate('one') one = $required<number>()
    }
    class Child extends Parent {
      @locate('two') two = $required<number>()
    }
    class FunctionChild extends Parent {
      three = $required<number>()
    }
    defineInjections(FunctionChild, { locate: { three: 'two' } })

    r.add({ key: 'parent', scope: Scope.Prototype, component: Parent })
    r.add({ key: 'child', scope: Scope.Prototype, component: Child })
    r.add({ key: 'function-child', scope: Scope.Prototype, component: FunctionChild })

    expect({ ...(await r.locate<Parent>('parent')) }).toEqual({ one: 1 })
    expect({ ...(await r.locate<Child>('child')) }).toEqual({ one: 1, two: 2 })
    expect({ ...(await r.locate<FunctionChild>('function-child')) }).toEqual({ one: 1, three: 2 })
  })

  it('rejects an invalid key', () => {
    class Builder {}
    expect(() => defineInjections(Builder, { locate: { field: '1bad' } })).toThrow(
      "Invalid key for field 'field': '1bad'",
    )
  })
})

describe('DefaultRegistry creation watchdog', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('has a default timeout of 20 seconds and rejects an invalid timeout', () => {
    expect(DEFAULT_CREATION_TIMEOUT_MS).toBe(20_000)
    expect(() => new DefaultRegistry({ creationTimeoutMs: -1 })).toThrow("Invalid creation timeout: '-1'")
  })

  it('rejects all waiting callers when a creation hangs, and tries again on the next locate', async () => {
    vi.useFakeTimers()
    const r = new DefaultRegistry({ creationTimeoutMs: 1_000 })
    let attempt = 0
    let release: (value: string) => void = () => {}
    r.add('connection', Scope.Application, async () => {
      attempt++
      if (attempt === 1) {
        return await new Promise<string>((resolve) => {
          release = resolve
        })
      }
      return 'connected'
    })

    const first = r.locate('connection')
    const second = r.locate('connection')
    const results = Promise.allSettled([first, second])
    await vi.advanceTimersByTimeAsync(1_000)
    const [a, b] = await results
    expect(a.status).toBe('rejected')
    expect((a as PromiseRejectedResult).reason).toBeInstanceOf(CreationTimeoutError)
    expect((a as PromiseRejectedResult).reason.message).toBe(
      "Creation of component 'connection' did not finish in 1000 ms",
    )
    expect(b.status).toBe('rejected')

    expect(await r.locate('connection')).toBe('connected')
    expect(attempt).toBe(2)

    // The hung creation finishes late: it does not replace the instance
    release('late')
    await vi.advanceTimersByTimeAsync(0)
    expect(await r.locate('connection')).toBe('connected')
  })

  it('destroys the lifecycle of an instance that is created after the timeout', async () => {
    vi.useFakeTimers()
    const r = new DefaultRegistry({ creationTimeoutMs: 100 })
    const destroyed: string[] = []
    let finishInit: () => void = () => {}
    class SlowLifecycle implements LifecycleManager<string> {
      readonly instance: string
      constructor(instance: string) {
        this.instance = instance
      }
      async init(): Promise<void> {
        await new Promise<void>((resolve) => {
          finishInit = resolve
        })
      }
      async destroy(): Promise<void> {
        destroyed.push(this.instance)
      }
    }
    r.add({ key: 'slow', scope: Scope.Application, factory: async () => 'slow', lifecycle: SlowLifecycle })

    const located = r.locate('slow').catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(100)
    expect(await located).toBeInstanceOf(CreationTimeoutError)

    finishInit()
    await vi.advanceTimersByTimeAsync(0)
    expect(destroyed).toEqual(['slow'])
  })

  it('does not time out with creationTimeoutMs 0', async () => {
    vi.useFakeTimers()
    const r = new DefaultRegistry({ creationTimeoutMs: 0 })
    r.add('slow', Scope.Application, async () => {
      await new Promise((resolve) => setTimeout(resolve, 60_000))
      return 'done'
    })
    const located = r.locate('slow')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await located).toBe('done')
  })
})
