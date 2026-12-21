import { describe, expect, it } from 'vitest'
import { compileUriTemplate } from './uri_template.ts'

describe('compileUriTemplate', () => {
  it('matches a simple expansion within one segment', () => {
    const person = compileUriTemplate('people://{id}/profile')
    expect(person('people://jdoe/profile')).toEqual({ id: 'jdoe' })
    expect(person('people://j%20doe/profile')).toEqual({ id: 'j doe' })
    expect(person('people://a%2Fb/profile')).toEqual({ id: 'a/b' })
    expect(person('people://a/b/profile')).toBeUndefined()
    expect(person('people://jdoe/profile/extra')).toBeUndefined()
    expect(person('people:///profile')).toBeUndefined()
  })

  it('matches a reserved expansion across segments', () => {
    const file = compileUriTemplate('docs://{+path}')
    expect(file('docs://guides/mcp.md')).toEqual({ path: 'guides/mcp.md' })
    // Reserved expansion keeps encoded reserved characters
    expect(file('docs://a%2Fb%20c')).toEqual({ path: 'a%2Fb c' })
  })

  it('matches several expressions with separators between them', () => {
    const match = compileUriTemplate('repo://{owner}/{name}/tree/{+path}')
    expect(match('repo://acme/app/tree/src/main.ts')).toEqual({ owner: 'acme', name: 'app', path: 'src/main.ts' })
    expect(compileUriTemplate('search://{index}?q={query}')('search://people?q=smith')).toEqual({
      index: 'people',
      query: 'smith',
    })
  })

  it('escapes the literal text', () => {
    const match = compileUriTemplate('file://a.b/{id}')
    expect(match('file://a.b/1')).toEqual({ id: '1' })
    expect(match('file://aXb/1')).toBeUndefined()
  })

  it('returns undefined for malformed percent encoding', () => {
    expect(compileUriTemplate('people://{id}')('people://%E0%A4%A')).toBeUndefined()
  })

  it('stores a variable named __proto__ as data', () => {
    const values = compileUriTemplate('x://{__proto__}')('x://value')
    expect(values).toBeDefined()
    expect(Object.hasOwn(values as object, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(values)).toBe(Object.prototype)
  })

  it('rejects templates that are not supported', () => {
    expect(() => compileUriTemplate('people://{?query}')).toThrow('is not supported')
    expect(() => compileUriTemplate('people://{a,b}')).toThrow('is not supported')
    expect(() => compileUriTemplate('people://all')).toThrow('has no variables')
    expect(() => compileUriTemplate('people://{id')).toThrow("unmatched '{' or '}'")
    expect(() => compileUriTemplate('people://id}/{x}')).toThrow("unmatched '{' or '}'")
    expect(() => compileUriTemplate('x://{a}/{a}')).toThrow("duplicate variable 'a'")
    expect(() => compileUriTemplate('x://{+a}/{+b}')).toThrow('only one reserved expansion')
    expect(() => compileUriTemplate('x://{a}{b}')).toThrow("put a '/', '?' or '#' between two expressions")
    expect(() => compileUriTemplate('x://{a}-{b}')).toThrow("put a '/', '?' or '#' between two expressions")
    expect(() => compileUriTemplate('x://{+a}.{b}')).toThrow("put a '/', '?' or '#' between two expressions")
  })

  it('matches long uris in linear time', () => {
    const match = compileUriTemplate('x://{+path}/{name}/end')
    const uri = `x://${'a/'.repeat(25_000)}!`
    // A guard against catastrophic backtracking: linear matching takes about 1 ms, quadratic matching takes seconds.
    // The limit is far above linear, so a slow machine does not fail the test.
    const start = performance.now()
    expect(match(uri)).toBeUndefined()
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
