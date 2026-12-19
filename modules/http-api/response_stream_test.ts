import { describe, expect, it } from 'vitest'
import { HttpResponseHeaders } from './http_headers.ts'
import { MediaType } from './http_media_types.ts'
import { parseAccept } from './request_accept.ts'
import { HttpApiResponse, isResponseStream, NotAcceptableError, readResponseBody } from './response.ts'

const encoder = new TextEncoder()

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
}

const text = (bytes: unknown) => new TextDecoder().decode(bytes as Uint8Array)

describe('HttpApiResponse with a stream body', () => {
  it('sends the stream as it is, as binary data, without a Content-Length', () => {
    const stream = streamOf('a', 'b')
    const response = new HttpApiResponse({ response: { statusCode: 200, headers: {}, body: stream } })
    expect(response.rawBody).toBe(stream)
    expect(response.headers[HttpResponseHeaders.Content_Type]).toEqual([MediaType.Binary])
    expect(response.headers[HttpResponseHeaders.Content_Length]).toBeUndefined()
  })

  it('keeps the given content type, for example server-sent events', () => {
    const response = HttpApiResponse.of({
      statusCode: 200,
      headers: {},
      body: streamOf('data: 1\n\n'),
      contentType: { contentType: MediaType.EventStream, mediaType: MediaType.EventStream, parameters: {} },
      accept: parseAccept(['text/event-stream']),
    })
    expect(response.headers[HttpResponseHeaders.Content_Type]).toEqual([MediaType.EventStream])
  })

  it('does not negotiate a serializer for a stream, but checks that the client accepts its type', () => {
    const binary = HttpApiResponse.of({
      statusCode: 200,
      headers: {},
      body: streamOf('x'),
      accept: parseAccept(['*/*']),
    })
    expect(binary.contentType?.mediaType).toBe(MediaType.Binary)
    expect(() =>
      HttpApiResponse.of({
        statusCode: 200,
        headers: {},
        body: streamOf('x'),
        accept: parseAccept(['application/json']),
      }),
    ).toThrow(NotAcceptableError)
  })
})

describe('readResponseBody', () => {
  it('joins the chunks of a stream, and returns text and bytes as they are', async () => {
    expect(text(await readResponseBody(streamOf('he', 'llo')))).toBe('hello')
    expect(await readResponseBody('text')).toBe('text')
    const bytes = new Uint8Array([1, 2])
    expect(await readResponseBody(bytes)).toBe(bytes)
    expect(text(await readResponseBody(streamOf()))).toBe('')
  })

  it('cancels a stream that is larger than the limit', async () => {
    let canceled = false
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(4))
      },
      cancel() {
        canceled = true
      },
    })
    await expect(readResponseBody(stream, 10)).rejects.toThrow('The response body is larger than 10 bytes')
    expect(canceled).toBe(true)
  })
})

describe('isResponseStream', () => {
  it('knows a stream by its shape', () => {
    expect(isResponseStream(streamOf())).toBe(true)
    expect(isResponseStream({ getReader: () => undefined, cancel: () => undefined })).toBe(true)
    expect(isResponseStream('text')).toBe(false)
    expect(isResponseStream(new Uint8Array())).toBe(false)
    expect(isResponseStream(null)).toBe(false)
  })
})
