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

## More

This package is part of [catalyst-ts](https://github.com/catalyst-ts/catalyst-ts), runtime-neutral TypeScript
building blocks for services. See the repository for the other packages and the
[roadmap](https://github.com/catalyst-ts/catalyst-ts/blob/main/docs/ROADMAP.md). MIT License.
