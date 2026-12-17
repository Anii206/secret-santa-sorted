'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { createHandler: createGroupHandler } = require('./create-group');
const { createHandler: createAddParticipantsHandler } = require('./add-participants');
const { createHandler: createRunDrawHandler } = require('./run-draw');
const { createHandler: createGetAssignmentHandler } = require('./get-assignment');
const { createHandler: createSubmitWishlistHandler } = require('./submit-wishlist');
const { createHandler: createDropoutRedrawHandler } = require('./dropout-redraw');

/**
 * In-memory DynamoDB DocumentClient mock supporting the commands used by handlers.
 */
function createMockDynamoClient() {
  const tables = new Map([
    ['SecretSantaGroups', new Map()],
    ['SecretSantaAssignments', new Map()]
  ]);

  function getTable(name) {
    if (!tables.has(name)) {
      tables.set(name, new Map());
    }
    return tables.get(name);
  }

  function keyOf(tableName, keyObj) {
    if (tableName === 'SecretSantaGroups') return keyObj.groupId;
    if (tableName === 'SecretSantaAssignments') return keyObj.token;
    return JSON.stringify(keyObj);
  }

  return {
    tables,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;
      const table = getTable(input.TableName);

      if (name === 'PutCommand') {
        const k = keyOf(input.TableName, input.Item);
        if (input.ConditionExpression === 'attribute_not_exists(groupId)' && table.has(k)) {
          const err = new Error('ConditionalCheckFailedException');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        table.set(k, structuredClone(input.Item));
        return {};
      }

      if (name === 'GetCommand') {
        const k = keyOf(input.TableName, input.Key);
        const item = table.get(k);
        return { Item: item ? structuredClone(item) : undefined };
      }

      if (name === 'DeleteCommand') {
        const k = keyOf(input.TableName, input.Key);
        table.delete(k);
        return {};
      }

      if (name === 'QueryCommand') {
        const groupId = input.ExpressionAttributeValues[':groupId'];
        const items = [];
        for (const item of table.values()) {
          if (item.groupId === groupId) {
            items.push(structuredClone(item));
          }
        }
        return { Items: items };
      }

      if (name === 'UpdateCommand') {
        const k = keyOf(input.TableName, input.Key);
        const existing = table.get(k);
        if (!existing) {
          throw new Error(`Item not found for update: ${k}`);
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
          throw new Error(`Unsupported mock UpdateExpression: ${expr}`);
        }

        table.set(k, updated);
        return {};
      }

      throw new Error(`Unsupported mock command: ${name}`);
    }
  };
}

function makeSuite() {
  const docClient = createMockDynamoClient();
  let idCounter = 0;
  return {
    docClient,
    createGroup: createGroupHandler({
      docClient,
      generateId: () => `group-${++idCounter}`
    }),
    addParticipants: createAddParticipantsHandler({ docClient }),
    runDraw: createRunDrawHandler({ docClient }),
    getAssignment: createGetAssignmentHandler({ docClient }),
    submitWishlist: createSubmitWishlistHandler({ docClient }),
    dropoutRedraw: createDropoutRedrawHandler({ docClient })
  };
}

async function createTestGroup(createGroup, name = 'Winter Hacks 2026', budget = 25) {
  const res = await createGroup({
    body: JSON.stringify({ name, budget })
  });
  return JSON.parse(res.body);
}

