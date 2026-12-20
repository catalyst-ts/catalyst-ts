/**
 * The interface of Standard Schema v1 (https://standardschema.dev, MIT License). Zod, Valibot, ArkType and other
 * schema libraries implement it, so `validate` takes a schema of any of them, and this package depends on none. The
 * spec lets libraries copy these types: they are structural, so a schema of a library matches them.
 *
 * @template Input - The type that the schema takes
 * @template Output - The type that the schema gives
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': StandardSchemaProps<Input, Output>
}

/** The properties of a {@link StandardSchemaV1}. */
export interface StandardSchemaProps<Input = unknown, Output = Input> {
  readonly version: 1
  readonly vendor: string
  readonly validate: (value: unknown) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>
  readonly types?: { readonly input: Input; readonly output: Output } | undefined
}

/** The result of a validation: the value, or the issues. */
export type StandardSchemaResult<Output> =
  { readonly value: Output; readonly issues?: undefined } | { readonly issues: ReadonlyArray<StandardSchemaIssue> }

/** One problem in a value. */
export interface StandardSchemaIssue {
  readonly message: string
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined
}

/** The type that a schema gives. */
export type InferSchemaOutput<Schema extends StandardSchemaV1> = NonNullable<Schema['~standard']['types']>['output']

/**
 * Thrown by {@link validate} when a value does not match the schema.
 *
 * - `createErrorFilter` of `@catalyst-ts/http-controller` sends it as `422 Unprocessable Content`, with an `errors`
 *   member: one `{ detail, pointer }` for each issue (RFC 9457).
 * - In a message receiver it gives an Error result (`exceptionType` is `'Error'`): the message is not retried, and
 *   goes to the dead letter channel.
 */
export class SchemaValidationError extends Error {
  override readonly name = 'SchemaValidationError'
  readonly exceptionType = 'Error' as const
  readonly code = 'SchemaValidation'
  /** The issues, as the schema gave them. */
  readonly issues: ReadonlyArray<StandardSchemaIssue>

  constructor(issues: ReadonlyArray<StandardSchemaIssue>) {
    super(
      issues.length === 1
        ? `Invalid value: ${describeIssue(issues[0])}`
        : `Invalid value: ${issues.length} issues: ${issues.map(describeIssue).join('; ')}`,
    )
    this.issues = issues
  }
}

/**
 * Returns the path of an issue as a JSON Pointer (RFC 6901) fragment, for example `#/items/0/quantity`. An issue
 * without a path points to the whole value: `#`.
 */
export function issuePointer(issue: StandardSchemaIssue): string {
  const segments = (issue.path ?? []).map((segment) => {
    const key = typeof segment === 'object' ? segment.key : segment
    return String(typeof key === 'symbol' ? (key.description ?? '') : key)
      .replaceAll('~', '~0')
      .replaceAll('/', '~1')
  })
  return segments.length === 0 ? '#' : `#/${segments.join('/')}`
}

function describeIssue(issue: StandardSchemaIssue): string {
  const pointer = issuePointer(issue)
  return pointer === '#' ? issue.message : `${pointer.slice(2)}: ${issue.message}`
}

/**
 * Validates a value with a Standard Schema, and returns the value that the schema gives (with its defaults and
 * conversions).
 *
 * @example
 * ```ts
 * import * as v from 'valibot'
 *
 * const OrderInput = v.object({ item: v.string(), quantity: v.pipe(v.number(), v.minValue(1)) })
 *
 * dispatcher.route('POST', '/orders', async (request) => {
 *   const input = await validate(OrderInput, request.body) // { item: string; quantity: number }
 *   return { statusCode: 201, headers: {}, body: await orders.add(input) }
 * })
 * ```
 *
 * @param schema - A schema of any library that implements Standard Schema
 * @param value - The value to validate
 * @returns The output of the schema
 * @throws {SchemaValidationError} when the value does not match
 */
export async function validate<Schema extends StandardSchemaV1>(
  schema: Schema,
  value: unknown,
): Promise<InferSchemaOutput<Schema>> {
  const result = await schema['~standard'].validate(value)
  if (result.issues !== undefined) {
    throw new SchemaValidationError(result.issues)
  }
  return result.value
}
