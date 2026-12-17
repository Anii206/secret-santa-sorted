'use strict';

const crypto = require('node:crypto');
const { jsonResponse } = require('./http');

/**
 * Generates a cryptographically random organizer token.
 * @returns {string}
 */
function generateOrganizerToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Returns a SHA-256 hex digest of a token so raw organizer tokens are not stored in DynamoDB.
 * @param {string} token
 * @returns {string}
 */
function hashToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Extracts the organizer token from request headers (`x-organizer-token` or `Authorization: Bearer <token>`).
 * @param {{ headers?: Record<string, string | undefined> }} event
 * @returns {string | null}
 */
function extractOrganizerToken(event) {
  const headers = event && event.headers;
  if (!headers || typeof headers !== 'object') return null;

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'x-organizer-token' && typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'authorization' && typeof value === 'string') {
      const match = value.match(/^Bearer\s+(.+)$/i);
      if (match && match[1].trim().length > 0) {
        return match[1].trim();
      }
    }
  }

  return null;
}

/**
 * Constant-time comparison between a candidate token and the stored SHA-256 hash.
 * @param {string | null} providedToken
 * @param {string | undefined} expectedHash
 * @returns {boolean}
 */
function verifyOrganizerToken(providedToken, expectedHash) {
  if (typeof providedToken !== 'string' || typeof expectedHash !== 'string' || expectedHash.length === 0) {
    return false;
  }

  const providedBuf = Buffer.from(hashToken(providedToken), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Validates path groupId, organizer token header, group existence, and token match.
 * Returns `{ groupId, group }` on success or `{ errorResponse }` on failure.
 *
 * @param {{ event: object, docClient: { send: Function }, groupsTable: string, GetCommand: Function }} params
 */
async function requireOrganizerAccess({ event, docClient, groupsTable, GetCommand }) {
  const groupId = event?.pathParameters?.groupId;
  if (!groupId || typeof groupId !== 'string') {
    return { errorResponse: jsonResponse(400, { error: 'Path parameter "groupId" is required.' }) };
  }

  const providedToken = extractOrganizerToken(event);
  if (!providedToken) {
    return { errorResponse: jsonResponse(401, { error: 'Organizer token is required.' }) };
  }

  const { Item: group } = await docClient.send(
    new GetCommand({
      TableName: groupsTable,
      Key: { groupId }
    })
  );

  if (!group) {
    return { errorResponse: jsonResponse(404, { error: `Group "${groupId}" not found.` }) };
  }
  if (!verifyOrganizerToken(providedToken, group.organizerTokenHash)) {
    return { errorResponse: jsonResponse(403, { error: 'Invalid organizer token.' }) };
  }

  return { groupId, group };
}

module.exports = {
  generateOrganizerToken,
  hashToken,
  extractOrganizerToken,
  verifyOrganizerToken,
  requireOrganizerAccess
};
