/**
 * The parameters of a SQL statement: positional (`$1`, `?`) or named (`:name`), as the driver expects.
 */
export type SqlParameters = readonly unknown[] | Readonly<Record<string, unknown>>

/**
 * Runs SQL with parameters. A driver adapter implements it on a {@link ConnectionTemplate}. Never build SQL text
 * from input: pass the values as parameters.
 */
export interface SqlTemplate {
  /** Runs a query and returns the rows. */
  query<Row = Record<string, unknown>>(sql: string, parameters?: SqlParameters): Promise<Row[]>
  /** Runs an insert, update or delete, and returns the number of changed rows. */
  update(sql: string, parameters?: SqlParameters): Promise<number>
  /**
   * Runs the function in a transaction: it commits when the function returns and rolls back when it throws.
   */
  transaction<Result>(fn: (sql: Omit<SqlTemplate, 'transaction'>) => Promise<Result>): Promise<Result>
}
