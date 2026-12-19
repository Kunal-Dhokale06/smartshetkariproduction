import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.config';
import { logger } from '../utils/logger';

declare global {
  // eslint-disable-next-line no-var
  var __communityPrisma: PrismaClient | undefined;
}

/**
 * Separate Prisma client for community models.
 * Isolates community tables from the main Prisma client.
 */
export const communityPrisma =
  global.__communityPrisma ||
  new PrismaClient({
    log:
      env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  global.__communityPrisma = communityPrisma;
}
