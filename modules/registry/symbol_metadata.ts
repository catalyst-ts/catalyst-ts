/**
 * Polyfill for TC39 decorator metadata (`Symbol.metadata`). V8, and so Node.js, does not have it yet. TypeScript only
 * attaches decorator metadata when `Symbol.metadata` exists. `Symbol.for` keeps every copy of this polyfill, and the
 * fallback that esbuild uses, on the same symbol.
 *
 * @module
 */
if (typeof Symbol.metadata !== 'symbol') {
  Object.defineProperty(Symbol, 'metadata', { value: Symbol.for('Symbol.metadata'), configurable: true })
}
