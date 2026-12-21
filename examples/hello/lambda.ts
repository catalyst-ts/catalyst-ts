/** The AWS Lambda entry point, for a Function URL (or an API Gateway HTTP API): the handler is `index.handler`. */
import { registerConsoleLogger } from '@catalyst-ts/logger'
import { createLambdaHttpHandler } from '@catalyst-ts/runtime-lambda'
import { createApp } from './app.ts'

// With the JSON log format of the function, Lambda keeps the record object and adds the request id. Lambda sets
// AWS_LAMBDA_LOG_LEVEL from the application log level of the function.
registerConsoleLogger({
  format: 'object',
  level: process.env.AWS_LAMBDA_LOG_LEVEL ?? process.env.LOG_LEVEL,
  resource: { 'service.name': 'hello' },
})

export const handler = createLambdaHttpHandler(createApp({ runtime: 'lambda' }))
