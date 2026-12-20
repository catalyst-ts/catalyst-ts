# End-to-end tests

Tests only, not a package. They run the modules together, as an application uses them. They are the exit criteria of
the phases in the [roadmap](../../docs/ROADMAP.md).

## Phase 0

`phase0_test.ts`: an HTTP controller and message receivers against `InMemoryChannel` and a plain
`Request → Response` function.

## Phase 1

The same application runs unchanged on AWS Lambda and on Cloudflare Workers.

- `phase1_app.ts` is the application: an HTTP controller, a command receiver and an event receiver. It imports no
  runtime package and no platform API, and gets its ports (an order store and a command sender) as arguments.
- `phase1_lambda_test.ts` runs it through the `runtime-lambda` handlers in Node.js: API Gateway (REST API v1 and HTTP
  API v2), ALB, SQS and EventBridge events.
- `worker/` runs it as a Worker in workerd, with `@cloudflare/vitest-plugin`: `worker.ts` is the entry file that
  makes the ports from the bindings (a KV namespace and queues of Miniflare), and `worker_test.ts` sends requests and
  messages through real queues. `wrangler.jsonc` has the bindings. The Worker is never deployed.

`npm test` runs both: the Worker test is the `workers` project of `vitest.config.ts`. `npm run typecheck` compiles the
Worker and the application with the types of the Workers runtime (`worker/tsconfig.json`), and `worker.ts` checks
that the handlers fit `ExportedHandler<Env>`.
