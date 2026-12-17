'use strict';

const assert = require('node:assert/strict');

const BASE_URL = (process.env.API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function main() {
  console.log(`Running smoke test against ${BASE_URL} ...`);

  // 1. Create a group
  const created = await request('/groups', {
    method: 'POST',
    body: { name: 'Local Smoke Group', budget: 25 }
  });
  assert.equal(created.status, 201, `Expected 201 from POST /groups, got ${created.status}`);
  const { groupId, organizerToken } = created.data;
  assert.ok(groupId, 'groupId should be returned');
  assert.ok(organizerToken, 'organizerToken should be returned');
  console.log(`1. Created group ${groupId} (status ${created.status})`);

  // 2. Add 3 participants
  const added = await request(`/groups/${encodeURIComponent(groupId)}/participants`, {
    method: 'POST',
    headers: { 'x-organizer-token': organizerToken },
    body: { participants: ['Alice', 'Bob', 'Carol'] }
  });
  assert.equal(added.status, 200, `Expected 200 from add-participants, got ${added.status}`);
  assert.deepEqual(added.data.participants, ['Alice', 'Bob', 'Carol']);
  console.log(`2. Added 3 participants: ${added.data.participants.join(', ')}`);

  // 3. Run the draw with the organizer token
  const drawn = await request(`/groups/${encodeURIComponent(groupId)}/draw`, {
    method: 'POST',
    headers: { 'x-organizer-token': organizerToken }
  });
  assert.equal(drawn.status, 200, `Expected 200 from run-draw, got ${drawn.status}`);
  assert.equal(drawn.data.status, 'DRAWN');
  assert.deepEqual(Object.keys(drawn.data.tokens).sort(), ['Alice', 'Bob', 'Carol']);
  assert.equal('assignments' in drawn.data, false);
  const { tokens } = drawn.data;
  console.log(`3. Ran draw with organizer token (3 private tokens issued)`);

  // 4. Fetch one assignment with a participant token
  const aliceReveal = await request(`/assignments/${encodeURIComponent(tokens.Alice)}`);
  assert.equal(aliceReveal.status, 200, `Expected 200 from get-assignment, got ${aliceReveal.status}`);
  assert.equal(aliceReveal.data.participant, 'Alice');
  assert.ok(['Bob', 'Carol'].includes(aliceReveal.data.recipient));
  console.log(`4. Fetched Alice's assignment via participant token -> ${aliceReveal.data.recipient}`);

  // 5. Confirm a participant token is rejected on run-draw
  const rejectedDraw = await request(`/groups/${encodeURIComponent(groupId)}/draw`, {
    method: 'POST',
    headers: { 'x-organizer-token': tokens.Alice }
  });
  assert.equal(rejectedDraw.status, 403, `Expected 403 for participant token on run-draw, got ${rejectedDraw.status}`);
  console.log(`5. Confirmed participant token rejected on run-draw (status ${rejectedDraw.status}: ${rejectedDraw.data.error})`);

  // 6. Test a dropout redraw
  const dropout = await request(`/groups/${encodeURIComponent(groupId)}/dropout`, {
    method: 'POST',
    headers: { 'x-organizer-token': organizerToken },
    body: { participant: 'Bob' }
  });
  assert.equal(dropout.status, 200, `Expected 200 from dropout-redraw, got ${dropout.status}`);
  assert.equal(dropout.data.removedParticipant, 'Bob');
  assert.equal(dropout.data.remainingCount, 2);

  const bobAfter = await request(`/assignments/${encodeURIComponent(tokens.Bob)}`);
  assert.equal(bobAfter.status, 404, 'Dropped participant token should return 404');

  const aliceAfter = await request(`/assignments/${encodeURIComponent(tokens.Alice)}`);
  const carolAfter = await request(`/assignments/${encodeURIComponent(tokens.Carol)}`);
  assert.equal(aliceAfter.status, 200);
  assert.equal(carolAfter.status, 200);
  assert.equal(aliceAfter.data.recipient, 'Carol');
  assert.equal(carolAfter.data.recipient, 'Alice');
  console.log(
    `6. Dropout redraw for Bob succeeded (remainingCount=${dropout.data.remainingCount}, Alice->${aliceAfter.data.recipient}, Carol->${carolAfter.data.recipient}, Bob token->404)`
  );

  console.log('ALL SMOKE CHECKS PASSED');
}

main().catch((err) => {
  console.error('SMOKE TEST FAILED:', err);
  process.exitCode = 1;
});
