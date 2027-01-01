import { createApp } from './app.js';
import { env, isDbConfigured, isEncryptionConfigured } from './config/env.js';
import { logger } from './utils/logger.js';

const app = createApp();

app.listen(env.port, () => {
  logger.info('DBPulse backend API started', {
    port: env.port,
    nodeEnv: env.nodeEnv,
    dbConfigured: isDbConfigured,
    encryptionConfigured: isEncryptionConfigured,
  });
});
