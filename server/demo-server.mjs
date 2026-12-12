#!/usr/bin/env node
// PlanShift demo server: serves the built PWA (dist/) over HTTPS when behind a
// TLS terminator, and exposes the same AI gateway API as the Cloudflare Worker.
//
// Usage:
//   AI_ENABLED=false node server/demo-server.mjs
//   AI_ENABLED=true AI_DEMO_CODE=local-demo node server/demo-server.mjs
//
// The OpenAI key is read from the environment and never sent to the browser.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { capabilities, handleInterpret, MAX_BODY_BYTES } from '../worker/gateway.mjs';
import { createTransportHandler } from '../worker/transport-gateway.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const staticDir = path.resolve(process.env.STATIC_DIR ?? path.join(root, 'dist'));
const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(root, '.demo-data'));
const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '0.0.0.0';

const env = {
  AI_ENABLED: process.env.AI_ENABLED ?? 'false',
  AI_DEMO_CODE: process.env.AI_DEMO_CODE ?? '',
  AI_MODEL: process.env.AI_MODEL ?? 'gpt-5-mini',
  AI_DAILY_CAP: process.env.AI_DAILY_CAP ?? '50',
  OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? '',
  OPENAI_API_BASE: process.env.OPENAI_API_BASE ?? 'https://api.openai.com/v1',
  RAILRADAR_API_KEY: process.env.RAILRADAR_API_KEY ?? '',
  RAILRADAR_BASE_URL: process.env.RAILRADAR_BASE_URL ?? 'https://api.railradar.in',
  TRANSPORT_ENABLED: process.env.TRANSPORT_ENABLED ?? 'true',
  TRANSPORT_ALLOWED_ORIGINS: process.env.TRANSPORT_ALLOWED_ORIGINS ?? '',
  TRANSPORT_TIMEOUT_MS: process.env.TRANSPORT_TIMEOUT_MS ?? '8000',
  TRANSPORT_CACHE_TTL_SEC: process.env.TRANSPORT_CACHE_TTL_SEC ?? '600',
  TRANSPORT_DAILY_CAP: process.env.TRANSPORT_DAILY_CAP ?? '150',
  TRANSPORT_PER_IP_PER_HOUR: process.env.TRANSPORT_PER_IP_PER_HOUR ?? '30',
};

const transportHandler = createTransportHandler(env);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.gz': 'application/gzip',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://lokox.devh.in; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

// ---- File-backed usage counter (survives restarts, no user data stored) ----
const usageFile = path.join(dataDir, 'ai-usage.json');
let usage = { day: '', count: 0, ips: {} };

async function loadUsage() {
  try {
    usage = JSON.parse(await fsp.readFile(usageFile, 'utf8'));
  } catch {
    usage = { day: '', count: 0, ips: {} };
  }
}

