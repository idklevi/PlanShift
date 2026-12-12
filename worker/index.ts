// Cloudflare Worker entry point for the PlanShift AI gateway.
// The browser calls only /api/capabilities and /api/interpret on this origin.
// OPENAI_API_KEY is a Worker secret and is never sent to the client.

// Minimal ambient types so this file needs no extra type packages.
interface Env {
  AI_ENABLED?: string;
  AI_DEMO_CODE?: string;
  AI_MODEL?: string;
  AI_DAILY_CAP?: string;
  OPENAI_API_KEY?: string;
  OPENAI_API_BASE?: string;
  RAILRADAR_API_KEY?: string;
  RAILRADAR_BASE_URL?: string;
  TRANSPORT_ENABLED?: string;
  TRANSPORT_ALLOWED_ORIGINS?: string;
  TRANSPORT_TIMEOUT_MS?: string;
  TRANSPORT_CACHE_TTL_SEC?: string;
  TRANSPORT_DAILY_CAP?: string;
  TRANSPORT_PER_IP_PER_HOUR?: string;
}

interface GatewayResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

interface GatewayModule {
  capabilities(env: Env): unknown;
  handleInterpret(
    bodyText: string,
    env: Env,
    deps: {
      headers: Record<string, string>;
      ip: string;
      limiter: { hit(ip: string): Promise<{ allowed: boolean; retryAfterSec?: number }> };
    },
  ): Promise<GatewayResponse>;
  memoryLimiter(opts: { perIpPerHour: number; dailyCap: number }): {
    hit(ip: string): Promise<{ allowed: boolean; retryAfterSec?: number }>;
  };
}

// @ts-expect-error plain ESM module without type declarations
import { capabilities, handleInterpret, memoryLimiter } from './gateway.mjs';
// @ts-expect-error plain ESM module without type declarations
import { createTransportHandler } from './transport-gateway.mjs';

const limiter = (memoryLimiter as GatewayModule['memoryLimiter'])({
  perIpPerHour: 20,
  dailyCap: 50,
});

interface TransportResult {
  status: number;
  headers: Record<string, string>;
  body: string;
}

interface TransportHandler {
  handle(input: {
    method: string;
    pathname: string;
    searchParams: URLSearchParams;
    bodyText?: string;
    ip?: string;
    origin?: string;
    host?: string;
  }): Promise<TransportResult>;
}

let transportHandler: TransportHandler | null = null;
function getTransport(env: Env): TransportHandler {
  if (!transportHandler) transportHandler = (createTransportHandler as (env: Env) => TransportHandler)(env);
  return transportHandler;
}

function jsonResponse(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      ...extra,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/capabilities') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return jsonResponse(405, { error: 'method_not_allowed' }, { allow: 'GET, HEAD' });
      }
      return jsonResponse(200, (capabilities as GatewayModule['capabilities'])(env));
    }
    if (url.pathname === '/api/interpret') {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: { allow: 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-demo-code', 'access-control-allow-methods': 'POST, OPTIONS' },
        });
      }
      if (request.method !== 'POST') {
        return jsonResponse(405, { error: 'method_not_allowed' }, { allow: 'POST' });
      }
      const length = Number(request.headers.get('content-length') ?? '0');
      if (length > 32 * 1024) return jsonResponse(413, { error: 'too_large' });
      const text = await request.text();
      const result = await (handleInterpret as GatewayModule['handleInterpret'])(text, env, {
        headers: { 'x-demo-code': request.headers.get('x-demo-code') ?? '' },
        ip: request.headers.get('cf-connecting-ip') ?? 'unknown',
        limiter,
      });
      return new Response(result.body, { status: result.status, headers: result.headers });
    }
    if (url.pathname === '/api/transport/capabilities' || url.pathname.startsWith('/api/transport/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: { allow: 'GET, POST, OPTIONS' } });
      }
      const length = Number(request.headers.get('content-length') ?? '0');
      if (length > 8 * 1024) return jsonResponse(413, { success: false, error: { code: 'too_large', message: 'The request is too large.' } });
      const bodyText = request.method === 'POST' ? await request.text() : '';
      const result = await getTransport(env).handle({
        method: request.method,
        pathname: url.pathname,
        searchParams: url.searchParams,
        bodyText,
        ip: request.headers.get('cf-connecting-ip') ?? 'unknown',
        origin: request.headers.get('origin') ?? '',
        host: request.headers.get('host') ?? url.host,
      });
      return new Response(result.body, { status: result.status, headers: result.headers });
    }
    return jsonResponse(404, { error: 'not_found' });
  },
};
