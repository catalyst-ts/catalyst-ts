# hello: one application on three runtimes

A small HTTP application ([`app.ts`](app.ts)) that runs unchanged on Node.js, AWS Lambda and Cloudflare Workers. Each
runtime has one entry file, which sets up the console logger and connects the application to the runtime:
[`node.ts`](node.ts), [`lambda.ts`](lambda.ts) and [`worker.ts`](worker.ts).

| Route               | Answer                                                                               |
| ------------------- | ------------------------------------------------------------------------------------ |
| `GET /health`       | `{ "status": "ok", "runtime": "…" }`                                                 |
| `GET /hello/{name}` | `{ "hello": "…", "runtime": "…" }`, and an INFO log record                           |
| `POST /echo`        | The JSON body back. A JSON body that is not valid gives 400, another media type 415. |

Errors are problem details (`application/problem+json`) with the request id.

## Build

From the root of the repository:

```sh
npm install
npm run build                     # the packages
npm run build -w examples/hello   # dist/node/index.mjs and dist/lambda/index.mjs, with esbuild
```

## Node.js

```sh
PORT=3000 LOG_LEVEL=info npm start -w examples/hello
curl localhost:3000/hello/ann
```

`dist/node/index.mjs` is one file with all its dependencies: copy it to any host with Node.js 22.18 or later. The
server stops on SIGTERM after the open requests.

To clean up: stop the server (Ctrl+C, or SIGTERM to its process), and delete the build.

```sh
kill -TERM "$(pgrep -f dist/node/index.mjs)"   # when it runs in the background
rm -rf examples/hello/dist
```

On another host, also delete the copy of `index.mjs` and the service that starts it.

## AWS Lambda (Function URL)

With a recent AWS CLI v2 (an older one does not know `--invoked-via-function-url`), in your account and region.
The first time, make a role for the function:

```sh
aws iam create-role --role-name catalyst-hello-lambda --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam attach-role-policy --role-name catalyst-hello-lambda \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
```

Then make the function and its public URL:

```sh
npm run zip:lambda -w examples/hello   # dist/lambda.zip
ROLE_ARN=$(aws iam get-role --role-name catalyst-hello-lambda --query Role.Arn --output text)
aws lambda create-function --function-name catalyst-hello --runtime nodejs24.x --architectures arm64 \
  --handler index.handler --role "$ROLE_ARN" --zip-file fileb://examples/hello/dist/lambda.zip \
  --logging-config LogFormat=JSON,ApplicationLogLevel=INFO,SystemLogLevel=WARN
aws lambda create-function-url-config --function-name catalyst-hello --auth-type NONE
aws lambda add-permission --function-name catalyst-hello --statement-id url --principal '*' \
  --action lambda:InvokeFunctionUrl --function-url-auth-type NONE
aws lambda add-permission --function-name catalyst-hello --statement-id url-invoke --principal '*' \
  --action lambda:InvokeFunction --invoked-via-function-url
curl "$(aws lambda get-function-url-config --function-name catalyst-hello --query FunctionUrl --output text)hello/ann"
```

Since October 2025, a Function URL needs both permissions: without the second one, the URL gives 403. The condition
`--invoked-via-function-url` lets the public call the function only through its URL. The URL is public: anyone with
it can call the function. To update the code later:

```sh
npm run build -w examples/hello && npm run zip:lambda -w examples/hello
aws lambda update-function-code --function-name catalyst-hello --zip-file fileb://examples/hello/dist/lambda.zip
```

The log records are in CloudWatch Logs (`/aws/lambda/catalyst-hello`). With the JSON log format, Lambda keeps each
record as an object in `message` and adds the request id. In CloudWatch Logs Insights:
`filter message.scope = "hello" | fields @timestamp, message.message, message.details.name, requestId`.

To clean up: delete the function (with its URL and its permissions), its log group, and the role.

```sh
aws lambda delete-function --function-name catalyst-hello
aws logs delete-log-group --log-group-name /aws/lambda/catalyst-hello
aws iam detach-role-policy --role-name catalyst-hello-lambda \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam delete-role --role-name catalyst-hello-lambda
rm -rf examples/hello/dist
```

## Cloudflare Workers

```sh
cd examples/hello
npx wrangler@4 login
npm run deploy:worker
curl https://catalyst-hello.<your-subdomain>.workers.dev/hello/ann
```

When your login has more than one account, Wrangler asks which one to use: set `CLOUDFLARE_ACCOUNT_ID` to deploy
without the question. Wrangler bundles `worker.ts` itself. The log records are in Workers Logs (`observability` in
[`wrangler.jsonc`](wrangler.jsonc)).

To clean up: delete the Worker (with its `workers.dev` route), and the local files of Wrangler. The records in Workers
Logs stay until the end of their retention period.

```sh
cd examples/hello
npx wrangler@4 delete
rm -rf .wrangler dist
npx wrangler@4 logout   # if you do not need the login any more
```
