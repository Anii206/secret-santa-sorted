'use strict';

const crypto = require('node:crypto');
const { generateOrganizerToken, hashToken } = require('../lib/auth');
const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse, parseJsonBody } = require('../lib/http');

/**
 * Factory for the create-group Lambda handler.
 * Generates an organizerToken once at group creation and stores only its hash.
 * @param {{ docClient?: { send: Function }, generateId?: () => string, generateOrganizerToken?: () => string }} [deps]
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
      const organizerToken =
        typeof deps.generateOrganizerToken === 'function'
          ? deps.generateOrganizerToken()
          : generateOrganizerToken();

      const group = {
        groupId,
        name: name.trim(),
        budget,
        status: 'OPEN',
        organizerTokenHash: hashToken(organizerToken),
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

      // organizerToken is returned only once upon creation
      return jsonResponse(201, {
        groupId: group.groupId,
        name: group.name,
        budget: group.budget,
        status: group.status,
        organizerToken,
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
