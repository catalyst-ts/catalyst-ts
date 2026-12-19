/**
 * Maps AWS Lambda events to catalyst requests and messages, and results back to Lambda responses: API Gateway REST
 * APIs (payload 1.0), HTTP APIs and Function URLs (payload 2.0), Application Load Balancers, SQS (with partial batch
 * failures), SNS, EventBridge and schedules. It has no Lambda runtime code, see `@catalyst-ts/runtime-lambda`.
 *
 * The types come from `@types/aws-lambda`, a peer dependency.
 *
 * @module
 */
export * from './http.ts'
export * from './messages.ts'
export * from './source.ts'