let writeChain = Promise.resolve();
function saveUsage() {
  writeChain = writeChain
    .then(async () => {
      await fsp.mkdir(dataDir, { recursive: true });
      const tmp = `${usageFile}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify(usage));
      await fsp.rename(tmp, usageFile);
    })
    .catch((err) => console.error('[demo] could not save usage counter:', err.message));
  return writeChain;
}

const dailyCap = Math.max(1, Number(env.AI_DAILY_CAP) || 50);
const perIpPerHour = 20;

const limiter = {
  async hit(ip) {
    const today = new Date().toISOString().slice(0, 10);
    if (usage.day !== today) {
      usage = { day: today, count: 0, ips: {} };
    }
    const now = Date.now();
    for (const [key, entry] of Object.entries(usage.ips)) {
      if (entry.resetAt <= now) delete usage.ips[key];
    }
    if (usage.count >= dailyCap) return { allowed: false, retryAfterSec: 3600 };
    const entry = usage.ips[ip];
    if (!entry) {
      usage.ips[ip] = { count: 1, resetAt: now + 3600_000 };
      usage.count++;
      await saveUsage();
      return { allowed: true };
    }
    if (entry.count >= perIpPerHour) {
      return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
    }
    entry.count++;
    usage.count++;
    await saveUsage();
    return { allowed: true };
  },
};

function sendJson(res, status, body, extra = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...SECURITY_HEADERS,
    ...extra,
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => resolve(tooLarge ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'GET, HEAD' });
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendJson(res, 400, { error: 'bad_path' });
    return;
  }
  if (pathname.includes('\0')) {
    sendJson(res, 400, { error: 'bad_path' });
    return;
  }
  let filePath = path.resolve(staticDir, `.${pathname}`);
  if (filePath !== staticDir && !filePath.startsWith(staticDir + path.sep)) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }
  let stat = await fsp.stat(filePath).catch(() => null);
  if (stat?.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    stat = await fsp.stat(filePath).catch(() => null);
  }
  if (!stat) {
    // SPA history fallback for extensionless routes only.
    if (!path.extname(pathname)) {
      filePath = path.join(staticDir, 'index.html');
      stat = await fsp.stat(filePath).catch(() => null);
    }
  }
  if (!stat) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const isHashedAsset = /^\/assets\/.+-[A-Za-z0-9_-]{6,}\./.test(pathname);
  const noCache = !isHashedAsset || ext === '.html' || pathname === '/sw.js' || pathname === '/manifest.webmanifest';
  const headers = {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': noCache ? 'no-cache' : 'public, max-age=31536000, immutable',
    'service-worker-allowed': '/',
    ...SECURITY_HEADERS,
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0].trim().slice(0, 64);
  return (req.socket.remoteAddress ?? 'unknown').slice(0, 64);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname === '/health') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'GET, HEAD' });
      return;
    }
    sendJson(res, 200, { status: 'ok', service: 'planshift', transport: env.TRANSPORT_ENABLED === 'false' ? 'disabled' : 'gateway-ready' });
    return;
  }

  if (url.pathname === '/api/capabilities') {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'GET, HEAD' });
      return;
    }
    sendJson(res, 200, capabilities(env));
    return;
  }

  if (url.pathname === '/api/interpret') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        allow: 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type, x-demo-code',
        'access-control-allow-methods': 'POST, OPTIONS',
        ...SECURITY_HEADERS,
      });
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'POST' });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    if (body === null) {
      sendJson(res, 413, { error: 'too_large' });
      return;
    }
    const result = await handleInterpret(body, env, {
      headers: { 'x-demo-code': String(req.headers['x-demo-code'] ?? '') },
      ip: clientIp(req),
      limiter,
    });
    res.writeHead(result.status, { ...result.headers, ...SECURITY_HEADERS });
    res.end(result.body);
    return;
  }

  if (url.pathname === '/api/transport/capabilities' || url.pathname.startsWith('/api/transport/')) {
    let body = '';
    if (req.method === 'POST') {
      try {
        body = (await readBody(req)) ?? '';
      } catch {
        sendJson(res, 400, { success: false, error: { code: 'bad_request', message: 'Could not read the request.' } });
        return;
      }
    }
    const result = await transportHandler.handle({
      method: req.method ?? 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
      bodyText: body,
      ip: clientIp(req),
      origin: String(req.headers.origin ?? ''),
      host: String(req.headers.host ?? url.host),
    });
    res.writeHead(result.status, { ...SECURITY_HEADERS, ...result.headers });
    res.end(result.body);
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  try {
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('[demo] static error:', err.message);
    sendJson(res, 500, { error: 'server_error' });
  }
});

await loadUsage();
server.listen(port, host, () => {
  const ai = capabilities(env);
  console.log(`[demo] PlanShift on http://${host}:${port} (static: ${staticDir})`);
  console.log(`[demo] AI: ${ai.aiEnabled ? 'enabled' : 'disabled'}${ai.aiEnabled ? `, demo code required: ${ai.requiresDemoCode ? 'yes' : 'no'}` : ''}`);
  if (env.AI_ENABLED === 'true' && !env.OPENAI_API_KEY) console.warn('[demo] AI_ENABLED=true but OPENAI_API_KEY is missing; AI stays off.');
});
