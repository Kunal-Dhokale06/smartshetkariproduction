import { execFile } from 'child_process';
import path from 'path';
import { promisify } from 'util';
import { prisma, connectDatabase, disconnectDatabase } from '../services/prisma.service';
import { logger } from '../utils/logger';

const execFileAsync = promisify(execFile);

const BASELINE_MIGRATION = '20261229000000_baseline';
const MIGRATION_ADVISORY_LOCK_KEY = 73920145;
let migrationsExecutedInProcess = false;

async function runPrismaCli(args: string[], backendRoot: string): Promise<string> {
  const prismaBin = path.join(
    backendRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'prisma.cmd' : 'prisma'
  );
  const { stdout, stderr } = await execFileAsync(prismaBin, args, {
    cwd: backendRoot,
    env: process.env,
    shell: process.platform === 'win32',
  });
  return [stdout, stderr].filter(Boolean).join('\n').trim();
}

/**
 * Safely baselines pre-existing un-tracked databases and applies pending Prisma
 * production migrations exactly once per boot under a PostgreSQL advisory lock,
 * without dropping or modifying existing farmer data.
 */
export async function ensureDatabaseMigrations(): Promise<void> {
  if (migrationsExecutedInProcess) return;

  const backendRoot = path.resolve(__dirname, '..', '..');

  await prisma.$executeRawUnsafe(`SELECT pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_KEY});`);
  try {
    if (migrationsExecutedInProcess) return;

    const regCheck = await prisma.$queryRawUnsafe<
      Array<{ migrations_table: string | null; users_table: string | null }>
    >(
      `SELECT
         to_regclass('public._prisma_migrations')::text AS migrations_table,
         to_regclass('public.users')::text AS users_table;`
    );

    const row = regCheck[0];
    if (row && !row.migrations_table && row.users_table) {
      logger.info(`📌 Existing schema detected without _prisma_migrations; baselining ${BASELINE_MIGRATION}...`);
      const out = await runPrismaCli(['migrate', 'resolve', '--applied', BASELINE_MIGRATION], backendRoot);
      if (out) logger.info(out);
    }

    logger.info('🔄 Running Prisma production migrations (migrate deploy)...');
    const deployOut = await runPrismaCli(['migrate', 'deploy'], backendRoot);
    if (deployOut) logger.info(deployOut);

    const verify = await prisma.$queryRawUnsafe<
      Array<{
        plots_table: string | null;
        crop_plot_id: boolean;
        crop_plot_no: boolean;
        bill_image_data: boolean;
      }>
    >(
      `SELECT
         to_regclass('public.plots')::text AS plots_table,
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'crops' AND column_name = 'plotId'
         ) AS crop_plot_id,
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'crops' AND column_name = 'plotNo'
         ) AS crop_plot_no,
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'bills' AND column_name = 'imageData'
         ) AS bill_image_data;`
    );

    const status = verify[0];
    if (!status?.plots_table || !status?.crop_plot_id || !status?.crop_plot_no || !status?.bill_image_data) {
      throw new Error(`Migration verification incomplete: ${JSON.stringify(status)}`);
    }

    migrationsExecutedInProcess = true;
    logger.info('✅ Verified Neon PostgreSQL schema (plots, crops.plotId, crops.plotNo, bills.imageData).');
  } finally {
    await prisma.$executeRawUnsafe(`SELECT pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_KEY});`).catch(() => {});
  }
}

if (require.main === module) {
  (async () => {
    try {
      await connectDatabase();
      await ensureDatabaseMigrations();
      await disconnectDatabase();
      process.exit(0);
    } catch (err: any) {
      logger.error('❌ Prisma migration deployment failed:', err?.message || err);
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    }
  })();
}
