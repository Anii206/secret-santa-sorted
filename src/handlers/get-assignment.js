'use strict';

const { getParticipantAssignment } = require('../../draw');
const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse } = require('../lib/http');

/**
 * Factory for the get-assignment Lambda handler.
 * Looks up a single assignment by private token and returns ONLY that
 * participant's recipient (plus recipient wishlist and group metadata).
 *
 * @param {{ docClient?: { send: Function } }} [deps]
 */
function createHandler(deps = {}) {
  return async function handler(event) {
    try {
      const token = event?.pathParameters?.token;
      if (!token || typeof token !== 'string' || token.trim().length === 0) {
        return jsonResponse(400, { error: 'Path parameter "token" is required.' });
      }

      const docClient = deps.docClient || getDocClient();
      const { GetCommand } = getCommands();
      const { groupsTable, assignmentsTable } = getTableNames();

      const { Item: assignmentItem } = await docClient.send(
        new GetCommand({
          TableName: assignmentsTable,
          Key: { token }
        })
      );

      if (!assignmentItem) {
        return jsonResponse(404, { error: 'Assignment token not found.' });
      }

      const singleMap = { [assignmentItem.participant]: assignmentItem.recipient };
      const assignment = getParticipantAssignment(singleMap, assignmentItem.participant);

      const { Item: group } = await docClient.send(
        new GetCommand({
          TableName: groupsTable,
          Key: { groupId: assignmentItem.groupId }
        })
      );

      const recipientWishlist =
        group && group.wishlists && Object.prototype.hasOwnProperty.call(group.wishlists, assignment.recipient)
          ? group.wishlists[assignment.recipient]
          : null;

      return jsonResponse(200, {
        groupId: assignmentItem.groupId,
        groupName: group ? group.name : null,
        budget: group ? group.budget : null,
        participant: assignment.participant,
        recipient: assignment.recipient,
        recipientWishlist
      });
    } catch {
      return jsonResponse(500, { error: 'Failed to retrieve assignment.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
