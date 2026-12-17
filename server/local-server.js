'use strict';

const http = require('node:http');
const { URL } = require('node:url');

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-organizer-token, authorization'
};

/**
 * Route table matching the HttpApi events defined in template.yaml.
 */
const ROUTES = [
  {
    method: 'POST',
    path: '/groups',
    handlerPath: 'src/handlers/create-group.handler',
    modulePath: '../src/handlers/create-group'
  },
  {
    method: 'POST',
    path: '/groups/{groupId}/participants',
    handlerPath: 'src/handlers/add-participants.handler',
    modulePath: '../src/handlers/add-participants'
  },
  {
    method: 'POST',
    path: '/groups/{groupId}/draw',
    handlerPath: 'src/handlers/run-draw.handler',
    modulePath: '../src/handlers/run-draw'
  },
  {
    method: 'GET',
    path: '/assignments/{token}',
    handlerPath: 'src/handlers/get-assignment.handler',
    modulePath: '../src/handlers/get-assignment'
  },
  {
    method: 'POST',
    path: '/groups/{groupId}/wishlist',
    handlerPath: 'src/handlers/submit-wishlist.handler',
    modulePath: '../src/handlers/submit-wishlist'
  },
  {
    method: 'POST',
    path: '/groups/{groupId}/dropout',
    handlerPath: 'src/handlers/dropout-redraw.handler',
    modulePath: '../src/handlers/dropout-redraw'
  }
];

function compileRoutePattern(templatePath) {
  const paramNames = [];
  const segments = templatePath.split('/').filter(Boolean);
  const regexParts = segments.map((seg) => {
    const match = seg.match(/^\{([^}]+)\}$/);
    if (match) {
      paramNames.push(match[1]);
      return '([^/]+)';
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  const regex = new RegExp(`^/${regexParts.join('/')}$`);
  return { regex, paramNames };
}

const COMPILED_ROUTES = ROUTES.map((route) => ({
  ...route,
  ...compileRoutePattern(route.path)
}));

/**
 * Matches an HTTP method and pathname against ROUTES.
 * @param {string} method
 * @param {string} pathname
 * @returns {{ route: object, pathParameters: Record<string, string> } | null}
 */
function matchRoute(method, pathname) {
  const upperMethod = String(method || '').toUpperCase();
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');

  for (const route of COMPILED_ROUTES) {
    if (route.method !== upperMethod) continue;
    const match = normalizedPath.match(route.regex);
    if (!match) continue;

    const pathParameters = {};
    route.paramNames.forEach((name, idx) => {
      pathParameters[name] = decodeURIComponent(match[idx + 1]);
    });
    return { route, pathParameters };
  }

  return null;
}

function normalizeHeaders(rawHeaders = {}) {
  const headers = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (Array.isArray(value)) {
      headers[key.toLowerCase()] = value.join(', ');
    } else if (value !== undefined) {
      headers[key.toLowerCase()] = String(value);
    }
  }
  return headers;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function buildApiGatewayEvent({ method, pathname, queryStringParameters, pathParameters, headers, body }) {
  return {
    version: '2.0',
    rawPath: pathname,
    headers: normalizeHeaders(headers),
    queryStringParameters: queryStringParameters || undefined,
    pathParameters: Object.keys(pathParameters || {}).length > 0 ? pathParameters : undefined,
    body: body ?? null,
    isBase64Encoded: false,
    requestContext: {
      http: {
        method: String(method || 'GET').toUpperCase(),
        path: pathname
      }
    }
  };
}

/**
 * Creates a Node HTTP server exposing all Secret Santa API routes.
 * @param {{ handlerLoader?: (route: object) => Function }} [options]
 */
function createApiServer(options = {}) {
  const loadHandler =
    typeof options.handlerLoader === 'function'
      ? options.handlerLoader
      : (route) => require(route.modulePath).handler;

  return http.createServer(async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const matched = matchRoute(method, url.pathname);

    if (!matched) {
      res.writeHead(404, {
        'content-type': 'application/json',
        ...CORS_HEADERS
      });
      res.end(JSON.stringify({ error: `Route not found: ${method} ${url.pathname}` }));
      return;
    }

    try {
      const body = await readRequestBody(req);
      const queryParams = {};
      for (const [k, v] of url.searchParams.entries()) {
        queryParams[k] = v;
      }

      const event = buildApiGatewayEvent({
        method,
        pathname: url.pathname,
        queryStringParameters: Object.keys(queryParams).length > 0 ? queryParams : undefined,
        pathParameters: matched.pathParameters,
        headers: req.headers,
        body
      });

      const handler = loadHandler(matched.route);
      const result = await handler(event);
      const statusCode = result?.statusCode || 200;
      const responseHeaders = {
        'content-type': 'application/json',
        ...(result?.headers || {}),
        ...CORS_HEADERS
      };

      res.writeHead(statusCode, responseHeaders);
      res.end(result?.body ?? '');
    } catch (err) {
      res.writeHead(500, {
        'content-type': 'application/json',
        ...CORS_HEADERS
      });
      res.end(JSON.stringify({ error: err.message || 'Internal server error.' }));
    }
  });
}

function parseCliArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (token.startsWith('--storage=')) {
      args.storage = token.slice('--storage='.length);
    } else if (token.startsWith('--port=')) {
      args.port = Number(token.slice('--port='.length));
    }
  }
  return args;
}

function startServer(opts = {}) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (opts.storage) {
    process.env.STORAGE = opts.storage;
  } else if (cli.storage) {
    process.env.STORAGE = cli.storage;
  }

  const port = opts.port ?? cli.port ?? (Number(process.env.PORT) || 3000);
  const host = opts.host || process.env.HOST || '127.0.0.1';
  const server = createApiServer(opts);

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const addr = server.address();
      const mode = process.env.STORAGE === 'file' ? 'file (data/local-db.json)' : 'dynamodb';
      console.log(`Secret Santa API listening on http://${host}:${addr.port} [storage: ${mode}]`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = {
  CORS_HEADERS,
  ROUTES,
  matchRoute,
  buildApiGatewayEvent,
  createApiServer,
  startServer
};
