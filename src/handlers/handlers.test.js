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

describe('Secret Santa Lambda handlers (mocked DynamoDB)', () => {
  describe('create-group', () => {
    it('creates a group with name and budget', async () => {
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
      assert.ok(docClient.tables.get('SecretSantaGroups').has('group-1'));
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

  describe('add-participants', () => {
    it('adds unique participants and off-limits pairs', async () => {
      const { createGroup, addParticipants } = makeSuite();
      await createGroup({ body: JSON.stringify({ name: 'Office Party', budget: 30 }) });

      const res1 = await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol'],
          offLimits: [['Alice', 'Bob']]
        })
      });
      assert.equal(res1.statusCode, 200);
      assert.deepEqual(JSON.parse(res1.body), {
        groupId: 'group-1',
        participants: ['Alice', 'Bob', 'Carol'],
        offLimits: [['Alice', 'Bob']]
      });

      const res2 = await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({
          participants: ['Bob', 'Dave'],
          offLimits: [['Carol', 'Dave']]
        })
      });
      assert.equal(res2.statusCode, 200);
      assert.deepEqual(JSON.parse(res2.body), {
        groupId: 'group-1',
        participants: ['Alice', 'Bob', 'Carol', 'Dave'],
        offLimits: [['Alice', 'Bob'], ['Carol', 'Dave']]
      });
    });

    it('returns 404 when group does not exist and 400 on invalid payload', async () => {
      const { addParticipants } = makeSuite();
      const notFound = await addParticipants({
        pathParameters: { groupId: 'missing' },
        body: JSON.stringify({ participants: ['Alice'] })
      });
      assert.equal(notFound.statusCode, 404);

      const badBody = await addParticipants({
        pathParameters: { groupId: 'missing' },
        body: JSON.stringify({})
      });
      assert.equal(badBody.statusCode, 400);
    });
  });

  describe('run-draw, privacy, and get-assignment', () => {
    it('stores assignments keyed by random private token and never exposes full list', async () => {
      const { createGroup, addParticipants, runDraw, getAssignment, submitWishlist, docClient } =
        makeSuite();

      await createGroup({ body: JSON.stringify({ name: 'Friends', budget: 50 }) });
      await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol', 'Dave'],
          offLimits: [
            ['Alice', 'Bob'],
            ['Carol', 'Dave']
          ]
        })
      });
      await submitWishlist({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participant: 'Carol', wishlist: ['Coffee beans', 'Scarf'] })
      });

      const drawRes = await runDraw({ pathParameters: { groupId: 'group-1' } });
      assert.equal(drawRes.statusCode, 200);
      const drawBody = JSON.parse(drawRes.body);

      assert.equal(drawBody.status, 'DRAWN');
      assert.deepEqual(Object.keys(drawBody.tokens).sort(), ['Alice', 'Bob', 'Carol', 'Dave']);
      // Privacy: draw response contains NO recipients anywhere
      assert.equal('assignments' in drawBody, false);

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
      const rerunRes = await runDraw({ pathParameters: { groupId: 'group-1' } });
      assert.equal(rerunRes.statusCode, 409);

      const postAddRes = await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participants: ['Eve'] })
      });
      assert.equal(postAddRes.statusCode, 409);
    });

    it('returns a clear 400 error when no valid draw exists without writing assignments', async () => {
      const { createGroup, addParticipants, runDraw, docClient } = makeSuite();

      await createGroup({ body: JSON.stringify({ name: 'Impossible', budget: 15 }) });
      await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol'],
          offLimits: [['Alice', 'Bob']]
        })
      });

      const drawRes = await runDraw({ pathParameters: { groupId: 'group-1' } });
      assert.equal(drawRes.statusCode, 400);
      assert.match(JSON.parse(drawRes.body).error, /no valid secret santa draw exists/i);
      assert.equal(docClient.tables.get('SecretSantaAssignments').size, 0);
      assert.equal(docClient.tables.get('SecretSantaGroups').get('group-1').status, 'OPEN');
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

      await createGroup({ body: JSON.stringify({ name: 'Family', budget: 40 }) });
      await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participants: ['Alice', 'Bob'] })
      });
      const drawBody = JSON.parse(
        (await runDraw({ pathParameters: { groupId: 'group-1' } })).body
      );

      const wishRes = await submitWishlist({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({
          token: drawBody.tokens.Alice,
          wishlist: 'Board game'
        })
      });
      assert.equal(wishRes.statusCode, 200);
      assert.deepEqual(JSON.parse(wishRes.body), {
        groupId: 'group-1',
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

      await createGroup({ body: JSON.stringify({ name: 'Engineering', budget: 35 }) });
      await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participants: ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'] })
      });

      const drawBody = JSON.parse(
        (await runDraw({ pathParameters: { groupId: 'group-1' } })).body
      );
      const before = {};
      for (const p of ['Alice', 'Bob', 'Carol', 'Dave', 'Eve']) {
        const res = JSON.parse(
          (await getAssignment({ pathParameters: { token: drawBody.tokens[p] } })).body
        );
        before[p] = res.recipient;
      }

      const dropoutRes = await dropoutRedraw({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(dropoutRes.statusCode, 200);

      const dropoutBody = JSON.parse(dropoutRes.body);
      assert.deepEqual(dropoutBody, {
        groupId: 'group-1',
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

      await createGroup({ body: JSON.stringify({ name: 'Duo', budget: 20 }) });
      await addParticipants({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participants: ['Alice', 'Bob'] })
      });
      await runDraw({ pathParameters: { groupId: 'group-1' } });

      const res = await dropoutRedraw({
        pathParameters: { groupId: 'group-1' },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(res.statusCode, 400);
      assert.match(JSON.parse(res.body).error, /at least 2 remaining participants/i);
    });
  });
});
