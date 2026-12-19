/**
 * The basic operations of a repository for one entity type.
 *
 * @template T - The entity type
 * @template ID - The id type
 */
export interface CrudRepository<T, ID> {
  count(): Promise<number>
  delete(entity: T): Promise<void>
  deleteAll(entities: readonly T[]): Promise<void>
  deleteAllById(ids: readonly ID[]): Promise<void>
  deleteById(id: ID): Promise<void>
  existsById(id: ID): Promise<boolean>
  findAll(): Promise<T[]>
  findAllById(ids: readonly ID[]): Promise<T[]>
  findById(id: ID): Promise<T | undefined>
  save(entity: T): Promise<T>
  saveAll(entities: readonly T[]): Promise<T[]>
}

/**
 * A page of a query: skip the first `skip` items and return at most `top` items.
 */
export interface PageRequest {
  readonly top: number
  readonly skip: number
}

/**
 * The order of a query by one field.
 */
export interface FieldOrder {
  readonly field: string
  /** Ascending order. The default is true. */
  readonly asc?: boolean
}

/**
 * A filter of a query on one field.
 */
export interface FieldFilter {
  readonly field: string
  readonly eq?: string | number | boolean
  readonly contains?: string
}

/**
 * A repository that can filter, order and page its entities.
 */
export interface QueryRepository<T> {
  queryAll(filters: readonly FieldFilter[], order: readonly FieldOrder[], page: PageRequest): Promise<T[]>
}
