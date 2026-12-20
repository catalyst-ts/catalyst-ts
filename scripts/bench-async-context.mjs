// The cost of the event scope on this runtime. `npm run bench` builds and runs it with Node.js; after a build, run it
// with another runtime too:
//
//   bun scripts/bench-async-context.mjs
//
// Each case runs in a new process of the same runtime, because on Node.js 22 the first use of AsyncLocalStorage
// changes the cost of every promise in the process. The result is a Markdown table row; docs/RUNTIMES.md has the
// results.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ITERATIONS = 20_000
const RUNS = 7

/** A handler with `awaits` steps of async work, and 3 log writes that read the attributes of the event. */
function handlerOf(awaits, withActiveAttributes) {
  return async () => {
    let sum = 0
    for (let i = 0; i < awaits; i++) {
      sum += await Promise.resolve(i)
      if (i % Math.ceil(awaits / 3) === 0) {
        sum += Object.keys(withActiveAttributes()?.attributes ?? {}).length
      }
    }
    return sum
  }
}

async function measure(fn) {
  for (let i = 0; i < ITERATIONS / 4; i++) await fn()
  const times = []
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now()
    for (let i = 0; i < ITERATIONS; i++) await fn()
    times.push(((performance.now() - start) * 1e6) / ITERATIONS)
  }
  times.sort((a, b) => a - b)
  return times[Math.floor(RUNS / 2)] // the median, in nanoseconds for each event
}

async function runCase(name) {
  const { runInEventScope } = await import('@catalyst-ts/async-context')
  const { TraceContextAPI, parseTraceparent } = await import('@catalyst-ts/trace-context')
  const { withActiveAttributes } = await import('@catalyst-ts/logger-api')
  const caller = parseTraceparent('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01')
  const [kind, size] = name.split(':')
  const handler = handlerOf(Number(size), withActiveAttributes)
  if (kind === 'plain') {
    return await measure(handler)
  }
  if (kind === 'scope') {
    // What httpHandler and processBatch do for each event
    let id = 0
    return await measure(() =>
      runInEventScope({ eventId: `e-${id++}`, trigger: 'http', correlationId: 'c-1' }, () =>
        TraceContextAPI.with(caller, handler),
      ),
    )
  }
  if (kind === 'http') {
    // A whole request through httpHandler: the request model, the event scope, a filter and a JSON response
    const { DefaultFilterChainBuilder } = await import('@catalyst-ts/filters')
    const { HttpApiResponse } = await import('@catalyst-ts/http-api')
    const { ErrorFilter, httpHandler } = await import('@catalyst-ts/http-controller')
    const chain = new DefaultFilterChainBuilder()
      .addFilter(new ErrorFilter())
      .setTarget(async () => HttpApiResponse.of({ statusCode: 200, headers: {}, body: { sum: await handler() } }))
      .build()
    const http = httpHandler({ chain })
    const raw = {
      method: 'GET',
      url: 'https://api.example.com/orders/o-1',
      headers: { 'x-request-id': ['r-1'], traceparent: ['00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'] },
    }
    return await measure(() => http(raw, undefined))
  }
  throw new Error(`Unknown case '${name}'`)
}

const [, , child] = process.argv
if (child !== undefined) {
  process.stdout.write(String(await runCase(child)))
} else {
  const runtime = 'bun' in process.versions ? `Bun ${process.versions.bun}` : `Node.js ${process.versions.node}`
  const script = fileURLToPath(import.meta.url)
  const run = (name) => Number(execFileSync(process.execPath, [script, name], { encoding: 'utf8' }))
  const us = (ns) => (ns / 1000).toFixed(2)
  const cells = []
  for (const size of [5, 50]) {
    const plain = run(`plain:${size}`)
    const scope = run(`scope:${size}`)
    cells.push(us(plain), us(scope), `+${us(scope - plain)} (${Math.round(((scope - plain) / plain) * 100)}%)`)
  }
  cells.push(us(run('http:5')))
  console.log(`| ${runtime} | ${cells.join(' | ')} |`)
}
