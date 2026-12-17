'use strict';

/**
 * Validates and normalizes the participant list.
 * @param {string[]} participants
 * @returns {string[]}
 */
function validateParticipants(participants) {
  if (!Array.isArray(participants)) {
    throw new Error('Participants must be an array of non-empty strings.');
  }

  const seen = new Set();
  for (const person of participants) {
    if (typeof person !== 'string' || person.trim().length === 0) {
      throw new Error('Every participant must be a non-empty string.');
    }
    if (seen.has(person)) {
      throw new Error(`Duplicate participant "${person}" is not allowed.`);
    }
    seen.add(person);
  }

  if (participants.length < 2) {
    throw new Error('At least 2 participants are required for a Secret Santa draw.');
  }

  return [...participants];
}

/**
 * Builds a directed adjacency set of forbidden (giver -> recipient) pairs.
 * Pairs like ['Alice', 'Bob'] are treated as symmetric by default unless
 * `options.symmetric === false`. Objects `{ from, to }` are always directed.
 *
 * @param {Array<[string, string] | { from: string, to: string }>} offLimits
 * @param {boolean} symmetric
 * @returns {Map<string, Set<string>>}
 */
function buildForbiddenMap(offLimits = [], symmetric = true) {
  if (!Array.isArray(offLimits)) {
    throw new Error('offLimits must be an array.');
  }

  const forbidden = new Map();

  function addEdge(from, to) {
    let blocked = forbidden.get(from);
    if (!blocked) {
      blocked = new Set();
      forbidden.set(from, blocked);
    }
    blocked.add(to);
  }

  for (const entry of offLimits) {
    if (Array.isArray(entry)) {
      if (
        entry.length !== 2 ||
        typeof entry[0] !== 'string' ||
        typeof entry[1] !== 'string' ||
        entry[0].trim().length === 0 ||
        entry[1].trim().length === 0
      ) {
        throw new Error('Each off-limits pair must be a 2-element array of non-empty strings.');
      }
      addEdge(entry[0], entry[1]);
      if (symmetric) {
        addEdge(entry[1], entry[0]);
      }
    } else if (entry && typeof entry === 'object') {
      if (
        typeof entry.from !== 'string' ||
        typeof entry.to !== 'string' ||
        entry.from.trim().length === 0 ||
        entry.to.trim().length === 0
      ) {
        throw new Error('Each directed off-limits object must have non-empty string "from" and "to" fields.');
      }
      addEdge(entry.from, entry.to);
    } else {
      throw new Error('Invalid off-limits entry; expected [personA, personB] or { from, to }.');
    }
  }

  return forbidden;
}

/**
 * Checks whether giver is forbidden from drawing recipient.
 * @param {Map<string, Set<string>>} forbidden
 * @param {string} giver
 * @param {string} recipient
 * @returns {boolean}
 */
function isForbidden(forbidden, giver, recipient) {
  if (giver === recipient) return true;
  const blocked = forbidden.get(giver);
  return blocked ? blocked.has(recipient) : false;
}

/**
 * Fisher-Yates shuffle returning a new array.
 * @template T
 * @param {T[]} items
 * @param {() => number} rng
 * @returns {T[]}
 */
function shuffle(items, rng) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Kuhn's DFS augmenting path search for bipartite perfect matching.
 * @param {string} giver
 * @param {Map<string, string[]>} candidates
 * @param {Map<string, string>} matchToGiver
 * @param {Set<string>} visitedRecipients
 * @returns {boolean}
 */
function tryAugment(giver, candidates, matchToGiver, visitedRecipients) {
  const allowed = candidates.get(giver);
  for (const recipient of allowed) {
    if (visitedRecipients.has(recipient)) continue;
    visitedRecipients.add(recipient);

    const existingGiver = matchToGiver.get(recipient);
    if (existingGiver === undefined || tryAugment(existingGiver, candidates, matchToGiver, visitedRecipients)) {
      matchToGiver.set(recipient, giver);
      return true;
    }
  }
  return false;
}

/**
 * Validates that an assignments object is a proper Secret Santa map.
 * @param {Record<string, string>} assignments
 * @param {string[]} people
 * @param {Map<string, Set<string>>} forbidden
 */
function assertValidAssignments(assignments, people, forbidden) {
  const seenRecipients = new Set();
  for (const giver of people) {
    const recipient = assignments[giver];
    if (typeof recipient !== 'string' || isForbidden(forbidden, giver, recipient)) {
      throw new Error('Internal validation failed: invalid Secret Santa assignment produced.');
    }
    if (seenRecipients.has(recipient)) {
      throw new Error('Internal validation failed: duplicate recipient in Secret Santa assignment.');
    }
    seenRecipients.add(recipient);
  }
}

