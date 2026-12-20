import { createFilterChain, type Filter } from '@catalyst-ts/filters'
import { createRegistry, Scope } from '@catalyst-ts/registry'
import { describe, expect, it, vi } from 'vitest'

import { aggregateHealth } from './aggregate.ts'
import { createConnectionTemplate } from './connection.ts'
import { type HealthCheckable, isCleanable, isHealthCheckable } from './health.ts'
import { createHealthCheckFilter } from './health_filter.ts'
import { createInMemoryCrudRepository, type InMemoryCrudRepository } from './testing.ts'

describe('createConnectionTemplate', () => {
  it('opens once, shares concurrent opens, and keeps no failed open', async () => {
    let attempt = 0
    const connect = vi.fn(async () => {
      attempt++
      if (attempt === 1) throw new Error('refused')
      return { id: attempt }
    })
    const db = createConnectionTemplate({ connect })

    await expect(db.execute(async (client) => client.id)).rejects.toThrow('refused')
    const ids = await Promise.all([db.execute(async (c) => c.id), db.execute(async (c) => c.id)])
    expect(ids).toEqual([2, 2])
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('opens a new connection after a connection error', async () => {
    let n = 0
    const disconnect = vi.fn(async () => {})
    const db = createConnectionTemplate({
      connect: async () => ({ id: ++n }),
      disconnect,
      isConnectionError: (error) => (error as Error).message === 'socket closed',
    })

    await expect(
      db.execute(async () => {
        throw new Error('socket closed')
      }),
    ).rejects.toThrow('socket closed')
    expect(disconnect).toHaveBeenCalledWith({ id: 1 })
    expect(await db.execute(async (c) => c.id)).toBe(2)

    // Other errors keep the connection
    await expect(
      db.execute(async () => {
        throw new Error('constraint')
      }),
    ).rejects.toThrow('constraint')
    expect(await db.execute(async (c) => c.id)).toBe(2)
  })

  it('reports health and cleans up', async () => {
    const disconnect = vi.fn(async () => {})
    const ok = createConnectionTemplate({ connect: async () => 'client', disconnect, uri: 'db://orders' })
    expect(await ok.healthCheck()).toEqual({ status: 'OK', uri: 'db://orders' })
    await ok.clean()
    expect(disconnect).toHaveBeenCalledTimes(1)
    await ok.clean()
    expect(disconnect).toHaveBeenCalledTimes(1)

    const replica = createConnectionTemplate({
      connect: async () => 'client',
      check: async () => ({ status: 'DEGRADED', writable: false, replica: true }),
    })
    expect(await replica.healthCheck()).toEqual({ status: 'DEGRADED', writable: false, replica: true })

    const down = createConnectionTemplate({
      connect: async () => {
        throw new TypeError('no route')
      },
      uri: 'db://x',
    })
    expect(await down.healthCheck()).toEqual({ status: 'ERROR', uri: 'db://x', message: 'TypeError: no route' })
    expect(isHealthCheckable(down) && isCleanable(down)).toBe(true)
    expect(isHealthCheckable({})).toBe(false)
  })
})

describe('aggregateHealth', () => {
  const healthy = (status: 'OK' | 'DEGRADED' | 'ERROR', writable?: boolean): HealthCheckable => ({
    healthCheck: async () => ({ status, writable }),
  })

  it('checks named components without a registry', async () => {
    const now = () => new Date('2026-12-20T00:00:00Z')
    const health = await aggregateHealth({ orders: healthy('OK'), cache: healthy('ERROR'), plain: {} }, { now })
    expect(health).toEqual({
      status: 'DEGRADED',
      checkedAt: '2026-12-20T00:00:00.000Z',
      dependencies: [
        { key: 'orders', status: 'OK' },
        { key: 'cache', status: 'ERROR' },
      ],
    })
  })

  it('aggregates the connections in the registry', async () => {
    const registry = createRegistry()
    registry.add({ key: 'connection/orders', scope: Scope.Application, factory: async () => healthy('OK', true) })
    registry.add({ key: 'connection/cache', scope: Scope.Application, factory: async () => healthy('OK') })
    registry.add({ key: 'connection/plain', scope: Scope.Application, factory: async () => ({}) })
    registry.add({ key: 'service/other', scope: Scope.Application, factory: async () => healthy('ERROR') })
    const now = () => new Date('2026-01-01T00:00:00Z')

    expect(await aggregateHealth(registry, { now })).toEqual({
      status: 'OK',
      writable: true,
      checkedAt: '2026-01-01T00:00:00.000Z',
      dependencies: [
        { key: 'connection/orders', status: 'OK', writable: true },
        { key: 'connection/cache', status: 'OK', writable: undefined },
      ],
    })
  })

  it('is DEGRADED when some dependencies fail, and ERROR when all fail', async () => {
    const registry = createRegistry()
    registry.add({ key: 'connection/a', scope: Scope.Application, factory: async () => healthy('OK', true) })
    registry.add({ key: 'connection/b', scope: Scope.Application, factory: async () => healthy('DEGRADED', false) })
    registry.add({
      key: 'connection/c',
      scope: Scope.Application,
      factory: async () => {
        throw new Error('no secret')
      },
    })

    const health = await aggregateHealth(registry)
    expect(health.status).toBe('DEGRADED')
    expect(health.writable).toBe(false)
    expect(health.dependencies.find((d) => d.key === 'connection/c')?.status).toBe('ERROR')

    expect((await aggregateHealth(registry, { keys: ['connection/b', 'connection/c'] })).status).toBe('ERROR')
  })

  it('skips Event-scoped connections without an event', async () => {
    const registry = createRegistry()
    registry.add({ key: 'connection/tenant', scope: Scope.Event, factory: async () => healthy('OK') })
    expect((await aggregateHealth(registry)).dependencies).toEqual([])
    expect((await aggregateHealth(registry, { event: { eventId: 'e1' } })).dependencies).toHaveLength(1)
  })
})

describe('createHealthCheckFilter', () => {
  it('is a filter of @catalyst-ts/filters', () => {
    // A type test: this package declares the shape itself, and this assignment checks that it still fits
    const filter: Filter<string, string, undefined> = createHealthCheckFilter<string, string, undefined>({
      check: async () => ({ status: 'OK', checkedAt: '', dependencies: [] }),
    })
    expect(typeof filter.around).toBe('function')
  })

  it('checks at most once per interval and never fails the event', async () => {
    let time = 0
    const results: string[] = []
    const check = vi.fn(async () => {
      if (check.mock.calls.length === 2) throw new Error('check broke')
      return { status: 'DEGRADED' as const, checkedAt: '', dependencies: [] }
    })
    const chain = createFilterChain<string, string, object>()
      .use<string, string>(
        createHealthCheckFilter<string, string, object>({
          check,
          intervalMs: 1000,
          now: () => time,
          afterCheck: async (health) => void results.push(health.status),
        }),
      )
      .to(async (event) => `handled ${event}`)

    expect(await chain.execute('a', {})).toBe('handled a')
    time = 999
    await chain.execute('b', {})
    expect(check).toHaveBeenCalledTimes(1)
    time = 1000
    expect(await chain.execute('c', {})).toBe('handled c')
    time = 2000
    await chain.execute('d', {})
    expect(check).toHaveBeenCalledTimes(3)
    expect(results).toEqual(['DEGRADED', 'DEGRADED'])
  })

  it('uses a shared state, and rejects a bad interval', async () => {
    let last = 5000
    const check = vi.fn(async () => ({ status: 'OK' as const, checkedAt: '', dependencies: [] }))
    const filter = createHealthCheckFilter<string, string, object>({
      check,
      now: () => 6000,
      state: {
        getLastCheckTime: async () => last,
        setLastCheckTime: async (t) => {
          last = t
        },
      },
    })
    expect(await filter.around('x', {}, async () => 'done')).toBe('done')
    expect(check).not.toHaveBeenCalled()
    expect(() => createHealthCheckFilter({ check, intervalMs: 0 })).toThrow("Invalid health check interval: '0'")
  })
})

describe('InMemoryCrudRepository', () => {
  interface Order {
    id: string
    customer: string
    total: number
  }
  const orders = (): InMemoryCrudRepository<Order, string> =>
    createInMemoryCrudRepository<Order, string>(
      (o) => o.id,
      [
        { id: 'o1', customer: 'ann', total: 30 },
        { id: 'o2', customer: 'bob', total: 10 },
        { id: 'o3', customer: 'anna', total: 20 },
      ],
    )

  it('implements the CRUD operations with copies', async () => {
    const repo = orders()
    const found = await repo.findById('o1')
    if (found === undefined) throw new Error('missing')
    found.total = 99
    expect((await repo.findById('o1'))?.total).toBe(30)

    await repo.save({ id: 'o4', customer: 'cy', total: 5 })
    expect(await repo.count()).toBe(4)
    expect(await repo.existsById('o4')).toBe(true)
    expect((await repo.findAllById(['o4', 'nope'])).map((o) => o.id)).toEqual(['o4'])
    await repo.deleteAllById(['o1', 'o2'])
    await repo.deleteById('o3')
    await repo.delete({ id: 'o4', customer: '', total: 0 })
    expect(await repo.findAll()).toEqual([])
    expect(await repo.saveAll([{ id: 'x', customer: 'x', total: 1 }])).toHaveLength(1)
    await repo.deleteAll([{ id: 'x', customer: 'x', total: 1 }])
    expect(await repo.count()).toBe(0)
  })

  it('filters, orders and pages', async () => {
    const repo = orders()
    const result = await repo.queryAll([{ field: 'customer', contains: 'an' }], [{ field: 'total', asc: false }], {
      top: 10,
      skip: 0,
    })
    expect(result.map((o) => o.id)).toEqual(['o1', 'o3'])
    expect((await repo.queryAll([], [{ field: 'total' }], { top: 1, skip: 1 })).map((o) => o.id)).toEqual(['o3'])
    expect((await repo.queryAll([{ field: 'total', eq: 10 }], [], { top: 5, skip: 0 })).map((o) => o.id)).toEqual([
      'o2',
    ])
  })
})
