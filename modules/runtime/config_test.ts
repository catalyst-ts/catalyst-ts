import { describe, expect, it } from 'vitest'

import { defineConfig } from './config.ts'
import type { Environment } from './environment.ts'
import { createFakeEnvironment, fakeConfig, loadConfig } from './testing.ts'

const load = (env: Environment) => ({ tableName: env.string('TABLE_NAME'), pageSize: env.int('PAGE_SIZE', 50) })

describe('defineConfig', () => {
  it('loads once, on the first read, and freezes the value', () => {
    let loads = 0
    const config = defineConfig(
      (env) => {
        loads++
        return load(env)
      },
      { environment: () => createFakeEnvironment({ TABLE_NAME: 'orders' }) },
    )
    expect(loads).toBe(0)
    expect(config()).toEqual({ tableName: 'orders', pageSize: 50 })
    expect(config()).toBe(config())
    expect(loads).toBe(1)
    expect(Object.isFrozen(config())).toBe(true)
  })

  it('does not keep a load error', () => {
    let values: Record<string, string> = {}
    const config = defineConfig(load, { environment: () => createFakeEnvironment(values) })
    expect(() => config()).toThrow("Missing environment variable 'TABLE_NAME'")
    values = { TABLE_NAME: 'orders' }
    expect(config().tableName).toBe('orders')
  })

  it('takes a fake value in tests, and loads again after reset', () => {
    const config = defineConfig(load, { environment: () => createFakeEnvironment({ TABLE_NAME: 'real' }) })
    expect(config().tableName).toBe('real')

    const restore = fakeConfig(config, { tableName: 'fake', pageSize: 1 })
    expect(config()).toEqual({ tableName: 'fake', pageSize: 1 })
    restore()
    expect(config().tableName).toBe('real')
  })
})

describe('loadConfig', () => {
  it('loads from the given values only', () => {
    expect(loadConfig(load, { TABLE_NAME: 't', PAGE_SIZE: '5' })).toEqual({ tableName: 't', pageSize: 5 })
    expect(() => loadConfig(load)).toThrow("Missing environment variable 'TABLE_NAME'")
  })
})
