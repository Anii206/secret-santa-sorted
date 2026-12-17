'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/local-db.json');

function resolveKey(itemOrKey) {
  if (!itemOrKey || typeof itemOrKey !== 'object') {
    throw new Error('DynamoDB Key/Item must be an object.');
  }
  if (typeof itemOrKey.groupId === 'string' && !Object.prototype.hasOwnProperty.call(itemOrKey, 'token')) {
    return itemOrKey.groupId;
  }
  if (typeof itemOrKey.token === 'string') {
    return itemOrKey.token;
  }
  if (typeof itemOrKey.groupId === 'string') {
    return itemOrKey.groupId;
  }
  return JSON.stringify(itemOrKey);
}

function readDatabase(dbPath) {
  if (!fs.existsSync(dbPath)) {
    return {};
  }
  const raw = fs.readFileSync(dbPath, 'utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function writeDatabase(dbPath, db) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(dbPath, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
}

/**
 * Creates a JSON-file-backed storage client implementing the same `send(command)`
 * interface and commands used by the Lambda handlers.
 *
 * @param {string} [dbPath]
 * @returns {{ send: (command: { constructor: { name: string }, input: any }) => Promise<any>, dbPath: string }}
 */
function createFileStoreClient(dbPath = DEFAULT_DB_PATH) {
  const resolvedPath = path.resolve(dbPath);

  return {
    dbPath: resolvedPath,
    async send(command) {
      const commandName = command && command.constructor ? command.constructor.name : '';
      const input = (command && command.input) || {};
      const tableName = input.TableName;

      if (!tableName) {
        throw new Error('TableName is required.');
      }

      // Perform read-modify-write synchronously with no await in between so
      // concurrent Promise.all calls in run-draw and dropout-redraw stay atomic.
      const db = readDatabase(resolvedPath);
      if (!db[tableName] || typeof db[tableName] !== 'object') {
        db[tableName] = {};
      }
      const table = db[tableName];

      if (commandName === 'PutCommand') {
        const key = resolveKey(input.Item);
        if (input.ConditionExpression === 'attribute_not_exists(groupId)' && Object.prototype.hasOwnProperty.call(table, key)) {
          const err = new Error('ConditionalCheckFailedException');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        table[key] = structuredClone(input.Item);
        writeDatabase(resolvedPath, db);
        return {};
      }

      if (commandName === 'GetCommand') {
        const key = resolveKey(input.Key);
        const item = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
        return { Item: item ? structuredClone(item) : undefined };
      }

      if (commandName === 'DeleteCommand') {
        const key = resolveKey(input.Key);
        delete table[key];
        writeDatabase(resolvedPath, db);
        return {};
      }

      if (commandName === 'QueryCommand') {
        const groupId = input.ExpressionAttributeValues && input.ExpressionAttributeValues[':groupId'];
        const items = Object.values(table)
          .filter((item) => item && item.groupId === groupId)
          .map((item) => structuredClone(item));
        return { Items: items };
      }

      if (commandName === 'UpdateCommand') {
        const key = resolveKey(input.Key);
        const existing = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
        if (!existing) {
          throw new Error(`Item not found for update: ${key}`);
        }

        const updated = structuredClone(existing);
        const expr = input.UpdateExpression;
        const vals = input.ExpressionAttributeValues || {};
        const names = input.ExpressionAttributeNames || {};

        if (expr === 'SET participants = :participants, offLimits = :offLimits') {
          updated.participants = structuredClone(vals[':participants']);
          updated.offLimits = structuredClone(vals[':offLimits']);
        } else if (expr === 'SET #status = :drawn') {
          updated[names['#status']] = vals[':drawn'];
        } else if (expr === 'SET wishlists.#participant = :wishlist') {
          updated.wishlists = updated.wishlists || {};
          updated.wishlists[names['#participant']] = structuredClone(vals[':wishlist']);
        } else if (expr === 'SET recipient = :recipient') {
          updated.recipient = vals[':recipient'];
        } else if (expr === 'SET participants = :participants, wishlists = :wishlists') {
          updated.participants = structuredClone(vals[':participants']);
          updated.wishlists = structuredClone(vals[':wishlists']);
        } else {
          throw new Error(`Unsupported UpdateExpression in file store: ${expr}`);
        }

        table[key] = updated;
        writeDatabase(resolvedPath, db);
        return {};
      }

      throw new Error(`Unsupported DynamoDB command in file store: ${commandName}`);
    }
  };
}

module.exports = {
  DEFAULT_DB_PATH,
  createFileStoreClient
};
