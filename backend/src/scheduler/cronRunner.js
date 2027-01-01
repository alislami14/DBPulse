import { isDbConfigured } from '../config/env.js';
import { runSchedulerTick } from '../services/schedulerService.js';
import { logger } from '../utils/logger.js';

async function main() {
  if (!isDbConfigured) {
    logger.error('Scheduler tick aborted: database DBPulse is not configured in backend/.env.');
    process.exit(1);
  }

  const processNow = process.argv.includes('--process');
  const summary = await runSchedulerTick({ processNow });
  logger.info('Scheduler tick completed', { processNow, ...summary });
  process.exit(0);
}

main().catch((err) => {
  logger.error('Scheduler tick failed', { error: err?.message });
  process.exit(1);
});
