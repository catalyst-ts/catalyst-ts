import process from 'node:process'

/**
 * Reads the diagnostic log level. A library must not fail at import time when the
 * runtime does not allow env access (for example Deno without --allow-env), so
 * fall back to the default level in that case.
 */
function _readLevel(): string {
  try {
    return process.env['CATALYST_LOGGER_LOG_LEVEL'] ?? 'WARN'
  } catch {
    return 'WARN'
  }
}

const _LEVEL = _readLevel()

function _entry(
  level: string,
  message: any,
  details?: Record<string, any>,
): any {
  return {
    timestamp: new Date().toISOString(),
    scope: '@catalyst/logger-api',
    level,
    message,
    details,
  }
}

function trace(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'TRACE') {
    process.stdout.write(
      JSON.stringify(_entry('TRACE', message, details)) + '\n',
    )
  }
}

function debug(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    process.stdout.write(
      JSON.stringify(_entry('DEBUG', message, details)) + '\n',
    )
  }
}

function info(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'INFO' || _LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    process.stdout.write(
      JSON.stringify(_entry('INFO', message, details)) + '\n',
    )
  }
}

function warn(message: string, details?: Record<string, any>): void {
  if (
    _LEVEL === 'WARN' || _LEVEL === 'INFO' || _LEVEL === 'DEBUG' ||
    _LEVEL === 'TRACE'
  ) {
    process.stdout.write(
      JSON.stringify(_entry('WARN', message, details)) + '\n',
    )
  }
}

function error(message: string, details?: Record<string, any>): void {
  if (
    _LEVEL === 'ERROR' || _LEVEL === 'WARN' || _LEVEL === 'INFO' ||
    _LEVEL === 'DEBUG' || _LEVEL === 'TRACE'
  ) {
    process.stderr.write(
      JSON.stringify(_entry('ERROR', message, details)) + '\n',
    )
  }
}

function fatal(message: string, details?: Record<string, any>): void {
  if (
    _LEVEL === 'FATAL' || _LEVEL === 'ERROR' || _LEVEL === 'WARN' ||
    _LEVEL === 'INFO' || _LEVEL === 'DEBUG' ||
    _LEVEL === 'TRACE'
  ) {
    process.stderr.write(
      JSON.stringify(_entry('FATAL', message, details)) + '\n',
    )
  }
}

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
