---
name: aws-deploy
description: How to build and deploy this project on AWS. Use when creating Lambda, API Gateway, DynamoDB or Amplify resources.
---
# AWS deploy rules
- Define backend resources with an AWS SAM template (template.yaml).
- Stay within the free tier. Use DynamoDB on-demand billing.
- Never hardcode credentials or put secrets in the repo.
- Keep one Lambda per endpoint, each small and testable.
- Add a short deploy section to the README after every change.
