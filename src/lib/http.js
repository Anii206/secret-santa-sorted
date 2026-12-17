'use strict';

/**
 * Formats an API Gateway HTTP API v2 JSON response.
 * @param {number} statusCode
 * @param {unknown} body
 * @returns {{ statusCode: number, headers: Record<string, string>, body: string }}
 */
function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify(body)
  };
}

/**
 * Parses a JSON request body from an API Gateway event.
 * Throws an error with statusCode 400 on missing or invalid JSON.
 * @param {{ body?: string | null, isBase64Encoded?: boolean }} event
 * @returns {Record<string, unknown>}
 */
function parseJsonBody(event) {
  if (!event || event.body === undefined || event.body === null || event.body === '') {
    const err = new Error('Request body is required.');
    err.statusCode = 400;
    throw err;
  }

  let raw = event.body;
  if (typeof raw === 'string' && event.isBase64Encoded) {
    raw = Buffer.from(raw, 'base64').toString('utf8');
  }

  let parsed;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      const err = new Error('Request body must be valid JSON.');
      err.statusCode = 400;
      throw err;
    }
  } else if (typeof raw === 'object') {
    parsed = raw;
  } else {
    const err = new Error('Request body must be a JSON object.');
    err.statusCode = 400;
    throw err;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const err = new Error('Request body must be a JSON object.');
    err.statusCode = 400;
    throw err;
  }

  return parsed;
}

module.exports = {
  jsonResponse,
  parseJsonBody
};
