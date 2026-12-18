# secret-santa-sorted

Secret Santa organizer with exclusion-aware draws, zero-knowledge organizer privacy, and silent dropout redraws, built on AWS for Winter Hacks 2026.

## Overview

- **Exclusion-aware draw:** Guarantees no self-draws and respects bidirectional or directed off-limits pairs using a backtracking constraint solver with fast impossibility detection (never loops forever).
- **Zero-knowledge organizer privacy:** Each participant receives a private reveal token; API endpoints return only that participant's match and never expose the full pairing list—even to the organizer.
- **Silent dropout redraws:** Removing a participant after the draw reassigns only affected matches while keeping untouched pairings intact and never exposing prior assignments.
- **Frontend experience:** Warm holiday web app with separate landing, organizer, and reveal views, plus WhatsApp share + sent-invite tracking, pure-JS QR reveal codes, quick-pick wishlist chips, and budget-tier gift ideas.

## Screenshots

### Landing Page
![Secret Santa, Sorted landing page](docs/landing.png)

### Organizer Workspace
![Organizer workspace with group setup and private invite links](docs/organizer.png)

### Private Match Reveal & Wishlist
![Participant private match reveal and wishlist](docs/reveal.png)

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
4. Validate the AWS SAM template:
   ```powershell
   sam validate --region ap-south-1
   ```
5. Run the automated test suite:
   ```powershell
   npm test
   ```

## AWS Tools Used

Only the tools actually present and run in this repository are listed here (no live AWS cloud services, Docker, or `sam local` containers are running):

- **AWS SAM template ([template.yaml](template.yaml)):** Defines the `AWS::Serverless::HttpApi`, six `AWS::Serverless::Function` handlers (`nodejs24.x`), and two on-demand (`PAY_PER_REQUEST`) `AWS::DynamoDB::Table` resources (`GroupsTable` and `AssignmentsTable`).
- **AWS SAM CLI (`sam validate --region ap-south-1` and `sam build`):** Validates [template.yaml](template.yaml) and builds deployment artifacts into `.aws-sam\build` without containers or AWS credentials.
- **AWS Lambda & DynamoDB DocumentClient interfaces:** Handlers accept API Gateway HTTP API v2 events and use the `@aws-sdk/lib-dynamodb` command interface via [src/lib/dynamo.js](src/lib/dynamo.js), which switches to the local JSON-file store when `STORAGE=file`.

## AI Tools Used

- **Google Antigravity:** Used as the AI coding assistant to design, implement, and test the draw solver, AWS SAM Lambda handlers, local file-backed test server, and `/web` frontend.

## Deploy (AWS SAM)

When deploying to an AWS account later (requires configured AWS CLI credentials):

```powershell
sam build
sam deploy --guided
```

Update `apiBaseUrl` in [web/config.js](web/config.js) with the deployed `ApiUrl` stack output before hosting [web/](web/).
