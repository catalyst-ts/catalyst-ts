import * as v from 'valibot'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

import { issuePointer, SchemaValidationError, type StandardSchemaV1, validate } from './schema.ts'

const valibotOrder = v.object({
  item: v.string(),
  quantity: v.pipe(v.number(), v.minValue(1)),
  note: v.optional(v.string(), 'none'),
})

const zodOrder = z.object({
  item: z.string(),
  quantity: z.number().min(1),
  note: z.string().default('none'),
})

describe('validate', () => {
  for (const [name, schema] of [
    ['valibot', valibotOrder],
    ['zod', zodOrder],
  ] as const) {
    describe(name, () => {
      it('returns the output of the schema', async () => {
        const order = await validate(schema, { item: 'book', quantity: 2 })
        expectTypeOf(order).toEqualTypeOf<{ item: string; quantity: number; note: string }>()
        expect(order).toEqual({ item: 'book', quantity: 2, note: 'none' })
      })

      it('throws SchemaValidationError with the issues and their paths', async () => {
        const error = await validate(schema, { item: 'book', quantity: 0 }).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(SchemaValidationError)
        const issues = (error as SchemaValidationError).issues
        expect(issues).toHaveLength(1)
        expect(issuePointer(issues[0] as never)).toBe('#/quantity')
        expect((error as Error).message).toMatch(/^Invalid value: quantity: /)
      })
    })
  }

  it('takes a hand-written schema, sync or async', async () => {
    const even: StandardSchemaV1<number> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: async (value) =>
          typeof value === 'number' && value % 2 === 0 ? { value } : { issues: [{ message: 'not even' }] },
      },
    }
    expect(await validate(even, 4)).toBe(4)
    await expect(validate(even, 3)).rejects.toThrow('Invalid value: not even')
  })

  it('is an Error for message results: no retry', () => {
    const error = new SchemaValidationError([{ message: 'a' }, { message: 'b', path: ['x'] }])
    expect(error.exceptionType).toBe('Error')
    expect(error.code).toBe('SchemaValidation')
    expect(error.message).toBe('Invalid value: 2 issues: a; x: b')
  })
})

describe('issuePointer', () => {
  it('makes a JSON Pointer fragment', () => {
    expect(issuePointer({ message: 'm' })).toBe('#')
    expect(issuePointer({ message: 'm', path: ['items', 0, { key: 'quantity' }] })).toBe('#/items/0/quantity')
    expect(issuePointer({ message: 'm', path: ['a/b', 'c~d'] })).toBe('#/a~1b/c~0d')
  })
})
