import os from 'node:os';
import { env, isDbConfigured } from '../config/env.js';
import { getSystemSettings, recordWorkerHeartbeat } from '../services/settingsService.js';
import { recoverStaleLocks, claimNextJobs, completeJob, failJob } from '../queues/jobQueue.js';
import { runAndPersistProjectCheck } from '../services/checkRunnerService.js';
import { logger } from '../utils/logger.js';

const workerId = `worker-${os.hostname()}-${process.pid}`;
const POLL_INTERVAL_MS = 10_000;
let stopping = false;

async function tick() {
  if (stopping || !isDbConfigured) return;
  try {
    await recordWorkerHeartbeat(workerId);
    await recoverStaleLocks();
    const settings = await getSystemSettings();
    const concurrency = Math.min(10, Math.max(1, Number(settings.concurrency || env.workerConcurrency)));
    const jobs = await claimNextJobs({ workerId, limit: concurrency });

    if (jobs.length === 0) return;

    await Promise.all(
      jobs.map(async (job) => {
        try {
          await runAndPersistProjectCheck({
            projectId: job.project_id,
            jobId: job.id,
            triggerSource: job.trigger_source,
          });
          await completeJob(job.id);
        } catch (err) {
          logger.error('Worker job failed', { jobId: job.id, error: err?.message });
          await failJob(job, err?.message);
        }
      })
    );
  } catch (err) {
    logger.error('Worker loop error', { error: err?.message });
  }
}

async function startWorker() {
  if (!isDbConfigured) {
    logger.error('Worker cannot start: database DBPulse is not configured in backend/.env.');
    process.exit(1);
  }

  logger.info('DBPulse background worker started', { workerId, pollMs: POLL_INTERVAL_MS });
  await tick();
  const timer = setInterval(tick, POLL_INTERVAL_MS);

  const shutdown = () => {
    stopping = true;
    clearInterval(timer);
    logger.info('DBPulse background worker shutting down', { workerId });
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startWorker();
