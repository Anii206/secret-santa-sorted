# secret-santa-sorted
Secret Santa organizer with exclusion-aware draws and private reveals, built on AWS for Winter Hacks 2026

## Local Tests

```bash
npm test
```

## Deploy (AWS SAM)

Prerequisites: [AWS CLI](https://aws.amazon.com/cli/) configured with your credentials and [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
sam build
sam deploy --guided
```

`template.yaml` provisions an API Gateway HTTP API, six single-purpose Node.js Lambdas, and two on-demand (`PAY_PER_REQUEST`) DynamoDB tables (`GroupsTable` and `AssignmentsTable`).
