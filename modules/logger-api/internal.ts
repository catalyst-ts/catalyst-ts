/**
 * Diagnostic levels in order. A message is written when its level is at or above the configured level.
 * `OFF` is above every level, so it turns diagnostics off.
 */
const LEVELS = { TRACE: 0, DEBUG: 1, INFO: 2, WARN: 3, ERROR: 4, FATAL: 5, OFF: 6 } as const

type Level = keyof typeof LEVELS

const DEFAULT_LEVEL: Level = 'WARN'

/**
 * Converts a level name to its number. Names are case-insensitive. A missing or unknown name gives the
 * default level (WARN), so a typo does not hide warnings.
 */
export function _parseLevel(value: string | undefined): number {
  const name = value?.trim().toUpperCase()
  return name !== undefined && Object.hasOwn(LEVELS, name) ? LEVELS[name as Level] : LEVELS[DEFAULT_LEVEL]
}

/**
 * Reads the diagnostic log level from CATALYST_LOGGER_LOG_LEVEL. A runtime without `process` (a browser, or a
 * Cloudflare Worker without Node.js compatibility) gives the default level. A library must not fail at import time
 * when the runtime does not allow env access (for example Deno without --allow-env), so fall back to the default
 * level in that case too.
 */
function _readLevel(): number {
  try {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    return _parseLevel(env?.CATALYST_LOGGER_LOG_LEVEL)
  } catch {
    return LEVELS[DEFAULT_LEVEL]
  }
}

const _LEVEL = _readLevel()

function _entry(level: string, message: unknown, details?: Record<string, unknown>): Record<string, unknown> {
  return {
    timestamp: new Date().toISOString(),
    scope: '@catalyst-ts/logger-api',
    level,
    message,
    details,
  }
}

function _write(level: Exclude<Level, 'OFF'>, message: string, details?: Record<string, unknown>): void {
  if (LEVELS[level] < _LEVEL) {
    return
  }
  // The console is on every runtime; console.error goes to stderr on Node.js, Bun and Deno
  const line = JSON.stringify(_entry(level, message, details))
  if (LEVELS[level] >= LEVELS.ERROR) {
    console.error(line)
  } else {
    console.log(line)
  }
}

const trace = (message: string, details?: Record<string, unknown>): void => _write('TRACE', message, details)
const debug = (message: string, details?: Record<string, unknown>): void => _write('DEBUG', message, details)
const info = (message: string, details?: Record<string, unknown>): void => _write('INFO', message, details)
const warn = (message: string, details?: Record<string, unknown>): void => _write('WARN', message, details)
const error = (message: string, details?: Record<string, unknown>): void => _write('ERROR', message, details)
const fatal = (message: string, details?: Record<string, unknown>): void => _write('FATAL', message, details)

/**
 * Only use these internal diagnostic logging functions in this library code.
 */
export const _diag = {
  trace,
  debug,
  info,
  warn,
  error,
  fatal,
}

/**
 * Warns once when the runtime has no async context (neither `AsyncContext` nor `AsyncLocalStorage`). Then the event
 * scope is lost without an error: log records have no event attributes, and Event-scoped components are not destroyed
 * at the end of an event. The library logger calls it when it is imported.
 *
 * @param supported - `asyncContextSupported` of `@catalyst-ts/async-context`
 */
export function _warnWithoutAsyncContext(supported: boolean): void {
  if (!supported) {
    _diag.warn(
      'This runtime has no async context (AsyncContext or AsyncLocalStorage): the event scope, the log attributes ' +
        'and Event-scoped components do not work. On Cloudflare Workers, set the nodejs_compat compatibility flag.',
    )
  }
}
