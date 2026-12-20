/**
 * A source of environment values, for example `process.env` or the `env` bindings of a Cloudflare Worker.
 */
export type EnvironmentSource = Readonly<Record<string, string | undefined>>

/**
 * The error for a missing or invalid environment value.
 */
export class EnvironmentError extends Error {
  override readonly name = 'EnvironmentError'
  /** The name of the environment variable */
  readonly key: string

  constructor(key: string, message: string) {
    super(message)
    this.key = key
  }
}

const TRUE = new Set(['true', '1', 'yes', 'on'])
const FALSE = new Set(['false', '0', 'no', 'off'])

/**
 * Typed getters for environment values, from {@link createEnvironment}.
 */
export interface Environment {
  /**
   * Returns the value, or undefined when it is missing or empty.
   */
  optional(key: string): string | undefined
  /**
   * Returns true when the value is present and not empty.
   */
  has(key: string): boolean
  /**
   * Returns the value as a string.
   */
  string(key: string, defaultValue?: string): string
  /**
   * Returns the value as an integer. It must be a safe integer in decimal notation.
   */
  int(key: string, defaultValue?: number): number
  /**
   * Returns the value as a finite number.
   */
  number(key: string, defaultValue?: number): number
  /**
   * Returns the value as a boolean. `true`, `1`, `yes` and `on` are true; `false`, `0`, `no` and `off` are false.
   * Case is ignored.
   */
  boolean(key: string, defaultValue?: boolean): boolean
  /**
   * Returns the value as a list. The items are trimmed, and empty items are removed.
   *
   * @param separator - The separator. The default is a comma.
   */
  array(key: string, defaultValue?: readonly string[], separator?: string): string[]
  /**
   * Returns the value as a URL.
   */
  url(key: string, defaultValue?: string): URL
  /**
   * Returns the value when it is one of the allowed values.
   */
  oneOf<const T extends string>(key: string, allowed: readonly T[], defaultValue?: T): T
}

/**
 * Typed getters for environment values. Each getter without a default throws an {@link EnvironmentError} when the
 * value is missing, and each getter throws when the value has the wrong form. An empty value counts as missing.
 *
 * @example
 * ```typescript
 * const env = createEnvironment()
 * const port = env.int('PORT', 8080)
 * const debug = env.boolean('DEBUG', false)
 * const tables = env.array('TABLE_NAMES')
 * ```
 *
 * @param source - The values. The default is `process.env`, or no values on a runtime without `process`.
 */
export function createEnvironment(source?: EnvironmentSource): Environment {
  return new EnvironmentReader(source)
}

class EnvironmentReader implements Environment {
  readonly #source: EnvironmentSource

  /**
   * @param source - The values. The default is `process.env`, or no values on a runtime without `process`.
   */
  constructor(source?: EnvironmentSource) {
    this.#source = source ?? (globalThis as { process?: { env?: EnvironmentSource } }).process?.env ?? {}
  }

  /**
   * Returns the value, or undefined when it is missing or empty.
   */
  optional(key: string): string | undefined {
    const value = this.#source[key]
    return value === undefined || value.trim() === '' ? undefined : value
  }

  /**
   * Returns true when the value is present and not empty.
   */
  has(key: string): boolean {
    return this.optional(key) !== undefined
  }

  /**
   * Returns the value as a string.
   */
  string(key: string, defaultValue?: string): string {
    return this.optional(key) ?? this.#default(key, defaultValue)
  }

  /**
   * Returns the value as an integer. It must be a safe integer in decimal notation.
   */
  int(key: string, defaultValue?: number): number {
    const value = this.optional(key)
    if (value === undefined) {
      return this.#default(key, defaultValue)
    }
    const trimmed = value.trim()
    const parsed = Number(trimmed)
    if (!/^[-+]?\d+$/.test(trimmed) || !Number.isSafeInteger(parsed)) {
      throw new EnvironmentError(key, `Environment variable '${key}' must be an integer: '${value}'`)
    }
    return parsed
  }

  /**
   * Returns the value as a finite number.
   */
  number(key: string, defaultValue?: number): number {
    const value = this.optional(key)
    if (value === undefined) {
      return this.#default(key, defaultValue)
    }
    const parsed = Number(value.trim())
    if (!Number.isFinite(parsed)) {
      throw new EnvironmentError(key, `Environment variable '${key}' must be a number: '${value}'`)
    }
    return parsed
  }

  /**
   * Returns the value as a boolean. `true`, `1`, `yes` and `on` are true; `false`, `0`, `no` and `off` are false.
   * Case is ignored.
   */
  boolean(key: string, defaultValue?: boolean): boolean {
    const value = this.optional(key)
    if (value === undefined) {
      return this.#default(key, defaultValue)
    }
    const normalized = value.trim().toLowerCase()
    if (TRUE.has(normalized)) return true
    if (FALSE.has(normalized)) return false
    throw new EnvironmentError(key, `Environment variable '${key}' must be a boolean: '${value}'`)
  }

  /**
   * Returns the value as a list. The items are trimmed, and empty items are removed.
   *
   * @param separator - The separator. The default is a comma.
   */
  array(key: string, defaultValue?: readonly string[], separator = ','): string[] {
    const value = this.optional(key)
    if (value === undefined) {
      return [...this.#default(key, defaultValue)]
    }
    return value
      .split(separator)
      .map((item) => item.trim())
      .filter((item) => item !== '')
  }

  /**
   * Returns the value as a URL.
   */
  url(key: string, defaultValue?: string): URL {
    const value = this.optional(key) ?? this.#default(key, defaultValue)
    if (!URL.canParse(value)) {
      throw new EnvironmentError(key, `Environment variable '${key}' must be a URL: '${value}'`)
    }
    return new URL(value)
  }

  /**
   * Returns the value when it is one of the allowed values.
   */
  oneOf<const T extends string>(key: string, allowed: readonly T[], defaultValue?: T): T {
    const value = this.optional(key)?.trim() ?? this.#default(key, defaultValue)
    if (!(allowed as readonly string[]).includes(value)) {
      const list = allowed.map((item) => `'${item}'`).join(', ')
      throw new EnvironmentError(key, `Environment variable '${key}' must be one of ${list}: '${value}'`)
    }
    return value as T
  }

  #default<T>(key: string, defaultValue: T | undefined): T {
    if (defaultValue === undefined) {
      throw new EnvironmentError(key, `Missing environment variable '${key}'`)
    }
    return defaultValue
  }
}
