# Runtimes

## Minimum requirements

| Runtime            | Minimum                                                    | Tested                                                                                                       | Notes                                                                                                                                                                                                                           |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js            | 22.18                                                      | CI: Node.js 22, 24 and 26. By hand: 22.18.0                                                                  | The `engines` field of each package. Node.js 24 or later is recommended for the cost of the async context (see below). Node.js 22 is supported until its end of life (April 2027).                                              |
| AWS Lambda         | The Node.js managed runtime, 22 or later                   | The Lambda handlers with Lambda events, in Node.js. Deployed by hand: `examples/hello`                       | `runtime-lambda`.                                                                                                                                                                                                               |
| Cloudflare Workers | The `nodejs_compat` flag (or only `nodejs_als`, see below) | CI: the e2e Worker in workerd (Miniflare), compatibility date 2026-12-01. Deployed by hand: `examples/hello` | `nodejs_compat` is on by default from compatibility date 2026-08-04. `runtime-cloudflare` needs it.                                                                                                                             |
| Bun                | 1.3.11                                                     | CI: Bun 1.3.11 and the latest Bun, all the Node.js tests                                                     | `runtime-node` runs on Bun's `node:http`. Two differences: Bun's HTTP parser closes a request with an invalid `Host` with no answer (Node.js answers 400), and Bun's `fetch` client can wait on a closed keep-alive connection. |
| Deno               | Not supported                                              | No                                                                                                           | It can work through the Node.js compatibility of Deno, but nothing tests it.                                                                                                                                                    |

The async context (`@catalyst-ts/async-context`) needs `AsyncLocalStorage`, or the TC39 `AsyncContext` when a runtime
has it. It finds `AsyncLocalStorage` with `process.getBuiltinModule('node:async_hooks')`, so it needs no import and no
flag on Node.js and Bun. On Workers, `nodejs_compat` or `nodejs_als` gives it. Without it, the packages still run, but
the event scope, the incoming trace context and `addAuditDetail()` have no effect, and `asyncContextSupported` is
false.

### Bun and `node:http`

`runtime-node` runs on Bun's `node:http`, and all its tests pass on Bun. Bun differs from Node.js in some places, and
the server handles them:

- Bun has no `request.headersDistinct`: the server reads `rawHeaders`.
- Bun keeps a connection open in spite of a `Connection: close` header. After a 413, the server closes the connection
  itself, so the rest of the body is not read as the next request. A handler that sets `Connection: close` does not
  close the connection on Bun.
- On Bun, `closeAllConnections()` does not close a connection with an open request: at the shutdown timeout, the
  server destroys the open connections itself.
- Bun's HTTP parser can close a request with an invalid `Host` with no answer. Node.js answers 400.
- Bun's `fetch` client can wait on a keep-alive connection to a server that has closed. This is in the client, not in
  the server: a new connection is refused, as on Node.js.

The development of this repository needs Node.js 22.19 or later, for Miniflare.

## Deployments

[`examples/hello`](../examples/hello) was deployed by hand to the three runtimes in December 2026: on Node.js (the
esbuild bundle), on AWS Lambda (`nodejs24.x`, arm64, a Function URL, the JSON log format) and on Cloudflare Workers
(Wrangler 4, compatibility date 2026-12-01). What we learned:

- **One bundle.** The Node.js and the Lambda bundles are one file of about 100 KB each. The Worker upload is 103 KiB
  (26 KiB gzip), and the Worker starts in 6 ms.
- **Lambda Function URLs need two permissions.** Since October 2025, a public Function URL (auth type `NONE`) needs
  `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction`, or it answers 403. The second one needs the condition
  `--invoked-via-function-url`, which an older AWS CLI does not know: update the CLI. Without the condition, any AWS
  account can call the function directly.
- **Lambda logs.** With the JSON log format, Lambda keeps a logged object as JSON in `message` and adds `timestamp`,
  `level` and `requestId`. The `object` format of `@catalyst-ts/logger` is for this (with `omitTimeAndLevel` when you
  do not want the time and the level twice). `catalyst.event.id` is
  `requestContext.requestId`, which is the Lambda request id for a Function URL.
