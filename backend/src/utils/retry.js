export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeBackoffDelay(attempt, baseDelayMs = 600, maxDelayMs = 8000, jitterRatio = 0.25) {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt - 1));
  const jitter = exp * jitterRatio * (Math.random() * 2 - 1);
  return Math.max(50, Math.round(exp + jitter));
}

/**
 * Executes fn up to maxAttempts times with exponential backoff and jitter.
 * Returns { result, attempts } or throws last error decorated with attempts.
 */
export async function withRetry(fn, options = {}) {
  const maxAttempts = Math.min(5, Math.max(1, Number(options.maxAttempts ?? 3)));
  const baseDelayMs = Number(options.baseDelayMs ?? 600);
  const maxDelayMs = Number(options.maxDelayMs ?? 8000);
  const jitterRatio = Number(options.jitterRatio ?? 0.25);
  const shouldRetry = options.shouldRetry || (() => true);
  const sleepFn = options.sleepFn || sleep;

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await fn(attempt);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        err.attempts = attempt;
        throw err;
      }
      await sleepFn(computeBackoffDelay(attempt, baseDelayMs, maxDelayMs, jitterRatio));
    }
  }
  throw lastError;
}
