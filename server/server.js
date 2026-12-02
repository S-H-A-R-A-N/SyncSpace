import 'dotenv/config';
import { createSyncSpaceServer } from './app.js';

const PORT = Number(process.env.PORT) || 5000;

const { httpServer, collaborationManager } = createSyncSpaceServer();

httpServer.listen(PORT, () => {
  console.log(`[SyncSpace] Server listening on http://localhost:${PORT}`);
});

async function gracefulShutdown(signal) {
  console.log(`[SyncSpace] Received ${signal}, shutting down cleanly...`);
  try {
    await collaborationManager.shutdown();
    httpServer.close(() => process.exit(0));
  } catch (err) {
    console.error('[SyncSpace] Error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
