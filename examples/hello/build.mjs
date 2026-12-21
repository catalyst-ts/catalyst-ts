// Bundles the Node.js and the Lambda entry points with esbuild. Wrangler bundles the Worker itself.
import { build } from 'esbuild'

const common = { bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true, logLevel: 'info' }

await build({ ...common, entryPoints: ['node.ts'], outfile: 'dist/node/index.mjs' })
await build({ ...common, entryPoints: ['lambda.ts'], outfile: 'dist/lambda/index.mjs' })
