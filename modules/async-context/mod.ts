/**
 * @module async-context
 *
 * Values for one chain of async work, with the shape of the TC39 `AsyncContext.Variable`: it uses `AsyncContext`
 * when the runtime has it, and `AsyncLocalStorage` otherwise. It also keeps the scope of each event (request,
 * message or scheduled run), so logs, audit records and event-scoped components get the facts of the event without
 * arguments. It has no dependencies.
 */

export type { EventScope, EventScopeEndCallback, EventTrigger } from './event_scope.ts'
export { activeEventScope, activeSignal, onEventScopeEnd, runInEventScope } from './event_scope.ts'
export type { ContextVariable } from './variable.ts'
export { asyncContextSupported, createContextVariable, sharedContextVariable } from './variable.ts'
