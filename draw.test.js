'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { draw, redraw, getParticipantAssignment } = require('./draw');

function assertValidSecretSantaDraw(assignments, expectedParticipants, offLimits = [], symmetric = true) {
  const keys = Object.keys(assignments);
  assert.equal(keys.length, expectedParticipants.length, 'Should have an entry for every participant');
  assert.deepEqual([...keys].sort(), [...expectedParticipants].sort(), 'Keys should match participants');

  const recipients = new Set();
  for (const giver of expectedParticipants) {
    const recipient = assignments[giver];
    assert.equal(typeof recipient, 'string');
    assert.notEqual(recipient, giver, `${giver} must not draw themselves`);
    assert.ok(expectedParticipants.includes(recipient), `Recipient ${recipient} must be a participant`);
    assert.ok(!recipients.has(recipient), `Recipient ${recipient} must not be drawn more than once`);
    recipients.add(recipient);

    for (const rule of offLimits) {
      if (Array.isArray(rule)) {
        const [a, b] = rule;
        if (giver === a) assert.notEqual(recipient, b, `${a} must not draw off-limits ${b}`);
        if (symmetric && giver === b) assert.notEqual(recipient, a, `${b} must not draw off-limits ${a}`);
      } else {
        if (giver === rule.from) {
          assert.notEqual(recipient, rule.to, `${rule.from} must not draw off-limits ${rule.to}`);
        }
      }
    }
  }
}

