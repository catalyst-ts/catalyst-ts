import process from 'node:process'

const _LEVEL = process.env['CATALYST_LOGGER_LOG_LEVEL'] ?? 'WARN'

function _entry(level: string, message: any, details?: Record<string, any>): any {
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
    console.log(JSON.stringify(_entry('TRACE', message, details)))
  }
}

function debug(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    console.log(JSON.stringify(_entry('DEBUG', message, details)))
  }
}

function info(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'INFO' || _LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    console.log(JSON.stringify(_entry('INFO', message, details)))
  }
}

function warn(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'WARN' || _LEVEL === 'INFO' || _LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    console.log(JSON.stringify(_entry('WARN', message, details)))
  }
}

function error(message: string, details?: Record<string, any>): void {
  if (_LEVEL === 'ERROR' || _LEVEL === 'WARN' || _LEVEL === 'INFO' || _LEVEL === 'DEBUG' || _LEVEL === 'TRACE') {
    console.error(JSON.stringify(_entry('ERROR', message, details)))
  }
}

function fatal(message: string, details?: Record<string, any>): void {
  if (
    _LEVEL === 'FATAL' || _LEVEL === 'ERROR' || _LEVEL === 'WARN' || _LEVEL === 'INFO' || _LEVEL === 'DEBUG' ||
    _LEVEL === 'TRACE'
  ) {
    console.error(JSON.stringify(_entry('FATAL', message, details)))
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
