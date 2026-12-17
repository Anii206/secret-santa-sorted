'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');

const { ROUTES, CORS_HEADERS, createApiServer, matchRoute } = require('./local-server');
const { getDocClient, getCommands } = require('../src/lib/dynamo');
const { handler: createGroup } = require('../src/handlers/create-group');
const { handler: addParticipants } = require('../src/handlers/add-participants');
const { handler: runDraw } = require('../src/handlers/run-draw');
const { handler: getAssignment } = require('../src/handlers/get-assignment');
const { handler: submitWishlist } = require('../src/handlers/submit-wishlist');
const { handler: dropoutRedraw } = require('../src/handlers/dropout-redraw');

/**
 * Extracts `{ method, path, handlerPath }` for every HttpApi event in template.yaml.
 * Kept self-contained with zero YAML dependency.
 */
function parseTemplateHttpRoutes(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  const routes = [];
  let currentHandler = null;
  let inHttpApiProps = false;
  let currentPath = null;
  let currentMethod = null;

  for (const line of lines) {
    const handlerMatch = line.match(/^\s{6}Handler:\s*(\S+)\s*$/);
    if (handlerMatch) {
      currentHandler = handlerMatch[1];
      inHttpApiProps = false;
      currentPath = null;
      currentMethod = null;
      continue;
    }

    if (/^\s{10}Type:\s*HttpApi\s*$/.test(line)) {
      inHttpApiProps = true;
      currentPath = null;
      currentMethod = null;
      continue;
    }

    if (inHttpApiProps) {
      const pathMatch = line.match(/^\s{12}Path:\s*(\S+)\s*$/);
      if (pathMatch) currentPath = pathMatch[1];
      const methodMatch = line.match(/^\s{12}Method:\s*(\S+)\s*$/);
      if (methodMatch) currentMethod = methodMatch[1].toUpperCase();

      if (currentHandler && currentPath && currentMethod) {
        routes.push({
          method: currentMethod,
          path: currentPath,
          handlerPath: currentHandler
        });
        inHttpApiProps = false;
      }
    }
  }

  return routes;
}

describe('local-server and file storage adapter', () => {
  it('maps every HttpApi route and handler defined in template.yaml', () => {
    const templatePath = path.resolve(__dirname, '../template.yaml');
    const templateYaml = fs.readFileSync(templatePath, 'utf8');
    const templateRoutes = parseTemplateHttpRoutes(templateYaml);

    assert.equal(templateRoutes.length, 6);

    const normalize = (list) =>
      list
        .map((r) => `${r.method} ${r.path} -> ${r.handlerPath}`)
        .sort();

    assert.deepEqual(normalize(ROUTES), normalize(templateRoutes));
  });

  it('extracts pathParameters for parameterized routes', () => {
    const matched = matchRoute('POST', '/groups/grp-123/participants');
    assert.ok(matched);
    assert.equal(matched.route.path, '/groups/{groupId}/participants');
    assert.deepEqual(matched.pathParameters, { groupId: 'grp-123' });

    const reveal = matchRoute('GET', '/assignments/tok_abc%2B123');
    assert.ok(reveal);
    assert.equal(reveal.route.path, '/assignments/{token}');
    assert.deepEqual(reveal.pathParameters, { token: 'tok_abc+123' });
  });

  it('handles OPTIONS preflight and attaches CORS headers on responses', async () => {
    const server = createApiServer({
      handlerLoader: () => async (event) => ({
        statusCode: 201,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          seenHeader: event.headers['x-organizer-token'] || null,
          seenPathParam: event.pathParameters?.groupId || null
        })
      })
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const preflight = await fetch(`http://127.0.0.1:${port}/groups`, { method: 'OPTIONS' });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), CORS_HEADERS['access-control-allow-origin']);
      assert.match(preflight.headers.get('access-control-allow-headers'), /x-organizer-token/i);

      const postRes = await fetch(`http://127.0.0.1:${port}/groups/g-42/draw`, {
        method: 'POST',
        headers: { 'x-organizer-token': 'secret-org' }
      });
      assert.equal(postRes.status, 201);
      assert.equal(postRes.headers.get('access-control-allow-origin'), '*');
      assert.deepEqual(await postRes.json(), {
        seenHeader: 'secret-org',
        seenPathParam: 'g-42'
      });

      const missingRes = await fetch(`http://127.0.0.1:${port}/does-not-exist`);
      assert.equal(missingRes.status, 404);
      assert.equal(missingRes.headers.get('access-control-allow-origin'), '*');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  describe('STORAGE=file adapter end-to-end with handlers', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-file-db-'));
    const tempDbPath = path.join(tempDir, 'local-db.json');
    const prevStorage = process.env.STORAGE;
    const prevDbPath = process.env.LOCAL_DB_PATH;

    after(() => {
      if (prevStorage === undefined) delete process.env.STORAGE;
      else process.env.STORAGE = prevStorage;
      if (prevDbPath === undefined) delete process.env.LOCAL_DB_PATH;
      else process.env.LOCAL_DB_PATH = prevDbPath;
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('persists groups, tokens, wishlists, and dropout redraws to JSON file', async () => {
      process.env.STORAGE = 'file';
      process.env.LOCAL_DB_PATH = tempDbPath;

      // Adapter sanity check
      assert.equal(getDocClient().dbPath, tempDbPath);
      assert.ok(getCommands().PutCommand);

      const createRes = await createGroup({
        body: JSON.stringify({ name: 'File Store Party', budget: 30 })
      });
      assert.equal(createRes.statusCode, 201);
      const { groupId, organizerToken } = JSON.parse(createRes.body);

      const addRes = await addParticipants({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({
          participants: ['Alice', 'Bob', 'Carol'],
          offLimits: []
        })
      });
      assert.equal(addRes.statusCode, 200);

      const drawRes = await runDraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken }
      });
      assert.equal(drawRes.statusCode, 200);
      const { tokens } = JSON.parse(drawRes.body);

      const wishRes = await submitWishlist({
        pathParameters: { groupId },
        body: JSON.stringify({ token: tokens.Alice, wishlist: 'Tea set' })
      });
      assert.equal(wishRes.statusCode, 200);

      const revealRes = await getAssignment({
        pathParameters: { token: tokens.Alice }
      });
      assert.equal(revealRes.statusCode, 200);
      const revealBody = JSON.parse(revealRes.body);
      assert.equal(revealBody.participant, 'Alice');
      assert.notEqual(revealBody.recipient, 'Alice');

      const dropRes = await dropoutRedraw({
        pathParameters: { groupId },
        headers: { 'x-organizer-token': organizerToken },
        body: JSON.stringify({ participant: 'Bob' })
      });
      assert.equal(dropRes.statusCode, 200);
      assert.equal(JSON.parse(dropRes.body).remainingCount, 2);

      // Verify JSON file exists and dropped token is gone
      assert.equal(fs.existsSync(tempDbPath), true);
      const bobAfter = await getAssignment({ pathParameters: { token: tokens.Bob } });
      assert.equal(bobAfter.statusCode, 404);
    });
  });
});