/**
 * Generates a valid Secret Santa assignment where nobody draws themselves or
 * anyone on their off-limits list. Guaranteed to terminate in polynomial time
 * and throw a clear error if no valid draw exists.
 *
 * @param {string[]} participants
 * @param {Array<[string, string] | { from: string, to: string }>} [offLimits=[]]
 * @param {{ symmetric?: boolean, rng?: () => number }} [options={}]
 * @returns {Record<string, string>} Mapping of giver -> recipient
 */
function draw(participants, offLimits = [], options = {}) {
  const people = validateParticipants(participants);
  const symmetric = options.symmetric !== false;
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const forbidden = buildForbiddenMap(offLimits, symmetric);

  const candidates = new Map();
  const incomingCounts = new Map(people.map((p) => [p, 0]));

  for (const giver of people) {
    const allowed = [];
    for (const recipient of people) {
      if (!isForbidden(forbidden, giver, recipient)) {
        allowed.push(recipient);
        incomingCounts.set(recipient, incomingCounts.get(recipient) + 1);
      }
    }
    if (allowed.length === 0) {
      throw new Error(`No valid Secret Santa draw exists: "${giver}" has no eligible recipients.`);
    }
    candidates.set(giver, shuffle(allowed, rng));
  }

  for (const recipient of people) {
    if (incomingCounts.get(recipient) === 0) {
      throw new Error(`No valid Secret Santa draw exists: nobody can draw "${recipient}".`);
    }
  }

  const giversOrder = shuffle(people, rng);
  const matchToGiver = new Map();

  for (const giver of giversOrder) {
    const visited = new Set();
    if (!tryAugment(giver, candidates, matchToGiver, visited)) {
      throw new Error('No valid Secret Santa draw exists with the given off-limits constraints.');
    }
  }

  const assignments = {};
  for (const giver of people) {
    assignments[giver] = '';
  }
  for (const [recipient, giver] of matchToGiver.entries()) {
    assignments[giver] = recipient;
  }

  assertValidAssignments(assignments, people, forbidden);
  return assignments;
}

/**
 * Solves minimum-change bipartite perfect matching via Bellman-Ford min-cost max-flow.
 * Keeps as many existing assignments as possible (cost 0 to keep, cost 1 to change).
 *
 * @param {string[]} people
 * @param {Record<string, string>} currentAssignments
 * @param {Map<string, Set<string>>} forbidden
 * @param {() => number} rng
 * @returns {Record<string, string> | null}
 */
function findMinimumChangeRedraw(people, currentAssignments, forbidden, rng) {
  const m = people.length;
  const order = shuffle(people, rng);
  const recipientOrder = shuffle(people, rng);

  const SOURCE = 0;
  const SINK = 2 * m + 1;
  const numNodes = 2 * m + 2;

  // Residual graph adjacency list: edges stored in flat array for fast Bellman-Ford
  const adj = Array.from({ length: numNodes }, () => []);
  const edges = [];

  function addFlowEdge(u, v, cap, cost) {
    const fwdIdx = edges.length;
    edges.push({ u, v, cap, flow: 0, cost, rev: fwdIdx + 1 });
    adj[u].push(fwdIdx);

    const revIdx = edges.length;
    edges.push({ u: v, v: u, cap: 0, flow: 0, cost: -cost, rev: fwdIdx });
    adj[v].push(revIdx);
  }

  for (let i = 0; i < m; i++) {
    addFlowEdge(SOURCE, 1 + i, 1, 0);
    addFlowEdge(1 + m + i, SINK, 1, 0);
  }

  const matchEdgeIndices = [];
  for (let i = 0; i < m; i++) {
    const giver = order[i];
    for (let j = 0; j < m; j++) {
      const recipient = recipientOrder[j];
      if (!isForbidden(forbidden, giver, recipient)) {
        const cost = currentAssignments[giver] === recipient ? 0 : 1;
        const edgeIdx = edges.length;
        addFlowEdge(1 + i, 1 + m + j, 1, cost);
        matchEdgeIndices.push({ giver, recipient, edgeIdx });
      }
    }
  }

  let totalFlow = 0;
  while (totalFlow < m) {
    const dist = new Array(numNodes).fill(Infinity);
    const parentEdge = new Array(numNodes).fill(-1);
    dist[SOURCE] = 0;

    for (let iter = 0; iter < numNodes - 1; iter++) {
      let updated = false;
      for (let idx = 0; idx < edges.length; idx++) {
        const e = edges[idx];
        if (e.cap - e.flow > 0 && dist[e.u] !== Infinity && dist[e.u] + e.cost < dist[e.v]) {
          dist[e.v] = dist[e.u] + e.cost;
          parentEdge[e.v] = idx;
          updated = true;
        }
      }
      if (!updated) break;
    }

    if (dist[SINK] === Infinity) {
      return null;
    }

    let curr = SINK;
    while (curr !== SOURCE) {
      const idx = parentEdge[curr];
      const e = edges[idx];
      e.flow += 1;
      edges[e.rev].flow -= 1;
      curr = e.u;
    }
    totalFlow += 1;
  }

  const nextAssignments = {};
  for (const person of people) {
    nextAssignments[person] = '';
  }
  for (const { giver, recipient, edgeIdx } of matchEdgeIndices) {
    if (edges[edgeIdx].flow === 1) {
      nextAssignments[giver] = recipient;
    }
  }

  return nextAssignments;
}

