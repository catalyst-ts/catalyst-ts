import { describe, expect, it } from 'vitest'
import { createApp } from './app.ts'

const handler = createApp({ runtime: 'test' })

async function call(method: string, path: string, body?: string, contentType?: string) {
  const response = await handler(
    {
      method,
      url: `https://hello.example.com${path}`,
      headers: contentType === undefined ? {} : { 'content-type': [contentType] },
      ...(body === undefined ? {} : { body }),
    },
    undefined,
  )
  return { status: response.statusCode, body: JSON.parse(String(response.rawBody)) as Record<string, unknown> }
}

describe('hello', () => {
  it('answers the health check and says hello', async () => {
    expect(await call('GET', '/health')).toEqual({ status: 200, body: { status: 'ok', runtime: 'test' } })
    expect(await call('GET', '/hello/ann')).toEqual({ status: 200, body: { hello: 'ann', runtime: 'test' } })
  })

  it('echoes a JSON body, and gives 400, 404 and 415 as problem details', async () => {
    expect(await call('POST', '/echo', '{"a":1}', 'application/json')).toEqual({
      status: 200,
      body: { echo: { a: 1 } },
    })
    expect((await call('POST', '/echo', '{"a":', 'application/json')).status).toBe(400)
    expect((await call('POST', '/echo', 'a,b', 'text/csv')).status).toBe(415)
    expect(await call('GET', '/nothing')).toMatchObject({ status: 404, body: { status: 404 } })
    expect((await call('GET', `/hello/${'a'.repeat(65)}`)).status).toBe(400)
  })
})
