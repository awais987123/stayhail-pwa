import { config } from './config.js';
import { pool } from './db.js';
import { verifyMailTransport } from './mail.js';
import { ReelWorker, setReelWorker } from './reels/worker.js';
import { buildServer } from './server.js';

const app = await buildServer();

try {
  await verifyMailTransport();
} catch (err) {
  app.log.error({ err }, 'SMTP connection check failed — emails (OTP, verification, reset) will not be delivered');
}

// Reel processing runs in this process (PostgreSQL-backed queue, local FFmpeg).
const reelWorker = config.REELS_WORKER_ENABLED ? new ReelWorker(app.log) : null;

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await reelWorker?.stop();
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.HOST, port: config.PORT });
if (reelWorker) {
  setReelWorker(reelWorker);
  await reelWorker.start().catch((err) => app.log.error({ err }, 'reels: worker failed to start; uploads stay queued'));
}
if (config.MAIL_TRANSPORT === 'console') app.log.warn('MAIL_TRANSPORT=console: emails are printed to this log, not sent (development only)');
