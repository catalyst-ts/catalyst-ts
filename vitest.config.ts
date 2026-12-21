import { defineConfig } from 'vitest/config'
import { sourceConditions, tc39Decorators } from './vitest.decorators.ts'

export default defineConfig({
  plugins: [tc39Decorators()],
  ...sourceConditions,
  test: {
    projects: [
      // The unit tests and the Node.js e2e tests
      { extends: true, test: { name: 'node', include: ['modules/*/*_test.ts', 'examples/*/*_test.ts'] } },
      // The Workers e2e test, in workerd
      'modules/e2e/worker/vitest.config.ts',
    ],
    // npm run test:coverage. A report only: there is no minimum.
    coverage: {
      provider: 'v8',
      include: ['modules/*/*.ts'],
      exclude: ['modules/*/*_test.ts', 'modules/e2e/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
})
