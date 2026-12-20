import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineProject } from 'vitest/config'
import { sourceConditions, tc39Decorators } from '../../../vitest.decorators.ts'

// The Phase 1 application as a Worker, in workerd with the bindings of wrangler.jsonc
export default defineProject({
  plugins: [tc39Decorators(), cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
  ...sourceConditions,
  test: { name: 'workers', include: ['*_test.ts'] },
})
