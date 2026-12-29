import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from '../types/auth.types';
import { verifyToken } from '../utils/jwt.util';

interface CachedResponse {
  status: number;
  body: unknown;
  expiresAt: number;
}

const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1500;
const completedCache = new Map<string, CachedResponse>();
const inFlightKeys = new Set<string>();

function enforceCacheBounds() {
  const now = Date.now();
  for (const [k, v] of completedCache.entries()) {
    if (v.expiresAt <= now) {
      completedCache.delete(k);
    }
  }
  while (completedCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = completedCache.keys().next().value;
    if (!oldestKey) break;
    completedCache.delete(oldestKey);
  }
}

function resolveActorKey(req: Request): string {
  const authReq = req as AuthRequest;
  if (authReq.user?.id) return authReq.user.id;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const decoded = verifyToken(authHeader.split(' ')[1] || '');
    if (decoded?.userId) return decoded.userId;
  }

  return req.ip || 'anon';
}

/**
 * Deduplicates retried POST requests carrying `X-Client-Request-Id` with bounded memory
 * and per-user isolation so unstable mobile networks never create duplicate rows.
 */
export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'POST') {
    return next();
  }

  const rawKey = req.headers['x-client-request-id'];
  const clientRequestId = Array.isArray(rawKey) ? rawKey[0] : rawKey;
  if (!clientRequestId || typeof clientRequestId !== 'string' || clientRequestId.length > 128) {
    return next();
  }

  const actor = resolveActorKey(req);
  const cacheKey = `${actor}:${req.baseUrl}${req.path}:${clientRequestId}`;

  const existing = completedCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now()) {
    res.setHeader('X-Idempotent-Replay', 'true');
    return res.status(existing.status).json(existing.body);
  }

  if (inFlightKeys.has(cacheKey)) {
    return res.status(409).json({
      success: false,
      message: 'Duplicate request is already being processed. Please retry shortly.',
    });
  }

  inFlightKeys.add(cacheKey);
  enforceCacheBounds();

  const cleanup = () => {
    inFlightKeys.delete(cacheKey);
  };

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      enforceCacheBounds();
      completedCache.set(cacheKey, {
        status: res.statusCode,
        body,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      });
    }
    cleanup();
    return originalJson(body);
  }) as Response['json'];

  res.on('finish', cleanup);
  res.on('close', cleanup);

  return next();
}
