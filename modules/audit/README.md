# @catalyst-ts/audit

Audit records, kept apart from the logs: a buffered auditor with sinks, a filter that audits each request or
message, and `AuditableError` with an audit detail that the client does not see.

## Install

```sh
npm install @catalyst-ts/audit
```

## Example

```ts
import { BufferedAuditor, InMemoryAuditSink } from '@catalyst-ts/audit'

const sink = new InMemoryAuditSink()
const auditor = new BufferedAuditor({ sink, trigger: 'http', resource: { 'service.name': 'orders' } })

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
import { addAuditDetail, BufferedAuditor, createAuditFilter, InMemoryAuditSink } from '@catalyst-ts/audit'
import { DefaultFilterChainBuilder } from '@catalyst-ts/filters'

interface Cancel {
  readonly requestId: string
  readonly orderIds: string[]
}

const sink = new InMemoryAuditSink()
const auditor = new BufferedAuditor({ sink, trigger: 'http' })

async function cancelOrders(orderIds: string[]): Promise<void> {
  // ... cancel them, then record the facts for the audit, not for the logs
  addAuditDetail({ cancelled: orderIds })
}

const chain = new DefaultFilterChainBuilder<Cancel, string, undefined>()
  .addFilter<Cancel, string>(
    createAuditFilter<Cancel, string, undefined>({
      auditor,
      describe: (request) => ({ requestId: request.requestId }),
    }),
  )
  .setTarget(async (request) => {
    await cancelOrders(request.orderIds)
    return 'cancelled'
  })
  .build()

await chain.execute({ requestId: 'r-2', orderIds: ['o-1', 'o-2'] }, undefined)
console.log(sink.entries[0].details)
```

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