- **Workers logs.** Workers Logs indexes the fields of a logged object and makes nested objects from names with dots
  (`catalyst.event.id` becomes `catalyst` → `event` → `id`). `catalyst.event.id` is the Cloudflare Ray ID. The trace of
  Cloudflare (`$metadata.traceId`) is not visible to the Worker, so a record has a `traceId` only from a `traceparent`
  header or from `otel`.
- **Wrangler.** With a login that has more than one account, `wrangler deploy` asks for the account: set
  `CLOUDFLARE_ACCOUNT_ID` (or `account_id` in `wrangler.jsonc`) for a deploy without a question, for example in CI.
  Wrangler 4.176 shows that `cf` is now the recommended CLI of Cloudflare; Wrangler still works, and the example uses
  it until we decide.

## The cost of the async context

`createHttpHandler`, `processBatch` and the scheduled handlers run each event in an event scope, with the trace context of
the caller. This has a fixed cost for each event, and on Node.js 22 a cost for each `await` in the event.

`scripts/bench-async-context.mjs` measures it: a handler with 5 or 50 `await` steps and 3 log writes that read the
event attributes, without a scope (plain) and in the scope that `createHttpHandler` makes. The last column is a whole request
through `createHttpHandler` (the request model, the scope, the filter from `createErrorFilter` and a JSON response). The times are microseconds
for each event, the median of 7 runs, on an Apple M4 Pro. Compare the rows with each other: the absolute times change
with the machine.

| Runtime                                               | 5 awaits: plain | in scope | added        | 50 awaits: plain | in scope | added        | Request through `createHttpHandler` |
| ----------------------------------------------------- | --------------- | -------- | ------------ | ---------------- | -------- | ------------ | ----------------------------------- |
| Node.js 22.18.0                                       | 0.23            | 1.08     | +0.86 (378%) | 1.63             | 6.11     | +4.48 (275%) | 3.46                                |
| Node.js 22.24.0                                       | 0.22            | 1.09     | +0.87 (387%) | 1.57             | 6.13     | +4.57 (292%) | 3.45                                |
| Node.js 22.24.0, `--experimental-async-context-frame` | 0.23            | 0.81     | +0.58 (247%) | 1.59             | 2.08     | +0.49 (31%)  | 2.38                                |
| Node.js 24.24.0                                       | 0.22            | 0.73     | +0.51 (228%) | 1.54             | 2.13     | +0.58 (38%)  | 2.15                                |
| Node.js 26.15.1                                       | 0.22            | 0.68     | +0.46 (214%) | 1.38             | 1.80     | +0.42 (30%)  | 1.96                                |
| Bun 1.3.11                                            | 0.17            | 0.50     | +0.32 (184%) | 1.06             | 1.60     | +0.54 (50%)  | 2.17                                |

What the numbers say:

- **The fixed cost is under 1 µs for each event** on every runtime. The percentages are large only because the plain
  handler does almost nothing. A Lambda invocation, a database query or a call to another service takes milliseconds:
  1 µs is 0.1% of 1 ms.
- **On Node.js 22, each `await` in the event costs about 0.08 µs more** ((4.48 − 0.86) / 45 more awaits). Node.js 22
  keeps the context with promise hooks, which run for each promise. A handler with 1,000 awaits pays about 80 µs. On
  Node.js 24 and later (`AsyncContextFrame`) and on Bun, this cost is near zero.
- **On Node.js 22, `--experimental-async-context-frame`** turns on the implementation of Node.js 24, and the cost is
  then the same as on Node.js 24. All the tests pass with it. It is experimental on Node.js 22, so use it only when you
  cannot move to Node.js 24.
- **A whole request through `createHttpHandler`** costs 2 to 3.5 µs of CPU, without the network. Node.js 26 is the fastest,
  then Node.js 24 and Bun (about the same), then Node.js 22.

Run it again after a change that touches the hot path:

```sh
npm run bench                         # builds, then runs it with Node.js
bun scripts/bench-async-context.mjs   # after a build
```
