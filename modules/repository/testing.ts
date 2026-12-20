/**
 * Test doubles for repositories.
 *
 * @module
 */
import type { CrudRepository, FieldFilter, FieldOrder, PageRequest, QueryRepository } from './crud.ts'

/**
 * A {@link CrudRepository} and {@link QueryRepository} in memory, from {@link createInMemoryCrudRepository}.
 *
 * @template T - The entity type
 * @template ID - The id type
 */
export type InMemoryCrudRepository<T extends object, ID> = CrudRepository<T, ID> & QueryRepository<T>

/**
 * A {@link CrudRepository} and {@link QueryRepository} in memory, for tests. It keeps copies made with
 * `structuredClone`, so a test cannot change a stored entity by accident.
 *
 * @example
 * ```typescript
 * const orders = createInMemoryCrudRepository<Order, string>((order) => order.id)
 * registry.add({ key: 'order-repository', scope: Scope.Application, factory: async () => orders, override: true })
 * ```
 *
 * @param idOf - Gives the id of an entity
 * @param entities - The entities to start with
 */
export function createInMemoryCrudRepository<T extends object, ID>(
  idOf: (entity: T) => ID,
  entities: readonly T[] = [],
): InMemoryCrudRepository<T, ID> {
  return new MemoryRepository(idOf, entities)
}

class MemoryRepository<T extends object, ID> implements CrudRepository<T, ID>, QueryRepository<T> {
  readonly #entities = new Map<ID, T>()
  readonly #idOf: (entity: T) => ID

  constructor(idOf: (entity: T) => ID, entities: readonly T[] = []) {
    this.#idOf = idOf
    for (const entity of entities) {
      this.#entities.set(idOf(entity), structuredClone(entity))
    }
  }

  async count(): Promise<number> {
    return this.#entities.size
  }

  async delete(entity: T): Promise<void> {
    this.#entities.delete(this.#idOf(entity))
  }

  async deleteAll(entities: readonly T[]): Promise<void> {
    for (const entity of entities) await this.delete(entity)
  }

  async deleteAllById(ids: readonly ID[]): Promise<void> {
    for (const id of ids) this.#entities.delete(id)
  }

  async deleteById(id: ID): Promise<void> {
    this.#entities.delete(id)
  }

  async existsById(id: ID): Promise<boolean> {
    return this.#entities.has(id)
  }

  async findAll(): Promise<T[]> {
    return [...this.#entities.values()].map((entity) => structuredClone(entity))
  }

  async findAllById(ids: readonly ID[]): Promise<T[]> {
    return ids.flatMap((id) => {
      const entity = this.#entities.get(id)
      return entity === undefined ? [] : [structuredClone(entity)]
    })
  }

  async findById(id: ID): Promise<T | undefined> {
    const entity = this.#entities.get(id)
    return entity === undefined ? undefined : structuredClone(entity)
  }

  async save(entity: T): Promise<T> {
    this.#entities.set(this.#idOf(entity), structuredClone(entity))
    return structuredClone(entity)
  }

  async saveAll(entities: readonly T[]): Promise<T[]> {
    return await Promise.all(entities.map(async (entity) => await this.save(entity)))
  }

  async queryAll(filters: readonly FieldFilter[], order: readonly FieldOrder[], page: PageRequest): Promise<T[]> {
    const value = (entity: T, field: string): unknown => (entity as Record<string, unknown>)[field]
    // `contains` matches the text of a string, number or boolean field. Other values do not match.
    const text = (entity: T, field: string): string | undefined => {
      const v = value(entity, field)
      return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined
    }
    const matches = [...this.#entities.values()].filter((entity) =>
      filters.every(
        (filter) =>
          (filter.eq === undefined || value(entity, filter.field) === filter.eq) &&
          (filter.contains === undefined || (text(entity, filter.field)?.includes(filter.contains) ?? false)),
      ),
    )
    matches.sort((a, b) => {
      for (const { field, asc } of order) {
        // Fields to order by hold strings, numbers or booleans
        const x = value(a, field) as string | number
        const y = value(b, field) as string | number
        if (x !== y) {
          return (x < y ? -1 : 1) * (asc === false ? -1 : 1)
        }
      }
      return 0
    })
    return matches.slice(page.skip, page.skip + page.top).map((entity) => structuredClone(entity))
  }
}
