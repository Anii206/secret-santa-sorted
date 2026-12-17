'use strict';

const { redraw } = require('../../draw');
const { requireOrganizerAccess } = require('../lib/auth');
const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse, parseJsonBody } = require('../lib/http');

/**
 * Factory for the dropout-redraw Lambda handler.
 * Removes the dropped participant, calls `redraw` from draw.js to minimally
 * reassign affected participants, updates DynamoDB, and never exposes prior
 * pairings or any assignment list.
 *
 * @param {{ docClient?: { send: Function }, redrawFn?: Function }} [deps]
 */
function createHandler(deps = {}) {
  return async function handler(event) {
    try {
      const docClient = deps.docClient || getDocClient();
      const { GetCommand, QueryCommand, UpdateCommand, DeleteCommand } = getCommands();
      const { groupsTable, assignmentsTable } = getTableNames();

      const auth = await requireOrganizerAccess({ event, docClient, groupsTable, GetCommand });
      if (auth.errorResponse) return auth.errorResponse;
      const { groupId, group } = auth;

      const body = parseJsonBody(event);
      if (typeof body.participant !== 'string' || body.participant.trim().length === 0) {
        return jsonResponse(400, { error: '"participant" must be a non-empty string.' });
      }
      const droppedParticipant = body.participant.trim();

      if (group.status !== 'DRAWN') {
        return jsonResponse(400, { error: 'Cannot handle dropout before the draw has been run.' });
      }

      const { Items: assignmentItems = [] } = await docClient.send(
        new QueryCommand({
          TableName: assignmentsTable,
          IndexName: 'GroupIndex',
          KeyConditionExpression: 'groupId = :groupId',
          ExpressionAttributeValues: {
            ':groupId': groupId
          }
        })
      );

      const currentAssignments = {};
      const tokenByParticipant = {};
      for (const item of assignmentItems) {
        currentAssignments[item.participant] = item.recipient;
        tokenByParticipant[item.participant] = item.token;
      }

      const runRedraw = deps.redrawFn || redraw;
      let nextAssignments;
      try {
        nextAssignments = runRedraw(currentAssignments, droppedParticipant, group.offLimits || []);
      } catch (redrawErr) {
        return jsonResponse(400, { error: redrawErr.message });
      }

      await docClient.send(
        new DeleteCommand({
          TableName: assignmentsTable,
          Key: { token: tokenByParticipant[droppedParticipant] }
        })
      );

      const updates = [];
      for (const [participant, nextRecipient] of Object.entries(nextAssignments)) {
        if (currentAssignments[participant] !== nextRecipient) {
          updates.push(
            docClient.send(
              new UpdateCommand({
                TableName: assignmentsTable,
                Key: { token: tokenByParticipant[participant] },
                UpdateExpression: 'SET recipient = :recipient',
                ExpressionAttributeValues: {
                  ':recipient': nextRecipient
                }
              })
            )
          );
        }
      }
      await Promise.all(updates);

      const remainingParticipants = (group.participants || []).filter((p) => p !== droppedParticipant);
      const nextWishlists = { ...(group.wishlists || {}) };
      delete nextWishlists[droppedParticipant];

      await docClient.send(
        new UpdateCommand({
          TableName: groupsTable,
          Key: { groupId },
          UpdateExpression: 'SET participants = :participants, wishlists = :wishlists',
          ExpressionAttributeValues: {
            ':participants': remainingParticipants,
            ':wishlists': nextWishlists
          }
        })
      );

      // Dropout privacy rule: never expose who had whom before or any assignments.
      return jsonResponse(200, {
        groupId,
        status: 'DRAWN',
        removedParticipant: droppedParticipant,
        remainingCount: remainingParticipants.length
      });
    } catch (err) {
      if (err.statusCode === 400) {
        return jsonResponse(400, { error: err.message });
      }
      return jsonResponse(500, { error: 'Failed to process dropout redraw.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
