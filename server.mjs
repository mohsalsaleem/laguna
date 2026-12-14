import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.MOCKUP_MAPS_PORT || 4173);
const loopback = '127.0.0.1';
const host = process.env.MOCKUP_MAPS_BIND || loopback;
const hosted = process.env.MOCKUP_MAPS_ORIGIN ? new URL(process.env.MOCKUP_MAPS_ORIGIN) : null;
if (hosted && (hosted.protocol !== 'https:' || hosted.href !== hosted.origin + '/')) {
  throw new Error('Set MOCKUP_MAPS_ORIGIN to the HTTPS origin, without a path.');
}
const origins = new Map([
  [loopback + ':' + port, 'http://' + loopback + ':' + port],
  ['localhost:' + port, 'http://localhost:' + port],
  ...(hosted ? [[hosted.host, hosted.origin]] : []),
]);
const publicDirectory = fileURLToPath(new URL('./public/', import.meta.url));
const appsDirectory = process.env.MOCKUP_MAPS_APPS
  ? await realpath(process.env.MOCKUP_MAPS_APPS)
  : resolve(publicDirectory, 'apps');
const sessions = new Map();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

function body(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new Error('Use Content-Type: application/json.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32768) throw new Error('Request is too large.');
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value;
}

function connect(response) {
  if (hosted && sessions.size >= 64) {
    return body(response, 503, { error: 'All staging sessions are in use.' });
  }
  const session = randomUUID();
  const pending = new Map();
  sessions.set(session, { response, pending });
  response.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  response.write('event: ready\ndata: ' + JSON.stringify({ session }) + '\n\n');
  const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 15000);
  response.on('close', () => {
    clearInterval(heartbeat);
    sessions.delete(session);
    for (const finish of pending.values()) finish(503, { error: 'The app tab disconnected.' });
  });
}

async function handle(request, response) {
  if (request.method === 'GET' && request.url === '/health') {
    return body(response, 200, { ok: true });
  }
  const origin = origins.get(request.headers.host);
  if (!origin || (request.headers.origin && request.headers.origin !== origin)) {
    return body(response, 403, { error: 'This request origin is not permitted.' });
  }
  if (hosted) response.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const { pathname } = new URL(request.url, origin);
  const key = request.method + ' ' + pathname;
  if (key === 'GET /api/connect') return connect(response);
  if (key === 'GET /api/sessions') {
    return hosted
      ? body(response, 404, { error: 'Use the session ID from your workspace tab.' })
      : body(response, 200, { sessions: [...sessions.keys()] });
  }
  if (key === 'POST /api/tools') {
    const { session, tool, args } = await readJson(request);
    const tab = sessions.get(session);
    if (!tab) return body(response, 404, { error: 'Open the workspace and select a connected session.' });
    if (typeof tool !== 'string' || (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args)))) {
      return body(response, 400, { error: 'Pass a tool name and an optional args object.' });
    }
    if (tab.pending.size) return body(response, 409, { error: 'Another tool call is active.' });
    const id = randomUUID();
    const finish = (status, data) => {
      clearTimeout(timer);
      tab.pending.delete(id);
      if (!response.destroyed) body(response, status, data);
    };
    const timer = setTimeout(() => finish(504, { error: 'The app tab did not respond.' }), 10000);
    tab.pending.set(id, finish);
    tab.response.write('event: command\ndata: ' + JSON.stringify({ session, id, tool, args }) + '\n\n');
    return;
  }
  if (key === 'POST /api/result') {
    const result = await readJson(request);
    const finish = sessions.get(result.session)?.pending.get(result.id);
    if (!finish) return body(response, 404, { error: 'Tool call is no longer active.' });
    finish(result.error ? 422 : 200, result.error ? { error: result.error } : { result: result.result });
    return body(response, 200, { ok: true });
  }
  if (request.method !== 'GET') return body(response, 405, { error: 'Method not allowed.' });

  const path = decodeURIComponent(pathname);
  const isApp = path.startsWith('/apps/');
  const directory = isApp ? appsDirectory : resolve(publicDirectory);
  const relativePath = isApp ? path.slice('/apps/'.length) : path === '/' ? 'index.html' : path.slice(1);
  const filename = await realpath(resolve(directory, relativePath)).catch(() => '');
  if (!filename.startsWith(directory + sep) || !Object.hasOwn(types, extname(filename))) {
    return body(response, 404, { error: 'File not found.' });
  }
  const contents = await readFile(filename);
  response.writeHead(200, {
    'Content-Type': types[extname(filename)],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(contents);
}

createServer((request, response) => {
  handle(request, response).catch(error => {
    if (!response.headersSent) body(response, 400, { error: error.message });
    else response.end();
  });
}).listen(port, host, () => {
  console.log('Mock-up Maps running at http://' + host + ':' + port);
});
