# secret-santa-sorted
Secret Santa organizer with exclusion-aware draws and private reveals, built on AWS for Winter Hacks 2026

## Local Tests

```bash
npm test
```

## Deploy (AWS SAM + Static Frontend)

Prerequisites: [AWS CLI](https://aws.amazon.com/cli/) configured with your credentials and [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
sam build
sam deploy --guided
```

1. Copy the `ApiUrl` output from `sam deploy` into [web/config.js](web/config.js) (`apiBaseUrl`).
2. Serve or host the static [web/](web/) folder (for example via AWS Amplify Hosting or any static web server).
3. Organizer endpoints (`add-participants`, `run-draw`, `dropout-redraw`) require the `x-organizer-token` header returned once when creating a group.

`template.yaml` provisions an API Gateway HTTP API, six single-purpose Node.js Lambdas, and two on-demand (`PAY_PER_REQUEST`) DynamoDB tables (`GroupsTable` and `AssignmentsTable`).
