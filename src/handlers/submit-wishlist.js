'use strict';

const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse, parseJsonBody } = require('../lib/http');

function validateWishlist(wishlist) {
  if (typeof wishlist === 'string') {
    const trimmed = wishlist.trim();
    if (trimmed.length === 0) {
      const err = new Error('"wishlist" must be a non-empty string or array of non-empty strings.');
      err.statusCode = 400;
      throw err;
    }
    return trimmed;
  }

  if (Array.isArray(wishlist) && wishlist.length > 0) {
    const items = [];
    for (const item of wishlist) {
      if (typeof item !== 'string' || item.trim().length === 0) {
        const err = new Error('Every wishlist item must be a non-empty string.');
        err.statusCode = 400;
        throw err;
      }
      items.push(item.trim());
    }
    return items;
  }

  const err = new Error('"wishlist" must be a non-empty string or array of non-empty strings.');
  err.statusCode = 400;
  throw err;
}

/**
 * Factory for the submit-wishlist Lambda handler.
 * Accepts `{ participant, wishlist }` or `{ token, wishlist }`.
 *
 * @param {{ docClient?: { send: Function } }} [deps]
 */
function createHandler(deps = {}) {
  return async function handler(event) {
    try {
      const groupId = event?.pathParameters?.groupId;
      if (!groupId || typeof groupId !== 'string') {
        return jsonResponse(400, { error: 'Path parameter "groupId" is required.' });
      }

      const body = parseJsonBody(event);
      const wishlist = validateWishlist(body.wishlist);

      const docClient = deps.docClient || getDocClient();
      const { GetCommand, UpdateCommand } = getCommands();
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

      let participant;
      if (typeof body.token === 'string' && body.token.trim().length > 0) {
        const { Item: assignment } = await docClient.send(
          new GetCommand({
            TableName: assignmentsTable,
            Key: { token: body.token.trim() }
          })
        );
        if (!assignment || assignment.groupId !== groupId) {
          return jsonResponse(404, { error: 'Assignment token not found for this group.' });
        }
        participant = assignment.participant;
      } else if (typeof body.participant === 'string' && body.participant.trim().length > 0) {
        participant = body.participant.trim();
        if (!Array.isArray(group.participants) || !group.participants.includes(participant)) {
          return jsonResponse(404, { error: `Participant "${participant}" is not in this group.` });
        }
      } else {
        return jsonResponse(400, { error: 'Provide either "participant" or "token".' });
      }

      await docClient.send(
        new UpdateCommand({
          TableName: groupsTable,
          Key: { groupId },
          UpdateExpression: 'SET wishlists.#participant = :wishlist',
          ExpressionAttributeNames: {
            '#participant': participant
          },
          ExpressionAttributeValues: {
            ':wishlist': wishlist
          }
        })
      );

      return jsonResponse(200, {
        groupId,
        participant,
        wishlist
      });
    } catch (err) {
      if (err.statusCode === 400) {
        return jsonResponse(400, { error: err.message });
      }
      return jsonResponse(500, { error: 'Failed to submit wishlist.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
