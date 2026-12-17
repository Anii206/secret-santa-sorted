'use strict';

const crypto = require('node:crypto');
const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse, parseJsonBody } = require('../lib/http');

/**
 * Factory for the create-group Lambda handler.
 * @param {{ docClient?: { send: Function }, generateId?: () => string }} [deps]
 */
function createHandler(deps = {}) {
  return async function handler(event) {
    try {
      const body = parseJsonBody(event);
      const { name, budget } = body;

      if (typeof name !== 'string' || name.trim().length === 0) {
        return jsonResponse(400, { error: 'Group "name" must be a non-empty string.' });
      }
      if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 0) {
        return jsonResponse(400, { error: 'Group "budget" must be a non-negative finite number.' });
      }

      const docClient = deps.docClient || getDocClient();
      const { PutCommand } = getCommands();
      const { groupsTable } = getTableNames();
      const groupId = typeof deps.generateId === 'function' ? deps.generateId() : crypto.randomUUID();

      const group = {
        groupId,
        name: name.trim(),
        budget,
        status: 'OPEN',
        participants: [],
        offLimits: [],
        wishlists: {},
        createdAt: new Date().toISOString()
      };

      await docClient.send(
        new PutCommand({
          TableName: groupsTable,
          Item: group,
          ConditionExpression: 'attribute_not_exists(groupId)'
        })
      );

      return jsonResponse(201, {
        groupId: group.groupId,
        name: group.name,
        budget: group.budget,
        status: group.status,
        participants: group.participants,
        offLimits: group.offLimits
      });
    } catch (err) {
      if (err.statusCode === 400) {
        return jsonResponse(400, { error: err.message });
      }
      return jsonResponse(500, { error: 'Failed to create group.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
