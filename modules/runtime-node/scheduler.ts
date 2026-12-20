import { getLibraryLogger } from '@catalyst-ts/logger-api'
import { runScheduledHandler, type ScheduledEvent, type ScheduledHandler } from '@catalyst-ts/runtime'
import { type CronExpression, nextCronTime, parseCron } from './cron.ts'

const logger = getLibraryLogger('@catalyst-ts/runtime-node')

// setTimeout accepts at most 2^31 - 1 milliseconds (about 24.8 days)
const MAX_DELAY = 2 ** 31 - 1

/**
 * A schedule of a {@link createLocalScheduler}: a cron expression or an interval, and the task to run.
 */
export type LocalSchedule<Context> = {
  /** The name of the schedule, for the logs and for `runNow`. */
  readonly name: string
  /** The task. */
  readonly run: ScheduledHandler<Context>
} & (
  | {
      /** A cron expression with five fields, in UTC, see `parseCron`. */
      readonly cron: string
      readonly every?: undefined
    }
  | {
      /** An interval in milliseconds. The first run is one interval after `start()`. */
      readonly every: number
      readonly cron?: undefined
    }
)

/**
 * Options of {@link createLocalScheduler}.
 */
export interface LocalSchedulerOptions<Context> {
  /** The context that each run gets. */
  readonly context: Context
}

interface Entry<Context> {
  readonly schedule: LocalSchedule<Context>
  readonly cron?: CronExpression
  timer?: NodeJS.Timeout
  running?: Promise<void>
}

/**
 * Runs scheduled tasks in the process, from {@link createLocalScheduler}.
 *
 * @template Context - The context that each run gets
 */
export interface LocalScheduler<Context = undefined> {
  /**
   * Adds a schedule. A cron expression is checked now.
   *
   * @throws {SyntaxError} for an invalid cron expression
   * @throws {RangeError} for an interval that is not positive
   * @throws {Error} when a schedule with the same name exists
   */
  add(schedule: LocalSchedule<Context>): this
  /** Starts the timers of all schedules. */
  start(): void
  /** Stops the timers, and waits for the runs that have started. */
  stop(): Promise<void>
  /**
   * Runs a schedule now, outside its timer: for a development endpoint or a test. It waits for the run, and throws
   * its error.
   */
  runNow(name: string): Promise<void>
}

/**
 * Runs scheduled tasks in the process, for local development: the same `ScheduledHandler` that a Cron Trigger or an
 * EventBridge schedule runs in production.
 *
 * A run is skipped when the run before it has not ended. An error of a run is logged, and the schedule goes on.
 * The scheduler is not durable: a run that falls in a time when the process is down does not happen.
 *
 * @example
 * ```ts
 * const scheduler = createLocalScheduler({ context: undefined })
 *   .add({ name: 'cleanup', cron: '0 * * * *', run: cleanup })
 * scheduler.start()
 * serve(handler, { onShutdown: () => scheduler.stop() })
 * ```
 */
export function createLocalScheduler<Context = undefined>(
  options: LocalSchedulerOptions<Context>,
): LocalScheduler<Context> {
  return new Scheduler<Context>(options)
}

class Scheduler<Context = undefined> implements LocalScheduler<Context> {
  readonly #context: Context
  readonly #entries = new Map<string, Entry<Context>>()
  #started = false

  constructor(options: LocalSchedulerOptions<Context>) {
    this.#context = options.context
  }

  /**
   * Adds a schedule. A cron expression is checked now.
   *
   * @throws {SyntaxError} for an invalid cron expression
   * @throws {RangeError} for an interval that is not positive
   * @throws {Error} when a schedule with the same name exists
   */
  add(schedule: LocalSchedule<Context>): this {
    if (this.#entries.has(schedule.name)) {
      throw new Error(`A schedule named '${schedule.name}' exists already`)
    }
    if (schedule.every !== undefined && !(schedule.every > 0 && schedule.every <= MAX_DELAY)) {
      throw new RangeError(`The interval of '${schedule.name}' must be from 1 to ${MAX_DELAY} milliseconds`)
    }
    const entry: Entry<Context> = { schedule, cron: schedule.cron === undefined ? undefined : parseCron(schedule.cron) }
    this.#entries.set(schedule.name, entry)
    if (this.#started) {
      this.#plan(entry)
    }
    return this
  }

  /** Starts the timers of all schedules. */
  start(): void {
    if (this.#started) {
      return
    }
    this.#started = true
    for (const entry of this.#entries.values()) {
      this.#plan(entry)
    }
  }

  /** Stops the timers, and waits for the runs that have started. */
  async stop(): Promise<void> {
    this.#started = false
    for (const entry of this.#entries.values()) {
      clearTimeout(entry.timer)
      entry.timer = undefined
    }
    await Promise.all([...this.#entries.values()].map((entry) => entry.running ?? Promise.resolve()))
  }

  /**
   * Runs a schedule now, outside its timer: for a development endpoint or a test. It waits for the run, and throws
   * its error.
   */
  async runNow(name: string): Promise<void> {
    const entry = this.#entries.get(name)
    if (entry === undefined) {
      throw new Error(`There is no schedule named '${name}'`)
    }
    await entry.schedule.run(this.#event(entry, new Date()), this.#context)
  }

  #event(entry: Entry<Context>, scheduledTime: Date): ScheduledEvent {
    return { scheduledTime, name: entry.schedule.name, cron: entry.schedule.cron }
  }

  #plan(entry: Entry<Context>): void {
    const now = Date.now()
    const at =
      entry.cron === undefined ? now + (entry.schedule.every ?? 0) : nextCronTime(entry.cron, new Date(now)).getTime()
    this.#wait(entry, at)
  }

  #wait(entry: Entry<Context>, at: number): void {
    const delay = at - Date.now()
    entry.timer = setTimeout(
      () => {
        if (!this.#started) {
          return
        }
        if (delay > MAX_DELAY) {
          // Too far for one timer: wait again
          this.#wait(entry, at)
          return
        }
        this.#fire(entry, new Date(at))
        this.#plan(entry)
      },
      Math.max(0, Math.min(delay, MAX_DELAY)),
    )
    // The scheduler alone does not keep the process alive
    entry.timer.unref()
  }

  #fire(entry: Entry<Context>, scheduledTime: Date): void {
    const name = entry.schedule.name
    if (entry.running !== undefined) {
      logger.warn('A scheduled run is skipped, because the run before it has not ended', { schedule: name })
      return
    }
    entry.running = (async () => {
      try {
        await runScheduledHandler(entry.schedule.run, this.#event(entry, scheduledTime), this.#context)
      } catch (error) {
        logger.error('A scheduled run failed', { schedule: name, error })
      } finally {
        entry.running = undefined
      }
    })()
  }
}
