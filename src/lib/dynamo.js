'use strict';

let cachedDocClient = null;

/**
 * Returns a DynamoDB DocumentClient, lazily loading AWS SDK v3 so unit tests
 * can inject mocks without requiring AWS credentials or installed SDK packages.
 * @returns {{ send: (command: unknown) => Promise<unknown> }}
 */
function getDocClient() {
  if (cachedDocClient) return cachedDocClient;

  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

  const client = new DynamoDBClient({});
  cachedDocClient = DynamoDBDocumentClient.from(client);
  return cachedDocClient;
}

/**
 * Returns the AWS SDK lib-dynamodb command classes, or a lightweight fallback
 * constructor set when running in environments without @aws-sdk/lib-dynamodb.
 */
function getCommands() {
  try {
    return require('@aws-sdk/lib-dynamodb');
  } catch {
    class BaseCommand {
      constructor(input) {
        this.input = input;
      }
    }
    return {
      GetCommand: class GetCommand extends BaseCommand {},
      PutCommand: class PutCommand extends BaseCommand {},
      UpdateCommand: class UpdateCommand extends BaseCommand {},
      DeleteCommand: class DeleteCommand extends BaseCommand {},
      QueryCommand: class QueryCommand extends BaseCommand {}
    };
  }
}

function getTableNames() {
  return {
    groupsTable: process.env.GROUPS_TABLE || 'SecretSantaGroups',
    assignmentsTable: process.env.ASSIGNMENTS_TABLE || 'SecretSantaAssignments'
  };
}

module.exports = {
  getDocClient,
  getCommands,
  getTableNames
};
