/** The Cloudflare Workers entry point: `npx wrangler deploy` (see `wrangler.jsonc`). */
import { registerConsoleLogger } from '@catalyst-ts/logger'
import { createWorkerFetchHandler } from '@catalyst-ts/runtime-cloudflare'
import { createApp } from './app.ts'

// Workers Logs indexes the fields of a logged object
registerConsoleLogger({ format: 'object', resource: { 'service.name': 'hello' } })

export default {
  fetch: createWorkerFetchHandler(createApp({ runtime: 'workers' })),
} satisfies ExportedHandler
