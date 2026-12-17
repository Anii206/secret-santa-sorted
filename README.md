# secret-santa-sorted
Secret Santa organizer with exclusion-aware draws and private reveals, built on AWS for Winter Hacks 2026

## Run locally

No AWS account, credentials, or Docker required. [web/config.js](web/config.js) points to `http://127.0.0.1:3000`, and `STORAGE=file` persists data to `data/local-db.json`.

1. Start the local API server on port `3000`:
   ```powershell
   npm run local:api
   ```
2. In a second terminal, start the static frontend on port `5173`:
   ```powershell
   npm run web:start
   ```
   Open `http://127.0.0.1:5173` in your browser.
3. Run the live local API smoke test (while `npm run local:api` is running):
   ```powershell
   npm run local:smoke
   ```
4. Run the automated test suite:
   ```powershell
   npm test
   ```

## AWS tools used

Only the tools actually present and run in this repository are listed here (no live AWS cloud services, Docker, or `sam local` containers are running):

- **AWS SAM template ([template.yaml](template.yaml)):** Defines the `AWS::Serverless::HttpApi`, six `AWS::Serverless::Function` handlers (`nodejs24.x`), and two on-demand (`PAY_PER_REQUEST`) `AWS::DynamoDB::Table` resources (`GroupsTable` and `AssignmentsTable`).
- **AWS SAM CLI (`sam validate --region ap-south-1` and `sam build`):** Validates [template.yaml](template.yaml) and builds deployment artifacts into `.aws-sam\build` without containers or AWS credentials.
- **AWS Lambda & DynamoDB DocumentClient interfaces:** Handlers accept API Gateway HTTP API v2 events and use the `@aws-sdk/lib-dynamodb` command interface via [src/lib/dynamo.js](src/lib/dynamo.js), which switches to the local JSON-file store when `STORAGE=file`.

## Deploy (AWS SAM)

When deploying to an AWS account later (requires configured AWS CLI credentials):

```powershell
sam build
sam deploy --guided
```

Update `apiBaseUrl` in [web/config.js](web/config.js) with the deployed `ApiUrl` stack output before hosting [web/](web/).
