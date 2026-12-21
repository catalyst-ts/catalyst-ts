# @catalyst-ts/audit

Audit records, kept apart from the logs: a buffered auditor with sinks, a filter that audits each request or
message, and `AuditableError` with an audit detail that the client does not see.

## Purpose

- **Owns:** audit records, kept apart from the logs: the auditor, sinks, the audit filter, and the audit detail of an
  error.
- **Follows:** no external standard: the audit needs of a service (who did what, when, and with what result).
- **Not here:** the storage of the records (a sink of the application), and the logs of the application (`logger-api`).

## Install

```sh
npm install @catalyst-ts/audit
```

## Example

```ts
import { createBufferedAuditor, createInMemoryAuditSink } from '@catalyst-ts/audit'

const sink = createInMemoryAuditSink()
const auditor = createBufferedAuditor({ sink, trigger: 'http', resource: { 'service.name': 'orders' } })

const record = auditor.start({ requestId: 'r-1', method: 'POST', route: '/orders', principal: 'ann' })
record.detail({ orderId: 'o-1' })
record.end({ status: 'Success' })
await auditor.flush()

console.log(sink.entries)
```

## Details from the handler

The audit filter makes the record of each event active while the handler runs, so code deep in the handler adds
facts with `addAuditDetail()`, with no record in its arguments.

```ts
import { addAuditDetail, createBufferedAuditor, createAuditFilter, createInMemoryAuditSink } from '@catalyst-ts/audit'
import { createFilterChain } from '@catalyst-ts/filters'

interface Cancel {
  readonly requestId: string
  readonly orderIds: string[]
}

const sink = createInMemoryAuditSink()
const auditor = createBufferedAuditor({ sink, trigger: 'http' })

async function cancelOrders(orderIds: string[]): Promise<void> {
  // ... cancel them, then record the facts for the audit, not for the logs
  addAuditDetail({ cancelled: orderIds })
}

const chain = createFilterChain<Cancel, string, undefined>()
  .use<Cancel, string>(
    createAuditFilter<Cancel, string, undefined>({
      auditor,
      describe: (request) => ({ requestId: request.requestId }),
    }),
  )
  .to(async (request) => {
    await cancelOrders(request.orderIds)
    return 'cancelled'
  })

await chain.execute({ requestId: 'r-2', orderIds: ['o-1', 'o-2'] }, undefined)
console.log(sink.entries[0].details)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
