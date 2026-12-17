'use strict';

const { createFileStoreClient } = require('./file-store');

let cachedDocClient = null;

class BaseCommand {
  constructor(input) {
    this.input = input;
  }
}

const fallbackCommands = {
  GetCommand: class GetCommand extends BaseCommand {},
  PutCommand: class PutCommand extends BaseCommand {},
  UpdateCommand: class UpdateCommand extends BaseCommand {},
  DeleteCommand: class DeleteCommand extends BaseCommand {},
  QueryCommand: class QueryCommand extends BaseCommand {}
};

/**
 * Storage adapter:
 * - When `STORAGE=file`, returns a local JSON-file-backed store (`data/local-db.json` by default).
 * - Otherwise returns an AWS DynamoDB DocumentClient (lazily loaded so mocked tests need no SDK).
 *
 * @returns {{ send: (command: unknown) => Promise<unknown> }}
 */
function getDocClient() {
  if (process.env.STORAGE === 'file') {
    return createFileStoreClient(process.env.LOCAL_DB_PATH || undefined);
  }

  if (cachedDocClient) return cachedDocClient;

  const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

  const client = new DynamoDBClient({});
  cachedDocClient = DynamoDBDocumentClient.from(client);
  return cachedDocClient;
}

/**
 * Returns the AWS SDK lib-dynamodb command classes, or lightweight command wrappers
 * when running with `STORAGE=file` or in environments without `@aws-sdk/lib-dynamodb`.
 */
function getCommands() {
  if (process.env.STORAGE === 'file') {
    return fallbackCommands;
  }

  try {
    return require('@aws-sdk/lib-dynamodb');
  } catch {
    return fallbackCommands;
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
