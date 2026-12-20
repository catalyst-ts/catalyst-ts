import { defineConfig } from 'vitest/config'
import { sourceConditions, tc39Decorators } from './vitest.decorators.ts'

// The unit tests and the Node.js e2e tests, run by Bun (npm run test:bun). The Workers project needs workerd, so it
// is not here.
export default defineConfig({
  plugins: [tc39Decorators()],
  ...sourceConditions,
  test: { name: 'bun', include: ['modules/*/*_test.ts'] },
})
