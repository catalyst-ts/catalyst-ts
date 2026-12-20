import { transform } from 'esbuild'
import type { Plugin } from 'vitest/config'

/**
 * Vite 8 transforms TypeScript with Oxc, which only supports legacy (experimentalDecorators) decorators.
 * catalyst uses standard TC39 decorators, so lower files that use them with esbuild first.
 */
export function tc39Decorators(): Plugin {
  const decorator = /^\s*@[A-Za-z_$][\w$.]*\s*(\(|$)/m
  return {
    name: 'catalyst:tc39-decorators',
    enforce: 'pre',
    async transform(code, id) {
      if (!id.endsWith('.ts') || id.includes('/node_modules/') || !decorator.test(code)) {
        return null
      }
      const result = await transform(code, {
        loader: 'ts',
        format: 'esm',
        target: 'es2023',
        sourcemap: true,
        sourcefile: id,
      })
      return { code: result.code, map: result.map }
    },
  }
}

/** Resolve @catalyst-ts/* workspace packages to their TypeScript source, so tests do not need a build first. */
export const sourceConditions = {
  resolve: { conditions: ['catalyst-source'] },
  ssr: { resolve: { conditions: ['catalyst-source'] } },
}
