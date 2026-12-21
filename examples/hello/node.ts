/** The Node.js entry point: `npm run build`, then `node dist/node/index.mjs`. */
import { registerConsoleLogger } from '@catalyst-ts/logger'
import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { serve } from '@catalyst-ts/runtime-node'
import { createApp } from './app.ts'

registerConsoleLogger({ level: process.env.LOG_LEVEL, resource: { 'service.name': 'hello' } })

// On SIGTERM or SIGINT the server waits for the open requests, then stops
const server = serve(createApp({ runtime: 'node' }), { port: Number(process.env.PORT ?? 3000) })
const { url } = await server.ready
getLibraryLogger('hello').info('Listening', { url })
