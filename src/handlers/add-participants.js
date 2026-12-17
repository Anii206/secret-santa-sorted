'use strict';

const { getDocClient, getCommands, getTableNames } = require('../lib/dynamo');
const { jsonResponse, parseJsonBody } = require('../lib/http');

function validateNewParticipants(participants) {
  if (!Array.isArray(participants)) {
    const err = new Error('"participants" must be an array of non-empty strings.');
    err.statusCode = 400;
    throw err;
  }
  const normalized = [];
  for (const person of participants) {
    if (typeof person !== 'string' || person.trim().length === 0) {
      const err = new Error('Every participant must be a non-empty string.');
      err.statusCode = 400;
      throw err;
    }
    normalized.push(person.trim());
  }
  return normalized;
}

function validateNewOffLimits(offLimits) {
  if (!Array.isArray(offLimits)) {
    const err = new Error('"offLimits" must be an array.');
    err.statusCode = 400;
    throw err;
  }
  const normalized = [];
  for (const entry of offLimits) {
    if (
      Array.isArray(entry) &&
      entry.length === 2 &&
      typeof entry[0] === 'string' &&
      typeof entry[1] === 'string' &&
      entry[0].trim().length > 0 &&
      entry[1].trim().length > 0
    ) {
      normalized.push([entry[0].trim(), entry[1].trim()]);
    } else if (
      entry &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      typeof entry.from === 'string' &&
      typeof entry.to === 'string' &&
      entry.from.trim().length > 0 &&
      entry.to.trim().length > 0
    ) {
      normalized.push({ from: entry.from.trim(), to: entry.to.trim() });
    } else {
      const err = new Error('Each off-limits entry must be [personA, personB] or { from, to }.');
      err.statusCode = 400;
      throw err;
    }
  }
  return normalized;
}

/**
 * Factory for the add-participants Lambda handler.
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
      if (body.participants === undefined && body.offLimits === undefined) {
        return jsonResponse(400, { error: 'Provide "participants" and/or "offLimits" to add.' });
      }

      const newParticipants = body.participants !== undefined ? validateNewParticipants(body.participants) : [];
      const newOffLimits = body.offLimits !== undefined ? validateNewOffLimits(body.offLimits) : [];

      const docClient = deps.docClient || getDocClient();
      const { GetCommand, UpdateCommand } = getCommands();
      const { groupsTable } = getTableNames();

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
        return jsonResponse(409, { error: 'Cannot modify participants or off-limits after the draw has been run.' });
      }

      const mergedParticipants = [...(group.participants || [])];
      const seen = new Set(mergedParticipants);
      for (const person of newParticipants) {
        if (!seen.has(person)) {
          seen.add(person);
          mergedParticipants.push(person);
        }
      }

      const mergedOffLimits = [...(group.offLimits || []), ...newOffLimits];

      await docClient.send(
        new UpdateCommand({
          TableName: groupsTable,
          Key: { groupId },
          UpdateExpression: 'SET participants = :participants, offLimits = :offLimits',
          ExpressionAttributeValues: {
            ':participants': mergedParticipants,
            ':offLimits': mergedOffLimits
          }
        })
      );

      return jsonResponse(200, {
        groupId,
        participants: mergedParticipants,
        offLimits: mergedOffLimits
      });
    } catch (err) {
      if (err.statusCode === 400) {
        return jsonResponse(400, { error: err.message });
      }
      return jsonResponse(500, { error: 'Failed to update participants and off-limits.' });
    }
  };
}

module.exports = {
  createHandler,
  handler: createHandler()
};
