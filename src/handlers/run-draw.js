'use strict';

const crypto = require('node:crypto');
const { draw } = require('../../draw');
const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse } = require('../lib/http');

/**
 * Factory for the run-draw Lambda handler.
 * Generates one private random token per participant and stores assignments
 * keyed by token. Never returns recipients or the full assignment list.
 *
 * @param {{ docClient?: { send: Function }, generateToken?: () => string, drawFn?: Function }} [deps]
 */
function createHandler(deps = {}) {
  return async function handler(event) {
    try {
      const groupId = event?.pathParameters?.groupId;
      if (!groupId || typeof groupId !== 'string') {
        return jsonResponse(400, { error: 'Path parameter "groupId" is required.' });
      }

      const docClient = deps.docClient || getDocClient();
      const { GetCommand, PutCommand, UpdateCommand } = getCommands();
      const { groupsTable, assignmentsTable } = getTableNames();

      const { Item: group } = await docClient.send(
        new GetCommand({
          TableName: groupsTable,
          Key: { groupId }
        })
      );

      if (!group) {
        return jsonResponse(404, { error: `Group "${groupId}" not found.` });
      }
      if (group.status === 'DRAWN') {
        return jsonResponse(409, { error: 'Draw has already been run for this group.' });
      }

      const runDraw = deps.drawFn || draw;
      let assignments;
      try {
        assignments = runDraw(group.participants || [], group.offLimits || []);
      } catch (drawErr) {
        return jsonResponse(400, { error: drawErr.message });
      }

      const generateToken =
        typeof deps.generateToken === 'function'
          ? deps.generateToken
          : () => crypto.randomBytes(24).toString('base64url');

      const tokens = {};
      const usedTokens = new Set();

      for (const participant of Object.keys(assignments)) {
        let token = generateToken(participant);
        while (usedTokens.has(token)) {
          token = generateToken(participant);
        }
        usedTokens.add(token);
        tokens[participant] = token;
      }

      await Promise.all(
        Object.entries(assignments).map(([participant, recipient]) =>
          docClient.send(
            new PutCommand({
              TableName: assignmentsTable,
              Item: {
                token: tokens[participant],
                groupId,
                participant,
                recipient
              }
            })
          )
        )
      );

      await docClient.send(
        new UpdateCommand({
          TableName: groupsTable,
          Key: { groupId },
          UpdateExpression: 'SET #status = :drawn',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':drawn': 'DRAWN' }
        })
      );

      // Privacy rule: return only the private reveal tokens, never any recipients.
      return jsonResponse(200, {
        groupId,
        status: 'DRAWN',
        tokens
      });
    } catch {
      return jsonResponse(500, { error: 'Failed to run Secret Santa draw.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