describe('Secret Santa Lambda handlers (mocked DynamoDB)', () => {
  describe('create-group', () => {
    it('creates a group with name, budget, and one-time organizer token', async () => {
      const { createGroup, docClient } = makeSuite();
      const res = await createGroup({
        body: JSON.stringify({ name: 'Winter Hacks 2026', budget: 25 })
      });

      assert.equal(res.statusCode, 201);
      const body = JSON.parse(res.body);
      assert.equal(body.groupId, 'group-1');
      assert.equal(body.name, 'Winter Hacks 2026');
      assert.equal(body.budget, 25);
      assert.equal(body.status, 'OPEN');
      assert.equal(typeof body.organizerToken, 'string');
      assert.ok(body.organizerToken.length >= 20);

      const stored = docClient.tables.get('SecretSantaGroups').get('group-1');
      assert.ok(stored);
      assert.equal('organizerToken' in stored, false);
      assert.equal(typeof stored.organizerTokenHash, 'string');
      assert.notEqual(stored.organizerTokenHash, body.organizerToken);
    });

    it('rejects invalid name, invalid budget, or malformed JSON', async () => {
      const { createGroup } = makeSuite();

      const badName = await createGroup({ body: JSON.stringify({ name: '  ', budget: 20 }) });
      assert.equal(badName.statusCode, 400);

      const badBudget = await createGroup({ body: JSON.stringify({ name: 'Team', budget: -5 }) });
      assert.equal(badBudget.statusCode, 400);

      const badJson = await createGroup({ body: '{not json' });
      assert.equal(badJson.statusCode, 400);
    });
  });

  describe('organizer token authorization', () => {
    it('rejects add-participants without an organizer token', async () => {
      const { createGroup, addParticipants } = makeSuite();
      const { groupId } = await createTestGroup(createGroup);

      const res = await addParticipants({
        pathParameters: { groupId },
        body: JSON.stringify({ participants: ['Alice', 'Bob'] })
      });
      assert.equal(res.statusCode, 401);
      assert.match(JSON.parse(res.body).error, /organizer token is required/i);
    });

    it('rejects a participant token on add-participants', async () => {
      const { createGroup, addParticipants, runDraw } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup);

      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol'] })
      });
      const drawRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      const { tokens } = JSON.parse(drawRes.body);

      const res = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': tokens.Alice },
        body: JSON.stringify({ participants: ['Dave'] })
      });
      assert.equal(res.statusCode, 403);
      assert.match(JSON.parse(res.body).error, /invalid organizer token/i);
    });

    it('rejects run-draw without an organizer token', async () => {
      const { createGroup, addParticipants, runDraw } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup);

      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol'] })
      });

      const res = await runDraw({ pathParameters: { groupId } });
      assert.equal(res.statusCode, 401);
      assert.match(JSON.parse(res.body).error, /organizer token is required/i);
    });

    it('rejects dropout-redraw without an organizer token', async () => {
      const { createGroup, addParticipants, runDraw, dropoutRedraw } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup);

      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol'] })
      });
      await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });

      const res = await dropoutRedraw({
        pathParameters: { groupId },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(res.statusCode, 401);
      assert.match(JSON.parse(res.body).error, /organizer token is required/i);
    });

    it('rejects a participant token on organizer endpoints', async () => {
      const { createGroup, addParticipants, runDraw, dropoutRedraw } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup);

      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol'] })
      });

      const drawRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      const { tokens } = JSON.parse(drawRes.body);
      const participantToken = tokens.Alice;

      // Participant token rejected on add-participants
      const addWithParticipant = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': participantToken },
        body: JSON.stringify({ participants: ['Dave'] })
      });
      assert.equal(addWithParticipant.statusCode, 403);
      assert.match(JSON.parse(addWithParticipant.body).error, /invalid organizer token/i);

      // Participant token rejected on run-draw (both header styles)
      const drawWithParticipant = await runDraw({
        pathParameters: { groupId },
        headers: { authorization: `Bearer ${participantToken}` }
      });
      assert.equal(drawWithParticipant.statusCode, 403);
      assert.match(JSON.parse(drawWithParticipant.body).error, /invalid organizer token/i);

      // Participant token rejected on dropout-redraw
      const dropoutWithParticipant = await dropoutRedraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': participantToken },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(dropoutWithParticipant.statusCode, 403);
      assert.match(JSON.parse(dropoutWithParticipant.body).error, /invalid organizer token/i);
    });
  });

  describe('add-participants', () => {
    it('adds unique participants and off-limits pairs', async () => {
      const { createGroup, addParticipants } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Office Party', 30);

      const res1 = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol'],
          offLimits: [['Alice', 'Bob']]
        })
      });
      assert.equal(res1.statusCode, 200);
      assert.deepEqual(JSON.parse(res1.body), {
        groupId,
        participants: ['Alice', 'Bob', 'Carol'],
        offLimits: [['Alice', 'Bob']]
      });

      const res2 = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          participants: ['Bob', 'Dave'],
          offLimits: [['Carol', 'Dave']]
        })
      });
      assert.equal(res2.statusCode, 200);
      assert.deepEqual(JSON.parse(res2.body), {
        groupId,
        participants: ['Alice', 'Bob', 'Carol', 'Dave'],
        offLimits: [['Alice', 'Bob'], ['Carol', 'Dave']]
      });

      const res3 = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          offLimits: [['Alice', 'Bob']],
          replaceOffLimits: true
        })
      });
      assert.equal(res3.statusCode, 200);
      assert.deepEqual(JSON.parse(res3.body), {
        groupId,
        participants: ['Alice', 'Bob', 'Carol', 'Dave'],
        offLimits: [['Alice', 'Bob']]
      });
    });

    it('returns 404 when group does not exist and 400 on invalid payload', async () => {
      const { createGroup, addParticipants } = makeSuite();
      const { groupId, organizerToken } = await createTestGroup(createGroup);

      const notFound = await addParticipants({
        pathParameters: { groupId: 'missing' },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice'] })
      });
      assert.equal(notFound.statusCode, 404);

      const badBody = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({})
      });
      assert.equal(badBody.statusCode, 400);
    });
  });

  describe('run-draw, privacy, and get-assignment', () => {
    it('stores assignments keyed by random private token and never exposes full list', async () => {
      const { createGroup, addParticipants, runDraw, getAssignment, submitWishlist, docClient } =
        makeSuite();

      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Friends', 50);
      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol', 'Dave'],
          offLimits: [
            ['Alice', 'Bob'],
            ['Carol', 'Dave']
          ]
        })
      });
      await submitWishlist({
        pathParameters: { groupId },
        body: JSON.stringify({ participant: 'Carol', wishlist: ['Coffee beans', 'Scarf'] })
      });

      const drawRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      assert.equal(drawRes.statusCode, 200);
      const drawBody = JSON.parse(drawRes.body);

      assert.equal(drawBody.status, 'DRAWN');
      assert.deepEqual(Object.keys(drawBody.tokens).sort(), ['Alice', 'Bob', 'Carol', 'Dave']);
      // Privacy: draw response contains NO recipients and never repeats organizerToken
      assert.equal('assignments' in drawBody, false);
      assert.equal('organizerToken' in drawBody, false);

      // Assignments table is keyed by private token
      const storedTokens = docClient.tables.get('SecretSantaAssignments');
      assert.equal(storedTokens.size, 4);
      const uniqueTokens = new Set(Object.values(drawBody.tokens));
      assert.equal(uniqueTokens.size, 4);

      // Each participant reveals ONLY their own assignment via their private token
      const revealedRecipients = new Set();
      for (const participant of ['Alice', 'Bob', 'Carol', 'Dave']) {
        const token = drawBody.tokens[participant];
        const revealRes = await getAssignment({ pathParameters: { token } });
        assert.equal(revealRes.statusCode, 200);

        const revealBody = JSON.parse(revealRes.body);
        assert.deepEqual(Object.keys(revealBody).sort(), [
          'budget',
          'groupId',
          'groupName',
          'participant',
          'recipient',
          'recipientWishlist'
        ]);
        assert.equal(revealBody.participant, participant);
        assert.notEqual(revealBody.recipient, participant);
        revealedRecipients.add(revealBody.recipient);

        if (revealBody.recipient === 'Carol') {
          assert.deepEqual(revealBody.recipientWishlist, ['Coffee beans', 'Scarf']);
        }
      }
      assert.equal(revealedRecipients.size, 4);

      // Off-limits respected
      const aliceRes = JSON.parse(
        (await getAssignment({ pathParameters: { token: drawBody.tokens.Alice } })).body
      );
      assert.notEqual(aliceRes.recipient, 'Bob');
      const carolRes = JSON.parse(
        (await getAssignment({ pathParameters: { token: drawBody.tokens.Carol } })).body
      );
      assert.notEqual(carolRes.recipient, 'Dave');

      // Cannot re-run draw or add participants after draw
      const rerunRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      assert.equal(rerunRes.statusCode, 409);

      const postAddRes = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Eve'] })
      });
      assert.equal(postAddRes.statusCode, 409);
    });

    it('returns a clear 400 error when no valid draw exists without writing assignments', async () => {
      const { createGroup, addParticipants, runDraw, docClient } = makeSuite();

      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Impossible', 15);
      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol'],
          offLimits: [['Alice', 'Bob']]
        })
      });

      const drawRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      assert.equal(drawRes.statusCode, 400);
      assert.match(JSON.parse(drawRes.body).error, /no valid secret santa draw exists/i);
      assert.equal(docClient.tables.get('SecretSantaAssignments').size, 0);
      assert.equal(docClient.tables.get('SecretSantaGroups').get(groupId).status, 'OPEN');
    });

    it('returns 404 for unknown reveal token', async () => {
      const { getAssignment } = makeSuite();
      const res = await getAssignment({ pathParameters: { token: 'invalid-token' } });
      assert.equal(res.statusCode, 404);
    });
  });

  describe('submit-wishlist', () => {
    it('accepts wishlist submission via private token after draw', async () => {
      const { createGroup, addParticipants, runDraw, submitWishlist, getAssignment } = makeSuite();

      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Family', 40);
      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob'] })
      });
      const drawBody = JSON.parse(
        (
          await runDraw({
            pathParameters: { groupId },
            headers: { 'x-organizer-token': organizerToken }
          })
        ).body
      );

      const wishRes = await submitWishlist({
        pathParameters: { groupId },
        body: JSON.stringify({
          token: drawBody.tokens.Alice,
          wishlist: 'Board game'
        })
      });
      assert.equal(wishRes.statusCode, 200);
      assert.deepEqual(JSON.parse(wishRes.body), {
        groupId,
        participant: 'Alice',
        wishlist: 'Board game'
      });

      const bobReveal = JSON.parse(
        (await getAssignment({ pathParameters: { token: drawBody.tokens.Bob } })).body
      );
      assert.equal(bobReveal.recipient, 'Alice');
      assert.equal(bobReveal.recipientWishlist, 'Board game');
    });
  });

  describe('dropout-redraw', () => {
    it('removes dropout, reassigns only affected participants when possible, and hides history', async () => {
      const { createGroup, addParticipants, runDraw, getAssignment, dropoutRedraw, docClient } =
        makeSuite();

      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Engineering', 35);
      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'] })
      });

      const drawBody = JSON.parse(
        (
          await runDraw({
            pathParameters: { groupId },
            headers: { 'x-organizer-token': organizerToken }
          })
        ).body
      );
      const before = {};
      for (const p of ['Alice', 'Bob', 'Carol', 'Dave', 'Eve']) {
        const res = JSON.parse(
          (await getAssignment({ pathParameters: { token: drawBody.tokens[p] } })).body
        );
        before[p] = res.recipient;
      }

      const dropoutRes = await dropoutRedraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(dropoutRes.statusCode, 200);

      const dropoutBody = JSON.parse(dropoutRes.body);
      assert.deepEqual(dropoutBody, {
        groupId,
        status: 'DRAWN',
        removedParticipant: 'Bob',
        remainingCount: 4
      });
      // Never exposes who had whom before or any assignments
      assert.equal('assignments' in dropoutBody, false);
      assert.equal('previous' in dropoutBody, false);

      // Dropped participant's token is invalidated
      const droppedTokenRes = await getAssignment({ pathParameters: { token: drawBody.tokens.Bob } });
      assert.equal(droppedTokenRes.statusCode, 404);
      assert.equal(docClient.tables.get('SecretSantaAssignments').size, 4);

      // Remaining participants see valid assignments; only whoever had Bob changed (unless 2-cycle)
      const remaining = ['Alice', 'Carol', 'Dave', 'Eve'];
      const after = {};
      for (const p of remaining) {
        const res = JSON.parse(
          (await getAssignment({ pathParameters: { token: drawBody.tokens[p] } })).body
        );
        after[p] = res.recipient;
        assert.notEqual(res.recipient, p);
        assert.notEqual(res.recipient, 'Bob');
      }
      assert.equal(new Set(Object.values(after)).size, 4);

      const changedCount = remaining.filter((p) => before[p] !== after[p]).length;
      const wasTwoCycle = before[before.Bob] === 'Bob';
      assert.equal(changedCount, wasTwoCycle ? 2 : 1);
    });

    it('returns 400 if dropout leaves fewer than 2 participants or impossible constraints', async () => {
      const { createGroup, addParticipants, runDraw, dropoutRedraw } = makeSuite();

      const { groupId, organizerToken } = await createTestGroup(createGroup, 'Duo', 20);
      await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participants: ['Alice', 'Bob'] })
      });
      await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });

      const res = await dropoutRedraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(res.statusCode, 400);
      assert.match(JSON.parse(res.body).error, /at least 2 remaining participants/i);
    });
  });
});