/**
 * Handles a late dropout by removing the dropped participant and re-assigning
 * only the affected people where possible. Never exposes who had whom before.
 *
 * @param {Record<string, string>} currentAssignments
 * @param {string} droppedParticipant
 * @param {Array<[string, string] | { from: string, to: string }>} [offLimits=[]]
 * @param {{ symmetric?: boolean, rng?: () => number }} [options={}]
 * @returns {Record<string, string>} New assignment map without the dropped participant
 */
function redraw(currentAssignments, droppedParticipant, offLimits = [], options = {}) {
  if (!currentAssignments || typeof currentAssignments !== 'object' || Array.isArray(currentAssignments)) {
    throw new Error('currentAssignments must be a plain object mapping givers to recipients.');
  }
  if (typeof droppedParticipant !== 'string' || droppedParticipant.trim().length === 0) {
    throw new Error('droppedParticipant must be a non-empty string.');
  }
  if (!Object.prototype.hasOwnProperty.call(currentAssignments, droppedParticipant)) {
    throw new Error(`Participant "${droppedParticipant}" is not part of the current draw.`);
  }

  const allParticipants = Object.keys(currentAssignments);
  const remaining = allParticipants.filter((p) => p !== droppedParticipant);

  if (remaining.length < 2) {
    throw new Error(
      `No valid Secret Santa redraw exists after removing "${droppedParticipant}": at least 2 remaining participants are required.`
    );
  }

  const symmetric = options.symmetric !== false;
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const forbidden = buildForbiddenMap(offLimits, symmetric);

  // Fast path: if a single person drew the dropout and can directly take the
  // dropout's recipient while everyone else's assignment remains valid, do that.
  const orphanedRecipient = currentAssignments[droppedParticipant];
  const affectedGivers = remaining.filter((p) => currentAssignments[p] === droppedParticipant);

  if (affectedGivers.length === 1 && orphanedRecipient && orphanedRecipient !== droppedParticipant) {
    const affectedGiver = affectedGivers[0];
    if (!isForbidden(forbidden, affectedGiver, orphanedRecipient)) {
      const candidate = {};
      const seenRecipients = new Set();
      let allOthersValid = true;

      for (const person of remaining) {
        const target = person === affectedGiver ? orphanedRecipient : currentAssignments[person];
        if (
          typeof target !== 'string' ||
          target === droppedParticipant ||
          isForbidden(forbidden, person, target) ||
          seenRecipients.has(target)
        ) {
          allOthersValid = false;
          break;
        }
        seenRecipients.add(target);
        candidate[person] = target;
      }

      if (allOthersValid && seenRecipients.size === remaining.length) {
        assertValidAssignments(candidate, remaining, forbidden);
        return candidate;
      }
    }
  }

  // Fallback: minimum-change bipartite perfect matching (adjusts as few people as possible).
  const result = findMinimumChangeRedraw(remaining, currentAssignments, forbidden, rng);
  if (!result) {
    throw new Error(
      `No valid Secret Santa redraw exists after removing "${droppedParticipant}" with the current off-limits constraints.`
    );
  }

  assertValidAssignments(result, remaining, forbidden);
  return result;
}

/**
 * Privacy-preserving reveal: returns ONLY the assignment of the requesting
 * participant, never the full assignment list (not even for an organizer).
 *
 * @param {Record<string, string>} assignments
 * @param {string} requestingParticipant
 * @returns {{ participant: string, recipient: string }}
 */
function getParticipantAssignment(assignments, requestingParticipant) {
  if (!assignments || typeof assignments !== 'object' || Array.isArray(assignments)) {
    throw new Error('assignments must be a plain object mapping givers to recipients.');
  }
  if (typeof requestingParticipant !== 'string' || requestingParticipant.trim().length === 0) {
    throw new Error('requestingParticipant must be a non-empty string.');
  }
  if (!Object.prototype.hasOwnProperty.call(assignments, requestingParticipant)) {
    throw new Error(`Participant "${requestingParticipant}" is not part of this draw.`);
  }

  return {
    participant: requestingParticipant,
    recipient: assignments[requestingParticipant]
  };
}

module.exports = {
  draw,
  redraw,
  getParticipantAssignment
};