describe('draw', () => {
  describe('normal cases', () => {
    it('assigns every participant a unique recipient without self-draws', () => {
      const participants = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'];
      const result = draw(participants);
      assertValidSecretSantaDraw(result, participants);
    });

    it('handles the minimum group size of 2 participants', () => {
      const result = draw(['Alice', 'Bob']);
      assert.deepEqual(result, { Alice: 'Bob', Bob: 'Alice' });
    });

    it('respects symmetric off-limits pairs across many runs', () => {
      const participants = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve', 'Frank'];
      const offLimits = [
        ['Alice', 'Bob'],
        ['Carol', 'Dave'],
        ['Eve', 'Frank']
      ];

      for (let i = 0; i < 50; i++) {
        const result = draw(participants, offLimits);
        assertValidSecretSantaDraw(result, participants, offLimits, true);
      }
    });

    it('supports directed exclusions via { from, to } and symmetric: false', () => {
      const participants = ['Alice', 'Bob', 'Carol'];
      // With 3 people, symmetric ['Alice', 'Bob'] is impossible,
      // but directed Alice ->/-> Bob leaves valid cycle Alice -> Carol -> Bob -> Alice.
      const directedObjResult = draw(participants, [{ from: 'Alice', to: 'Bob' }]);
      assert.deepEqual(directedObjResult, {
        Alice: 'Carol',
        Carol: 'Bob',
        Bob: 'Alice'
      });

      const nonSymmetricResult = draw(participants, [['Alice', 'Bob']], { symmetric: false });
      assert.deepEqual(nonSymmetricResult, {
        Alice: 'Carol',
        Carol: 'Bob',
        Bob: 'Alice'
      });
    });

    it('ignores off-limits pairs involving people not in the draw', () => {
      const participants = ['Alice', 'Bob', 'Carol'];
      const offLimits = [['Alice', 'Ghost']];
      const result = draw(participants, offLimits);
      assertValidSecretSantaDraw(result, participants, offLimits);
    });

    it('finds a valid draw in tightly constrained graphs without failing or hanging', () => {
      // Only one valid cycle exists: Alice -> Bob -> Carol -> Dave -> Alice
      const participants = ['Alice', 'Bob', 'Carol', 'Dave'];
      const offLimits = [
        ['Alice', 'Carol'],
        { from: 'Alice', to: 'Dave' },
        { from: 'Bob', to: 'Alice' },
        { from: 'Bob', to: 'Dave' },
        { from: 'Carol', to: 'Alice' },
        { from: 'Carol', to: 'Bob' },
        { from: 'Dave', to: 'Bob' },
        { from: 'Dave', to: 'Carol' }
      ];

      const result = draw(participants, offLimits);
      assert.deepEqual(result, {
        Alice: 'Bob',
        Bob: 'Carol',
        Carol: 'Dave',
        Dave: 'Alice'
      });
    });

    it('produces varied assignments across runs when multiple valid draws exist', () => {
      const participants = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve', 'Frank'];
      const seen = new Set();
      for (let i = 0; i < 20; i++) {
        seen.add(JSON.stringify(draw(participants)));
      }
      assert.ok(seen.size > 1, 'Expected randomized draws to produce more than one distinct assignment');
    });
  });

  describe('impossible and invalid cases', () => {
    it('throws a clear error when fewer than 2 participants are provided', () => {
      assert.throws(() => draw([]), /at least 2 participants/i);
      assert.throws(() => draw(['Alice']), /at least 2 participants/i);
    });

    it('throws a clear error on duplicate or invalid participants', () => {
      assert.throws(() => draw(['Alice', 'Alice']), /duplicate/i);
      assert.throws(() => draw(['Alice', '']), /non-empty string/i);
      assert.throws(() => draw('Alice'), /array/i);
    });

    it('throws a clear error when 2 participants are off-limits to each other', () => {
      assert.throws(
        () => draw(['Alice', 'Bob'], [['Alice', 'Bob']]),
        /no valid secret santa draw exists/i
      );
    });

    it('throws a clear error for 3 participants with 1 symmetric off-limits pair', () => {
      assert.throws(
        () => draw(['Alice', 'Bob', 'Carol'], [['Alice', 'Bob']]),
        /no valid secret santa draw exists/i
      );
    });

    it('throws a clear error immediately on Hall marriage obstruction (never loops forever)', () => {
      // Alice, Bob, Carol are mutually off-limits -> all 3 can only draw Dave.
      const participants = ['Alice', 'Bob', 'Carol', 'Dave'];
      const offLimits = [
        ['Alice', 'Bob'],
        ['Alice', 'Carol'],
        ['Bob', 'Carol']
      ];

      const start = Date.now();
      assert.throws(() => draw(participants, offLimits), /no valid secret santa draw exists/i);
      const elapsedMs = Date.now() - start;
      assert.ok(elapsedMs < 200, `Expected fast termination, took ${elapsedMs}ms`);
    });

    it('throws a clear error when one person has no eligible recipients', () => {
      const participants = ['Alice', 'Bob', 'Carol', 'Dave'];
      const offLimits = [
        ['Alice', 'Bob'],
        ['Alice', 'Carol'],
        ['Alice', 'Dave']
      ];

      assert.throws(() => draw(participants, offLimits), /no eligible recipients/i);
    });
  });

  describe('privacy rule', () => {
    it('returns only the requesting participant assignment and never the full list', () => {
      const participants = ['Alice', 'Bob', 'Carol', 'Dave'];
      const assignments = draw(participants);

      const reveal = getParticipantAssignment(assignments, 'Alice');
      assert.deepEqual(Object.keys(reveal).sort(), ['participant', 'recipient']);
      assert.equal(reveal.participant, 'Alice');
      assert.equal(reveal.recipient, assignments.Alice);

      // Even if a caller only wants to peek for an organizer, only that person's target is returned
      const organizerReveal = getParticipantAssignment(assignments, 'Bob');
      assert.deepEqual(organizerReveal, { participant: 'Bob', recipient: assignments.Bob });
      assert.equal('Alice' in organizerReveal, false);
      assert.equal('Carol' in organizerReveal, false);
    });

    it('throws a clear error when requesting an assignment for a non-participant', () => {
      const assignments = draw(['Alice', 'Bob', 'Carol']);
      assert.throws(() => getParticipantAssignment(assignments, 'Mallory'), /not part of this draw/i);
    });
  });

  describe('dropout handling (redraw)', () => {
    it('removes the dropout and reassigns only the person who had them when possible', () => {
      const initial = {
        Alice: 'Bob',
        Bob: 'Carol',
        Carol: 'Dave',
        Dave: 'Eve',
        Eve: 'Alice'
      };
      const snapshot = { ...initial };

      const updated = redraw(initial, 'Bob');

      // Does not mutate original assignments
      assert.deepEqual(initial, snapshot);

      // Dropped person is completely removed
      assert.equal('Bob' in updated, false);
      assert.equal(Object.values(updated).includes('Bob'), false);

      // Only Alice (who had Bob) changed to Carol (whom Bob had); everyone else is unchanged
      assert.equal(updated.Alice, 'Carol');
      assert.equal(updated.Carol, 'Dave');
      assert.equal(updated.Dave, 'Eve');
      assert.equal(updated.Eve, 'Alice');

      assertValidSecretSantaDraw(updated, ['Alice', 'Carol', 'Dave', 'Eve']);
    });

    it('resolves a dropout from a 2-cycle with minimal reassignment', () => {
      const initial = {
        Alice: 'Bob',
        Bob: 'Alice',
        Carol: 'Dave',
        Dave: 'Carol'
      };

      const updated = redraw(initial, 'Bob');

      assert.equal('Bob' in updated, false);
      assertValidSecretSantaDraw(updated, ['Alice', 'Carol', 'Dave']);

      // At least one of Carol or Dave kept their original assignment (minimum 2 changes)
      const unchangedCount = ['Carol', 'Dave'].filter((p) => updated[p] === initial[p]).length;
      assert.equal(unchangedCount, 1);
    });

    it('minimally adjusts assignments when direct patch violates off-limits', () => {
      const initial = {
        Alice: 'Bob',
        Bob: 'Carol',
        Carol: 'Dave',
        Dave: 'Eve',
        Eve: 'Alice'
      };
      // Alice cannot directly take Carol (who Bob had)
      const offLimits = [['Alice', 'Carol']];

      const updated = redraw(initial, 'Bob', offLimits);

      assert.equal('Bob' in updated, false);
      assertValidSecretSantaDraw(updated, ['Alice', 'Carol', 'Dave', 'Eve'], offLimits);

      // Carol -> Dave and Eve -> Alice can both remain unchanged; only Alice and Dave change
      const unchanged = ['Carol', 'Dave', 'Eve'].filter((p) => updated[p] === initial[p]);
      assert.equal(unchanged.length, 2);
      assert.equal(updated.Carol, 'Dave');
      assert.equal(updated.Eve, 'Alice');
    });

    it('never exposes who had whom before in the redraw output or errors', () => {
      const initial = {
        Alice: 'Bob',
        Bob: 'Carol',
        Carol: 'Dave',
        Dave: 'Alice'
      };

      const updated = redraw(initial, 'Bob');
      assert.deepEqual(Object.keys(updated).sort(), ['Alice', 'Carol', 'Dave']);
      for (const value of Object.values(updated)) {
        assert.equal(typeof value, 'string');
      }

      // Impossible dropout error must not leak prior pairings
      const impossible = { Alice: 'Bob', Bob: 'Carol', Carol: 'Alice' };
      assert.throws(
        () => redraw(impossible, 'Bob', [['Alice', 'Carol']]),
        (err) => {
          assert.match(err.message, /no valid secret santa redraw exists/i);
          assert.doesNotMatch(err.message, /Alice.*Carol|Carol.*Alice|Alice.*Bob|Bob.*Carol/);
          return true;
        }
      );
    });

    it('throws a clear error if dropout leaves fewer than 2 participants', () => {
      const initial = { Alice: 'Bob', Bob: 'Alice' };
      assert.throws(() => redraw(initial, 'Bob'), /at least 2 remaining participants/i);
    });

    it('throws a clear error if dropout leaves an impossible off-limits graph', () => {
      const initial = {
        Alice: 'Bob',
        Bob: 'Carol',
        Carol: 'Dave',
        Dave: 'Alice'
      };
      const offLimits = [['Alice', 'Carol']];

      // Removing Bob leaves 3 people (Alice, Carol, Dave) with symmetric Alice <-> Carol off-limits: impossible
      const start = Date.now();
      assert.throws(() => redraw(initial, 'Bob', offLimits), /no valid secret santa redraw exists/i);
      assert.ok(Date.now() - start < 200);
    });

    it('throws a clear error if droppedParticipant is not in the current draw', () => {
      const initial = draw(['Alice', 'Bob', 'Carol']);
      assert.throws(() => redraw(initial, 'Mallory'), /not part of the current draw/i);
    });
  });
});
